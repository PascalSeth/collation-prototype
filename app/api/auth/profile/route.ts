import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import prisma from '../../../../lib/prisma';
import { verifyToken, credentialFingerprint } from '../../../../lib/auth';

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth-session')?.value;
    const decoded = token ? await verifyToken(token) : null;

    if (!decoded || typeof decoded.userId !== 'string') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Query Prisma user by ID stored in JWT with relations
    const dbUser = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: {
        assignedRegion: true,
        assignedConstituency: true,
        assignedStation: true,
      }
    });

    if (!dbUser) {
      return NextResponse.json({ error: 'User profile not found in database' }, { status: 404 });
    }

    if (
      dbUser.status !== 'Active' ||
      (decoded.cv !== undefined && decoded.cv !== (await credentialFingerprint(dbUser)))
    ) {
      cookieStore.delete('auth-session');
      return NextResponse.json({ error: 'Session expired. Please sign in again.' }, { status: 401 });
    }

    // Regional Coordinators cover all regions
    if (dbUser.role === 'REGIONAL_COORD') {
      dbUser.assignedRegionId = null;
      dbUser.assignedRegion = null;
    }

    return NextResponse.json({
      id: dbUser.id,
      name: dbUser.name,
      role: dbUser.role,
      email: dbUser.email,
      customId: dbUser.customId,
      assignedRegionId: dbUser.assignedRegionId,
      assignedRegionCode: dbUser.assignedRegion?.code || '',
      assignedRegionName: dbUser.assignedRegion?.name || '',
      assignedConstituencyId: dbUser.assignedConstituencyId,
      assignedConstituencyCode: dbUser.assignedConstituency?.code || '',
      assignedConstituencyName: dbUser.assignedConstituency?.name || '',
      assignedStationId: dbUser.assignedStationId,
      assignedStationCode: dbUser.assignedStation?.code || '',
      assignedStationName: dbUser.assignedStation?.name || '',
      registeredVoters: dbUser.assignedStation?.registeredVoters || 0,
    });
  } catch (error: any) {
    console.error('Error fetching profile:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
