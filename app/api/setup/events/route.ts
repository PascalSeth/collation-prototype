import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { requireRoles } from '../../../../lib/serverAuth';
import { resolveCandidatePhotoUrl } from '../../../../lib/candidate-photo';
import {
  getSupabaseCandidatePhotoMap,
  resolvePreferredCandidatePhoto,
} from '../../../../lib/supabase/candidatePhotos';

export async function GET() {
  try {
    const dbEvents = await prisma.electionEvent.findMany({
      include: {
        eventType: true,
        candidates: {
          include: {
            candidate: true
          },
          orderBy: { ballotPosition: 'asc' }
        },
        _count: {
          select: {
            candidates: true,
            pinkSheets: { where: { status: { not: 'REJECTED' } } },
          }
        }
      },
      orderBy: { eventDate: 'desc' }
    });

    const totalInSystem = await prisma.pollingStation.count();
    const regionsCount = await prisma.region.count();
    const allCodes = Array.from(
      new Set(dbEvents.flatMap((e) => e.candidates.map((ec) => ec.candidate.code)))
    );
    const supabasePhotoMap = await getSupabaseCandidatePhotoMap(allCodes);

    const mappedEvents = dbEvents.map(e => {
      let statusStr: 'Active' | 'Upcoming' | 'Completed' | 'Archived' = 'Upcoming';
      if (e.status === 'ACTIVE') statusStr = 'Active';
      if (e.status === 'COMPLETED') statusStr = 'Completed';

      const excludedList = e.excludedStationCodes || [];
      const calculatedParticipating = Math.max(0, totalInSystem - excludedList.length);
      const effectiveTotalCenters = e.totalVotingCenters && e.totalVotingCenters > 0
        ? Math.min(e.totalVotingCenters, totalInSystem)
        : calculatedParticipating;

      return {
        id: e.id,
        name: e.name,
        type: e.eventType?.name || '',
        date: e.eventDate.toISOString().split('T')[0],
        status: statusStr,
        totalCenters: effectiveTotalCenters,
        systemTotalCenters: totalInSystem,
        excludedStationCodes: excludedList,
        excludedCount: excludedList.length,
        participatingCentersCount: calculatedParticipating,
        reportingCenters: e._count.pinkSheets || 0,
        totalCandidates: e._count.candidates,
        totalRegions: regionsCount,
        isActive: e.status === 'ACTIVE',
        scope: e.scope || '',
        registeredMembers: e.registeredMembers,
        description: e.description || '',
        candidates: e.candidates.map(ec => {
          const preferredPhoto =
            resolvePreferredCandidatePhoto(ec.candidate.code, ec.candidate.photoUrl, supabasePhotoMap) ||
            resolveCandidatePhotoUrl(ec.candidate.photoUrl) ||
            ec.candidate.photoUrl ||
            '';
          return {
            id: ec.candidate.id,
            name: ec.candidate.name,
            shortName: ec.candidate.shortName,
            code: ec.candidate.code,
            colorHex: ec.candidate.colorHex,
            photoUrl: preferredPhoto,
            photoPath: preferredPhoto || ec.candidate.photoUrl || '',
            currentRole: ec.candidate.currentRole || '',
            ballotPosition: ec.ballotPosition
          };
        })
      };
    });

    return NextResponse.json(mappedEvents);
  } catch (error: any) {
    console.error('Error getting setup events:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const reqBody = await request.json();
    const { name, type, date, status, scope, totalVotingCenters, totalCenters, registeredMembers, description, excludedStationCodes } = reqBody;

    if (!name || !type || !date) {
      return NextResponse.json({ error: 'Name, type, and date are required' }, { status: 400 });
    }

    const eventType = await prisma.eventType.findFirst({
      where: { name: type }
    });

    if (!eventType) {
      return NextResponse.json({ error: `Event Type "${type}" not found` }, { status: 400 });
    }

    const totalInSystem = await prisma.pollingStation.count();

    let dbStatus: 'UPCOMING' | 'ACTIVE' | 'COMPLETED' = 'UPCOMING';
    if (status === 'Active') dbStatus = 'ACTIVE';
    if (status === 'Completed') dbStatus = 'COMPLETED';

    const excludedList: string[] = Array.isArray(excludedStationCodes) ? excludedStationCodes : [];
    const maxPermitted = Math.max(0, totalInSystem - excludedList.length);

    let centersCount = maxPermitted;
    if (totalVotingCenters !== undefined && totalVotingCenters !== '' && parseInt(String(totalVotingCenters), 10) > 0) {
      centersCount = Math.min(parseInt(String(totalVotingCenters), 10), maxPermitted);
    } else if (totalCenters !== undefined && totalCenters !== '' && parseInt(String(totalCenters), 10) > 0) {
      centersCount = Math.min(parseInt(String(totalCenters), 10), maxPermitted);
    }

    const regMembers = registeredMembers !== undefined && registeredMembers !== '' ? parseInt(String(registeredMembers), 10) : 0;

    const slug = name.toLowerCase().replace(/[^a-z0-9]/g, '-') + '-' + Date.now();
    const newEvent = await prisma.electionEvent.create({
      data: {
        slug,
        name,
        eventTypeId: eventType.id,
        status: dbStatus,
        eventDate: new Date(date),
        scope: scope || '',
        totalVotingCenters: centersCount,
        excludedStationCodes: excludedList,
        registeredMembers: isNaN(regMembers) ? 0 : regMembers,
        description: description || '',
      }
    });

    return NextResponse.json(newEvent);
  } catch (error: any) {
    console.error('Error creating event:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const reqBody = await request.json();
    const { id, name, type, date, status, scope, totalVotingCenters, totalCenters, registeredMembers, description, excludedStationCodes } = reqBody;

    if (!id || !name || !type || !date) {
      return NextResponse.json({ error: 'ID, name, type, and date are required' }, { status: 400 });
    }

    const eventType = await prisma.eventType.findFirst({
      where: { name: type }
    });

    if (!eventType) {
      return NextResponse.json({ error: `Event Type "${type}" not found` }, { status: 400 });
    }

    const totalInSystem = await prisma.pollingStation.count();

    let dbStatus: 'UPCOMING' | 'ACTIVE' | 'COMPLETED' = 'UPCOMING';
    if (status === 'Active') dbStatus = 'ACTIVE';
    if (status === 'Completed') dbStatus = 'COMPLETED';

    const excludedList: string[] | undefined = Array.isArray(excludedStationCodes) ? excludedStationCodes : undefined;
    const currentEvent = await prisma.electionEvent.findUnique({ where: { id } });
    const finalExcluded = excludedList !== undefined ? excludedList : (currentEvent?.excludedStationCodes || []);
    const maxPermitted = Math.max(0, totalInSystem - finalExcluded.length);

    let centersCount = maxPermitted;
    if (totalVotingCenters !== undefined && totalVotingCenters !== '' && parseInt(String(totalVotingCenters), 10) > 0) {
      centersCount = Math.min(parseInt(String(totalVotingCenters), 10), maxPermitted);
    } else if (totalCenters !== undefined && totalCenters !== '' && parseInt(String(totalCenters), 10) > 0) {
      centersCount = Math.min(parseInt(String(totalCenters), 10), maxPermitted);
    }

    const regMembers = registeredMembers !== undefined && registeredMembers !== '' ? parseInt(String(registeredMembers), 10) : 0;

    const updatedEvent = await prisma.electionEvent.update({
      where: { id },
      data: {
        name,
        eventTypeId: eventType.id,
        status: dbStatus,
        eventDate: new Date(date),
        scope: scope || '',
        totalVotingCenters: centersCount,
        excludedStationCodes: finalExcluded,
        registeredMembers: isNaN(regMembers) ? 0 : regMembers,
        description: description || '',
      }
    });

    return NextResponse.json(updatedEvent);
  } catch (error: any) {
    console.error('Error updating event:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const { id, isActive } = await request.json();

    if (!id) {
      return NextResponse.json({ error: 'Event ID is required' }, { status: 400 });
    }

    if (isActive) {
      await prisma.electionEvent.updateMany({
        where: { status: 'ACTIVE' },
        data: { status: 'COMPLETED' }
      });

      const updated = await prisma.electionEvent.update({
        where: { id },
        data: { status: 'ACTIVE' }
      });
      return NextResponse.json(updated);
    } else {
      const updated = await prisma.electionEvent.update({
        where: { id },
        data: { status: 'UPCOMING' }
      });
      return NextResponse.json(updated);
    }
  } catch (error: any) {
    console.error('Error toggling event active:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Event ID is required' }, { status: 400 });
    }

    await prisma.electionEvent.delete({
      where: { id }
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting event:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
