// Live updates over Server-Sent Events. Browsers hold one GET /stream open and
// the server pushes to it; pages also poll, so a dropped stream only means a
// slower update, never a missing one.
//
// Connections live in this process's memory. If the API is ever run as several
// instances, a page connected to another instance falls back to its polling.

const HEARTBEAT_MS = 25 * 1000;
const MAX_AGE_MS = 10 * 60 * 1000; // then the browser reconnects, which re-checks the session
const MAX_PER_USER = 6;

const clients = new Set();

const write = (client, event, data) => client.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

function subscribe(req, res) {
  const { role } = req.user.profile;
  const client = {
    res,
    userId: req.user.id,
    isStaff: ['staff', 'manager', 'admin', 'super_admin'].includes(role),
  };

  const own = [...clients].filter((c) => c.userId === client.userId);
  if (own.length >= MAX_PER_USER) own[0].res.end();

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform', // no-transform also keeps compression from buffering it
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 4000\n');
  write(client, 'ready', {});
  clients.add(client);

  const heartbeat = setInterval(() => write(client, 'ping', {}), HEARTBEAT_MS);
  const expiry = setTimeout(() => res.end(), MAX_AGE_MS);
  res.on('close', () => {
    clearInterval(heartbeat);
    clearTimeout(expiry);
    clients.delete(client);
  });
}

// `to` lists who may see the event besides staff. An event only ever reaches
// staff and the people named.
function publish(event, data, to = []) {
  clients.forEach((client) => {
    if (client.isStaff || to.includes(client.userId)) write(client, event, data);
  });
}

module.exports = { subscribe, publish };
