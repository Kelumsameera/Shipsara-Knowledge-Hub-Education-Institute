// Completed policy drafts (Privacy, Terms, Refunds, Student Safety) for Sipsara Knowledge Hub.
// Written for a Sri Lankan private education institute: Personal Data Protection Act No. 9 of 2022 (PDPA),
// National Child Protection Authority (NCPA, hotline 1929), Police emergency 119.
// Only rules the institute alone can decide are marked [ADMIN REVIEW: …]. These pages stay UNPUBLISHED until
// an administrator reviews and publishes them in Admin → Pages.
//
// Usage (from packages/database): node --env-file=../../.env ../../scripts/cms-policies.mjs [--dry-run]
// Updates a policy page ONLY when it is unpublished AND still exactly the first automatic draft
// (matched by hash), so nothing an administrator has edited is ever overwritten.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../packages/database/package.json', import.meta.url));

const NOTE_EN = '> DRAFT for institute review — not yet published. Items marked [ADMIN REVIEW] are institute decisions that must be confirmed before publishing.';
const NOTE_SI = '> ආයතනයේ සමාලෝචනය සඳහා කෙටුම්පතකි — තවම ප්‍රකාශ කර නැත. [ADMIN REVIEW] ලෙස සලකුණු කළ කරුණු ප්‍රකාශ කිරීමට පෙර ආයතනය විසින් තහවුරු කළ යුතුය.';

/** Hashes of the first automatic drafts (scripts/cms-initial-pages.mjs, commit 96ec3b8). */
const FIRST_DRAFT = {
  privacy: ['9a86c8088869aaa4', '802a72508eabe1cb'], terms: ['74aab3ec849d467c', 'e356d47a8b06b949'],
  refunds: ['00b61afc92cbdd8e', 'be807e95088b4b43'], safety: ['5140bd90ad1fa0af', '18204ba4c9494cec'],
};

export const POLICIES = {
  privacy: {
    seoTitleEn: 'Privacy policy', seoTitleSi: 'පෞද්ගලිකත්ව ප්‍රතිපත්තිය',
    seoDescEn: 'How Sipsara Knowledge Hub collects, uses and protects the personal data of students and parents, in line with Sri Lanka’s Personal Data Protection Act.',
    seoDescSi: 'සිප්සාරා දැනුම් කේන්ද්‍රය සිසුන්ගේ සහ දෙමාපියන්ගේ පුද්ගලික දත්ත එකතු කරන, භාවිතා කරන සහ ආරක්ෂා කරන ආකාරය.',
    bodyEn: `${NOTE_EN}

Sipsara Knowledge Hub ("the institute", "we") respects the privacy of every student, parent and guardian. This policy explains what personal data we collect, why we collect it, who can see it and the choices you have. We follow the Personal Data Protection Act No. 9 of 2022 of Sri Lanka. Effective date: [ADMIN REVIEW: date of publication].

## Information we collect
- **Student details** given at registration: full name, date of birth, gender, grade, school, address, phone number, email and photograph.
- **Parent or guardian details**: name, relationship to the student, phone number, email and NIC number where the registration form asks for it.
- **Learning records**: class enrolments, attendance (QR check-in and check-out times), assignments, exam marks, results and certificates.
- **Payment records**: invoices, payments, receipts and refunds. Card payments are processed by the payment provider; we never see or store full card numbers.
- **Account and security data**: sign-in history, device notifications settings and the actions staff take in the system (audit logs).
- **Messages** you send us through the contact form, WhatsApp, email or the support desk.

## Why we use it
- To review applications, issue student numbers and enrol students in classes and courses.
- To record attendance and, where parents choose, notify them when a child arrives or leaves.
- To teach, set and mark assignments and exams, and issue results and certificates.
- To issue invoices and receipts, record payments and send fee reminders.
- To send important notices about classes, schedule changes, safety and accounts by app, email or SMS.
- To keep the system secure, prevent misuse and meet our legal obligations.

We do not use student data for advertising and we **never sell personal data**.

## Children's data
Most of our students are under 18. A parent or guardian registers each child and gives consent on the child's behalf. Parents can see their own children's attendance, results and payments in the parent portal.

## Who can see it
- **Institute staff** — only the data they need for their role (for example, a teacher sees the students in their own classes).
- **The student, and the parents or guardians verified by the institute.**
- **Service providers** that run parts of the system for us, under confidentiality: hosting and database, email delivery, SMS delivery, online payments and online video classes. [ADMIN REVIEW: confirm the providers in use, e.g. Vercel, Render, Neon, Gmail, Notify.lk, PayHere, Zoom.]
- **Authorities**, only where the law requires it or to protect a child from harm.

## Photographs and recordings
Student photographs are used for the student ID card and the student's own profile. Online lessons may be recorded for enrolled students to revise. We do **not** publish student photographs, names or results on the website or social media without the written consent of a parent or guardian.

## How we protect it
Accounts are protected by passwords and role-based access; sensitive settings are encrypted; connections use HTTPS; and staff actions are logged. Access is reviewed when staff leave.

## How long we keep it
We keep student records while the student is enrolled and for [ADMIN REVIEW: retention period, e.g. 5 years] afterwards so that results, certificates and payment records can be verified. Financial records are kept as long as Sri Lankan tax law requires. Contact-form messages are deleted after [ADMIN REVIEW: e.g. 12 months].

## Your rights
Under the PDPA you may ask to see the data we hold about you or your child, ask us to correct it, withdraw consent for optional uses (such as SMS alerts or publishing photos), or ask us to delete it where the law allows. We will reply within 21 working days.

## Contact
Questions or requests about privacy: [ADMIN REVIEW: name or title of the responsible person], Sipsara Knowledge Hub — see the [contact page](/contact) for our phone, email and address.

## Changes to this policy
We will post any change on this page and, for important changes, notify parents through the portal.`,
    bodySi: `${NOTE_SI}

සිප්සාරා දැනුම් කේන්ද්‍රය ("ආයතනය", "අපි") සෑම සිසුවෙකුගේම, දෙමාපියෙකුගේම සහ භාරකරුවෙකුගේම පෞද්ගලිකත්වයට ගරු කරයි. අප එකතු කරන පුද්ගලික දත්ත මොනවාද, ඇයි, ඒවා දැකිය හැක්කේ කාටද සහ ඔබට ඇති තේරීම් මොනවාද යන්න මෙම ප්‍රතිපත්තිය පැහැදිලි කරයි. අපි ශ්‍රී ලංකාවේ 2022 අංක 9 දරන පුද්ගලික දත්ත ආරක්ෂණ පනත අනුගමනය කරමු. බලාත්මක දිනය: [ADMIN REVIEW: ප්‍රකාශ කරන දිනය].

## අප එකතු කරන තොරතුරු
- **සිසු විස්තර** (ලියාපදිංචියේදී): සම්පූර්ණ නම, උපන් දිනය, ස්ත්‍රී/පුරුෂ භාවය, ශ්‍රේණිය, පාසල, ලිපිනය, දුරකථන අංකය, ඊමේල් සහ ඡායාරූපය.
- **දෙමාපිය හෝ භාරකරු විස්තර**: නම, සිසුවා සමඟ සම්බන්ධතාව, දුරකථන අංකය, ඊමේල් සහ ලියාපදිංචි පෝරමය ඉල්ලන විට ජා.හැ.අ.
- **ඉගෙනුම් වාර්තා**: පන්ති ලියාපදිංචිය, පැමිණීම (QR ඇතුළු වීමේ සහ පිටවීමේ වේලාවන්), පැවරුම්, විභාග ලකුණු, ප්‍රතිඵල සහ සහතික.
- **ගෙවීම් වාර්තා**: ඉන්වොයිසි, ගෙවීම්, රිසිට්පත් සහ ආපසු ගෙවීම්. කාඩ්පත් ගෙවීම් ගෙවීම් සේවා සපයන්නා හසුරුවයි; අපි සම්පූර්ණ කාඩ්පත් අංක කිසි විටෙක නොදකිමු, ගබඩා නොකරමු.
- **ගිණුම් සහ ආරක්ෂණ දත්ත**: පුරනය වීමේ ඉතිහාසය, දැනුම්දීම් සැකසුම් සහ පද්ධතියේ කාර්ය මණ්ඩලය කරන ක්‍රියා (විගණන සටහන්).
- සම්බන්ධ වීමේ පෝරමය, WhatsApp, ඊමේල් හෝ සහාය සේවාව හරහා ඔබ එවන **පණිවිඩ**.

## අප එය භාවිතා කරන්නේ ඇයි
- අයදුම්පත් සමාලෝචනය කිරීමට, සිසු අංක නිකුත් කිරීමට සහ පන්ති හා පාඨමාලාවලට ඇතුළත් කිරීමට.
- පැමිණීම සටහන් කිරීමට සහ දෙමාපියන් කැමති නම් දරුවා පැමිණි හෝ පිටව ගිය විට දැනුම් දීමට.
- ඉගැන්වීමට, පැවරුම් සහ විභාග පවත්වා ලකුණු කිරීමට, ප්‍රතිඵල සහ සහතික නිකුත් කිරීමට.
- ඉන්වොයිසි සහ රිසිට්පත් නිකුත් කිරීමට, ගෙවීම් සටහන් කිරීමට සහ ගාස්තු සිහිකැඳවීම් යැවීමට.
- පන්ති, කාලසටහන් වෙනස්කම්, ආරක්ෂාව සහ ගිණුම් පිළිබඳ වැදගත් දැනුම්දීම් app, ඊමේල් හෝ SMS මඟින් යැවීමට.
- පද්ධතිය ආරක්ෂිතව තබා ගැනීමට, අනිසි භාවිතය වැළැක්වීමට සහ නීතිමය බැඳීම් ඉටු කිරීමට.

අපි සිසු දත්ත වෙළඳ ප්‍රචාරණය සඳහා භාවිතා නොකරන අතර **පුද්ගලික දත්ත කිසි විටෙක විකුණන්නේ නැත**.

## ළමුන්ගේ දත්ත
අපගේ සිසුන්ගෙන් වැඩි දෙනෙක් වයස අවුරුදු 18 ට අඩු අයයි. සෑම දරුවෙකුම ලියාපදිංචි කරන්නේ දෙමාපියෙකු හෝ භාරකරුවෙකු වන අතර, ඔවුන් දරුවා වෙනුවෙන් එකඟතාව ලබා දෙයි. දෙමාපියන්ට තම දරුවන්ගේ පැමිණීම, ප්‍රතිඵල සහ ගෙවීම් දෙමාපිය portal එකෙන් බැලිය හැකියි.

## එය දැකිය හැක්කේ කාටද
- **ආයතන කාර්ය මණ්ඩලය** — තම රාජකාරියට අවශ්‍ය දත්ත පමණි (උදා: ගුරුවරයෙකුට තම පන්තිවල සිසුන් පමණක් පෙනේ).
- **සිසුවා සහ ආයතනය විසින් තහවුරු කළ දෙමාපියන් හෝ භාරකරුවන්.**
- රහස්‍යභාවය යටතේ පද්ධතියේ කොටස් ක්‍රියාත්මක කරන **සේවා සපයන්නන්**: hosting සහ දත්ත ගබඩාව, ඊමේල් යැවීම, SMS යැවීම, මාර්ගගත ගෙවීම් සහ මාර්ගගත වීඩියෝ පන්ති. [ADMIN REVIEW: භාවිතා කරන සේවා සපයන්නන් තහවුරු කරන්න, උදා: Vercel, Render, Neon, Gmail, Notify.lk, PayHere, Zoom.]
- **බලධාරීන්** — නීතියෙන් අවශ්‍ය වූ විට හෝ දරුවෙකු හානියෙන් ආරක්ෂා කිරීමට පමණි.

## ඡායාරූප සහ පටිගත කිරීම්
සිසු ඡායාරූප සිසු හැඳුනුම්පත සහ සිසුවාගේම පැතිකඩ සඳහා භාවිතා කෙරේ. ලියාපදිංචි සිසුන්ට පුනරීක්ෂණය සඳහා මාර්ගගත පාඩම් පටිගත කළ හැකියි. දෙමාපියෙකුගේ හෝ භාරකරුවෙකුගේ ලිඛිත එකඟතාවකින් තොරව අපි සිසු ඡායාරූප, නම් හෝ ප්‍රතිඵල වෙබ් අඩවියේ හෝ සමාජ මාධ්‍යවල **ප්‍රසිද්ධ නොකරමු**.

## අප එය ආරක්ෂා කරන ආකාරය
ගිණුම් මුරපද සහ භූමිකා මත පදනම් වූ ප්‍රවේශයෙන් ආරක්ෂා කෙරේ; සංවේදී සැකසුම් සංකේතනය කර ඇත; සම්බන්ධතා HTTPS භාවිතා කරයි; කාර්ය මණ්ඩල ක්‍රියා සටහන් කෙරේ. කාර්ය මණ්ඩල සාමාජිකයෙකු ඉවත් වූ විට ප්‍රවේශය සමාලෝචනය කෙරේ.

## තබා ගන්නා කාලය
ප්‍රතිඵල, සහතික සහ ගෙවීම් වාර්තා තහවුරු කිරීමට හැකි වන පරිදි, සිසුවා ලියාපදිංචිව සිටින කාලය තුළ සහ ඉන් පසු [ADMIN REVIEW: රඳවා තබා ගන්නා කාලය, උදා: වසර 5] ක් අපි සිසු වාර්තා තබා ගනිමු. මූල්‍ය වාර්තා ශ්‍රී ලංකා බදු නීතිය අවශ්‍ය කරන තාක් කල් තබා ගැනේ. සම්බන්ධතා පෝරම පණිවිඩ [ADMIN REVIEW: උදා: මාස 12] කට පසු මකා දැමේ.

## ඔබගේ අයිතිවාසිකම්
පුද්ගලික දත්ත ආරක්ෂණ පනත යටතේ ඔබට හෝ ඔබේ දරුවා ගැන අප සතු දත්ත බැලීමට, නිවැරදි කිරීමට, විකල්ප භාවිතයන් (SMS දැනුම්දීම් හෝ ඡායාරූප ප්‍රකාශ කිරීම වැනි) සඳහා දුන් එකඟතාව ඉවත් කර ගැනීමට, නැත්නම් නීතිය ඉඩ දෙන විට මකා දැමීමට ඉල්ලිය හැකියි. අපි වැඩ කරන දින 21 ක් ඇතුළත පිළිතුරු දෙන්නෙමු.

## සම්බන්ධ වන්න
පෞද්ගලිකත්වය පිළිබඳ ප්‍රශ්න හෝ ඉල්ලීම්: [ADMIN REVIEW: වගකිව යුතු පුද්ගලයාගේ නම හෝ තනතුර], සිප්සාරා දැනුම් කේන්ද්‍රය — දුරකථන, ඊමේල් සහ ලිපිනය සඳහා [සම්බන්ධ වීමේ පිටුව](/contact) බලන්න.

## මෙම ප්‍රතිපත්තියේ වෙනස්කම්
ඕනෑම වෙනසක් මෙම පිටුවේ පළ කරන අතර, වැදගත් වෙනස්කම් portal එක හරහා දෙමාපියන්ට දැනුම් දෙනු ලැබේ.`,
  },
  terms: {
    seoTitleEn: 'Terms and conditions', seoTitleSi: 'නියම සහ කොන්දේසි',
    seoDescEn: 'Terms for admission, fees, attendance, conduct, online classes and accounts at Sipsara Knowledge Hub.',
    seoDescSi: 'සිප්සාරා දැනුම් කේන්ද්‍රයේ ඇතුළත් කිරීම, ගාස්තු, පැමිණීම, හැසිරීම, මාර්ගගත පන්ති සහ ගිණුම් පිළිබඳ නියම.',
    bodyEn: `${NOTE_EN}

These terms apply to every student, parent and guardian who uses the classes, courses, website, mobile app and portals of Sipsara Knowledge Hub. By registering, you agree to them. Effective date: [ADMIN REVIEW: date of publication].

## 1. Admission
- Every application is reviewed by the institute. A place is confirmed only when the application is approved and a student number is issued.
- The information given at registration must be true and complete. Please tell us promptly if contact details change.
- The institute may decline an application, for example when a class is full or the information given is incomplete.
- A parent or guardian must register any student under 18 and is responsible for the student's fees.

## 2. Fees and payments
- Fees for each class, course and package are shown on the website and on each invoice, in Sri Lankan rupees.
- Monthly class fees are due by [ADMIN REVIEW: due day, e.g. the 10th of each month].
- If a fee is overdue, the institute may send reminders and, after [ADMIN REVIEW: e.g. 30 days], suspend access to online classes and recorded lessons until it is paid. Physical attendance rules for unpaid fees: [ADMIN REVIEW].
- A receipt is issued for every completed payment. Keep it for any refund request.
- Refunds follow the [refund policy](/p/refunds).
- Fees may change with at least [ADMIN REVIEW: e.g. one month's] notice.

## 3. Attendance
- Students should attend regularly and on time, and scan their QR code when entering and leaving.
- A student's QR code and ID card are personal and must not be shared. Report a lost card to the office.
- Please inform the institute in advance if a student will be absent for a long period.

## 4. Conduct
- Students must treat teachers, staff and other students with respect, in class, online and in messages.
- Bullying, harassment, discrimination, cheating, damage to property and possession of harmful items are not allowed.
- Mobile phones may be used in class only with the teacher's permission.
- Serious or repeated misconduct may lead to a warning, a meeting with parents, suspension or cancellation of enrolment, after the student and parent have been heard. [ADMIN REVIEW: confirm disciplinary steps.]

## 5. Online classes and recorded lessons
- Online class links and recordings are for enrolled students only. Do not share them, re-record, download or post them anywhere.
- Join with your real name, and keep your camera and microphone use appropriate.
- Access to recorded lessons lasts for the period of the student's package or subscription.

## 6. Exams, results and certificates
- Exams must be done honestly. Results are shared with the student and parents through the portal.
- Certificates are issued for eligible courses when the course requirements are met, and can be verified online.

## 7. Accounts
- Keep your password private and sign out on shared devices. You are responsible for activity on your account.
- The institute may suspend an account that is misused or put other users at risk.

## 8. Intellectual property
Notes, videos, question papers and other learning materials belong to the institute or its teachers and are for the enrolled student's personal study only.

## 9. Changes and cancellations
The institute may change timetables, teachers or venues when necessary, and will inform enrolled students and parents. If the institute cancels a class, students are offered a replacement session or a refund under the [refund policy](/p/refunds).

## 10. Liability
The institute takes reasonable care of students on its premises and during its activities. It is not responsible for personal belongings brought to class. [ADMIN REVIEW: confirm.]

## 11. Governing law and contact
These terms are governed by the laws of Sri Lanka. Questions: see the [contact page](/contact).`,
    bodySi: `${NOTE_SI}

සිප්සාරා දැනුම් කේන්ද්‍රයේ පන්ති, පාඨමාලා, වෙබ් අඩවිය, ජංගම app සහ portal භාවිතා කරන සෑම සිසුවෙකුටම, දෙමාපියෙකුටම සහ භාරකරුවෙකුටම මෙම නියම අදාළ වේ. ලියාපදිංචි වීමෙන් ඔබ ඒවාට එකඟ වේ. බලාත්මක දිනය: [ADMIN REVIEW: ප්‍රකාශ කරන දිනය].

## 1. ඇතුළත් කිරීම
- සෑම අයදුම්පතක්ම ආයතනය විසින් සමාලෝචනය කෙරේ. අයදුම්පත අනුමත කර සිසු අංකයක් නිකුත් කළ විට පමණක් ස්ථානය තහවුරු වේ.
- ලියාපදිංචියේදී දෙන තොරතුරු සත්‍ය සහ සම්පූර්ණ විය යුතුය. සම්බන්ධතා විස්තර වෙනස් වුවහොත් වහාම අපට දන්වන්න.
- පන්තියක් පිරී ඇති විට හෝ තොරතුරු අසම්පූර්ණ විට වැනි අවස්ථාවල ආයතනයට අයදුම්පතක් ප්‍රතික්ෂේප කළ හැකියි.
- වයස අවුරුදු 18 ට අඩු සිසුන් දෙමාපියෙකු හෝ භාරකරුවෙකු විසින් ලියාපදිංචි කළ යුතු අතර, සිසුවාගේ ගාස්තු සඳහා ඔවුන් වගකිව යුතුය.

## 2. ගාස්තු සහ ගෙවීම්
- සෑම පන්තියක, පාඨමාලාවක සහ පැකේජයක ගාස්තු වෙබ් අඩවියේ සහ සෑම ඉන්වොයිසියකම ශ්‍රී ලංකා රුපියල්වලින් දැක්වේ.
- මාසික පන්ති ගාස්තු ගෙවිය යුත්තේ [ADMIN REVIEW: ගෙවිය යුතු දිනය, උදා: සෑම මසකම 10 වන දින] ට පෙරය.
- ගාස්තුවක් ප්‍රමාද වුවහොත්, ආයතනයට සිහිකැඳවීම් යැවිය හැකි අතර [ADMIN REVIEW: උදා: දින 30] කට පසු ගෙවන තුරු මාර්ගගත පන්ති සහ පටිගත පාඩම් සඳහා ප්‍රවේශය අත්හිටුවිය හැකියි. නොගෙවූ ගාස්තු සඳහා භෞතික පැමිණීමේ නීති: [ADMIN REVIEW].
- සම්පූර්ණ කළ සෑම ගෙවීමකටම රිසිට්පතක් නිකුත් කෙරේ. ආපසු ගෙවීමේ ඉල්ලීම් සඳහා එය තබා ගන්න.
- ආපසු ගෙවීම් [මුදල් ආපසු ගෙවීමේ ප්‍රතිපත්තියට](/p/refunds) අනුව සිදු වේ.
- අවම වශයෙන් [ADMIN REVIEW: උදා: මාසයක] දැනුම්දීමකින් ගාස්තු වෙනස් කළ හැකියි.

## 3. පැමිණීම
- සිසුන් නිතිපතා සහ නියමිත වේලාවට පැමිණ, ඇතුළු වීමේදී සහ පිටවීමේදී QR කේතය ස්කෑන් කළ යුතුය.
- සිසුවාගේ QR කේතය සහ හැඳුනුම්පත පුද්ගලික වන අතර බෙදා නොගත යුතුය. නැති වූ කාඩ්පතක් කාර්යාලයට දන්වන්න.
- සිසුවෙකු දිගු කාලයක් නොපැමිණෙන්නේ නම් කල්තියා ආයතනයට දන්වන්න.

## 4. හැසිරීම
- සිසුන් පන්තියේදී, මාර්ගගතව සහ පණිවිඩවලදී ගුරුවරුන්ට, කාර්ය මණ්ඩලයට සහ අනෙක් සිසුන්ට ගෞරවයෙන් සැලකිය යුතුය.
- හිරිහැර කිරීම, අපයෝජනය, වෙනස්කම් කිරීම, වංචා කිරීම, දේපළවලට හානි කිරීම සහ හානිකර ද්‍රව්‍ය ළඟ තබා ගැනීම තහනම්ය.
- පන්තියේදී ජංගම දුරකථන භාවිතා කළ හැක්කේ ගුරුවරයාගේ අවසරය ඇතිව පමණි.
- බරපතළ හෝ නැවත නැවත සිදු වන විෂමාචාර සඳහා, සිසුවාට සහ දෙමාපියාට කියා සිටීමට අවස්ථාව දීමෙන් පසු, අවවාදයක්, දෙමාපියන් සමඟ හමුවක්, තාවකාලිකව අත්හිටුවීමක් හෝ ලියාපදිංචිය අවලංගු කිරීමක් සිදු විය හැකියි. [ADMIN REVIEW: විනය පියවර තහවුරු කරන්න.]

## 5. මාර්ගගත පන්ති සහ පටිගත පාඩම්
- මාර්ගගත පන්ති සබැඳි සහ පටිගත කිරීම් ලියාපදිංචි සිසුන්ට පමණි. ඒවා බෙදා ගැනීම, නැවත පටිගත කිරීම, බාගත කිරීම හෝ කොතැනක හෝ පළ කිරීම නොකරන්න.
- ඔබගේ සැබෑ නමින් සම්බන්ධ වන්න; කැමරාව සහ මයික්‍රොෆෝනය සුදුසු ලෙස භාවිතා කරන්න.
- පටිගත පාඩම් සඳහා ප්‍රවේශය සිසුවාගේ පැකේජයේ හෝ දායකත්වයේ කාලය තුළ පවතී.

## 6. විභාග, ප්‍රතිඵල සහ සහතික
- විභාග අවංකව කළ යුතුය. ප්‍රතිඵල portal එක හරහා සිසුවාට සහ දෙමාපියන්ට ලබා දේ.
- පාඨමාලා අවශ්‍යතා සපුරා ඇති විට සුදුසු පාඨමාලා සඳහා සහතික නිකුත් කරන අතර ඒවා මාර්ගගතව තහවුරු කළ හැකියි.

## 7. ගිණුම්
- ඔබගේ මුරපදය රහසිගතව තබා ගෙන, පොදු උපාංගවලින් ඉවත් වන්න (sign out). ඔබගේ ගිණුමේ ක්‍රියාකාරකම් සඳහා ඔබ වගකිව යුතුය.
- අනිසි ලෙස භාවිතා කරන හෝ අන් අයට අවදානමක් ඇති කරන ගිණුමක් ආයතනයට අත්හිටුවිය හැකියි.

## 8. බුද්ධිමය දේපළ
සටහන්, වීඩියෝ, ප්‍රශ්න පත්‍ර සහ අනෙකුත් ඉගෙනුම් ද්‍රව්‍ය ආයතනයට හෝ එහි ගුරුවරුන්ට අයත් වන අතර ලියාපදිංචි සිසුවාගේ පෞද්ගලික අධ්‍යයනය සඳහා පමණි.

## 9. වෙනස් කිරීම් සහ අවලංගු කිරීම්
අවශ්‍ය විට ආයතනයට කාලසටහන්, ගුරුවරුන් හෝ ස්ථාන වෙනස් කළ හැකි අතර, ලියාපදිංචි සිසුන්ට සහ දෙමාපියන්ට දැනුම් දෙනු ලැබේ. ආයතනය පන්තියක් අවලංගු කළහොත්, [මුදල් ආපසු ගෙවීමේ ප්‍රතිපත්තිය](/p/refunds) යටතේ සිසුන්ට ආදේශක පන්තියක් හෝ මුදල් ආපසු ලබා දෙනු ලැබේ.

## 10. වගකීම
ආයතනය තම පරිශ්‍රයේ සහ තම කටයුතුවලදී සිසුන් ගැන සාධාරණ සැලකිල්ලක් දක්වයි. පන්තියට ගෙන එන පෞද්ගලික භාණ්ඩ සඳහා ආයතනය වගකියන්නේ නැත. [ADMIN REVIEW: තහවුරු කරන්න.]

## 11. පාලන නීතිය සහ සම්බන්ධ වීම
මෙම නියම ශ්‍රී ලංකාවේ නීතියට යටත් වේ. ප්‍රශ්න සඳහා [සම්බන්ධ වීමේ පිටුව](/contact) බලන්න.`,
  },
  refunds: {
    seoTitleEn: 'Refund policy', seoTitleSi: 'මුදල් ආපසු ගෙවීමේ ප්‍රතිපත්තිය',
    seoDescEn: 'When and how fees paid to Sipsara Knowledge Hub can be refunded.',
    seoDescSi: 'සිප්සාරා දැනුම් කේන්ද්‍රයට ගෙවූ ගාස්තු ආපසු ගෙවිය හැකි අවස්ථා සහ ක්‍රමය.',
    bodyEn: `${NOTE_EN}

This policy explains when fees paid to Sipsara Knowledge Hub can be refunded and how to ask for a refund. Effective date: [ADMIN REVIEW: date of publication].

## Always refunded in full
- **A class or course cancelled by the institute** before it starts, when no replacement is accepted.
- **Duplicate or mistaken payments** — for example, the same invoice paid twice, or an amount paid above the invoice.
- **Payments taken in error** by the institute.

## Refunds on request
- **Withdrawal before the start**: if a student withdraws before the first session of a class or course, the fee is refunded [ADMIN REVIEW: in full / less an administration fee of Rs. …].
- **Withdrawal after the start**: monthly fees for a month that has already begun are [ADMIN REVIEW: not refundable / refunded for sessions not yet held]. Future months that have been paid in advance are refunded in full.
- **Recorded courses and packages**: refundable within [ADMIN REVIEW: e.g. 7 days] of purchase if less than [ADMIN REVIEW: e.g. 10%] of the lessons have been watched.
- **Sessions cancelled by the institute** during a month are made up with a replacement session; if that is not possible, the fee for that session is refunded or credited to the next invoice.

## Not refundable
- Sessions or months the student has already attended or had access to.
- Registration or admission fees, if any. [ADMIN REVIEW: confirm whether a registration fee exists.]
- Absences by the student, unless the institute agrees otherwise for medical or exceptional reasons (please provide supporting documents).
- Exam, certificate or material fees once the exam has been held or the item issued.

## How to request a refund
1. Contact the institute office (see the [contact page](/contact)) with the student number, receipt number and reason.
2. The institute reviews the request and replies within 7 working days.
3. Approved refunds are paid within 14 working days, by the original payment method where possible (online card payments are refunded to the same card), or in cash or bank transfer to the parent or guardian who paid.
4. A refund record is issued and kept with the original receipt.

## Questions or disagreements
If you disagree with a refund decision, ask for it to be reviewed by [ADMIN REVIEW: the director or manager]. Nothing in this policy limits your rights under the Consumer Affairs Authority Act of Sri Lanka.`,
    bodySi: `${NOTE_SI}

සිප්සාරා දැනුම් කේන්ද්‍රයට ගෙවූ ගාස්තු ආපසු ගෙවිය හැක්කේ කවදාද සහ ඉල්ලීම් කරන්නේ කෙසේද යන්න මෙම ප්‍රතිපත්තිය පැහැදිලි කරයි. බලාත්මක දිනය: [ADMIN REVIEW: ප්‍රකාශ කරන දිනය].

## සැමවිටම සම්පූර්ණයෙන් ආපසු ගෙවනු ලැබේ
- **ආයතනය විසින් අවලංගු කළ පන්තියක් හෝ පාඨමාලාවක්** — ආරම්භ වීමට පෙර, ආදේශකයක් පිළි නොගන්නා විට.
- **දෙවරක් හෝ වැරදීමකින් කළ ගෙවීම්** — උදා: එකම ඉන්වොයිසිය දෙවරක් ගෙවීම, හෝ ඉන්වොයිසියට වඩා වැඩියෙන් ගෙවීම.
- ආයතනය විසින් **වැරදීමකින් අය කළ** ගෙවීම්.

## ඉල්ලීම මත ආපසු ගෙවීම්
- **ආරම්භයට පෙර ඉවත් වීම**: පන්තියක හෝ පාඨමාලාවක පළමු පන්තියට පෙර සිසුවා ඉවත් වුවහොත් ගාස්තුව [ADMIN REVIEW: සම්පූර්ණයෙන් / රු. … ක පරිපාලන ගාස්තුවක් අඩු කර] ආපසු ගෙවනු ලැබේ.
- **ආරම්භයෙන් පසු ඉවත් වීම**: දැනටමත් ආරම්භ වූ මාසයක මාසික ගාස්තු [ADMIN REVIEW: ආපසු නොගෙවේ / තවම නොපැවැත්වූ පන්ති සඳහා ආපසු ගෙවේ]. කල්තියා ගෙවූ ඉදිරි මාස සඳහා සම්පූර්ණ මුදල ආපසු ගෙවනු ලැබේ.
- **පටිගත පාඨමාලා සහ පැකේජ**: මිලදී ගෙන [ADMIN REVIEW: උදා: දින 7] ක් ඇතුළත, පාඩම්වලින් [ADMIN REVIEW: උදා: 10%] කට වඩා අඩුවෙන් නරඹා ඇත්නම් ආපසු ගෙවිය හැකියි.
- මාසයක් තුළ **ආයතනය විසින් අවලංගු කළ පන්ති** ආදේශක පන්තියකින් පියවනු ලැබේ; එය කළ නොහැකි නම් එම පන්තියේ ගාස්තුව ආපසු ගෙවීම හෝ ඊළඟ ඉන්වොයිසියට බැර කිරීම සිදු කෙරේ.

## ආපසු නොගෙවන අවස්ථා
- සිසුවා දැනටමත් සහභාගී වූ හෝ ප්‍රවේශය ලැබූ පන්ති හෝ මාස.
- ලියාපදිංචි හෝ ඇතුළත් කිරීමේ ගාස්තු, ඇත්නම්. [ADMIN REVIEW: ලියාපදිංචි ගාස්තුවක් තිබේදැයි තහවුරු කරන්න.]
- වෛද්‍ය හෝ විශේෂ හේතු මත ආයතනය වෙනත් ලෙස එකඟ නොවන්නේ නම්, සිසුවාගේ නොපැමිණීම් (කරුණාකර සහාය ලේඛන ලබා දෙන්න).
- විභාගය පැවැත්වූ පසු හෝ අයිතමය නිකුත් කළ පසු විභාග, සහතික හෝ ද්‍රව්‍ය ගාස්තු.

## ඉල්ලීම් කරන ආකාරය
1. සිසු අංකය, රිසිට්පත් අංකය සහ හේතුව සමඟ ආයතන කාර්යාලය අමතන්න ([සම්බන්ධ වීමේ පිටුව](/contact) බලන්න).
2. ආයතනය ඉල්ලීම සමාලෝචනය කර වැඩ කරන දින 7 ක් ඇතුළත පිළිතුරු දෙයි.
3. අනුමත ආපසු ගෙවීම් වැඩ කරන දින 14 ක් ඇතුළත, හැකි නම් මුල් ගෙවීම් ක්‍රමයෙන්ම (මාර්ගගත කාඩ්පත් ගෙවීම් එම කාඩ්පතටම), නැත්නම් ගෙවූ දෙමාපියාට හෝ භාරකරුට මුදලින් හෝ බැංකු මාරුවකින් ගෙවනු ලැබේ.
4. ආපසු ගෙවීමේ වාර්තාවක් නිකුත් කර මුල් රිසිට්පත සමඟ තබා ගැනේ.

## ප්‍රශ්න හෝ එකඟ නොවීම්
ආපසු ගෙවීමේ තීරණයකට ඔබ එකඟ නොවේ නම්, එය [ADMIN REVIEW: අධ්‍යක්ෂ හෝ කළමනාකරු] විසින් නැවත සලකා බැලීමට ඉල්ලන්න. ශ්‍රී ලංකා පාරිභෝගික කටයුතු අධිකාරී පනත යටතේ ඔබට ඇති අයිතිවාසිකම් මෙම ප්‍රතිපත්තියෙන් සීමා නොවේ.`,
  },
  safety: {
    seoTitleEn: 'Student safety and child protection', seoTitleSi: 'සිසු ආරක්ෂාව සහ ළමා ආරක්ෂණය',
    seoDescEn: 'How Sipsara Knowledge Hub keeps students safe in class and online, and how to raise a concern.',
    seoDescSi: 'සිප්සාරා දැනුම් කේන්ද්‍රය පන්තියේදී සහ මාර්ගගතව සිසුන් ආරක්ෂිතව තබා ගන්නා ආකාරය සහ ගැටලුවක් දැනුම් දෙන ආකාරය.',
    bodyEn: `${NOTE_EN}

The safety and wellbeing of every student comes first at Sipsara Knowledge Hub. This policy applies to all staff, teachers, volunteers, students and visitors, in the institute and online. Effective date: [ADMIN REVIEW: date of publication].

## Our commitments
- Every child is treated with respect and protected from physical, emotional and sexual abuse, neglect, bullying and discrimination.
- Corporal punishment and humiliating treatment are never used.
- Every concern is taken seriously, recorded, and handled quickly and confidentially, sharing information only with those who need to know.
- We work with parents, and with the authorities when a child may be at risk.

## Staff and teachers
- Staff and teachers follow a code of conduct: professional behaviour, no private relationships with students, no gifts or favours, and no physical contact beyond what is appropriate.
- [ADMIN REVIEW: background checks, e.g. police clearance report for staff who work with children, and references.]
- Staff are not alone with a single student in a closed room; one-to-one help happens in open or visible spaces.

## Arrival, departure and attendance
- Students check in and out with their personal QR code, so the institute knows who is on the premises. Parents can choose to receive arrival and departure alerts.
- Students leave only at the end of class unless a parent or guardian has informed the institute. [ADMIN REVIEW: pick-up arrangements for younger students and who may collect a child.]
- If a student does not arrive or leave as expected, staff follow up with the parent.

## Online safety
- Online classes run only through the institute's official links, for enrolled students.
- Teachers contact students only through official channels (the portal, class groups managed by the institute, or a parent's number). Private one-to-one messaging with students is not allowed.
- Recordings and student images are used only for teaching and never shared publicly without a parent's written consent.
- Students must not share personal information, links or recordings, and should tell a teacher or parent about anything online that makes them uncomfortable.

## Premises and emergencies
- Classrooms are kept clean and safe; hazards are reported and fixed promptly.
- [ADMIN REVIEW: first-aid arrangements and the trained person.]
- [ADMIN REVIEW: fire and evacuation plan, and how often it is practised.]
- In an emergency, staff call 119 (police) or 1990 (Suwa Seriya ambulance) and inform the parent at once.

## Health and medical needs
Parents should tell the institute about any allergy, medical condition or special need so that staff can support the student. This information is kept confidential.

## Raising a concern
Any student, parent, staff member or visitor who is worried about a child's safety should tell the institute's designated safeguarding person straight away: [ADMIN REVIEW: name, phone and email]. You can also report directly to:
- **National Child Protection Authority — 1929** (free child helpline, 24 hours)
- **Police emergency — 119**

The institute will act to protect the child first, record the concern, inform parents where safe to do so, and report to the NCPA or police when required by law. No one who raises a concern in good faith will be punished for it.

## Review
This policy is reviewed every year and after any serious incident.`,
    bodySi: `${NOTE_SI}

සිප්සාරා දැනුම් කේන්ද්‍රයේදී සෑම සිසුවෙකුගේම ආරක්ෂාව සහ යහපැවැත්ම මුල් තැන ගනී. මෙම ප්‍රතිපත්තිය ආයතනය තුළ සහ මාර්ගගතව සියලු කාර්ය මණ්ඩලයට, ගුරුවරුන්ට, ස්වේච්ඡා සේවකයන්ට, සිසුන්ට සහ අමුත්තන්ට අදාළ වේ. බලාත්මක දිනය: [ADMIN REVIEW: ප්‍රකාශ කරන දිනය].

## අපගේ කැපවීම
- සෑම දරුවෙකුටම ගෞරවයෙන් සලකන අතර ශාරීරික, මානසික සහ ලිංගික අපයෝජන, නොසලකා හැරීම, හිරිහැර සහ වෙනස්කම්වලින් ආරක්ෂා කෙරේ.
- ශාරීරික දඬුවම් සහ අවමන් කරන සැලකීම් කිසි විටෙක භාවිතා නොකෙරේ.
- සෑම ගැටලුවක්ම බැරෑරුම් ලෙස සලකා, සටහන් කර, ඉක්මනින් සහ රහසිගතව හසුරුවන අතර, තොරතුරු බෙදා ගන්නේ දැනගත යුතු අය සමඟ පමණි.
- අපි දෙමාපියන් සමඟද, දරුවෙකු අවදානමක සිටිය හැකි විට බලධාරීන් සමඟද කටයුතු කරමු.

## කාර්ය මණ්ඩලය සහ ගුරුවරු
- කාර්ය මණ්ඩලය සහ ගුරුවරු චර්යා සංග්‍රහයක් අනුගමනය කරයි: වෘත්තීය හැසිරීම, සිසුන් සමඟ පෞද්ගලික සබඳතා නොමැති වීම, තෑගි හෝ අනුග්‍රහ නොමැති වීම, සහ සුදුසු සීමාවෙන් ඔබ්බට ශාරීරික ස්පර්ශයක් නොමැති වීම.
- [ADMIN REVIEW: පසුබිම් පරීක්ෂා, උදා: ළමුන් සමඟ වැඩ කරන කාර්ය මණ්ඩලය සඳහා පොලිස් වාර්තාව සහ නිර්දේශ.]
- කාර්ය මණ්ඩලය වසා ඇති කාමරයක එක් සිසුවෙකු සමඟ තනිව නොසිටී; තනි තනිව උදව් කිරීම විවෘත හෝ පෙනෙන ස්ථානවල සිදු වේ.

## පැමිණීම, පිටවීම සහ පැමිණීම සටහන් කිරීම
- සිසුන් තම පුද්ගලික QR කේතයෙන් ඇතුළු වීම සහ පිටවීම සටහන් කරන බැවින් පරිශ්‍රයේ සිටින්නේ කවුදැයි ආයතනය දනී. දෙමාපියන්ට පැමිණීමේ සහ පිටවීමේ දැනුම්දීම් ලබා ගැනීමට තෝරා ගත හැකියි.
- දෙමාපියෙකු හෝ භාරකරුවෙකු ආයතනයට දන්වා නැත්නම් සිසුන් පිටව යන්නේ පන්තිය අවසානයේ පමණි. [ADMIN REVIEW: බාල සිසුන් රැගෙන යාමේ විධිවිධාන සහ දරුවෙකු රැගෙන යා හැක්කේ කාටද.]
- සිසුවෙකු අපේක්ෂිත පරිදි නොපැමිණියහොත් හෝ පිටව නොගියහොත් කාර්ය මණ්ඩලය දෙමාපියා සමඟ සම්බන්ධ වේ.

## මාර්ගගත ආරක්ෂාව
- මාර්ගගත පන්ති පවත්වන්නේ ලියාපදිංචි සිසුන් සඳහා ආයතනයේ නිල සබැඳි හරහා පමණි.
- ගුරුවරු සිසුන් අමතන්නේ නිල මාර්ග (portal එක, ආයතනය කළමනාකරණය කරන පන්ති කණ්ඩායම්, හෝ දෙමාපියෙකුගේ අංකය) හරහා පමණි. සිසුන් සමඟ පෞද්ගලික තනි පණිවිඩ තහනම්ය.
- පටිගත කිරීම් සහ සිසු ඡායාරූප ඉගැන්වීම සඳහා පමණක් භාවිතා කරන අතර දෙමාපියෙකුගේ ලිඛිත එකඟතාවකින් තොරව කිසි විටෙක ප්‍රසිද්ධියේ බෙදා නොහරිනු ලැබේ.
- සිසුන් පුද්ගලික තොරතුරු, සබැඳි හෝ පටිගත කිරීම් බෙදා නොගත යුතු අතර, මාර්ගගතව අපහසුතාවක් ඇති කරන ඕනෑම දෙයක් ගැන ගුරුවරයෙකුට හෝ දෙමාපියෙකුට කිව යුතුය.

## පරිශ්‍රය සහ හදිසි අවස්ථා
- පන්ති කාමර පිරිසිදුව සහ ආරක්ෂිතව තබා ඇත; අනතුරුදායක දේ වාර්තා කර ඉක්මනින් නිවැරදි කෙරේ.
- [ADMIN REVIEW: ප්‍රථමාධාර විධිවිධාන සහ පුහුණු පුද්ගලයා.]
- [ADMIN REVIEW: ගිනි සහ ඉවත් කිරීමේ සැලැස්ම සහ එය පුහුණු කරන වාර ගණන.]
- හදිසි අවස්ථාවකදී කාර්ය මණ්ඩලය 119 (පොලිසිය) හෝ 1990 (සුව සැරිය ගිලන් රථ) අමතා වහාම දෙමාපියාට දන්වයි.

## සෞඛ්‍ය සහ වෛද්‍ය අවශ්‍යතා
කාර්ය මණ්ඩලයට සිසුවාට සහාය වීමට හැකි වන පරිදි, ඕනෑම අසාත්මිකතාවක්, රෝගී තත්ත්වයක් හෝ විශේෂ අවශ්‍යතාවක් ගැන දෙමාපියන් ආයතනයට දැනුම් දිය යුතුය. මෙම තොරතුරු රහසිගතව තබා ගැනේ.

## ගැටලුවක් දැනුම් දීම
දරුවෙකුගේ ආරක්ෂාව ගැන සැලකිලිමත් වන ඕනෑම සිසුවෙක්, දෙමාපියෙක්, කාර්ය මණ්ඩල සාමාජිකයෙක් හෝ අමුත්තෙක් වහාම ආයතනයේ නම් කළ ළමා ආරක්ෂණ නිලධාරියාට දැනුම් දිය යුතුය: [ADMIN REVIEW: නම, දුරකථනය සහ ඊමේල්]. ඔබට සෘජුවම මෙයටද වාර්තා කළ හැකියි:
- **ජාතික ළමා ආරක්ෂණ අධිකාරිය — 1929** (නොමිලේ, පැය 24 ළමා උපකාරක සේවය)
- **පොලිස් හදිසි ඇමතුම් — 119**

ආයතනය පළමුව දරුවා ආරක්ෂා කිරීමට ක්‍රියා කර, ගැටලුව සටහන් කර, ආරක්ෂිත නම් දෙමාපියන්ට දන්වා, නීතියෙන් අවශ්‍ය විට ජාතික ළමා ආරක්ෂණ අධිකාරියට හෝ පොලිසියට වාර්තා කරයි. සද්භාවයෙන් ගැටලුවක් මතු කරන කිසිවෙකුට ඒ සඳහා දඬුවම් නොකෙරේ.

## සමාලෝචනය
මෙම ප්‍රතිපත්තිය වාර්ෂිකව සහ ඕනෑම බරපතළ සිදුවීමකින් පසු සමාලෝචනය කෙරේ.`,
  },
};

const h = (s) => createHash('sha256').update(s ?? '').digest('hex').slice(0, 16);

if (process.argv[1]?.endsWith('cms-policies.mjs')) {
  const dry = process.argv.includes('--dry-run');
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient();
  const out = [];
  for (const [slug, p] of Object.entries(POLICIES)) {
    const row = await db.cmsPage.findUnique({ where: { slug } });
    if (!row) { if (!dry) await db.cmsPage.create({ data: { slug, isPublished: false, titleEn: p.seoTitleEn, titleSi: p.seoTitleSi, ...p } }); out.push({ slug, action: dry ? 'would create' : 'created (draft)' }); continue; }
    const untouched = !row.isPublished && h(row.bodyEn) === FIRST_DRAFT[slug][0] && h(row.bodySi) === FIRST_DRAFT[slug][1];
    if (!untouched) { out.push({ slug, action: 'kept (edited or published by an administrator)' }); continue; }
    if (!dry) await db.cmsPage.update({ where: { slug }, data: { ...p, isPublished: false } });
    out.push({ slug, action: dry ? 'would update draft' : 'updated draft (still unpublished)' });
  }
  console.log(JSON.stringify(out));
  await db.$disconnect();
}
