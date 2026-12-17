import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { hashPassword } from '../../../../lib/auth';
import { sendAccountCredentialsEmail } from '../../../../lib/mailer';
import { requireRoles } from '../../../../lib/serverAuth';

function generateDefaultPassword(): string {
  return `Pass#${Math.floor(100000 + Math.random() * 900000)}`;
}

const dbRoleToFeRole: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  HQ_ADMIN: 'HQ Admin',
  REGIONAL_COORD: 'Regional Coord.',
  COLLATION_AGENT: 'Collation Agent',
  POLLING_OBSERVER: 'Observer',
};

const feRoleToDbRole: Record<string, any> = {
  'Super Admin': 'SUPER_ADMIN',
  'HQ Admin': 'HQ_ADMIN',
  'Regional Coord.': 'REGIONAL_COORD',
  'Collation Agent': 'COLLATION_AGENT',
  'Observer': 'POLLING_OBSERVER',
};

export async function GET() {
  try {
    const auth = await requireRoles(['SUPER_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const users = await prisma.user.findMany({
      where: {
        role: {
          in: ['SUPER_ADMIN', 'HQ_ADMIN']
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    const mappedUsers = users.map(u => ({
      id: u.customId || u.id,
      realId: u.id,
      username: u.customId || '',
      name: u.name,
      email: u.email,
      role: dbRoleToFeRole[u.role] || 'HQ Admin',
      status: u.status || 'Active',
      lastLogin: u.lastActiveAt ? u.lastActiveAt.toISOString().split('T')[0] : '',
      twoFA: u.twoFactorEnabled,
      password: u.plainPassword || '',
    }));

    return NextResponse.json(mappedUsers);
  } catch (error: any) {
    console.error('Error getting system users:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const { name, email, username, password, role, twoFA } = await request.json();

    if (!name || !email) {
      return NextResponse.json({ error: 'Name and email are required' }, { status: 400 });
    }

    const dbRole = feRoleToDbRole[role] || 'HQ_ADMIN';
    const customId = typeof username === 'string' && username.trim()
      ? username.trim()
      : `NDC-U-${String(Date.now()).slice(-4)}`;
    const finalPassword = typeof password === 'string' && password.trim()
      ? password.trim()
      : generateDefaultPassword();
    const passwordHash = await hashPassword(finalPassword);

    const newUser = await prisma.user.create({
      data: {
        name,
        email,
        role: dbRole,
        twoFactorEnabled: !!twoFA,
        customId,
        plainPassword: finalPassword,
        passwordHash,
        status: 'Active',
      }
    });

    await sendAccountCredentialsEmail({
      toEmail: email,
      agentName: name,
      customId,
      password: finalPassword,
      role: role || 'HQ Admin',
    });

    return NextResponse.json(newUser);
  } catch (error: any) {
    console.error('Error creating system user:', error);
    if (error.code === 'P2002') {
      return NextResponse.json({ error: 'A user with this email or username already exists.' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const { id, name, email, username, password, role, twoFA, resetCredentials } = await request.json();

    if (!id) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { id },
          { customId: id }
        ]
      }
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const dataToUpdate: any = {
      name,
      email,
      role: feRoleToDbRole[role] || user.role,
      twoFactorEnabled: !!twoFA,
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

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: dataToUpdate
    });

    if (resetCredentials && newPassword) {
      await sendAccountCredentialsEmail({
        toEmail: email || user.email,
        agentName: name || user.name,
        customId: updatedUser.customId || updatedUser.email,
        password: newPassword,
        role: role || dbRoleToFeRole[updatedUser.role] || 'HQ Admin',
      });
    }

    return NextResponse.json(updatedUser);
  } catch (error: any) {
    console.error('Error updating system user:', error);
    if (error.code === 'P2002') {
      return NextResponse.json({ error: 'A user with this email or username already exists.' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const { id, status } = await request.json();

    if (!id) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { id },
          { customId: id }
        ]
      }
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const newStatus = status || (user.status === 'Active' ? 'Suspended' : 'Active');

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { status: newStatus }
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('Error updating user status:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { id },
          { customId: id }
        ]
      }
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    await prisma.user.delete({
      where: { id: user.id }
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting user:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
