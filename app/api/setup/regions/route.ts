import { NextResponse } from 'next/server';
import prisma from '../../../../lib/prisma';
import { requireRoles } from '../../../../lib/serverAuth';

export async function GET() {
  try {
    const dbRegions = await prisma.region.findMany({
      include: {
        constituencies: {
          include: {
            pollingStations: {
              select: { id: true, registeredVoters: true }
            }
          },
          orderBy: { name: 'asc' }
        },
        pollingStations: {
          where: { constituencyId: null },
          orderBy: [{ stationNo: 'asc' }, { centreNo: 'asc' }, { name: 'asc' }],
        },
        users: {
          where: { role: 'REGIONAL_COORD' }
        }
      },
      orderBy: { name: 'asc' }
    });

    const mappedRegions = dbRegions.map(r => {
      const constituencyCentersCount = r.constituencies.reduce((sum, c) => sum + c.pollingStations.length, 0);
      const directCentersCount = r.pollingStations.length;
      const centersCount = constituencyCentersCount + directCentersCount;

      const constituencyMaxVoters = r.constituencies.reduce(
        (sum, c) => sum + c.pollingStations.reduce((s, ps) => s + (ps.registeredVoters || 0), 0),
        0
      );
      const directMaxVoters = r.pollingStations.reduce((sum, ps) => sum + (ps.registeredVoters || 0), 0);
      const maxVoters = constituencyMaxVoters + directMaxVoters;

      const coordinatorName = r.users[0]?.name || '';

      const constituenciesList = r.constituencies.map(c => ({
        id: c.id,
        code: c.code,
        name: c.name,
        centersCount: c.pollingStations.length,
        maxVoters: c.pollingStations.reduce((s, ps) => s + (ps.registeredVoters || 0), 0),
      }));

      const directCentersList = r.pollingStations.map(ps => ({
        id: ps.id,
        code: ps.code,
        name: ps.name,
        centreNo: ps.centreNo,
        stationNo: ps.stationNo,
        registeredVoters: ps.registeredVoters,
        regionId: r.id,
      }));

      return {
        id: r.id,
        code: r.code,
        name: r.name,
        constituencies: r.constituencies.length,
        constituenciesList,
        directCenters: directCentersCount,
        directCentersList,
        centers: centersCount,
        maxVoters,
        coordinator: coordinatorName,
        submitted: 0,
        pending: centersCount,
      };
    });

    return NextResponse.json(mappedRegions);
  } catch (error: any) {
    console.error('Error getting setup regions:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const { name, code: customCode, coordinator, constituencies } = await request.json();

    if (!name) {
      return NextResponse.json({ error: 'Region name is required' }, { status: 400 });
    }

    const regCode = customCode ? customCode.toUpperCase() : name.toUpperCase().slice(0, 3).replace(/[^A-Z]/g, 'R') + Date.now().toString().slice(-2);

    const newRegion = await prisma.region.create({
      data: {
        name,
        code: regCode,
      }
    });

    // Create and assign initial constituencies if provided
    if (Array.isArray(constituencies) && constituencies.length > 0) {
      for (const item of constituencies) {
        if (item.name) {
          const cCode = item.code ? item.code.toUpperCase() : item.name.toUpperCase().slice(0, 4).replace(/[^A-Z]/g, 'C') + Math.floor(Math.random() * 100);
          await prisma.constituency.create({
            data: {
              name: item.name,
              code: cCode,
              regionId: newRegion.id,
            }
          });
        }
      }
    }

    if (coordinator) {
      const coordUser = await prisma.user.findFirst({
        where: {
          name: coordinator,
          role: 'REGIONAL_COORD'
        }
      });
      if (coordUser) {
        await prisma.user.update({
          where: { id: coordUser.id },
          data: { assignedRegionId: newRegion.id }
        });
      }
    }

    return NextResponse.json(newRegion);
  } catch (error: any) {
    console.error('Error creating region:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const { id, name, code: customCode, coordinator, constituencies } = await request.json();

    if (!id || !name) {
      return NextResponse.json({ error: 'Region ID and name are required' }, { status: 400 });
    }

    const updatedRegion = await prisma.region.update({
      where: { id },
      data: {
        name,
        ...(customCode ? { code: customCode.toUpperCase() } : {})
      }
    });

    // Sync assigned constituencies if provided
    if (Array.isArray(constituencies)) {
      for (const item of constituencies) {
        if (item.name) {
          const cCode = item.code ? item.code.toUpperCase() : item.name.toUpperCase().slice(0, 4).replace(/[^A-Z]/g, 'C') + Math.floor(Math.random() * 100);
          if (item.id) {
            await prisma.constituency.update({
              where: { id: item.id },
              data: { name: item.name, code: cCode, regionId: id }
            });
          } else {
            await prisma.constituency.create({
              data: { name: item.name, code: cCode, regionId: id }
            });
          }
        }
      }
    }

    if (coordinator) {
      await prisma.user.updateMany({
        where: { assignedRegionId: id, role: 'REGIONAL_COORD' },
        data: { assignedRegionId: null }
      });

      const coordUser = await prisma.user.findFirst({
        where: {
          name: coordinator,
          role: 'REGIONAL_COORD'
        }
      });
      if (coordUser) {
        await prisma.user.update({
          where: { id: coordUser.id },
          data: { assignedRegionId: id }
        });
      }
    }

    return NextResponse.json(updatedRegion);
  } catch (error: any) {
    console.error('Error updating region:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireRoles(['SUPER_ADMIN', 'HQ_ADMIN']);
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Region ID is required' }, { status: 400 });
    }

    // Unlink direct regional voting centers & constituencies first
    await prisma.pollingStation.deleteMany({
      where: { regionId: id }
    });

    await prisma.constituency.deleteMany({
      where: { regionId: id }
    });

    await prisma.region.delete({
      where: { id }
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting region:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
