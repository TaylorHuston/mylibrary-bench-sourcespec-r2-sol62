import { prisma } from "../server/db.js";
import { hashPassword } from "../server/passwords.js";

async function main() {
  const accounts = [
    { email: "reader1@mylibrary.local", role: "reader" },
    { email: "reader2@mylibrary.local", role: "reader" },
    { email: "librarian@mylibrary.local", role: "librarian" },
  ];

  for (const { email, role } of accounts) {
    const passwordHash = await hashPassword("password123");
    await prisma.account.upsert({
      where: { email },
      create: { email, role, passwordHash },
      update: { role, passwordHash },
    });
  }
  console.log("Seed complete.");
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
