/**
 * Seeds roles/permissions (all environments) and FICTIONAL development data (non-production only).
 * No real people. Development passwords are refused in production.
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { PERMISSIONS, ROLE_PERMISSIONS, SYSTEM_ROLES } from '@skh/config';

const db = new PrismaClient();
const DEV_PASSWORD = 'Shipsara@2026';

async function seedRbac() {
  for (const key of PERMISSIONS) await db.permission.upsert({ where: { key }, create: { key }, update: {} });
  const perms = new Map((await db.permission.findMany()).map((p) => [p.key, p.id]));
  for (const key of Object.keys(SYSTEM_ROLES) as (keyof typeof SYSTEM_ROLES)[]) {
    const role = await db.role.upsert({ where: { key }, create: { key, name: key.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()), isSystem: true }, update: {} });
    for (const p of ROLE_PERMISSIONS[key]) {
      await db.rolePermission.upsert({ where: { roleId_permissionId: { roleId: role.id, permissionId: perms.get(p)! } }, create: { roleId: role.id, permissionId: perms.get(p)! }, update: {} });
    }
  }
  await db.gradingScheme.upsert({
    where: { name: 'Sri Lanka standard (example)' }, update: {},
    create: { name: 'Sri Lanka standard (example)', bands: [{ grade: 'A', min: 75 }, { grade: 'B', min: 65 }, { grade: 'C', min: 55 }, { grade: 'S', min: 35 }, { grade: 'W', min: 0 }] },
  });
}

async function seedDev() {
  const hash = await argon2.hash(DEV_PASSWORD, { type: argon2.argon2id });
  const role = async (key: string) => (await db.role.findUniqueOrThrow({ where: { key } })).id;

  const branch = await db.branch.upsert({ where: { code: 'MAIN' }, update: {}, create: { code: 'MAIN', name: 'Main Branch (Sample)', nameSi: 'ප්‍රධාන ශාඛාව (උදාහරණ)', address: '1 Sample Road, Sample Town', phone: '+94110000000' } });
  const room = await db.classroom.upsert({ where: { branchId_name: { branchId: branch.id, name: 'Room A' } }, update: {}, create: { branchId: branch.id, name: 'Room A', capacity: 40, facilities: ['Projector', 'Whiteboard'] } });
  await db.academicYear.upsert({ where: { name: '2026' }, update: {}, create: { name: '2026', startDate: new Date('2026-01-01'), endDate: new Date('2026-12-31'), isCurrent: true } });
  const grades = [
    ['G06', 'Grade 6', '6 ශ්‍රේණිය', 'JUNIOR', 6], ['G10', 'Grade 10', '10 ශ්‍රේණිය', 'OL', 10],
    ['G11', 'Grade 11 (O/L)', '11 ශ්‍රේණිය (සා/පෙ)', 'OL', 11], ['AL', 'Advanced Level', 'උසස් පෙළ', 'AL', 13],
  ] as const;
  for (const [code, nameEn, nameSi, level, sortOrder] of grades) await db.grade.upsert({ where: { code }, update: {}, create: { code, nameEn, nameSi, level, sortOrder } });
  const subjects = [['MATH', 'Mathematics', 'ගණිතය'], ['SCI', 'Science', 'විද්‍යාව'], ['ENG', 'English', 'ඉංග්‍රීසි'], ['ICT', 'ICT', 'තොරතුරු තාක්ෂණය']];
  for (const [code, nameEn, nameSi] of subjects) await db.subject.upsert({ where: { code }, update: {}, create: { code, nameEn, nameSi } });
  const g11 = await db.grade.findUniqueOrThrow({ where: { code: 'G11' } });
  const math = await db.subject.findUniqueOrThrow({ where: { code: 'MATH' } });

  const mkUser = async (email: string, name: string, roleKey: string, branchScoped = false) => {
    const u = await db.user.upsert({ where: { email }, update: {}, create: { email, displayName: name, passwordHash: hash, locale: 'en', emailVerifiedAt: new Date() } });
    const roleId = await role(roleKey);
    const has = await db.userRole.findFirst({ where: { userId: u.id, roleId } });
    if (!has) await db.userRole.create({ data: { userId: u.id, roleId, branchId: branchScoped ? branch.id : null } });
    return u;
  };
  await mkUser('superadmin@dev.skh.local', 'Dev Super Admin', 'SUPER_ADMIN');
  await mkUser('admin@dev.skh.local', 'Dev Institute Admin', 'INSTITUTE_ADMIN');
  await mkUser('manager@dev.skh.local', 'Dev Branch Manager', 'BRANCH_MANAGER', true);
  await mkUser('accountant@dev.skh.local', 'Dev Accountant', 'ACCOUNTANT', true);
  await mkUser('reception@dev.skh.local', 'Dev Receptionist', 'RECEPTIONIST', true);
  await mkUser('scanner@dev.skh.local', 'Dev Attendance Officer', 'ATTENDANCE_OFFICER', true);
  const tUser = await mkUser('teacher@dev.skh.local', 'Dev Teacher', 'TEACHER');
  const teacher = await db.teacher.upsert({ where: { userId: tUser.id }, update: {}, create: { userId: tUser.id, fullName: 'Sample Teacher', fullNameSi: 'උදාහරණ ගුරුවරයා', isPublic: true } });

  const cls = await db.class.upsert({
    where: { code: 'G11-MATH-A' }, update: {},
    create: { code: 'G11-MATH-A', nameEn: 'Grade 11 Mathematics', nameSi: '11 ශ්‍රේණිය ගණිතය', branchId: branch.id, subjectId: math.id, gradeId: g11.id, capacity: 30, monthlyFee: 250000, teachers: { create: { teacherId: teacher.id } } },
  });
  const sched = await db.schedule.findFirst({ where: { classId: cls.id } })
    ?? await db.schedule.create({ data: { classId: cls.id, classroomId: room.id, dayOfWeek: 6, startTime: '15:30', endTime: '17:30', validFrom: new Date('2026-01-01') } });

  // A session happening "today" so the scanner has something to open.
  const start = new Date(); start.setUTCMinutes(0, 0, 0);
  const existingToday = await db.classSession.findFirst({ where: { classId: cls.id, startsAt: start } });
  if (!existingToday) await db.classSession.create({ data: { classId: cls.id, classroomId: room.id, startsAt: start, endsAt: new Date(start.getTime() + 2 * 3600_000), kind: 'SPECIAL' } });

  // Fictional student + parent, already approved.
  const parentUser = await mkUser('parent@dev.skh.local', 'Dev Parent', 'PARENT');
  const guardian = await db.guardian.upsert({ where: { userId: parentUser.id }, update: {}, create: { userId: parentUser.id, fullName: 'Sample Parent', phone: '+94770000001' } });
  const sUser = await db.user.upsert({ where: { username: 'SKH-2026-000001' }, update: {}, create: { username: 'SKH-2026-000001', displayName: 'Sample Student', passwordHash: hash, roles: { create: { roleId: await role('STUDENT') } } } });
  const student = await db.student.upsert({
    where: { studentNo: 'SKH-2026-000001' }, update: {},
    create: {
      studentNo: 'SKH-2026-000001', userId: sUser.id, branchId: branch.id, fullNameEn: 'Sample Student One', fullNameSi: 'උදාහරණ සිසුවා', dateOfBirth: new Date('2010-05-01'),
      gradeId: g11.id, status: 'ACTIVE', approvedAt: new Date(),
      guardians: { create: { guardianId: guardian.id, relation: 'GUARDIAN', isPrimary: true, verifiedAt: new Date() } },
      consents: { create: { type: 'DATA_PROCESSING', granted: true, grantedById: parentUser.id } },
    },
  });
  await db.documentSequence.upsert({ where: { key: 'STUDENT:2026' }, update: {}, create: { key: 'STUDENT:2026', value: 1 } });
  await db.enrollment.upsert({ where: { studentId_classId: { studentId: student.id, classId: cls.id } }, update: {}, create: { studentId: student.id, classId: cls.id } });
  void sched;
  console.log(`Dev data ready. All dev accounts use password: ${DEV_PASSWORD}`);
}

async function main() {
  await seedRbac();
  if (process.env.NODE_ENV === 'production') { console.log('Production: roles seeded; skipping dev data. Use `pnpm admin:create`.'); return; }
  await seedDev();
}
main().then(() => db.$disconnect()).catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });
