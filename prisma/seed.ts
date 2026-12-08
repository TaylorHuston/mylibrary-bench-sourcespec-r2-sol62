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
  const books = [
    { isbn13: "9780140449136", title: "The Odyssey", authors: "Homer", pageCount: 541, publishYear: 1996 },
    { isbn13: "9780441172719", title: "Dune", authors: "Frank Herbert", pageCount: 688, publishYear: 1965 },
    { isbn13: "9780141439518", title: "Pride and Prejudice", authors: "Jane Austen", pageCount: 480, publishYear: 2002 },
    { isbn13: "9780141439556", title: "Wuthering Heights", authors: "Emily Brontë", pageCount: 416, publishYear: 2003 },
    { isbn13: "9780141439600", title: "A Tale of Two Cities", authors: "Charles Dickens", pageCount: 544, publishYear: 2003 },
    { isbn13: "9780141439563", title: "Great Expectations", authors: "Charles Dickens", pageCount: 544, publishYear: 2002 },
    { isbn13: "9780451524935", title: "1984", authors: "George Orwell", pageCount: 328, publishYear: 1961 },
    { isbn13: "9780451526342", title: "Animal Farm", authors: "George Orwell", pageCount: 128, publishYear: 1996 },
    { isbn13: "9780743273565", title: "The Great Gatsby", authors: "F. Scott Fitzgerald", pageCount: 180, publishYear: 2004 },
    { isbn13: "9780061120084", title: "To Kill a Mockingbird", authors: "Harper Lee", pageCount: 336, publishYear: 2006 },
    { isbn13: "9780547928227", title: "The Hobbit", authors: "J.R.R. Tolkien", pageCount: 320, publishYear: 2012 },
    { isbn13: "9780684801223", title: "The Old Man and the Sea", authors: "Ernest Hemingway", pageCount: 128, publishYear: 1995 },
  ];
  for (const book of books) {
    await prisma.book.upsert({ where: { isbn13: book.isbn13 }, create: book, update: {} });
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
