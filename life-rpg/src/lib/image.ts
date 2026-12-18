/**
 * Compresión de imágenes en el dispositivo. Las imágenes se guardan como data
 * URL en IndexedDB, así que se reducen antes de guardarse.
 */

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen. Usa un archivo PNG, JPG o WebP.'));
    };
    img.src = url;
  });
}

function toDataUrl(canvas: HTMLCanvasElement, quality: number): string {
  const webp = canvas.toDataURL('image/webp', quality);
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', quality);
}

export interface CompressOptions {
  /** Lado máximo en píxeles. */
  maxSize: number;
  quality?: number;
  /** Recorta al centro en un cuadrado (avatares). */
  square?: boolean;
  /** Tamaño máximo del resultado en bytes aproximados. */
  maxBytes?: number;
}

export async function compressImage(file: File, { maxSize, quality = 0.82, square = false, maxBytes = 1_500_000 }: CompressOptions): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('El archivo no es una imagen.');
  if (file.size > 25_000_000) throw new Error('La imagen supera los 25 MB.');
  const img = await loadImage(file);
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (square) {
    const side = Math.min(sw, sh);
    sx = (sw - side) / 2;
    sy = (sh - side) / 2;
    sw = side;
    sh = side;
  }
  const scale = Math.min(1, maxSize / Math.max(sw, sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Tu navegador no permite procesar imágenes.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  let q = quality;
  let url = toDataUrl(canvas, q);
  // Base64 ocupa ~4/3 del binario.
  while (url.length * 0.75 > maxBytes && q > 0.4) {
    q -= 0.12;
    url = toDataUrl(canvas, q);
  }
  if (url.length * 0.75 > maxBytes) throw new Error('La imagen sigue siendo demasiado grande tras comprimirla.');
  return url;
}
