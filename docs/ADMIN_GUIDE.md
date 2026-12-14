# Administrator guide · පරිපාලක මාර්ගෝපදේශය

Full printable manual: [English PDF](manuals/files/admin.en.pdf) · [සිංහල PDF](manuals/files/admin.si.pdf). The same articles are inside the system at `/help`.

## How a student joins · සිසුවෙකු ඇතුළත් වන ආකාරය

```mermaid
flowchart LR
  A[Application on the website] --> B[Review and check guardian]
  B --> C[Approve: ID number and accounts]
  C --> D[Enroll in a class]
  D --> E[Print ID card]
  E --> F[Mark attendance, invoice fees]
```

| Step | Menu | Guide |
|---|---|---|
| Review and approve an application | Students → Admissions | [English](help/en/admissions-review.md) · [සිංහල](help/si/admissions-review.md) |
| Create a class, set weekly times | Academics → Classes, Timetable | [English](help/en/create-a-class.md) · [සිංහල](help/si/create-a-class.md) |
| Mark attendance by hand or QR | Attendance | [English](help/en/taking-attendance.md) · [සිංහල](help/si/taking-attendance.md) |
| Practical and self-study IN/OUT | Attendance → Institute visits | [Attendance and visits](ATTENDANCE_AND_VISITS.md) |
| Invoices and payments | Finance | [English](help/en/recording-payments.md) · [සිංහල](help/si/recording-payments.md) |
| Staff accounts and roles | System → Users | [English](help/en/users-and-roles.md) · [සිංහල](help/si/users-and-roles.md) |
| Gallery and events on the website | Website → Gallery and events | Saved items appear on the public site |

## Daily routine

1. Open **Dashboard**. Check today's classes, new applications and items that need attention.
2. Open **Attendance → Manual attendance** or the scanner for each class. Finalize the session when the class ends; students without a mark become absent and their families are told.
3. Record payments as they are received. Do not edit a payment: use a refund or a reversal.
4. Check **System health** once a day. Messages are not sent while the worker is stopped.

## දිනපතා කළ යුතු දේ

1. **උපකරණ පුවරුව** විවෘත කර අද පන්ති, නව අයදුම්පත් සහ අවධානය අවශ්‍ය දේ බලන්න.
2. සෑම පන්තියකටම **පැමිණීම** ලකුණු කරන්න. පන්තිය අවසන් වූ විට වාරය අවසන් කරන්න. ලකුණු නොකළ සිසුන් නොපැමිණි ලෙස සටහන් වී පවුලට දන්වයි.
3. ලැබෙන ගෙවීම් එවේලේම සටහන් කරන්න. සටහන් කළ ගෙවීමක් වෙනස් නොකරන්න; ආපසු ගෙවීමක් භාවිත කරන්න.
4. දිනකට වරක් **පද්ධති තත්ත්වය** බලන්න. Worker එක නැවතී ඇත්නම් පණිවිඩ යන්නේ නැහැ.

## Troubleshooting · ගැටලු විසඳීම

| Problem · ගැටලුව | What to do · කළ යුතු දේ |
|---|---|
| A student is missing from the class list | Check that the enrollment is active and started before the class. · ඇතුළත් කිරීම සක්‍රීයදැයි බලන්න. |
| A parent gets no SMS | The guardian must be verified, have attendance alerts on and a correct number. Then check Notifications → Deliveries. · භාරකරු තහවුරු කර ඇත්ද, අංකය නිවැරදිද බලන්න. |
| Weekly time changed but online sessions show the old time | Sessions that already have an online meeting are kept. Reschedule each one from the timetable. · Online වාර කාලසටහනෙන් වෙන වෙනම වෙනස් කරන්න. |
| A class was held but is not on the timetable | Choose the class and date in Manual attendance, set the time, mark and save. · පන්තිය හා දිනය තෝරා, වේලාව දමා, ලකුණු කර සුරකින්න. |
