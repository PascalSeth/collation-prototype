import { NextResponse, type NextRequest } from 'next/server';
import { verifyToken } from './lib/auth';

export async function proxy(request: NextRequest) {
  const token = request.cookies.get('auth-session')?.value;
  const decoded = token ? await verifyToken(token) : null;

  // Bypass API routes from redirects
  if (request.nextUrl.pathname.startsWith('/api')) {
    return NextResponse.next();
  }

  // Protect pages: if not logged in and not on login page, redirect to login
  if (!decoded && !request.nextUrl.pathname.startsWith('/login')) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }

  const role = decoded && typeof decoded.role === 'string' ? decoded.role : '';
  const isFieldAgent = role === 'COLLATION_AGENT' || role === 'POLLING_OBSERVER';

  // If logged in and on login page, send field agents straight to /pink-sheets, others to /
  if (decoded && request.nextUrl.pathname.startsWith('/login')) {
    const url = request.nextUrl.clone();
    url.pathname = isFieldAgent ? '/pink-sheets' : '/';
    return NextResponse.redirect(url);
  }

  // Strict RBAC for Field Agents & Observers: ONLY /pink-sheets and /incidents are accessible
  if (decoded && isFieldAgent) {
    const p = request.nextUrl.pathname;
    const allowedForAgent = p.startsWith('/pink-sheets') || p.startsWith('/incidents');
    if (!allowedForAgent) {
      const url = request.nextUrl.clone();
      url.pathname = '/pink-sheets';
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  // Role-Based Route Protection: Only Super Admin and HQ Admin can access /setup
  if (decoded && request.nextUrl.pathname.startsWith('/setup')) {
    if (role !== 'SUPER_ADMIN' && role !== 'HQ_ADMIN') {
      const url = request.nextUrl.clone();
      url.pathname = '/';
      return NextResponse.redirect(url);
    }
  }

  // Role-Based Route Protection: Only Regional Coordinators, HQ Admins, and Super Admins can access /verification
  if (decoded && request.nextUrl.pathname.startsWith('/verification')) {
    if (role !== 'SUPER_ADMIN' && role !== 'HQ_ADMIN' && role !== 'REGIONAL_COORD') {
      const url = request.nextUrl.clone();
      url.pathname = '/';
      return NextResponse.redirect(url);
    }
  }

  // Role-Based Route Protection: Only Regional Coordinators, HQ Admins, and Super Admins can access /audit and /agents
  if (
    decoded &&
    (request.nextUrl.pathname.startsWith('/audit') ||
      request.nextUrl.pathname.startsWith('/agents'))
  ) {
    if (role !== 'SUPER_ADMIN' && role !== 'HQ_ADMIN' && role !== 'REGIONAL_COORD') {
      const url = request.nextUrl.clone();
      url.pathname = '/';
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - Any file with an extension (e.g. png, svg, jpg)
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
