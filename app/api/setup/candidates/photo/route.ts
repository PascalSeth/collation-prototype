import { NextResponse } from 'next/server';
import { createSupabaseAdmin } from '../../../../../lib/supabase/server';
import {
  buildCandidatePhotoPath,
  CANDIDATE_PHOTOS_BUCKET,
  getCandidatePhotoExtension,
  isAllowedCandidatePhotoType,
  MAX_PHOTO_BYTES,
} from '../../../../../lib/candidate-photo';

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file');
    const code = formData.get('code');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Photo file is required' }, { status: 400 });
    }

    if (typeof code !== 'string' || !code.trim()) {
      return NextResponse.json({ error: 'Candidate code is required for upload' }, { status: 400 });
    }

    if (!isAllowedCandidatePhotoType(file.type)) {
      return NextResponse.json(
        { error: 'Invalid file type. Use JPEG, PNG, WebP, or GIF.' },
        { status: 400 }
      );
    }

    if (file.size > MAX_PHOTO_BYTES) {
      return NextResponse.json({ error: 'Photo must be 5 MB or smaller' }, { status: 400 });
    }

    const extension = getCandidatePhotoExtension(file.type);
    const photoPath = buildCandidatePhotoPath(code.trim(), extension);
    const buffer = Buffer.from(await file.arrayBuffer());

    const supabase = createSupabaseAdmin();

    // Ensure bucket exists and is public
    const { data: buckets } = await supabase.storage.listBuckets();
    if (!buckets?.some(b => b.name === CANDIDATE_PHOTOS_BUCKET)) {
      await supabase.storage.createBucket(CANDIDATE_PHOTOS_BUCKET, { public: true });
    }

    const { error } = await supabase.storage
      .from(CANDIDATE_PHOTOS_BUCKET)
      .upload(photoPath, buffer, {
        contentType: file.type,
        upsert: true,
      });

    if (error) {
      console.error('Supabase upload error:', error);
      return NextResponse.json({ error: 'Failed to upload photo to Supabase storage' }, { status: 500 });
    }

    const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publicUrl = `${baseUrl}/storage/v1/object/public/${CANDIDATE_PHOTOS_BUCKET}/${photoPath}`;

    return NextResponse.json({ photoPath, photoUrl: publicUrl });
  } catch (error) {
    console.error('Error uploading candidate photo:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
