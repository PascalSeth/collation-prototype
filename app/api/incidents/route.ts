import { NextResponse } from 'next/server';
import prisma from '../../../lib/prisma';
import { getAuthenticatedUser, requireRoles } from '../../../lib/serverAuth';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const eventIdParam = searchParams.get('eventId');

    let whereClause: any = {};
    if (eventIdParam) {
      whereClause = {
        OR: [
          { pinkSheet: { eventId: eventIdParam } },
          { pinkSheetId: null }
        ]
      };
    }

    const dbIncidents = await prisma.incident.findMany({
      where: whereClause,
      include: {
        pollingStation: {
          include: {
            constituency: {
              include: { region: true }
            }
          }
        },
        reportedBy: true,
        pinkSheet: true,
      },
      orderBy: { createdAt: 'desc' }
    });

    const incidentIds = dbIncidents.map(i => i.id);
    const stationCodes = dbIncidents.map(i => i.pollingStation?.code).filter(Boolean) as string[];

    // Fetch related AuditLog history for these incidents
    const auditLogs = await prisma.auditLog.findMany({
      where: {
        targetEntity: 'Incident',
        OR: [
          { targetId: { in: incidentIds } },
          ...stationCodes.map(code => ({ targetId: { contains: code } })),
        ]
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            role: true,
            email: true,
          }
        }
      },
      orderBy: { createdAt: 'asc' }
    });

    const mapped = dbIncidents.map((inc: any) => {
      // Collect matching audit entries
      const incLogs = auditLogs.filter(
        (log: any) =>
          log.targetId === inc.id ||
          (inc.pollingStation?.code && log.targetId?.includes(inc.pollingStation.code))
      );

      return {
        id: inc.id,
        stationCode: inc.pollingStation?.code || '',
        stationName: inc.pollingStation?.name || '',
        constituency: inc.pollingStation?.constituency?.name || '',
        region: inc.pollingStation?.constituency?.region?.name || '',
        issue: inc.issue,
        severity: inc.severity,
        status: inc.status,
        notes: inc.notes || '',
        reportedBy: {
          id: inc.reportedBy?.id || '',
          name: inc.reportedBy?.name || 'System Auto-flag',
          role: inc.reportedBy?.role || 'SYSTEM',
          email: inc.reportedBy?.email || '',
        },
        createdAt: inc.createdAt.toISOString(),
        updatedAt: inc.updatedAt.toISOString(),
        auditTrail: incLogs.map((log: any) => ({
          id: log.id,
          action: log.action,
          actionLabel: log.actionLabel || log.action,
          beforeValue: log.beforeValue,
          afterValue: log.afterValue,
          reason: log.reason || '',
          createdAt: log.createdAt.toISOString(),
          user: {
            id: log.user?.id || '',
            name: log.user?.name || 'System',
            role: log.user?.role || 'SYSTEM',
            email: log.user?.email || '',
          }
        }))
      };
    });

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error('Error fetching incidents:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { stationCode, issue, severity, notes, reportedById, eventId } = await request.json();

    if (!issue) {
      return NextResponse.json({ error: 'Issue description is required' }, { status: 400 });
    }

    const currentUser = await getAuthenticatedUser();
    let reporterId = currentUser?.id || reportedById;
    if (!reporterId) {
      const admin = await prisma.user.findFirst({ where: { email: 'admin@ndc.gh' } });
      reporterId = admin?.id;
    }

    let targetStationCode = stationCode;
    if (!targetStationCode && currentUser?.assignedStation?.code) {
      targetStationCode = currentUser.assignedStation.code;
    }

    let stationId = null;
    if (targetStationCode) {
      const ps = await prisma.pollingStation.findFirst({
        where: { OR: [{ code: targetStationCode }, { name: targetStationCode }] }
      });
      if (ps) stationId = ps.id;
    } else if (currentUser?.assignedStationId) {
      stationId = currentUser.assignedStationId;
    }

    let pinkSheetId = null;
    if (stationId && eventId) {
      const existingSheet = await prisma.pinkSheet.findFirst({
        where: { pollingStationId: stationId, eventId }
      });
      if (existingSheet) pinkSheetId = existingSheet.id;
    }

    const newIncident = await prisma.incident.create({
      data: {
        pollingStationId: stationId,
        pinkSheetId,
        reportedById: reporterId,
        issue,
        severity: severity || 'WARNING',
        notes: notes || '',
        status: 'PENDING',
      },
      include: {
        pollingStation: true,
        reportedBy: true,
      }
    });

    // Record in AuditLog with full provenance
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
        reason: `${issue} (Severity: ${severity || 'WARNING'})${notes ? ` — Initial Notes: ${notes}` : ''}`,
      }
    });

    return NextResponse.json(newIncident);
  } catch (error: any) {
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
      return NextResponse.json({ error: 'Incident ID and status are required' }, { status: 400 });
    }

    const existingInc = await prisma.incident.findUnique({
      where: { id },
      include: {
        pollingStation: {
          include: { constituency: true }
        },
        reportedBy: true,
      }
    });

    if (!existingInc) {
      return NextResponse.json({ error: 'Incident not found' }, { status: 404 });
    }

    // Regional Jurisdiction Check for Regional Coordinators
    if (auth.user.role === 'REGIONAL_COORD' && auth.user.assignedRegionId) {
      const incRegionId = existingInc.pollingStation?.constituency?.regionId;
      if (incRegionId && incRegionId !== auth.user.assignedRegionId) {
        return NextResponse.json({
          error: `Jurisdiction Error: You are assigned to ${auth.user.assignedRegion?.name || 'your region'} and cannot manage incidents from other regions.`
        }, { status: 403 });
      }
    }

    const updated = await prisma.incident.update({
      where: { id },
      data: {
        status,
        ...(notes ? { notes } : {})
      },
      include: { pollingStation: true }
    });

    // Record Action in AuditLog
    const actionLabelText =
      status === 'INVESTIGATING' ? 'Investigation Started' :
      status === 'RESOLVED' ? 'Incident Resolved' :
      status === 'UNDER_REVIEW' ? 'Escalated to HQ' :
      status === 'BLOCKED' ? 'Center Results Blocked' : `Status Updated to ${status}`;

    const actionDescription =
      investigationAction ||
      `${actionLabelText} by ${auth.user.name} (${auth.user.role}).${notes ? ` Remarks: ${notes}` : ''}`;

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
        reason: notes || `Investigation status updated to ${status}.`,
      }
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('Error updating incident:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
