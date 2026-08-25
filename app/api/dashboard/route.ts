import { NextResponse } from 'next/server';
import prisma from '../../../lib/prisma';
import { resolveCandidatePhotoUrl } from '../../../lib/candidate-photo';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const eventIdParam = searchParams.get('eventId');

    let event = null;
    if (eventIdParam) {
      event = await prisma.electionEvent.findUnique({
        where: { id: eventIdParam },
        include: {
          eventType: true,
          candidates: {
            include: { candidate: true },
            orderBy: { ballotPosition: 'asc' }
          }
        }
      });
    }

    if (!event) {
      event = await prisma.electionEvent.findFirst({
        where: { status: 'ACTIVE' },
        include: {
          eventType: true,
          candidates: {
            include: { candidate: true },
            orderBy: { ballotPosition: 'asc' }
          }
        }
      });
    }

    if (!event) {
      event = await prisma.electionEvent.findFirst({
        orderBy: { eventDate: 'desc' },
        include: {
          eventType: true,
          candidates: {
            include: { candidate: true },
            orderBy: { ballotPosition: 'asc' }
          }
        }
      });
    }

    if (!event) {
      return NextResponse.json({
        event: null,
        candidates: [],
        nationalTotals: {},
        totalVotesCast: 0,
        regionalStats: [],
        incidents: [],
        auditLogs: [],
      });
    }

    const candidateVoteSums = await prisma.voteResult.groupBy({
      by: ['candidateId'],
      where: {
        pinkSheet: {
          eventId: event.id,
        }
      },
      _sum: {
        votesCount: true
      }
    });

    const candidateVotesMap: Record<string, number> = {};
    candidateVoteSums.forEach((cv: any) => {
      candidateVotesMap[cv.candidateId] = cv._sum.votesCount || 0;
    });

    const totalPinkSheetsSubmitted = await prisma.pinkSheet.count({
      where: { eventId: event.id }
    });

    const totalVotesCastSum = await prisma.pinkSheet.aggregate({
      where: { eventId: event.id },
      _sum: { validVotes: true }
    });

    const totalVotesCast = totalVotesCastSum._sum.validVotes || 0;

    const candidatesData = event.candidates.map((ec: any) => {
      const votes = candidateVotesMap[ec.candidate.id] || 0;
      const photoUrl = resolveCandidatePhotoUrl(ec.candidate.photoUrl) || ec.candidate.photoUrl || '';
      return {
        id: ec.candidate.id,
        code: ec.candidate.code,
        name: ec.candidate.name,
        shortName: ec.candidate.shortName,
        currentRole: ec.candidate.currentRole || '',
        colorHex: ec.candidate.colorHex || '#10b981',
        photoUrl,
        photoPath: ec.candidate.photoUrl || '',
        ballotPosition: ec.ballotPosition,
        nationalVotes: votes,
      };
    });

    const allDbStations = await prisma.pollingStation.findMany({
      include: {
        constituency: {
          select: { name: true, regionId: true }
        }
      }
    });

    let excludedCodes: string[] = [];
    if (event.excludedStationCodes && event.excludedStationCodes.length > 0) {
      excludedCodes = event.excludedStationCodes;
    } else if (event.totalVotingCenters > 0 && event.totalVotingCenters < allDbStations.length) {
      let matchedCodes: string[] = [];
      if (event.scope === 'CONSTITUENCY' || event.name) {
        const q = (event.name || '').toLowerCase();
        const matched = allDbStations.filter(s =>
          s.constituency.name && q.includes(s.constituency.name.toLowerCase())
        );
        if (matched.length > 0) {
          matchedCodes = matched.map(s => s.code);
        }
      }
      if (matchedCodes.length < event.totalVotingCenters) {
        for (const s of allDbStations) {
          if (!matchedCodes.includes(s.code)) {
            matchedCodes.push(s.code);
            if (matchedCodes.length >= event.totalVotingCenters) break;
          }
        }
      } else if (matchedCodes.length > event.totalVotingCenters) {
        matchedCodes = matchedCodes.slice(0, event.totalVotingCenters);
      }
      const matchedSet = new Set(matchedCodes);
      excludedCodes = allDbStations.filter(s => !matchedSet.has(s.code)).map(s => s.code);
    }

    const excludedSet = new Set(excludedCodes);

    const dbRegions = await prisma.region.findMany({
      include: {
        constituencies: {
          include: {
            pollingStations: {
              select: { code: true }
            }
          }
        }
      },
      orderBy: { name: 'asc' }
    });

    const regionalSheets = await prisma.pinkSheet.findMany({
      where: { eventId: event.id },
      select: {
        pollingStation: {
          select: {
            constituency: {
              select: { regionId: true }
            }
          }
        },
        status: true,
        voteResults: true,
      }
    });

    const regionalStats = dbRegions.map((reg: any) => {
      const totalParticipatingStations = reg.constituencies.reduce((sum: number, c: any) => {
        const activeInConst = c.pollingStations.filter((ps: any) => !excludedSet.has(ps.code)).length;
        return sum + activeInConst;
      }, 0);

      const regSheets = regionalSheets.filter((ps: any) => ps.pollingStation?.constituency?.regionId === reg.id);
      const reportedStations = regSheets.length;

      let status = 'Pending';
      if (totalParticipatingStations === 0) {
        status = 'Out of Scope';
      } else if (reportedStations > 0) {
        status = reportedStations >= totalParticipatingStations ? 'Certified' : 'Collating';
      }

      const reportedPct = totalParticipatingStations > 0 ? Math.min(100, Math.round((reportedStations / totalParticipatingStations) * 100)) : 0;

      return {
        id: reg.id,
        name: reg.name,
        code: reg.code,
        status,
        reportedPct,
        centersIn: reportedStations,
        centersTotal: totalParticipatingStations,
      };
    });

    const dbIncidents = await prisma.incident.findMany({
      where: {
        OR: [
          { pinkSheet: { eventId: event.id } },
          { pinkSheetId: null }
        ]
      },
      take: 6,
      orderBy: { createdAt: 'desc' },
      include: {
        pollingStation: {
          include: { constituency: true }
        },
        reportedBy: true,
      }
    });

    const mappedIncidents = dbIncidents.map((inc: any) => {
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
        station: inc.pollingStation ? `${inc.pollingStation.name}` : 'General',
        issue: inc.issue,
        status: statusStr,
        time: getTimeAgo(inc.createdAt),
        type,
      };
    });

    const dbAuditLogs = await prisma.auditLog.findMany({
      take: 6,
      orderBy: { createdAt: 'desc' },
      include: {
        user: true,
      }
    });

    const mappedAuditLogs = dbAuditLogs.map((log: any) => ({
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
        registeredMembers: event.registeredMembers,
        totalVotingCenters: event.totalVotingCenters,
        description: event.description || '',
      },
      candidates: candidatesData,
      totalPinkSheetsSubmitted,
      totalVotesCast,
      regionalStats,
      incidents: mappedIncidents,
      auditLogs: mappedAuditLogs,
    });
  } catch (error: any) {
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
