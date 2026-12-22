// Prepares photos for upload. Phone cameras produce 5–12MB files, which the
// server refuses (5MB limit) and which would be slow for customers to load, so
// big photos are scaled down in the browser first.
window.AromaImages = (() => {
  const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  const MAX_ORIGINAL_BYTES = 25 * 1024 * 1024;
  const KEEP_AS_IS_BYTES = 1.5 * 1024 * 1024;
  const MAX_SIDE = 1600;

  async function prepare(file) {
    // ApiError so the message reaches the admin through friendlyError().
    if (!ALLOWED_TYPES.includes(file.type)) throw new ApiError('Only JPG, PNG or WEBP images are allowed.', 400, 'INVALID_FILE_TYPE');
    if (file.size > MAX_ORIGINAL_BYTES) throw new ApiError('Image must be smaller than 25MB.', 400, 'FILE_TOO_LARGE');

    let bitmap;
    try { bitmap = await createImageBitmap(file); } catch { throw new ApiError('This file could not be read as an image. Please try another photo.', 400, 'UNREADABLE_IMAGE'); }
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= KEEP_AS_IS_BYTES) return file;

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // JPEG has no transparency
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    if (!blob) throw new ApiError('This photo could not be prepared for upload. Please try another one.', 400, 'UNREADABLE_IMAGE');
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '') || 'photo'}.jpg`, { type: 'image/jpeg' });
  }

  return { prepare, ALLOWED_TYPES, MAX_ORIGINAL_BYTES };
})();
