import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { createSupabaseAdmin, isSupabaseStorageConfigured } from '../../../../lib/supabase/server';
import {
  CANDIDATE_PHOTOS_BUCKET,
  resolveCandidatePhotoUrl,
} from '../../../../lib/candidate-photo';
import {
  getSupabaseCandidatePhotoMap,
  invalidateSupabasePhotoCache,
  resolvePreferredCandidatePhoto,
} from '../../../../lib/supabase/candidatePhotos';

function mapCandidate(
  c: {
    id: string;
    name: string;
    shortName: string;
    code: string;
    currentRole: string;
    colorHex: string;
    photoUrl: string | null;
    events: {
      eventId: string;
      ballotPosition: number;
      event: { name: string } | null;
    }[];
  },
  supabasePhotoMap?: Map<string, string>
) {
  const preferredPhoto =
    resolvePreferredCandidatePhoto(c.code, c.photoUrl, supabasePhotoMap) ||
    resolveCandidatePhotoUrl(c.photoUrl) ||
    c.photoUrl ||
    '';

  return {
    id: c.id,
    name: c.name,
    shortName: c.shortName,
    code: c.code,
    currentRole: c.currentRole || '',
    colorHex: c.colorHex,
    photoUrl: preferredPhoto,
    events: c.events.map(ec => ({
      eventId: ec.eventId,
      eventName: ec.event?.name || '',
      ballotPosition: ec.ballotPosition,
    })),
  };
}

function extractSupabaseStoragePath(photoUrl: string): string | null {
  const marker = `/storage/v1/object/public/${CANDIDATE_PHOTOS_BUCKET}/`;
  const idx = photoUrl.indexOf(marker);
  if (idx !== -1) {
    return photoUrl.slice(idx + marker.length);
  }
  if (
    photoUrl.startsWith('http://') ||
    photoUrl.startsWith('https://') ||
    photoUrl.startsWith('/')
  ) {
    return null;
  }
  return photoUrl;
}

async function deleteStoredPhoto(photoUrl: string | null | undefined) {
  if (!photoUrl) return;
  const storagePath = extractSupabaseStoragePath(photoUrl);
  if (!storagePath) return;

  if (!isSupabaseStorageConfigured()) return;

  try {
    const supabase = createSupabaseAdmin();
    await supabase.storage.from(CANDIDATE_PHOTOS_BUCKET).remove([storagePath]);
    invalidateSupabasePhotoCache();
  } catch (error) {
    console.error('Failed to delete candidate photo from storage:', error);
  }
}

export async function GET() {
  try {
    const dbCandidates = await prisma.candidate.findMany({
      include: {
        events: {
          include: {
            event: true,
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    const supabasePhotoMap = await getSupabaseCandidatePhotoMap(
      dbCandidates.map((c) => c.code)
    );

    return NextResponse.json(dbCandidates.map((c) => mapCandidate(c, supabasePhotoMap)));
  } catch (error) {
    console.error('Error getting candidates:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { name, shortName, code, currentRole, colorHex, photoUrl, eventLinks } =
      await request.json();

    if (!name || !shortName || !code) {
      return NextResponse.json(
        { error: 'Name, ballot name, and abbreviation code are required' },
        { status: 400 }
      );
    }

    const existing = await prisma.candidate.findUnique({
      where: { code: code.toUpperCase().trim() },
    });

    if (existing) {
      return NextResponse.json(
        { error: `A candidate with abbreviation code "${code}" already exists` },
        { status: 400 }
      );
    }

    const newCandidate = await prisma.candidate.create({
      data: {
        name,
        shortName,
        code: code.toUpperCase().trim(),
        currentRole: currentRole || '',
        colorHex: colorHex || '#10b981',
        photoUrl: photoUrl || null,
      },
    });

    if (Array.isArray(eventLinks) && eventLinks.length > 0) {
      const validLinks = eventLinks.filter((link: { eventId?: string }) => link.eventId);
      if (validLinks.length > 0) {
        await prisma.eventCandidate.createMany({
          data: validLinks.map((link: { eventId: string; ballotPosition?: string | number }) => ({
            eventId: link.eventId,
            candidateId: newCandidate.id,
            ballotPosition: link.ballotPosition ? parseInt(String(link.ballotPosition)) : 1,
          })),
        });
      }
    }

    return NextResponse.json(newCandidate);
  } catch (error) {
    console.error('Error creating candidate:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { id, name, shortName, code, currentRole, colorHex, photoUrl, eventLinks } =
      await request.json();

    if (!id || !name || !shortName || !code) {
      return NextResponse.json(
        { error: 'ID, name, ballot name, and abbreviation code are required' },
        { status: 400 }
      );
    }

    const existing = await prisma.candidate.findFirst({
      where: {
        code: code.toUpperCase().trim(),
        NOT: { id },
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: `A candidate with abbreviation code "${code}" already exists` },
        { status: 400 }
      );
    }

    const current = await prisma.candidate.findUnique({ where: { id } });
    if (!current) {
      return NextResponse.json({ error: 'Candidate not found' }, { status: 404 });
    }

    const nextPhotoUrl = photoUrl || null;
    if (current.photoUrl && current.photoUrl !== nextPhotoUrl) {
      await deleteStoredPhoto(current.photoUrl);
    }

    const updated = await prisma.candidate.update({
      where: { id },
      data: {
        name,
        shortName,
        code: code.toUpperCase().trim(),
        currentRole: currentRole || '',
        colorHex: colorHex || '#10b981',
        photoUrl: nextPhotoUrl,
      },
    });

    await prisma.eventCandidate.deleteMany({
      where: { candidateId: id },
    });

    if (Array.isArray(eventLinks) && eventLinks.length > 0) {
      const validLinks = eventLinks.filter((link: { eventId?: string }) => link.eventId);
      if (validLinks.length > 0) {
        await prisma.eventCandidate.createMany({
          data: validLinks.map((link: { eventId: string; ballotPosition?: string | number }) => ({
            eventId: link.eventId,
            candidateId: id,
            ballotPosition: link.ballotPosition ? parseInt(String(link.ballotPosition)) : 1,
          })),
        });
      }
    }

    invalidateSupabasePhotoCache();
    return NextResponse.json(updated);
  } catch (error) {
    console.error('Error updating candidate:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Candidate ID is required' }, { status: 400 });
    }

    const current = await prisma.candidate.findUnique({ where: { id } });
    if (current?.photoUrl) {
      await deleteStoredPhoto(current.photoUrl);
    }

    await prisma.candidate.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting candidate:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
