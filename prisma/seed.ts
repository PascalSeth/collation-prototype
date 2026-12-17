import { PrismaClient } from "../app/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import "dotenv/config";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL || "",
});

const prisma = new PrismaClient({
  adapter,
});

const REGIONS = [
  { code: "AHA", name: "Ahafo" },
  { code: "ASH", name: "Ashanti" },
  { code: "BOE", name: "Bono East" },
  { code: "BON", name: "Bono" },
  { code: "CEN", name: "Central" },
  { code: "EAS", name: "Eastern" },
  { code: "GAR", name: "Greater Accra" },
  { code: "NES", name: "North East" },
  { code: "NOR", name: "Northern" },
  { code: "OTI", name: "Oti" },
  { code: "SAV", name: "Savannah" },
  { code: "UPE", name: "Upper East" },
  { code: "UPW", name: "Upper West" },
  { code: "VOL", name: "Volta" },
  { code: "WNO", name: "Western North" },
  { code: "WES", name: "Western" },
] as const;

// NDC 2026 National Congress — 31 Regional Voting Centres & Voters in Album (7,577 delegates)
const CONGRESS_CENTRES = [
  { regionCode: "AHA", centreNo: 1, voters: 158, stationNo: 1 },
  { regionCode: "ASH", centreNo: 1, voters: 335, stationNo: 2 },
  { regionCode: "ASH", centreNo: 2, voters: 331, stationNo: 3 },
  { regionCode: "ASH", centreNo: 3, voters: 331, stationNo: 4 },
  { regionCode: "ASH", centreNo: 4, voters: 308, stationNo: 5 },
  { regionCode: "BOE", centreNo: 1, voters: 168, stationNo: 6 },
  { regionCode: "BOE", centreNo: 2, voters: 140, stationNo: 7 },
  { regionCode: "BON", centreNo: 1, voters: 167, stationNo: 8 },
  { regionCode: "BON", centreNo: 2, voters: 168, stationNo: 9 },
  { regionCode: "CEN", centreNo: 1, voters: 338, stationNo: 10 },
  { regionCode: "CEN", centreNo: 2, voters: 207, stationNo: 11 },
  { regionCode: "EAS", centreNo: 1, voters: 302, stationNo: 12 },
  { regionCode: "EAS", centreNo: 2, voters: 306, stationNo: 13 },
  { regionCode: "EAS", centreNo: 3, voters: 307, stationNo: 14 },
  { regionCode: "GAR", centreNo: 1, voters: 330, stationNo: 15 },
  { regionCode: "GAR", centreNo: 2, voters: 306, stationNo: 16 },
  { regionCode: "GAR", centreNo: 3, voters: 308, stationNo: 17 },
  { regionCode: "NES", centreNo: 1, voters: 168, stationNo: 18 },
  { regionCode: "NOR", centreNo: 1, voters: 252, stationNo: 19 },
  { regionCode: "NOR", centreNo: 2, voters: 251, stationNo: 20 },
  { regionCode: "OTI", centreNo: 1, voters: 252, stationNo: 21 },
  { regionCode: "SAV", centreNo: 1, voters: 195, stationNo: 22 },
  { regionCode: "UPE", centreNo: 1, voters: 224, stationNo: 23 },
  { regionCode: "UPE", centreNo: 2, voters: 196, stationNo: 24 },
  { regionCode: "UPW", centreNo: 1, voters: 167, stationNo: 25 },
  { regionCode: "UPW", centreNo: 2, voters: 140, stationNo: 26 },
  { regionCode: "VOL", centreNo: 1, voters: 252, stationNo: 27 },
  { regionCode: "VOL", centreNo: 2, voters: 252, stationNo: 28 },
  { regionCode: "WNO", centreNo: 1, voters: 250, stationNo: 29 },
  { regionCode: "WES", centreNo: 1, voters: 249, stationNo: 30 },
  { regionCode: "WES", centreNo: 2, voters: 219, stationNo: 31 },
] as const;

const COLOR_PALETTE = [
  "#10b981", "#3b82f6", "#ef4444", "#f59e0b", "#8b5cf6", "#06b6d4", "#ec4899", "#14b8a6",
  "#f97316", "#6366f1", "#84cc16", "#e11d48", "#0ea5e9", "#d946ef", "#22c55e", "#eab308",
  "#059669", "#2563eb", "#dc2626", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#0d9488",
  "#ea580c", "#4f46e5", "#65a30d", "#be123c", "#0284c7", "#c026d3", "#16a34a", "#ca8a04",
];

// Official Notice of Poll — NDC National Executive Elections, 2026 (NEC Members, 19th December 2026)
const NEC_CANDIDATES = [
  { pos: 1, name: "Rev. Anthony Mawuena Kuadey", shortName: "Kuadey" },
  { pos: 2, name: "Emmanuel Atanga", shortName: "Atanga" },
  { pos: 3, name: "Mabel Duku Srem-Sai", shortName: "Srem-Sai" },
  { pos: 4, name: "Yakubu Mahmud Mudi", shortName: "Mudi" },
  { pos: 5, name: "Ebenezer Effah Hackman", shortName: "Hackman" },
  { pos: 6, name: "Irene Sena Agbleke", shortName: "Agbleke" },
  { pos: 7, name: "Chris Sherbo Avadzinu", shortName: "Avadzinu" },
  { pos: 8, name: "Ephraim Nii Tan Sackey", shortName: "Sackey" },
  { pos: 9, name: "Eric Obuaba", shortName: "Obuaba" },
  { pos: 10, name: "Adnan M. Kofi-Adams", shortName: "Kofi-Adams" },
  { pos: 11, name: "Musah Salam", shortName: "Salam" },
  { pos: 12, name: "Kabiru Ahmed", shortName: "Ahmed" },
  { pos: 13, name: "Nii Odoi Mensah", shortName: "Odoi Mensah" },
  { pos: 14, name: "Dr. Abdul-Wahab Agbeve", shortName: "Agbeve" },
  { pos: 15, name: "Dr. William Kwasi Okpolu Ahamazie", shortName: "Ahamazie" },
  { pos: 16, name: "Oscar Kennedy Nyarko", shortName: "Nyarko" },
  { pos: 17, name: "Agnes Kusi", shortName: "Kusi" },
  { pos: 18, name: "Abdullah Farrakhan Ishaq", shortName: "Ishaq" },
  { pos: 19, name: "Kwasi Magyina", shortName: "Magyina" },
  { pos: 20, name: "Mahmoud Abdullah", shortName: "Abdullah" },
  { pos: 21, name: "Francis Adams Kwofie", shortName: "Kwofie" },
  { pos: 22, name: "Jerry Sekpey Edem", shortName: "Edem" },
  { pos: 23, name: "Emmanuel Sir Odoom", shortName: "Odoom" },
  { pos: 24, name: "Ramadan Abdul Wuzzein", shortName: "Wuzzein" },
  { pos: 25, name: "Cecilia Asaga", shortName: "Asaga" },
  { pos: 26, name: "Lawyer Nicholas Normeshie", shortName: "Normeshie" },
  { pos: 27, name: "Dr. Ziblim Yakubu", shortName: "Yakubu" },
  { pos: 28, name: "Samiratu Regina Mbilla Akunkel", shortName: "Akunkel" },
  { pos: 29, name: "Bernard Agyemang", shortName: "Agyemang" },
  { pos: 30, name: "Bright Honu-Nudokpo", shortName: "Honu-Nudokpo" },
  { pos: 31, name: "Jarvis Naa-Enir Danbo", shortName: "Danbo" },
  { pos: 32, name: "Iddrisu Banpuori Osman", shortName: "Osman" },
] as const;

async function main() {
  console.log("🧹 Clearing existing election data...");

  await prisma.voteResult.deleteMany();
  await prisma.incident.deleteMany();
  await prisma.pinkSheet.deleteMany();
  await prisma.constituencyCertification.deleteMany();
  await prisma.regionalCertification.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.eventCandidate.deleteMany();
  await prisma.electionEvent.deleteMany();
  await prisma.eventType.deleteMany();
  await prisma.candidate.deleteMany();

  // Detach any user assignments before resetting geographical hierarchy
  await prisma.user.updateMany({
    data: {
      assignedRegionId: null,
      assignedConstituencyId: null,
      assignedStationId: null,
    },
  });

  await prisma.pollingStation.deleteMany();
  await prisma.constituency.deleteMany();
  await prisma.region.deleteMany();

  console.log("✅ Cleared old data");

  // 1. Seed Event Type (National Executive Elections / National Congress)
  const congressType = await prisma.eventType.create({
    data: {
      code: "NATIONAL_CONGRESS",
      name: "National Executive Elections",
      description: "NDC 2026 National Congress — National Executive Committee Members",
      badgeStyle: "bg-emerald-900/20 text-emerald-300 border-emerald-700/40",
      scopeLevel: "NATIONAL",
    },
  });

  console.log("✅ Seeded EventType: National Executive Elections");

  // 2. Seed 16 Regions
  const regionIdByCode = new Map<string, string>();
  const regionNameByCode = new Map<string, string>();
  for (const reg of REGIONS) {
    const created = await prisma.region.create({
      data: {
        code: reg.code,
        name: reg.name,
      },
    });
    regionIdByCode.set(reg.code, created.id);
    regionNameByCode.set(reg.code, created.name);
  }

  console.log(`✅ Seeded ${REGIONS.length} Regions`);

  // 3. Seed 31 Regional Voting Centres with exact Voters in Album (Max Voters)
  let totalDelegates = 0;
  for (const c of CONGRESS_CENTRES) {
    const regionId = regionIdByCode.get(c.regionCode);
    const regionName = regionNameByCode.get(c.regionCode);
    if (!regionId || !regionName) continue;

    const paddedPs = String(c.stationNo).padStart(2, "0");
    await prisma.pollingStation.create({
      data: {
        code: `NC-PS-${paddedPs}`,
        name: `${regionName} Centre ${c.centreNo}`,
        regionId,
        constituencyId: null,
        centreNo: c.centreNo,
        stationNo: c.stationNo,
        registeredVoters: c.voters,
      },
    });
    totalDelegates += c.voters;
  }

  console.log(`✅ Seeded ${CONGRESS_CENTRES.length} Regional Voting Centres (${totalDelegates.toLocaleString()} max voters in album)`);

  // 4. Seed the single active Election Event
  const congressEvent = await prisma.electionEvent.create({
    data: {
      slug: "ndc-2026-national-executive-elections",
      name: "NDC 2026 National Executive Elections",
      eventTypeId: congressType.id,
      status: "ACTIVE",
      scope: "NATIONAL",
      eventDate: new Date("2026-12-19T08:00:00.000Z"),
      registeredMembers: totalDelegates,
      totalVotingCenters: CONGRESS_CENTRES.length,
      excludedStationCodes: [],
      description:
        "National Executive Committee (NEC) Members Election — NDC 2026 National Congress (19th December, 2026 · 16 Regions · 31 Voting Centres · 7,577 Delegates).",
    },
  });

  // 5. Seed 32 NEC Candidates from the Official Notice of Poll and link them to the event
  for (const cand of NEC_CANDIDATES) {
    const paddedPos = String(cand.pos).padStart(2, "0");
    const createdCandidate = await prisma.candidate.create({
      data: {
        code: `NEC-${paddedPos}`,
        name: cand.name,
        shortName: cand.shortName,
        currentRole: `NEC Member Aspirant · Ballot #${cand.pos}`,
        colorHex: COLOR_PALETTE[(cand.pos - 1) % COLOR_PALETTE.length],
        photoUrl: `/candidates/nec-${paddedPos}.jpg`,
      },
    });

    await prisma.eventCandidate.create({
      data: {
        eventId: congressEvent.id,
        candidateId: createdCandidate.id,
        ballotPosition: cand.pos,
      },
    });
  }

  console.log(`✅ Seeded ${NEC_CANDIDATES.length} NEC Candidates & linked to NDC 2026 National Executive Elections`);

  // 6. Ensure Admin User (admin / admin) and Collation Agent (niitan / niitan) exist
  await prisma.user.deleteMany({
    where: {
      email: { notIn: ["admin@ndc.gh", "niitan@ndc.gh"] },
    },
  });

  await prisma.user.upsert({
    where: { email: "admin@ndc.gh" },
    update: {
      customId: "admin",
      name: "NDC Admin",
      role: "SUPER_ADMIN",
      passwordHash: "8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918", // SHA-256 hash of "admin"
      plainPassword: null,
      eventPin: null,
      pinHash: null,
      status: "Active",
    },
    create: {
      email: "admin@ndc.gh",
      customId: "admin",
      name: "NDC Admin",
      role: "SUPER_ADMIN",
      passwordHash: "8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918", // SHA-256 hash of "admin"
      status: "Active",
    },
  });

  await prisma.user.upsert({
    where: { email: "niitan@ndc.gh" },
    update: {
      customId: "niitan",
      name: "Team Nii Tan Agent",
      role: "COLLATION_AGENT",
      passwordHash: "61e25e542babf9e17505dcb33c1d64d570cedefc998a320f8c8557c35a534101", // SHA-256 hash of "niitan"
      plainPassword: null,
      eventPin: null,
      pinHash: null,
      status: "Active",
    },
    create: {
      email: "niitan@ndc.gh",
      customId: "niitan",
      name: "Team Nii Tan Agent",
      role: "COLLATION_AGENT",
      passwordHash: "61e25e542babf9e17505dcb33c1d64d570cedefc998a320f8c8557c35a534101", // SHA-256 hash of "niitan"
      status: "Active",
    },
  });

  console.log("✅ Seeded Admin User (admin / admin) and Collation Agent (niitan / niitan)");
  console.log("🌱 Seeding finished successfully.");
}

main()
  .catch((e) => {
    console.error("❌ Seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
