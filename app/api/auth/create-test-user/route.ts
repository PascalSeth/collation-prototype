import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { hashPassword } from '../../../../lib/auth';

export async function POST(request: Request) {
  try {
    const { email, password, name, role, customId } = await request.json();

    if (!email || !password || !name || !role || !customId) {
      return NextResponse.json({ error: 'All fields (email, password, name, role, customId) are required' }, { status: 400 });
    }

    // 1. Hash the password natively using SHA-256 Web Crypto
    const passwordHash = await hashPassword(password);

    // 2. Create or update the user in the Prisma database directly
    const dbUser = await prisma.user.upsert({
      where: { email },
      update: {
        name,
        role,
        customId,
        passwordHash,
        status: 'Active',
      },
      create: {
        email,
        name,
        role,
        customId,
        passwordHash,
        status: 'Active',
      }
    });

    return NextResponse.json({
      message: 'Test user created/synced successfully in database',
      user: {
        id: dbUser.id,
        email: dbUser.email,
        name: dbUser.name,
        role: dbUser.role,
        customId: dbUser.customId,
      }
    });
  } catch (error: any) {
    console.error('Error creating test user:', error);
    return NextResponse.json({ error: `Internal server error: ${error.message}` }, { status: 500 });
  }
}
