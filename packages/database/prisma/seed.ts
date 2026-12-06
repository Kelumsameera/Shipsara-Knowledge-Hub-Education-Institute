/**
 * Seeds roles/permissions (all environments) and FICTIONAL development data (non-production only).
 * No real people. Development passwords are refused in production.
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { PERMISSIONS, ROLE_PERMISSIONS, SYSTEM_ROLES } from '@skh/config';

const db = new PrismaClient();
const DEV_PASSWORD = 'Shipsara@2026';

async function seedDocumentTemplates(ownerId: string) {
  const templates = [
    {
      name: 'Sipsara Branded Student ID - Horizontal', documentType: 'STUDENT_ID', widthMm: 85.6, heightMm: 53.98, orientation: 'landscape', isDefault: true,
      definition: { background: '#FFFFFF', elements: [
        { id: 'sid-h-top', kind: 'rectangle', x: 0, y: 0, w: 85.6, h: 12, background: '#4B087F', borderWidth: 0, color: '#4B087F' },
        { id: 'sid-h-gold', kind: 'rectangle', x: 0, y: 10, w: 85.6, h: 3, background: '#D4AF37', borderWidth: 0, color: '#D4AF37' },
        { id: 'sid-h-logo', kind: 'logo', x: 4, y: 3, w: 28, h: 7, text: 'SIPSARA KNOWLEDGE HUB', binding: 'institute.name', fontSize: 8, fontWeight: 800, color: '#310D70' },
        { id: 'sid-h-photo', kind: 'photo', x: 4, y: 13, w: 16, h: 24, text: 'Student photo', binding: 'student.photo', background: '#F5F0FF', borderWidth: 1 },
        { id: 'sid-h-name', kind: 'text', x: 23, y: 14, w: 37, h: 8, binding: 'student.fullName', fontSize: 12, fontWeight: 700, color: '#211831' },
        { id: 'sid-h-no', kind: 'text', x: 23, y: 24, w: 37, h: 5, binding: 'student.studentId', fontSize: 8, fontWeight: 700, color: '#5C536A' },
        { id: 'sid-h-meta', kind: 'text', x: 23, y: 31, w: 37, h: 8, binding: 'student.gradeBranch', fontSize: 7, color: '#5C536A' },
        { id: 'sid-h-qr', kind: 'qr', x: 64, y: 16, w: 18, h: 18, binding: 'student.attendanceQr', background: '#FFFFFF' },
        { id: 'sid-h-bottom', kind: 'rectangle', x: 0, y: 47, w: 85.6, h: 6.98, background: '#4B087F', borderWidth: 0, color: '#4B087F' },
      ], backElements: [
        { id: 'sid-h-back-title', kind: 'text', x: 5, y: 5, w: 75, h: 8, text: 'STUDENT ID CARD', fontSize: 10, fontWeight: 800, color: '#310D70', textAlign: 'center' },
        { id: 'sid-h-back-note', kind: 'text', x: 8, y: 20, w: 70, h: 14, text: 'If found, please return this card to Sipsara Knowledge Hub.', fontSize: 8, color: '#5C536A', textAlign: 'center' },
        { id: 'sid-h-back-name', kind: 'text', x: 5, y: 43, w: 75, h: 6, binding: 'institute.name', fontSize: 7, fontWeight: 700, color: '#5C536A', textAlign: 'center' },
      ] },
    },
    {
      name: 'Sipsara Branded Student ID - Vertical', documentType: 'STUDENT_ID', widthMm: 53.98, heightMm: 85.6, orientation: 'portrait', isDefault: false,
      definition: { background: '#FFFFFF', elements: [
        { id: 'sid-v-top', kind: 'rectangle', x: 0, y: 0, w: 53.98, h: 12, background: '#4B087F', borderWidth: 0, color: '#4B087F' },
        { id: 'sid-v-gold', kind: 'rectangle', x: 0, y: 10, w: 53.98, h: 3, background: '#D4AF37', borderWidth: 0, color: '#D4AF37' },
        { id: 'sid-v-logo', kind: 'logo', x: 5, y: 3, w: 44, h: 7, text: 'SIPSARA KNOWLEDGE HUB', binding: 'institute.name', fontSize: 8, fontWeight: 800, color: '#310D70', textAlign: 'center' },
        { id: 'sid-v-photo', kind: 'photo', x: 19, y: 13, w: 16, h: 20, text: 'Student photo', binding: 'student.photo', background: '#F5F0FF', borderWidth: 1 },
        { id: 'sid-v-name', kind: 'text', x: 4, y: 36, w: 46, h: 7, binding: 'student.fullName', fontSize: 11, fontWeight: 700, color: '#211831', textAlign: 'center' },
        { id: 'sid-v-no', kind: 'text', x: 4, y: 45, w: 46, h: 5, binding: 'student.studentId', fontSize: 8, fontWeight: 700, color: '#5C536A', textAlign: 'center' },
        { id: 'sid-v-meta', kind: 'text', x: 4, y: 52, w: 46, h: 8, binding: 'student.gradeBranch', fontSize: 7, color: '#5C536A', textAlign: 'center' },
        { id: 'sid-v-qr', kind: 'qr', x: 19, y: 64, w: 18, h: 18, binding: 'student.attendanceQr', background: '#FFFFFF' },
        { id: 'sid-v-bottom', kind: 'rectangle', x: 0, y: 82, w: 53.98, h: 3.6, background: '#4B087F', borderWidth: 0, color: '#4B087F' },
      ], backElements: [
        { id: 'sid-v-back-title', kind: 'text', x: 5, y: 10, w: 44, h: 8, text: 'STUDENT ID CARD', fontSize: 9, fontWeight: 800, color: '#310D70', textAlign: 'center' },
        { id: 'sid-v-back-note', kind: 'text', x: 7, y: 28, w: 40, h: 24, text: 'If found, please return this card to Sipsara Knowledge Hub.', fontSize: 8, color: '#5C536A', textAlign: 'center' },
        { id: 'sid-v-back-name', kind: 'text', x: 5, y: 72, w: 44, h: 7, binding: 'institute.name', fontSize: 7, fontWeight: 700, color: '#5C536A', textAlign: 'center' },
      ] },
    },
    {
      name: 'Sipsara Achievement Certificate', documentType: 'CERTIFICATE', widthMm: 210, heightMm: 297, orientation: 'portrait', isDefault: true,
      definition: { background: '#FFFDF8', elements: [
        { id: 'cert-brand', kind: 'text', x: 20, y: 28, w: 170, h: 12, text: 'SIPSARA KNOWLEDGE HUB', fontSize: 18, fontWeight: 800, color: '#310D70', textAlign: 'center' },
        { id: 'cert-title', kind: 'text', x: 20, y: 60, w: 170, h: 15, text: 'CERTIFICATE OF ACHIEVEMENT', fontSize: 14, fontWeight: 700, color: '#6A20BD', textAlign: 'center' },
        { id: 'cert-name', kind: 'text', x: 20, y: 115, w: 170, h: 15, binding: 'student.fullName', fontSize: 22, fontWeight: 700, color: '#211831', textAlign: 'center' },
        { id: 'cert-date', kind: 'text', x: 20, y: 245, w: 170, h: 10, binding: 'document.issueDate', fontSize: 9, color: '#5C536A', textAlign: 'center' },
      ] },
    },
    {
      name: 'Sipsara Invoice', documentType: 'INVOICE', widthMm: 210, heightMm: 297, orientation: 'portrait', isDefault: true,
      definition: { background: '#FFFFFF', elements: [
        { id: 'inv-brand', kind: 'text', x: 20, y: 20, w: 100, h: 12, text: 'SIPSARA KNOWLEDGE HUB', fontSize: 16, fontWeight: 800, color: '#310D70' },
        { id: 'inv-title', kind: 'text', x: 140, y: 20, w: 50, h: 12, text: 'INVOICE', fontSize: 16, fontWeight: 800, color: '#6A20BD', textAlign: 'right' },
        { id: 'inv-student', kind: 'text', x: 20, y: 65, w: 170, h: 12, binding: 'student.fullName', fontSize: 13, fontWeight: 700, color: '#211831' },
        { id: 'inv-number', kind: 'text', x: 20, y: 90, w: 170, h: 10, binding: 'invoice.number', fontSize: 10, color: '#5C536A' },
      ] },
    },
  ];
  for (const item of templates) {
    const existing = await db.documentTemplate.findFirst({ where: { name: item.name, documentType: item.documentType, deletedAt: null } });
    if (existing) continue;
    const created = await db.documentTemplate.create({ data: { ...item, language: 'en', branchId: null, status: 'PUBLISHED', createdById: ownerId, updatedById: ownerId } });
    await db.documentTemplateVersion.create({ data: { templateId: created.id, version: 1, definition: item.definition, widthMm: item.widthMm, heightMm: item.heightMm, orientation: item.orientation, changeNote: 'Initial seeded template', createdById: ownerId } });
  }
}

async function seedRbac() {
  for (const key of PERMISSIONS) await db.permission.upsert({ where: { key }, create: { key }, update: {} });
  const perms = new Map((await db.permission.findMany()).map((p) => [p.key, p.id]));
  for (const key of Object.keys(SYSTEM_ROLES) as (keyof typeof SYSTEM_ROLES)[]) {
    const role = await db.role.upsert({ where: { key }, create: { key, name: key.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()), isSystem: true }, update: {} });
    for (const p of ROLE_PERMISSIONS[key]) {
      await db.rolePermission.upsert({ where: { roleId_permissionId: { roleId: role.id, permissionId: perms.get(p)! } }, create: { roleId: role.id, permissionId: perms.get(p)! }, update: {} });
    }
  }
}

async function seedOfficialCatalogue() {
      const gradeSpecs = [
        ['G06', 'Grade 6', '6 ශ්‍රේණිය', 'JUNIOR', 6],
        ['G07', 'Grade 7', '7 ශ්‍රේණිය', 'JUNIOR', 7],
        ['G08', 'Grade 8', '8 ශ්‍රේණිය', 'JUNIOR', 8],
        ['G09', 'Grade 9', '9 ශ්‍රේණිය', 'JUNIOR', 9],
        ['G10', 'Grade 10', '10 ශ්‍රේණිය', 'OL', 10],
        ['G11', 'Grade 11 (O/L)', '11 ශ්‍රේණිය (සා/පෙ)', 'OL', 11],
      ] as const;
      for (const [code, nameEn, nameSi, level, sortOrder] of gradeSpecs) {
        await db.grade.upsert({ where: { code }, update: {}, create: { code, nameEn, nameSi, level, sortOrder } });
      }
      await db.subject.upsert({
        where: { code: 'ICT' },
        update: {},
        create: { code: 'ICT', nameEn: 'Information and Communication Technology', nameSi: 'තොරතුරු හා සන්නිවේදන තාක්ෂණය' },
      });

      const ict = await db.subject.findUniqueOrThrow({ where: { code: 'ICT' } });
      const schoolGrades = await Promise.all([6, 7, 8, 9, 10, 11].map((n) => db.grade.findUniqueOrThrow({ where: { code: `G${String(n).padStart(2, '0')}` } })));

      const courses = [
        {
          slug: 'computer-basics',
          titleEn: 'Computer Basics with Basic Spoken English',
          titleSi: 'මූලික පරිගණක සහ මූලික කථන ඉංග්‍රීසි පාඨමාලාව',
          category: 'Information Technology',
          shortDescriptionEn: 'A practical introduction to computers for beginners.',
          shortDescriptionSi: 'ආරම්භකයන් සඳහා ප්‍රායෝගික පරිගණක පාමුණුවකි.',
          fullDescriptionEn: 'Build confidence using a computer, understanding everyday software and working safely online.',
          fullDescriptionSi: 'පරිගණකයක් භාවිතා කරමින් සාමාන්‍ය මෘදුකාංග හඳුනාගැනීම සහ මාර්ගගත ආරක්ෂාව පිළිබඳ හැකියාවයන් වර්ධනය කරන්න.',
          targetAudienceEn: 'Beginners and learners who are new to computers',
          targetAudienceSi: 'පරිගණක භාවිතය නව භාවිත කරන්නන් සහ ඉගෙනුම්කරුන්',
          ageRange: null,
          entryRequirementsEn: null,
          entryRequirementsSi: null,
          durationTextEn: null,
          durationTextSi: null,
          objectivesEn: ['Use basic computer hardware and software', 'Organize files and folders', 'Navigate the internet safely'],
          objectivesSi: ['මූලික දෘඩාංග හා මෘදුකාංග භාවිතා කිරීම', 'ගොනු සහ ෆෝල්ඩර සංවිධානය කිරීම', 'අන්තර්ජාලය ආරක්ෂිතව භාවිතා කිරීම'],
          syllabusEn: ['Computer fundamentals', 'Desktop and file management', 'Internet and online safety', 'Basic productivity practice'],
          syllabusSi: ['පරිගණක මූලිකාංග', 'ඩෙස්ක්ටොප් සහ ගොනු කළමනාකරණය', 'අන්තර්ජාලය සහ මාර්ගගත ආරක්ෂාව', 'මූලික නිෂ්පාදනශීලි අභ්‍යාස'],
          deliveryModes: ['PHYSICAL', 'ONLINE', 'HYBRID', 'RECORDED'],
          isFeatured: true,
          enrollmentOpen: true,
          recordedLessonsAvailable: true,
        },
        {
          slug: 'basic-spoken-english',
          titleEn: 'Basic Spoken English',
          titleSi: 'මූලික කථන ඉංග්‍රීසි පාඨමාලාව',
          category: 'English Language',
          shortDescriptionEn: 'Build everyday spoken English confidence and communication skills.',
          shortDescriptionSi: 'දෛනික කථන ඉංග්‍රීසි භාවිතය සහ සන්නිවේදන හැකියාවන් වර්ධනය කරන්න.',
          fullDescriptionEn: 'Practice useful vocabulary, sentence patterns and guided conversation for everyday situations.',
          fullDescriptionSi: 'දෛනික අවස්ථාවන් සඳහා ප්‍රයෝජනවත් වචන කාණ්ඩ, වාක්‍ය රටා සහ මෙහෙයවනු ලබන සංවාද අභ්‍යාස කරන්න.',
          targetAudienceEn: 'Beginner and early-intermediate English learners',
          targetAudienceSi: 'ආරම්භක සහ මුල් මට්ටමේ ඉංග්‍රීසි ඉගෙනුම්කරුවන්',
          ageRange: null,
          entryRequirementsEn: null,
          entryRequirementsSi: null,
          durationTextEn: null,
          durationTextSi: null,
          objectivesEn: ['Use common everyday vocabulary', 'Speak in complete sentences', 'Participate in guided conversations'],
          objectivesSi: ['පොදු දෛනික වචන භාවිතා කිරීම', 'සම්පූර්ණ වාක්‍යවලින් කථා කිරීම', 'මෙහෙයවනු ලබන සංවාදවලට සහභාගීවීම'],
          syllabusEn: ['Listening and pronunciation', 'Useful expressions', 'Everyday dialogue', 'Speaking practice'],
          syllabusSi: ['සවන්දීම සහ උච්චාරණය', 'ප්‍රයෝජනවත් ප්‍රකාශන', 'දෛනික සංවාද', 'කථන අභ්‍යාස'],
          deliveryModes: ['PHYSICAL', 'ONLINE', 'HYBRID', 'RECORDED'],
          isFeatured: true,
          enrollmentOpen: true,
          recordedLessonsAvailable: true,
        },
        {
          slug: 'school-ict',
          titleEn: 'School ICT – Grades 6–11',
          titleSi: 'පාසල් ICT විෂය නිර්දේශය',
          category: 'School Education',
          shortDescriptionEn: 'Grade-specific ICT learning support for Grades 6 to 11.',
          shortDescriptionSi: '6 සිට 11 ශ්‍රේණි සඳහා ශ්‍රේණිමය ICT ඉගෙනුම් සහාය.',
          fullDescriptionEn: 'Follow an organised ICT learning programme independently managed for Grades 6, 7, 8, 9, 10 and 11.',
          fullDescriptionSi: '6, 7, 8, 9, 10 සහ 11 ශ්‍රේණි සඳහා ස්වාධීනව පවත්වන සංවිධිත ICT ඉගෙනුම් ක්‍රමලේඛයක්.',
          targetAudienceEn: 'Students in Grades 6 to 11',
          targetAudienceSi: '6 සිට 11 ශ්‍රේණි සිසුන්',
          ageRange: null,
          entryRequirementsEn: null,
          entryRequirementsSi: null,
          durationTextEn: null,
          durationTextSi: null,
          objectivesEn: ['Understand grade-level ICT concepts', 'Complete practical activities', 'Prepare for school examinations'],
          objectivesSi: ['ශ්‍රේණි මට්ටමේ ICT සංකල්ප අවබෝධ කරගන්න', 'ප්‍රායෝගික ක්‍රියාකාරකම් සම්පූර්ණ කරන්න', 'පාසල් විභාග සඳහා සූදානම්වන්න'],
          syllabusEn: ['Grade 6 ICT', 'Grade 7 ICT', 'Grade 8 ICT', 'Grade 9 ICT', 'Grade 10 ICT', 'Grade 11 ICT'],
          syllabusSi: ['6 ශ්‍රේණි ICT', '7 ශ්‍රේණි ICT', '8 ශ්‍රේණි ICT', '9 ශ්‍රේණි ICT', '10 ශ්‍රේණි ICT', '11 ශ්‍රේණි ICT'],
          deliveryModes: ['PHYSICAL', 'ONLINE', 'HYBRID', 'RECORDED'],
          isFeatured: true,
          enrollmentOpen: true,
          examinationsAvailable: true,
          assignmentsAvailable: true,
          recordedLessonsAvailable: true,
        },
        {
          slug: 'little-coder',
          titleEn: 'Little Coder Programme',
          titleSi: 'කුඩා ක්‍රමලේඛකයන්ගේ පාඨමාලාව',
          category: 'Coding for Children',
          shortDescriptionEn: 'An introductory coding programme for children.',
          shortDescriptionSi: 'ළමයින් සඳහා ආරම්භක ක්‍රමලේඛන පාමුණුවකි.',
          fullDescriptionEn: 'Introduce children to age-appropriate computational thinking and introductory programming activities.',
          fullDescriptionSi: 'වයසට ගැළපෙන ගණක තාර්කික සංකල්ප සහ ආරම්භක ක්‍රමලේඛන ක්‍රියාකාරකම් හඳුන්වා දෙන්න.',
          targetAudienceEn: 'Children taking part in the institute coding programme',
          targetAudienceSi: 'ආයතනයේ ක්‍රමලේඛන පාමුණුවට සහභාගී වන ළමයි',
          ageRange: null,
          entryRequirementsEn: null,
          entryRequirementsSi: null,
          durationTextEn: null,
          durationTextSi: null,
          objectivesEn: ['Develop computational thinking', 'Create simple projects', 'Work collaboratively'],
          objectivesSi: ['ගණක තාර්කික හැකියාව වර්ධනය කිරීම', 'සරල ව්‍යාපෘති සෑදීම', 'සමූහ වශයෙන් වැඩ කිරීම'],
          syllabusEn: ['Computational thinking', 'Visual or introductory coding', 'Simple projects'],
          syllabusSi: ['ගණක තාර්කිකය', 'දෘශ්‍ය හෝ ආරම්භක ක්‍රමලේඛනය', 'සරල ව්‍යාපෘති'],
          deliveryModes: ['PHYSICAL', 'ONLINE', 'HYBRID'],
          association: 'DP Education',
          isFeatured: true,
          enrollmentOpen: true,
        },
        {
          slug: 'ms-office-multimedia',
          titleEn: 'MS Office & Multimedia',
          titleSi: 'MS Office සහ බහුමාධ්‍ය පාඨමාලාව',
          category: 'Information Technology',
          shortDescriptionEn: 'Practical MS Office and multimedia skills for study and work.',
          shortDescriptionSi: 'අධ්‍යයනය සහ වැඩ සඳහා ප්‍රායෝගික MS Office සහ බහුමාධ්‍ය හැකියාවන්.',
          fullDescriptionEn: 'Learn practical document, spreadsheet, presentation and introductory multimedia workflows.',
          fullDescriptionSi: 'ලේඛන, පැතුරුම්පත්, නිරූපණ සහ ආරම්භක බහුමාධ්‍ය ක්‍රියාධාරණ ඉගෙනගන්න.',
          targetAudienceEn: 'Students, job seekers and adults developing practical digital skills',
          targetAudienceSi: 'සිසුන්, රැකියා සොයන්නන් සහ ප්‍රායෝගික ඩිජිටල් හැකියාවන් වර්ධනය කරන වැඩිහිටියන්',
          ageRange: null,
          entryRequirementsEn: null,
          entryRequirementsSi: null,
          durationTextEn: null,
          durationTextSi: null,
          objectivesEn: ['Create and format documents', 'Use spreadsheets for common tasks', 'Prepare presentations', 'Apply basic multimedia techniques'],
          objectivesSi: ['ලේඛන සෑදීම සහ හැඩගැස්වීම', 'පොදු කාර්යයන් සඳහා පැතුරුම්පත් භාවිතා කිරීම', 'නිරූපණ සකස් කිරීම', 'මූලික බහුමාධ්‍ය ක්‍රම භාවිතා කිරීම'],
          syllabusEn: ['Word processing', 'Spreadsheets', 'Presentations', 'Multimedia basics'],
          syllabusSi: ['වදන් සැකසීම', 'පැතුරුම්පත්', 'නිරූපණ', 'බහුමාධ්‍ය මූලිකාංග'],
          deliveryModes: ['PHYSICAL', 'ONLINE', 'HYBRID', 'RECORDED'],
          isFeatured: false,
          enrollmentOpen: true,
          recordedLessonsAvailable: true,
        },
      ];

      for (const item of courses) {
        const { objectivesEn, objectivesSi, syllabusEn, syllabusSi, deliveryModes, isFeatured, enrollmentOpen, examinationsAvailable, assignmentsAvailable, recordedLessonsAvailable, ...base } = item;
        const existing = await db.course.findUnique({ where: { slug: item.slug } });
        if (!existing) {
          await db.course.create({
            data: {
              ...base,
              isFeatured,
              enrollmentOpen,
              examinationsAvailable: examinationsAvailable ?? false,
              assignmentsAvailable: assignmentsAvailable ?? false,
              recordedLessonsAvailable: recordedLessonsAvailable ?? false,
              objectivesEn,
              objectivesSi,
              syllabusEn,
              syllabusSi,
              deliveryModes,
              status: 'PUBLISHED',
              isPublished: true,
            },
          });
        } else {
          await db.course.update({
            where: { id: existing.id },
            data: {
              titleEn: existing.slug === 'computer-basics' ? item.titleEn : existing.titleEn || item.titleEn,
              titleSi: existing.slug === 'computer-basics' ? item.titleSi : existing.titleSi || item.titleSi,
              category: existing.category || item.category,
              shortDescriptionEn: existing.shortDescriptionEn || item.shortDescriptionEn,
              shortDescriptionSi: existing.shortDescriptionSi || item.shortDescriptionSi,
              fullDescriptionEn: existing.fullDescriptionEn || item.fullDescriptionEn,
              fullDescriptionSi: existing.fullDescriptionSi || item.fullDescriptionSi,
              objectivesEn: existing.objectivesEn || objectivesEn,
              objectivesSi: existing.objectivesSi || objectivesSi,
              syllabusEn: existing.syllabusEn || syllabusEn,
              syllabusSi: existing.syllabusSi || syllabusSi,
              deliveryModes: existing.deliveryModes || deliveryModes,
              association: existing.association || item.association || null,
              targetAudienceEn: existing.targetAudienceEn || item.targetAudienceEn,
              targetAudienceSi: existing.targetAudienceSi || item.targetAudienceSi,
            },
          });
        }
      }

      const schoolIct = await db.course.findUniqueOrThrow({ where: { slug: 'school-ict' } });
      await db.course.update({
        where: { id: schoolIct.id },
        data: {
          subjectId: ict.id,
        },
      });
      for (const grade of schoolGrades) {
        await db.courseGrade.upsert({
          where: { courseId_gradeId: { courseId: schoolIct.id, gradeId: grade.id } },
          create: { courseId: schoolIct.id, gradeId: grade.id },
          update: {},
        });
      }

      await db.cmsPage.upsert({
        where: { slug: 'about' },
        update: {
          titleEn: 'About Sipsara Knowledge Hub',
          titleSi: 'Sipsara Knowledge Hub ගැන',
          bodyEn: 'Sipsara Knowledge Hub provides structured learning in information technology, English, school ICT and children’s coding. Our official programmes include Computer Basics with Basic Spoken English, Basic Spoken English, School ICT for Grades 6–11, the Little Coder Programme, and MS Office & Multimedia. Program content and class arrangements are managed by the institute and are published only after administrator review.',
          bodySi: 'Sipsara Knowledge Hub තොරතුරු තාක්ෂණය, ඉංග්‍රීසි, පාසල් ICT සහ ළමා ක්‍රමලේඛන ක්ෂේත්‍රවල සංවිධිත ඉගෙනුම් අවස්ථා ලබා දෙයි. නිල වැඩසටහන් වන්නේ මූලික පරිගණක සහ මූලික කථන ඉංග්‍රීසි පාඨමාලාව, මූලික කථන ඉංග්‍රීසි පාඨමාලාව, 6–11 ශ්‍රේණි සඳහා පාසල් ICT, කුඩා ක්‍රමලේඛකයන්ගේ පාඨමාලාව සහ MS Office සහ බහුමාධ්‍ය පාඨමාලාව ය.',
          isPublished: true,
        },
        create: {
          slug: 'about',
          titleEn: 'About Sipsara Knowledge Hub',
          titleSi: 'Sipsara Knowledge Hub ගැන',
          bodyEn: 'Sipsara Knowledge Hub provides structured learning in information technology, English, school ICT and children’s coding. Our official programmes include Computer Basics with Basic Spoken English, Basic Spoken English, School ICT for Grades 6–11, the Little Coder Programme, and MS Office & Multimedia. Program content and class arrangements are managed by the institute and are published only after administrator review.',
          bodySi: 'Sipsara Knowledge Hub තොරතුරු තාක්ෂණය, ඉංග්‍රීසි, පාසල් ICT සහ ළමා ක්‍රමලේඛන ක්ෂේත්‍රවල සංවිධිත ඉගෙනුම් අවස්ථා ලබා දෙයි. නිල වැඩසටහන් වන්නේ මූලික පරිගණක සහ මූලික කථන ඉංග්‍රීසි පාඨමාලාව, මූලික කථන ඉංග්‍රීසි පාඨමාලාව, 6–11 ශ්‍රේණි සඳහා පාසල් ICT, කුඩා ක්‍රමලේඛකයන්ගේ පාඨමාලාව සහ MS Office සහ බහුමාධ්‍ය පාඨමාලාව ය.',
          isPublished: true,
        },
      });
}

async function seedDev() {
  await db.gradingScheme.upsert({
    where: { name: 'Sri Lanka standard (example)' }, update: {},
    create: { name: 'Sri Lanka standard (example)', bands: [{ grade: 'A', min: 75 }, { grade: 'B', min: 65 }, { grade: 'C', min: 55 }, { grade: 'S', min: 35 }, { grade: 'W', min: 0 }] },
  });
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
  const start = new Date(); start.setUTCSeconds(0, 0);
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
  const superAdmin = await db.user.findUniqueOrThrow({ where: { email: 'superadmin@dev.skh.local' }, select: { id: true } });
  await seedDocumentTemplates(superAdmin.id);
  await db.documentSequence.upsert({ where: { key: 'STUDENT:2026' }, update: {}, create: { key: 'STUDENT:2026', value: 1 } });
  await db.enrollment.upsert({ where: { studentId_classId: { studentId: student.id, classId: cls.id } }, update: {}, create: { studentId: student.id, classId: cls.id } });
  const publicPages = [
    { slug: 'about', titleEn: 'About Sipsara Knowledge Hub', bodyEn: 'Sipsara Knowledge Hub helps school students learn with confidence through trusted physical, online and recorded classes.\n\nOur goal is simple: make clear learning support available to students and practical progress visible to families.' },
    { slug: 'faq', titleEn: 'Frequently Asked Questions', bodyEn: 'How do I register?\n\nChoose a class, select Register, and complete the student and guardian details. Our team reviews the application and contacts you with the next steps.\n\nDo you offer online classes?\n\nYes. Browse the Classes page to find currently published physical and online sessions.' },
    { slug: 'privacy', titleEn: 'Privacy Policy', bodyEn: 'We collect only the information needed to register students, deliver classes, manage attendance and communicate with families. Access is limited by role, and sensitive information is protected within the platform. Contact us if you need help with your personal information.' },
    { slug: 'terms', titleEn: 'Terms and Conditions', bodyEn: 'By using Sipsara Knowledge Hub, families agree to provide accurate registration information, follow class guidance and use learning materials responsibly. Class availability, schedules and fees are shown on the platform and may change when updated by the institute.' },
    { slug: 'refunds', titleEn: 'Refund Policy', bodyEn: 'Please contact the institute as soon as possible about a payment or enrolment concern. Refund eligibility depends on the class, payment status and the circumstances of the request. Our team will review each request and explain the available next step.' },
    { slug: 'safety', titleEn: 'Student Safety', bodyEn: 'Student wellbeing comes first. Staff should communicate respectfully, protect student information and report concerns through the institute. Parents can contact Sipsara using the phone, WhatsApp or address shown on this website.' },
  ];
  for (const page of publicPages) await db.cmsPage.upsert({ where: { slug: page.slug }, update: {}, create: { ...page, isPublished: true } });
  void sched;
  console.log('Demo fixtures ready.');
}

async function main() {
  const demo = process.argv.includes('--demo');
  if (demo && process.env.NODE_ENV === 'production') throw new Error('Demo seed is disabled in production');
  await seedRbac();
  await seedOfficialCatalogue();
  if (demo) await seedDev();
  else console.log('System roles and permissions seeded.');
}
main().then(() => db.$disconnect()).catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });
