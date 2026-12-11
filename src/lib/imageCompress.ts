/**
 * Compresses any uploaded photo (receipt, tool asset, sale photo, portfolio item)
 * into a crisp ~60-110 KB JPEG data URL so it loads fast and fits easily in localStorage or free Firestore.
 */
export function compressPhotoToDataUrl(file: File, maxDim = 900, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const natW = img.naturalWidth || img.width || 800;
        const natH = img.naturalHeight || img.height || 800;
        const scale = Math.min(1, maxDim / Math.max(natW, natH));
        const w = Math.max(16, Math.round(natW * scale));
        const h = Math.max(16, Math.round(natH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Could not load image'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}
