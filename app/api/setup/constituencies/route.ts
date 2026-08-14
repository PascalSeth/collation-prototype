import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const regionId = searchParams.get('regionId');

    const whereClause = regionId ? { regionId } : {};

    const constituencies = await prisma.constituency.findMany({
      where: whereClause,
      include: {
        region: true,
        _count: { select: { pollingStations: true } }
      },
      orderBy: { name: 'asc' }
    });

    const mapped = constituencies.map(c => ({
      id: c.id,
      code: c.code,
      name: c.name,
      regionId: c.regionId,
      regionName: c.region?.name || '',
      pollingStationsCount: c._count.pollingStations,
    }));

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error('Error fetching constituencies:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { name, code, regionId } = await request.json();

    if (!name || !regionId) {
      return NextResponse.json({ error: 'Constituency name and regionId are required' }, { status: 400 });
    }

    const constCode = code ? code.toUpperCase() : name.toUpperCase().slice(0, 4).replace(/[^A-Z]/g, 'C') + Math.floor(Math.random() * 100);

    // Ensure code is unique
    const existing = await prisma.constituency.findFirst({
      where: { OR: [{ code: constCode }, { name, regionId }] }
    });

    if (existing) {
      return NextResponse.json({ error: `Constituency with code "${constCode}" or name "${name}" already exists in this region` }, { status: 400 });
    }

    const newConstituency = await prisma.constituency.create({
      data: {
        name,
        code: constCode,
        regionId,
      }
    });

    return NextResponse.json(newConstituency);
  } catch (error: any) {
    console.error('Error creating constituency:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { id, name, code, regionId } = await request.json();

    if (!id || !name) {
      return NextResponse.json({ error: 'Constituency ID and name are required' }, { status: 400 });
    }

    const updated = await prisma.constituency.update({
      where: { id },
      data: {
        name,
        ...(code ? { code: code.toUpperCase() } : {}),
        ...(regionId ? { regionId } : {})
      }
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('Error updating constituency:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Constituency ID is required' }, { status: 400 });
    }

    await prisma.constituency.delete({
      where: { id }
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting constituency:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
