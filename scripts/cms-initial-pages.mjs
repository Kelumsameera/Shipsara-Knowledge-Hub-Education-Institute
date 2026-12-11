// Initial public-page content for the CMS (Admin → Pages).
// - Creates a page ONLY when that slug does not exist yet: never overwrites anything an administrator saved.
// - About and FAQ describe the institute and how this system actually works (no invented achievements,
//   qualifications, facilities or figures). They are published.
// - Privacy, Terms, Refunds and Safety are legal/policy texts: they are saved as UNPUBLISHED drafts for the
//   institute to review, complete and publish. Until then the site shows a "being prepared" note.
// Usage (from packages/database): node --env-file=../../.env ../../scripts/cms-initial-pages.mjs [--dry-run]
import { createRequire } from 'node:module';
const require = createRequire(new URL('../packages/database/package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');

const DRAFT_EN = '> DRAFT for institute review. Check every point, fill in the details marked [ ], then publish in Admin → Pages.';
const DRAFT_SI = '> ආයතනයේ සමාලෝචනය සඳහා කෙටුම්පතකි. සෑම කරුණක්ම පරීක්ෂා කර [ ] ලෙස සලකුණු කළ විස්තර පුරවා, Admin → Pages හි ප්‍රකාශ කරන්න.';

export const PAGES = [
  {
    slug: 'about', isPublished: true, heroImage: '/brand/classroom-learning.png',
    titleEn: 'About Sipsara Knowledge Hub', titleSi: 'සිප්සාරා දැනුම් කේන්ද්‍රය ගැන',
    seoTitleEn: 'About us', seoTitleSi: 'අප ගැන',
    seoDescEn: 'Sipsara Knowledge Hub in Mahiyanganaya: classes and courses in English and Sinhala, with QR attendance, parent updates and online learning.',
    seoDescSi: 'මහියංගණයේ සිප්සාරා දැනුම් කේන්ද්‍රය: සිංහල සහ ඉංග්‍රීසි මාධ්‍යයෙන් පන්ති සහ පාඨමාලා, QR පැමිණීම, දෙමාපිය දැනුම්දීම් සහ මාර්ගගත ඉගෙනුම.',
    bodyEn: `Sipsara Knowledge Hub is a learning centre in Mahiyanganaya that helps students build practical knowledge and confidence, in Sinhala and English. Our message to every learner is simple: **"හීන විතරක් අරන් එන්න" — just bring your dreams.**

## Who we are
We run classes and courses for school students and young learners, including spoken English, computer skills, coding for children and school ICT. Every programme, schedule and fee is listed on our [courses](/courses) and [classes](/classes) pages.

## Our vision
A community where every student, wherever they start from, can learn with confidence and turn their goals into real skills.

## Our mission
- Teach clearly, in the language each student understands best
- Keep parents informed about attendance, progress and payments
- Make learning possible both in the classroom and online
- Treat every student with care, respect and fairness

## How we teach
1. **Learn step by step** — lessons build from the basics, with practice in every class.
2. **Practise and get feedback** — assignments and exams are marked, and results are shared with students and parents.
3. **Learn anywhere** — selected classes run online, and courses can include recorded lessons to revise at home.
4. **Stay connected** — parents receive attendance and important updates by app, email or SMS.

## Our values
- **Care** — every student matters
- **Honesty** — clear fees, clear rules, clear communication
- **Discipline** — regular attendance and steady effort
- **Respect** — for students, parents, teachers and each other

## How the institute works
- **Admission with approval** — you apply online, and the institute reviews and approves each application before a student ID is issued.
- **QR attendance** — approved students scan their QR code when entering and leaving class; parents can be notified.
- **Student and parent portals** — timetables, assignments, results, invoices and receipts in one place.
- **Certificates** — issued for eligible courses and verifiable online.

## Visit or contact us
Find our address, opening hours and map on the [contact page](/contact), or message us on WhatsApp.`,
    bodySi: `සිප්සාරා දැනුම් කේන්ද්‍රය මහියංගණයේ පිහිටි අධ්‍යාපන ආයතනයකි. සිසුන්ට ප්‍රායෝගික දැනුම සහ ආත්ම විශ්වාසය ගොඩනඟා ගැනීමට අපි සිංහල සහ ඉංග්‍රීසි මාධ්‍යයෙන් සහාය දෙමු. සෑම සිසුවෙකුටම අපගේ පණිවිඩය සරලයි: **"හීන විතරක් අරන් එන්න."**

## අප කවුද
පාසල් සිසුන් සහ තරුණ ඉගෙනුම්කරුවන් සඳහා ඉංග්‍රීසි කථනය, පරිගණක දැනුම, ළමුන් සඳහා කේතකරණය සහ පාසල් ICT ඇතුළු පන්ති සහ පාඨමාලා අපි පවත්වමු. සෑම වැඩසටහනක්ම, කාලසටහන් සහ ගාස්තු අපගේ [පාඨමාලා](/courses) සහ [පන්ති](/classes) පිටුවල දැක්වේ.

## අපගේ දැක්ම
ඕනෑම තැනකින් ආරම්භ කරන සෑම සිසුවෙකුටම විශ්වාසයෙන් ඉගෙන ගෙන තම ඉලක්ක සැබෑ කුසලතා බවට පත් කර ගත හැකි ප්‍රජාවක්.

## අපගේ මෙහෙවර
- සෑම සිසුවෙකුටම හොඳින් තේරෙන භාෂාවෙන් පැහැදිලිව ඉගැන්වීම
- පැමිණීම, ප්‍රගතිය සහ ගෙවීම් ගැන දෙමාපියන් දැනුවත් කිරීම
- පන්ති කාමරයේ මෙන්ම මාර්ගගතවද ඉගෙනීමට අවස්ථාව සැලසීම
- සෑම සිසුවෙකුටම සැලකිල්ලෙන්, ගෞරවයෙන් සහ සාධාරණව සැලකීම

## අපි උගන්වන ආකාරය
1. **පියවරෙන් පියවර** — මූලික කරුණුවල සිට ගොඩනැඟෙන පාඩම්, සෑම පන්තියකම පුහුණුව සමඟ.
2. **පුහුණුව සහ ප්‍රතිපෝෂණ** — පැවරුම් සහ විභාග ලකුණු කර, ප්‍රතිඵල සිසුන්ට සහ දෙමාපියන්ට ලබා දේ.
3. **ඕනෑම තැනක සිට** — තෝරාගත් පන්ති මාර්ගගතව පැවැත්වෙන අතර, පාඨමාලාවල නිවසේ සිට පුනරීක්ෂණයට පටිගත පාඩම් ද තිබිය හැකියි.
4. **නිරන්තර සම්බන්ධතාව** — පැමිණීම සහ වැදගත් දැනුම්දීම් දෙමාපියන්ට app, ඊමේල් හෝ SMS මඟින්.

## අපගේ වටිනාකම්
- **සැලකිල්ල** — සෑම සිසුවෙක්ම වැදගත්
- **අවංකභාවය** — පැහැදිලි ගාස්තු, පැහැදිලි නීති, පැහැදිලි සන්නිවේදනය
- **විනය** — නිතිපතා පැමිණීම සහ නොකඩවා උත්සාහය
- **ගෞරවය** — සිසුන්ට, දෙමාපියන්ට, ගුරුවරුන්ට සහ එකිනෙකාට

## ආයතනය ක්‍රියා කරන ආකාරය
- **අනුමැතිය සහිත ඇතුළත් කිරීම** — මාර්ගගතව අයදුම් කළ පසු, ආයතනය සෑම අයදුම්පතක්ම සමාලෝචනය කර අනුමත කළ පසුවයි සිසු අංකය නිකුත් කරන්නේ.
- **QR පැමිණීම** — අනුමත සිසුන් පන්තියට ඇතුළු වන විට සහ පිටවන විට QR කේතය ස්කෑන් කරයි; දෙමාපියන්ට දැනුම් දිය හැකියි.
- **සිසු සහ දෙමාපිය ද්වාර** — කාලසටහන්, පැවරුම්, ප්‍රතිඵල, ඉන්වොයිසි සහ රිසිට්පත් එකම තැනක.
- **සහතික** — සුදුසු පාඨමාලා සඳහා නිකුත් කරන අතර මාර්ගගතව තහවුරු කළ හැකියි.

## අප වෙත පැමිණෙන්න
අපගේ ලිපිනය, විවෘත වේලාවන් සහ සිතියම [සම්බන්ධ වීමේ පිටුවේ](/contact) ඇත; නැත්නම් WhatsApp හරහා පණිවිඩයක් එවන්න.`,
  },
  {
    slug: 'faq', isPublished: true,
    titleEn: 'Frequently asked questions', titleSi: 'නිතර අසන ප්‍රශ්න',
    seoTitleEn: 'FAQ', seoTitleSi: 'නිතර අසන ප්‍රශ්න',
    seoDescEn: 'Answers about registration, classes, payments, QR attendance and online learning at Sipsara Knowledge Hub.',
    seoDescSi: 'ලියාපදිංචිය, පන්ති, ගෙවීම්, QR පැමිණීම සහ මාර්ගගත ඉගෙනුම ගැන පිළිතුරු.',
    bodyEn: `Quick answers to the questions students and parents ask most. Can't find yours? [Contact us](/contact).

## Registration
### How do I register a student?
Fill in the [online registration form](/register) with the student's and a parent's or guardian's details. You will receive a confirmation, and the institute reviews every application.

### When can the student start using the portal?
After the institute approves the application. The student then receives a student number (for example SKH-2026-000123) and an invitation to set a password. The parent receives an invitation too.

### Can I register more than one child?
Yes. Submit one application for each child, using the same parent phone number; the children are linked to the same parent account after approval.

## Classes and courses
### Where can I see classes, times and fees?
On the [classes](/classes) and [courses](/courses) pages. Each class shows its subject, grade, schedule and monthly fee.

### What happens if a class is cancelled or rescheduled?
Enrolled students and parents are notified by the system as soon as the change is made.

## Attendance
### How does QR attendance work?
Each approved student has a personal QR code in the student portal and on the student ID card. It is scanned when the student enters and leaves class.

### Will parents know when their child arrives?
Yes. Parents who choose to receive attendance alerts are notified at check-in and check-out.

### Can applicants who are not yet approved use the QR code?
No. QR attendance and student ID cards are only available after approval.

## Payments
### How do I pay fees?
Invoices appear in the parent and student portals. You can pay at the institute; where online payment is enabled, you can also pay online. A receipt is issued for every completed payment.

### Will I get reminders?
Yes. Invoices and overdue-fee reminders are sent to the parent account, and subscription-ending notices are sent before access ends.

### What is the refund policy?
See the [refund policy](/p/refunds) page, or ask the institute office.

## Online learning
### How do online classes work?
Online classes use Zoom. The join link appears in the portal for enrolled students shortly before the class.

### Are lessons recorded?
Some courses include recorded lessons that students can watch in the portal during their access period. A class recording is shared when it is available.

## Accounts and security
### I forgot my password. What do I do?
Use [Forgot password](/forgot-password) on the sign-in page. A reset link is sent to the email (or phone) on the account and is valid for a short time.

### Who can see my child's information?
Only the institute staff who need it, the student, and the parents or guardians verified by the institute. See the [privacy policy](/p/privacy).`,
    bodySi: `සිසුන් සහ දෙමාපියන් බොහෝ විට අසන ප්‍රශ්නවලට කෙටි පිළිතුරු. ඔබේ ප්‍රශ්නය මෙහි නැත්නම් [අපව අමතන්න](/contact).

## ලියාපදිංචිය
### සිසුවෙකු ලියාපදිංචි කරන්නේ කෙසේද?
සිසුවාගේ සහ දෙමාපියෙකුගේ හෝ භාරකරුවෙකුගේ විස්තර සමඟ [මාර්ගගත ලියාපදිංචි පෝරමය](/register) පුරවන්න. ඔබට තහවුරු කිරීමක් ලැබෙන අතර, ආයතනය සෑම අයදුම්පතක්ම සමාලෝචනය කරයි.

### සිසුවාට portal එක භාවිතා කළ හැක්කේ කවදාද?
ආයතනය අයදුම්පත අනුමත කළ පසුව. එවිට සිසුවාට සිසු අංකයක් (උදා: SKH-2026-000123) සහ මුරපදයක් සකසා ගැනීමට ආරාධනාවක් ලැබේ. දෙමාපියාටද ආරාධනාවක් ලැබේ.

### දරුවන් කිහිප දෙනෙකු ලියාපදිංචි කළ හැකිද?
ඔව්. එකම දෙමාපිය දුරකථන අංකය භාවිතා කර සෑම දරුවෙකු සඳහාම වෙනම අයදුම්පතක් යොමු කරන්න; අනුමත කළ පසු දරුවන් එකම දෙමාපිය ගිණුමට සම්බන්ධ වේ.

## පන්ති සහ පාඨමාලා
### පන්ති, වේලාවන් සහ ගාස්තු බලන්නේ කොහෙන්ද?
[පන්ති](/classes) සහ [පාඨමාලා](/courses) පිටුවල. සෑම පන්තියකම විෂය, ශ්‍රේණිය, කාලසටහන සහ මාසික ගාස්තුව දැක්වේ.

### පන්තියක් අවලංගු කළොත් හෝ කල් දැමුවොත් කුමක් වේද?
වෙනස් කළ වහාම ලියාපදිංචි සිසුන්ට සහ දෙමාපියන්ට පද්ධතිය මඟින් දැනුම් දෙනු ලැබේ.

## පැමිණීම
### QR පැමිණීම ක්‍රියා කරන්නේ කෙසේද?
අනුමත සෑම සිසුවෙකුටම සිසු portal එකේ සහ සිසු හැඳුනුම්පතේ පුද්ගලික QR කේතයක් ඇත. සිසුවා පන්තියට ඇතුළු වන විට සහ පිටවන විට එය ස්කෑන් කරයි.

### දරුවා පැමිණි විට දෙමාපියන්ට දැනගත හැකිද?
ඔව්. පැමිණීමේ දැනුම්දීම් ලබා ගැනීමට තෝරාගත් දෙමාපියන්ට ඇතුළු වීමේදී සහ පිටවීමේදී දැනුම් දෙනු ලැබේ.

### තවම අනුමත නොකළ අයදුම්කරුවන්ට QR කේතය භාවිතා කළ හැකිද?
නැහැ. QR පැමිණීම සහ සිසු හැඳුනුම්පත් ලබා දෙන්නේ අනුමත කිරීමෙන් පසුව පමණි.

## ගෙවීම්
### ගාස්තු ගෙවන්නේ කෙසේද?
ඉන්වොයිසි දෙමාපිය සහ සිසු portal වල දිස් වේ. ආයතනයේදී ගෙවිය හැකි අතර, මාර්ගගත ගෙවීම් සක්‍රීය කර ඇති විට මාර්ගගතවද ගෙවිය හැකියි. සම්පූර්ණ කළ සෑම ගෙවීමකටම රිසිට්පතක් නිකුත් කෙරේ.

### සිහිකැඳවීම් ලැබේද?
ඔව්. ඉන්වොයිසි සහ ප්‍රමාද ගාස්තු සිහිකැඳවීම් දෙමාපිය ගිණුමට එවන අතර, ප්‍රවේශය අවසන් වීමට පෙර දායකත්වය අවසන් වන බවට දැනුම් දෙනු ලැබේ.

### මුදල් ආපසු ගෙවීමේ ප්‍රතිපත්තිය කුමක්ද?
[මුදල් ආපසු ගෙවීමේ ප්‍රතිපත්තිය](/p/refunds) පිටුව බලන්න, නැත්නම් ආයතන කාර්යාලයෙන් විමසන්න.

## මාර්ගගත ඉගෙනුම
### මාර්ගගත පන්ති ක්‍රියා කරන්නේ කෙසේද?
මාර්ගගත පන්ති Zoom හරහා පැවැත්වේ. පන්තියට මඳ වේලාවකට පෙර ලියාපදිංචි සිසුන්ට portal එකේ සම්බන්ධ වීමේ සබැඳිය දිස් වේ.

### පාඩම් පටිගත කරනවාද?
සමහර පාඨමාලාවල ප්‍රවේශ කාලය තුළ portal එකෙන් නැරඹිය හැකි පටිගත පාඩම් ඇත. පන්ති පටිගත කිරීමක් ලබාගත හැකි වූ විට එය බෙදා දෙනු ලැබේ.

## ගිණුම් සහ ආරක්ෂාව
### මුරපදය අමතක වුණා. කුමක් කරන්නද?
පුරනය වීමේ පිටුවේ [මුරපදය අමතකද](/forgot-password) භාවිතා කරන්න. ගිණුමේ ඇති ඊමේල් (හෝ දුරකථනය) වෙත කෙටි කාලයක් වලංගු සබැඳියක් එවනු ලැබේ.

### මගේ දරුවාගේ තොරතුරු දකින්නේ කාටද?
අවශ්‍ය ආයතන කාර්ය මණ්ඩලයට, සිසුවාට සහ ආයතනය විසින් තහවුරු කළ දෙමාපියන්ට හෝ භාරකරුවන්ට පමණි. [පෞද්ගලිකත්ව ප්‍රතිපත්තිය](/p/privacy) බලන්න.`,
  },
  {
    slug: 'privacy', isPublished: false,
    titleEn: 'Privacy policy', titleSi: 'පෞද්ගලිකත්ව ප්‍රතිපත්තිය',
    bodyEn: `${DRAFT_EN}

This policy explains what personal information Sipsara Knowledge Hub collects, why, and how it is protected. Last updated: [date].

## What we collect
- Student details given at registration: name, date of birth, grade, school, contact details and photograph
- Parent or guardian details: name, relationship, phone number and email
- Learning records: attendance (QR check-in and check-out times), assignments, exam results and certificates
- Payment records: invoices, payments and receipts (card details are handled by the payment provider, not stored by us)
- Messages you send us through the contact form

## Why we use it
- To review applications, enrol students and run classes
- To record attendance and inform parents
- To manage fees, invoices and receipts
- To send important notices by app, email or SMS

## Who can see it
Only authorised institute staff who need it for their role, the student, and parents or guardians verified by the institute. We do not sell personal information. Service providers we use: [list, e.g. email, SMS, online payment, video classes].

## How long we keep it
[Retention period, e.g. while the student is enrolled and for N years afterwards.]

## Your rights
You may ask to see or correct the information we hold, or ask us to delete it where the law allows. Contact: [email / phone].`,
    bodySi: `${DRAFT_SI}

සිප්සාරා දැනුම් කේන්ද්‍රය එකතු කරන පුද්ගලික තොරතුරු මොනවාද, ඇයි, සහ ඒවා ආරක්ෂා කරන්නේ කෙසේද යන්න මෙම ප්‍රතිපත්තිය පැහැදිලි කරයි. අවසන් යාවත්කාලීන කළේ: [දිනය].

## අප එකතු කරන තොරතුරු
- ලියාපදිංචියේදී දෙන සිසු විස්තර: නම, උපන් දිනය, ශ්‍රේණිය, පාසල, සම්බන්ධතා විස්තර සහ ඡායාරූපය
- දෙමාපිය හෝ භාරකරු විස්තර: නම, සම්බන්ධතාව, දුරකථන අංකය සහ ඊමේල්
- ඉගෙනුම් වාර්තා: පැමිණීම (QR ඇතුළු වීමේ සහ පිටවීමේ වේලාවන්), පැවරුම්, විභාග ප්‍රතිඵල සහ සහතික
- ගෙවීම් වාර්තා: ඉන්වොයිසි, ගෙවීම් සහ රිසිට්පත් (කාඩ්පත් විස්තර ගෙවීම් සේවා සපයන්නා විසින් හසුරුවයි; අප ගබඩා නොකරයි)
- සම්බන්ධ වීමේ පෝරමය හරහා ඔබ එවන පණිවිඩ

## අප එය භාවිතා කරන්නේ ඇයි
- අයදුම්පත් සමාලෝචනය කිරීමට, සිසුන් ඇතුළත් කිරීමට සහ පන්ති පැවැත්වීමට
- පැමිණීම සටහන් කර දෙමාපියන්ට දැනුම් දීමට
- ගාස්තු, ඉන්වොයිසි සහ රිසිට්පත් කළමනාකරණයට
- app, ඊමේල් හෝ SMS මඟින් වැදගත් දැනුම්දීම් යැවීමට

## එය දැකිය හැක්කේ කාටද
තම රාජකාරියට අවශ්‍ය බලයලත් ආයතන කාර්ය මණ්ඩලයට, සිසුවාට සහ ආයතනය විසින් තහවුරු කළ දෙමාපියන්ට හෝ භාරකරුවන්ට පමණි. අපි පුද්ගලික තොරතුරු විකුණන්නේ නැත. අප භාවිතා කරන සේවා සපයන්නන්: [ලැයිස්තුව].

## තබා ගන්නා කාලය
[රඳවා තබා ගන්නා කාලය.]

## ඔබගේ අයිතිවාසිකම්
අප සතු තොරතුරු බැලීමට හෝ නිවැරදි කිරීමට, නැත්නම් නීතිය ඉඩ දෙන විට මකා දැමීමට ඉල්ලිය හැකියි. සම්බන්ධ වන්න: [ඊමේල් / දුරකථනය].`,
  },
  {
    slug: 'terms', isPublished: false,
    titleEn: 'Terms and conditions', titleSi: 'නියම සහ කොන්දේසි',
    bodyEn: `${DRAFT_EN}

These terms apply to students, parents and guardians who use Sipsara Knowledge Hub's classes, courses, website and portals. Last updated: [date].

## Admission
- Every application is reviewed. A place is confirmed only when the institute approves it and issues a student number.
- Information given at registration must be accurate.

## Fees and payments
- Fees are shown on each class or course and on invoices. [Due date rule, e.g. monthly fees are due by the N-th of each month.]
- [Rules for late payment and suspension of access.]
- Refunds follow the [refund policy](/p/refunds).

## Attendance and conduct
- Students should attend regularly and scan their QR code on entry and exit.
- Respectful behaviour is expected in class, online and in all messages. [Disciplinary process.]

## Online classes and recorded lessons
- Join links and recordings are for enrolled students only and must not be shared or re-recorded.
- Access to recorded lessons lasts for the period of the student's package or subscription.

## Accounts
- Keep your password private. The institute may suspend an account that is misused.

## Changes
The institute may update class schedules, fees or these terms with notice to students and parents. [Contact for questions.]`,
    bodySi: `${DRAFT_SI}

සිප්සාරා දැනුම් කේන්ද්‍රයේ පන්ති, පාඨමාලා, වෙබ් අඩවිය සහ portal භාවිතා කරන සිසුන්, දෙමාපියන් සහ භාරකරුවන්ට මෙම නියම අදාළ වේ. අවසන් යාවත්කාලීන කළේ: [දිනය].

## ඇතුළත් කිරීම
- සෑම අයදුම්පතක්ම සමාලෝචනය කෙරේ. ආයතනය අනුමත කර සිසු අංකයක් නිකුත් කළ විට පමණක් ස්ථානය තහවුරු වේ.
- ලියාපදිංචියේදී දෙන තොරතුරු නිවැරදි විය යුතුය.

## ගාස්තු සහ ගෙවීම්
- ගාස්තු සෑම පන්තියකම හෝ පාඨමාලාවකම සහ ඉන්වොයිසිවල දැක්වේ. [ගෙවිය යුතු දින නීතිය.]
- [ප්‍රමාද ගෙවීම් සහ ප්‍රවේශය අත්හිටුවීමේ නීති.]
- මුදල් ආපසු ගෙවීම [මුදල් ආපසු ගෙවීමේ ප්‍රතිපත්තියට](/p/refunds) අනුව සිදු වේ.

## පැමිණීම සහ හැසිරීම
- සිසුන් නිතිපතා පැමිණ ඇතුළු වීමේදී සහ පිටවීමේදී QR කේතය ස්කෑන් කළ යුතුය.
- පන්තියේදී, මාර්ගගතව සහ සියලු පණිවිඩවල ගෞරවනීය හැසිරීම අපේක්ෂා කෙරේ. [විනය ක්‍රියාවලිය.]

## මාර්ගගත පන්ති සහ පටිගත පාඩම්
- සම්බන්ධ වීමේ සබැඳි සහ පටිගත කිරීම් ලියාපදිංචි සිසුන්ට පමණක් වන අතර බෙදා හැරීම හෝ නැවත පටිගත කිරීම නොකළ යුතුය.
- පටිගත පාඩම් සඳහා ප්‍රවේශය සිසුවාගේ පැකේජයේ හෝ දායකත්වයේ කාලය තුළ පවතී.

## ගිණුම්
- ඔබගේ මුරපදය රහසිගතව තබා ගන්න. අනිසි ලෙස භාවිතා කරන ගිණුමක් ආයතනයට අත්හිටුවිය හැකියි.

## වෙනස් කිරීම්
සිසුන්ට සහ දෙමාපියන්ට දැනුම් දී ආයතනයට පන්ති කාලසටහන්, ගාස්තු හෝ මෙම නියම යාවත්කාලීන කළ හැකියි. [ප්‍රශ්න සඳහා සම්බන්ධ වන්න.]`,
  },
  {
    slug: 'refunds', isPublished: false,
    titleEn: 'Refund policy', titleSi: 'මුදල් ආපසු ගෙවීමේ ප්‍රතිපත්තිය',
    bodyEn: `${DRAFT_EN}

This policy explains when fees paid to Sipsara Knowledge Hub can be refunded. Last updated: [date].

## Eligible refunds
- [e.g. Full refund if a class or course is cancelled by the institute before it starts.]
- [e.g. Refund for a payment made twice by mistake.]
- [Any period within which a refund can be requested.]

## Not refundable
- [e.g. Months or sessions already attended.]
- [e.g. Course access already used.]

## How to request a refund
1. Contact the institute office with the student number and the receipt number.
2. The institute reviews the request and replies within [N] working days.
3. Approved refunds are paid by [method] within [N] working days. A refund record is kept with the original receipt.`,
    bodySi: `${DRAFT_SI}

සිප්සාරා දැනුම් කේන්ද්‍රයට ගෙවූ ගාස්තු ආපසු ගෙවිය හැක්කේ කවදාද යන්න මෙම ප්‍රතිපත්තිය පැහැදිලි කරයි. අවසන් යාවත්කාලීන කළේ: [දිනය].

## ආපසු ගෙවිය හැකි අවස්ථා
- [උදා: ආරම්භ වීමට පෙර ආයතනය විසින් පන්තියක් හෝ පාඨමාලාවක් අවලංගු කළහොත් සම්පූර්ණ මුදල.]
- [උදා: වැරදීමකින් දෙවරක් ගෙවූ ගෙවීමක්.]
- [ආපසු ගෙවීමක් ඉල්ලිය හැකි කාල සීමාව.]

## ආපසු නොගෙවන අවස්ථා
- [උදා: දැනටමත් සහභාගී වූ මාස හෝ පන්ති.]
- [උදා: දැනටමත් භාවිතා කළ පාඨමාලා ප්‍රවේශය.]

## ඉල්ලීම් කරන ආකාරය
1. සිසු අංකය සහ රිසිට්පත් අංකය සමඟ ආයතන කාර්යාලය අමතන්න.
2. ආයතනය ඉල්ලීම සමාලෝචනය කර වැඩ කරන දින [N] ක් ඇතුළත පිළිතුරු දෙයි.
3. අනුමත ආපසු ගෙවීම් වැඩ කරන දින [N] ක් ඇතුළත [ක්‍රමය] මඟින් ගෙවනු ලැබේ.`,
  },
  {
    slug: 'safety', isPublished: false,
    titleEn: 'Student safety and child protection', titleSi: 'සිසු ආරක්ෂාව සහ ළමා ආරක්ෂණය',
    bodyEn: `${DRAFT_EN}

The safety and wellbeing of every student comes first at Sipsara Knowledge Hub. Last updated: [date].

## Our commitments
- Every child is treated with respect and protected from harm, abuse, bullying and discrimination.
- Staff and teachers follow a code of conduct. [Background-check practice, if any.]
- Concerns are taken seriously, recorded, and handled confidentially.

## In the institute
- Students check in and out with their QR code, so the institute knows who is present. Parents can receive arrival and departure alerts.
- [Arrangements for pick-up and drop-off, and for students leaving early.]

## Online
- Online classes are run only through the institute's official links for enrolled students.
- Teachers contact students only through official channels. [Rules on private messaging.]
- Recordings and student images are used only for teaching and never shared publicly without consent.

## Raising a concern
Any student, parent or staff member can raise a concern with [designated person, phone, email]. Urgent risks are reported to the relevant authorities, such as the National Child Protection Authority (hotline 1929).`,
    bodySi: `${DRAFT_SI}

සිප්සාරා දැනුම් කේන්ද්‍රයේදී සෑම සිසුවෙකුගේම ආරක්ෂාව සහ යහපැවැත්ම මුල් තැන ගනී. අවසන් යාවත්කාලීන කළේ: [දිනය].

## අපගේ කැපවීම
- සෑම දරුවෙකුටම ගෞරවයෙන් සලකන අතර හානි, අපයෝජන, හිරිහැර සහ වෙනස්කම්වලින් ආරක්ෂා කෙරේ.
- කාර්ය මණ්ඩලය සහ ගුරුවරු චර්යා සංග්‍රහයක් අනුගමනය කරයි. [පසුබිම් පරීක්ෂා පිළිවෙත, ඇත්නම්.]
- ගැටලු බැරෑරුම් ලෙස සලකා, සටහන් කර, රහසිගතව හසුරුවනු ලැබේ.

## ආයතනය තුළ
- සිසුන් QR කේතය මඟින් ඇතුළු වීම සහ පිටවීම සටහන් කරන බැවින් පැමිණ සිටින්නේ කවුදැයි ආයතනය දනී. දෙමාපියන්ට පැමිණීමේ සහ පිටවීමේ දැනුම්දීම් ලැබිය හැකියි.
- [රැගෙන යාම සහ ගෙන ඒම, කලින් පිටවන සිසුන් පිළිබඳ විධිවිධාන.]

## මාර්ගගතව
- මාර්ගගත පන්ති පවත්වන්නේ ලියාපදිංචි සිසුන් සඳහා ආයතනයේ නිල සබැඳි හරහා පමණි.
- ගුරුවරු සිසුන් අමතන්නේ නිල මාර්ග හරහා පමණි. [පෞද්ගලික පණිවිඩ පිළිබඳ නීති.]
- පටිගත කිරීම් සහ සිසු ඡායාරූප ඉගැන්වීම සඳහා පමණක් භාවිතා කරන අතර එකඟතාවකින් තොරව කිසි විටෙක ප්‍රසිද්ධියේ බෙදා නොහරිනු ලැබේ.

## ගැටලුවක් දැනුම් දීම
ඕනෑම සිසුවෙකුට, දෙමාපියෙකුට හෝ කාර්ය මණ්ඩල සාමාජිකයෙකුට [නම් කළ පුද්ගලයා, දුරකථනය, ඊමේල්] වෙත ගැටලුවක් දැනුම් දිය හැකියි. හදිසි අවදානම් ජාතික ළමා ආරක්ෂණ අධිකාරිය (ක්ෂණික ඇමතුම් 1929) වැනි අදාළ බලධාරීන්ට වාර්තා කෙරේ.`,
  },
];

if (process.argv[1]?.endsWith('cms-initial-pages.mjs')) {
  const dry = process.argv.includes('--dry-run');
  const db = new PrismaClient();
  const out = [];
  for (const p of PAGES) {
    const exists = await db.cmsPage.findUnique({ where: { slug: p.slug }, select: { id: true } });
    if (exists) { out.push({ slug: p.slug, action: 'kept existing' }); continue; }
    if (!dry) await db.cmsPage.create({ data: p });
    out.push({ slug: p.slug, action: dry ? 'would create' : 'created', published: p.isPublished });
  }
  console.log(JSON.stringify(out));
  await db.$disconnect();
}
