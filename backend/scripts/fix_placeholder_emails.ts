/**
 * Lists (and optionally fixes) users whose email is on the non-existent
 * agrimarketplace.com domain - e.g. seller.seeds@agrimarketplace.com, which
 * caused the "DNS type 'mx' lookup ... SERVFAIL" bounces.
 *
 *   npx tsx scripts/fix_placeholder_emails.ts
 *       -> dry run, only lists affected users
 *
 *   npx tsx scripts/fix_placeholder_emails.ts --set seller.seeds@agrimarketplace.com=real.address@gmail.com
 *       -> changes that user's email (repeat --set for more users)
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const args = process.argv.slice(2);
  const mapping = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--set' && args[i + 1]) {
      const [from, to] = args[++i].split('=');
      if (from && to) mapping.set(from.toLowerCase(), to.toLowerCase());
    }
  }

  const users = await prisma.user.findMany({
    where: { email: { endsWith: '@agrimarketplace.com', mode: 'insensitive' } },
    select: { id: true, name: true, email: true, role: true },
  });

  if (users.length === 0) {
    console.log('No users with @agrimarketplace.com addresses found.');
    return;
  }

  console.log('Users on the undeliverable domain:');
  for (const u of users) console.log(`  ${u.role.padEnd(7)} ${u.email}  (${u.name})`);

  for (const [from, to] of mapping) {
    const user = users.find((u) => u.email.toLowerCase() === from);
    if (!user) { console.log(`Skip: ${from} not found`); continue; }
    if (await prisma.user.findUnique({ where: { email: to } })) { console.log(`Skip: ${to} is already taken`); continue; }
    await prisma.user.update({ where: { id: user.id }, data: { email: to } });
    console.log(`Updated ${from} -> ${to}`);
  }

  if (mapping.size === 0) console.log('\nDry run. Re-run with --set old=new to change an address.');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
