import { NextResponse } from 'next/server';
import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import {
  createSupabaseAdmin,
  getSupabaseUrl,
  isSupabaseStorageConfigured,
} from '../../../lib/supabase/server';
import { IMAGES_BUCKET } from '../../../lib/candidate-photo';

export async function POST(request: Request) {
  try {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch (parseErr: unknown) {
      console.error('FormData parsing error (likely body size exceeded limit):', parseErr);
      return NextResponse.json(
        { error: 'Image file is too large (exceeds maximum limit of 10MB). Please select a smaller or compressed file.' },
        { status: 400 }
      );
    }

    const file = formData.get('file');
    const rawFolder = (formData.get('folder') as string) || 'general';
    const folder = rawFolder.replace(/[^a-zA-Z0-9_-]/g, '') || 'general';

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Image file is required' }, { status: 400 });
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json(
        { error: 'Invalid file type. Supported formats: JPEG, PNG, WebP, GIF.' },
        { status: 400 }
      );
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'Image file must be 10 MB or smaller' }, { status: 400 });
    }

    const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'jpg';
    const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9]/g, '_').toLowerCase().slice(0, 40) || 'image';
    const rand = Math.random().toString(36).slice(2, 8);
    const fileName = `${folder}/${Date.now()}_${rand}_${cleanName}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    // Primary: Upload to Supabase Storage when configured
    if (isSupabaseStorageConfigured()) {
      try {
        const supabase = createSupabaseAdmin();
        const baseUrl = getSupabaseUrl()!;

        const { data: buckets } = await supabase.storage.listBuckets();
        if (!buckets?.some((b) => b.name === IMAGES_BUCKET)) {
          await supabase.storage.createBucket(IMAGES_BUCKET, { public: true });
        }

        const { error } = await supabase.storage
          .from(IMAGES_BUCKET)
          .upload(fileName, buffer, {
            contentType: file.type,
            upsert: true,
          });

        if (!error) {
          const publicUrl = `${baseUrl}/storage/v1/object/public/${IMAGES_BUCKET}/${fileName}`;
          return NextResponse.json({
            success: true,
            bucket: IMAGES_BUCKET,
            path: fileName,
            url: publicUrl,
          });
        }

        console.error('Supabase image upload error (falling back to local public/uploads):', error);
      } catch (supaErr) {
        console.error('Supabase storage unavailable (falling back to local public/uploads):', supaErr);
      }
    }

    // Fallback: Save into public/uploads/<folder>/
    const localUrl = `/uploads/${fileName}`;
    const fullDiskPath = path.join(process.cwd(), 'public', 'uploads', fileName);
    await mkdir(path.dirname(fullDiskPath), { recursive: true });
    await writeFile(fullDiskPath, buffer);

    return NextResponse.json({
      success: true,
      bucket: 'local',
      path: localUrl,
      url: localUrl,
    });
  } catch (error: unknown) {
    console.error('Error uploading image:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
