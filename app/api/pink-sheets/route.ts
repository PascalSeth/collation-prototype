import { NextResponse } from 'next/server';
import prisma from '../../../lib/prisma';
import { getAuthenticatedUser, requireRoles } from '../../../lib/serverAuth';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const eventIdParam = searchParams.get('eventId');
    const statusParam = searchParams.get('status');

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
      return NextResponse.json([]);
    }

    const whereClause: any = { eventId: event.id };
    if (statusParam && statusParam !== 'All') {
      whereClause.status = statusParam;
    }

    const dbPinkSheets = await prisma.pinkSheet.findMany({
      where: whereClause,
      include: {
        pollingStation: {
          include: {
            constituency: {
              include: { region: true }
            }
          }
        },
        submittedBy: true,
        voteResults: {
          include: { candidate: true }
        }
      },
      orderBy: { updatedAt: 'desc' }
    });

    // Fetch audit logs for PinkSheet revisions & approvals
    const auditLogs = await prisma.auditLog.findMany({
      where: { targetEntity: 'PinkSheet' },
      include: { user: true },
      orderBy: { createdAt: 'desc' }
    });

    const mapped = dbPinkSheets.map((ps: any) => {
      const votesBreakdown: Record<string, number> = {};
      ps.voteResults.forEach((vr: any) => {
        votesBreakdown[vr.candidate.code] = vr.votesCount;
      });

      const stationCode = ps.pollingStation?.code || '';
      const stationName = ps.pollingStation?.name || '';

      // Find all related audit logs for this station
      const stationLogs = auditLogs.filter((l: any) =>
        l.targetId.includes(stationCode) || l.targetId.includes(stationName)
      );

      const latestRevisionLog = stationLogs.find((l: any) => l.action === 'Pink Sheet Revised');

      let beforeVotes: Record<string, number> | null = null;
      let afterVotes: Record<string, number> | null = null;

      if (latestRevisionLog?.beforeValue) {
        try { beforeVotes = JSON.parse(latestRevisionLog.beforeValue); } catch (e) {}
      }
      if (latestRevisionLog?.afterValue) {
        try { afterVotes = JSON.parse(latestRevisionLog.afterValue); } catch (e) {}
      }

      return {
        id: ps.id,
        stationCode: ps.pollingStation?.code || '',
        stationName: ps.pollingStation?.name || '',
        constituency: ps.pollingStation?.constituency?.name || '',
        region: ps.pollingStation?.constituency?.region?.name || '',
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
        submissionMethod: ps.submissionMethod,
        votes: votesBreakdown,
        isRevised: !!latestRevisionLog,
        revisionReason: latestRevisionLog?.reason || null,
        revisionDate: latestRevisionLog ? latestRevisionLog.createdAt.toISOString().replace('T', ' ').slice(0, 16) : null,
        beforeVotes,
        afterVotes,
        auditHistory: stationLogs.map((l: any) => ({
          id: l.id,
          user: l.user?.name || 'System Supervisor',
          action: l.action,
          actionLabel: l.actionLabel,
          reason: l.reason,
          time: l.createdAt.toISOString().replace('T', ' ').slice(0, 16),
        }))
      };
    });

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error('Error fetching pink sheets:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const {
      eventId,
      stationCode,
      submittedById,
      totalVotesCast,
      rejectedVotes,
      validVotes,
      votes,
      imageUrls,
      submissionMethod,
      revisionReason,
    } = await request.json();

    const currentUser = await getAuthenticatedUser();
    let userId = currentUser?.id || submittedById;
    if (!userId) {
      const adminUser = await prisma.user.findFirst({ where: { email: 'admin@ndc.gh' } });
      userId = adminUser?.id;
    }

    // Auto-bind allocated station for field observers & collation agents if allocated
    let targetStationCode = stationCode;
    if (currentUser && (currentUser.role === 'COLLATION_AGENT' || currentUser.role === 'POLLING_OBSERVER')) {
      if (currentUser.assignedStation?.code) {
        targetStationCode = currentUser.assignedStation.code;
      }
    }

    if (!targetStationCode) {
      return NextResponse.json({ error: 'Polling Station Code is required' }, { status: 400 });
    }

    const station = await prisma.pollingStation.findFirst({
      where: { OR: [{ id: targetStationCode }, { code: targetStationCode }, { name: targetStationCode }] }
    });

    if (!station) {
      return NextResponse.json({ error: `Polling station "${targetStationCode}" not found` }, { status: 404 });
    }

    let targetEventId = eventId;
    if (!targetEventId) {
      const activeEv = await prisma.electionEvent.findFirst({ where: { status: 'ACTIVE' } });
      targetEventId = activeEv?.id;
    }

    if (!targetEventId) {
      return NextResponse.json({ error: 'No active election event found' }, { status: 400 });
    }

    const targetEvent = await prisma.electionEvent.findUnique({
      where: { id: targetEventId },
      select: { name: true, scope: true, totalVotingCenters: true, excludedStationCodes: true }
    });

    if (targetEvent && targetEvent.excludedStationCodes && targetEvent.excludedStationCodes.includes(station.code)) {
      return NextResponse.json({
        error: `Station "${station.name}" (${station.code}) is not participating in election event "${targetEvent.name}".`
      }, { status: 400 });
    }

    const cast = parseInt(totalVotesCast) || 0;
    const rej = parseInt(rejectedVotes) || 0;
    const val = parseInt(validVotes) || 0;
    const centerRegisteredVoters = station.registeredVoters || 0;
    const overVotingFlag = centerRegisteredVoters > 0 && cast > centerRegisteredVoters;

    // Check if Pink Sheet already exists for this station to prevent duplicates & conflicts
    const existingPinkSheet = await prisma.pinkSheet.findUnique({
      where: {
        eventId_pollingStationId: {
          eventId: targetEventId,
          pollingStationId: station.id
        }
      },
      include: {
        voteResults: {
          include: { candidate: true }
        }
      }
    });

    if (existingPinkSheet) {
      // Station already has a result sheet — user MUST provide a revision reason
      if (!revisionReason || !revisionReason.trim()) {
        return NextResponse.json({
          error: `A result statement already exists for station ${station.name} (${station.code}). Please specify a mandatory reason for revising these results.`,
          isDuplicate: true,
          existingSheet: {
            id: existingPinkSheet.id,
            totalCast: existingPinkSheet.totalVotesCast,
            rejected: existingPinkSheet.rejectedVotes,
            valid: existingPinkSheet.validVotes,
            images: existingPinkSheet.imageUrls,
          }
        }, { status: 400 });
      }

      // Collect previous votes for Audit Log
      const previousVotesMap: Record<string, number> = {};
      existingPinkSheet.voteResults.forEach(vr => {
        previousVotesMap[vr.candidate.code] = vr.votesCount;
      });

      // Combine previous and new document image URLs if provided
      const mergedImages = Array.from(new Set([...(existingPinkSheet.imageUrls || []), ...(imageUrls || [])]));

      // Update existing Pink Sheet
      const updatedPinkSheet = await prisma.pinkSheet.update({
        where: { id: existingPinkSheet.id },
        data: {
          totalVotesCast: cast,
          rejectedVotes: rej,
          validVotes: val,
          overVotingFlag,
          imageUrls: mergedImages,
          status: overVotingFlag ? 'REJECTED' : 'PENDING',
          updatedAt: new Date(),
        }
      });

      // Re-create Vote Results
      await prisma.voteResult.deleteMany({
        where: { pinkSheetId: existingPinkSheet.id }
      });

      if (votes && typeof votes === 'object') {
        for (const [candCode, count] of Object.entries(votes)) {
          const cand = await prisma.candidate.findFirst({
            where: { OR: [{ code: candCode }, { id: candCode }] }
          });
          if (cand) {
            await prisma.voteResult.create({
              data: {
                pinkSheetId: existingPinkSheet.id,
                candidateId: cand.id,
                votesCount: parseInt(String(count)) || 0,
              }
            });
          }
        }
      }

      // Create Audit Log for revision & evidence
      if (userId) {
        await prisma.auditLog.create({
          data: {
            userId,
            action: 'Pink Sheet Revised',
            actionLabel: 'Correction',
            targetEntity: 'PinkSheet',
            targetId: `${station.name} (${station.code})`,
            reason: revisionReason.trim(),
            beforeValue: JSON.stringify(previousVotesMap),
            afterValue: JSON.stringify(votes),
          }
        });
      }

      return NextResponse.json({
        ...updatedPinkSheet,
        isRevised: true,
        message: 'Statement of Poll updated and revision audit log recorded cleanly.'
      });
    }

    // Creating initial Pink Sheet submission
    const newPinkSheet = await prisma.pinkSheet.create({
      data: {
        eventId: targetEventId,
        pollingStationId: station.id,
        submittedById: userId,
        totalVotesCast: cast,
        rejectedVotes: rej,
        validVotes: val,
        overVotingFlag,
        imageUrls: imageUrls || [],
        submissionMethod: submissionMethod || 'APP',
        status: overVotingFlag ? 'REJECTED' : 'PENDING',
      }
    });

    // Auto-log Incident if total votes cast exceeds center registered voters parameter
    if (overVotingFlag && userId) {
      await prisma.incident.create({
        data: {
          pollingStationId: station.id,
          pinkSheetId: newPinkSheet.id,
          reportedById: userId,
          issue: `Over-voting: Total votes cast (${cast.toLocaleString()}) exceeds registered voters limit (${centerRegisteredVoters.toLocaleString()}) at ${station.name} (${station.code})`,
          severity: 'CRITICAL',
          status: 'PENDING',
          notes: `Automated center parameter check flagged over-voting discrepancy.`
        }
      });
    }

    if (votes && typeof votes === 'object') {
      for (const [candCode, count] of Object.entries(votes)) {
        const cand = await prisma.candidate.findFirst({
          where: { OR: [{ code: candCode }, { id: candCode }] }
        });
        if (cand) {
          await prisma.voteResult.create({
            data: {
              pinkSheetId: newPinkSheet.id,
              candidateId: cand.id,
              votesCount: parseInt(String(count)) || 0,
            }
          });
        }
      }
    }

    return NextResponse.json(newPinkSheet);
  } catch (error: any) {
    console.error('Error creating/updating pink sheet:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN', 'REGIONAL_COORD']);
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { id, status, supervisorNotes } = await request.json();

    if (!id || !status) {
      return NextResponse.json({ error: 'PinkSheet ID and status are required' }, { status: 400 });
    }

    const ps = await prisma.pinkSheet.findUnique({
      where: { id },
      include: {
        pollingStation: {
          include: {
            constituency: {
              include: { region: true }
            }
          }
        }
      }
    });

    if (!ps) {
      return NextResponse.json({ error: 'Pink Sheet not found' }, { status: 404 });
    }

    // Segregation of Duties: Approver cannot be the same user who submitted the statement
    if (ps.submittedById === auth.user.id) {
      return NextResponse.json({
        error: 'Segregation of Duties Violation: You cannot approve, verify, or reject a Statement of Poll that you submitted yourself. Approval requires an independent supervisor or administrator.'
      }, { status: 403 });
    }

    // Regional Jurisdiction Check: Regional Coordinators can only approve within their assigned region
    if (auth.user.role === 'REGIONAL_COORD' && auth.user.assignedRegionId) {
      const stationRegionId = ps.pollingStation?.constituency?.regionId;
      if (stationRegionId && stationRegionId !== auth.user.assignedRegionId) {
        return NextResponse.json({
          error: `Jurisdiction Error: You are assigned as coordinator for ${auth.user.assignedRegion?.name || 'your region'} and cannot verify statements from other regions.`
        }, { status: 403 });
      }
    }

    // Check if statement is already in the requested state
    if (ps.status === status) {
      return NextResponse.json({
        ...ps,
        message: `Statement is already ${status.toLowerCase()}.`
      });
    }

    const updated = await prisma.pinkSheet.update({
      where: { id },
      data: { status }
    });

    // Audit Log for Supervisor Approval / Denial Decision
    await prisma.auditLog.create({
      data: {
        userId: auth.user.id,
        action: status === 'VERIFIED' ? 'Revision Approved by Supervisor' : 'Revision Denied by Supervisor',
        actionLabel: status === 'VERIFIED' ? 'Approved' : 'Denied',
        targetEntity: 'PinkSheet',
        targetId: `${ps.pollingStation?.name || 'Station'} (${ps.pollingStation?.code || 'ID'})`,
        reason: supervisorNotes || `Supervisor (${auth.user.name}) marked result statement status as ${status}.`,
      }
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('Error updating pink sheet status:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
