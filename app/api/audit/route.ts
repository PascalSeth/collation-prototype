import { NextResponse } from 'next/server';
import prisma from '../../../lib/prisma';
import { requireRoles } from '../../../lib/serverAuth';

type AuditCategory = 'ALL' | 'PINK_SHEET' | 'INCIDENT' | 'CERTIFICATION' | 'USER' | 'SYSTEM';

const CATEGORY_ENTITIES: Record<Exclude<AuditCategory, 'ALL'>, string[]> = {
  PINK_SHEET: ['PinkSheet'],
  INCIDENT: ['Incident'],
  CERTIFICATION: ['Region', 'RegionalCertification', 'Constituency', 'ConstituencyCertification'],
  USER: ['User', 'Agent'],
  SYSTEM: ['SystemSetting', 'ElectionEvent', 'Candidate', 'PollingStation'],
};

function mapEntityToCategory(entity: string): Exclude<AuditCategory, 'ALL'> {
  for (const [cat, entities] of Object.entries(CATEGORY_ENTITIES) as Array<
    [Exclude<AuditCategory, 'ALL'>, string[]]
  >) {
    if (entities.includes(entity)) return cat;
  }
  return 'SYSTEM';
}

export async function GET(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN', 'REGIONAL_COORD']);
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const category = (searchParams.get('category') || 'ALL').toUpperCase() as AuditCategory;
    const entity = searchParams.get('entity');
    const role = searchParams.get('role');
    const range = searchParams.get('range') || 'all'; // all | 24h | 7d
    const changesOnly = searchParams.get('changesOnly') === 'true';
    const q = (searchParams.get('q') || '').trim();
    const limitParam = parseInt(searchParams.get('limit') || '100', 10);
    const take = Number.isNaN(limitParam) ? 100 : Math.min(Math.max(limitParam, 20), 500);

    // Base scope (Regional Coordinators only see their own / region-scoped entries)
    const baseScope: Record<string, unknown>[] = [];
    if (auth.user.role === 'REGIONAL_COORD' && auth.user.assignedRegionId) {
      const regName = auth.user.assignedRegion?.name || '';
      const regOr: Record<string, unknown>[] = [
        { userId: auth.user.id },
        { user: { assignedRegionId: auth.user.assignedRegionId } },
      ];
      if (regName) {
        regOr.push({ targetId: { contains: regName, mode: 'insensitive' } });
        regOr.push({ reason: { contains: regName, mode: 'insensitive' } });
      }
      baseScope.push({ OR: regOr });
    }

    // Time range filter
    if (range === '24h') {
      baseScope.push({ createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } });
    } else if (range === '7d') {
      baseScope.push({ createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } });
    }

    const baseWhere = baseScope.length > 0 ? { AND: baseScope } : {};

    // Query category counts within base scope (accurate across full DB, not just current page)
    const groupedByEntity = await prisma.auditLog.groupBy({
      by: ['targetEntity'],
      where: baseWhere,
      _count: { _all: true },
    });

    const counts = {
      ALL: 0,
      PINK_SHEET: 0,
      INCIDENT: 0,
      CERTIFICATION: 0,
      USER: 0,
      SYSTEM: 0,
    };

    for (const row of groupedByEntity) {
      const c = row._count._all;
      counts.ALL += c;
      const cat = mapEntityToCategory(row.targetEntity);
      counts[cat] += c;
    }

    // Build detailed query filters
    const queryFilters: Record<string, unknown>[] = [...baseScope];

    if (entity && entity !== 'ALL') {
      queryFilters.push({ targetEntity: entity });
    } else if (category !== 'ALL' && CATEGORY_ENTITIES[category]) {
      if (category === 'SYSTEM') {
        const knownNonSystem = [
          ...CATEGORY_ENTITIES.PINK_SHEET,
          ...CATEGORY_ENTITIES.INCIDENT,
          ...CATEGORY_ENTITIES.CERTIFICATION,
          ...CATEGORY_ENTITIES.USER,
        ];
        queryFilters.push({ targetEntity: { notIn: knownNonSystem } });
      } else {
        queryFilters.push({ targetEntity: { in: CATEGORY_ENTITIES[category] } });
      }
    }

    if (role && role !== 'ALL') {
      queryFilters.push({ user: { role } });
    }

    if (changesOnly) {
      queryFilters.push({
        OR: [
          { AND: [{ beforeValue: { not: null } }, { beforeValue: { not: '' } }] },
          { AND: [{ afterValue: { not: null } }, { afterValue: { not: '' } }] },
        ],
      });
    }

    if (q) {
      queryFilters.push({
        OR: [
          { action: { contains: q, mode: 'insensitive' } },
          { actionLabel: { contains: q, mode: 'insensitive' } },
          { targetEntity: { contains: q, mode: 'insensitive' } },
          { targetId: { contains: q, mode: 'insensitive' } },
          { reason: { contains: q, mode: 'insensitive' } },
          { fieldChanged: { contains: q, mode: 'insensitive' } },
          { user: { name: { contains: q, mode: 'insensitive' } } },
          { user: { email: { contains: q, mode: 'insensitive' } } },
          { user: { customId: { contains: q, mode: 'insensitive' } } },
        ],
      });
    }

    const whereClause = queryFilters.length > 0 ? { AND: queryFilters } : {};

    const [totalMatched, dbAuditLogs] = await Promise.all([
      prisma.auditLog.count({ where: whereClause }),
      prisma.auditLog.findMany({
        where: whereClause,
        include: {
          user: {
            include: {
              assignedRegion: true,
              assignedStation: true,
              assignedConstituency: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take,
      }),
    ]);

    // Resolve raw Incident IDs into readable target labels (PS # · Centre · Issue)
    const incidentIds = Array.from(
      new Set(dbAuditLogs.filter((l) => l.targetEntity === 'Incident' && l.targetId).map((l) => l.targetId))
    );

    const incidentLabelMap = new Map<string, string>();
    if (incidentIds.length > 0) {
      const matchedIncidents = await prisma.incident.findMany({
        where: { id: { in: incidentIds } },
        include: {
          pollingStation: { select: { name: true, stationNo: true, code: true } },
        },
      });
      for (const inc of matchedIncidents) {
        const psPrefix = inc.pollingStation
          ? `${inc.pollingStation.stationNo ? `PS #${String(inc.pollingStation.stationNo).padStart(2, '0')} · ` : ''}${inc.pollingStation.name} — `
          : '';
        incidentLabelMap.set(inc.id, `${psPrefix}${inc.issue}`);
      }
    }

    // Resolve candidate codes -> names so JSON vote diffs can show readable candidate names
    const hasJsonDiff = dbAuditLogs.some(
      (l) =>
        (l.beforeValue && l.beforeValue.trim().startsWith('{')) ||
        (l.afterValue && l.afterValue.trim().startsWith('{'))
    );
    const candidateNames: Record<string, string> = {};
    if (hasJsonDiff) {
      const cands = await prisma.candidate.findMany({
        select: {
          code: true,
          name: true,
          events: { select: { ballotPosition: true }, take: 1 },
        },
      });
      for (const c of cands) {
        const pos = c.events[0]?.ballotPosition;
        candidateNames[c.code] = pos ? `#${pos} ${c.name}` : c.name;
      }
    }

    const items = dbAuditLogs.map((log) => ({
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
      category: mapEntityToCategory(log.targetEntity),
      targetEntity: log.targetEntity,
      targetId: log.targetId,
      targetDisplay:
        log.targetEntity === 'Incident'
          ? incidentLabelMap.get(log.targetId) || log.targetId
          : log.targetId,
      fieldChanged: log.fieldChanged || '',
      beforeValue: log.beforeValue || '',
      afterValue: log.afterValue || '',
      reason: log.reason || '',
      entryMethod: log.entryMethod || 'DIRECT',
      ipAddress: log.ipAddress || '',
      timestamp: log.createdAt.toISOString(),
    }));

    return NextResponse.json({
      items,
      counts,
      totalMatched,
      hasMore: totalMatched > items.length,
      candidateNames,
    });
  } catch (error: unknown) {
    console.error('Error fetching audit logs:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN', 'REGIONAL_COORD']);
    if (auth.errorResponse) return auth.errorResponse;

    const { action, actionLabel, targetEntity, targetId, fieldChanged, beforeValue, afterValue, reason, entryMethod } =
      await request.json();

    if (!action || !targetEntity || !targetId) {
      return NextResponse.json({ error: 'Action, targetEntity, and targetId are required.' }, { status: 400 });
    }

    const newLog = await prisma.auditLog.create({
      data: {
        userId: auth.user.id,
        action: String(action).trim(),
        actionLabel: actionLabel ? String(actionLabel).trim() : null,
        targetEntity: String(targetEntity).trim(),
        targetId: String(targetId).trim(),
        fieldChanged: fieldChanged ? String(fieldChanged).trim() : null,
        beforeValue: beforeValue !== undefined && beforeValue !== null ? String(beforeValue) : null,
        afterValue: afterValue !== undefined && afterValue !== null ? String(afterValue) : null,
        reason: reason ? String(reason).trim() : null,
        entryMethod: entryMethod || 'DIRECT',
      },
    });

    return NextResponse.json(newLog);
  } catch (error: unknown) {
    console.error('Error logging audit record:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
