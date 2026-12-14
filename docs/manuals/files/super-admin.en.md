# Super administrator manual

*Sipsara Knowledge Hub · Generated 2026-12-14*

## About this manual

This manual is generated from the Help Center articles of Sipsara Knowledge Hub. It describes only features that exist in the system. The same articles are available, always up to date, under **Help** in the portal.

This edition: **Super administrator manual**. Screens and menus you see depend on your role and branch.

<a id="a-welcome"></a>

## Welcome to the Help Center

The Help Center explains how to use Sipsara Knowledge Hub. Every article describes a feature that exists in the system today.

![The Help Center home page](/help-media/help-center.en.png)

### What you will see

- **Public articles** are open to everyone, including visitors who have not signed in.
- **Portal articles** appear after you sign in. You only see articles for your own role (for example student, parent, teacher or staff) and for the work you are allowed to do.
- **FAQ** answers short, common questions.
- **Downloads** offers user manuals as PDF, Word (DOCX) and Markdown files. Manuals for staff roles can only be downloaded after you sign in with that role.
- **Release notes** list what changed in each update.

### Finding an answer

1. Type a few words in the search box at the top of the Help Center, in Sinhala or English.
2. Or open a category and read the articles in order.
3. On many screens there is a small **(?)** help button next to the page title. It opens the article for that screen.

### Language

Switch between සිංහල and English with the language button in the header. Articles are written in both languages.

> **Note** If you cannot find an answer, open **Support** in your portal or use the contact form on the website.

---

<a id="a-signing-in"></a>

## Signing in and resetting your password

### How accounts are created

- **Students and parents** do not sign up themselves. After the institute approves a registration, the student and the verified parents receive an invitation by SMS or email with a link to set a password.
- **Staff accounts** are created by an administrator in **Users**, and teacher accounts in **Teachers**. They receive an invitation link to set a password.

### Signing in

1. Open **Log in** from the website header.
2. Enter your email, phone number or student ID, and your password.
3. You are taken to your own portal: students to the student portal, parents to the parent portal, teachers to *My teaching*, and staff to the dashboard.

Some staff roles (super admin, institute admin, accountant and branch manager) may be asked for a six-digit code from an authenticator app when the institute turns on two-step verification.

### Forgot your password?

1. On the login page choose **Forgot password**.
2. Enter your email, phone number or student ID. If an account exists, a reset link is sent. The page shows the same message either way, so nobody can find out who has an account.
3. Open the link and choose a new password. You get a security message confirming the change.

> **Important** Never share your password or the reset link. Staff will never ask for it.

---

<a id="a-language-and-appearance"></a>

## Language and appearance

### Language

Use the language button in the top bar (it shows **English** or **සිංහල**, the language you can switch to). Your choice is saved on your account, so it follows you to other devices. Messages you receive (SMS, email and app notifications) use your account language.

Dates and times are always shown in Sri Lanka time. Sinhala day and month names are built into the system, so they display correctly even in browsers without Sinhala date support.

### Appearance

Open **Account → Appearance** to choose:

- a theme (light, dark, system and several colour themes),
- an accent colour, text size and spacing,
- a compact or comfortable table layout,
- reduced motion.

Changes save to your account. **Reset to institute default** removes your personal choices. Administrators with settings permission can make their current look the institute default for new users.

---

<a id="a-onboarding-tour"></a>

## The getting-started tour

The first time you open your portal you may see a small **Getting started** card. It walks you through the main pages for your role in a few short steps.

![The getting-started card on the dashboard](/help-media/onboarding-card.en.png)

- **Next / Back** move between steps. Each step can open the page it describes.
- **Skip** closes the tour. You can start it again later.
- **Finish** marks the tour as done.
- **Don't show again** hides the card.
- To start again, open **Help → Getting-started tour → Restart tour**.

The tour only remembers where you are in it. It never changes your records, classes, payments or settings. Your progress is kept separately for each role you use.

---

<a id="a-portal-faq"></a>

## Portal questions

### A menu item I need is missing.
Menus show only what your role allows. Ask an administrator to check your role and branch.

### I see "You do not have permission to do this."
You tried to open data outside your branch or a class you do not teach. Choose *All branches* in the branch picker only if your role covers all branches.

### The scanner says "Already recorded".
The student was already checked in (or out) for that session. Nothing was counted twice.

### Can I undo an attendance mark?
Records are never deleted. A user with the *correct attendance* permission adds a correction with a reason.

### Why can't I publish results myself?
Results are released in three steps and the approval step needs someone allowed to publish results.

### A message says "Test mode".
An integration (SMS, email, Zoom or PayHere) is still in test mode. Nothing real is sent or charged.

### How do I restart the getting-started tour?
Open **Help → Getting-started tour → Restart tour**.

---

<a id="a-student-registration"></a>

## Registering a new student

A parent or guardian registers a student with the online form. There is no self sign-up for portal accounts: accounts are created only after the institute approves the application.

### Filling in the form

Open **Register** on the website. The form has four steps:

1. **Student details**: full name in English (and Sinhala if you like), date of birth, school, grade, branch and medium.
2. **Parent or guardian**: name, relationship, phone number and an optional email.
3. **Choose classes**: pick the classes the student wants to join. A full class offers the waiting list.
4. **Check and send**: read everything again, accept the consent statement and send. Recording consent for online classes is a separate, optional tick box.

### After you send it

- You see **Application sent**. If you gave an email address, a confirmation email is sent.
- The institute checks the details and approves or declines the application.
- When it is approved, you receive two SMS messages with the **student ID**: one has the link for the student's account and the other has the link for the parent's account. The links are valid for 7 days.
- Student ID cards and attendance QR codes are issued only after approval.

> **Note** If you made a mistake, contact the institute instead of sending the form again.

---

<a id="a-admissions-review"></a>

## Reviewing applications and adding students

Open **Students → Admissions** (*Applications to review*). You need the *approve students* permission, and you only see applications for the branches in your scope.

### Approving an application

1. Open the application and check the student and guardian details.
2. Choose **Approve**. The system assigns the next student ID using the format in **Settings → Academic** (for example `SKH-2026-000123`). Existing student IDs never change.
3. Invitations are queued for the student and verified guardians (SMS and, where available, email). The approval is written to the audit log.

### Declining

Choose **Reject** and write a reason (required; it stays inside the institute). If the applicant gave an email address, a polite email is sent without the reason. No account is created.

### Adding a student at the office

In **Students**, use **Add student**. The student is created as an applicant; tick **Approve now** to assign the student ID and ID card straight away.

### Removing a student

**Remove** hides the student from lists, ID cards and attendance scanning and suspends their login. Payments, attendance and results are kept, and the student ID is never reused.

---

<a id="a-id-card-designer"></a>

## Student ID cards and the card designer

Only approved students have a student ID and an ID card. Each card carries the student's attendance QR code.

### Designing a card

1. Open **Students → Student ID cards** and choose **Edit card design** (the *Student ID Card Designer*). You need permission to edit document templates.
2. Arrange the institute logo, student photo, name, student ID, QR code and contact details on the front and back.
3. Under **Guardian details on printed cards** untick any guardian or emergency contact detail you want to keep off **every** card printed with this template.
4. Save and publish the template. Publishing requires the *publish templates* permission.

Contact details on the card come from **Settings → General**. Empty fields are not shown.

### Printing

In **Student ID cards** select one or more students and choose **Print cards**. Use the preview to check the card before printing a batch.

The QR code holds an opaque attendance credential, not personal information.

### Lost cards

Choose **Reissue card** for the student. The old card's QR code stops working immediately; print the new card.

> **Note** Removed students no longer appear in the ID card list.

---

<a id="a-create-a-class"></a>

## Creating a class

Open **Classes** and choose **New class**. You need the *manage classes* permission.

### Fields

| Field | What to enter |
|---|---|
| Class code | Capital letters, numbers and dashes, for example `G10-MATHS-A`. Must be unique. |
| Class name | English, and Sinhala if available. |
| Subject, grade, academic year | Chosen from the lists kept in **Subjects**, **Grades** and **Academic years**. |
| Teacher, branch, classroom | The classroom is optional (online classes have none). |
| Class type | Physical, Online, or Physical + online. |
| Student limit | When full, new applicants join the waiting list. |
| Monthly fee (Rs.) | Stored in cents; used for invoices. |
| Starts on / Ends on | The end date is optional. |
| Weekly class times | Add every day and time the class meets. You can change these later. |

### Clash checks

The system refuses a time that clashes with another class in the same **classroom**, the same **teacher**, or students who also attend another class at that time. The message names the clashing class code. The class itself is still created, only without that time: do not create it again. Close the window, choose **Schedule** next to the class and add a different time.

### After saving

Choose **Create class & generate timetable** to add sessions for the next 21 days straight away for each weekly time. With **Create class** the sessions are added automatically later, usually within about an hour. See [Weekly timetable](#a-weekly-timetable).

### Changing a class and its website card

Choose **Edit** next to the class.

1. **Picture on the card**: **Upload a picture** (PNG, JPEG or WebP). The whole picture is shown. **Use the standard picture** goes back to the original one. The picture is saved at once.
2. **Weekly times**: add, change, pause or stop a time. Each time is saved with its own button.
3. **Class details**: names, subject, grade, branch, fee, student limit, teachers, the short note on the card, and whether the website shows the class. Press **Save details**.

The website shows changes after about a minute.

- If the day and time are written in your own picture, upload a new picture after you change the time.
- If you switch a class off, its coming weekly sessions leave the timetable and families are not told. The weekly times are kept for when you switch it on again.

---

<a id="a-weekly-timetable"></a>

## Weekly timetable and sessions

Each class has one or more **weekly times** (day, start and end). From them the system creates individual **sessions** on the timetable.

### Viewing the timetable

**Timetable** shows day, week and month views of sessions in your scope. Filter by class, teacher or room. Teachers do not have this menu item; they see the sessions they teach and cover in **My teaching timetable**.

### Managing weekly times

In **Classes**, choose **Schedule** beside the class. You can also add, edit, pause and stop weekly times in **Edit**, together with the card picture and the class details; generating sessions is only in **Schedule**.

- **Add a time**: optionally add sessions for the next 21 days straight away.
- **Edit time**: choose whether sessions already on the timetable move to the new time or stay as they are.
- **Stop this time**: choose to remove future sessions (nobody is told), keep them, or cancel them and tell parents (a reason is required).
- **Generate sessions**: create sessions for a date range of up to 6 months. Existing sessions are not duplicated and institute holidays are skipped.

Moving or removing sessions never changes sessions that have started, have attendance or have an online meeting. **Cancel them and tell parents** cancels every future session of that time, including ones with an online meeting.

### One session at a time

Select a session on the timetable to:

- **Cancel session**: give a reason. Enrolled families are notified.
- **Move session**: choose the new date and time and give a reason. Families are notified.

To add an extra class, choose **Add session** above the timetable: a regular, extra, revision, makeup, special or exam session on a single day. **Tell parents by SMS and app** is already ticked; untick it if families should not be told.

About one hour before a class, the system also reminds students and parents in the app, by push and by email if the account has an email address. No SMS is sent for reminders.

---

<a id="a-pause-and-resume-classes"></a>

## Pausing and resuming a class

Pause a weekly time when a class stops for a while (for example during exams or a teacher's leave). Resume it to continue from the next occurrence.

### Pause

1. Open the class and choose **Schedule**.
2. Next to the weekly time choose **Pause**.
3. Write the **reason for pausing** (at least 3 letters).
4. Choose what happens to sessions already on the timetable. **Remove them** takes them away and sends families one message with your reason. **Cancel them and tell parents** sends a cancellation message for each session, without the reason. **Keep them on the timetable** sends no message.

While paused, no new sessions are created for that time. Sessions that have started, have attendance or have an online meeting are never changed.

### Resume

Choose **Resume**. Sessions are added again from the next occurrence and the message shows how many were added.

### Who is told

| Event | Who receives it | How |
|---|---|---|
| Classes paused | Verified parents with an account, and enrolled students' own accounts | Parents: SMS (if a phone is saved), app and push. Students: app and push. |
| Classes restarting | The same people, with the date and time of the next session | Same as above |

If a time is paused and resumed again before the message is sent, the outdated message is not delivered. Non-urgent messages wait until quiet hours end (see [Notification settings](#a-notification-settings)).

---

<a id="a-substitute-teachers"></a>

## Substitute teachers

A substitute covers **one session**, not the whole class.

### Assigning a substitute (staff with *manage sessions*)

> **Important** The web portal does not yet have a button to assign a substitute. The timetable shows an assigned substitute, but only the system administrator can assign or remove one for now. Give them the class, date, time and the teacher's name.

- The system refuses a teacher who already teaches another session at that time.
- Each change is written to the audit log. At present the system does **not** send a message to the substitute when they are assigned, so tell them directly.

### What the substitute sees and can do

- The session appears in the substitute's *My teaching timetable*, in the same list as their own classes. It is not marked there as a substitute session.
- The substitute can open attendance and scan or mark students **for that session only**, within their branch.
- If the substitute is removed or replaced, they lose access immediately, even if attendance is already open. The regular teacher keeps access throughout.

---

<a id="a-taking-attendance"></a>

## Taking attendance

Open **Scan Attendance**. Only today's sessions in your scope are listed. (The **Attendance** or **Live monitor** page only shows today's counts.) Teachers see their own classes and sessions they cover as a substitute.

### Steps

1. **Choose the class** and select **Open attendance**.
2. Scan QR codes (see [QR scanning](#a-qr-scanning)) or use **Manual marking** when a student has no card or the QR cannot be read. Each manual mark is recorded with your name.
3. Students who were not checked in are marked **Absent** automatically when you close attendance, and their families are told then. Only staff with the *correct attendance* permission see **Mark absent**; it needs a reason of at least 3 characters.
4. Select **Close attendance** when the class ends.

### Manual attendance

Open **Attendance → Manual attendance** and choose the class. Its enrolled students appear at once.

1. Press **P** (present), **A** (absent), **L** (late) or **E** (excused) for each student. **Mark All Present** marks the whole class.
2. Use **⋮** for arrival and departure times, and the speech bubble for a note.
3. Press **Save Attendance**. If the class has no session on the timetable that day, set the class time first; saving records it.
4. Press **Finalize Session** when the class ends.

P, A, L and E do not send arrival or departure messages. Recording a time does, when the notification box is ticked.

### Statuses

| Status | Meaning |
|---|---|
| Present | Checked in on time. |
| Late | Checked in after the start time plus the grace period (default 10 minutes, set in **Settings → Attendance**). |
| No check-out | Checked in but never checked out. |
| Absent | Not checked in, or marked absent. |

### Messages to families

- Check-in and check-out: verified parents who have a portal account get an SMS and an app/push message automatically, and an email if the account has an email address; the student's own account gets an app/push message (no SMS).
- Absent: the student and parents are told in the same way.

Attendance records are never overwritten. To fix a mistake use [Attendance corrections](#a-attendance-corrections).

---

<a id="a-qr-scanning"></a>

## Scanning QR codes

The scanner reads the QR code on a student's ID card or digital QR card.

### Ways to scan

- **Use camera**: allow camera access when the browser asks. **Switch camera** changes between front and back cameras.
- **Scan from photo**: pick a photo of the QR code. Use a clear, close photo.
- **Type it**: enter the student ID or the QR text in *Student ID or QR text*.

Before scanning, choose **Check in** or **Check out** above the scanner. It starts on **Check in**. Change it to **Check out** when students leave; scanning again in **Check in** only shows *Already recorded*.

### Messages you may see

| Message | Meaning |
|---|---|
| Checked in / Checked out | Recorded. Parents are notified. |
| Already recorded | A duplicate scan. Nothing new was counted. |
| Too early to check out | The minimum stay has not passed. The message shows the time check-out is accepted. Nothing was recorded. |
| Recorded — needs staff check | Recorded but flagged for a staff member to review. |
| This student is not enrolled in this class. | The scan was refused and nothing was recorded. |

### Offline

If the connection drops, scans are **saved on this device** and sent automatically when you are back online. The screen shows how many are waiting, then *All scans sent*. Parents' messages for delayed scans say they were recorded offline.

> **Note** If the camera is blocked, allow it in the browser settings or type the student ID.

---

<a id="a-attendance-corrections"></a>

## Correcting attendance

Attendance is **append-only**: the original scans are always kept. A correction adds a new entry and updates the summary.

1. Open **Attendance → Attendance history** and find the record. You only see records in your branch scope.
2. Choose **Correct**.
3. Pick the **new status** and write a **reason** (required, for example a medical note or a scanner fault).
4. Save.

**Attendance → Corrections** lists every correction with who made it, when and why. Corrections cannot be edited or deleted; make another correction if needed.

---

<a id="a-invoices"></a>

## Invoices and class fees

Open **Invoices**. You see invoices for students in your branch scope. All amounts are stored in whole cents and shown in rupees.

### Monthly class invoices

1. Open **Finance → Finance overview** and find **Create monthly class invoices**.
2. Pick the **month** and choose **Create invoices**.
3. One invoice is created per active enrolment in a class with a monthly fee, using the class's monthly fee. Invoices that already exist are skipped, so running it twice is safe. The result shows how many were created and how many already existed.

Invoice numbers follow the format in **Settings → Finance** (default `INV-{YYYY}-{SEQ6}`).

### Statuses

| Status | Meaning |
|---|---|
| Unpaid | Issued, nothing paid yet. |
| Part paid | Some payments applied; a balance remains. |
| Paid | Fully paid. |
| Void | Cancelled; not owed. |
| Refunded | A refund was processed. |

### Messages

- When an invoice is issued, the student and verified parents get an app/push message (and email where available).
- Overdue invoices (unpaid after the due date) produce **one fee reminder per invoice per week**.

Discount codes are created in **Discounts**. They cannot be edited after creation, so every use stays traceable.

---

<a id="a-recording-payments"></a>

## Recording payments and receipts

### Record a payment at the office

1. On **Finance** choose **Record a payment**.
2. **Find student** by name or student ID.
3. Enter the amount and choose the **method**: cash, bank transfer, card or other. For a bank transfer enter the **bank reference**.
4. Choose **Save payment**.

The payment is applied to the student's oldest open invoices first. Any amount left over is **kept as credit**. A receipt number is created (default format `RCT-{YYYY}-{SEQ6}`), and verified parents with an account receive a *payment received* message.

### Bank transfers

Transfers wait in **Bank transfers to verify** with the status *Being checked*. A user with the *verify payments* permission approves or rejects them after checking the bank statement.

### Online payments

Online payment through PayHere is not set up yet, so all fees are paid at the office. When it is set up, online payments will appear here automatically after PayHere confirms them.

### Receipts

In the **Payments** list select the receipt number, then choose **Print**. A bank transfer gets its receipt number only after it is approved.

### Daily totals

**Finance overview** shows *Collected today*, *Amount due*, *Open invoices*, *Bank transfers to verify* and *Refund requests*. **Financial reports** also shows *Collected today by method* and *Income by month*. Figures come only from recorded payments and invoices in your scope; nothing is estimated.

---

<a id="a-refunds"></a>

## Refunds

Refunds always need **two different people**: one requests, another approves.

### Request a refund

1. Open **Finance overview**, find the completed payment in the **Payments** list at the bottom of the page and choose **Request refund** beside it.
2. Enter the amount (not more than was paid) and the **reason**.
3. The request appears in **Refunds** with the status *Requested*.

### Approve or reject

A user with the *approve refunds* permission opens **Refunds** and chooses **Approve** or **Reject**. The system refuses a decision by the same person who made the request, and a request can be decided only once. Every request and decision is written to the audit log.

> **Important** The system records the approved refund; it does not move money. The office returns the money to the family by cash, bank transfer or the card machine. Follow the published refund policy: full refund when the student withdraws before the first session; a month that has already begun is not refunded.

---

<a id="a-assignments"></a>

## Assignments

### For teachers and staff

1. Open **Assignments** and choose **New assignment**.
2. Pick the class, write the title and **instructions**, set the deadline and **maximum marks**, and optionally attach a file (PDF, Word or image, up to 10 MB).
3. Tick **Allow students to resubmit before the deadline** if you want.
4. Save. Enrolled students get a *New assignment* message (app and push).

Open the assignment to see **Submissions**. Late submissions are marked *Late*. For each submission you can download the file, enter a mark and feedback (**Save mark**), or **Return for changes**.

When marking is done choose **Publish marks**. Students and parents who may view results are notified. Teachers only see assignments for classes they teach.

### For students

Open **Assignments**. Each item shows *To do*, *Submitted*, *Marked*, *Returned for changes* or *Deadline passed*.

1. Write **Your answer** and/or **Upload a file**.
2. **Save draft** to continue later, or **Submit**.
3. Your mark and feedback appear after the teacher publishes marks.

---

<a id="a-exam-results"></a>

## Exams and publishing results

### Preparing an exam

1. In **Exams** create an exam for a class. Add questions from the **Question bank** (*Add from question bank*). A paper exam needs no questions: you enter marks after the exam.
2. **Schedule exam**. Students see it once scheduled, and the questions are locked. Students and parents are told the exam is scheduled.

Correct answers stay hidden from students until results are published.

### Marking

Multiple-choice answers are marked automatically. For other answers open **Marking**, enter marks (between 0 and the question's maximum) and feedback, then choose **Save** beside each answer. For a paper exam open **Enter marks**, type each student's marks and choose **Save marks**.

### Releasing results: three steps

1. Open the **Results** tab. For an online exam choose **Calculate results**; for a paper exam choose **Send for review**.
2. **Approve results**, by someone allowed to publish results.
3. **Publish to students and parents**. Students and guardians who may view results are notified.

Nothing is visible to students before publishing. The results page shows the number of students, the average and how many passed.

### Students

Students open **Exams** to start or continue an online exam (*Time left* and answered count are shown; answers are saved even if the connection drops) and **Results** to see published marks.

---

<a id="a-online-classes"></a>

## Online classes

Online classes use Zoom. Meetings are created from the timetable once the Zoom integration is connected.

### Students and parents

Open **Online classes**. Sessions are grouped into *Today*, *Upcoming* and *Missed classes*.

- **Join class** opens 15 minutes before the start. Only the student's own account can join; parents see the list of classes.
- If a student cannot join, the reason is shown: *Opens 15 minutes before class*, *Class has ended*, *Cancelled*, *Not enrolled*, *Please settle overdue class fees* or *Link not ready yet*. Fees stop a student joining only when that class's fee is more than 30 days overdue.
- When a recording is ready, families of enrolled students get a message. The portal does not show recordings yet; ask the institute how to watch it.

### Teachers

Open **Online classes** and choose **Start class (host)** for your session. The **Joined** column shows how many times students have joined.

### Staff (*manage Zoom*)

- **Learning → Zoom meetings** shows the *Zoom connection*: *Connected to Zoom* or *Development mode (no Zoom credentials)*.
- **Create / update meetings now** creates missing meetings and updates or cancels changed ones.
- **Set manual link** lets you paste a meeting link for one session.
- Cloud recording is used only when recording is enabled **and** recording consent is confirmed.

> **Note** In development mode, links are clearly marked *Test mode: this is not a real Zoom meeting*.

---

<a id="a-notification-settings"></a>

## Notifications and quiet hours

### Where messages appear

- **In the app**: the bell and **Notifications** page show your messages. New messages arrive live while the page is open.
- **Push**: on the mobile app, if you allowed notifications on that device.
- **SMS**: mainly to parents' phones for attendance, timetable changes and invitations.
- **Email**: account messages (invitations, password reset, password changed) and many others when an email address is saved.

Messages use the language saved on your account.

### Who receives what

Parents receive attendance alerts only if they are **verified** guardians with attendance alerts turned on. Results and marks are sent only to guardians allowed to view results. A full table of events and recipients is in the technical documentation (*notification matrix*).

### Quiet hours (administrators)

In **Settings → Notifications** set **Quiet from** and **Quiet until**. Non-urgent SMS, email and push messages wait until quiet hours end. Account messages and urgent messages are always sent immediately. An urgent announcement can also be sent by SMS, even during quiet hours.

### When nothing arrives

If an SMS or email provider is not connected yet, messages are recorded but not sent. Staff can see the delivery state in **Messages → Email history** and **Messages → SMS history**.

---

<a id="a-integrations"></a>

## Integrations

Open **Settings → Integrations**. Only users with the *manage integrations* permission (by default the super administrator) can open it.

| Integration | Used for | Without it |
|---|---|---|
| SMS (Notify.lk) | Parent SMS, invitations | Messages are written to the worker log and marked *Logged (not sent)*. |
| Email (SMTP) | Account and notification emails | Emails are only written to the worker log. |
| Zoom | Online class meetings and recordings | Online classes use clearly marked development links. |
| PayHere payments | Online fee payments | Online payment is off; students pay at the office. |
| Object storage (R2, B2 or S3-compatible) | Lesson videos and backup copies | Video uploads stay off on the live site. |

### Saving secrets

Secret keys are **encrypted** when saved. They are never shown again and never sent to the browser. To keep a saved secret, leave the field empty; type a new value to replace it.

### Testing

Use **Test connection**. Storage runs a full check (write, read, partial reads, signed links, privacy, multipart upload, CORS and delete) and uploads stay off until it passes. PayHere cannot be tested automatically: make a sandbox payment to confirm. Keep **Test (sandbox) mode** on until a real end-to-end test succeeds.

Every change is written to the audit log with secrets removed.

---

<a id="a-users-and-roles"></a>

## Users, roles and branch scope

### Roles and permissions

Each user has one or more **roles**. A role is a set of **permissions** such as *read students* or *approve refunds*. The server checks permissions on every request; hiding a button in the browser is only for convenience.

The built-in roles are: super admin, institute admin, branch manager, academic coordinator, teacher, assistant teacher, accountant, receptionist, attendance officer, content manager, examination officer, support officer, student and parent. The full matrix of roles and permissions is in the technical documentation.

### Branch scope

A role can be given for **one branch** or for **all branches**. Users with a branch-limited role see only that branch's students, classes, attendance and payments. The working-branch picker in the top bar can only narrow your view, never widen it.

Teachers additionally see only the classes they teach (and sessions they cover). Parents see only their own verified children.

### Managing users

- **Users** lists accounts. Invite staff, assign roles and suspend accounts.
- **Roles** shows each role's permissions (*manage roles* permission).
- **Audit** lists sensitive actions with who, when and what changed. Secrets are always removed.

Administrators can be required to use two-step verification in **Settings → Security policy**.

---

<a id="a-backups-and-restore"></a>

## Backups and restore

Open **System → Backup and restore** (*manage backups* permission, super administrator by default).

- **Create backup** makes an encrypted copy of the whole database. Each file has a SHA-256 checksum.
- When object storage is connected and tested, each backup is copied to private permanent storage and checked. The newest copies are kept (14 by default). Without object storage, backups stay on the server only until the next update, so **download each one straight away**.
- **Verify backup** decrypts the file in memory and checks it is a complete database dump. No plain copy is written to disk.
- **Download backup** gives the encrypted file. Only someone holding the server's encryption key can restore it.

### Restore

Restoring is deliberately **not** available in the web pages, so a click can never overwrite live data. A system administrator restores with `scripts/backup/restore.mjs`. A restore drill (`scripts/backup/restore-drill.mjs`) restores into a temporary local database, checks every link between tables and compares row counts, then removes it. See the technical *Backup and disaster recovery* guide.

> **Warning** Keep the encryption key (`APP_ENCRYPTION_KEY`) safe and separate from the backups. Without it no backup can be restored.

---

<a id="a-documentation-management"></a>

## Managing Help Center articles

Open **Website → Documentation**. You need the *manage documentation* permission (super admin, institute admin and content manager by default).

![The Documentation page](/help-media/admin-documentation.en.png)

### Writing an article

1. Choose **New article**. Enter a unique **slug** (lowercase letters, numbers and dashes; it becomes the web address).
2. Write the title, summary and body in **English and Sinhala**. Bodies use Markdown: headings (`#`), lists, tables, links, `**bold**`, notes (`> **Note**`) and images. Raw HTML and scripts are never rendered; the preview shows exactly what readers will see.
3. Choose the **category**, **type** (article, FAQ or release note), **order**, **tags**, **search keywords** and **related articles**.
4. Choose **visibility**:
   - *Public*: anyone, without signing in.
   - *Signed-in users*: any account.
   - *Restricted*: only the roles and/or permissions you tick.
5. Optionally tick screens under **Screens that open this article (?)**; the (?) button on those screens then opens it.

New articles are saved as **drafts**. Drafts and archived articles are never shown in the Help Center, in search or through direct links.

### Publishing, archiving and revisions

- **Publish** needs both the English and the Sinhala body.
- **Archive** removes an article from the Help Center without deleting it. **Move to draft** hides it for more work.
- Every save creates a **revision**. Open *Revisions* to restore an earlier version (this creates a new revision).
- Every create, edit, publish, archive and restore is written to the audit log.

Articles shipped with the system come from `docs/help/` in the repository and are imported with `pnpm docs:import`, which never overwrites an article an administrator has edited.
