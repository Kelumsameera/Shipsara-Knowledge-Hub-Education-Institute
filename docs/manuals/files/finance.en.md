# Finance and cashier manual

*Sipsara Knowledge Hub · Generated 2026-12-12*

## About this manual

This manual is generated from the Help Center articles of Sipsara Knowledge Hub. It describes only features that exist in the system. The same articles are available, always up to date, under **Help** in the portal.

This edition: **Finance and cashier manual**. Screens and menus you see depend on your role and branch.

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
