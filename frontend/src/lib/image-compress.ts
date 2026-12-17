/**
 * Compresses an image File in the browser using an offscreen Canvas
 * before upload so low-bandwidth phones send ~60-150 KB instead of 4+ MB.
 */
async function loadImageSource(
  file: File
): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement on browsers where createImageBitmap rejects
    }
  }

  const url = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not decode image"));
    el.src = url;
  });

  return {
    source: img,
    width: img.naturalWidth || img.width || 800,
    height: img.naturalHeight || img.height || 600,
    cleanup: () => URL.revokeObjectURL(url),
  };
}

export async function compressImageFile(
  file: File,
  maxDimension = 1024,
  quality = 0.7
): Promise<{ blob: Blob; width: number; height: number; originalKb: number; compressedKb: number }> {
  const originalKb = Math.max(1, Math.round(file.size / 1024));
  const { source, width: srcW, height: srcH, cleanup } = await loadImageSource(file);

  try {
    const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { blob: file, width: srcW, height: srcH, originalKb, compressedKb: originalKb };
    }

    ctx.drawImage(source, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve) => {
      canvas.toBlob((b) => resolve(b || file), "image/jpeg", quality);
    });

    return {
      blob,
      width,
      height,
      originalKb,
      compressedKb: Math.max(1, Math.round(blob.size / 1024)),
    };
  } finally {
    cleanup();
  }
}
