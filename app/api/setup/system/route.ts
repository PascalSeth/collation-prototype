import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { requireRoles } from '../../../../lib/serverAuth';

export async function GET() {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const dbSettings = await prisma.systemSetting.findMany();
    const settingsObj: Record<string, string | boolean> = {};

    dbSettings.forEach((s) => {
      if (s.value === 'true') settingsObj[s.key] = true;
      else if (s.value === 'false') settingsObj[s.key] = false;
      else settingsObj[s.key] = s.value;
    });

    return NextResponse.json(settingsObj);
  } catch (error: unknown) {
    console.error('Error getting system settings:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const settings: Record<string, unknown> = await request.json();

    const existingRows = await prisma.systemSetting.findMany();
    const existingMap = new Map(existingRows.map((r) => [r.key, r.value]));
    const changedBefore: Record<string, string> = {};
    const changedAfter: Record<string, string> = {};

    for (const [key, val] of Object.entries(settings)) {
      const stringValue = typeof val === 'boolean' ? (val ? 'true' : 'false') : String(val ?? '');
      const prevValue = existingMap.get(key);
      if (prevValue !== stringValue) {
        changedBefore[key] = prevValue ?? 'unset';
        changedAfter[key] = stringValue;
      }

      await prisma.systemSetting.upsert({
        where: { key },
        update: { value: stringValue },
        create: { key, value: stringValue },
      });
    }

    const changedKeys = Object.keys(changedAfter);
    if (changedKeys.length > 0) {
      await prisma.auditLog.create({
        data: {
          userId: auth.user.id,
          action: 'System Settings Updated',
          actionLabel: 'Settings Updated',
          targetEntity: 'SystemSetting',
          targetId: changedKeys.join(', '),
          fieldChanged: changedKeys.length === 1 ? changedKeys[0] : `${changedKeys.length} settings`,
          beforeValue: JSON.stringify(changedBefore),
          afterValue: JSON.stringify(changedAfter),
          reason: `Updated ${changedKeys.join(', ')}`,
        },
      });
    }

    return NextResponse.json({ message: 'Settings saved successfully', changedKeys });
  } catch (error: unknown) {
    console.error('Error saving system settings:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
