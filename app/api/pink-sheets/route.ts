import { NextResponse } from 'next/server';
import prisma from '../../../lib/prisma';
import { hashPassword } from '../../../lib/auth';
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

    const whereClause: Record<string, unknown> = { eventId: event.id };
    if (statusParam && statusParam !== 'All') {
      whereClause.status = statusParam;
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

      const latestRevisionLog = stationLogs.find((l) => l.action === 'Pink Sheet Revised');

      let beforeVotes: Record<string, number> | null = null;
      let afterVotes: Record<string, number> | null = null;

      if (latestRevisionLog?.beforeValue) {
        try {
          beforeVotes = JSON.parse(latestRevisionLog.beforeValue);
        } catch {
          // ignore malformed JSON
        }
      }
      if (latestRevisionLog?.afterValue) {
        try {
          afterVotes = JSON.parse(latestRevisionLog.afterValue);
        } catch {
          // ignore malformed JSON
        }
      }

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
        auditHistory: stationLogs.map((l) => ({
          id: l.id,
          user: l.user?.name || 'System Supervisor',
          action: l.action,
          actionLabel: l.actionLabel,
          reason: l.reason,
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
      votes,
      imageUrls,
      submissionMethod,
      revisionReason,
      agentPassword,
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

    const isFieldRole = currentUser && (currentUser.role === 'COLLATION_AGENT' || currentUser.role === 'POLLING_OBSERVER');

    // Verify account password for field agent/observer submissions
    if (isFieldRole) {
      const suppliedPassword = typeof agentPassword === 'string' ? agentPassword : '';
      if (!suppliedPassword) {
        return NextResponse.json({ error: 'Account password is required to authorize submission.' }, { status: 400 });
      }
      const credentials = await prisma.user.findUnique({
        where: { id: currentUser.id },
        select: { passwordHash: true, plainPassword: true, pinHash: true },
      });
      const hashedInput = await hashPassword(suppliedPassword);
      const hasConfiguredPassword = Boolean(credentials?.passwordHash || credentials?.plainPassword);
      const isPasswordValid =
        (credentials?.passwordHash && hashedInput === credentials.passwordHash) ||
        (credentials?.plainPassword && suppliedPassword === credentials.plainPassword) ||
        (!hasConfiguredPassword && credentials?.pinHash && hashedInput === credentials.pinHash);

      if (!isPasswordValid) {
        return NextResponse.json({ error: 'Invalid account password. Submission not authorized.' }, { status: 401 });
      }
    }

    // Auto-bind allocated station for field observers & collation agents if allocated
    let targetStationCode = stationCode;
    if (isFieldRole && currentUser.assignedStation?.code) {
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
    const rej = Math.max(0, Math.floor(Number(rejectedVotes) || 0));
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
    const incomingImages: string[] = Array.isArray(imageUrls) ? imageUrls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0) : [];

    // Check if Pink Sheet already exists for this centre
    const existingPinkSheet = await prisma.pinkSheet.findUnique({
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

    if (existingPinkSheet) {
      // Lock verified statements against field-agent overwrites
      if (existingPinkSheet.status === 'VERIFIED' && isFieldRole) {
        return NextResponse.json(
          { error: `Statement for ${station.name} (${station.code}) has already been verified and locked. Contact a supervisor to amend it.` },
          { status: 403 }
        );
      }

      if (!revisionReason || !String(revisionReason).trim()) {
        return NextResponse.json(
          {
            error: `A pink sheet already exists for ${station.name} (${station.code}). Please provide a mandatory reason for revising these figures.`,
            isDuplicate: true,
          },
          { status: 400 }
        );
      }

      const mergedImages = Array.from(new Set([...(existingPinkSheet.imageUrls || []), ...incomingImages]));
      if (settingsMap.get('requirePhotoUpload') === 'true' && mergedImages.length === 0) {
        return NextResponse.json(
          { error: 'Photo evidence of the signed physical pink sheet is required by system policy.' },
          { status: 400 }
        );
      }

      const previousVotesMap: Record<string, number> = {};
      existingPinkSheet.voteResults.forEach((vr) => {
        previousVotesMap[vr.candidate.code] = vr.votesCount;
      });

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
        },
      });

      // Replace VoteResults in a single batch insert (fast for 32+ candidates)
      await prisma.voteResult.deleteMany({
        where: { pinkSheetId: existingPinkSheet.id },
      });

      if (voteRowsToInsert.length > 0) {
        await prisma.voteResult.createMany({
          data: voteRowsToInsert.map((r) => ({
            pinkSheetId: existingPinkSheet.id,
            candidateId: r.candidateId,
            votesCount: r.votesCount,
          })),
        });
      }

      // Auto-flag over-voting on revision if still over limit
      if (overVotingFlag) {
        await prisma.incident.create({
          data: {
            pollingStationId: station.id,
            pinkSheetId: existingPinkSheet.id,
            reportedById: userId,
            issue: `Over-voting on Revision: ${cast.toLocaleString()} votes cast exceeds album max (${centerMaxVoters.toLocaleString()}) at ${station.name} (${station.code})`,
            severity: 'CRITICAL',
            status: 'PENDING',
            notes: `Automated integrity check flagged over-voting (+${(cast - centerMaxVoters).toLocaleString()} over album limit).`,
          },
        });
      }

      await prisma.auditLog.create({
        data: {
          userId,
          action: 'Pink Sheet Revised',
          actionLabel: overVotingFlag ? 'Over-Voting Flagged' : 'Correction',
          targetEntity: 'PinkSheet',
          targetId: `${station.name} (${station.code})`,
          reason: String(revisionReason).trim(),
          beforeValue: JSON.stringify(previousVotesMap),
          afterValue: JSON.stringify(normalizedVotesByCode),
        },
      });

      return NextResponse.json({
        ...updatedPinkSheet,
        isRevised: true,
        overVoting: overVotingFlag,
        message: overVotingFlag
          ? 'Revision saved, but total votes exceed max voters in album — sheet flagged for over-voting.'
          : 'Pink sheet revised and audit diff recorded.',
      });
    }

    // New Pink Sheet Submission
    if (settingsMap.get('requirePhotoUpload') === 'true' && incomingImages.length === 0) {
      return NextResponse.json(
        { error: 'Photo evidence of the signed physical pink sheet is required by system policy.' },
        { status: 400 }
      );
    }

    const newPinkSheet = await prisma.pinkSheet.create({
      data: {
        eventId: targetEventId,
        pollingStationId: station.id,
        submittedById: userId,
        totalVotesCast: cast,
        rejectedVotes: rej,
        validVotes: val,
        overVotingFlag,
        imageUrls: incomingImages,
        submissionMethod: submissionMethod || 'APP',
        status: overVotingFlag ? 'REJECTED' : 'PENDING',
      },
    });

    if (voteRowsToInsert.length > 0) {
      await prisma.voteResult.createMany({
        data: voteRowsToInsert.map((r) => ({
          pinkSheetId: newPinkSheet.id,
          candidateId: r.candidateId,
          votesCount: r.votesCount,
        })),
      });
    }

    // Auto-log Critical Incident if total votes cast exceeds max voters in album
    if (overVotingFlag) {
      await prisma.incident.create({
        data: {
          pollingStationId: station.id,
          pinkSheetId: newPinkSheet.id,
          reportedById: userId,
          issue: `Over-voting: ${cast.toLocaleString()} votes cast exceeds album max (${centerMaxVoters.toLocaleString()}) at ${station.name} (${station.code})`,
          severity: 'CRITICAL',
          status: 'PENDING',
          notes: `Automated integrity check flagged over-voting (+${(cast - centerMaxVoters).toLocaleString()} over album limit).`,
        },
      });
    }

    // Record submission in Audit Trail
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'Pink Sheet Submitted',
        actionLabel: overVotingFlag ? 'Over-Voting Flagged' : 'Submitted',
        targetEntity: 'PinkSheet',
        targetId: `${station.name} (${station.code})`,
        afterValue: JSON.stringify(normalizedVotesByCode),
        reason: `Submitted ${val.toLocaleString()} valid + ${rej.toLocaleString()} rejected = ${cast.toLocaleString()} / ${centerMaxVoters.toLocaleString()} max voters.`,
      },
    });

    return NextResponse.json({
      ...newPinkSheet,
      overVoting: overVotingFlag,
      message: overVotingFlag
        ? 'Pink sheet recorded and automatically flagged for over-voting.'
        : 'Pink sheet submitted cleanly and queued for supervisor verification.',
    });
  } catch (error) {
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
