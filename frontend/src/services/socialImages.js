export async function prepareChatImage(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || !file.size || file.size > 8 * 1024 * 1024) throw new Error('Choose a PNG, JPG or WebP image up to 8 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let output = canvas.toDataURL('image/jpeg', 0.82);
    if (output.length > 1000000) output = canvas.toDataURL('image/jpeg', 0.58);
    if (output.length > 1000000) throw new Error('This image is too detailed to share. Try a smaller image.');
    return output;
  } finally { bitmap.close(); }
}
