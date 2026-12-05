// המילון העברי של WhatsNext: אותם מפתחות כמו ב-en.ts (בדיקה אוכפת), והקול לפי design-language סעיף 8.
// שמות משתנים ומפתחות נשארים באנגלית. עברית בתוך מחרוזת מותרת רק בקבצי i18n/dict/he*.ts (בנוסף לבדיקות ולתוכן דמה של משתמש).
import { isolate } from '../bidi'
import { INTL_LOCALE } from '../locales'
import type { Dictionary } from './index'

// שמות הימים מגיעים מוכנים (מי שקורא בונה אותם מ-Intl); השפה מחברת אותם בדרך שלה.
const listed = new Intl.ListFormat(INTL_LOCALE.he, { type: 'conjunction' })

// השם של היום בתוך done.weekAria.
const doneToday = 'היום'

export const he: Dictionary = {
  languageName: 'עברית',
  common: {
    back: 'חזרה',
    add: 'הוספה',
    calendar: 'יומן',
    loading: 'טוען',
    loadError: 'זה לא נטען.',
    retry: 'לנסות שוב',
    offline: 'אין חיבור. זו התוכנית האחרונה ששמרתי.',
    actionError: 'זה לא עבר. אפשר לנסות שוב.',
    // פחות משעה: דקות. מספר שלם של שעות: שעות. אחרת שתיהן.
    duration: (minutes: number) => {
      if (minutes < 60) return `${String(minutes)} דק׳`
      const hours = Math.floor(minutes / 60)
      const rest = minutes % 60
      return rest === 0 ? `${String(hours)} שע׳` : `${String(hours)} שע׳ ${String(rest)} דק׳`
    },
  },
  // המסך הראשי (W04): הדבר הבא.
  next: {
    label: 'הבא',
    start: 'להתחיל',
    notNow: 'לא עכשיו',
    count: (index: number, total: number) => `${String(index)} מתוך ${String(total)} היום`,
    noRoom: 'לא מצאתי לזה זמן אחר.',
    // אחרי "לא עכשיו": לאן הבלוק עבר, מאוחר יותר היום או מחר, או (כשאי אפשר לדעת) רק שהוא עבר.
    movedTo: (time: string) => `עבר ל-${time}.`,
    movedTomorrow: (time: string) => `עבר למחר, ${time}.`,
    moved: 'עבר לזמן אחר.',
    part: (index: number, count: number) => `חלק ${String(index)} מתוך ${String(count)}`,
    // לפי task_kind של השרת.
    kind: {
      learn: 'לימוד',
      practice: 'תרגול',
      review: 'חזרה',
      simulation: 'מבחן מלא',
      simulation_review: 'מעבר על המבחן',
      custom: 'משימה',
      recall: 'חזרה קצרה',
      final_review: 'חזרה אחרונה',
    },
    examIn: (days: number) => {
      if (days === 0) return 'המבחן היום.'
      if (days === 1) return 'המבחן מחר.'
      if (days === 2) return 'המבחן בעוד יומיים.'
      return `המבחן בעוד ${String(days)} ימים.`
    },
    // לפי why.code של השרת. הנימוק מורכב כאן, בלי קריאה ל-AI.
    why: {
      phase_learn: 'קודם החומר, כדי שיישאר זמן לתרגל.',
      phase_practice: 'תרגול, כשעוד יש זמן לתקן.',
      phase_final: 'מעבר אחרון, כדי שיהיה טרי במבחן.',
      recall_round: 'חזרה קצרה על משהו שכבר נלמד.',
      simulation_spread: 'מבחן מלא, אחרי שעוברים על החומר.',
      after_simulation: 'קרוב למבחן המלא, כשהתשובות עוד טריות.',
      catch_up: 'זה התפספס קודם. מצאתי לו מקום חדש.',
      optional_layer: 'תוספת. היה לי מקום בשבילה כאן.',
    },
  },
  // בלוק שנגמר בלי סימון: הוא מחליף את המסך הראשי.
  missed: {
    label: 'פספוס אחד',
    title: (name: string) => `התפספס: ${isolate(name)}`,
    fitsToday: 'זה קורה. זה עדיין נכנס היום.',
    noRoomToday: 'זה קורה. אפשר לעשות עכשיו, או מחר.',
    planned: (time: string) => `תוכנן ל-${time}`,
    plannedOn: (day: string, time: string) => `תוכנן: ${day}, ${time}`,
    doNow: 'לעשות עכשיו',
    moveTo: (time: string) => `להזיז ל-${time}`,
    tomorrow: 'מחר',
  },
  dayDone: {
    label: 'היום',
    title: 'זהו להיום.',
    count: (done: number) => {
      if (done === 0) return 'לא נשאר דבר להיום.'
      return done === 1 ? 'דבר אחד בוצע היום.' : `${String(done)} דברים בוצעו היום.`
    },
  },
  // ביצוע המשימה, עם השעון.
  focus: {
    now: 'עכשיו',
    stop: 'לעצור',
    done: 'בוצע',
    pause: 'הפסקה',
    resume: 'להמשיך',
    left: (minutes: number) => (minutes === 1 ? 'נשארה דקה' : `נשארו ${String(minutes)} דקות`),
    // ב-00:00, במקום הדקות שנשארו.
    timeUp: 'הזמן נגמר.',
  },
  // המסך שאחרי "בוצע".
  done: {
    title: 'בוצע.',
    name: (name: string) => `${isolate(name)}: בוצע.`,
    left: (count: number) => {
      if (count === 0) return 'לא נשאר כלום להיום.'
      return count === 1 ? 'נשאר עוד אחד להיום.' : `נשארו עוד ${String(count)} להיום.`
    },
    weekAria: (days: string[]) => {
      if (days.length === 0) return 'השבוע: עוד לא בוצע כלום.'
      if (days.length === 1) {
        const [day = ''] = days
        return day === doneToday ? `השבוע: בוצע ${doneToday}.` : `השבוע: בוצע ביום ${day}.`
      }
      return `השבוע: בוצע בימים ${listed.format(days)}.`
    },
    weekCount: (count: number) => (count === 1 ? 'דבר אחד בוצע השבוע.' : `${String(count)} דברים בוצעו השבוע.`),
    today: doneToday,
    then: 'אחר כך',
    keepGoing: 'להמשיך',
    enough: 'מספיק להיום',
    finish: 'זהו להיום',
  },
  calendar: {
    back: 'חזרה להבא',
    view: 'תצוגה',
    day: 'יום',
    list: 'רשימה',
    today: 'היום',
    allDone: 'הכול בוצע',
    now: (time: string) => `עכשיו, ${time}`,
    busy: 'תפוס',
    empty: 'אין שום דבר מתוכנן.',
    // בלי רשת, כשהשבוע הזה עוד לא נפתח במכשיר: אין עותק שמור להציג.
    offlineUnsaved: 'אין חיבור, ואין לי תוכנית שמורה לשבוע הזה.',
    state: {
      next: 'הבא',
      done: 'בוצע',
      missed: 'התפספס',
    },
  },
  // רשימת השבוע (/calendar?view=list).
  week: {
    title: 'השבוע',
    today: (day: string) => `היום · ${day}`,
    rest: 'מנוחה. אין שום דבר מתוכנן.',
  },
  // בלי רשת (W04 Task 9b): נאמר פעם אחת אחרי ששלחתי את הלחיצות על "בוצע" שנשמרו במכשיר.
  offline: {
    // נאמר פעם אחת לקורא מסך כשהרשת נעלמת (OfflineAnnouncer של המסגרת היומית).
    announce: 'אין חיבור. אפשר לסמן בוצע, ואשלח כשהחיבור יחזור.',
    doneSent: (n: number) => (n === 1 ? 'שלחתי את המשימה שסימנת בלי רשת.' : `שלחתי את ${String(n)} המשימות שסימנת בלי רשת.`),
  },
  // אזור הזמן בפרופיל עודכן לפי המכשיר (TimezoneSync במסגרת היומית). ההצעה שנפתחת היא הדיאלוג הישן, באנגלית.
  timezone: {
    changed: 'עדכנתי את אזור הזמן לפי המכשיר הזה. כדאי לתכנן מחדש כדי שהמשימות יתאימו לשעה המקומית.',
    showChange: 'להציג את השינוי',
  },
  // אזור ההודעות הקופצות במסגרת היומית (DailyLayout): השם שלו לקורא מסך, וכפתור הסגירה של כל הודעה.
  toast: {
    region: 'הודעות',
    close: 'לסגור',
  },
  // הגלריה של הערכה (/dev/gallery, W03). הדוגמאות הן המילים של הקנבס.
  gallery: {
    title: 'רכיבים',
    language: 'שפה',
    sections: {
      surfaces: 'משטחים',
      primary: 'כפתור ראשי',
      secondary: 'כפתור משני',
      text: 'כפתור טקסט',
      iconButton: 'כפתור עגול',
      nextCard: 'כרטיס הדבר הבא',
      listRow: 'שורה ברשימה',
      segmented: 'מתג תצוגה',
      notification: 'התראה',
      chip: 'תגית',
      dayMark: 'ימי השבוע',
      dayButton: 'ימי היומן',
      listMark: 'סימני רשימת השבוע',
      burst: 'הסימן של בוצע',
      icons: 'אייקונים',
      dates: 'תאריך ושעה',
      type: 'כתב',
    },
    sample: {
      primaryText: 'טקסט ראשי',
      mutedText: 'טקסט משני',
      start: 'להתחיל',
      google: 'כניסה עם Google',
      done: 'בוצע',
      addPastExams: 'הוספת מבחני עבר',
      addShort: 'הוספה',
      notNow: 'לא עכשיו',
      calendar: 'יומן',
      typeInstead: 'עדיף לי להקליד',
      next: 'הבא',
      missed: 'פספוס אחד',
      practiceExam: 'הבא · מבחן מלא',
      duration: '45 דק׳',
      cardTitle: 'לתרגל מסלולים קצרים.',
      cardWhat: 'שאלות 3 עד 5',
      cardWhy: 'המבחן בעוד 51 ימים. הנושא הזה חוזר בכל שנה.',
      pastExams: '14 מבחני עבר',
      noneYet: 'עדיין אין. אתכנן מבחן מלא בלי טופס.',
      view: 'תצוגה',
      day: 'יום',
      list: 'רשימה',
      screenshot: 'הצילום שלך',
      notificationTitle: 'הגיע הזמן למסלולים קצרים.',
      notificationBody: '45 דק׳. דאגתי שיהיה קצר.',
      notificationTime: '16:00',
    },
  },
}
