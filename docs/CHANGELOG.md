# 29 December 2026

- SMS: approving a student without their own phone sends the parent one message with both account links, not two messages.
- SMS: a message is sent at most once. When Notify.lk's answer is lost (timeout, dropped connection, restart while sending) the delivery is shown as FAILED with `SEND_RESULT_UNKNOWN` instead of being sent again automatically. Check with the family or the Notify.lk log before pressing Retry.
- SMS: a database error after a successful send no longer queues the message again.
- SMS: guardians who share one phone number receive one SMS per attendance, timetable or emergency message; each still gets the in-app notice.

# 15 December 2026

- Shared heartbeat validation across both administrative health views.
- Parent selection tolerates unavailable browser storage and remounts content when the child changes.
- Expanded regression coverage for digital QR verification, enrollment, exam closure and portal sign-in.
- Manual attendance: new screen. Choosing a class shows its students; a class can be marked on a day without a timetabled session.
- Institute visits: one card scan records IN, the next records OUT; families are told of both.
- Exams: the answer being typed is kept on automatic submission, and submission waits for the server.
- Weekly time changes report how many online sessions kept the old time.
- Backups: a failed write no longer stops the API; a copy that could not be deleted is reported.
- Mobile: offline scans are not dropped, amounts are shown in rupees, sign-out removes the push token.
- Academic coordinators can create classes and classrooms. Gallery and events added to the admin menu.
- Guides, audit report and test report completed.
