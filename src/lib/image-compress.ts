/**
 * Compresses an image File in the browser using an offscreen Canvas
 * before upload so low-bandwidth phones send ~60-150 KB instead of 4+ MB.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 1024,
  quality = 0.7
): Promise<{ blob: Blob; width: number; height: number; originalKb: number; compressedKb: number }> {
  const originalKb = Math.round(file.size / 1024);

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return { blob: file, width: bitmap.width, height: bitmap.height, originalKb, compressedKb: originalKb };
  }

  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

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
}
