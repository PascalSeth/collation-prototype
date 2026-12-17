import {
  CANDIDATE_PHOTOS_BUCKET,
  isSupabaseStorageUrl,
  resolveCandidatePhotoUrl,
} from '../candidate-photo';
import {
  createSupabaseAdmin,
  getSupabaseUrl,
  isSupabaseStorageConfigured,
} from './server';

interface CachedStorageMap {
  expiresAt: number;
  byCode: Map<string, string>;
}

const CACHE_TTL_MS = 30_000;
let storageCache: CachedStorageMap | null = null;

export function invalidateSupabasePhotoCache(): void {
  storageCache = null;
}

/**
 * Inspects Supabase Storage bucket `images` for candidate folders (e.g. `NEC-08/<file>`)
 * and returns the latest public URL per candidate code so Supabase Storage always
 * takes precedence over seeded local `/candidates/...` files.
 */
export async function getSupabaseCandidatePhotoMap(
  codes?: string[]
): Promise<Map<string, string>> {
  const now = Date.now();
  if (storageCache && storageCache.expiresAt > now) {
    return storageCache.byCode;
  }

  const byCode = new Map<string, string>();
  if (!isSupabaseStorageConfigured()) {
    return byCode;
  }

  try {
    const supabase = createSupabaseAdmin();
    const baseUrl = getSupabaseUrl();
    if (!baseUrl) return byCode;

    // List top-level folders/objects in the `images` bucket
    const { data: rootEntries, error: rootErr } = await supabase.storage
      .from(CANDIDATE_PHOTOS_BUCKET)
      .list('', { limit: 200 });

    if (rootErr || !rootEntries) {
      return byCode;
    }

    const codeSet = codes ? new Set(codes.map((c) => c.toUpperCase())) : null;

    // Top-level files directly matching a candidate code (e.g. NEC-08.jpg)
    for (const entry of rootEntries) {
      if (!entry.name) continue;
      if (entry.id) {
        const stem = entry.name.replace(/\.[^.]+$/, '').toUpperCase();
        if (!codeSet || codeSet.has(stem)) {
          byCode.set(
            stem,
            `${baseUrl}/storage/v1/object/public/${CANDIDATE_PHOTOS_BUCKET}/${entry.name}`
          );
        }
      }
    }

    // Folders named after candidate codes (e.g. `NEC-08/`)
    const folderNames = rootEntries
      .filter((e) => !e.id && e.name)
      .map((e) => e.name)
      .filter((name) => !codeSet || codeSet.has(name.toUpperCase()));

    await Promise.all(
      folderNames.map(async (folder) => {
        const { data: files } = await supabase.storage
          .from(CANDIDATE_PHOTOS_BUCKET)
          .list(folder, {
            limit: 20,
            sortBy: { column: 'created_at', order: 'desc' },
          });

        const latest = (files || []).find((f) => f.name && !f.name.startsWith('.'));
        if (latest) {
          const publicUrl = `${baseUrl}/storage/v1/object/public/${CANDIDATE_PHOTOS_BUCKET}/${folder}/${latest.name}`;
          byCode.set(folder.toUpperCase(), publicUrl);
        }
      })
    );

    storageCache = { expiresAt: now + CACHE_TTL_MS, byCode };
  } catch (err) {
    console.error('Supabase candidate photo lookup failed (using DB/local fallback):', err);
  }

  return byCode;
}

/**
 * Resolves a candidate's display photo with strict Supabase Storage precedence:
 * 1. Explicit Supabase Storage URL stored in DB
 * 2. Relative storage path stored in DB (resolved to Supabase Storage)
 * 3. Latest uploaded image found in Supabase Storage bucket for this candidate's code
 * 4. Local `/uploads/...` or `/candidates/...` fallback
 */
export function resolvePreferredCandidatePhoto(
  code: string | null | undefined,
  dbPhotoUrl: string | null | undefined,
  supabasePhotoMap?: Map<string, string>
): string {
  const resolvedDb = resolveCandidatePhotoUrl(dbPhotoUrl);

  // 1 & 2: Already a Supabase Storage URL (either explicit or resolved from relative storage path)
  if (isSupabaseStorageUrl(resolvedDb)) {
    return resolvedDb!;
  }

  // 3: Check live Supabase Storage map by candidate code (overrides local `/candidates/...`)
  if (code && supabasePhotoMap) {
    const storageHit = supabasePhotoMap.get(code.toUpperCase());
    if (storageHit) return storageHit;
  }

  // 4: Remote non-Supabase URL or local fallback
  return resolvedDb || '';
}
