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

    const currentUser = await getAuthenticatedUser();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const isFieldRole =
      currentUser.role === 'COLLATION_AGENT' || currentUser.role === 'POLLING_OBSERVER';

    const whereClause: Record<string, unknown> = { eventId: event.id };
    if (statusParam && statusParam !== 'All') {
      whereClause.status = statusParam;
    }
    if (isFieldRole && currentUser.assignedStationId) {
      // Field agents only see pink sheets for their designated centre
      whereClause.pollingStationId = currentUser.assignedStationId;
    } else if (
      (isFieldRole || currentUser.role === 'REGIONAL_COORD') &&
      currentUser.assignedRegionId
    ) {
      whereClause.pollingStation = {
        OR: [
          { regionId: currentUser.assignedRegionId },
          { constituency: { regionId: currentUser.assignedRegionId } },
        ],
      };
    } else if (isFieldRole) {
      // Field role with no assignment: show nothing rather than everything
      return NextResponse.json([]);
    }

    const dbPinkSheets = await prisma.pinkSheet.findMany({
      where: whereClause,
      include: {
        pollingStation: {
          include: {
            region: true,
            constituency: {
              include: { region: true },
            },
          },
        },
        submittedBy: true,
        voteResults: {
          include: { candidate: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const auditLogs = await prisma.auditLog.findMany({
      where: { targetEntity: 'PinkSheet' },
      include: { user: true },
      orderBy: { createdAt: 'desc' },
    });

    const mapped = dbPinkSheets.map((ps) => {
      const votesBreakdown: Record<string, number> = {};
      ps.voteResults.forEach((vr) => {
        votesBreakdown[vr.candidate.code] = vr.votesCount;
      });

      const stationCode = ps.pollingStation?.code || '';
      const stationName = ps.pollingStation?.name || '';

      const stationLogs = auditLogs.filter(
        (l) => l.targetId.includes(stationCode) || (stationName && l.targetId.includes(stationName))
      );

      const revisionLogs = stationLogs.filter((l) => l.action === 'Pink Sheet Revised');
      const latestRevisionLog = revisionLogs[0];

      const parseVotesJson = (raw?: string | null): Record<string, number> | null => {
        if (!raw) return null;
        try {
          return JSON.parse(raw);
        } catch {
          return null;
        }
      };

      const beforeVotes = parseVotesJson(latestRevisionLog?.beforeValue);
      const afterVotes = parseVotesJson(latestRevisionLog?.afterValue);

      return {
        id: ps.id,
        stationCode,
        stationName,
        centreNo: ps.pollingStation?.centreNo ?? null,
        stationNo: ps.pollingStation?.stationNo ?? null,
        registeredVoters: ps.pollingStation?.registeredVoters || 0,
        constituency: ps.pollingStation?.constituency?.name || '',
        region: ps.pollingStation?.region?.name || ps.pollingStation?.constituency?.region?.name || '',
        regionCode: ps.pollingStation?.region?.code || ps.pollingStation?.constituency?.region?.code || '',
        submittedById: ps.submittedById,
        submittedBy: ps.submittedBy?.name || '',
        submittedAt: ps.createdAt.toISOString().replace('T', ' ').slice(0, 16),
        updatedAt: ps.updatedAt.toISOString().replace('T', ' ').slice(0, 16),
        totalCast: ps.totalVotesCast,
        rejected: ps.rejectedVotes,
        spoiled: ps.spoiledVotes || 0,
        valid: ps.validVotes,
        status: ps.status,
        overVoting: ps.overVotingFlag,
        images: ps.imageUrls || [],
        submissionMethod: ps.submissionMethod,
        votes: votesBreakdown,
        isRevised: revisionLogs.length > 0,
        revisionCount: revisionLogs.length,
        revisionReason: latestRevisionLog?.reason || null,
        revisionDate: latestRevisionLog ? latestRevisionLog.createdAt.toISOString().replace('T', ' ').slice(0, 16) : null,
        beforeVotes,
        afterVotes,
        auditHistory: stationLogs.map((l) => ({
          id: l.id,
          user: l.user?.name || 'System Supervisor',
          userRole: l.user?.role || null,
          action: l.action,
          actionLabel: l.actionLabel,
          reason: l.reason,
          beforeVotes: parseVotesJson(l.beforeValue),
          afterVotes: parseVotesJson(l.afterValue),
          time: l.createdAt.toISOString().replace('T', ' ').slice(0, 16),
        })),
      };
    });

    return NextResponse.json(mapped);
  } catch (error) {
    console.error('Error fetching pink sheets:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      eventId,
      stationCode,
      submittedById,
      rejectedVotes,
      spoiledVotes,
      votes,
      imageUrls,
      submissionMethod,
      revisionReason,
    } = body;

    const currentUser = await getAuthenticatedUser();
    let userId = currentUser?.id || submittedById;
    if (!userId) {
      const adminUser = await prisma.user.findFirst({ where: { email: 'admin@ndc.gh' } });
      userId = adminUser?.id;
    }

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized: unable to identify submitting user.' }, { status: 401 });
    }

    // Check system-wide governance settings (resultsLocked, requirePhotoUpload)
    const sysSettings = await prisma.systemSetting.findMany({
      where: { key: { in: ['resultsLocked', 'requirePhotoUpload'] } },
    });
    const settingsMap = new Map(sysSettings.map((s) => [s.key, s.value]));

    if (settingsMap.get('resultsLocked') === 'true' && currentUser?.role !== 'SUPER_ADMIN') {
      return NextResponse.json(
        { error: 'Results collation is currently locked by HQ administration. New submissions and revisions are disabled.' },
        { status: 403 }
      );
    }

    if (
      submissionMethod === 'CSV_IMPORT' &&
      currentUser?.role !== 'SUPER_ADMIN' &&
      currentUser?.role !== 'HQ_ADMIN'
    ) {
      return NextResponse.json(
        { error: 'Forbidden: Only HQ Admin and Super Admin can import CSV results.' },
        { status: 403 }
      );
    }

    const isFieldRole = currentUser && (currentUser.role === 'COLLATION_AGENT' || currentUser.role === 'POLLING_OBSERVER');

    // Strict designated-centre enforcement for field agents & observers
    let targetStationCode = stationCode;
    if (isFieldRole && currentUser.assignedStation?.code) {
      if (
        stationCode &&
        stationCode !== currentUser.assignedStation.code &&
        stationCode !== currentUser.assignedStationId
      ) {
        return NextResponse.json(
          {
            error: `Forbidden: You can only submit results for your designated centre (${currentUser.assignedStation.name}).`,
          },
          { status: 403 }
        );
      }
      targetStationCode = currentUser.assignedStation.code;
    }

    if (!targetStationCode) {
      return NextResponse.json({ error: 'Voting centre / polling station is required.' }, { status: 400 });
    }

    const station = await prisma.pollingStation.findFirst({
      where: { OR: [{ id: targetStationCode }, { code: targetStationCode }, { name: targetStationCode }] },
      include: { region: true, constituency: true },
    });

    if (!station) {
      return NextResponse.json({ error: `Voting centre "${targetStationCode}" not found.` }, { status: 404 });
    }

    // Regional Coordinator jurisdiction enforcement
    if (currentUser?.role === 'REGIONAL_COORD' && currentUser.assignedRegionId) {
      const stationRegionId = station.regionId || station.constituency?.regionId;
      if (stationRegionId && stationRegionId !== currentUser.assignedRegionId) {
        return NextResponse.json(
          { error: `Jurisdiction Error: You can only submit returns for centres in ${currentUser.assignedRegion?.name || 'your assigned region'}.` },
          { status: 403 }
        );
      }
    }

    let targetEventId = eventId;
    if (!targetEventId) {
      const activeEv = await prisma.electionEvent.findFirst({ where: { status: 'ACTIVE' } });
      targetEventId = activeEv?.id;
    }

    if (!targetEventId) {
      return NextResponse.json({ error: 'No active election event found.' }, { status: 400 });
    }

    const targetEvent = await prisma.electionEvent.findUnique({
      where: { id: targetEventId },
      include: {
        candidates: {
          include: { candidate: true },
        },
      },
    });

    if (!targetEvent) {
      return NextResponse.json({ error: 'Target election event not found.' }, { status: 404 });
    }

    if (targetEvent.excludedStationCodes?.includes(station.code)) {
      return NextResponse.json(
        { error: `Centre "${station.name}" (${station.code}) is not participating in "${targetEvent.name}".` },
        { status: 400 }
      );
    }

    // Authoritative server-side math calculation (never trust client-submitted totals)
    // Official Pink Sheet rule: Total Votes in Box = Valid + Rejected (Spoiled ballots are tracked separately from Section C)
    const rej = Math.max(0, Math.floor(Number(rejectedVotes) || 0));
    const spoiled = Math.max(0, Math.floor(Number(spoiledVotes) || 0));
    const eventCandidates = targetEvent.candidates.map((ec) => ec.candidate);
    const candidateByCodeOrId = new Map<string, { id: string; code: string }>();
    for (const c of eventCandidates) {
      candidateByCodeOrId.set(c.code, { id: c.id, code: c.code });
      candidateByCodeOrId.set(c.id, { id: c.id, code: c.code });
    }

    const normalizedVotesByCode: Record<string, number> = {};
    const voteRowsToInsert: { candidateId: string; votesCount: number }[] = [];
    const seenCandidateIds = new Set<string>();

    if (votes && typeof votes === 'object') {
      for (const [key, rawCount] of Object.entries(votes as Record<string, unknown>)) {
        const parsed = Math.floor(Number(rawCount) || 0);
        if (parsed < 0) {
          return NextResponse.json({ error: 'Candidate vote counts cannot be negative.' }, { status: 400 });
        }
        const matched = candidateByCodeOrId.get(key);
        if (matched && !seenCandidateIds.has(matched.id)) {
          seenCandidateIds.add(matched.id);
          normalizedVotesByCode[matched.code] = parsed;
          voteRowsToInsert.push({ candidateId: matched.id, votesCount: parsed });
        }
      }
    }

    // Ensure every contesting candidate in the event has an entry (default 0)
    for (const c of eventCandidates) {
      if (!seenCandidateIds.has(c.id)) {
        normalizedVotesByCode[c.code] = 0;
        voteRowsToInsert.push({ candidateId: c.id, votesCount: 0 });
      }
    }

    const val = voteRowsToInsert.reduce((sum, r) => sum + r.votesCount, 0);
    const cast = val + rej;
    const centerMaxVoters = station.registeredVoters || 0;
    const overVotingFlag = centerMaxVoters > 0 && cast > centerMaxVoters;
    const incomingImages: string[] = Array.isArray(imageUrls)
      ? imageUrls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      : [];
    if (incomingImages.length > 2) {
      return NextResponse.json(
        { error: 'Maximum of 2 pink sheet photos (Page 1 & Page 2) allowed.' },
        { status: 400 }
      );
    }

    const afterVotesMap: Record<string, number> = {
      ...normalizedVotesByCode,
      REJECTED: rej,
      SPOILED: spoiled,
    };

    const effectiveRevisionReason =
      revisionReason && String(revisionReason).trim()
        ? String(revisionReason).trim()
        : 'Updated vote counts';

    // Atomic transaction with generous wait/timeout + transient concurrency retry:
    // prevents P2028 pool timeouts or P2002/P2034 double-tap races when 20+ agents submit at once.
    const runTx = () =>
      prisma.$transaction(
        async (tx) => {
          const existingPinkSheet = await tx.pinkSheet.findUnique({
            where: {
              eventId_pollingStationId: {
                eventId: targetEventId,
                pollingStationId: station.id,
              },
            },
            include: {
              voteResults: {
                include: { candidate: true },
              },
            },
          });

          const isRevision = Boolean(existingPinkSheet);
          // Agents can always edit when a change happens, as long as they provide a reason
          if (isRevision && isFieldRole && (!revisionReason || !String(revisionReason).trim())) {
            throw new Error('REVISION_REASON_REQUIRED');
          }

          const mergedImages = (existingPinkSheet
            ? Array.from(new Set([...(existingPinkSheet.imageUrls || []), ...incomingImages]))
            : incomingImages
          ).slice(-2);

          // Agent submissions go to PENDING for Admin approval; Admin/Supervisor direct entries are VERIFIED.
          // Even when over-voting/variance is detected, keep results in the system for live tracking (do not auto-reject);
          // overVotingFlag + an automatic Critical Incident alert admins to the variance.
          const nextStatus = isFieldRole ? 'PENDING' : 'VERIFIED';

          const previousVotesMap: Record<string, number> = {};
          if (existingPinkSheet) {
            existingPinkSheet.voteResults.forEach((vr) => {
              previousVotesMap[vr.candidate.code] = vr.votesCount;
            });
            previousVotesMap.REJECTED = existingPinkSheet.rejectedVotes || 0;
            previousVotesMap.SPOILED = existingPinkSheet.spoiledVotes || 0;
          }

          const savedSheet = await tx.pinkSheet.upsert({
            where: {
              eventId_pollingStationId: {
                eventId: targetEventId,
                pollingStationId: station.id,
              },
            },
            update: {
              totalVotesCast: cast,
              rejectedVotes: rej,
              spoiledVotes: spoiled,
              validVotes: val,
              overVotingFlag,
              imageUrls: mergedImages,
              status: nextStatus,
              updatedAt: new Date(),
            },
            create: {
              eventId: targetEventId,
              pollingStationId: station.id,
              submittedById: userId,
              totalVotesCast: cast,
              rejectedVotes: rej,
              spoiledVotes: spoiled,
              validVotes: val,
              overVotingFlag,
              imageUrls: incomingImages,
              submissionMethod: submissionMethod || 'APP',
              status: nextStatus,
            },
          });

          // Atomically replace all VoteResults inside the same transaction
          await tx.voteResult.deleteMany({
            where: { pinkSheetId: savedSheet.id },
          });

          if (voteRowsToInsert.length > 0) {
            await tx.voteResult.createMany({
              data: voteRowsToInsert.map((r) => ({
                pinkSheetId: savedSheet.id,
                candidateId: r.candidateId,
                votesCount: r.votesCount,
              })),
            });
          }

          if (overVotingFlag) {
            await tx.incident.create({
              data: {
                pollingStationId: station.id,
                pinkSheetId: savedSheet.id,
                reportedById: userId,
                issue: `${isRevision ? 'Over-voting on Revision' : 'Over-voting'}: ${cast.toLocaleString()} votes cast exceeds album max (${centerMaxVoters.toLocaleString()}) at ${station.name} (${station.code})`,
                severity: 'CRITICAL',
                status: 'PENDING',
                notes: `Automated integrity check flagged over-voting (+${(cast - centerMaxVoters).toLocaleString()} over album limit).`,
              },
            });
          }

          await tx.auditLog.create({
            data: {
              userId,
              action: isRevision ? 'Pink Sheet Revised' : 'Pink Sheet Submitted',
              actionLabel: overVotingFlag ? 'Over-Voting Flagged' : isRevision ? 'Correction' : 'Submitted',
              targetEntity: 'PinkSheet',
              targetId: `${station.name} (${station.code})`,
              beforeValue: isRevision ? JSON.stringify(previousVotesMap) : null,
              afterValue: JSON.stringify(afterVotesMap),
              reason: isRevision
                ? effectiveRevisionReason
                : `Submitted ${val.toLocaleString()} valid + ${rej.toLocaleString()} rejected = ${cast.toLocaleString()} in box (${spoiled.toLocaleString()} spoiled) / ${centerMaxVoters.toLocaleString()} max voters.`,
            },
          });

          return { savedSheet, isRevision };
        },
        { maxWait: 15000, timeout: 25000 }
      );

    let txResult: Awaited<ReturnType<typeof runTx>> | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        txResult = await runTx();
        break;
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        const isTransient = code === 'P2002' || code === 'P2028' || code === 'P2034';
        if (!isTransient || attempt === 2) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 150 + attempt * 200 + Math.floor(Math.random() * 120)));
      }
    }

    if (!txResult) {
      throw new Error('Transaction did not complete');
    }

    return NextResponse.json({
      ...txResult.savedSheet,
      isRevised: txResult.isRevision,
      overVoting: overVotingFlag,
      message: overVotingFlag
        ? 'Pink sheet recorded and sent to the system with an over-voting variance flag.'
        : txResult.isRevision
          ? 'Pink sheet revised and audit diff recorded.'
          : txResult.savedSheet.status === 'PENDING'
            ? 'Pink sheet submitted and queued for Admin approval.'
            : 'Results recorded and verified immediately.',
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'REVISION_REASON_REQUIRED') {
      return NextResponse.json(
        { error: 'Please provide a reason explaining why you are editing this pink sheet.' },
        { status: 400 }
      );
    }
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
            region: true,
            constituency: {
              include: { region: true },
            },
          },
        },
      },
    });

    if (!ps) {
      return NextResponse.json({ error: 'Pink Sheet not found' }, { status: 404 });
    }

    // Segregation of Duties: Approver cannot verify their own submission
    if (ps.submittedById === auth.user.id) {
      return NextResponse.json(
        {
          error:
            'Segregation of Duties Violation: You cannot verify or reject a pink sheet that you submitted yourself. Approval requires an independent supervisor or administrator.',
        },
        { status: 403 }
      );
    }

    // Regional Jurisdiction Check
    if (auth.user.role === 'REGIONAL_COORD' && auth.user.assignedRegionId) {
      const stationRegionId = ps.pollingStation?.regionId || ps.pollingStation?.constituency?.regionId;
      if (stationRegionId && stationRegionId !== auth.user.assignedRegionId) {
        return NextResponse.json(
          {
            error: `Jurisdiction Error: You are assigned as coordinator for ${auth.user.assignedRegion?.name || 'your region'} and cannot verify statements from other regions.`,
          },
          { status: 403 }
        );
      }
    }

    if (ps.status === status) {
      return NextResponse.json({
        ...ps,
        message: `Statement is already ${status.toLowerCase()}.`,
      });
    }

    const updated = await prisma.pinkSheet.update({
      where: { id },
      data: { status },
    });

    await prisma.auditLog.create({
      data: {
        userId: auth.user.id,
        action: status === 'VERIFIED' ? 'Pink Sheet Verified by Supervisor' : 'Pink Sheet Rejected by Supervisor',
        actionLabel: status === 'VERIFIED' ? 'Verified' : 'Rejected',
        targetEntity: 'PinkSheet',
        targetId: `${ps.pollingStation?.name || 'Centre'} (${ps.pollingStation?.code || 'ID'})`,
        reason: supervisorNotes || `Supervisor (${auth.user.name}) marked statement as ${status}.`,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error('Error updating pink sheet status:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
