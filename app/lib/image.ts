/**
 * Downscaling a photo in the browser before it is uploaded.
 *
 * The same helper the public submission form uses, and for the same reason: a
 * modern phone photo is several megabytes, the API's own cap is 6 MB, and a
 * Vercel function refuses a request body over 4.5 MB before any handler runs.
 * A 1200px JPEG is well under all of those and is more than the site renders.
 *
 * Any failure returns the original file untouched. The server validates the
 * bytes either way, so a passthrough is safe — and failing to optimise should
 * never stop a lead adding someone.
 */

const MAX_IMAGE_EDGE = 1200;
const JPEG_QUALITY = 0.85;

export async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file;

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));

    // Already small enough and not huge on disk: leave it alone.
    if (scale === 1 && file.size < 1_500_000) {
      bitmap.close();
      return file;
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);

    const context = canvas.getContext('2d');
    if (!context) {
      bitmap.close();
      return file;
    }

    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY),
    );
    if (!blob) return file;

    const base = file.name.replace(/\.[^.]+$/, '') || 'photo';
    return new File([blob], `${base}.jpg`, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
