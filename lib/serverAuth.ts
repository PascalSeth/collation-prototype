import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import prisma from './prisma';
import { verifyToken, credentialFingerprint } from './auth';

export interface AuthenticatedUser {
  id: string;
  customId: string | null;
  name: string;
  email: string;
  role: string;
  status: string;
  assignedRegionId: string | null;
  assignedConstituencyId: string | null;
  assignedStationId: string | null;
  assignedRegion?: { id: string; code: string; name: string } | null;
  assignedConstituency?: { id: string; code: string; name: string } | null;
  assignedStation?: { id: string; code: string; name: string; registeredVoters: number } | null;
}

/**
 * Extracts and verifies the authenticated user from the active session cookie with their allocated allocations.
 */
export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth-session')?.value;
    if (!token) return null;

    const decoded = await verifyToken(token);
    if (!decoded || typeof decoded.userId !== 'string') return null;

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: {
        assignedRegion: { select: { id: true, code: true, name: true } },
        assignedConstituency: { select: { id: true, code: true, name: true } },
        assignedStation: { select: { id: true, code: true, name: true, registeredVoters: true } },
      },
    });

    if (!user || user.status !== 'Active') return null;
    // Reject sessions issued before the password/PIN was changed.
    // Legacy tokens (issued before this check existed, no `cv`) stay valid until they expire (max 24h).
    if (decoded.cv !== undefined && decoded.cv !== (await credentialFingerprint(user))) return null;
    // Regional Coordinators cover ALL regions: ignore any stored region assignment
    if (user.role === 'REGIONAL_COORD') {
      return { ...user, assignedRegionId: null, assignedRegion: null } as AuthenticatedUser;
    }
    return user as AuthenticatedUser;
  } catch (error) {
    console.error('getAuthenticatedUser error:', error);
    return null;
  }
}

/**
 * Ensures the request is from an authenticated user.
 */
export async function requireAuth(): Promise<
  { user: AuthenticatedUser; errorResponse: null } | { user: null; errorResponse: NextResponse }
> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: 'Unauthorized: Authentication required to perform this action.' },
        { status: 401 }
      ),
    };
  }
  return { user, errorResponse: null };
}

/**
 * Ensures the request is from an authenticated user with one of the allowed roles.
 */
export async function requireRoles(allowedRoles: string[]): Promise<
  { user: AuthenticatedUser; errorResponse: null } | { user: null; errorResponse: NextResponse }
> {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth;

  if (!allowedRoles.includes(auth.user.role)) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        {
          error: `Forbidden: Your role (${auth.user.role}) does not have permission to perform this action.`,
          requiredRoles: allowedRoles,
        },
        { status: 403 }
      ),
    };
  }

  return { user: auth.user, errorResponse: null };
}
