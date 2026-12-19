import { NextResponse } from 'next/server';
import prisma from '../../../lib/prisma';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const eventIdParam = searchParams.get('eventId');

    let event = null;
    if (eventIdParam) {
      event = await prisma.electionEvent.findUnique({
        where: { id: eventIdParam },
        include: { candidates: { include: { candidate: true } } }
      });
    }

    if (!event) {
      event = await prisma.electionEvent.findFirst({
        where: { status: 'ACTIVE' },
        include: { candidates: { include: { candidate: true } } }
      });
    }

    if (!event) {
      event = await prisma.electionEvent.findFirst({
        orderBy: { eventDate: 'desc' },
        include: { candidates: { include: { candidate: true } } }
      });
    }

    if (!event) {
      return NextResponse.json([]);
    }

    const excludedSet = new Set(event.excludedStationCodes || []);

    const [dbRegions, pinkSheets, regionalCerts] = await Promise.all([
      prisma.region.findMany({
        include: {
          constituencies: {
            include: {
              pollingStations: {
                orderBy: [{ stationNo: 'asc' }, { centreNo: 'asc' }, { name: 'asc' }]
              },
            },
            orderBy: { name: 'asc' }
          },
          pollingStations: {
            where: { constituencyId: null },
            orderBy: [{ stationNo: 'asc' }, { centreNo: 'asc' }, { name: 'asc' }]
          },
        },
        orderBy: { name: 'asc' }
      }),
      prisma.pinkSheet.findMany({
        where: {
          eventId: event.id,
          status: { not: 'REJECTED' },
        },
        include: {
          pollingStation: {
            include: { constituency: true }
          },
          voteResults: true,
        }
      }),
      prisma.regionalCertification.findMany({
        where: { eventId: event.id },
      }),
    ]);

    const certByRegionId = new Map(regionalCerts.map((c) => [c.regionId, c]));

    const mappedRegions = dbRegions.map((r: any) => {
      const regionConstituencies = r.constituencies;
      const directStations = (r.pollingStations || []).filter((ps: any) => !excludedSet.has(ps.code));
      const constituencyStations = regionConstituencies.flatMap((c: any) =>
        (c.pollingStations || []).filter((ps: any) => !excludedSet.has(ps.code))
      );

      const allRegionStations = [...directStations, ...constituencyStations];
      const totalStations = allRegionStations.length;
      const maxVoters = allRegionStations.reduce((sum: number, ps: any) => sum + (ps.registeredVoters || 0), 0);

      const regionPinkSheets = pinkSheets.filter((ps: any) => {
        const psRegionId = ps.pollingStation?.regionId || ps.pollingStation?.constituency?.regionId;
        return psRegionId === r.id;
      });
      const stationsReported = regionPinkSheets.length;

      const candVotesRegion: Record<string, number> = {};
      let totalRegionVotes = 0;
      let totalRegionRejected = 0;

      regionPinkSheets.forEach((ps: any) => {
        if (ps.status !== 'VERIFIED') return;
        totalRegionRejected += ps.rejectedVotes || 0;
        ps.voteResults.forEach((vr: any) => {
          candVotesRegion[vr.candidateId] = (candVotesRegion[vr.candidateId] || 0) + vr.votesCount;
          totalRegionVotes += vr.votesCount;
        });
      });

      const votesPct: Record<string, number> = {};
      event.candidates.forEach((ec: any) => {
        const votes = candVotesRegion[ec.candidate.id] || 0;
        votesPct[ec.candidate.id] = totalRegionVotes > 0 ? parseFloat(((votes / totalRegionVotes) * 100).toFixed(1)) : 0;
      });

      const formalCert = certByRegionId.get(r.id);
      const verifiedStations = regionPinkSheets.filter((ps: any) => ps.status === 'VERIFIED').length;

      let status: 'Certified' | 'Collating' | 'Pending' = 'Pending';
      if (formalCert?.status === 'CERTIFIED') {
        status = 'Certified';
      } else if (stationsReported > 0) {
        status = verifiedStations >= totalStations && totalStations > 0 ? 'Certified' : 'Collating';
      }

      const constituencyData = regionConstituencies.map((con: any) => {
        const activeStations = (con.pollingStations || []).filter((ps: any) => !excludedSet.has(ps.code));
        const conStations = activeStations.length;
        const conMaxVoters = activeStations.reduce((sum: number, ps: any) => sum + (ps.registeredVoters || 0), 0);
        const conPinkSheets = pinkSheets.filter((ps: any) => ps.pollingStation?.constituencyId === con.id);
        const conReported = conPinkSheets.length;

        const candVotesCon: Record<string, number> = {};
        let totalConVotes = 0;

        conPinkSheets.forEach((ps: any) => {
          if (ps.status !== 'VERIFIED') return;
          ps.voteResults.forEach((vr: any) => {
            candVotesCon[vr.candidateId] = (candVotesCon[vr.candidateId] || 0) + vr.votesCount;
            totalConVotes += vr.votesCount;
          });
        });

        const conVotesPct: Record<string, number> = {};
        event.candidates.forEach((ec: any) => {
          const votes = candVotesCon[ec.candidate.id] || 0;
          conVotesPct[ec.candidate.id] = totalConVotes > 0 ? parseFloat(((votes / totalConVotes) * 100).toFixed(1)) : 0;
        });

        let conStatus: 'Certified' | 'Collating' | 'Pending' = 'Pending';
        if (conReported > 0) {
          conStatus = conReported >= conStations && conStations > 0 ? 'Certified' : 'Collating';
        }

        return {
          id: con.id,
          name: con.name,
          stations: conStations,
          reported: conReported,
          maxVoters: conMaxVoters,
          status: conStatus,
          votesPct: conVotesPct,
        };
      });

      const centersData = directStations.map((st: any) => {
        const sheet = regionPinkSheets.find((ps: any) => ps.pollingStationId === st.id);
        const candVotesSt: Record<string, number> = {};
        let totalStVotes = 0;

        if (sheet) {
          sheet.voteResults.forEach((vr: any) => {
            candVotesSt[vr.candidateId] = (candVotesSt[vr.candidateId] || 0) + vr.votesCount;
            totalStVotes += vr.votesCount;
          });
        }

        const stVotesPct: Record<string, number> = {};
        event.candidates.forEach((ec: any) => {
          const votes = candVotesSt[ec.candidate.id] || 0;
          stVotesPct[ec.candidate.id] = totalStVotes > 0 ? parseFloat(((votes / totalStVotes) * 100).toFixed(1)) : 0;
        });

        let stStatus: 'Certified' | 'Collating' | 'Pending' = 'Pending';
        if (sheet) {
          stStatus = sheet.status === 'VERIFIED' || sheet.status === 'CERTIFIED' ? 'Certified' : 'Collating';
        }

        return {
          id: st.id,
          code: st.code,
          name: st.name,
          centreNo: st.centreNo,
          stationNo: st.stationNo,
          registeredVoters: st.registeredVoters,
          validVotes: sheet?.validVotes || 0,
          rejectedVotes: sheet?.rejectedVotes || 0,
          votesCast: sheet?.totalVotesCast || 0,
          overVoting: sheet?.overVotingFlag || false,
          reported: sheet ? 1 : 0,
          status: stStatus,
          votesPct: stVotesPct,
          votesCount: candVotesSt,
        };
      });

      return {
        id: r.id,
        name: r.name,
        code: r.code,
        constituencies: regionConstituencies.length,
        stations: totalStations,
        stationsReported,
        verifiedStations,
        maxVoters,
        totalVotes: totalRegionVotes,
        rejectedVotes: totalRegionRejected,
        formallyCertified: formalCert?.status === 'CERTIFIED',
        status,
        votesPct,
        votesCount: candVotesRegion,
        data: constituencyData,
        centers: centersData,
      };
    });

    return NextResponse.json(mappedRegions);
  } catch (error: any) {
    console.error('Error fetching regional results:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
