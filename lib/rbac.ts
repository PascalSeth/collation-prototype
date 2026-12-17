export type Role =
  | 'SUPER_ADMIN'
  | 'HQ_ADMIN'
  | 'REGIONAL_COORD'
  | 'COLLATION_AGENT'
  | 'POLLING_OBSERVER';

export interface UserSessionProfile {
  id: string;
  name: string;
  email: string;
  role: Role | string;
  customId?: string;
  assignedStationCode?: string;
  assignedStationName?: string;
  assignedConstituencyName?: string;
  assignedRegionName?: string;
  registeredVoters?: number;
}

export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  HQ_ADMIN: 'HQ Admin',
  REGIONAL_COORD: 'Regional Supervisor',
  COLLATION_AGENT: 'Collation Agent',
  POLLING_OBSERVER: 'Polling Observer',
};

export const ROLE_BADGE_STYLES: Record<string, string> = {
  SUPER_ADMIN: 'bg-purple-900/30 text-purple-300 border-purple-600/40',
  HQ_ADMIN: 'bg-indigo-900/30 text-indigo-300 border-indigo-600/40',
  REGIONAL_COORD: 'bg-blue-900/30 text-blue-300 border-blue-600/40',
  COLLATION_AGENT: 'bg-amber-900/30 text-amber-300 border-amber-600/40',
  POLLING_OBSERVER: 'bg-emerald-900/30 text-emerald-300 border-emerald-600/40',
};

/**
 * Checks if a role has Super Admin privileges.
 */
export function isSuperAdmin(role?: string): boolean {
  return role === 'SUPER_ADMIN';
}

/**
 * Checks if a role has Admin privileges (Super Admin or HQ Admin).
 */
export function isAdminOrAbove(role?: string): boolean {
  return role === 'SUPER_ADMIN' || role === 'HQ_ADMIN';
}

/**
 * Checks if a role has Supervisor/Approval authority (Super Admin, HQ Admin, or Regional Coordinator).
 */
export function isSupervisorOrAbove(role?: string): boolean {
  return role === 'SUPER_ADMIN' || role === 'HQ_ADMIN' || role === 'REGIONAL_COORD';
}

/**
 * Checks if a role is a field Agent or Observer.
 */
export function isAgentOrObserver(role?: string): boolean {
  return role === 'COLLATION_AGENT' || role === 'POLLING_OBSERVER';
}

/**
 * Segregation of Duties & RBAC validation for approving Pink Sheet submissions.
 * Rule:
 * 1. Agents/Observers cannot approve ANY submission.
 * 2. Supervisors and Admins CANNOT approve a submission they created themselves.
 */
export function canApproveSubmission(
  currentUser: { id: string; role?: string } | null,
  submission: { submittedById?: string; submittedBy?: string } | null
): { allowed: boolean; reason?: string } {
  if (!currentUser) {
    return { allowed: false, reason: 'Authentication required to approve submissions.' };
  }

  if (!isSupervisorOrAbove(currentUser.role)) {
    return {
      allowed: false,
      reason: 'Permission Denied: Field Agents and Observers do not have approval authority. Approvals must be made by a supervisor or administrator.',
    };
  }

  if (submission?.submittedById && currentUser.id === submission.submittedById) {
    return {
      allowed: false,
      reason: 'Segregation of Duties: You cannot approve or verify a Statement of Poll that you submitted yourself. Approval requires an independent supervisor.',
    };
  }

  return { allowed: true };
}

/**
 * Checks if a user role can certify constituency/regional collations.
 */
export function canCertifyCollation(role?: string): boolean {
  return isSupervisorOrAbove(role);
}

/**
 * Checks if a user role can access the Verification & Certification menu and page.
 * Strictly reserved for Regional Supervisors (Regional Coordinators), HQ Admins, and Super Admins.
 */
export function canAccessVerification(role?: string | null): boolean {
  return isSupervisorOrAbove(role || undefined);
}

/**
 * Checks if a user role can access the Audit Trail menu, page, and logs.
 * Strictly reserved for Regional Supervisors (Regional Coordinators), HQ Admins, and Super Admins.
 * Field agents and polling observers are prohibited from accessing the audit trail.
 */
export function canAccessAuditTrail(role?: string | null): boolean {
  return isSupervisorOrAbove(role || undefined);
}

/**
 * Checks if a user role can access Agent / Team Management.
 * Reserved for Regional Supervisors, HQ Admins, and Super Admins.
 */
export function canAccessAgents(role?: string | null): boolean {
  return isSupervisorOrAbove(role || undefined);
}

/**
 * Checks if a user role can access the Setup & Admin section.
 */
export function canAccessSetup(role?: string): boolean {
  return isAdminOrAbove(role);
}

/**
 * Checks if a user role can access a specific tab in Setup.
 * Super Admin: all tabs
 * HQ Admin: operational tabs (events, eventTypes, candidates, agents, regions)
 * Others: none
 */
export function canAccessSetupTab(role?: string, tab?: string): boolean {
  if (!role) return false;
  if (isSuperAdmin(role)) return true;
  if (isAdminOrAbove(role)) {
    // HQ Admin cannot manage system users or core system settings
    return tab !== 'users' && tab !== 'system';
  }
  return false;
}

/**
 * Checks if a user role can manage system user accounts.
 */
export function canManageSystemUsers(role?: string): boolean {
  return isSuperAdmin(role);
}

/**
 * Checks if a user role can modify global system settings.
 */
export function canManageSystemSettings(role?: string): boolean {
  return isSuperAdmin(role);
}
