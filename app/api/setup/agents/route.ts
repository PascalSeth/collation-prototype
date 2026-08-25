import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { hashPassword } from '../../../../lib/auth';
import { sendAgentPinEmail } from '../../../../lib/mailer';
import { requireRoles } from '../../../../lib/serverAuth';

const dbRoleToFeRole: Record<string, string> = {
  POLLING_OBSERVER: 'Observer',
  COLLATION_AGENT: 'Collation Agent',
  REGIONAL_COORD: 'Regional Coord.',
  SUPER_ADMIN: 'Super Admin',
  HQ_ADMIN: 'HQ Admin'
};

const feRoleToDbRole: Record<string, any> = {
  'Observer': 'POLLING_OBSERVER',
  'Collation Agent': 'COLLATION_AGENT',
  'Regional Coord.': 'REGIONAL_COORD',
  'Super Admin': 'SUPER_ADMIN',
  'HQ Admin': 'HQ_ADMIN'
};

function generateEventPin(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const eventId = searchParams.get('eventId');

    const agents = await prisma.user.findMany({
      where: {
        role: {
          in: ['POLLING_OBSERVER', 'COLLATION_AGENT', 'REGIONAL_COORD']
        }
      },
      include: {
        assignedRegion: true,
        assignedConstituency: true,
        assignedStation: true,
        pinkSheetsSubmitted: eventId ? {
          where: { eventId },
          select: { id: true }
        } : {
          select: { id: true }
        },
        _count: {
          select: {
            pinkSheetsSubmitted: true
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    const mappedAgents = agents.map(a => ({
      id: a.customId || a.id,
      realId: a.id,
      name: a.name,
      email: a.email,
      phone: a.phone || '',
      role: dbRoleToFeRole[a.role] || 'Observer',
      region: a.assignedRegion?.name || '',
      constituency: a.assignedConstituency?.name || '',
      centerCode: a.assignedStation?.code || '',
      status: a.status || 'Active',
      pin: a.eventPin || '123456',
      submissionsCount: a.pinkSheetsSubmitted.length,
      lastActive: a.lastActiveAt ? a.lastActiveAt.toISOString().split('T')[1].slice(0, 5) : 'Never'
    }));

    return NextResponse.json(mappedAgents);
  } catch (error: any) {
    console.error('Error getting setup agents:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const { name, email, phone, role, region, constituency, centerCode } = await request.json();

    if (!name || !email) {
      return NextResponse.json({ error: 'Name and email are required' }, { status: 400 });
    }

    let assignedRegionId = null;
    let assignedConstituencyId = null;
    let assignedStationId = null;

    if (region && region !== 'All') {
      const reg = await prisma.region.findFirst({
        where: { OR: [{ name: region }, { code: region }] }
      });
      if (reg) assignedRegionId = reg.id;
    }

    if (constituency && constituency !== 'All') {
      const con = await prisma.constituency.findFirst({
        where: { name: constituency }
      });
      if (con) assignedConstituencyId = con.id;
    }

    if (centerCode && centerCode !== 'N/A') {
      const ps = await prisma.pollingStation.findFirst({
        where: { OR: [{ code: centerCode }, { name: centerCode }] }
      });
      if (ps) assignedStationId = ps.id;
    }

    // System Auto-Generates 6-Digit Event PIN!
    const eventPin = generateEventPin();
    const pinHash = await hashPassword(eventPin);

    const customId = `NDC-O-${String(Date.now()).slice(-4)}`;
    const dbRole = feRoleToDbRole[role] || 'POLLING_OBSERVER';

    const newAgent = await prisma.user.create({
      data: {
        name,
        email,
        phone,
        role: dbRole,
        customId,
        eventPin,
        pinHash,
        assignedRegionId,
        assignedConstituencyId,
        assignedStationId,
        status: 'Active',
      }
    });

    // Send automated email via Nodemailer
    await sendAgentPinEmail({
      toEmail: email,
      agentName: name,
      customId,
      eventPin,
      role,
      region: region || 'National',
      constituency: constituency || 'All Constituencies',
      centerCode: centerCode || 'N/A'
    });

    return NextResponse.json({
      ...newAgent,
      eventPin,
      emailSent: true,
    });
  } catch (error: any) {
    console.error('Error creating agent:', error);
    if (error.code === 'P2002') {
      return NextResponse.json({ error: 'An agent with this email already exists.' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Failed to create agent record' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const { id, name, email, phone, role, region, constituency, centerCode, resetCredentials } = await request.json();

    if (!id) {
      return NextResponse.json({ error: 'Agent ID is required' }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: { OR: [{ id }, { customId: id }] }
    });

    if (!user) {
      return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
    }

    let assignedRegionId = null;
    let assignedConstituencyId = null;
    let assignedStationId = null;

    if (region && region !== 'All') {
      const reg = await prisma.region.findFirst({
        where: { OR: [{ name: region }, { code: region }] }
      });
      if (reg) assignedRegionId = reg.id;
    }

    if (constituency && constituency !== 'All') {
      const con = await prisma.constituency.findFirst({
        where: { name: constituency }
      });
      if (con) assignedConstituencyId = con.id;
    }

    if (centerCode && centerCode !== 'N/A') {
      const ps = await prisma.pollingStation.findFirst({
        where: { OR: [{ code: centerCode }, { name: centerCode }] }
      });
      if (ps) assignedStationId = ps.id;
    }

    const dataToUpdate: any = {
      name,
      email,
      phone,
      role: feRoleToDbRole[role] || user.role,
      assignedRegionId,
      assignedConstituencyId,
      assignedStationId,
    };

    let newPin: string | null = null;
    if (resetCredentials) {
      newPin = generateEventPin();
      dataToUpdate.eventPin = newPin;
      dataToUpdate.pinHash = await hashPassword(newPin);
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: dataToUpdate
    });

    if (resetCredentials && newPin) {
      await sendAgentPinEmail({
        toEmail: email || user.email,
        agentName: name || user.name,
        customId: user.customId || 'NDC-AGENT',
        eventPin: newPin,
        role,
        region,
        constituency,
        centerCode
      });
    }

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('Error updating agent:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await request.json();
    if (!id) {
      return NextResponse.json({ error: 'Agent ID is required' }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: { OR: [{ id }, { customId: id }] }
    });

    if (!user) {
      return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
    }

    const newStatus = user.status === 'Active' ? 'Suspended' : 'Active';

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { status: newStatus }
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('Error toggling agent status:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Agent ID is required' }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: { OR: [{ id }, { customId: id }] }
    });

    if (!user) {
      return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
    }

    await prisma.user.delete({
      where: { id: user.id }
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting agent:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
