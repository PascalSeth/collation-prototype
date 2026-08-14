import { NextResponse } from 'next/server';
import prisma from '../../../../../lib/prisma';

export async function POST(request: Request) {
  try {
    const { eventId, candidateLinks } = await request.json();

    if (!eventId || !Array.isArray(candidateLinks)) {
      return NextResponse.json({ error: 'Event ID and candidate links array are required' }, { status: 400 });
    }

    // Delete existing candidates for this event
    await prisma.eventCandidate.deleteMany({
      where: { eventId }
    });

    // Re-create candidates links in bulk
    const validLinks = candidateLinks.filter((link: any) => link.candidateId);
    if (validLinks.length > 0) {
      await prisma.eventCandidate.createMany({
        data: validLinks.map((link: any) => ({
          eventId,
          candidateId: link.candidateId,
          ballotPosition: link.ballotPosition ? parseInt(link.ballotPosition) : 1
        }))
      });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error syncing event candidates:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
