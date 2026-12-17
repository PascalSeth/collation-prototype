import { NextResponse } from 'next/server';
import prisma from '../../../../../lib/prisma';

const REGIONS = [
  { code: 'AHA', name: 'Ahafo' },
  { code: 'ASH', name: 'Ashanti' },
  { code: 'BOE', name: 'Bono East' },
  { code: 'BON', name: 'Bono' },
  { code: 'CEN', name: 'Central' },
  { code: 'EAS', name: 'Eastern' },
  { code: 'GAR', name: 'Greater Accra' },
  { code: 'NES', name: 'North East' },
  { code: 'NOR', name: 'Northern' },
  { code: 'OTI', name: 'Oti' },
  { code: 'SAV', name: 'Savannah' },
  { code: 'UPE', name: 'Upper East' },
  { code: 'UPW', name: 'Upper West' },
  { code: 'VOL', name: 'Volta' },
  { code: 'WNO', name: 'Western North' },
  { code: 'WES', name: 'Western' },
] as const;

// Exact NDC 2026 National Congress Voting Centres & Voters in Album (16 Regions, 31 Centres, 7,577 Voters)
const CONGRESS_CENTRES = [
  { regionCode: 'AHA', centreNo: 1, voters: 158, stationNo: 1 },
  { regionCode: 'ASH', centreNo: 1, voters: 335, stationNo: 2 },
  { regionCode: 'ASH', centreNo: 2, voters: 331, stationNo: 3 },
  { regionCode: 'ASH', centreNo: 3, voters: 331, stationNo: 4 },
  { regionCode: 'ASH', centreNo: 4, voters: 308, stationNo: 5 },
  { regionCode: 'BOE', centreNo: 1, voters: 168, stationNo: 6 },
  { regionCode: 'BOE', centreNo: 2, voters: 140, stationNo: 7 },
  { regionCode: 'BON', centreNo: 1, voters: 167, stationNo: 8 },
  { regionCode: 'BON', centreNo: 2, voters: 168, stationNo: 9 },
  { regionCode: 'CEN', centreNo: 1, voters: 338, stationNo: 10 },
  { regionCode: 'CEN', centreNo: 2, voters: 207, stationNo: 11 },
  { regionCode: 'EAS', centreNo: 1, voters: 302, stationNo: 12 },
  { regionCode: 'EAS', centreNo: 2, voters: 306, stationNo: 13 },
  { regionCode: 'EAS', centreNo: 3, voters: 307, stationNo: 14 },
  { regionCode: 'GAR', centreNo: 1, voters: 330, stationNo: 15 },
  { regionCode: 'GAR', centreNo: 2, voters: 306, stationNo: 16 },
  { regionCode: 'GAR', centreNo: 3, voters: 308, stationNo: 17 },
  { regionCode: 'NES', centreNo: 1, voters: 168, stationNo: 18 },
  { regionCode: 'NOR', centreNo: 1, voters: 252, stationNo: 19 },
  { regionCode: 'NOR', centreNo: 2, voters: 251, stationNo: 20 },
  { regionCode: 'OTI', centreNo: 1, voters: 252, stationNo: 21 },
  { regionCode: 'SAV', centreNo: 1, voters: 195, stationNo: 22 },
  { regionCode: 'UPE', centreNo: 1, voters: 224, stationNo: 23 },
  { regionCode: 'UPE', centreNo: 2, voters: 196, stationNo: 24 },
  { regionCode: 'UPW', centreNo: 1, voters: 167, stationNo: 25 },
  { regionCode: 'UPW', centreNo: 2, voters: 140, stationNo: 26 },
  { regionCode: 'VOL', centreNo: 1, voters: 252, stationNo: 27 },
  { regionCode: 'VOL', centreNo: 2, voters: 252, stationNo: 28 },
  { regionCode: 'WNO', centreNo: 1, voters: 250, stationNo: 29 },
  { regionCode: 'WES', centreNo: 1, voters: 249, stationNo: 30 },
  { regionCode: 'WES', centreNo: 2, voters: 219, stationNo: 31 },
] as const;

export async function POST() {
  try {
    const regionIdByCode = new Map<string, string>();
    const regionNameByCode = new Map<string, string>();

    for (const r of REGIONS) {
      const region = await prisma.region.upsert({
        where: { code: r.code },
        update: { name: r.name },
        create: { code: r.code, name: r.name },
      });
      regionIdByCode.set(r.code, region.id);
      regionNameByCode.set(r.code, region.name);
    }

    let totalVoters = 0;
    for (const c of CONGRESS_CENTRES) {
      const regionId = regionIdByCode.get(c.regionCode);
      const regionName = regionNameByCode.get(c.regionCode);
      if (!regionId || !regionName) continue;

      const padded = String(c.stationNo).padStart(2, '0');
      await prisma.pollingStation.upsert({
        where: { code: `NC-PS-${padded}` },
        update: {
          name: `${regionName} Centre ${c.centreNo}`,
          regionId,
          constituencyId: null,
          centreNo: c.centreNo,
          stationNo: c.stationNo,
          registeredVoters: c.voters,
        },
        create: {
          code: `NC-PS-${padded}`,
          name: `${regionName} Centre ${c.centreNo}`,
          regionId,
          constituencyId: null,
          centreNo: c.centreNo,
          stationNo: c.stationNo,
          registeredVoters: c.voters,
        },
      });
      totalVoters += c.voters;
    }

    return NextResponse.json({
      success: true,
      regionsCount: REGIONS.length,
      constituenciesCount: 0,
      centersCount: CONGRESS_CENTRES.length,
      totalVoters,
      message: `Synced exact ${REGIONS.length} regions, ${CONGRESS_CENTRES.length} voting centres, and ${totalVoters.toLocaleString()} delegates.`,
    });
  } catch (error) {
    console.error('Error seeding Congress regions and centres:', error);
    return NextResponse.json({ error: 'Failed to seed regions and voting centres' }, { status: 500 });
  }
}
