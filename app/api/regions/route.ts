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

    const dbRegions = await prisma.region.findMany({
      include: {
        constituencies: {
          include: {
            pollingStations: true,
            _count: { select: { pollingStations: true } }
          }
        }
      },
      orderBy: { name: 'asc' }
    });

    const pinkSheets = await prisma.pinkSheet.findMany({
      where: { eventId: event.id },
      include: {
        pollingStation: {
          include: { constituency: true }
        },
        voteResults: true,
      }
    });

    const mappedRegions = dbRegions.map((r: any, idx: number) => {
      const regionConstituencies = r.constituencies;
      const totalStations = regionConstituencies.reduce((sum: number, c: any) => sum + c.pollingStations.length, 0);

      const regionPinkSheets = pinkSheets.filter((ps: any) => ps.pollingStation?.constituency?.regionId === r.id);
      const stationsReported = regionPinkSheets.length;

      const candVotesRegion: Record<string, number> = {};
      let totalRegionVotes = 0;

      regionPinkSheets.forEach((ps: any) => {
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

      let status: 'Certified' | 'Collating' | 'Pending' = 'Pending';
      if (stationsReported > 0) {
        status = stationsReported >= totalStations && totalStations > 0 ? 'Certified' : 'Collating';
      }

      const constituencyData = regionConstituencies.map((con: any) => {
        const conStations = con.pollingStations.length;
        const conPinkSheets = pinkSheets.filter((ps: any) => ps.pollingStation?.constituencyId === con.id);
        const conReported = conPinkSheets.length;

        const candVotesCon: Record<string, number> = {};
        let totalConVotes = 0;

        conPinkSheets.forEach((ps: any) => {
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
          status: conStatus,
          votesPct: conVotesPct,
        };
      });

      return {
        id: r.id,
        name: r.name,
        code: r.code,
        constituencies: regionConstituencies.length,
        stations: totalStations,
        stationsReported,
        status,
        votesPct,
        data: constituencyData,
      };
    });

    return NextResponse.json(mappedRegions);
  } catch (error: any) {
    console.error('Error fetching regional results:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
