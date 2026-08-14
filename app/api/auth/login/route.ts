import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import prisma from '../../../../lib/prisma';
import { hashPassword, signToken } from '../../../../lib/auth';

export async function POST(request: Request) {
  try {
    const { username, eventPin, password } = await request.json();

    if (!username) {
      return NextResponse.json({ error: 'Username or email address is required' }, { status: 400 });
    }

    const pinOrPass = eventPin || password;
    if (!pinOrPass) {
      return NextResponse.json({ error: '6-digit Event PIN is required for login' }, { status: 400 });
    }

    // Find user by email or custom badge ID
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: username },
          { customId: username },
        ],
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'Invalid username or email address' }, { status: 401 });
    }

    // Compare 6-digit PIN against stored eventPin or hashed pinHash
    const hashedInput = await hashPassword(pinOrPass);
    const isPinValid =
      (user.eventPin && pinOrPass === user.eventPin) ||
      (user.pinHash && hashedInput === user.pinHash) ||
      (user.plainPassword && pinOrPass === user.plainPassword) ||
      (user.passwordHash && hashedInput === user.passwordHash);

    if (!isPinValid) {
      return NextResponse.json({ error: 'Invalid 6-Digit Event PIN. Please check your assigned PIN.' }, { status: 401 });
    }

    if (user.status !== 'Active') {
      return NextResponse.json({ error: `Account status is ${user.status}. Please contact an administrator.` }, { status: 403 });
    }

    // Create session token
    const token = await signToken({
      userId: user.id,
      role: user.role,
      email: user.email,
    });

    // Set secure HTTP-only cookie
    const cookieStore = await cookies();
    cookieStore.set('auth-session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24, // 24 hours
    });

    return NextResponse.json({
      message: 'Login successful',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        customId: user.customId,
        eventPin: user.eventPin,
      },
    });
  } catch (error: any) {
    console.error('Login API error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
