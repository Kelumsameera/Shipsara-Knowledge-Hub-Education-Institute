-- Run through psql with ON_ERROR_STOP and a verified backup of local skh_dev.
-- Without apply=1 this exercises the actual deletes and rolls the transaction back.
\if :{?apply}
\else
\set apply 0
\endif
BEGIN ISOLATION LEVEL SERIALIZABLE;
SET LOCAL lock_timeout = '5s';
DO $$ BEGIN
  IF current_database() <> 'skh_dev' OR inet_server_port() <> 5433
     OR inet_server_addr() NOT IN ('127.0.0.1'::inet, '::1'::inet) THEN
    RAISE EXCEPTION 'Unexpected database target';
  END IF;
END $$;

CREATE TEMP TABLE fixture_student AS
SELECT DISTINCT s.id, s."userId"
FROM "Student" s
JOIN "StudentGuardian" sg ON sg."studentId" = s.id
JOIN "Guardian" g ON g.id = sg."guardianId"
WHERE s."photoKey" IS NULL AND (
  (s."studentNo" = 'SKH-2026-000001' AND s."fullNameEn" = 'Sample Student One' AND g."fullName" = 'Sample Parent')
  OR (s."fullNameEn" ~ '^Test Applicant [0-9]{13}$' AND s."dateOfBirth" = '2011-02-03' AND g."fullName" = 'Test Guardian')
  OR (s."fullNameEn" ~ '^Notify Test [0-9]{13}$' AND s."dateOfBirth" = '2012-01-01' AND g."fullName" = 'Notify Parent')
  OR (s."fullNameEn" ~ '^History Test [A-Z0-9]{5}$' AND s."dateOfBirth" = '2012-01-01' AND g."fullName" = 'History Parent')
  OR (s."fullNameEn" ~ '^Cert Test [A-Z0-9]{5}$' AND s."dateOfBirth" = '2011-05-05' AND g."fullName" = 'Cert Parent')
  OR (s."fullNameEn" ~ '^Manual Test [A-Z0-9]{5}$' AND s."dateOfBirth" = '2012-02-02' AND g."fullName" = 'Manual Parent')
  OR (s."fullNameEn" ~ '^Sched Student [A-Z0-9]{5}$' AND s."dateOfBirth" = '2012-03-03' AND g."fullName" = 'Sched Parent')
);

CREATE TEMP TABLE fixture_class_signature AS
SELECT c.id FROM "Class" c
WHERE (
  (c.code = 'G11-MATH-A' AND c."nameEn" = 'Grade 11 Mathematics')
  OR (c.code ~ '^P[123]-[A-Z0-9]{5}$' AND c."nameEn" = 'Physics ' || c.code
      AND EXISTS (SELECT 1 FROM "Subject" s WHERE s.id = c."subjectId" AND s.code = 'PHY' || right(c.code,5)))
  OR (c.code ~ '^SC[0ABC]-[A-Z0-9]{5}$' AND c."nameEn" = 'Sched ' || c.code)
  OR (c.code ~ '^(AS|AX|EX|NT|AH|SM|ZM)-[A-Z0-9]{5}$'
      AND c."nameEn" = CASE left(c.code,2)
        WHEN 'AS' THEN 'Assignment class ' WHEN 'AX' THEN 'Other class '
        WHEN 'EX' THEN 'Exam class ' WHEN 'NT' THEN 'Notify Class '
        WHEN 'AH' THEN 'History Class ' WHEN 'SM' THEN 'Manual Mark '
        WHEN 'ZM' THEN 'Online Maths ' END || right(c.code,5))
);
CREATE TEMP TABLE fixture_class AS
SELECT c.id FROM "Class" c
WHERE c.id IN (SELECT id FROM fixture_class_signature)
AND NOT EXISTS (SELECT 1 FROM "Enrollment" e WHERE e."classId" = c.id AND e."studentId" NOT IN (SELECT id FROM fixture_student))
AND NOT EXISTS (SELECT 1 FROM "ClassSession" cs JOIN "AttendanceEvent" a ON a."sessionId" = cs.id WHERE cs."classId" = c.id AND a."studentId" NOT IN (SELECT id FROM fixture_student))
AND NOT EXISTS (SELECT 1 FROM "ClassSession" cs JOIN "AttendanceSummary" a ON a."sessionId" = cs.id WHERE cs."classId" = c.id AND a."studentId" NOT IN (SELECT id FROM fixture_student))
AND NOT EXISTS (SELECT 1 FROM "Assignment" a JOIN "Submission" s ON s."assignmentId" = a.id WHERE a."classId" = c.id AND s."studentId" NOT IN (SELECT id FROM fixture_student))
AND NOT EXISTS (SELECT 1 FROM "Examination" e JOIN "ExamAttempt" a ON a."examinationId" = e.id WHERE e."classId" = c.id AND a."studentId" NOT IN (SELECT id FROM fixture_student))
AND NOT EXISTS (SELECT 1 FROM "Examination" e JOIN "ExamResult" r ON r."examinationId" = e.id WHERE e."classId" = c.id AND r."studentId" NOT IN (SELECT id FROM fixture_student))
AND NOT EXISTS (SELECT 1 FROM "LearningResource" l WHERE l."classId" = c.id);

CREATE TEMP TABLE fixture_guardian AS
SELECT g.id, g."userId" FROM "Guardian" g
WHERE EXISTS (SELECT 1 FROM "StudentGuardian" sg WHERE sg."guardianId" = g.id AND sg."studentId" IN (SELECT id FROM fixture_student))
  AND NOT EXISTS (SELECT 1 FROM "StudentGuardian" sg WHERE sg."guardianId" = g.id AND sg."studentId" NOT IN (SELECT id FROM fixture_student));

CREATE TEMP TABLE fixture_teacher AS
SELECT t.id, t."userId" FROM "Teacher" t JOIN "User" u ON u.id = t."userId"
WHERE t."photoKey" IS NULL
AND ((t."fullName" = 'Sample Teacher' AND u.email = 'teacher@dev.skh.local')
 OR (t."fullName" ~ '^Teacher [A-Z0-9]{5}$' AND u.email = 't' || lower(right(t."fullName",5)) || '@dev.skh.local')
 OR (t."fullName" ~ '^E2E Teacher [A-Z0-9]{5,8}$' AND u.email = 'e2e-teacher-' || lower(split_part(t."fullName",' ',3)) || '@dev.skh.local'))
AND NOT EXISTS (SELECT 1 FROM "ClassTeacher" ct WHERE ct."teacherId" = t.id AND ct."classId" NOT IN (SELECT id FROM fixture_class))
AND NOT EXISTS (SELECT 1 FROM "Course" c WHERE c."teacherId" = t.id AND NOT (c.slug ~ '^algebra-[a-z0-9]{8}$' AND c."titleEn" = 'Algebra basics'));

CREATE TEMP TABLE fixture_user AS
SELECT DISTINCT u.id FROM "User" u
WHERE u."photoKey" IS NULL
AND (u.id IN (SELECT "userId" FROM fixture_student UNION SELECT "userId" FROM fixture_guardian UNION SELECT "userId" FROM fixture_teacher)
  OR (u.email, u."displayName") IN (
    ('manager@dev.skh.local','Dev Branch Manager'), ('accountant@dev.skh.local','Dev Accountant'),
    ('reception@dev.skh.local','Dev Receptionist'), ('scanner@dev.skh.local','Dev Attendance Officer')))
AND NOT EXISTS (SELECT 1 FROM "UserRole" ur JOIN "Role" r ON r.id = ur."roleId" WHERE ur."userId" = u.id AND r.key = 'SUPER_ADMIN')
AND NOT EXISTS (SELECT 1 FROM "DocumentTemplate" d WHERE u.id IN (d."createdById",d."updatedById"))
AND NOT EXISTS (SELECT 1 FROM "DocumentAsset" a WHERE a."createdById" = u.id)
AND NOT EXISTS (SELECT 1 FROM "DocumentIssue" i WHERE i."issuedById" = u.id)
AND NOT EXISTS (SELECT 1 FROM "Staff" s WHERE s."userId" = u.id)
AND NOT EXISTS (SELECT 1 FROM "Student" s WHERE s."userId" = u.id AND s.id NOT IN (SELECT id FROM fixture_student))
AND NOT EXISTS (SELECT 1 FROM "Guardian" g WHERE g."userId" = u.id AND g.id NOT IN (SELECT id FROM fixture_guardian))
AND NOT EXISTS (SELECT 1 FROM "Teacher" t WHERE t."userId" = u.id AND t.id NOT IN (SELECT id FROM fixture_teacher))
AND NOT EXISTS (SELECT 1 FROM "AuditLog" a WHERE a."actorId" = u.id);

CREATE TEMP TABLE fixture_exam AS
SELECT id FROM "Examination" WHERE "classId" IN (SELECT id FROM fixture_class)
AND "titleEn" ~ '^(Quiz|Timed|Closed|Short|Term test) [A-Z0-9]{5}$';
CREATE TEMP TABLE fixture_question AS
SELECT q.id FROM "QuestionBank" q
WHERE q."imageKey" IS NULL AND EXISTS (
  SELECT 1 FROM "ExamQuestion" e WHERE e."questionId" = q.id AND e."examinationId" IN (SELECT id FROM fixture_exam))
AND NOT EXISTS (
  SELECT 1 FROM "ExamQuestion" e WHERE e."questionId" = q.id AND e."examinationId" NOT IN (SELECT id FROM fixture_exam));
CREATE TEMP TABLE fixture_course AS
SELECT c.id FROM "Course" c WHERE c.slug ~ '^algebra-[a-z0-9]{8}$' AND c."titleEn" = 'Algebra basics'
AND NOT EXISTS (SELECT 1 FROM "CourseSection" s JOIN "Lesson" l ON l."sectionId" = s.id
  JOIN "LessonProgress" p ON p."lessonId" = l.id WHERE s."courseId" = c.id AND p."studentId" NOT IN (SELECT id FROM fixture_student))
AND NOT EXISTS (SELECT 1 FROM "Certificate" cert WHERE cert."courseId" = c.id AND cert."studentId" NOT IN (SELECT id FROM fixture_student))
AND NOT EXISTS (SELECT 1 FROM "CourseSection" s JOIN "Lesson" l ON l."sectionId" = s.id
  JOIN "LearningResource" r ON r."lessonId" = l.id WHERE s."courseId" = c.id);
CREATE TEMP TABLE fixture_invoice AS SELECT id FROM "Invoice" WHERE "studentId" IN (SELECT id FROM fixture_student);
CREATE TEMP TABLE fixture_payment AS SELECT id FROM "Payment" WHERE "studentId" IN (SELECT id FROM fixture_student);
CREATE TEMP TABLE fixture_package AS
SELECT p.id, p.code FROM "CoursePackage" p
WHERE (
  (p.code ~ '^PK[A-Z0-9]{6}$' AND p."nameEn" = 'Monthly online access' AND p.price = 150000 AND p."durationDays" = 30)
  OR (p.code ~ '^ALG[A-Z0-9]{6}$' AND p."nameEn" = 'Algebra course' AND p.price = 100000 AND p."durationDays" = 90
      AND EXISTS (SELECT 1 FROM "CoursePackageItem" i WHERE i."packageId" = p.id AND i."courseId" IN (SELECT id FROM fixture_course)))
)
AND NOT EXISTS (SELECT 1 FROM "Subscription" s WHERE s."packageId" = p.id AND s."studentId" NOT IN (SELECT id FROM fixture_student))
AND NOT EXISTS (SELECT 1 FROM "CoursePackageItem" i WHERE i."packageId" = p.id AND i."courseId" NOT IN (SELECT id FROM fixture_course));

SELECT 'candidate totals' AS phase,
 (SELECT count(*) FROM fixture_student) AS students, (SELECT count(*) FROM fixture_class) AS classes,
 (SELECT count(*) FROM fixture_guardian) AS guardians, (SELECT count(*) FROM fixture_teacher) AS teachers,
 (SELECT count(*) FROM fixture_user) AS users, (SELECT count(*) FROM fixture_exam) AS exams,
 (SELECT count(*) FROM fixture_course) AS courses;

CREATE TEMP TABLE counts_before (name text, total bigint);
DO $$ DECLARE t record; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('INSERT INTO counts_before SELECT %L, count(*) FROM public.%I',t.tablename,t.tablename);
  END LOOP;
END $$;

DELETE FROM "OutboxEvent" WHERE payload->>'studentId' IN (SELECT id FROM fixture_student)
  OR payload->>'userId' IN (SELECT id FROM fixture_user);
DELETE FROM "AbsenceRequest" WHERE "studentId" IN (SELECT id FROM fixture_student);
DELETE FROM "AttendanceEvent" WHERE "studentId" IN (SELECT id FROM fixture_student);
DELETE FROM "AttendanceSummary" WHERE "studentId" IN (SELECT id FROM fixture_student);
DELETE FROM "Certificate" WHERE "studentId" IN (SELECT id FROM fixture_student);
DELETE FROM "ConsentRecord" WHERE "studentId" IN (SELECT id FROM fixture_student);
DELETE FROM "Enrollment" WHERE "studentId" IN (SELECT id FROM fixture_student);
DELETE FROM "ExamAttempt" WHERE "studentId" IN (SELECT id FROM fixture_student);
DELETE FROM "ExamResult" WHERE "studentId" IN (SELECT id FROM fixture_student);
DELETE FROM "LessonProgress" WHERE "studentId" IN (SELECT id FROM fixture_student);
DELETE FROM "Submission" WHERE "studentId" IN (SELECT id FROM fixture_student);
DELETE FROM "Subscription" WHERE "studentId" IN (SELECT id FROM fixture_student);
DELETE FROM "Refund" WHERE "paymentId" IN (SELECT id FROM fixture_payment);
DELETE FROM "PaymentAllocation" WHERE "paymentId" IN (SELECT id FROM fixture_payment) AND "invoiceId" IN (SELECT id FROM fixture_invoice);
DELETE FROM "Payment" WHERE id IN (SELECT id FROM fixture_payment);
DELETE FROM "Invoice" WHERE id IN (SELECT id FROM fixture_invoice);
DELETE FROM "Examination" WHERE id IN (SELECT id FROM fixture_exam);
DELETE FROM "QuestionBank" WHERE id IN (SELECT id FROM fixture_question);
DELETE FROM "Assignment" WHERE "classId" IN (SELECT id FROM fixture_class)
  AND "titleEn" ~ '^(Essay|Late) [A-Z0-9]{5}$';
DELETE FROM "ClassSession" WHERE "classId" IN (SELECT id FROM fixture_class);
DELETE FROM "Class" WHERE id IN (SELECT id FROM fixture_class);
WITH hidden AS (
  UPDATE "Class" SET "isPublic" = false, "updatedAt" = now()
  WHERE "isPublic" AND id IN (SELECT id FROM fixture_class_signature)
  RETURNING id
)
SELECT count(*) AS fixture_classes_removed_from_public_catalogue FROM hidden;
DELETE FROM "Course" WHERE id IN (SELECT id FROM fixture_course);
DELETE FROM "Discount" WHERE code IN (SELECT 'D' || code FROM fixture_package)
  AND "percentBp" = 1000 AND "maxUses" = 1;
DELETE FROM "CoursePackage" WHERE id IN (SELECT id FROM fixture_package);
DELETE FROM "Student" WHERE id IN (SELECT id FROM fixture_student);
DELETE FROM "Guardian" WHERE id IN (SELECT id FROM fixture_guardian);
DELETE FROM "Teacher" WHERE id IN (SELECT id FROM fixture_teacher);
WITH hidden AS (
  UPDATE "Teacher" t SET "isPublic" = false
  FROM "User" u WHERE u.id = t."userId" AND u.email = 'teacher@dev.skh.local'
    AND t."fullName" = 'Sample Teacher' AND t."isPublic"
  RETURNING t.id
)
SELECT count(*) AS sample_teachers_removed_from_public_catalogue FROM hidden;
DELETE FROM "User" WHERE id IN (SELECT id FROM fixture_user);
DELETE FROM "Classroom" r WHERE ((r.name ~ '^Room [A-Z0-9]{5}$' AND r.capacity = 25)
  OR (r.name ~ '^SCH-Room-[A-Z0-9]{5}$' AND r.capacity = 30))
  AND NOT EXISTS (SELECT 1 FROM "Schedule" s WHERE s."classroomId" = r.id)
  AND NOT EXISTS (SELECT 1 FROM "ClassSession" s WHERE s."classroomId" = r.id);
DELETE FROM "Subject" s WHERE s.code ~ '^PHY[A-Z0-9]{5}$' AND s."nameEn" = 'Physics'
  AND NOT EXISTS (SELECT 1 FROM "Class" c WHERE c."subjectId" = s.id)
  AND NOT EXISTS (SELECT 1 FROM "QuestionBank" q WHERE q."subjectId" = s.id);

CREATE TEMP TABLE cleanup_result (name text, removed bigint, remaining bigint);
DO $$ DECLARE t record; BEGIN
  FOR t IN SELECT * FROM counts_before LOOP
    EXECUTE format('INSERT INTO cleanup_result SELECT %L, %s - count(*), count(*) FROM public.%I',t.name,t.total,t.name);
  END LOOP;
END $$;
SELECT * FROM cleanup_result WHERE removed <> 0 OR remaining <> 0 ORDER BY name;
\if :apply
COMMIT;
\else
ROLLBACK;
\endif
