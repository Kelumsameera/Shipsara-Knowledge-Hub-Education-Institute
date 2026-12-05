import type { en } from './en';

type DeepString<T> = { [K in keyof T]: T[K] extends string ? string : DeepString<T[K]> };

export const si: DeepString<typeof en> = {
  app: { name: 'Sipsara Knowledge Hub', tagline: 'හීන විතරක් අරන් එන්න', nameSi: 'සිප්සර' },
  nav: {
    home: 'මුල් පිටුව', about: 'අප ගැන', teachers: 'අපගේ ගුරුවරු', physicalClasses: 'භෞතික පන්ති',
    onlineClasses: 'ඔන්ලයින් පන්ති', recordedCourses: 'පටිගත කළ පාඨමාලා', packages: 'පාඨමාලා පැකේජ',
    register: 'ලියාපදිංචි වන්න', contact: 'අප අමතන්න', faq: 'නිතර අසන ප්‍රශ්න', login: 'ඇතුල් වන්න', logout: 'ඉවත් වන්න',
    dashboard: 'මගේ පිටුව', myClasses: 'මගේ පන්ති', assignments: 'පැවරුම්', exams: 'විභාග',
    results: 'මගේ විභාග ප්‍රතිඵල', attendance: 'පැමිණීම', materials: 'ඉගෙනුම් ද්‍රව්‍ය', payments: 'පන්ති ගාස්තු',
    notifications: 'දැනුම්දීම්', profile: 'මගේ තොරතුරු', myChildren: 'මගේ දරුවන්', schedule: 'පන්ති කාලසටහන',
    announcements: 'නිවේදන', students: 'සිසුන්', admissions: 'ඇතුළත් කිරීම්', finance: 'මූල්‍ය',
    reports: 'වාර්තා', settings: 'සැකසුම්', classes: 'පන්ති', scan: 'පැමිණීම ස්කෑන් කරන්න',
  },
  actions: {
    joinClass: 'පන්තියට එක්වන්න', watchLesson: 'පාඩම නරඹන්න', payNow: 'දැන් ගෙවන්න', continue: 'ඉගෙනීම දිගටම කරන්න',
    save: 'සුරකින්න', cancel: 'අවලංගු කරන්න', submit: 'යොමු කරන්න', approve: 'අනුමත කරන්න', reject: 'ප්‍රතික්ෂේප කරන්න',
    next: 'ඊළඟ', back: 'ආපසු', search: 'සොයන්න', showPassword: 'මුරපදය පෙන්වන්න', hidePassword: 'මුරපදය සඟවන්න',
    checkIn: 'පැමිණීම සටහන් කරන්න', checkOut: 'පිටවීම සටහන් කරන්න', download: 'බාගන්න', confirm: 'තහවුරු කරන්න',
    retry: 'නැවත උත්සාහ කරන්න',
  },
  attendanceStatus: {
    PRESENT: 'පැමිණ ඇත', LATE: 'ප්‍රමාද වී පැමිණ ඇත', ABSENT: 'නොපැමිණ ඇත', EXCUSED: 'නිවාඩු අනුමතයි',
    CHECKED_IN: 'පැමිණීම සටහන් විය', CHECKED_OUT: 'පිටවීම සටහන් විය', EARLY_DEPARTURE: 'කලින් පිටව ගියා',
    MISSING_CHECKOUT: 'පිටවීම සටහන් නැත', PENDING_VERIFICATION: 'පරීක්ෂාවට ඇත', CORRECTED: 'නිවැරදි කරන ලදී',
  },
  auth: {
    title: 'ඔබගේ ගිණුමට ඇතුල් වන්න', identifier: 'ඊමේල්, දුරකථන අංකය හෝ සිසු අංකය', password: 'මුරපදය',
    mfaCode: 'ඉලක්කම් 6ක කේතය', forgot: 'මුරපදය අමතකද?', invalid: 'ඔබ ඇතුළත් කළ තොරතුරු නිවැරදි නැත.',
    locked: 'උත්සාහයන් වැඩියි. මිනිත්තු කිහිපයකට පසු නැවත උත්සාහ කරන්න.', suspended: 'මෙම ගිණුම අත්හිටුවා ඇත. කරුණාකර ආයතනය අමතන්න.',
  },
  validation: {
    required: 'මෙය පිරවිය යුතුයි.', phone: 'නිවැරදි ශ්‍රී ලංකා දුරකථන අංකයක් ඇතුළත් කරන්න (උදා: 071 234 5678).',
    passwordLength: 'මුරපදයේ අවම වශයෙන් අකුරු 10ක් තිබිය යුතුයි.', passwordLetter: 'මුරපදයට අකුරක් ඇතුළත් කරන්න.',
    passwordDigit: 'මුරපදයට ඉලක්කමක් ඇතුළත් කරන්න.', dobPast: 'උපන් දිනය අතීත දිනයක් විය යුතුයි.',
    consentRequired: 'දෙමාපිය හෝ භාරකරු අනුමැතිය අවශ්‍යයි.', qrOrId: 'QR කේතය ස්කෑන් කරන්න හෝ සිසු අංකය ඇතුළත් කරන්න.',
    money: 'නිවැරදි මුදලක් ඇතුළත් කරන්න.',
  },
  errors: {
    generic: 'යමක් වැරදී ඇත. නැවත උත්සාහ කරන්න.', forbidden: 'මෙය කිරීමට ඔබට අවසර නැත.',
    notFound: 'ඔබ සොයන දේ හමු නොවීය.', offline: 'ඔබ අන්තර්ජාලයට සම්බන්ධ නැත. ඔබගේ වැඩ සුරැකී ඇති අතර නැවත සම්බන්ධ වූ විට යවනු ලැබේ.',
    notEnrolled: 'මෙම සිසුවා මෙම පන්තියට ලියාපදිංචි වී නැත.', duplicateScan: 'මෙම පන්තිය සඳහා දැනටමත් සටහන් කර ඇත.',
    sessionClosed: 'මෙම පන්තිය සඳහා පැමිණීම සටහන් කිරීම විවෘත නැත.',
  },
  dashboard: {
    todayClasses: 'අද පන්ති', nextClass: 'ඊළඟ පන්තිය', pendingAssignments: 'කළ යුතු පැවරුම්',
    upcomingExams: 'ඉදිරි විභාග', latestResults: 'නවතම ප්‍රතිඵල', attendanceSummary: 'මෙම මාසයේ පැමිණීම',
    subscriptions: 'මගේ දායකත්ව', noClassesToday: 'අද පන්ති නැත. සුබ දවසක්!', studentId: 'සිසු අංකය',
    outstanding: 'ගෙවිය යුතු මුදල', selectChild: 'දරුවා තෝරන්න',
  },
  notifications: {
    ATTENDANCE_CHECK_IN: 'ඔබගේ දරුවා {{studentName}} අද {{time}} ට {{className}} පන්තියට පැමිණ ඇත. – Sipsara Knowledge Hub',
    ATTENDANCE_CHECK_OUT: 'ඔබගේ දරුවා {{studentName}} අද {{time}} ට {{className}} පන්තියෙන් පිටවීම සටහන් කර ඇත. – Sipsara Knowledge Hub',
    ATTENDANCE_DELAYED_NOTE: '(අන්තර්ජාලය නොමැතිව සටහන් කළ බැවින් ප්‍රමාද වී යවන ලදී.)',
    REGISTRATION_APPROVED: 'සාදරයෙන් පිළිගනිමු! {{studentName}} ලියාපදිංචි විය. සිසු අංකය: {{studentNo}}.',
    PAYMENT_RECEIVED: '{{studentName}} සඳහා {{amount}} ක ගෙවීම ලැබුණි. රිසිට්පත: {{receiptNo}}.',
    CLASS_CANCELLED: '{{date}} දින {{className}} පන්තිය අවලංගු කර ඇත.',
    RESULTS_PUBLISHED: '{{examName}} ප්‍රතිඵල දැන් බලන්න පුළුවන්.',
    ATTENDANCE_ABSENT: 'ඔබගේ දරුවා {{studentName}} අද ({{date}}) {{className}} පන්තියට නොපැමිණි බව සටහන් වී ඇත. මෙය වැරදි නම් කරුණාකර ආයතනය අමතන්න. – Sipsara Knowledge Hub',
    ENROLLMENT_CONFIRMED: '{{studentName}} දැන් {{className}} පන්තියට ලියාපදිංචියි. – Sipsara Knowledge Hub',
    CLASS_REMINDER: 'මතක් කිරීම: {{className}} පන්තිය අද {{time}} ට ආරම්භ වේ. – Sipsara Knowledge Hub',
    CLASS_RESCHEDULED: '{{date}} දින {{className}} පන්තිය {{newDate}} දින {{time}} ට වෙනස් කර ඇත. – Sipsara Knowledge Hub',
    INVITE_STUDENT: 'Sipsara Knowledge Hub වෙත සාදරයෙන් පිළිගනිමු! සිසු අංකය: {{studentNo}}. ඔබගේ මුරපදය මෙතැනින් සකසන්න (දින 7ක් වලංගුයි): {{link}}',
    INVITE_PARENT: 'Sipsara Knowledge Hub: {{studentName}} ලියාපදිංචි විය (අංකය {{studentNo}}). දෙමාපිය ගිණුම මෙතැනින් සාදන්න (දින 7ක් වලංගුයි): {{link}}',
    PASSWORD_RESET: 'Sipsara Knowledge Hub: මුරපදය මෙතැනින් වෙනස් කරන්න (මිනිත්තු 30ක් වලංගුයි): {{link}}. ඔබ මෙය ඉල්ලුවේ නැත්නම් නොසලකා හරින්න.',
  },
  notificationTitles: {
    ATTENDANCE_CHECK_IN: 'පන්තියට පැමිණියා', ATTENDANCE_CHECK_OUT: 'පන්තියෙන් පිටවුණා', ATTENDANCE_ABSENT: 'අද නොපැමිණියා',
    ENROLLMENT_CONFIRMED: 'ලියාපදිංචිය තහවුරුයි', CLASS_REMINDER: 'පන්තිය ඉක්මනින් ආරම්භ වේ', CLASS_CANCELLED: 'පන්තිය අවලංගුයි',
    CLASS_RESCHEDULED: 'පන්තියේ වේලාව වෙනස් විය', REGISTRATION_APPROVED: 'ලියාපදිංචිය අනුමතයි', PAYMENT_RECEIVED: 'ගෙවීම ලැබුණි',
    RESULTS_PUBLISHED: 'ප්‍රතිඵල නිකුත් විය', INVITE_STUDENT: 'ඔබගේ ගිණුම සකසන්න', INVITE_PARENT: 'දෙමාපිය ගිණුම සකසන්න',
    PASSWORD_RESET: 'මුරපදය වෙනස් කිරීම',
  },};
