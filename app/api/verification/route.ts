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
      return NextResponse.json({ pendingSheets: [], certifications: [] });
    }

    const pendingSheets = await prisma.pinkSheet.findMany({
      where: {
        eventId: event.id,
        OR: [
          { status: 'PENDING' },
          { overVotingFlag: true }
        ]
      },
      include: {
        pollingStation: {
          include: {
            constituency: { include: { region: true } }
          }
        },
        submittedBy: true,
        voteResults: { include: { candidate: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    const dbConstituencyCerts = await prisma.constituencyCertification.findMany({
      where: { eventId: event.id },
      include: {
        constituency: { include: { region: true } },
        certifiedBy: true
      }
    });

    const mappedSheets = pendingSheets.map((ps: any) => ({
      id: ps.id,
      stationCode: ps.pollingStation?.code || '',
      stationName: ps.pollingStation?.name || '',
      constituency: ps.pollingStation?.constituency?.name || '',
      region: ps.pollingStation?.constituency?.region?.name || '',
      submittedBy: ps.submittedBy?.name || '',
      submittedAt: ps.createdAt.toISOString().replace('T', ' ').slice(0, 16),
      totalCast: ps.totalVotesCast,
      rejected: ps.rejectedVotes,
      valid: ps.validVotes,
      status: ps.status,
      overVoting: ps.overVotingFlag,
      images: ps.imageUrls || [],
    }));

    const mappedCerts = dbConstituencyCerts.map((c: any) => ({
      id: c.id,
      constituency: c.constituency.name,
      region: c.constituency.region.name,
      certifiedBy: c.certifiedBy?.name || 'HQ Officer',
      certifiedAt: c.certifiedAt ? c.certifiedAt.toISOString() : '',
      status: c.status,
      notes: c.notes || '',
    }));

    return NextResponse.json({
      pendingSheets: mappedSheets,
      certifications: mappedCerts,
    });
  } catch (error: any) {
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

    const { constituencyName, status, notes } = await request.json();

    if (!constituencyName || !status) {
      return NextResponse.json({ error: 'Constituency name and status are required' }, { status: 400 });
    }

    const con = await prisma.constituency.findFirst({
      where: { OR: [{ name: constituencyName }, { code: constituencyName }] }
    });

    if (!con) {
      return NextResponse.json({ error: `Constituency "${constituencyName}" not found` }, { status: 404 });
    }

    // Regional Jurisdiction Check: Regional Coordinators can only certify constituencies in their assigned region
    if (auth.user.role === 'REGIONAL_COORD' && auth.user.assignedRegionId) {
      if (con.regionId !== auth.user.assignedRegionId) {
        return NextResponse.json({
          error: `Jurisdiction Error: You are assigned to ${auth.user.assignedRegion?.name || 'your region'} and cannot certify constituencies in other regions.`
        }, { status: 403 });
      }
    }

    const activeEv = await prisma.electionEvent.findFirst({ where: { status: 'ACTIVE' } });
    if (!activeEv) {
      return NextResponse.json({ error: 'No active election event' }, { status: 400 });
    }

    const uid = auth.user.id;

    const cert = await prisma.constituencyCertification.upsert({
      where: {
        eventId_constituencyId: {
          eventId: activeEv.id,
          constituencyId: con.id,
        }
      },
      update: {
        status,
        certifiedAt: new Date(),
        certifiedById: uid,
        notes,
      },
      create: {
        eventId: activeEv.id,
        constituencyId: con.id,
        status,
        certifiedAt: new Date(),
        certifiedById: uid,
        notes,
      }
    });

    // Record Audit Log for Constituency Certification
    await prisma.auditLog.create({
      data: {
        userId: auth.user.id,
        action: status === 'CERTIFIED' ? 'Constituency Collation Certified' : 'Constituency Collation Rejected',
        actionLabel: status === 'CERTIFIED' ? 'Certified' : 'Rejected',
        targetEntity: 'Constituency',
        targetId: `${con.name} (${con.code})`,
        reason: notes || `Supervisor (${auth.user.name}) marked constituency certification as ${status}.`,
      }
    });

    return NextResponse.json(cert);
  } catch (error: any) {
    console.error('Error certifying constituency:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
