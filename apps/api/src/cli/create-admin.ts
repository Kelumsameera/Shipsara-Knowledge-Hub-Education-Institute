/** Secure production admin initialisation: pnpm admin:create -- --email a@b.lk --name "Admin". */
import { PrismaClient } from '@skh/database';
import { password as pwSchema } from '@skh/validation';
import { hashPassword } from '../modules/auth/auth.service';

async function readPassword(prompt: string) {
  process.stderr.write(prompt);
  if (!process.stdin.isTTY) throw new Error('Run this command in an interactive local terminal');
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');
  return await new Promise<string>((resolve, reject) => {
    let value = '';
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\u0003') {
          cleanup(); reject(new Error('Cancelled'));
        } else if (char === '\r' || char === '\n') {
          cleanup(); resolve(value);
        } else if (char === '\u007f' || char === '\b') {
          value = value.slice(0, -1);
        } else if (char >= ' ') {
          value += char;
        }
      }
    };
    const cleanup = () => {
      process.stdin.off('data', onData);
      process.stdin.pause();
      process.stdin.setRawMode(false);
      process.stderr.write('\n');
    };
    process.stdin.on('data', onData);
  });
}

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((s) => { const [k, ...v] = s.trim().split(' '); return [k, v.join(' ').replace(/^"|"$/g, '')]; }));
  if (!args.email || !args.name) throw new Error('Usage: pnpm admin:create -- --email <email> --name "<name>"');
  let pw = process.env.ADMIN_PASSWORD ?? '';
  if (!pw) {
    pw = await readPassword('New Super Admin password: ');
    const confirmation = await readPassword('Confirm password: ');
    if (pw !== confirmation) throw new Error('Passwords do not match');
  }
  const ok = pwSchema.safeParse(pw); if (!ok.success) throw new Error('Password too weak (min 10 chars, letter + digit)');
  const db = new PrismaClient();
  const role = await db.role.findUnique({ where: { key: 'SUPER_ADMIN' } });
  if (!role) throw new Error('Roles not initialised — run db:seed (roles are seeded in all environments)');
  const user = await db.user.upsert({
    where: { email: args.email.toLowerCase() },
    create: { email: args.email.toLowerCase(), displayName: args.name, passwordHash: await hashPassword(pw), locale: 'en', status: 'ACTIVE', emailVerifiedAt: new Date(), roles: { create: { roleId: role.id, branchId: null } } },
    update: { displayName: args.name, passwordHash: await hashPassword(pw), locale: 'en', status: 'ACTIVE', emailVerifiedAt: new Date(), deletedAt: null },
  });
  const existingRole = await db.userRole.findFirst({ where: { userId: user.id, roleId: role.id, branchId: null } });
  if (!existingRole) await db.userRole.create({ data: { userId: user.id, roleId: role.id, branchId: null } });
  await db.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
  await db.auditLog.create({ data: { action: 'admin.created_via_cli', resource: 'User', resourceId: user.id } });
  console.log(`Super administrator ready: ${user.email}`);
  await db.$disconnect();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
