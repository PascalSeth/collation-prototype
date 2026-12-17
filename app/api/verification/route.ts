import { NextResponse } from 'next/server';
import prisma from '../../../lib/prisma';
import { requireRoles } from '../../../lib/serverAuth';

export async function GET(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN', 'REGIONAL_COORD']);
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { searchParams } = new URL(request.url);
    const eventIdParam = searchParams.get('eventId');

    let event = null;
    if (eventIdParam) {
      event = await prisma.electionEvent.findUnique({ where: { id: eventIdParam } });
    }
    if (!event) {
      event = await prisma.electionEvent.findFirst({ where: { status: 'ACTIVE' } });
    }
    if (!event) {
      event = await prisma.electionEvent.findFirst({ orderBy: { eventDate: 'desc' } });
    }

    if (!event) {
      return NextResponse.json({
        eventId: null,
        summary: {
          totalCentres: 0,
          submittedCentres: 0,
          verifiedCentres: 0,
          pendingSheets: 0,
          flaggedSheets: 0,
          totalRegions: 0,
          certifiedRegions: 0,
          readyRegions: 0,
        },
        reviewQueue: [],
        regions: [],
      });
    }

    const excludedSet = new Set(event.excludedStationCodes || []);

    const [allRegions, allSheets, regionalCerts] = await Promise.all([
      prisma.region.findMany({
        include: {
          pollingStations: {
            where: { constituencyId: null },
            orderBy: [{ stationNo: 'asc' }, { centreNo: 'asc' }, { name: 'asc' }],
          },
          constituencies: {
            include: {
              pollingStations: true,
            },
          },
        },
        orderBy: { name: 'asc' },
      }),
      prisma.pinkSheet.findMany({
        where: { eventId: event.id },
        include: {
          pollingStation: {
            include: {
              region: true,
              constituency: { include: { region: true } },
            },
          },
          submittedBy: true,
          voteResults: { include: { candidate: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.regionalCertification.findMany({
        where: { eventId: event.id },
        include: {
          region: true,
          certifiedBy: true,
        },
      }),
    ]);

    const certByRegionId = new Map(regionalCerts.map((c) => [c.regionId, c]));

    // Build full review queue (pending, over-voting, rejected, and verified sheets for auditability)
    const reviewQueue = allSheets
      .filter((ps) => {
        if (auth.user.role === 'REGIONAL_COORD' && auth.user.assignedRegionId) {
          const psRegionId = ps.pollingStation?.regionId || ps.pollingStation?.constituency?.regionId;
          return psRegionId === auth.user.assignedRegionId;
        }
        return true;
      })
      .map((ps) => {
        const votes: Record<string, number> = {};
        ps.voteResults.forEach((vr) => {
          votes[vr.candidate.code] = vr.votesCount;
        });

        const resolvedRegion = ps.pollingStation?.region || ps.pollingStation?.constituency?.region || null;

        return {
          id: ps.id,
          stationCode: ps.pollingStation?.code || '',
          stationName: ps.pollingStation?.name || '',
          stationNo: ps.pollingStation?.stationNo ?? null,
          centreNo: ps.pollingStation?.centreNo ?? null,
          registeredVoters: ps.pollingStation?.registeredVoters || 0,
          constituency: ps.pollingStation?.constituency?.name || '',
          regionId: resolvedRegion?.id || '',
          region: resolvedRegion?.name || '',
          regionCode: resolvedRegion?.code || '',
          submittedById: ps.submittedById,
          submittedBy: ps.submittedBy?.name || '',
          submittedAt: ps.createdAt.toISOString().replace('T', ' ').slice(0, 16),
          updatedAt: ps.updatedAt.toISOString().replace('T', ' ').slice(0, 16),
          totalCast: ps.totalVotesCast,
          rejected: ps.rejectedVotes,
          valid: ps.validVotes,
          status: ps.status,
          overVoting: ps.overVotingFlag,
          images: ps.imageUrls || [],
          votes,
        };
      });

    // Build per-region readiness & certification state across all 16 regions
    let totalCentresAll = 0;
    let submittedCentresAll = 0;
    let verifiedCentresAll = 0;
    let certifiedRegionsCount = 0;
    let readyRegionsCount = 0;

    const regions = allRegions
      .filter((reg) => {
        if (auth.user.role === 'REGIONAL_COORD' && auth.user.assignedRegionId) {
          return reg.id === auth.user.assignedRegionId;
        }
        return true;
      })
      .map((reg) => {
        const directStations = reg.pollingStations.filter((s) => !excludedSet.has(s.code));
        const constituencyStations = reg.constituencies.flatMap((c) =>
          c.pollingStations.filter((s) => !excludedSet.has(s.code))
        );
        const participatingStations = [...directStations, ...constituencyStations];
        const totalCentres = participatingStations.length;
        const maxVoters = participatingStations.reduce((sum, s) => sum + (s.registeredVoters || 0), 0);

        const regSheets = allSheets.filter((ps) => {
          const psRegionId = ps.pollingStation?.regionId || ps.pollingStation?.constituency?.regionId;
          return psRegionId === reg.id;
        });

        const submittedCentres = regSheets.length;
        const verifiedCentres = regSheets.filter((s) => s.status === 'VERIFIED').length;
        const pendingCentres = regSheets.filter((s) => s.status === 'PENDING').length;
        const flaggedCentres = regSheets.filter((s) => s.overVotingFlag || s.status === 'REJECTED').length;

        const validVotes = regSheets
          .filter((s) => s.status !== 'REJECTED')
          .reduce((sum, s) => sum + s.validVotes, 0);
        const totalCast = regSheets
          .filter((s) => s.status !== 'REJECTED')
          .reduce((sum, s) => sum + s.totalVotesCast, 0);

        const cert = certByRegionId.get(reg.id) || null;
        const isReadyToCertify = totalCentres > 0 && verifiedCentres === totalCentres && flaggedCentres === 0;

        totalCentresAll += totalCentres;
        submittedCentresAll += submittedCentres;
        verifiedCentresAll += verifiedCentres;
        if (cert?.status === 'CERTIFIED') certifiedRegionsCount++;
        if (isReadyToCertify && cert?.status !== 'CERTIFIED') readyRegionsCount++;

        let readiness: 'CERTIFIED' | 'REJECTED' | 'READY' | 'BLOCKED' | 'IN_PROGRESS' | 'AWAITING' = 'AWAITING';
        if (cert?.status === 'CERTIFIED') {
          readiness = 'CERTIFIED';
        } else if (cert?.status === 'REJECTED') {
          readiness = 'REJECTED';
        } else if (flaggedCentres > 0) {
          readiness = 'BLOCKED';
        } else if (isReadyToCertify) {
          readiness = 'READY';
        } else if (submittedCentres > 0) {
          readiness = 'IN_PROGRESS';
        }

        return {
          id: reg.id,
          code: reg.code,
          name: reg.name,
          totalCentres,
          submittedCentres,
          verifiedCentres,
          pendingCentres,
          flaggedCentres,
          maxVoters,
          validVotes,
          totalCast,
          isReadyToCertify,
          readiness,
          certification: cert
            ? {
                id: cert.id,
                status: cert.status,
                certifiedBy: cert.certifiedBy?.name || 'HQ Officer',
                certifiedAt: cert.certifiedAt ? cert.certifiedAt.toISOString().replace('T', ' ').slice(0, 16) : '',
                notes: cert.notes || '',
              }
            : null,
        };
      });

    const pendingCount = reviewQueue.filter((s) => s.status === 'PENDING').length;
    const flaggedCount = reviewQueue.filter((s) => s.overVoting || s.status === 'REJECTED').length;

    return NextResponse.json({
      eventId: event.id,
      summary: {
        totalCentres: totalCentresAll,
        submittedCentres: submittedCentresAll,
        verifiedCentres: verifiedCentresAll,
        pendingSheets: pendingCount,
        flaggedSheets: flaggedCount,
        totalRegions: regions.length,
        certifiedRegions: certifiedRegionsCount,
        readyRegions: readyRegionsCount,
      },
      reviewQueue,
      regions,
    });
  } catch (error) {
    console.error('Error fetching verification data:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN', 'REGIONAL_COORD']);
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { regionId, regionCode, status, notes, eventId } = await request.json();

    if ((!regionId && !regionCode) || !status) {
      return NextResponse.json({ error: 'Region and certification status are required.' }, { status: 400 });
    }

    if (status !== 'CERTIFIED' && status !== 'REJECTED') {
      return NextResponse.json({ error: 'Status must be CERTIFIED or REJECTED.' }, { status: 400 });
    }

    const region = await prisma.region.findFirst({
      where: regionId ? { id: regionId } : { OR: [{ code: regionCode }, { name: regionCode }] },
      include: {
        pollingStations: { where: { constituencyId: null } },
        constituencies: { include: { pollingStations: true } },
      },
    });

    if (!region) {
      return NextResponse.json({ error: 'Region not found.' }, { status: 404 });
    }

    // Jurisdiction enforcement for Regional Coordinators
    if (auth.user.role === 'REGIONAL_COORD' && auth.user.assignedRegionId) {
      if (region.id !== auth.user.assignedRegionId) {
        return NextResponse.json(
          {
            error: `Jurisdiction Error: You are assigned to ${auth.user.assignedRegion?.name || 'your region'} and cannot certify other regions.`,
          },
          { status: 403 }
        );
      }
    }

    let targetEvent = null;
    if (eventId) {
      targetEvent = await prisma.electionEvent.findUnique({ where: { id: eventId } });
    }
    if (!targetEvent) {
      targetEvent = await prisma.electionEvent.findFirst({ where: { status: 'ACTIVE' } });
    }
    if (!targetEvent) {
      return NextResponse.json({ error: 'No active election event found.' }, { status: 400 });
    }

    // Integrity Guardrail: Before certifying a region, all participating centres in the region must be VERIFIED with 0 over-voting flags
    if (status === 'CERTIFIED') {
      const excludedSet = new Set(targetEvent.excludedStationCodes || []);
      const participatingStations = [
        ...region.pollingStations.filter((s) => !excludedSet.has(s.code)),
        ...region.constituencies.flatMap((c) => c.pollingStations.filter((s) => !excludedSet.has(s.code))),
      ];

      const regSheets = await prisma.pinkSheet.findMany({
        where: {
          eventId: targetEvent.id,
          pollingStationId: { in: participatingStations.map((s) => s.id) },
        },
      });

      const flagged = regSheets.filter((s) => s.overVotingFlag || s.status === 'REJECTED');
      if (flagged.length > 0) {
        return NextResponse.json(
          {
            error: `Cannot certify ${region.name}: ${flagged.length} voting centre return(s) have unresolved over-voting or rejection flags.`,
          },
          { status: 400 }
        );
      }

      const verifiedCount = regSheets.filter((s) => s.status === 'VERIFIED').length;
      if (participatingStations.length === 0) {
        return NextResponse.json(
          { error: `Cannot certify ${region.name}: no participating voting centres configured.` },
          { status: 400 }
        );
      }
      if (verifiedCount < participatingStations.length) {
        const remaining = participatingStations.length - verifiedCount;
        return NextResponse.json(
          {
            error: `Cannot certify ${region.name}: ${remaining} of ${participatingStations.length} voting centre(s) are not yet verified. Verify every centre's pink sheet first.`,
          },
          { status: 400 }
        );
      }
    }

    const cert = await prisma.regionalCertification.upsert({
      where: {
        eventId_regionId: {
          eventId: targetEvent.id,
          regionId: region.id,
        },
      },
      update: {
        status,
        certifiedAt: new Date(),
        certifiedById: auth.user.id,
        notes: typeof notes === 'string' ? notes.trim() : null,
      },
      create: {
        eventId: targetEvent.id,
        regionId: region.id,
        status,
        certifiedAt: new Date(),
        certifiedById: auth.user.id,
        notes: typeof notes === 'string' ? notes.trim() : null,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: auth.user.id,
        action: status === 'CERTIFIED' ? 'Regional Collation Certified' : 'Regional Collation Rejected',
        actionLabel: status === 'CERTIFIED' ? 'Certified' : 'Rejected',
        targetEntity: 'Region',
        targetId: `${region.name} (${region.code})`,
        reason:
          (typeof notes === 'string' && notes.trim()) ||
          `Supervisor (${auth.user.name}) marked ${region.name} regional collation as ${status}.`,
      },
    });

    return NextResponse.json(cert);
  } catch (error) {
    console.error('Error certifying region:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
