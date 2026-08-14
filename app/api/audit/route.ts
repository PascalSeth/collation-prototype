import { NextResponse } from 'next/server';
import prisma from '../../../lib/prisma';
import { requireRoles } from '../../../lib/serverAuth';

export async function GET(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN', 'REGIONAL_COORD']);
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const entity = searchParams.get('entity');
    const role = searchParams.get('role');

    const where: any = {};
    if (entity && entity !== 'ALL') {
      where.targetEntity = entity;
    }
    if (role && role !== 'ALL') {
      where.user = { role };
    }

    const dbAuditLogs = await prisma.auditLog.findMany({
      where,
      include: {
        user: {
          include: {
            assignedRegion: true,
            assignedStation: true,
            assignedConstituency: true,
          }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: 250
    });

    const mapped = dbAuditLogs.map((log: any) => ({
      id: log.id,
      user: log.user?.name || 'System User',
      userRole: log.user?.role || 'HQ_ADMIN',
      userEmail: log.user?.email || '',
      userCustomId: log.user?.customId || '',
      assignedRegion: log.user?.assignedRegion?.name || '',
      assignedStation: log.user?.assignedStation?.name || '',
      assignedConstituency: log.user?.assignedConstituency?.name || '',
      action: log.action,
      actionLabel: log.actionLabel || log.action,
      targetEntity: log.targetEntity,
      targetId: log.targetId,
      fieldChanged: log.fieldChanged || '',
      beforeValue: log.beforeValue || '',
      afterValue: log.afterValue || '',
      reason: log.reason || '',
      entryMethod: log.entryMethod || 'DIRECT',
      ipAddress: log.ipAddress || '',
      timestamp: log.createdAt.toISOString(),
    }));

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error('Error fetching audit logs:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { userId, action, actionLabel, targetEntity, targetId, fieldChanged, beforeValue, afterValue, reason, entryMethod } = await request.json();

    if (!action || !targetEntity || !targetId) {
      return NextResponse.json({ error: 'Action, targetEntity, and targetId are required' }, { status: 400 });
    }

    let uid = userId;
    if (!uid) {
      const admin = await prisma.user.findFirst({ where: { email: 'admin@ndc.gh' } });
      uid = admin?.id;
    }

    const newLog = await prisma.auditLog.create({
      data: {
        userId: uid,
        action,
        actionLabel,
        targetEntity,
        targetId,
        fieldChanged,
        beforeValue,
        afterValue,
        reason,
        entryMethod: entryMethod || 'DIRECT',
      }
    });

    return NextResponse.json(newLog);
  } catch (error: any) {
    console.error('Error logging audit record:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
