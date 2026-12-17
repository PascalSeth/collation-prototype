import { NextResponse } from 'next/server';
import prisma from '../../../lib/prisma';
import { getAuthenticatedUser, requireRoles } from '../../../lib/serverAuth';

export async function GET(request: Request) {
  try {
    const currentUser = await getAuthenticatedUser();
    const { searchParams } = new URL(request.url);
    const eventIdParam = searchParams.get('eventId');

    const andFilters: Record<string, unknown>[] = [];

    if (eventIdParam) {
      andFilters.push({
        OR: [{ pinkSheet: { eventId: eventIdParam } }, { pinkSheetId: null }],
      });
    }

    // Scope Regional Coordinators to their region (plus national/unassigned incidents)
    if (currentUser?.role === 'REGIONAL_COORD' && currentUser.assignedRegionId) {
      andFilters.push({
        OR: [
          { pollingStation: { regionId: currentUser.assignedRegionId } },
          { pollingStation: { constituency: { regionId: currentUser.assignedRegionId } } },
          { pollingStationId: null },
        ],
      });
    }

    const whereClause = andFilters.length > 0 ? { AND: andFilters } : {};

    const dbIncidents = await prisma.incident.findMany({
      where: whereClause,
      include: {
        pollingStation: {
          include: {
            region: true,
            constituency: {
              include: { region: true },
            },
          },
        },
        reportedBy: true,
        pinkSheet: {
          select: {
            id: true,
            status: true,
            totalVotesCast: true,
            validVotes: true,
            rejectedVotes: true,
            overVotingFlag: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const incidentIds = dbIncidents.map((i) => i.id);

    const auditLogs =
      incidentIds.length > 0
        ? await prisma.auditLog.findMany({
            where: {
              targetEntity: 'Incident',
              targetId: { in: incidentIds },
            },
            include: {
              user: {
                select: {
                  id: true,
                  name: true,
                  role: true,
                  email: true,
                },
              },
            },
            orderBy: { createdAt: 'asc' },
          })
        : [];

    const logsByIncidentId = new Map<string, typeof auditLogs>();
    for (const log of auditLogs) {
      if (!log.targetId) continue;
      const list = logsByIncidentId.get(log.targetId) || [];
      list.push(log);
      logsByIncidentId.set(log.targetId, list);
    }

    const mapped = dbIncidents.map((inc) => {
      const resolvedRegion = inc.pollingStation?.region || inc.pollingStation?.constituency?.region || null;
      const incLogs = logsByIncidentId.get(inc.id) || [];
      const isAutoFlag =
        Boolean(inc.pinkSheet?.overVotingFlag) ||
        inc.issue.toLowerCase().includes('over-voting') ||
        inc.notes?.toLowerCase().includes('automated integrity check');

      return {
        id: inc.id,
        stationId: inc.pollingStation?.id || '',
        stationCode: inc.pollingStation?.code || '',
        stationName: inc.pollingStation?.name || '',
        stationNo: inc.pollingStation?.stationNo ?? null,
        centreNo: inc.pollingStation?.centreNo ?? null,
        registeredVoters: inc.pollingStation?.registeredVoters || 0,
        constituency: inc.pollingStation?.constituency?.name || '',
        regionId: resolvedRegion?.id || '',
        regionCode: resolvedRegion?.code || '',
        region: resolvedRegion?.name || '',
        pinkSheetId: inc.pinkSheet?.id || null,
        pinkSheetStatus: inc.pinkSheet?.status || null,
        totalVotesCast: inc.pinkSheet?.totalVotesCast ?? null,
        overVotingFlag: Boolean(inc.pinkSheet?.overVotingFlag),
        isAutoFlag,
        issue: inc.issue,
        severity: inc.severity,
        status: inc.status,
        notes: inc.notes || '',
        reportedBy: {
          id: inc.reportedBy?.id || '',
          name: inc.reportedBy?.name || 'System Auto-Flag',
          role: inc.reportedBy?.role || 'SYSTEM',
          email: inc.reportedBy?.email || '',
          phone: inc.reportedBy?.phone || '',
        },
        createdAt: inc.createdAt.toISOString(),
        updatedAt: inc.updatedAt.toISOString(),
        auditTrail: incLogs.map((log) => ({
          id: log.id,
          action: log.action,
          actionLabel: log.actionLabel || log.action,
          beforeValue: log.beforeValue || undefined,
          afterValue: log.afterValue || undefined,
          reason: log.reason || '',
          createdAt: log.createdAt.toISOString(),
          user: {
            id: log.user?.id || '',
            name: log.user?.name || 'System',
            role: log.user?.role || 'SYSTEM',
            email: log.user?.email || '',
          },
        })),
      };
    });

    return NextResponse.json(mapped);
  } catch (error: unknown) {
    console.error('Error fetching incidents:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { stationCode, issue, severity, notes, reportedById, eventId } = await request.json();

    if (!issue || !String(issue).trim()) {
      return NextResponse.json({ error: 'Issue description is required.' }, { status: 400 });
    }

    const currentUser = await getAuthenticatedUser();
    let reporterId = currentUser?.id || reportedById;
    if (!reporterId) {
      const admin = await prisma.user.findFirst({ where: { email: 'admin@ndc.gh' } });
      reporterId = admin?.id;
    }

    if (!reporterId) {
      return NextResponse.json({ error: 'Authenticated reporter account is required.' }, { status: 401 });
    }

    let targetStationCode = stationCode;
    if (!targetStationCode && currentUser?.assignedStation?.code) {
      targetStationCode = currentUser.assignedStation.code;
    }

    let stationId: string | null = null;
    if (targetStationCode) {
      const ps = await prisma.pollingStation.findFirst({
        where: { OR: [{ code: targetStationCode }, { id: targetStationCode }, { name: targetStationCode }] },
      });
      if (ps) stationId = ps.id;
    } else if (currentUser?.assignedStationId) {
      stationId = currentUser.assignedStationId;
    }

    let pinkSheetId: string | null = null;
    if (stationId && eventId) {
      const existingSheet = await prisma.pinkSheet.findFirst({
        where: { pollingStationId: stationId, eventId },
      });
      if (existingSheet) pinkSheetId = existingSheet.id;
    }

    const validSeverity =
      severity === 'CRITICAL' || severity === 'WARNING' || severity === 'INFO' ? severity : 'WARNING';

    const newIncident = await prisma.incident.create({
      data: {
        pollingStationId: stationId,
        pinkSheetId,
        reportedById: reporterId,
        issue: String(issue).trim(),
        severity: validSeverity,
        notes: typeof notes === 'string' ? notes.trim() : '',
        status: 'PENDING',
      },
      include: {
        pollingStation: true,
        reportedBy: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: reporterId,
        action: 'Logged Security Incident',
        actionLabel: 'REPORTED',
        targetEntity: 'Incident',
        targetId: newIncident.id,
        fieldChanged: 'status',
        beforeValue: 'NONE',
        afterValue: 'PENDING',
        reason: `${String(issue).trim()} (Severity: ${validSeverity})${notes ? ` — ${String(notes).trim()}` : ''}`,
      },
    });

    return NextResponse.json(newIncident);
  } catch (error: unknown) {
    console.error('Error logging incident:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN', 'REGIONAL_COORD']);
    if (auth.errorResponse) return auth.errorResponse;

    const { id, status, notes, investigationAction } = await request.json();

    if (!id || !status) {
      return NextResponse.json({ error: 'Incident ID and status are required.' }, { status: 400 });
    }

    const existingInc = await prisma.incident.findUnique({
      where: { id },
      include: {
        pollingStation: {
          include: { constituency: true },
        },
        reportedBy: true,
      },
    });

    if (!existingInc) {
      return NextResponse.json({ error: 'Incident not found.' }, { status: 404 });
    }

    if (auth.user.role === 'REGIONAL_COORD' && auth.user.assignedRegionId) {
      const incRegionId = existingInc.pollingStation?.regionId || existingInc.pollingStation?.constituency?.regionId;
      if (incRegionId && incRegionId !== auth.user.assignedRegionId) {
        return NextResponse.json(
          {
            error: `Jurisdiction Error: You are assigned to ${auth.user.assignedRegion?.name || 'your region'} and cannot manage incidents from other regions.`,
          },
          { status: 403 }
        );
      }
    }

    // Preserve original field statement in `existingInc.notes`; store supervisory findings in AuditLog
    const updated = await prisma.incident.update({
      where: { id },
      data: { status },
      include: { pollingStation: true },
    });

    const actionLabelText =
      status === 'INVESTIGATING'
        ? 'Investigation Started'
        : status === 'RESOLVED'
        ? 'Incident Resolved & Cleared'
        : status === 'UNDER_REVIEW'
        ? 'Escalated to HQ Command'
        : status === 'BLOCKED'
        ? 'Centre Results Held / Blocked'
        : `Status Updated to ${status}`;

    const trimmedNotes = typeof notes === 'string' ? notes.trim() : '';
    const actionDescription = investigationAction || `${actionLabelText} by ${auth.user.name}`;

    await prisma.auditLog.create({
      data: {
        userId: auth.user.id,
        action: actionDescription,
        actionLabel: status,
        targetEntity: 'Incident',
        targetId: id,
        fieldChanged: 'status',
        beforeValue: existingInc.status,
        afterValue: status,
        reason: trimmedNotes || `Status moved from ${existingInc.status} to ${status}.`,
      },
    });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    console.error('Error updating incident:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
