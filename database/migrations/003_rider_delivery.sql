-- Migration 003: riders, delivery assignments and live location.
-- Additive only: no existing row is changed or removed. Safe to run twice.
--
-- Run in Supabase → SQL Editor BEFORE deploying the code that uses it. Fresh
-- installs run it too, after schema.sql and policies.sql.
--
-- Order status and payment status stay exactly as they were. A delivery has
-- its own status, in its own table.

alter type user_role add value if not exists 'rider';
alter type notification_type add value if not exists 'delivery_assigned';
alter type notification_type add value if not exists 'delivery_update';

do $$ begin
  create type delivery_status as enum (
    'assigned', 'accepted', 'picked_up', 'out_for_delivery', 'delivered',
    'rejected',  -- the rider turned it down; the order can go to someone else
    'cancelled'  -- withdrawn by the restaurant, or the order itself was cancelled
  );
exception when duplicate_object then null; end $$;

-- Where to deliver, when the customer chose to pin it at checkout. Null
-- otherwise: coordinates are never guessed from the written address.
alter table orders
  add column if not exists delivery_lat double precision,
  add column if not exists delivery_lng double precision;

do $$ begin
  alter table orders add constraint orders_delivery_pin_valid check (
    (delivery_lat is null and delivery_lng is null)
    or (delivery_lat is not null and delivery_lng is not null
        and delivery_lat between -90 and 90 and delivery_lng between -180 and 180));
exception when duplicate_object then null; end $$;

-- ============================================================================
-- TABLES
-- ============================================================================

-- Name, phone and account status (is_active) live on the rider's profile.
create table if not exists riders (
  id uuid primary key references profiles(id) on delete cascade,
  email text not null,
  availability text not null default 'available' check (availability in ('available', 'unavailable')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per assignment, so a rejected or reassigned order keeps its history.
create table if not exists deliveries (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  rider_id uuid not null references riders(id),
  status delivery_status not null default 'assigned',
  assigned_by uuid references profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  accepted_at timestamptz,
  picked_up_at timestamptz,
  started_at timestamptz,
  delivered_at timestamptz,
  closed_reason text, -- why it was rejected or cancelled
  email_status text not null default 'pending' check (email_status in ('pending', 'sent', 'failed', 'not_configured')),
  email_attempts int not null default 0,
  email_error text,
  email_attempted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- The guard against duplicate assignments: an order can have only one delivery
-- that is open or done.
create unique index if not exists uq_deliveries_one_live_per_order
  on deliveries(order_id) where status not in ('rejected', 'cancelled');
create index if not exists idx_deliveries_rider on deliveries(rider_id, assigned_at desc);
create index if not exists idx_deliveries_order on deliveries(order_id, assigned_at desc);

create table if not exists delivery_events (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null references deliveries(id) on delete cascade,
  actor_id uuid references profiles(id) on delete set null,
  status delivery_status not null,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists idx_delivery_events_delivery on delivery_events(delivery_id, created_at);

-- Only the LATEST position, and only while a delivery is on the road. It is
-- deleted when the delivery ends, so no movement history is ever kept.
create table if not exists delivery_locations (
  delivery_id uuid primary key references deliveries(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy double precision,
  heading double precision,
  speed double precision,
  recorded_at timestamptz not null
);

drop trigger if exists trg_riders_updated_at on riders;
create trigger trg_riders_updated_at before update on riders for each row execute function set_updated_at();
drop trigger if exists trg_deliveries_updated_at on deliveries;
create trigger trg_deliveries_updated_at before update on deliveries for each row execute function set_updated_at();

-- ============================================================================
-- RULES
-- Each function below is one transaction. Expected refusals raise a short code
-- that the API turns into a readable message.
-- ============================================================================

-- Tracking ends the moment a delivery does.
create or replace function clear_delivery_location() returns trigger as $$
begin
  if new.status <> 'out_for_delivery' and old.status = 'out_for_delivery' then
    delete from delivery_locations where delivery_id = new.id;
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;

drop trigger if exists trg_clear_delivery_location on deliveries;
create trigger trg_clear_delivery_location after update of status on deliveries
  for each row execute function clear_delivery_location();

-- However an order gets closed, its open delivery is closed with it.
create or replace function sync_delivery_with_order() returns trigger as $$
declare
  v_status delivery_status;
  v_note text;
  v_id uuid;
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.status in ('cancelled', 'refunded') then
    v_status := 'cancelled'; v_note := 'The order was ' || new.status::text || '.';
  elsif new.status = 'completed' then
    v_status := 'delivered'; v_note := 'Marked complete by the restaurant.';
  else
    return new;
  end if;

  for v_id in
    update deliveries set
      status = v_status,
      closed_reason = case when v_status = 'cancelled' then v_note end,
      delivered_at = case when v_status = 'delivered' then now() end
    where order_id = new.id and status in ('assigned', 'accepted', 'picked_up', 'out_for_delivery')
    returning id
  loop
    insert into delivery_events (delivery_id, status, note) values (v_id, v_status, v_note);
  end loop;
  return new;
end;
$$ language plpgsql set search_path = public;

drop trigger if exists trg_sync_delivery_with_order on orders;
create trigger trg_sync_delivery_with_order after update of status on orders
  for each row execute function sync_delivery_with_order();

-- Give an order to a rider. To reassign, pass the id of the delivery being
-- replaced: if someone else changed it meanwhile, the call is refused.
create or replace function assign_delivery(p_order uuid, p_rider uuid, p_actor uuid, p_replaces uuid default null)
returns uuid as $$
declare
  v_order orders%rowtype;
  v_current deliveries%rowtype;
  v_availability text;
  v_id uuid;
begin
  select * into v_order from orders where id = p_order for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.order_type <> 'delivery' then raise exception 'NOT_A_DELIVERY_ORDER'; end if;

  select * into v_current from deliveries
    where order_id = p_order and status not in ('rejected', 'cancelled') for update;
  if v_current.id is distinct from p_replaces then
    raise exception '%', case when v_current.id is null then 'ASSIGNMENT_CHANGED' else 'ALREADY_ASSIGNED' end;
  end if;
  if v_current.status = 'delivered' then raise exception 'ALREADY_DELIVERED'; end if;
  if v_current.rider_id = p_rider then raise exception 'SAME_RIDER'; end if;
  if v_order.status <> 'ready' and not (v_current.id is not null and v_order.status = 'out_for_delivery') then
    raise exception 'ORDER_NOT_READY';
  end if;

  select r.availability into v_availability
    from riders r join profiles p on p.id = r.id
    where r.id = p_rider and p.is_active and p.role::text = 'rider'
    for share of r;
  if not found then raise exception 'RIDER_NOT_FOUND'; end if;
  if v_availability <> 'available' then raise exception 'RIDER_UNAVAILABLE'; end if;

  if v_current.id is not null then
    update deliveries set status = 'cancelled', closed_reason = 'Given to another rider.' where id = v_current.id;
    insert into delivery_events (delivery_id, actor_id, status, note)
      values (v_current.id, p_actor, 'cancelled', 'Given to another rider.');
    update orders set status = 'ready' where id = p_order and status = 'out_for_delivery';
  end if;

  insert into deliveries (order_id, rider_id, assigned_by) values (p_order, p_rider, p_actor) returning id into v_id;
  insert into delivery_events (delivery_id, actor_id, status) values (v_id, p_actor, 'assigned');
  return v_id;
end;
$$ language plpgsql set search_path = public;

-- Take an order back from a rider without choosing a new one yet.
create or replace function withdraw_delivery(p_delivery uuid, p_actor uuid, p_reason text)
returns boolean as $$
declare
  v_order uuid;
  v_status delivery_status;
begin
  select order_id into v_order from deliveries where id = p_delivery;
  if not found then raise exception 'DELIVERY_NOT_FOUND'; end if;
  perform 1 from orders where id = v_order for update;
  select status into v_status from deliveries where id = p_delivery for update;
  if v_status = 'cancelled' then return false; end if;
  if v_status in ('delivered', 'rejected') then raise exception 'DELIVERY_CLOSED'; end if;

  update deliveries set status = 'cancelled', closed_reason = p_reason where id = p_delivery;
  insert into delivery_events (delivery_id, actor_id, status, note) values (p_delivery, p_actor, 'cancelled', p_reason);
  update orders set status = 'ready' where id = v_order and status = 'out_for_delivery';
  return true;
end;
$$ language plpgsql set search_path = public;

-- A rider moving their own delivery forward. Repeating a step that already
-- happened (a retry after a lost connection) changes nothing and returns false.
create or replace function rider_update_delivery(p_delivery uuid, p_rider uuid, p_to delivery_status, p_reason text default null)
returns boolean as $$
declare
  v_order uuid;
  v_from delivery_status;
begin
  -- Same answer whether it doesn't exist or belongs to another rider.
  select order_id into v_order from deliveries where id = p_delivery and rider_id = p_rider;
  if not found then raise exception 'DELIVERY_NOT_FOUND'; end if;
  perform 1 from orders where id = v_order for update;
  select status into v_from from deliveries where id = p_delivery for update;

  if v_from = p_to then return false; end if;
  if v_from in ('delivered', 'rejected', 'cancelled') then raise exception 'DELIVERY_CLOSED'; end if;
  if not ((v_from = 'assigned' and p_to in ('accepted', 'rejected'))
       or (v_from = 'accepted' and p_to in ('picked_up', 'rejected'))
       or (v_from = 'picked_up' and p_to = 'out_for_delivery')
       or (v_from = 'out_for_delivery' and p_to = 'delivered')) then
    raise exception 'INVALID_TRANSITION';
  end if;

  update deliveries set
    status = p_to,
    accepted_at = case when p_to = 'accepted' then now() else accepted_at end,
    picked_up_at = case when p_to = 'picked_up' then now() else picked_up_at end,
    started_at = case when p_to = 'out_for_delivery' then now() else started_at end,
    delivered_at = case when p_to = 'delivered' then now() else delivered_at end,
    closed_reason = case when p_to = 'rejected' then p_reason else closed_reason end
  where id = p_delivery;
  insert into delivery_events (delivery_id, actor_id, status, note) values (p_delivery, p_rider, p_to, p_reason);

  if p_to = 'out_for_delivery' then update orders set status = 'out_for_delivery' where id = v_order;
  elsif p_to = 'delivered' then update orders set status = 'completed' where id = v_order;
  end if;
  return true;
end;
$$ language plpgsql set search_path = public;

-- Save a rider's position against every delivery they have on the road.
-- Ignores readings older than the saved one, or under 4 seconds newer.
create or replace function record_rider_location(
  p_rider uuid, p_lat double precision, p_lng double precision,
  p_accuracy double precision, p_heading double precision, p_speed double precision, p_recorded_at timestamptz)
returns table (delivery_id uuid, order_id uuid, customer_id uuid, saved boolean) as $$
#variable_conflict use_column
declare
  v_row record;
begin
  for v_row in
    select d.id, d.order_id from deliveries d
    where d.rider_id = p_rider and d.status = 'out_for_delivery' for share
  loop
    insert into delivery_locations as l (delivery_id, latitude, longitude, accuracy, heading, speed, recorded_at)
      values (v_row.id, p_lat, p_lng, p_accuracy, p_heading, p_speed, p_recorded_at)
      on conflict (delivery_id) do update set
        latitude = excluded.latitude, longitude = excluded.longitude, accuracy = excluded.accuracy,
        heading = excluded.heading, speed = excluded.speed, recorded_at = excluded.recorded_at
      where excluded.recorded_at >= l.recorded_at + interval '4 seconds';
    saved := found;
    delivery_id := v_row.id;
    order_id := v_row.order_id;
    select o.user_id into customer_id from orders o where o.id = v_row.order_id;
    return next;
  end loop;
end;
$$ language plpgsql set search_path = public;

-- ============================================================================
-- ACCESS
-- Only the backend (service role) may touch any of this. RLS is on with no
-- policies, and the functions can't be called with the public key.
-- ============================================================================
alter table riders enable row level security;
alter table deliveries enable row level security;
alter table delivery_events enable row level security;
alter table delivery_locations enable row level security;

revoke all on riders, deliveries, delivery_events, delivery_locations from anon, authenticated;
grant all on riders, deliveries, delivery_events, delivery_locations to service_role;

revoke execute on function
  assign_delivery(uuid, uuid, uuid, uuid),
  withdraw_delivery(uuid, uuid, text),
  rider_update_delivery(uuid, uuid, delivery_status, text),
  record_rider_location(uuid, double precision, double precision, double precision, double precision, double precision, timestamptz)
from public, anon, authenticated;
grant execute on function
  assign_delivery(uuid, uuid, uuid, uuid),
  withdraw_delivery(uuid, uuid, text),
  rider_update_delivery(uuid, uuid, delivery_status, text),
  record_rider_location(uuid, double precision, double precision, double precision, double precision, double precision, timestamptz)
to service_role;

-- Let the API see the new tables straight away.
notify pgrst, 'reload schema';
