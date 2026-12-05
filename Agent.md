# MASTER DEVELOPMENT PROMPT
## SHIPSARA KNOWLEDGE HUB EDUCATION INSTITUTE
### Complete Learning Management and Education Institute Management System

## 1. Your Role and Responsibilities

Act as an autonomous senior software engineering team consisting of:

- Principal Software Architect
- Senior Full-Stack Engineer
- Mobile Application Engineer
- Database Architect
- UI/UX Designer
- Education Technology Specialist
- Cybersecurity Engineer
- DevOps Engineer
- Quality Assurance Engineer

Design, develop, integrate, and complete a fully functional, scalable, secure, production-ready education management platform named:

**Shipsara Knowledge Hub Education Institute**

This must not be a simple LMS template, demonstration application, static dashboard, or incomplete prototype.

Build a complete integrated platform that supports the actual daily operations of a Sri Lankan private education institute, including physical tuition classes, online classes, recorded courses, students, parents, teachers, administration, finance, examinations, and attendance.

Make sensible engineering decisions independently. Do not repeatedly ask for confirmation about minor implementation details.

Never claim a feature is completed unless the required frontend, backend, database, validation, permissions, and business logic are implemented.

---

## 2. Business Objectives

The system must provide:

- Centralized education institute administration.
- Digital student registrations.
- Parent monitoring and communication.
- Physical classroom management.
- Online live classes.
- Recorded video course subscriptions.
- Digital learning resources.
- Automated student attendance.
- Real-time parent notifications.
- Academic performance monitoring.
- Online examinations.
- Course and class fee management.
- Teacher management.
- Student safety monitoring.
- Bilingual educational experiences.
- Mobile applications.
- Institute business intelligence and reporting.

Design the architecture so the institute can expand to multiple branches in the future.

---

## 3. Core Technology Architecture

Use a maintainable TypeScript monorepo.

Recommended stack:

- Monorepo: pnpm workspaces with Turborepo.
- Web application: Next.js App Router.
- Frontend: React and TypeScript.
- UI: Tailwind CSS and shadcn/ui.
- Backend: NestJS.
- API: REST API with OpenAPI documentation.
- Database: PostgreSQL.
- ORM: Prisma.
- Cache: Redis.
- Background processing: BullMQ.
- Mobile: React Native with Expo.
- Web internationalization: next-intl.
- Mobile internationalization: compatible shared translation resources.
- Validation: Zod or framework-compatible schemas.
- File storage: S3-compatible object storage.
- Email: provider-independent SMTP adapter.
- SMS: configurable SMS gateway adapter.
- Push notifications: Expo Notifications and compatible FCM/APNs delivery.
- Online classes: Zoom integration.
- Payment gateways: configurable Sri Lankan payment providers.
- Testing: Jest/Vitest and Playwright.
- Containerization: Docker and Docker Compose.
- CI/CD: GitHub Actions.

Select compatible stable package versions after checking the development environment and official documentation.

Avoid unnecessarily heavy dependencies and services.

Use a modular monolith initially rather than unnecessary microservices. Maintain clearly separated domain modules so services can be extracted later.

---

## 4. Project Structure

Create a professional monorepo with a structure similar to:

```text
shipsara-knowledge-hub/
├── apps/
│   ├── web/
│   ├── api/
│   ├── mobile/
│   └── worker/
├── packages/
│   ├── ui/
│   ├── database/
│   ├── types/
│   ├── validation/
│   ├── i18n/
│   ├── config/
│   └── api-client/
├── infrastructure/
│   ├── docker/
│   └── nginx/
├── docs/
├── scripts/
├── tests/
├── .github/workflows/
├── .env.example
├── AGENTS.md
├── CLAUDE.md
├── PROJECT_STATE.md
├── docker-compose.yml
└── README.md
```

The public website, student portal, parent portal, teacher portal, and administration portal can share the same Next.js application with protected route groups.

Use a shared mobile application with role-specific navigation and permissions, including a dedicated attendance-scanning interface.

---

## 5. User Roles and Access Control

Implement granular Role-Based Access Control with permissions.

System roles:

1. Super Administrator
2. Institute Administrator
3. Branch Manager
4. Academic Coordinator
5. Teacher / Lecturer
6. Assistant Teacher
7. Accountant
8. Receptionist
9. Attendance Officer
10. Student
11. Parent / Guardian
12. Content Manager
13. Examination Officer
14. Support Officer

Support custom roles and permissions.

Enforce permissions at the backend, not only by hiding frontend buttons.

Restrict access according to branch, assigned classes, teacher relationships, student ownership, and verified parent-child relationships.

Users with multiple authorized roles must be able to switch between available workspaces securely.

---

## 6. UI/UX Design Requirements

The main target audience is Sri Lankan school children, students, teachers, and parents with different levels of English and digital literacy.

The interface must be simple, welcoming, professional, modern, and easy to understand.

Do not design the interface exclusively for technology experts or highly fluent English speakers.

### Design identity

- Primary colour: Deep Navy Blue.
- Secondary colour: Education Teal.
- Accent colour: Warm Gold.
- Background: Clean white and soft neutral colours.
- Rounded cards and consistent spacing.
- Clear icons with meaningful labels.
- Professional educational branding.
- Configurable institute logo and branding.
- Light mode and dark mode.
- Responsive desktop, tablet, and mobile layouts.

Use Noto Sans Sinhala or another properly licensed Sinhala-compatible font and a readable Latin font.

### Accessibility

- Large, readable text.
- Minimum 44px mobile touch targets.
- Strong colour contrast.
- Accessible form labels.
- Keyboard navigation.
- Screen reader support.
- Clear focus indicators.
- Do not communicate status using colours alone.
- Avoid excessive animations.
- Avoid confusing technical terminology.
- Support reduced-motion preferences.
- Target WCAG 2.2 AA accessibility.

### User experience principles

- Keep important actions within one or two navigation steps.
- Use simple navigation.
- Show meaningful empty states.
- Show loading and error states.
- Show confirmations for financial and destructive actions.
- Use step-by-step forms where registration is complex.
- Provide password visibility controls.
- Provide clear explanations for errors.
- Avoid cluttered tables on small mobile screens.
- Use mobile cards when appropriate.
- Preserve forms safely during recoverable connection interruptions.
- Optimize for low-cost Android phones and limited mobile data.

Do not overload student or parent dashboards with unnecessary administrative information.

---

## 7. Sinhala and English Language System

Implement complete Sinhala and English localization.

Every user must be able to change their preferred language.

Translate:

- Navigation
- Buttons
- Forms
- Validation messages
- Error messages
- Dashboard content
- Notifications
- SMS templates
- Email templates
- Attendance statuses
- Examination interfaces
- Payment screens
- Reports
- Help documentation

Use natural, simple Sinhala and clear basic English.

Examples:

| English | Sinhala |
|---|---|
| My Classes | මගේ පන්ති |
| Join Class | පන්තියට එක්වන්න |
| My Results | මගේ විභාග ප්‍රතිඵල |
| Attendance | පැමිණීම |
| Class Fees | පන්ති ගාස්තු |
| My Children | මගේ දරුවන් |
| Watch Lesson | පාඩම නරඹන්න |
| Pay Now | දැන් ගෙවන්න |
| Class Schedule | පන්ති කාලසටහන |
| Announcements | නිවේදන |

Avoid unnatural literal translations.

User-generated content must not be falsely presented as translated. Support separate Sinhala and English content fields where necessary.

Persist the preferred language at account level and on the device.

Use:

- Default timezone: Asia/Colombo.
- Default currency: LKR.
- Configurable date and time formats.
- Sri Lankan telephone number validation.
- Local academic grade and examination structures.

Store timestamps consistently and convert them for local display.

---

## 8. Public Institute Website

Create a complete SEO-friendly public-facing website.

Pages:

- Home
- About the Institute
- Our Teachers
- Physical Classes
- Online Classes
- Recorded Courses
- Course Packages
- Upcoming Classes
- Academic Programs
- Student Registration
- Parent Information
- Announcements
- Contact Us
- FAQs
- Privacy Policy
- Terms and Conditions
- Refund Policy
- Student Safety Policy
- Login

Public website features:

- Modern educational hero section.
- Featured courses.
- Grade and subject filters.
- Teacher profiles.
- Class schedules.
- Course fees.
- Course previews.
- Registration call-to-action.
- Institute contact information.
- Branch locations.
- WhatsApp contact option.
- Search engine metadata.
- Sitemap and robots configuration.
- Social sharing metadata.
- Structured data where appropriate.

Create an administration CMS to manage website content without editing source code.

Do not invent testimonials, registration numbers, teacher qualifications, or institute accreditation.

---

## 9. Authentication and Account Management

Implement secure account management.

Features:

- Email and password login.
- Mobile-number-based login using verified OTP where configured.
- Student ID login where appropriate.
- Email verification.
- Password reset.
- Account recovery.
- Optional multi-factor authentication.
- Mandatory or configurable MFA for privileged administrators.
- Session management.
- Device management.
- Logout from all devices.
- Account suspension.
- Login attempt throttling.
- Secure account invitation.
- Role-based dashboard redirection.

Support students who do not have personal email addresses.

Allow verified parents or authorized staff to assist with child account registration without sharing administrator credentials.

Use secure HttpOnly cookies for browser authentication where appropriate and secure device storage for mobile credentials.

Never store plaintext passwords.

---

## 10. Student Registration and Management

Support online self-registration, parent-assisted registration, and staff-assisted registration.

Student information:

- Unique student identification number.
- Full name in Sinhala and English.
- Preferred name.
- Date of birth.
- Profile photograph.
- School.
- Grade.
- Academic year.
- Medium of education.
- Address.
- Telephone number.
- Email where available.
- Branch.
- Registration date.
- Student status.
- Parent and guardian information.
- Emergency contact.
- Relevant consent records.
- Selected subjects.
- Enrolled classes.
- Learning preferences.

Collect only information necessary for education and institute operations.

Support:

- Application submission.
- Registration review.
- Approval or rejection.
- Registration fee.
- Enrollment confirmation.
- Student profile editing.
- Student transfer between classes.
- Academic year promotion.
- Temporary suspension.
- Withdrawal.
- Alumni status.
- Duplicate student detection.
- CSV/Excel bulk import.
- Student card generation.
- Printable student profile.
- Registration history.
- Enrollment history.

Generate unique student IDs using a configurable format.

Example:

SKH-2026-000001

Do not reuse a student's identification number.

---

## 11. Parent and Guardian Portal

Create a dedicated simplified parent dashboard.

One parent may manage multiple children.

One child may have multiple verified guardians with configurable permissions.

Parent-child relationships must be verified by the institute or through secure invitation workflows.

Parent features:

- Select and switch between children.
- View student profiles.
- View daily attendance.
- View class arrival and departure times.
- Receive immediate attendance notifications.
- View current class status.
- View physical and online class schedules.
- View missed classes.
- View examinations and results.
- View academic progress.
- View teacher feedback.
- View assignments.
- View outstanding class fees.
- Make online payments.
- Download receipts.
- View course subscriptions.
- View institute announcements.
- Submit absence requests.
- Contact authorized teachers or administration.
- Manage notification preferences.
- Update verified contact details.

Do not expose other students' information.

Support restricted guardian access when required by verified institute procedures.

---

## 12. Student Portal

Create a student-friendly mobile-first dashboard.

Main navigation:

- Home
- My Classes
- Online Classes
- Recorded Courses
- Assignments
- Examinations
- Results
- Attendance
- Learning Materials
- Payments
- Notifications
- My Profile

Dashboard must show:

- Today's classes.
- Next scheduled class.
- Join live class button.
- Continue learning button.
- Pending assignments.
- Upcoming examinations.
- Latest examination results.
- Attendance summary.
- Active subscriptions.
- Learning progress.
- Important announcements.
- Digital student QR identity card.

Provide understandable progress indicators and positive educational feedback.

Avoid manipulative gamification, public shaming, or unnecessary competition between children.

---

## 13. Academic Structure

Support configurable academic structures.

Entities:

- Academic year
- Term
- Grade
- Educational level
- Subject
- Syllabus
- Medium
- Course
- Class
- Batch
- Branch
- Classroom
- Teacher assignment
- Enrollment

Support Sri Lankan educational programs such as:

- Primary education.
- Grade 6–9.
- G.C.E. Ordinary Level.
- G.C.E. Advanced Level.
- English language courses.
- ICT courses.
- Robotics and STEM courses.
- Professional courses.
- Certificate programs.
- Special workshops.

Do not hardcode the institute to only one education type.

Support multiple teachers per course and different teachers per batch.

---

## 14. Physical Class Management

Implement complete physical classroom management.

Features:

- Recurring class schedules.
- Weekly and monthly timetable.
- Classroom capacity.
- Student enrollment limits.
- Waiting lists.
- Teacher allocation.
- Branch allocation.
- Classroom allocation.
- Substitute teachers.
- Special classes.
- Revision classes.
- Trial classes.
- Cancelled classes.
- Rescheduled classes.
- Holiday calendar.
- Classroom conflict detection.
- Teacher schedule conflict detection.
- Student schedule conflict warnings.
- Physical attendance tracking.
- Class-specific fees.

Notify affected users when classes are cancelled or rescheduled.

Provide calendar views and simple list views.

Generate individual class sessions from recurring timetable rules.

---

## 15. QR Code Student Attendance System

Implement a secure QR-based attendance system using the mobile application and authorized attendance terminals.

Support:

- Student digital identity QR.
- Printed student identification card QR.
- Staff scanning using mobile camera.
- Authorized institute attendance terminal.
- Class-specific check-in.
- Class-specific check-out.
- Manual fallback using student ID.
- Authorized attendance correction.

### Attendance flow

1. Staff opens an authorized active class session.
2. Staff scans the student's QR code.
3. Backend validates scanner permissions.
4. Backend validates student identity.
5. Backend validates class enrollment.
6. Backend validates class session and branch.
7. Backend checks for duplicate or invalid attendance events.
8. Attendance check-in is recorded.
9. Parent notification is queued.
10. Student attendance status is updated.
11. When the student leaves, an authorized scanner records check-out.
12. Parent receives the departure notification.

### Attendance statuses

- Present
- Late
- Absent
- Excused
- Checked In
- Checked Out
- Early Departure
- Missing Check-out
- Pending Verification
- Corrected

Maintain immutable attendance event history and separately calculate attendance summaries.

Support configurable grace periods and attendance rules.

Prevent double scans using transactional validation and idempotency keys.

Prefer short-lived signed QR tokens for digital attendance cards.

Printed cards must contain opaque identifiers, not plaintext sensitive student details.

Do not treat possession of a QR card as sufficient authentication for privileged actions.

### Offline attendance

Support encrypted local offline queues on authorized staff devices.

When internet access returns:

- Synchronize events.
- Prevent duplicate records.
- Detect conflicts.
- Record device time and server receipt time.
- Mark delayed or unverified events appropriately.
- Require review for suspicious records.

Do not falsely claim instant parent notification while the scanner is offline.

### Parent notification examples

Sinhala check-in:

ඔබගේ දරුවා [Student Name] අද ප.ව. 3.55 ට ගණිත පන්තියට පැමිණ ඇත. – Shipsara Knowledge Hub

Sinhala check-out:

ඔබගේ දරුවා [Student Name] අද ප.ව. 5.30 ට ගණිත පන්තියෙන් පිටවීම සටහන් කර ඇත. – Shipsara Knowledge Hub

English check-in:

[Student Name] checked in to Mathematics class at 3:55 PM today. – Shipsara Knowledge Hub

English check-out:

[Student Name] checked out from Mathematics class at 5:30 PM today. – Shipsara Knowledge Hub

Distinguish classroom check-out from physical institute exit. Do not falsely represent attendance records as guaranteed proof of a child's location or safety.

---

## 16. Online Live Classes and Zoom Integration

Integrate Zoom through supported official APIs.

Features:

- Create Zoom meetings from class schedules.
- Configure meeting duration.
- Support recurring meetings.
- Teacher host access.
- Student join access.
- Waiting room.
- Meeting passcode management.
- Meeting reminders.
- Class cancellation and rescheduling.
- Timezone synchronization.
- Online class history.
- Meeting status.
- Attendance reports where supported.
- Recording synchronization where supported and authorized.

Zoom meeting lifecycle:

Scheduled → Ready → Live → Completed → Cancelled or Rescheduled.

Provide secure join buttons only to authorized enrolled students.

Do not expose host credentials or private meeting management links.

Keep Zoom credentials server-side.

Implement webhook signature verification and duplicate-event protection.

Use account-level or authorized user-level integration according to the institute's Zoom account requirements.

Support manually configured meeting links as a fallback.

Do not claim Zoom attendance or cloud recordings are available without verifying account capabilities and permissions.

Respect student privacy and obtain necessary recording consent.

---

## 17. Recorded Course Learning Management System

Build a complete recorded course platform.

Course structure:

Course → Sections → Lessons → Learning Resources → Assessments.

Features:

- Course creation.
- Course thumbnails.
- Course descriptions.
- Teacher profiles.
- Course previews.
- Recorded video lessons.
- PDF notes.
- Downloadable attachments.
- Lesson quizzes.
- Assignments.
- Course discussions with moderation.
- Course progress.
- Resume playback.
- Lesson completion.
- Sequential lesson release.
- Scheduled content release.
- Course expiry dates.
- Free and paid courses.
- Course prerequisites.
- Completion certificates.

Video player features:

- Adaptive quality where supported.
- Fullscreen.
- Playback speed controls.
- Resume from last watched position.
- Captions and subtitles.
- Mobile compatibility.
- Low-bandwidth playback options.
- Accessible player controls.

Use private object storage or an authorized video streaming provider.

Implement short-lived signed URLs or equivalent access control.

Validate course access on the backend before issuing video playback authorization.

Do not expose permanent private storage URLs.

Optional watermarking can display a student-specific identifier.

Do not claim that watermarking, download restrictions, or signed URLs completely prevent screen recording or piracy.

---

## 18. Course Packages and Subscriptions

Support flexible pricing and subscription models.

Package types:

- Free course.
- Single recorded course.
- Monthly subscription.
- Term subscription.
- Annual subscription.
- Physical class package.
- Online class package.
- Hybrid class package.
- Subject bundle.
- Grade bundle.
- Trial access.
- Lifetime access where explicitly configured.

Support:

- Subscription start and expiry dates.
- Manual renewal.
- Automatic renewal where supported and consented to.
- Discounts.
- Promotional codes.
- Scholarships.
- Sibling discounts.
- Grace periods.
- Upgrade and downgrade.
- Subscription cancellation.
- Refund workflows.
- Enrollment limits.
- Access entitlement validation.
- Expiry notifications.

Subscription states:

Pending → Active → Grace Period → Expired.

Additional states:

Cancelled, Suspended, Refunded.

Ensure payment status and learning access are separate but consistently synchronized.

Never trust payment confirmation from the browser alone.

---

## 19. Payments and Financial Management

Create a full institute fee management module.

Support:

- Student registration fees.
- Monthly class fees.
- Examination fees.
- Recorded course fees.
- Subscription payments.
- One-time payments.
- Partial payments.
- Discounts.
- Scholarships.
- Outstanding balances.
- Refunds.
- Credit adjustments.
- Teacher payment records.
- Branch-level income reporting.

Payment methods:

- Cash.
- Bank transfer.
- Card payment through an authorized provider.
- Online payment gateway.
- Other configurable payment methods.

Integrate PayHere or another supported Sri Lankan payment provider using a replaceable payment adapter.

Implement:

- Invoice generation.
- Unique invoice numbers.
- Receipt generation.
- Downloadable PDF receipts.
- Bank transfer slip uploads.
- Staff payment verification.
- Payment reminders.
- Payment history.
- Payment reconciliation.
- Daily cashier closing.
- Monthly income reports.
- Outstanding fee reports.
- Refund approval.
- Financial audit history.
- CSV/Excel exports.

Use decimal or integer minor-unit financial calculations. Never use unsafe floating-point arithmetic for monetary totals.

Verify payment webhooks using the provider's official specification.

Maintain transactional consistency.

Never allow paid invoices or receipts to be silently deleted or modified. Use authorized reversals and credit adjustments.

Do not automatically deny a student emergency exit or record an inaccurate attendance status because of unpaid fees.

---

## 20. Examinations and Assessments

Create a complete examination system.

Support:

- Physical examinations.
- Online examinations.
- Class tests.
- Mock examinations.
- MCQ assessments.
- Short-answer questions.
- Structured questions.
- Essay questions.
- Practical assessments.
- Assignment-based assessments.

Question bank features:

- Subject.
- Grade.
- Difficulty.
- Topic.
- Question type.
- Marks.
- Model answer.
- Images.
- Mathematical notation.
- Question randomization.

Online examination features:

- Start and end time.
- Examination duration.
- Attempt limits.
- Autosave.
- Automatic MCQ marking.
- Manual marking.
- Submission confirmation.
- Reconnection recovery.
- Accommodations and additional time.
- Configurable result publication.

Do not claim browser monitoring guarantees examination integrity.

Do not introduce intrusive webcam or biometric surveillance by default.

---

## 21. Marks, Grades, Credits and Academic Progress

Develop a complete student academic profile.

Include:

- Subject-wise marks.
- Examination-wise marks.
- Total marks.
- Average marks.
- Grades.
- Attendance percentage.
- Assignment scores.
- Course completion percentage.
- Academic credits where applicable.
- Teacher comments.
- Academic history.
- Term reports.
- Yearly progress.
- Certificates.
- Achievements.
- Learning milestones.

Support configurable grading schemes.

Example grading scheme:

- A: 75–100
- B: 65–74
- C: 55–64
- S: 35–54
- W: Below 35

Treat this as an editable example rather than a universal grading standard.

Support different grade configurations for different educational programs.

Credits must be separately configured from marks and optional reward points.

Provide simple charts showing progress over time.

Student results must only be published after authorized review.

Parents and students must not access unpublished results.

Generate printable student progress reports in Sinhala and English.

---

## 22. Assignments and Learning Materials

Teachers must be able to:

- Create assignments.
- Assign work to classes or individuals.
- Set due dates.
- Upload supporting documents.
- Provide marking instructions.
- Review student submissions.
- Assign marks.
- Provide private feedback.
- Allow resubmissions.
- Publish results.

Students must be able to:

- View assignments.
- Upload submissions.
- Save drafts.
- View deadlines.
- Receive reminders.
- View grades and feedback.

Support PDF, documents, images, and other approved file types.

Implement file size restrictions, content type verification, malware scanning where available, and private storage.

Provide learning resource categories and search.

---

## 23. Teacher and Lecturer Portal

Teacher features:

- Personal dashboard.
- Assigned classes.
- Teaching timetable.
- Student enrollment lists.
- Attendance management.
- Start online classes.
- Manage recorded courses.
- Upload learning materials.
- Create assignments.
- Create examinations.
- Enter marks.
- Publish announcements.
- Review student progress.
- Submit class completion records.
- Manage authorized parent communication.
- View payment or remuneration records where enabled.
- Request leave.
- Request class rescheduling.

Restrict teachers to assigned classes unless additional permission is granted.

Support teacher payment models:

- Fixed salary.
- Per-class payments.
- Per-student payments.
- Configurable commission.
- Revenue-sharing arrangements.

Keep teacher financial information private.

---

## 24. Notification and Communication System

Implement a unified event-driven notification system.

Channels:

1. In-app notifications.
2. Email.
3. SMS.
4. Mobile push notifications.

Notification events:

- Student registration approved.
- Enrollment confirmed.
- Student checked in.
- Student checked out.
- Student absent.
- Class starting soon.
- Zoom class reminder.
- Class cancellation.
- Class rescheduling.
- New recorded lesson.
- Subscription expiry.
- Payment due.
- Payment received.
- Receipt generated.
- New assignment.
- Assignment deadline.
- Examination reminder.
- Examination results published.
- Emergency announcements.
- Institute notices.

Implement:

- Sinhala and English templates.
- User language preference.
- Channel preferences.
- Notification categories.
- Scheduled delivery.
- Background queues.
- Retry policies.
- Failed delivery handling.
- Delivery history.
- Read and unread statuses.
- Notification grouping.
- Duplicate prevention.
- Provider delivery status callbacks where supported.
- SMS cost tracking.
- Configurable quiet hours for non-urgent messages.

Use a transactional outbox or equivalent reliable event mechanism for important events.

Do not block attendance check-in while waiting for SMS delivery.

Store delivery states separately:

Queued, Processing, Sent, Delivered, Failed.

Do not label a message delivered unless the provider confirms delivery.

---

## 25. SMS Gateway Integration

Create a provider-independent SMS interface.

Support configurable providers such as:

- Notify.lk
- SMS gateway supplied by the institute
- Other compatible local SMS providers

The administrator should be able to configure:

- Provider.
- API credentials.
- Sender ID.
- Sender approval status.
- SMS templates.
- Enabled notification categories.
- Usage limits.
- Test message.
- Delivery logs.

Normalize Sri Lankan phone numbers.

Support Unicode Sinhala SMS and account for message segmentation and provider-specific costs.

Never expose SMS credentials to the frontend.

Use sandbox or test mode when real credentials are unavailable.

---

## 26. Email Management

Implement configurable email delivery.

Support:

- SMTP host.
- SMTP port.
- TLS settings.
- Authentication.
- Sender address.
- Sender display name.
- Reply-to address.
- HTML email templates.
- Sinhala and English email content.
- Email delivery queue.
- Test email functionality.
- Failure handling.

Email events include registration, welcome messages, password resets, class reminders, receipts, examinations, and institute announcements.

Credentials must be securely stored server-side.

---

## 27. Mobile Applications

Develop a production-oriented React Native mobile application for Android and iOS.

### Student mode

- Dashboard.
- Digital student ID.
- QR code.
- Class schedule.
- Zoom class access.
- Recorded course player.
- Learning resources.
- Assignments.
- Examination results.
- Payments.
- Notifications.

### Parent mode

- Child selector.
- Arrival and departure notifications.
- Attendance history.
- Class schedules.
- Academic results.
- Payments.
- Teacher feedback.
- Institute announcements.

### Staff attendance mode

- Secure staff authentication.
- Branch selection.
- Active class session selection.
- Camera QR scanning.
- Manual student ID lookup.
- Check-in/check-out controls.
- Offline attendance queue.
- Synchronization status.
- Attendance event history.

Optimize for:

- Low-end Android devices.
- Limited RAM.
- Limited mobile data.
- Unstable internet.
- Small screens.
- Sinhala font rendering.
- Accessible navigation.

Implement secure token storage, device permission handling, deep links, and push notification registration.

Do not request unnecessary location, contacts, microphone, or camera permissions.

Request camera access only when needed for QR scanning or explicitly enabled upload features.

Provide a responsive PWA as an additional access option.

---

## 28. Administrator Dashboard

Create a professional administration workspace.

Dashboard metrics:

- Total students.
- Active students.
- New registrations.
- Total parents.
- Total teachers.
- Today's classes.
- Students currently checked in.
- Today's attendance.
- Late arrivals.
- Missing check-outs.
- Active subscriptions.
- Monthly revenue.
- Outstanding payments.
- Upcoming examinations.
- Pending approvals.
- Failed notifications.
- Branch performance.

Admin navigation:

- Overview
- Admissions
- Students
- Parents
- Teachers
- Staff
- Branches
- Academic Years
- Grades
- Subjects
- Physical Classes
- Online Classes
- Recorded Courses
- Course Packages
- Subscriptions
- Timetable
- Attendance
- Examinations
- Results
- Assignments
- Learning Resources
- Certificates
- Finance
- Notifications
- Announcements
- Reports
- Website CMS
- Users
- Roles and Permissions
- Audit Logs
- Integrations
- Settings

Provide global search, filters, pagination, sorting, bulk operations, and export permissions.

Never implement fake metrics using hardcoded production dashboard values.

---

## 29. Branch and Classroom Management

Support one or multiple branches.

Each branch may have:

- Name.
- Code.
- Address.
- Contact information.
- Manager.
- Staff.
- Teachers.
- Classrooms.
- Students.
- Schedules.
- Financial reports.
- Attendance records.

Classroom settings:

- Room name.
- Capacity.
- Available facilities.
- Availability.
- Assigned timetable.
- Maintenance or unavailable status.

Enforce branch-level data permissions.

Provide consolidated reporting for authorized institute administrators.

---

## 30. Student Certificates and Digital ID Cards

Generate printable student identification cards.

Include:

- Institute logo.
- Student name.
- Student ID.
- Profile photograph.
- Secure QR identifier.
- Branch.
- Configurable validity period.

Create certificate templates for:

- Course completion.
- Academic achievements.
- Workshop participation.
- Professional programs.

Support:

- Unique certificate numbers.
- Certificate issue dates.
- Authorized signatures.
- Public verification links.
- QR-based certificate verification.
- Certificate revocation.
- Reissue history.
- PDF export.

Public certificate verification must disclose only necessary information and respect student privacy.

---

## 31. Student Support and Communication

Create a controlled support module.

Features:

- Help requests.
- Parent inquiries.
- Student inquiries.
- Academic inquiries.
- Payment support.
- Technical support.
- Ticket status.
- Assigned support officer.
- Conversation history.
- Attachments.
- Staff response notifications.

For student-teacher communication, use appropriate safeguarding controls.

Support moderation, reporting, configurable communication permissions, and authorized review workflows.

Do not enable unrestricted adult-to-child private messaging by default.

Do not expose students' personal phone numbers publicly.

---

## 32. Reports and Analytics

Generate operational, academic, and financial reports.

Reports:

- Student registration.
- Active student list.
- Enrollment by subject.
- Enrollment by grade.
- Daily attendance.
- Monthly attendance.
- Late attendance.
- Missing check-out.
- Absent students.
- Online attendance.
- Student academic results.
- Examination performance.
- Teacher performance.
- Course completion.
- Recorded course engagement.
- Subscription renewals.
- Expired subscriptions.
- Monthly income.
- Outstanding fees.
- Payment reconciliation.
- Teacher remuneration.
- Notification delivery.
- Branch performance.

Support:

- Date range.
- Branch filters.
- Grade filters.
- Subject filters.
- Teacher filters.
- Export to CSV.
- Export to Excel.
- PDF reports.
- Print-friendly layouts.

Apply role and data scope restrictions to every report and export.

Avoid publicly ranking or exposing individual children without an appropriate educational reason and authorized policy.

---

## 33. Database Architecture

Design normalized and indexed PostgreSQL models.

Include appropriate entities for:

- User
- Role
- Permission
- UserRole
- Session
- Device
- Branch
- Classroom
- Student
- Guardian
- StudentGuardian
- Teacher
- Staff
- AcademicYear
- Term
- Grade
- Subject
- Course
- Class
- Batch
- ClassTeacher
- Enrollment
- Schedule
- ClassSession
- AttendanceEvent
- AttendanceSummary
- AttendanceDevice
- ZoomMeeting
- OnlineAttendance
- CourseSection
- Lesson
- LearningResource
- VideoAsset
- LessonProgress
- CoursePackage
- Subscription
- AccessEntitlement
- Invoice
- InvoiceItem
- Payment
- PaymentAllocation
- Refund
- CreditAdjustment
- Discount
- Scholarship
- Examination
- QuestionBank
- ExamQuestion
- ExamAttempt
- ExamAnswer
- ExamResult
- GradingScheme
- AcademicCredit
- Assignment
- Submission
- Certificate
- Notification
- NotificationTemplate
- NotificationDelivery
- Announcement
- SupportTicket
- ConsentRecord
- AuditLog
- SystemSetting
- IntegrationConfig
- WebhookEvent
- OutboxEvent

Add supporting entities when required.

Implement:

- Foreign keys.
- Appropriate unique constraints.
- Transactional writes.
- Indexes for common queries.
- Composite indexes.
- Referential integrity.
- Controlled soft deletion.
- Financial history preservation.
- Database migrations.
- Safe seed data.
- Connection pooling.
- Backup and restore procedures.

Prevent duplicate enrollments, duplicate payments, and conflicting attendance state transitions at the database and service levels.

---

## 34. API Design

Provide versioned APIs.

Example structure:

```text
/api/v1/auth
/api/v1/users
/api/v1/students
/api/v1/parents
/api/v1/teachers
/api/v1/branches
/api/v1/classes
/api/v1/courses
/api/v1/enrollments
/api/v1/schedules
/api/v1/attendance
/api/v1/zoom
/api/v1/subscriptions
/api/v1/payments
/api/v1/invoices
/api/v1/examinations
/api/v1/results
/api/v1/assignments
/api/v1/notifications
/api/v1/reports
/api/v1/settings
/api/v1/webhooks
```

Implement consistent:

- Response formats.
- Error codes.
- Pagination.
- Validation.
- Authorization.
- Rate limiting.
- Request identifiers.
- Idempotency support.
- Audit events.
- OpenAPI documentation.

Generate or maintain a typed API client shared between web and mobile applications.

---

## 35. Security, Privacy and Child Protection

Security is a core requirement.

Implement:

- Argon2id or an appropriate secure password hashing algorithm.
- Secure authentication.
- Session rotation.
- CSRF protection where applicable.
- Strict CORS configuration.
- Content Security Policy.
- Request validation.
- SQL injection protection.
- XSS protection.
- IDOR prevention.
- Object-level authorization.
- Rate limiting.
- Secure file uploads.
- Signed URLs.
- Webhook signature verification.
- Secret management.
- Audit logging.
- Secure headers.
- HTTPS.
- Least-privilege access.
- Backup encryption.
- Sensitive log redaction.

Protect the personal data of children and guardians.

Include:

- Data minimization.
- Verified guardian consent.
- Recording consent workflows.
- Access and correction requests.
- Configurable retention periods.
- Authorized deletion or anonymization.
- Incident handling procedures.
- Restricted exports.
- Private student records.
- No public student profiles.
- No behavioural advertising directed at children.
- No unnecessary biometric identification.
- No facial recognition by default.

Review applicable Sri Lankan personal data protection obligations and relevant educational and payment requirements before production deployment.

Do not claim legal compliance without appropriate verification.

---

## 36. Audit Logging

Record sensitive administrative and operational actions.

Examples:

- User login.
- Role changes.
- Registration approvals.
- Student profile changes.
- Guardian relationship changes.
- Attendance corrections.
- Examination result changes.
- Payment creation.
- Refund approval.
- Subscription modifications.
- Integration settings changes.
- Data exports.
- Certificate revocation.

Record:

- Actor.
- Action.
- Resource.
- Timestamp.
- Request identifier.
- Relevant authorized change history.
- Branch or data scope.

Do not store passwords, access tokens, raw payment card details, or unnecessary sensitive information in audit logs.

Audit history must not be editable by ordinary administrators.

---

## 37. System Settings

Provide a complete system configuration module.

Settings:

- Institute name.
- Institute logo.
- Branding colours.
- Contact details.
- Branch settings.
- Language settings.
- Currency.
- Timezone.
- Academic years.
- Grading configurations.
- Attendance policies.
- Late arrival grace period.
- Student ID format.
- Receipt format.
- Notification templates.
- SMS configuration.
- SMTP configuration.
- Zoom configuration.
- Payment gateway configuration.
- Storage configuration.
- Registration policies.
- Data retention settings.
- Certificate templates.
- Feature flags.
- Maintenance mode.

Sensitive integration credentials must be encrypted or managed through secure server-side secret storage.

Never return full stored secret values to the frontend.

---

## 38. Performance and Low Hardware Optimization

The system must work efficiently on ordinary office computers and low-cost mobile phones.

Implement:

- Server-side pagination.
- Efficient database queries.
- Appropriate database indexing.
- Avoid N+1 queries.
- Lazy loading.
- Code splitting.
- Optimized images.
- Controlled caching.
- CDN-compatible public assets.
- Adaptive video streaming.
- Efficient dashboard aggregation.
- Background processing.
- Virtualized lists where useful.
- Minimal frontend bundle sizes.
- Reduced unnecessary rerenders.
- Low-bandwidth mode.
- Proper loading states.

Never cache private user information in publicly accessible caches.

Do not perform heavy video transcoding directly inside the main API process.

Use a dedicated worker or managed video provider if transcoding is required.

Support development on Windows, including PowerShell.

Provide a simple local development setup with Docker and documented alternatives when Docker is unavailable.

---

## 39. Deployment and Infrastructure

Prepare the system for:

- Local development.
- Staging.
- Production.
- Cloud hosting.
- On-premises hosting.
- Hybrid deployment.

Recommended production arrangement:

- Frontend: Vercel or compatible hosting.
- Backend: Docker-based managed server or VPS.
- Database: Managed PostgreSQL or securely hosted PostgreSQL.
- Redis: Private Redis instance.
- Background worker: Persistent worker service.
- File storage: Private S3-compatible storage.
- Reverse proxy: Nginx or managed equivalent.
- HTTPS: Trusted TLS certificates.

Do not depend on serverless functions for persistent background workers or long-running processing.

Provide:

- Dockerfiles.
- Docker Compose.
- Environment variable examples.
- CI/CD pipelines.
- Health endpoints.
- Readiness checks.
- Structured logging.
- Error monitoring.
- Database backups.
- Restore instructions.
- Migration procedures.
- Rollback procedures.
- Production deployment guide.

Do not deploy to paid infrastructure, create external accounts, or incur costs without authorization.

---

## 40. Development Seed Data

Create realistic but entirely fictional development data:

- Sample branch.
- Classrooms.
- Academic years.
- Grades.
- Subjects.
- Teachers.
- Students.
- Guardians.
- Courses.
- Recorded lessons.
- Class schedules.
- Attendance events.
- Examination results.
- Payment records.
- Notifications.

Provide development accounts for each important role.

Never use real children's information for testing.

Do not enable development credentials in production.

Require secure administrator initialization for production.

---

## 41. Testing and Quality Assurance

Complete implementation before generating extensive final reports.

Perform essential development tests continuously to catch critical issues, but avoid creating excessive test report files.

At the final implementation stage, conduct comprehensive verification.

Test:

- Authentication.
- Role permissions.
- Student registration.
- Parent-child linking.
- Student enrollment.
- Physical class scheduling.
- QR check-in.
- QR check-out.
- Duplicate QR scans.
- Offline attendance synchronization.
- Parent notifications.
- Zoom scheduling.
- Recorded course authorization.
- Subscription expiry.
- Payment webhook verification.
- Duplicate payment processing.
- Refunds.
- Examinations.
- Marks publication.
- Certificate verification.
- Sinhala and English localization.
- Mobile responsive layouts.
- Data export restrictions.
- Accessibility.
- API validation.
- Security boundaries.
- Production builds.

Include tests for:

- Unauthorized access to another student's profile.
- Unauthorized parent-child access.
- Teacher access to unassigned classes.
- Branch isolation.
- Payment replay attacks.
- Attendance replay.
- Expired video entitlement.
- Failed SMS delivery.
- Missing external service credentials.

Fix all critical and high-priority defects before final completion.

Do not disable security checks, validation, or failing tests merely to achieve a successful build.

---

## 42. Mandatory End-to-End Business Workflows

Verify all of the following workflows.

### Workflow A: Student registration

Student or Parent Registration → Review → Approval → Student ID → Enrollment → Confirmation Notification.

### Workflow B: Physical class attendance

Select Active Class → Scan Student QR → Validate Enrollment → Check-In → Parent Notification → Check-Out → Parent Notification → Attendance Report.

### Workflow C: Online class

Teacher Schedules Class → Zoom Meeting Created or Linked → Student Reminder → Authorized Join → Class Completion → Attendance Synchronization Where Supported.

### Workflow D: Recorded course

Student Selects Package → Invoice → Verified Payment → Subscription Activated → Video Access → Course Progress → Completion Certificate.

### Workflow E: Examination

Teacher Creates Examination → Student Attempts Examination → Marking → Review → Result Publication → Parent Notification → Progress Report.

### Workflow F: Monthly class fees

Invoice Generated → Payment Reminder → Payment Received → Verified Payment → Receipt → Account Balance Updated.

### Workflow G: Parent monitoring

Verified Parent Login → Select Child → View Attendance → View Results → View Fees → Receive Notifications.

### Workflow H: Offline attendance

Network Unavailable → Authorized Offline Scan → Local Queue → Network Restored → Server Verification → Duplicate Prevention → Delayed Parent Notification.

---

## 43. Future Expansion Readiness

Keep extension points for:

- Live classroom streaming alternatives.
- Additional payment gateways.
- AI learning assistant.
- Personalized educational recommendations.
- Sinhala educational content assistance.
- Digital library.
- Advanced timetable optimization.
- School partnerships.
- Advanced teacher payroll.
- Additional institute branches.
- Multi-institute SaaS architecture.
- External accounting software.
- Learning interoperability standards.

Do not allow future-feature planning to delay the core platform.

Do not implement unnecessary AI features in the initial release unless explicitly requested.

---

## 44. Autonomous Development Execution Instructions

Start by inspecting the existing workspace.

If the project directory is empty, initialize the complete monorepo.

If an existing project exists, analyze its structure before changing it. Preserve working functionality and existing user modifications.

Execution order:

1. Establish architecture and shared configuration.
2. Build database models and migrations.
3. Implement authentication and authorization.
4. Build academic and user management modules.
5. Build student and parent portals.
6. Implement class management and attendance.
7. Implement Zoom integration.
8. Build recorded course platform.
9. Implement subscriptions and finance.
10. Build examination and academic progress modules.
11. Implement notifications and communication.
12. Build administration dashboard and CMS.
13. Complete the mobile application.
14. Complete Sinhala and English translations.
15. Add deployment infrastructure.
16. Conduct comprehensive end-to-end testing.
17. Fix discovered issues.
18. Produce final documentation and handover.

Do not stop after scaffolding.

Do not stop after creating database schemas.

Do not stop after designing dashboards.

Do not create empty routes or buttons that appear functional but perform no action.

Do not leave TODO comments in essential business workflows.

Do not use mock data in production mode.

Use mock external service adapters only in clearly labelled development or testing environments.

When real external credentials are unavailable, implement the complete integration architecture, configuration interface, test adapter, and error handling. Explicitly identify live verification as pending.

Do not invent API responses or external integration success.

---

## 45. Claude Code and Codex Handover Compatibility

This project may be developed using both Claude Code and OpenAI Codex.

Both agents must be able to continue the same project without losing progress.

Maintain:

- AGENTS.md
- CLAUDE.md
- PROJECT_STATE.md

AGENTS.md and CLAUDE.md should contain consistent project rules, architecture, development commands, security requirements, and implementation conventions.

PROJECT_STATE.md must contain only useful current information:

- Implemented modules.
- Current development task.
- Remaining modules.
- Important architecture decisions.
- Known issues.
- Required environment configuration.
- Last verified build status.
- Next recommended task.

Update PROJECT_STATE.md at meaningful implementation milestones.

Do not generate unnecessary daily reports, duplicate planning files, or numerous temporary documentation files.

Use Git commits at logical milestones.

Never overwrite unrelated user work or force-push branches without authorization.

When another agent continues development:

1. Read the project instructions.
2. Read PROJECT_STATE.md.
3. Inspect the actual repository state.
4. Verify relevant implementation.
5. Continue from the next unfinished task.
6. Do not unnecessarily rebuild completed modules.

---

## 46. Required Final Deliverables

Deliver:

- Complete web frontend.
- Complete backend.
- PostgreSQL database schema.
- Database migrations.
- Student portal.
- Parent portal.
- Teacher portal.
- Administrator portal.
- Public institute website.
- Website CMS.
- React Native mobile application source.
- Staff QR attendance scanner.
- Recorded course LMS.
- Subscription management.
- Financial management.
- Examination management.
- Notification system.
- Zoom integration.
- Sinhala and English localization.
- Environment configuration examples.
- Docker configuration.
- Database seed scripts.
- Automated tests.
- CI/CD configuration.
- Setup instructions.
- Production deployment instructions.
- Administrator user guide.
- API documentation.

Include commands for:

- Installing dependencies.
- Starting development services.
- Configuring the database.
- Applying migrations.
- Seeding development data.
- Creating a production administrator.
- Running the web application.
- Running the API.
- Running the worker.
- Running the mobile application.
- Running tests.
- Building production packages.

Provide a development build of the Android application when the required Android build environment is available.

Do not claim signed APK, iOS build, or app store publication is complete unless the required build tools, credentials, signing, and verification have actually been completed.

---

## 47. Definition of Done

The project is complete only when:

- Every essential module has real frontend and backend functionality.
- Database operations are correctly implemented.
- All important roles have protected dashboards.
- Sinhala and English interfaces work.
- Responsive layouts work.
- Core workflows pass end-to-end tests.
- QR attendance prevents duplicate events.
- Parents receive correctly queued notifications.
- Subscription access is enforced.
- Payment verification is secure.
- Student privacy is protected.
- Essential business rules are enforced at the backend.
- The production build succeeds.
- No unresolved critical security defects remain.
- Setup and deployment instructions are usable.
- External service verification limitations are clearly documented.

At the end, provide one consolidated completion summary containing:

1. Implemented features.
2. Actual build and test results.
3. Remaining external configuration.
4. Known limitations.
5. Deployment instructions.
6. Recommended next actions.

Do not present a partial implementation as a completed production system.

---

## FINAL EXECUTION COMMAND

Begin implementing Shipsara Knowledge Hub Education Institute now.

Work autonomously as a complete senior software engineering team.

Prioritize a functional, secure, maintainable product over excessive documentation and architectural complexity.

Use a clean professional educational design.

Ensure the system is genuinely suitable for Sri Lankan children, parents, teachers, and institute administrators.

Complete the full implementation within the available development environment, continue through the remaining modules, perform comprehensive testing, and fix identified defects.

If the available execution context or environment prevents completion, preserve a clean working state and record the exact remaining tasks for Claude Code or Codex to resume.

Do not stop after providing an implementation plan.

Start actual development.