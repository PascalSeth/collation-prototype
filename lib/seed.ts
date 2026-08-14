import prisma from './prisma';

export async function seedDatabase() {
  console.log('Database already seeded via Prisma seed');
  return { success: true };
}

export default seedDatabase;
