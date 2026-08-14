import { PrismaClient, Prisma } from "../app/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import "dotenv/config";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL || "",
});

const prisma = new PrismaClient({
  adapter,
});

async function main() {
  console.log("🌱 Starting seeding...");

  // 1. Seed Event Types
  const presidentialPrimaryType = await prisma.eventType.upsert({
    where: { code: "PRESIDENTIAL_PRIMARY" },
    update: {},
    create: {
      code: "PRESIDENTIAL_PRIMARY",
      name: "Presidential Primary",
      badgeStyle: "bg-emerald-900/20 text-emerald-300 border-emerald-700/40",
      scopeLevel: "NATIONAL",
    },
  });

  const parliamentaryPrimaryType = await prisma.eventType.upsert({
    where: { code: "PARLIAMENTARY_PRIMARY" },
    update: {},
    create: {
      code: "PARLIAMENTARY_PRIMARY",
      name: "Parliamentary Primary",
      badgeStyle: "bg-blue-900/20 text-blue-300 border-blue-700/40",
      scopeLevel: "REGIONAL",
    },
  });

  console.log("✅ Seeded EventTypes");

  // 2. Seed Candidates
  const jdm = await prisma.candidate.upsert({
    where: { code: "JDM" },
    update: {},
    create: {
      code: "JDM",
      name: "John Dramani Mahama",
      shortName: "Mahama",
      currentRole: "Former President / Flagbearer",
      colorHex: "#10b981",
    },
  });

  const sag = await prisma.candidate.upsert({
    where: { code: "SAG" },
    update: {},
    create: {
      code: "SAG",
      name: "Samuel A. Gyimah",
      shortName: "Gyimah",
      currentRole: "NDC National Organizer",
      colorHex: "#3b82f6",
    },
  });

  console.log("✅ Seeded Candidates");

  // 3. Seed Regions
  const regions = [
    { code: "GAR", name: "Greater Accra" },
    { code: "ASH", name: "Ashanti" },
    { code: "VOL", name: "Volta" },
    { code: "EAS", name: "Eastern" },
    { code: "NOR", name: "Northern" },
    { code: "SAV", name: "Savannah" },
    { code: "BON", name: "Bono" },
    { code: "OTI", name: "Oti" },
    { code: "CEN", name: "Central" },
    { code: "WES", name: "Western" },
    { code: "UPE", name: "Upper East" },
    { code: "UPW", name: "Upper West" },
    { code: "NES", name: "North East" },
    { code: "AHA", name: "Ahafo" },
    { code: "BOE", name: "Bono East" },
    { code: "WNO", name: "Western North" },
  ];

  for (const reg of regions) {
    await prisma.region.upsert({
      where: { code: reg.code },
      update: {},
      create: {
        code: reg.code,
        name: reg.name,
      },
    });
  }

  console.log("✅ Seeded Regions");

  // 4. Seed Admin User
  await prisma.user.upsert({
    where: { email: "admin@ndc.gh" },
    update: {
      customId: "admin",
      name: "NDC Admin",
      role: "SUPER_ADMIN",
      pinHash: "8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918", // SHA-256 hash of "admin"
      status: "Active",
    },
    create: {
      email: "admin@ndc.gh",
      customId: "admin",
      name: "NDC Admin",
      role: "SUPER_ADMIN",
      pinHash: "8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918", // SHA-256 hash of "admin"
      status: "Active",
    },
  });

  console.log("✅ Seeded Admin User");
  console.log("🌱 Seeding finished successfully.");
}

main()
  .catch((e) => {
    console.error("❌ Seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    // client disconnects
  });
