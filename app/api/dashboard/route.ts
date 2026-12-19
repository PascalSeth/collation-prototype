import { NextResponse } from 'next/server';
import prisma from '../../../lib/prisma';
import { resolveCandidatePhotoUrl } from '../../../lib/candidate-photo';
import {
  getSupabaseCandidatePhotoMap,
  resolvePreferredCandidatePhoto,
} from '../../../lib/supabase/candidatePhotos';
import { isFocusCandidate, FOCUS_CANDIDATE } from '../../../lib/focusCandidate';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const eventIdParam = searchParams.get('eventId');

    const eventInclude = {
      eventType: true,
      candidates: {
        include: { candidate: true },
        orderBy: { ballotPosition: 'asc' as const },
      },
    };

    let event = null;
    if (eventIdParam) {
      event = await prisma.electionEvent.findUnique({
        where: { id: eventIdParam },
        include: eventInclude,
      });
    }
    if (!event) {
      event = await prisma.electionEvent.findFirst({
        where: { status: 'ACTIVE' },
        include: eventInclude,
      });
    }
    if (!event) {
      event = await prisma.electionEvent.findFirst({
        orderBy: { eventDate: 'desc' },
        include: eventInclude,
      });
    }

    if (!event) {
      return NextResponse.json({
        event: null,
        candidates: [],
        totalPinkSheetsSubmitted: 0,
        totalVotesCast: 0,
        regionalStats: [],
        recentCentres: [],
        focusSummary: null,
        incidents: [],
        auditLogs: [],
      });
    }

    const candidateVoteSums = await prisma.voteResult.groupBy({
      by: ['candidateId'],
      where: {
        pinkSheet: {
          eventId: event.id,
          status: 'VERIFIED',
        },
      },
      _sum: { votesCount: true },
    });

    const candidateVotesMap: Record<string, number> = {};
    candidateVoteSums.forEach((cv) => {
      candidateVotesMap[cv.candidateId] = cv._sum.votesCount || 0;
    });

    const supabasePhotoMap = await getSupabaseCandidatePhotoMap(
      event.candidates.map((ec) => ec.candidate.code)
    );

    const candidatesData = event.candidates.map((ec) => {
      const votes = candidateVotesMap[ec.candidate.id] || 0;
      const photoUrl =
        resolvePreferredCandidatePhoto(ec.candidate.code, ec.candidate.photoUrl, supabasePhotoMap) ||
        resolveCandidatePhotoUrl(ec.candidate.photoUrl) ||
        ec.candidate.photoUrl ||
        '';
      return {
        id: ec.candidate.id,
        code: ec.candidate.code,
        name: ec.candidate.name,
        shortName: ec.candidate.shortName,
        currentRole: ec.candidate.currentRole || '',
        colorHex: ec.candidate.colorHex || '#10b981',
        photoUrl,
        photoPath: photoUrl || ec.candidate.photoUrl || '',
        ballotPosition: ec.ballotPosition,
        nationalVotes: votes,
      };
    });

    const focusCand = candidatesData.find((c) => isFocusCandidate(c)) || null;
    const candById = new Map(candidatesData.map((c) => [c.id, c]));

    const allDbStations = await prisma.pollingStation.findMany({
      include: {
        constituency: { select: { name: true, regionId: true } },
      },
    });

    const excludedCodes: string[] = event.excludedStationCodes || [];
    const excludedSet = new Set(excludedCodes);

    const [dbRegions, allEventSheets, activeFieldAgents] = await Promise.all([
      prisma.region.findMany({
        include: {
          constituencies: {
            include: {
              pollingStations: { select: { id: true, code: true, registeredVoters: true } },
            },
          },
          pollingStations: {
            where: { constituencyId: null },
            select: { id: true, code: true, registeredVoters: true },
          },
        },
        orderBy: { name: 'asc' },
      }),
      prisma.pinkSheet.findMany({
        where: {
          eventId: event.id,
          status: { not: 'REJECTED' },
        },
        include: {
          pollingStation: {
            include: {
              region: { select: { id: true, code: true, name: true } },
              constituency: {
                select: {
                  regionId: true,
                  region: { select: { id: true, code: true, name: true } },
                },
              },
            },
          },
          voteResults: { select: { candidateId: true, votesCount: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.user.findMany({
        where: {
          status: 'Active',
          role: { in: ['COLLATION_AGENT', 'POLLING_OBSERVER', 'REGIONAL_COORD'] },
        },
        select: { id: true, assignedStationId: true, role: true },
      }),
    ]);

    const totalPinkSheetsSubmitted = allEventSheets.length;
    const verifiedSheets = allEventSheets.filter((sh) => sh.status === 'VERIFIED');
    const totalVotesCast = verifiedSheets.reduce((s, sh) => s + (sh.validVotes || 0), 0);
    const totalRejectedVotes = verifiedSheets.reduce((s, sh) => s + (sh.rejectedVotes || 0), 0);

    // Per-centre Nii Tan breakdown & centres leading count (verified results only)
    let centresLeading = 0;
    const recentCentres = verifiedSheets.slice(0, 8).map((sh) => {
      const ps = sh.pollingStation;
      const reg = ps?.region || ps?.constituency?.region;
      const sorted = [...sh.voteResults].sort((a, b) => b.votesCount - a.votesCount);
      const focusRes = focusCand ? sh.voteResults.find((v) => v.candidateId === focusCand.id) : null;
      const focusVotes = focusRes?.votesCount || 0;
      const focusShare = sh.validVotes > 0 ? Number(((focusVotes / sh.validVotes) * 100).toFixed(1)) : 0;
      const focusRank =
        sh.validVotes > 0 && focusCand
          ? sorted.filter((v) => v.votesCount > focusVotes).length + 1
          : null;
      const leaderRow = sorted[0];
      const leaderCand = leaderRow ? candById.get(leaderRow.candidateId) : null;
      const isFocusLeader = focusRank === 1 && focusVotes > 0;
      const rivalRow = isFocusLeader
        ? sorted.find((v) => v.candidateId !== focusCand?.id)
        : leaderRow;

      return {
        id: sh.id,
        stationNo: ps?.stationNo ?? null,
        stationCode: ps?.code || '',
        stationName: ps?.name || '',
        regionCode: reg?.code || '',
        regionName: reg?.name || '',
        registeredVoters: ps?.registeredVoters || 0,
        validVotes: sh.validVotes || 0,
        status: sh.status,
        focusVotes,
        focusShare,
        focusRank,
        isFocusLeader,
        margin: rivalRow ? focusVotes - rivalRow.votesCount : focusVotes,
        leaderName: leaderCand?.shortName || '',
        leaderVotes: leaderRow?.votesCount || 0,
        time: getTimeAgo(sh.updatedAt),
      };
    });

    // Count all centres where Ballot #8 is leading (verified results only)
    for (const sh of verifiedSheets) {
      if (!focusCand || sh.validVotes <= 0) continue;
      const focusVotes = sh.voteResults.find((v) => v.candidateId === focusCand.id)?.votesCount || 0;
      const maxOther = sh.voteResults
        .filter((v) => v.candidateId !== focusCand.id)
        .reduce((m, v) => Math.max(m, v.votesCount), 0);
      if (focusVotes > 0 && focusVotes >= maxOther) {
        centresLeading++;
      }
    }

    // Per-region stats enriched with Ballot #8 performance
    let regionsLeading = 0;
    const regionalStats = dbRegions.map((reg) => {
      const activeDirectStations = (reg.pollingStations || []).filter((ps) => !excludedSet.has(ps.code));
      const activeConstituencyStations = reg.constituencies.flatMap((c) =>
        (c.pollingStations || []).filter((ps) => !excludedSet.has(ps.code))
      );
      const participatingStations = [...activeDirectStations, ...activeConstituencyStations];
      const totalParticipatingStations = participatingStations.length;
      const maxVoters = participatingStations.reduce((sum, ps) => sum + (ps.registeredVoters || 0), 0);

      const regSheets = allEventSheets.filter((ps) => {
        const psRegionId = ps.pollingStation?.regionId || ps.pollingStation?.constituency?.regionId;
        return psRegionId === reg.id;
      });
      const reportedStations = regSheets.length;
      const regVerifiedSheets = regSheets.filter((sh) => sh.status === 'VERIFIED');
      const regValidVotes = regVerifiedSheets.reduce((s, sh) => s + (sh.validVotes || 0), 0);

      // Sum candidate votes in this region (verified results only)
      const regCandTotals = new Map<string, number>();
      for (const sh of regVerifiedSheets) {
        for (const vr of sh.voteResults) {
          regCandTotals.set(vr.candidateId, (regCandTotals.get(vr.candidateId) || 0) + vr.votesCount);
        }
      }

      const sortedRegCands = Array.from(regCandTotals.entries()).sort((a, b) => b[1] - a[1]);
      const focusVotes = focusCand ? regCandTotals.get(focusCand.id) || 0 : 0;
      const focusShare = regValidVotes > 0 ? Number(((focusVotes / regValidVotes) * 100).toFixed(1)) : 0;
      const focusRank =
        regValidVotes > 0 && focusCand
          ? sortedRegCands.filter(([, v]) => v > focusVotes).length + 1
          : null;

      const leaderEntry = sortedRegCands[0];
      const leaderCand = leaderEntry ? candById.get(leaderEntry[0]) : null;
      const leaderVotes = leaderEntry ? leaderEntry[1] : 0;

      let focusStatus: 'leading' | 'contending' | 'trailing' | 'pending' = 'pending';
      if (regValidVotes > 0 && focusRank !== null) {
        if (focusRank === 1 && focusVotes > 0) {
          focusStatus = 'leading';
          regionsLeading++;
        } else if (focusRank <= 5) {
          focusStatus = 'contending';
        } else {
          focusStatus = 'trailing';
        }
      }

      let status = 'Pending';
      if (totalParticipatingStations === 0) {
        status = 'Out of Scope';
      } else if (reportedStations > 0) {
        status = reportedStations >= totalParticipatingStations ? 'Certified' : 'Collating';
      }

      const reportedPct =
        totalParticipatingStations > 0
          ? Math.min(100, Math.round((reportedStations / totalParticipatingStations) * 100))
          : 0;

      return {
        id: reg.id,
        name: reg.name,
        code: reg.code,
        status,
        pct: reportedPct,
        reportedPct,
        centersIn: reportedStations,
        centersTotal: totalParticipatingStations,
        maxVoters,
        validVotes: regValidVotes,
        focusVotes,
        focusShare,
        focusRank,
        focusStatus,
        leaderName: leaderCand?.shortName || '',
        leaderVotes,
      };
    });

    const totalAlbumVoters = regionalStats.reduce((sum, r) => sum + (r.maxVoters || 0), 0);
    const totalParticipatingCenters = regionalStats.reduce((sum, r) => sum + r.centersTotal, 0);

    // National Ballot #8 Ranking & Margin Calculations
    const rankedNational = [...candidatesData].sort(
      (a, b) => b.nationalVotes - a.nationalVotes || a.ballotPosition - b.ballotPosition
    );
    const focusNationalVotes = focusCand?.nationalVotes || 0;
    const focusSharePct =
      totalVotesCast > 0 ? Number(((focusNationalVotes / totalVotesCast) * 100).toFixed(1)) : 0;
    const focusNationalRank =
      totalVotesCast > 0 && focusCand
        ? rankedNational.filter((c) => c.nationalVotes > focusNationalVotes).length + 1
        : null;

    const nationalLeader = rankedNational[0] || null;
    const isFocusNationalLeader = focusNationalRank === 1 && focusNationalVotes > 0;
    const primaryRival = isFocusNationalLeader
      ? rankedNational.find((c) => !isFocusCandidate(c)) || null
      : nationalLeader && !isFocusCandidate(nationalLeader)
      ? nationalLeader
      : null;

    const marginVsRival = primaryRival
      ? focusNationalVotes - primaryRival.nationalVotes
      : focusNationalVotes;

    // Strongest region for Nii Tan
    const strongestRegionRow = [...regionalStats]
      .filter((r) => r.focusVotes > 0)
      .sort((a, b) => b.focusVotes - a.focusVotes || b.focusShare - a.focusShare)[0] || null;

    // Staffing telemetry
    const staffedStationIds = new Set(
      activeFieldAgents.map((a) => a.assignedStationId).filter(Boolean) as string[]
    );
    const participatingStationsList = allDbStations.filter((s) => !excludedSet.has(s.code));
    const staffedCentersCount = participatingStationsList.filter((s) => staffedStationIds.has(s.id)).length;
    const delegatesProtected = participatingStationsList
      .filter((s) => staffedStationIds.has(s.id))
      .reduce((s, st) => s + (st.registeredVoters || 0), 0);

    const reportedStationIds = new Set(allEventSheets.map((s) => s.pollingStationId));
    const uncountedDelegates = participatingStationsList
      .filter((s) => !reportedStationIds.has(s.id))
      .reduce((s, st) => s + (st.registeredVoters || 0), 0);

    const focusSummary = {
      id: focusCand?.id || '',
      code: focusCand?.code || FOCUS_CANDIDATE.code,
      name: focusCand?.name || FOCUS_CANDIDATE.fullName,
      shortName: focusCand?.shortName || FOCUS_CANDIDATE.shortName,
      ballotPosition: focusCand?.ballotPosition ?? FOCUS_CANDIDATE.ballotPosition,
      photoUrl: focusCand?.photoUrl || FOCUS_CANDIDATE.photoUrl,
      votes: focusNationalVotes,
      sharePct: focusSharePct,
      rank: focusNationalRank,
      totalCandidates: candidatesData.length,
      isLeading: isFocusNationalLeader,
      marginVsRival,
      rivalName: primaryRival?.shortName || primaryRival?.name || '',
      rivalVotes: primaryRival?.nationalVotes || 0,
      centresLeading,
      centresReported: totalPinkSheetsSubmitted,
      centresTotal: totalParticipatingCenters,
      remainingCentres: Math.max(0, totalParticipatingCenters - totalPinkSheetsSubmitted),
      regionsLeading,
      regionsTotal: regionalStats.length,
      uncountedDelegates,
      strongestRegion: strongestRegionRow
        ? {
            id: strongestRegionRow.id,
            name: strongestRegionRow.name,
            code: strongestRegionRow.code,
            votes: strongestRegionRow.focusVotes,
            share: strongestRegionRow.focusShare,
          }
        : null,
      agentsDeployed: activeFieldAgents.length,
      staffedCentersCount,
      delegatesProtected,
      totalAlbumVoters,
    };

    const [dbIncidents, dbAuditLogs] = await Promise.all([
      prisma.incident.findMany({
        where: {
          OR: [{ pinkSheet: { eventId: event.id } }, { pinkSheetId: null }],
        },
        take: 6,
        orderBy: { createdAt: 'desc' },
        include: {
          pollingStation: { include: { region: true } },
          reportedBy: true,
        },
      }),
      prisma.auditLog.findMany({
        take: 6,
        orderBy: { createdAt: 'desc' },
        include: { user: true },
      }),
    ]);

    const mappedIncidents = dbIncidents.map((inc) => {
      let type: 'critical' | 'warning' | 'info' = 'info';
      if (inc.severity === 'CRITICAL') type = 'critical';
      if (inc.severity === 'WARNING') type = 'warning';

      let statusStr = 'Pending';
      if (inc.status === 'BLOCKED') statusStr = 'Blocked';
      if (inc.status === 'UNDER_REVIEW') statusStr = 'Under Review';
      if (inc.status === 'INVESTIGATING') statusStr = 'Investigating';
      if (inc.status === 'RESOLVED') statusStr = 'Resolved';

      return {
        id: inc.id,
        station: inc.pollingStation
          ? `${inc.pollingStation.stationNo ? `PS #${String(inc.pollingStation.stationNo).padStart(2, '0')} · ` : ''}${inc.pollingStation.name}`
          : 'General',
        issue: inc.issue,
        status: statusStr,
        time: getTimeAgo(inc.createdAt),
        type,
      };
    });

    const mappedAuditLogs = dbAuditLogs.map((log) => ({
      id: log.id,
      user: log.user?.name || 'System User',
      action: log.action,
      target: log.targetId || log.targetEntity,
      time: getTimeAgo(log.createdAt),
    }));

    return NextResponse.json({
      event: {
        id: event.id,
        name: event.name,
        type: event.eventType?.name || '',
        date: event.eventDate.toISOString().split('T')[0],
        status: event.status,
        registeredMembers: event.registeredMembers || totalAlbumVoters,
        totalVotingCenters: event.totalVotingCenters || totalParticipatingCenters,
        description: event.description || '',
      },
      candidates: candidatesData,
      totalPinkSheetsSubmitted,
      totalVotesCast,
      totalRejectedVotes,
      focusSummary,
      regionalStats,
      recentCentres,
      incidents: mappedIncidents,
      auditLogs: mappedAuditLogs,
    });
  } catch (error: unknown) {
    console.error('Error fetching dashboard data:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

function getTimeAgo(date: Date): string {
  const diffMs = Date.now() - new Date(date).getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d`;
}
