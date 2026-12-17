import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { FOCUS_CANDIDATE } from '../../../../lib/focusCandidate';
import {
  getSupabaseCandidatePhotoMap,
  resolvePreferredCandidatePhoto,
} from '../../../../lib/supabase/candidatePhotos';

export async function GET() {
  try {
    const candidate = await prisma.candidate.findFirst({
      where: {
        OR: [
          { code: FOCUS_CANDIDATE.code },
          { name: { contains: 'NII TAN', mode: 'insensitive' } },
        ],
      },
      include: {
        events: {
          orderBy: { event: { eventDate: 'desc' } },
          take: 1,
          select: { ballotPosition: true },
        },
      },
    });

    const supabasePhotoMap = await getSupabaseCandidatePhotoMap([
      candidate?.code || FOCUS_CANDIDATE.code,
    ]);

    const photoUrl =
      resolvePreferredCandidatePhoto(
        candidate?.code || FOCUS_CANDIDATE.code,
        candidate?.photoUrl,
        supabasePhotoMap
      ) || FOCUS_CANDIDATE.photoUrl;

    return NextResponse.json({
      code: candidate?.code || FOCUS_CANDIDATE.code,
      name: candidate?.name || FOCUS_CANDIDATE.fullName,
      shortName: candidate?.shortName || FOCUS_CANDIDATE.shortName,
      ballotPosition: candidate?.events[0]?.ballotPosition ?? FOCUS_CANDIDATE.ballotPosition,
      photoUrl,
    });
  } catch (error) {
    console.error('Error fetching public focus candidate:', error);
    return NextResponse.json({
      code: FOCUS_CANDIDATE.code,
      name: FOCUS_CANDIDATE.fullName,
      shortName: FOCUS_CANDIDATE.shortName,
      ballotPosition: FOCUS_CANDIDATE.ballotPosition,
      photoUrl: FOCUS_CANDIDATE.photoUrl,
    });
  }
}
