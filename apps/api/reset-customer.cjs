require('dotenv').config();

const { PrismaClient } = require('@prisma/client');
const { randomBytes, scrypt } = require('crypto');
const { promisify } = require('util');
const readline = require('readline');

const prisma = new PrismaClient();
const scryptAsync = promisify(scrypt);

async function main() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const password = await new Promise((resolve) => {
    rl.question('Enter a NEW demo customer password: ', resolve);
  });

  rl.close();

  const salt = randomBytes(16).toString('hex');
  const key = await scryptAsync(password, salt, 64);
  const hashedPassword = `${salt}:${key.toString('hex')}`;

  const result = await prisma.user.updateMany({
    where: { email: 'assessment.tester@healthjourney.com' },
    data: { password: hashedPassword },
  });

  console.log(`Customer accounts updated: ${result.count}`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());