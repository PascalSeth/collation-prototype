import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { getAuthenticatedUser } from '../../../../lib/serverAuth';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const constituencyId = searchParams.get('constituencyId');
    const regionId = searchParams.get('regionId');
    const directOnly = searchParams.get('directOnly') === 'true';
    const eventId = searchParams.get('eventId');

    const currentUser = await getAuthenticatedUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const isFieldRole =
      currentUser?.role === 'COLLATION_AGENT' || currentUser?.role === 'POLLING_OBSERVER';

    const where: any = {};
    if (isFieldRole && currentUser?.assignedStationId) {
      // Field agents strictly see only their designated voting centre
      where.id = currentUser.assignedStationId;
    } else if (
      (isFieldRole || currentUser?.role === 'REGIONAL_COORD') &&
      currentUser?.assignedRegionId
    ) {
      where.OR = [
        { regionId: currentUser.assignedRegionId },
        { constituency: { regionId: currentUser.assignedRegionId } },
      ];
    } else if (isFieldRole) {
      return NextResponse.json([]);
    } else if (constituencyId) {
      where.constituencyId = constituencyId;
    } else if (regionId) {
      if (directOnly) {
        where.regionId = regionId;
        where.constituencyId = null;
      } else {
        where.OR = [
          { regionId },
          { constituency: { regionId } },
        ];
      }
    }

    const stations = await prisma.pollingStation.findMany({
      where,
      include: {
        region: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
        constituency: {
          select: {
            id: true,
            name: true,
            code: true,
            region: {
              select: {
                id: true,
                name: true,
                code: true,
              },
            },
          },
        },
        pinkSheets: eventId ? {
          where: { eventId },
          select: { id: true, status: true }
        } : {
          select: { id: true, status: true }
        },
        _count: {
          select: {
            incidents: true,
          },
        },
      },
      orderBy: [
        { stationNo: 'asc' },
        { centreNo: 'asc' },
        { name: 'asc' },
      ],
    });

    let excludedCodes: string[] = [];
    if (eventId) {
      const ev = await prisma.electionEvent.findUnique({
        where: { id: eventId },
        select: { name: true, scope: true, totalVotingCenters: true, excludedStationCodes: true }
      });
      if (ev) {
        if (ev.excludedStationCodes && ev.excludedStationCodes.length > 0) {
          excludedCodes = ev.excludedStationCodes;
        } else if (ev.totalVotingCenters > 0 && ev.totalVotingCenters < stations.length) {
          let matchedCodes: string[] = [];
          if (ev.scope === 'CONSTITUENCY' || ev.name) {
            const q = (ev.name || '').toLowerCase();
            const matched = stations.filter(s =>
              s.constituency?.name && q.includes(s.constituency.name.toLowerCase())
            );
            if (matched.length > 0) {
              matchedCodes = matched.map(s => s.code);
            }
          }
          if (matchedCodes.length < ev.totalVotingCenters) {
            for (const s of stations) {
              if (!matchedCodes.includes(s.code)) {
                matchedCodes.push(s.code);
                if (matchedCodes.length >= ev.totalVotingCenters) break;
              }
            }
          } else if (matchedCodes.length > ev.totalVotingCenters) {
            matchedCodes = matchedCodes.slice(0, ev.totalVotingCenters);
          }
          const matchedSet = new Set(matchedCodes);
          excludedCodes = stations.filter(s => !matchedSet.has(s.code)).map(s => s.code);
        }
      }
    }

    const includeExcluded = searchParams.get('includeExcluded') === 'true';

    const mapped = stations.map(s => {
      const resolvedRegion = s.region || s.constituency?.region || null;
      return {
        id: s.id,
        code: s.code,
        name: s.name,
        centreNo: s.centreNo,
        stationNo: s.stationNo,
        registeredVoters: s.registeredVoters,
        regionId: resolvedRegion?.id || s.regionId || '',
        regionName: resolvedRegion?.name || '',
        regionCode: resolvedRegion?.code || '',
        constituencyId: s.constituencyId || null,
        constituencyName: s.constituency?.name || '',
        constituencyCode: s.constituency?.code || '',
        pinkSheetsCount: s.pinkSheets.length,
        hasSubmittedPinkSheet: s.pinkSheets.length > 0,
        pinkSheetStatus: s.pinkSheets[0]?.status || null,
        incidentsCount: s._count.incidents,
        isExcluded: excludedCodes.includes(s.code),
      };
    });

    if (eventId && !includeExcluded && excludedCodes.length > 0) {
      const participatingOnly = mapped.filter(s => !s.isExcluded);
      return NextResponse.json(participatingOnly);
    }

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error('Error fetching polling stations:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { constituencyId, regionId, centers, name, code, registeredVoters, centreNo, stationNo } = body;

    if (!constituencyId && !regionId) {
      return NextResponse.json({ error: 'Either Region ID or Constituency ID is required' }, { status: 400 });
    }

    let resolvedRegionId: string | null = regionId || null;
    let resolvedConstituencyId: string | null = null;

    if (constituencyId) {
      const constituency = await prisma.constituency.findUnique({
        where: { id: constituencyId },
      });
      if (!constituency) {
        return NextResponse.json({ error: 'Constituency not found' }, { status: 404 });
      }
      resolvedConstituencyId = constituency.id;
      resolvedRegionId = constituency.regionId;
    } else if (regionId) {
      const region = await prisma.region.findUnique({
        where: { id: regionId },
      });
      if (!region) {
        return NextResponse.json({ error: 'Region not found' }, { status: 404 });
      }
      resolvedRegionId = region.id;
    }

    const createdCenters: any[] = [];

    // Bulk creation support
    if (Array.isArray(centers) && centers.length > 0) {
      for (const item of centers) {
        if (!item.name) continue;
        const cleanName = item.name.trim();
        const baseCode = (item.code || cleanName.toUpperCase().replace(/[^A-Z0-9]/g, '')).slice(0, 6);
        const uniqueCode = item.code ? item.code.trim().toUpperCase() : `${baseCode}_${Math.floor(Math.random() * 900 + 100)}`;
        const voters = parseInt(item.registeredVoters) || 0;
        const parsedCentreNo = item.centreNo !== undefined && item.centreNo !== '' ? parseInt(item.centreNo, 10) : null;
        const parsedStationNo = item.stationNo !== undefined && item.stationNo !== '' ? parseInt(item.stationNo, 10) : null;

        const station = await prisma.pollingStation.create({
          data: {
            name: cleanName,
            code: uniqueCode,
            registeredVoters: voters,
            centreNo: Number.isNaN(parsedCentreNo) ? null : parsedCentreNo,
            stationNo: Number.isNaN(parsedStationNo) ? null : parsedStationNo,
            regionId: resolvedRegionId,
            constituencyId: resolvedConstituencyId,
          },
        });
        createdCenters.push(station);
      }
    } else if (name) {
      // Single creation support
      const cleanName = name.trim();
      const baseCode = (code || cleanName.toUpperCase().replace(/[^A-Z0-9]/g, '')).slice(0, 6);
      const uniqueCode = code ? code.trim().toUpperCase() : `${baseCode}_${Math.floor(Math.random() * 900 + 100)}`;
      const voters = parseInt(registeredVoters) || 0;
      const parsedCentreNo = centreNo !== undefined && centreNo !== '' ? parseInt(centreNo, 10) : null;
      const parsedStationNo = stationNo !== undefined && stationNo !== '' ? parseInt(stationNo, 10) : null;

      const station = await prisma.pollingStation.create({
        data: {
          name: cleanName,
          code: uniqueCode,
          registeredVoters: voters,
          centreNo: Number.isNaN(parsedCentreNo) ? null : parsedCentreNo,
          stationNo: Number.isNaN(parsedStationNo) ? null : parsedStationNo,
          regionId: resolvedRegionId,
          constituencyId: resolvedConstituencyId,
        },
      });
      createdCenters.push(station);
    } else {
      return NextResponse.json({ error: 'Voting center name is required' }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      createdCount: createdCenters.length,
      centers: createdCenters,
    });
  } catch (error: any) {
    console.error('Error creating polling stations:', error);
    if (error.code === 'P2002') {
      return NextResponse.json({ error: 'A voting center with this code already exists.' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Failed to create voting center' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { id, name, code, registeredVoters, centreNo, stationNo } = await request.json();

    if (!id) {
      return NextResponse.json({ error: 'Center ID is required' }, { status: 400 });
    }

    const parsedCentreNo = centreNo !== undefined && centreNo !== '' && centreNo !== null ? parseInt(centreNo, 10) : null;
    const parsedStationNo = stationNo !== undefined && stationNo !== '' && stationNo !== null ? parseInt(stationNo, 10) : null;

    const updated = await prisma.pollingStation.update({
      where: { id },
      data: {
        ...(name ? { name: name.trim() } : {}),
        ...(code ? { code: code.trim().toUpperCase() } : {}),
        ...(registeredVoters !== undefined ? { registeredVoters: parseInt(registeredVoters) || 0 } : {}),
        ...(centreNo !== undefined ? { centreNo: Number.isNaN(parsedCentreNo) ? null : parsedCentreNo } : {}),
        ...(stationNo !== undefined ? { stationNo: Number.isNaN(parsedStationNo) ? null : parsedStationNo } : {}),
      },
    });

    return NextResponse.json({ success: true, center: updated });
  } catch (error: any) {
    console.error('Error updating polling station:', error);
    return NextResponse.json({ error: 'Failed to update voting center' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Center ID is required' }, { status: 400 });
    }

    await prisma.pollingStation.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting polling station:', error);
    return NextResponse.json({ error: 'Failed to delete voting center' }, { status: 500 });
  }
}
