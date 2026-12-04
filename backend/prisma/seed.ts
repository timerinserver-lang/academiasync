import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
const prisma = new PrismaClient();
async function main() {
  const passwordHash = await argon2.hash('ChangeMe123!', { type: argon2.argon2id });
  const admin = await prisma.user.upsert({
    where: { email: 'admin@academiasync.local' },
    update: {},
    create: {
      email: 'admin@academiasync.local', passwordHash, role: 'ADMIN',
      profile: { create: { firstName: 'System', lastName: 'Administrator', department: 'CCIS' } }
    }
  });
  console.log(`Seeded admin user id ${admin.id}. Change the password immediately.`);
}
main().finally(async () => prisma.$disconnect());
