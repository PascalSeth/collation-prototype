import { NextResponse } from 'next/server';
import { createSupabaseAdmin } from '../../../lib/supabase/server';
import { IMAGES_BUCKET } from '../../../lib/candidate-photo';

export async function POST(request: Request) {
  try {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch (parseErr: any) {
      console.error('FormData parsing error (likely body size exceeded limit):', parseErr);
      return NextResponse.json(
        { error: 'Image file is too large (exceeds maximum limit of 10MB). Please select a smaller or compressed file.' },
        { status: 400 }
      );
    }

    const file = formData.get('file');
    const folder = (formData.get('folder') as string) || 'general';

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

    const supabase = createSupabaseAdmin();

    // 1. Ensure the 'images' bucket exists and is public
    const { data: buckets } = await supabase.storage.listBuckets();
    if (!buckets?.some(b => b.name === IMAGES_BUCKET)) {
      await supabase.storage.createBucket(IMAGES_BUCKET, { public: true });
    }

    // 2. Build unique filename
    const ext = file.name.split('.').pop() || 'jpg';
    const cleanName = file.name.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
    const fileName = `${folder}/${Date.now()}_${cleanName}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    // 3. Upload file to Supabase Storage 'images' bucket
    const { data, error } = await supabase.storage
      .from(IMAGES_BUCKET)
      .upload(fileName, buffer, {
        contentType: file.type,
        upsert: true,
      });

    if (error) {
      console.error('Supabase image upload error:', error);
      return NextResponse.json({ error: 'Failed to upload image to Supabase Storage' }, { status: 500 });
    }

    // 4. Resolve public URL
    const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publicUrl = `${baseUrl}/storage/v1/object/public/${IMAGES_BUCKET}/${fileName}`;

    return NextResponse.json({
      success: true,
      bucket: IMAGES_BUCKET,
      path: fileName,
      url: publicUrl,
    });
  } catch (error: any) {
    console.error('Error uploading image:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
