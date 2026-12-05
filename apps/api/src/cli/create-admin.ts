/** Secure production admin initialisation: pnpm admin:create -- --email a@b.lk --name "Admin" (password read from ADMIN_PASSWORD env). */
import { PrismaClient } from '@skh/database';
import { password as pwSchema } from '@skh/validation';
import { hashPassword } from '../modules/auth/auth.service';

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((s) => { const [k, ...v] = s.trim().split(' '); return [k, v.join(' ').replace(/^"|"$/g, '')]; }));
  const pw = process.env.ADMIN_PASSWORD ?? '';
  if (!args.email || !args.name) throw new Error('Usage: --email <email> --name <name>  (ADMIN_PASSWORD env required)');
  const ok = pwSchema.safeParse(pw); if (!ok.success) throw new Error('ADMIN_PASSWORD too weak (min 10 chars, letter + digit)');
  const db = new PrismaClient();
  const role = await db.role.findUnique({ where: { key: 'SUPER_ADMIN' } });
  if (!role) throw new Error('Roles not initialised — run db:seed (roles are seeded in all environments)');
  const user = await db.user.upsert({
    where: { email: args.email.toLowerCase() },
    create: { email: args.email.toLowerCase(), displayName: args.name, passwordHash: await hashPassword(pw), locale: 'en', roles: { create: { roleId: role.id } } },
    update: { passwordHash: await hashPassword(pw) },
  });
  await db.auditLog.create({ data: { action: 'admin.created_via_cli', resource: 'User', resourceId: user.id } });
  console.log(`Super administrator ready: ${user.email}`);
  await db.$disconnect();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
