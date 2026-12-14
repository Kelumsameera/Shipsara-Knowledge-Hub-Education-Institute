# Audit report · 15 December 2026

> **සිංහල සාරාංශය:** කේතය පරීක්ෂා කර ගැටලු 71ක් හඳුනා ගත්තා. 68ක් නිවැරදි කළා. ඉතිරි 3 පහත සඳහන්. Production දත්ත වෙනස් කර නැහැ.

The audit read the API, worker, website, portals, mobile app and database schema, and checked each finding in the code before it was listed. No production data was read or changed.

Priority: P0 loses data or stops a main task, P1 wrong result or access, P2 fault with a limited effect, P3 minor. Found: 1 P0, 10 P1, 43 P2, 17 P3. Test evidence is in [TEST_REPORT.md](TEST_REPORT.md).

## Findings

| Priority | ID | Finding | Status |
|---|---|---|---|
| P0 | WEB-1 | Exam auto-submit overwrites the answer being typed with a blank or old value | Fixed |
| P1 | ACAD-01 | Assistant teachers without a Teacher row see every class's attendance | Fixed |
| P1 | ACAD-10 | Changing a weekly time brings back cancelled classes and duplicates kept sessions | Fixed |
| P1 | REV-01 | Re-marking during REVIEW withdraws approval, but re-approval publishes the old marks | Fixed |
| P1 | REV-03 | Refunding an overpayment takes money off the paid invoice and revokes access | Fixed |
| P1 | W1 | Deleting a grade, classroom or academic year wipes that field from every linked student, class, schedule and past session | Fixed |
| P1 | WEB-2 | Submitting an exam while offline discards unsent answers and looks successful | Fixed |
| P1 | WEB-3 | Support messages and resource uploads report failure after succeeding, so users send duplicates | Fixed |
| P1 | WEB-4 | Rejected offline attendance scans are deleted and the scanner says "All scans sent." | Fixed |
| P1 | WEB-5 | Packages made in the admin screen cannot include courses, and inactive ones disappear | Fixed |
| P1 | WEB-6 | Academic coordinators cannot create a class, and Classrooms is a blank page for them | Fixed |
| P2 | ACAD-02 | Any teacher can read institute-wide dashboard data and student names | Fixed |
| P2 | ACAD-03 | Closing a session overwrites corrections, sends false absence alerts, and a second close fails | Fixed |
| P2 | ACAD-06 | A teacher can create exams on another teacher's course | Fixed |
| P2 | ACAD-07 | Results can be computed and published while the exam is still running | Fixed |
| P2 | ACAD-09 | Late arrivals lose their LATE status after check-out or close | Fixed |
| P2 | ACAD-11 | Assignment results cannot be published a second time | Fixed |
| P2 | ACAD-12 | The QR printed on certificate PDFs holds a relative path and cannot be scanned to verify | Fixed |
| P2 | REV-02 | Refunding a subscription that was cancelled first leaves course access open | Fixed |
| P2 | REV-04 | Turning on two-step verification, or signing out one device, later signs out the current device too | Fixed |
| P2 | REV-05 | Registration form offers classes from every branch, but the API now rejects classes outside the chosen branch | Fixed |
| P2 | REV-06 | Lockout counter can be bypassed with parallel MFA or password guesses | Fixed |
| P2 | REV-07 | Losing the authenticator locks the user out permanently, with no recovery path | Fixed |
| P2 | REV-08 | Mobile scanner records the same QR on every camera callback and can push other students' offline scans out of the queue | Fixed |
| P2 | REV-09 | Mobile Payments screen shows amounts 100 times too large | Fixed |
| P2 | W10 | Notify.lk rate limiting is treated as a permanent failure, so messages are dropped without a retry | Fixed |
| P2 | W11 | Database backups only happen when a super admin presses a button, and a disk write error can crash the API | Open: needs object storage and a schedule |
| P2 | W2 | Announcement fan-out runs in one 30-second transaction, so a large audience times out on every attempt and nobody is notified | Fixed |
| P2 | W3 | If integration settings fail to load, real messages go to the development adapter and are recorded as finished without being sent | Fixed |
| P2 | W4 | A provider outage longer than about 8 minutes permanently fails all queued messages | Fixed |
| P2 | W6 | Zoom sync takes a session-level advisory lock through a connection pool, so the lock can leak and sync stops silently | Fixed |
| P2 | W7 | Changing the weekly time of an online class leaves the old sessions in place next to the new ones | Partly fixed: staff are told how many online sessions kept the old time |
| P2 | W9 | Class reminders are sent after the class has started, or for a class that was cancelled | Fixed |
| P2 | WEB-01 | Login, register and reset forms are unreadable for anyone who chose a dark theme | Fixed |
| P2 | WEB-02 | robots.txt rule /teacher also blocks the public /teachers page | Fixed |
| P2 | WEB-03 | Home and course pages send raw 1.7 MB PNG banners, and auth pages a 2 MB background | Fixed |
| P2 | WEB-04 | Uploaded course images are ignored, and any new course shows a broken image | Fixed |
| P2 | WEB-05 | An API failure is shown as 'not found' or 'empty': courses 404, valid certificates look fake, policy pages become noindex | Fixed |
| P2 | WEB-06 | Public pages wait for a slow API with no time limit | Fixed |
| P2 | WEB-07 | A mistyped guardian email blocks registration at the last step with a misleading message | Fixed |
| P2 | WEB-10 | Clearing a student's phone, email or other detail is silently not saved | Fixed |
| P2 | WEB-11 | Course editor loses unsaved text and replaces teachers on a single click | Fixed |
| P2 | WEB-12 | Failed sign-out and "sign out all devices" look successful | Fixed |
| P2 | WEB-7 | Menus and the home page send several roles to screens their permissions always refuse | Fixed |
| P2 | WEB-8 | Cancel-subscription dialog has two identical "Cancel" buttons; refund and payment decisions run on one click | Fixed |
| P2 | WEB-9 | Finance figures are overstated: partial refunds ignored, CSV amounts in cents, refund count not branch-scoped | Fixed |
| P2 | ZNP-01 | Any teacher or assistant teacher can read the institute admin dashboard, including names of students they do not teach | Fixed |
| P2 | ZNP-02 | Zoom webhook is marked as seen before it is processed, so one transient failure loses the event for good | Fixed |
| P2 | ZNP-03 | Zoom started/ended webhooks overwrite CANCELLED and RESCHEDULED sessions, bringing cancelled classes back | Fixed |
| P2 | ZNP-04 | Removing a manual meeting link deletes the class's online attendance and recording link | Fixed |
| P2 | ZNP-05 | Logging out of the mobile app leaves the push token active, so a child's notifications keep arriving on that phone | Fixed |
| P2 | ZNP-06 | Zoom reconcile takes a session-level advisory lock through the connection pool, so the lock can leak and stop meeting creation | Fixed |
| P2 | ZNP-08 | Recordings are stored and sent to the whole class without checking recording consent | Fixed |
| P2 | ZNP-09 | A disk or database error during a backup can crash the whole API process | Fixed |
| P3 | ACAD-04 | The 60-second digital QR contains the permanent card secret in plain text | Fixed |
| P3 | ACAD-05 | Parents barred from results can still read exam and assignment marks | Fixed |
| P3 | ACAD-08 | Attendance correction accepts any student, including other branches and non-enrolled students | Fixed |
| P3 | REV-10 | withdrawApproval uses a stale exam row, so a simultaneous approval survives a mark change | Fixed |
| P3 | REV-11 | Refund approval and payment allocation lock the same invoices in different orders | Fixed |
| P3 | W12 | Missing indexes on notification and payment foreign keys make each attendance scan slower as the tables grow (MIGRATION) | Open: needs a migration and approval |
| P3 | W5 | Once more than 500 invoices are overdue, the rest may never get a fee reminder | Fixed |
| P3 | W8 | Adding a holiday does not remove sessions already generated for that day | Fixed |
| P3 | WEB-08 | Wrong Sinhala on the course pages, written inline outside packages/i18n | Fixed |
| P3 | WEB-09 | Sitemap omits real pages and lists login and possibly noindex pages | Fixed |
| P3 | WEB-10 | Main public pages lack canonicals, and titles and structured data are faulty | Fixed |
| P3 | WEB-11 | Registration review hides chosen courses, and a failed class list reads as 'no classes' | Fixed |
| P3 | WEB-12 | No branded 404 or error page: visitors get the bare English Next.js screen | Fixed |
| P3 | ZNP-07 | Zoom leave times are never recorded because the leave event is looked up by join_time | Fixed |
| P3 | ZNP-10 | Deleting a backup reports success even when the copy in object storage was not deleted | Fixed |
| P3 | ZNP-11 | The delivery log and retry ignore branch scope and expose phone numbers and emails from other branches | Fixed |
| P3 | ZNP-12 | Support attachments always download as an unknown file type with no extension | Fixed |

## Known limits

- A used refresh token is refused, but its reuse does not end the other sessions.
- An access token stays valid for up to 15 minutes after sign-out.
- Changing a student's phone or email does not change the sign-in name.
- There is no Content-Security-Policy header yet.
- The course editor and the mobile app still contain some English-only text.
- A copied YouTube unlisted link works outside the system. Use private storage for restricted lessons.

## The owner must do

| Item | Why |
|---|---|
| Approve the `institute_visits` migration | Institute visits do not work in production without it |
| Notify.lk sender ID approval | Real parent SMS cannot be confirmed before this |
| Configure production object storage | Uploads on the Render disk are lost on each deployment |
| Use a Render plan that does not sleep, or a separate worker | Messages and reminders wait while the service sleeps |
| Change the Neon password and the Zoom secret | Precaution before launch |
| Clear the GitHub Actions billing lock | Automatic checks do not run |
| Test cameras and ID cards on the real phones | Only a simulated camera was tested |
