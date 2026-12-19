import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import prisma from '../../../../lib/prisma';
import { hashPassword, signToken, credentialFingerprint } from '../../../../lib/auth';

export async function POST(request: Request) {
  try {
    const { username, password } = await request.json();

    const normalizedUsername = typeof username === 'string' ? username.trim() : '';
    const inputPassword = typeof password === 'string' ? password : '';

    if (!normalizedUsername) {
      return NextResponse.json({ error: 'Username or email address is required' }, { status: 400 });
    }

    if (!inputPassword) {
      return NextResponse.json({ error: 'Password is required' }, { status: 400 });
    }

    // Find user by email or username (customId), case-insensitively
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: { equals: normalizedUsername, mode: 'insensitive' } },
          { customId: { equals: normalizedUsername, mode: 'insensitive' } },
        ],
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'Invalid username or password' }, { status: 401 });
    }

    // Verify password against stored passwordHash / plainPassword (with fallback to legacy pinHash if passwordHash is not yet populated)
    const hashedInput = await hashPassword(inputPassword);
    const hashedLower = await hashPassword(inputPassword.toLowerCase());
    const hasConfiguredPassword = Boolean(user.passwordHash || user.plainPassword);
    const isPasswordValid =
      (user.plainPassword && inputPassword.toLowerCase() === user.plainPassword.toLowerCase()) ||
      (user.passwordHash && (hashedInput === user.passwordHash || hashedLower === user.passwordHash)) ||
      (!hasConfiguredPassword && user.pinHash && (hashedInput === user.pinHash || hashedLower === user.pinHash));

    if (!isPasswordValid) {
      return NextResponse.json({ error: 'Invalid username or password' }, { status: 401 });
    }

    if (user.status !== 'Active') {
      return NextResponse.json({ error: `Account status is ${user.status}. Please contact an administrator.` }, { status: 403 });
    }

    // Record last login timestamp
    await prisma.user.update({
      where: { id: user.id },
      data: { lastActiveAt: new Date() },
    });

    // Create session token
    const token = await signToken({
      userId: user.id,
      role: user.role,
      email: user.email,
      cv: await credentialFingerprint(user),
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
      },
    });
  } catch (error: any) {
    console.error('Login API error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
