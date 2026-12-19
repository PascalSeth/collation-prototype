import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { hashPassword } from '../../../../lib/auth';
import { requireRoles } from '../../../../lib/serverAuth';
import {
  resolveNameParts,
  generateUniqueUsernameAndEmail,
  generateSurnamePassword,
} from '../../../../lib/credentials';

const dbRoleToFeRole: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  HQ_ADMIN: 'HQ Admin',
  REGIONAL_COORD: 'Regional Coord.',
  COLLATION_AGENT: 'Collation Agent',
  POLLING_OBSERVER: 'Observer',
};

const feRoleToDbRole: Record<
  string,
  'SUPER_ADMIN' | 'HQ_ADMIN' | 'REGIONAL_COORD' | 'COLLATION_AGENT' | 'POLLING_OBSERVER'
> = {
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
      phone: u.phone || '',
      role: dbRoleToFeRole[u.role] || 'HQ Admin',
      status: u.status || 'Active',
      lastLogin: u.lastActiveAt ? u.lastActiveAt.toISOString().split('T')[0] : '',
      twoFA: u.twoFactorEnabled,
      password: u.plainPassword || '',
    }));

    return NextResponse.json(mappedUsers);
  } catch (error: unknown) {
    console.error('Error getting system users:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const { firstName, lastName, name, phone, username, password, role, twoFA } = await request.json();

    const parts = resolveNameParts({ firstName, lastName, name });
    if (!parts.fullName) {
      return NextResponse.json({ error: 'First name and last name are required.' }, { status: 400 });
    }

    const dbRole = feRoleToDbRole[role] || 'HQ_ADMIN';
    const { username: customId, email: generatedEmail } = await generateUniqueUsernameAndEmail(
      parts.firstName,
      parts.lastName,
      typeof username === 'string' ? username : undefined
    );
    const finalPassword =
      typeof password === 'string' && password.trim()
        ? password.trim()
        : generateSurnamePassword(parts.lastName, parts.firstName);
    const passwordHash = await hashPassword(finalPassword);

    const newUser = await prisma.user.create({
      data: {
        name: parts.fullName,
        email: generatedEmail,
        phone: typeof phone === 'string' ? phone.trim() : '',
        role: dbRole,
        twoFactorEnabled: !!twoFA,
        customId,
        plainPassword: finalPassword,
        passwordHash,
        status: 'Active',
      }
    });

    return NextResponse.json({
      ...newUser,
      username: customId,
      plainPassword: finalPassword,
    });
  } catch (error: unknown) {
    console.error('Error creating system user:', error);
    const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code?: string }).code : undefined;
    if (code === 'P2002') {
      return NextResponse.json({ error: 'A user with this email or username already exists.' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const { id, firstName, lastName, name, phone, username, password, role, twoFA, resetCredentials } = await request.json();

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

    const parts = resolveNameParts({ firstName, lastName, name: name || user.name });
    const dataToUpdate: Record<string, unknown> = {
      name: parts.fullName || user.name,
      phone: typeof phone === 'string' ? phone.trim() : user.phone,
      role: feRoleToDbRole[role] || user.role,
      twoFactorEnabled: !!twoFA,
    };

    if (typeof username === 'string' && username.trim()) {
      dataToUpdate.customId = username.trim().toLowerCase();
    }

    let newPassword: string | null = null;
    if (resetCredentials) {
      newPassword = generateSurnamePassword(parts.lastName, parts.firstName);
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

    return NextResponse.json({
      ...updatedUser,
      username: updatedUser.customId || '',
      plainPassword: newPassword || updatedUser.plainPassword || '',
    });
  } catch (error: unknown) {
    console.error('Error updating system user:', error);
    const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code?: string }).code : undefined;
    if (code === 'P2002') {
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
  } catch (error: unknown) {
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
  } catch (error: unknown) {
    console.error('Error deleting user:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
