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

export function isRemoteStorageUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim().toLowerCase();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

export function isSupabaseStorageUrl(url?: string | null): boolean {
  if (!isRemoteStorageUrl(url)) return false;
  return (url || '').toLowerCase().includes('/storage/v1/object/');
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

  const base = (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  )
    .trim()
    .replace(/\/$/, '');

  if (!base) {
    return null;
  }

  const cleanPath = trimmed.replace(/^\//, '');

  return `${base}/storage/v1/object/public/${IMAGES_BUCKET}/${cleanPath}`;
}

/**
 * Picks the highest-priority photo URL from candidates:
 * 1. Supabase Storage URL (highest precedence)
 * 2. Any other remote HTTP(S) URL
 * 3. Relative storage path resolved to Supabase Storage
 * 4. Local `/uploads/...` or `/candidates/...` fallback
 */
export function pickPreferredPhotoUrl(...sources: Array<string | null | undefined>): string {
  const resolved = sources
    .map((s) => resolveCandidatePhotoUrl(s))
    .filter((s): s is string => Boolean(s));

  const supabaseHit = resolved.find((u) => isSupabaseStorageUrl(u));
  if (supabaseHit) return supabaseHit;

  const remoteHit = resolved.find((u) => isRemoteStorageUrl(u));
  if (remoteHit) return remoteHit;

  const localUpload = resolved.find((u) => u.startsWith('/uploads/'));
  if (localUpload) return localUpload;

  return resolved[0] || '';
}

export function buildCandidatePhotoPath(code: string, extension: string): string {
  const safeCode = code.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const stamp = Date.now();
  const random = Math.random().toString(36).slice(2, 8);
  return `${safeCode}/${stamp}-${random}.${extension}`;
}

export { MAX_PHOTO_BYTES };
