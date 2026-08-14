export const IMAGES_BUCKET = 'images';
export const CANDIDATE_PHOTOS_BUCKET = 'images';

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB

export function isAllowedCandidatePhotoType(mimeType: string): boolean {
  return ALLOWED_IMAGE_TYPES.has(mimeType);
}

export function getCandidatePhotoExtension(mimeType: string): string {
  switch (mimeType) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    default:
      return 'jpg';
  }
}

/** Resolve a stored path (or legacy local/URL value) to a display URL. */
export function resolveCandidatePhotoUrl(photoPath?: string | null): string | null {
  if (!photoPath || typeof photoPath !== 'string') return null;
  const trimmed = photoPath.trim();
  if (!trimmed) return null;

  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:')
  ) {
    return trimmed;
  }

  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://iqowjgbxmjxiadbsokpy.supabase.co').replace(/\/$/, '');
  const cleanPath = trimmed.replace(/^\//, '');

  return `${base}/storage/v1/object/public/${IMAGES_BUCKET}/${cleanPath}`;
}

export function buildCandidatePhotoPath(code: string, extension: string): string {
  const safeCode = code.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const stamp = Date.now();
  const random = Math.random().toString(36).slice(2, 8);
  return `${safeCode}/${stamp}-${random}.${extension}`;
}

export { MAX_PHOTO_BYTES };
