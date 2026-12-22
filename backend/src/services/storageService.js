const { v4: uuidv4 } = require('uuid');
const { supabaseAdmin } = require('../config/supabase');
const { AppError } = require('../utils/AppError');

// The stored extension follows the checked type, never the uploaded file name.
const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
const MAX_BYTES = 5 * 1024 * 1024; // 5MB

// Buckets are created once in Supabase Storage (see README setup steps):
// meal-images, gallery, avatars, review-images, promo-images
async function uploadImage(bucket, file, folder = '') {
  if (!file) throw new AppError('No file uploaded.', 400, 'NO_FILE');
  if (!Object.hasOwn(EXTENSIONS, file.mimetype)) {
    throw new AppError('Only JPG, PNG, WEBP or GIF images are allowed.', 400, 'INVALID_FILE_TYPE');
  }
  if (file.size > MAX_BYTES) {
    throw new AppError('Image must be smaller than 5MB.', 400, 'FILE_TOO_LARGE');
  }

  const path = `${folder ? `${folder}/` : ''}${uuidv4()}.${EXTENSIONS[file.mimetype]}`;

  const { error } = await supabaseAdmin.storage.from(bucket).upload(path, file.buffer, {
    contentType: file.mimetype,
    upsert: false,
  });

  if (error) {
    // eslint-disable-next-line no-console
    console.error(`[storage] upload to bucket "${bucket}" failed:`, error.message || error);
    throw new AppError('Image upload failed. Please try again.', 500, 'UPLOAD_FAILED');
  }

  const { data } = supabaseAdmin.storage.from(bucket).getPublicUrl(path);
  return { path, url: data.publicUrl };
}

async function deleteImage(bucket, path) {
  if (!path) return;
  await supabaseAdmin.storage.from(bucket).remove([path]).catch(() => {});
}

module.exports = { uploadImage, deleteImage };
