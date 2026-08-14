import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { requireRoles } from '../../../../lib/serverAuth';

export async function GET() {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const dbSettings = await prisma.systemSetting.findMany();
    const settingsObj: Record<string, any> = {};
    
    dbSettings.forEach(s => {
      if (s.value === 'true') settingsObj[s.key] = true;
      else if (s.value === 'false') settingsObj[s.key] = false;
      else settingsObj[s.key] = s.value;
    });

    return NextResponse.json(settingsObj);
  } catch (error: any) {
    console.error('Error getting system settings:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const settings = await request.json();

    for (const [key, val] of Object.entries(settings)) {
      const stringValue = typeof val === 'boolean' ? (val ? 'true' : 'false') : String(val);
      
      await prisma.systemSetting.upsert({
        where: { key },
        update: { value: stringValue },
        create: { key, value: stringValue }
      });
    }

    return NextResponse.json({ message: 'Settings saved successfully' });
  } catch (error: any) {
    console.error('Error saving system settings:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
