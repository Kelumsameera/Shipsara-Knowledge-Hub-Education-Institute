# Attendance and institute visits

## Choose the right record

| Screen | What it records | Effect on families |
|---|---|---|
| /admin/attendance/manual | Scheduled class status | P, A, L and E do not send entry or exit messages. Closing a session may queue absence notices. |
| /scan | Arrival at or departure from a scheduled class | Shares the class notification key with manual time entry. |
| /visits | Physical presence, with one or more activity segments | Arrival and departure inform eligible guardians. Changing activity leaves the same visit open. |
| /parent/attendance | Linked child's visits and class history | Read-only. Staff notes and identifiers are excluded from the visit history response. |

### Staff

1. Choose the class. Its enrolled students appear, with or without a session. If the day has no session on the timetable, set the class time; saving records that session without messaging families. Check the branch, class, Colombo date and time. The active enrollment interval must overlap the session. An empty register is different from a search with no matches.
2. Mark P for present, A for absent, L for late or E for excused. Mark All Present and Mark All Absent apply to the whole class, including students hidden by a search or filter. Bulk Update applies to the ticked students. Nothing is stored until Save Attendance.
3. Use ⋮ to enter actual times, and the speech bubble for a note. Check the notification preference before saving. Review saved or QR changes in the confirmation dialog. Finalizing is separate and marks remaining students absent.
4. For an institute visit, select the purpose and location. The branch comes from the student's authorized branch. Scan a card, or find the student by name or number and enter the manual reason. Fast mode records IN on the first scan and OUT on the next, keeps the camera open and ignores the same card for five seconds. The desk remembers its purpose and place. Use Change activity for a room or purpose change. Confirm departure only after the student leaves.
5. Live presence refreshes every ten seconds. Overdue is based on the local closing time for the arrival date plus the configured delay. Investigate an open visit before correcting it. No automatic departure is recorded. Use the date and purpose filters to narrow large reports. Summary requests above 5,000 visits require a shorter range.

### කාර්ය මණ්ඩලයට

පන්තිය තෝරන්න. එහි සිසුන් වහාම පෙනේ. එදිනට කාලසටහනේ වාරයක් නැත්නම් පන්තියේ වේලාව දමා සුරකින්න. පැමිණි අයට P, නොපැමිණි අයට A, ප්‍රමාද වූ අයට L සහ අවසර ලැබූ අයට E තෝරන්න. සැබෑ පැමිණීමේ සහ පිටවීමේ වේලාවන් වෙනම සටහන් කරන්න. වාරය අවසන් කළ විට ලකුණු නොකළ සිසුන් නොපැමිණි ලෙස සටහන් වේ.

ප්‍රායෝගික වැඩ හෝ ස්වයං අධ්‍යයනය සඳහා පන්ති වාරයක් අවශ්‍ය නැහැ. ආයතනයට පැමිණීම් තිරයේ අරමුණ සහ ස්ථානය තෝරන්න. කාඩ්පත නැති නම් නම හෝ අංකය සොයා හේතුව සඳහන් කරන්න. කාමරය මාරු කරන විට ක්‍රියාකාරකම වෙනස් කරන්න. දරුවා සැබවින්ම පිටවූ විට පමණක් පිටවීම තහවුරු කරන්න.

### Parents / දෙමාපියන්ට

Choose the child in Attendance, then expand a visit to see the individual activities. A missing departure means staff have not recorded one. Contact the institute if the record appears wrong.

පැමිණීම් තිරයෙන් දරුවා තෝරා අදාළ වාර්තාව විවෘත කරන්න. පිටවීමේ වේලාවක් නැති නම් එම වේලාව තවම සටහන් වී නැහැ. වැරදීමක් ඇත්නම් ආයතනය අමතන්න.

## Release checklist

- Review the additive migration 20261218100000_institute_visits against the target migration ledger. A later timestamp already exists in the local history. Obtain approval before applying it. Back up first and rehearse on an isolated copy.
- Generate Prisma, build shared packages and worker before the API, and provision the new permissions using the existing system-role seed without demo data. Review custom roles separately. Only authorized staff should have visits.read, visits.scan or visits.manage. Template and policy writes require settings.manage.
- Verify a recent worker heartbeat and scheduler timestamp. Use test recipients. The worker uses verified attendance-enabled guardian links with an account, attendance preferences and the existing delivery queue. Visit SMS placeholders are {{studentName}}, {{time}} and {{purpose}}. Extended messages default to off. A development log is not carrier delivery.
- Test manual attendance, visits, scan-manual and notifications with the isolated runner. The browser suites manual, visits and portals require Chrome. Check camera permission and real cards on target devices before rollout.
- If rollback is needed, return the web, worker and API to compatible builds. Preserve visit and audit rows, then reconcile outstanding outbox events before resuming delivery.
