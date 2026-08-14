import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';

export async function GET() {
  try {
    const dbTypes = await prisma.eventType.findMany({
      include: {
        _count: {
          select: { events: true }
        }
      },
      orderBy: { name: 'asc' }
    });

    const mappedTypes = dbTypes.map(t => ({
      id: t.id,
      code: t.code,
      name: t.name,
      description: t.description || '',
      badgeStyle: t.badgeStyle || 'bg-slate-50 text-slate-700 border-slate-200',
      scopeLevel: t.scopeLevel,
      eventsCount: t._count.events,
    }));

    return NextResponse.json(mappedTypes);
  } catch (error: any) {
    console.error('Error getting event types:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { name, description, badgeStyle, scopeLevel } = await request.json();

    if (!name) {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 });
    }

    // Generate a unique code
    const code = name.toUpperCase().replace(/[^A-Z0-9]/g, '_') + '_' + Date.now().toString().slice(-4);

    const newType = await prisma.eventType.create({
      data: {
        code,
        name,
        description,
        badgeStyle,
        scopeLevel: scopeLevel || 'NATIONAL',
      }
    });

    return NextResponse.json(newType);
  } catch (error: any) {
    console.error('Error creating event type:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { id, name, description, badgeStyle, scopeLevel } = await request.json();

    if (!id || !name) {
      return NextResponse.json({ error: 'ID and name are required' }, { status: 400 });
    }

    const updatedType = await prisma.eventType.update({
      where: { id },
      data: {
        name,
        description,
        badgeStyle,
        scopeLevel,
      }
    });

    return NextResponse.json(updatedType);
  } catch (error: any) {
    console.error('Error updating event type:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'ID is required' }, { status: 400 });
    }

    const associatedEventsCount = await prisma.electionEvent.count({
      where: { eventTypeId: id }
    });

    if (associatedEventsCount > 0) {
      return NextResponse.json({
        error: 'Cannot delete event type because it is associated with existing election events.'
      }, { status: 400 });
    }

    await prisma.eventType.delete({
      where: { id }
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting event type:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
