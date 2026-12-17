import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { hashPassword } from '../../../../lib/auth';
import { sendAccountCredentialsEmail } from '../../../../lib/mailer';
import { getAuthenticatedUser, requireRoles } from '../../../../lib/serverAuth';

const dbRoleToFeRole: Record<string, string> = {
  POLLING_OBSERVER: 'Observer',
  COLLATION_AGENT: 'Collation Agent',
  REGIONAL_COORD: 'Regional Coord.',
  SUPER_ADMIN: 'Super Admin',
  HQ_ADMIN: 'HQ Admin',
};

const feRoleToDbRole: Record<string, 'POLLING_OBSERVER' | 'COLLATION_AGENT' | 'REGIONAL_COORD' | 'SUPER_ADMIN' | 'HQ_ADMIN'> = {
  Observer: 'POLLING_OBSERVER',
  'Collation Agent': 'COLLATION_AGENT',
  'Regional Coord.': 'REGIONAL_COORD',
  'Super Admin': 'SUPER_ADMIN',
  'HQ Admin': 'HQ_ADMIN',
};

function generateDefaultPassword(): string {
  return `Pass#${Math.floor(100000 + Math.random() * 900000)}`;
}

function formatRelativeTime(date: Date | null): string {
  if (!date) return 'Never';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return date.toISOString().split('T')[0];
}

export async function GET(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN', 'REGIONAL_COORD']);
    if (auth.errorResponse) return auth.errorResponse;

    const currentUser = auth.user;
    const isAdmin = currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'HQ_ADMIN';

    const { searchParams } = new URL(request.url);
    const eventId = searchParams.get('eventId');

    const whereClause: Record<string, unknown> = {
      role: {
        in: ['POLLING_OBSERVER', 'COLLATION_AGENT', 'REGIONAL_COORD'],
      },
    };

    if (currentUser?.role === 'REGIONAL_COORD' && currentUser.assignedRegionId) {
      whereClause.assignedRegionId = currentUser.assignedRegionId;
    }

    const agents = await prisma.user.findMany({
      where: whereClause,
      include: {
        assignedRegion: true,
        assignedConstituency: true,
        assignedStation: {
          include: { region: true },
        },
        pinkSheetsSubmitted: eventId
          ? {
              where: { eventId },
              select: { id: true, status: true, overVotingFlag: true },
            }
          : {
              select: { id: true, status: true, overVotingFlag: true },
            },
      },
      orderBy: { createdAt: 'desc' },
    });

    const mappedAgents = agents.map((a) => {
      const resolvedRegion = a.assignedRegion || a.assignedStation?.region || null;
      const verifiedCount = a.pinkSheetsSubmitted.filter((s) => s.status === 'VERIFIED').length;
      const pendingCount = a.pinkSheetsSubmitted.filter((s) => s.status === 'PENDING').length;

      return {
        id: a.customId || a.id,
        realId: a.id,
        username: a.customId || '',
        name: a.name,
        email: a.email,
        phone: a.phone || '',
        role: dbRoleToFeRole[a.role] || 'Observer',
        regionId: resolvedRegion?.id || '',
        region: resolvedRegion?.name || '',
        regionCode: resolvedRegion?.code || '',
        constituency: a.assignedConstituency?.name || '',
        centerId: a.assignedStation?.id || '',
        centerCode: a.assignedStation?.code || '',
        centerName: a.assignedStation?.name || '',
        stationNo: a.assignedStation?.stationNo ?? null,
        centreNo: a.assignedStation?.centreNo ?? null,
        centerMaxVoters: a.assignedStation?.registeredVoters || 0,
        status: a.status || 'Active',
        password: isAdmin ? a.plainPassword || '' : '',
        submissionsCount: a.pinkSheetsSubmitted.length,
        verifiedSubmissionsCount: verifiedCount,
        pendingSubmissionsCount: pendingCount,
        lastActive: formatRelativeTime(a.lastActiveAt),
        lastActiveAt: a.lastActiveAt ? a.lastActiveAt.toISOString() : null,
      };
    });

    return NextResponse.json(mappedAgents);
  } catch (error) {
    console.error('Error getting setup agents:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN', 'REGIONAL_COORD']);
    if (auth.errorResponse) return auth.errorResponse;

    const { name, email, phone, role, region, constituency, centerCode, username, password } = await request.json();

    if (!name?.trim() || !email?.trim()) {
      return NextResponse.json({ error: 'Full name and email address are required.' }, { status: 400 });
    }

    let assignedRegionId: string | null = null;
    let assignedConstituencyId: string | null = null;
    let assignedStationId: string | null = null;
    let resolvedRegionName = region || 'National';

    if (centerCode && centerCode !== 'N/A') {
      const ps = await prisma.pollingStation.findFirst({
        where: { OR: [{ code: centerCode }, { id: centerCode }, { name: centerCode }] },
        include: { region: true },
      });
      if (ps) {
        assignedStationId = ps.id;
        if (ps.regionId) {
          assignedRegionId = ps.regionId;
          resolvedRegionName = ps.region?.name || resolvedRegionName;
        }
      }
    }

    if (!assignedRegionId && region && region !== 'All') {
      const reg = await prisma.region.findFirst({
        where: { OR: [{ id: region }, { name: region }, { code: region }] },
      });
      if (reg) {
        assignedRegionId = reg.id;
        resolvedRegionName = reg.name;
      }
    }

    if (constituency && constituency !== 'All') {
      const con = await prisma.constituency.findFirst({
        where: { OR: [{ id: constituency }, { name: constituency }] },
      });
      if (con) assignedConstituencyId = con.id;
    }

    // Regional Coordinator jurisdiction lock
    if (auth.user.role === 'REGIONAL_COORD') {
      if (role === 'Super Admin' || role === 'HQ Admin' || role === 'Regional Coord.') {
        return NextResponse.json(
          { error: 'Regional Coordinators can only deploy Collation Agents and Polling Observers.' },
          { status: 403 }
        );
      }
      if (auth.user.assignedRegionId) {
        if (assignedRegionId && assignedRegionId !== auth.user.assignedRegionId) {
          return NextResponse.json(
            { error: `Jurisdiction Error: You can only deploy agents within ${auth.user.assignedRegion?.name || 'your assigned region'}.` },
            { status: 403 }
          );
        }
        assignedRegionId = auth.user.assignedRegionId;
        resolvedRegionName = auth.user.assignedRegion?.name || resolvedRegionName;
      }
    }

    const finalPassword = typeof password === 'string' && password.trim() ? password.trim() : generateDefaultPassword();
    const passwordHash = await hashPassword(finalPassword);

    const customId =
      typeof username === 'string' && username.trim()
        ? username.trim()
        : `NDC-A-${String(Date.now()).slice(-4)}`;
    const dbRole = feRoleToDbRole[role] || 'COLLATION_AGENT';

    const newAgent = await prisma.user.create({
      data: {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: typeof phone === 'string' ? phone.trim() : '',
        role: dbRole,
        customId,
        plainPassword: finalPassword,
        passwordHash,
        assignedRegionId,
        assignedConstituencyId,
        assignedStationId,
        status: 'Active',
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: auth.user.id,
        action: 'Field Agent Deployed',
        actionLabel: 'Deployed',
        targetEntity: 'User',
        targetId: `${newAgent.name} (${customId})`,
        reason: `Assigned as ${role || 'Collation Agent'} in ${resolvedRegionName}${centerCode ? ` · ${centerCode}` : ''}.`,
      },
    });

    await sendAccountCredentialsEmail({
      toEmail: newAgent.email,
      agentName: newAgent.name,
      customId,
      password: finalPassword,
      role: role || 'Collation Agent',
      region: resolvedRegionName,
      constituency: constituency || 'Regional Congress Centre',
      centerCode: centerCode || 'N/A',
    });

    return NextResponse.json({
      ...newAgent,
      plainPassword: finalPassword,
      emailSent: true,
    });
  } catch (error: unknown) {
    console.error('Error creating agent:', error);
    const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code?: string }).code : undefined;
    if (code === 'P2002') {
      return NextResponse.json({ error: 'An agent with this email or username already exists.' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Failed to deploy agent record.' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN', 'REGIONAL_COORD']);
    if (auth.errorResponse) return auth.errorResponse;

    const { id, name, email, phone, role, region, constituency, centerCode, username, password, resetCredentials } =
      await request.json();

    if (!id) {
      return NextResponse.json({ error: 'Agent ID is required.' }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: { OR: [{ id }, { customId: id }] },
    });

    if (!user) {
      return NextResponse.json({ error: 'Agent not found.' }, { status: 404 });
    }

    if (auth.user.role === 'REGIONAL_COORD') {
      if (auth.user.assignedRegionId && user.assignedRegionId !== auth.user.assignedRegionId) {
        return NextResponse.json(
          { error: 'Jurisdiction Error: You can only edit agents in your assigned region.' },
          { status: 403 }
        );
      }
      if (role === 'Super Admin' || role === 'HQ Admin' || role === 'Regional Coord.') {
        return NextResponse.json(
          { error: 'Regional Coordinators can only assign Collation Agent or Observer roles.' },
          { status: 403 }
        );
      }
    }

    let assignedRegionId: string | null = null;
    let assignedConstituencyId: string | null = null;
    let assignedStationId: string | null = null;

    if (centerCode && centerCode !== 'N/A') {
      const ps = await prisma.pollingStation.findFirst({
        where: { OR: [{ code: centerCode }, { id: centerCode }, { name: centerCode }] },
      });
      if (ps) {
        assignedStationId = ps.id;
        if (ps.regionId) assignedRegionId = ps.regionId;
      }
    }

    if (!assignedRegionId && region && region !== 'All') {
      const reg = await prisma.region.findFirst({
        where: { OR: [{ id: region }, { name: region }, { code: region }] },
      });
      if (reg) assignedRegionId = reg.id;
    }

    if (auth.user.role === 'REGIONAL_COORD' && auth.user.assignedRegionId) {
      if (assignedRegionId && assignedRegionId !== auth.user.assignedRegionId) {
        return NextResponse.json(
          { error: 'Jurisdiction Error: Cannot reassign agents outside your region.' },
          { status: 403 }
        );
      }
      assignedRegionId = auth.user.assignedRegionId;
    }

    if (constituency && constituency !== 'All') {
      const con = await prisma.constituency.findFirst({
        where: { OR: [{ id: constituency }, { name: constituency }] },
      });
      if (con) assignedConstituencyId = con.id;
    }

    const dataToUpdate: Record<string, unknown> = {
      name: typeof name === 'string' && name.trim() ? name.trim() : user.name,
      email: typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : user.email,
      phone: typeof phone === 'string' ? phone.trim() : user.phone,
      role: feRoleToDbRole[role] || user.role,
      assignedRegionId,
      assignedConstituencyId,
      assignedStationId,
    };

    if (typeof username === 'string' && username.trim()) {
      dataToUpdate.customId = username.trim();
    }

    let newPassword: string | null = null;
    if (resetCredentials) {
      newPassword = generateDefaultPassword();
      dataToUpdate.plainPassword = newPassword;
      dataToUpdate.passwordHash = await hashPassword(newPassword);
    } else if (typeof password === 'string' && password.trim()) {
      newPassword = password.trim();
      dataToUpdate.plainPassword = newPassword;
      dataToUpdate.passwordHash = await hashPassword(newPassword);
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: dataToUpdate,
    });

    if (resetCredentials && newPassword) {
      await sendAccountCredentialsEmail({
        toEmail: updated.email,
        agentName: updated.name,
        customId: updated.customId || updated.email,
        password: newPassword,
        role: role || dbRoleToFeRole[updated.role],
        region: region || 'National',
        constituency: constituency || 'Regional Congress Centre',
        centerCode: centerCode || 'N/A',
      });

      await prisma.auditLog.create({
        data: {
          userId: auth.user.id,
          action: 'Agent Password Reset',
          actionLabel: 'Credentials Reset',
          targetEntity: 'User',
          targetId: `${updated.name} (${updated.customId || updated.email})`,
          reason: 'Generated fresh login password and emailed credentials.',
        },
      });
    }

    return NextResponse.json({
      ...updated,
      plainPassword: newPassword ?? updated.plainPassword,
      credentialsReset: Boolean(resetCredentials && newPassword),
    });
  } catch (error: unknown) {
    console.error('Error updating agent:', error);
    const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code?: string }).code : undefined;
    if (code === 'P2002') {
      return NextResponse.json({ error: 'An agent with this email or username already exists.' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN', 'REGIONAL_COORD']);
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await request.json();
    if (!id) {
      return NextResponse.json({ error: 'Agent ID is required.' }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: { OR: [{ id }, { customId: id }] },
    });

    if (!user) {
      return NextResponse.json({ error: 'Agent not found.' }, { status: 404 });
    }

    if (auth.user.role === 'REGIONAL_COORD' && auth.user.assignedRegionId && user.assignedRegionId !== auth.user.assignedRegionId) {
      return NextResponse.json({ error: 'Jurisdiction Error: Cannot modify agents outside your region.' }, { status: 403 });
    }

    const newStatus = user.status === 'Active' ? 'Suspended' : 'Active';

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { status: newStatus },
    });

    await prisma.auditLog.create({
      data: {
        userId: auth.user.id,
        action: newStatus === 'Suspended' ? 'Agent Suspended' : 'Agent Reactivated',
        actionLabel: newStatus,
        targetEntity: 'User',
        targetId: `${updated.name} (${updated.customId || updated.email})`,
        reason: `Status changed to ${newStatus} by ${auth.user.name}.`,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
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
      return NextResponse.json({ error: 'Agent ID is required.' }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: { OR: [{ id }, { customId: id }] },
    });

    if (!user) {
      return NextResponse.json({ error: 'Agent not found.' }, { status: 404 });
    }

    await prisma.user.delete({
      where: { id: user.id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting agent:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
