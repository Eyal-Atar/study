// המילון העברי של WhatsNext: אותם מפתחות כמו ב-en.ts (בדיקה אוכפת), והקול לפי design-language סעיף 8.
// שמות משתנים ומפתחות נשארים באנגלית. עברית בתוך מחרוזת מותרת רק בקבצי i18n/dict/he*.ts (בנוסף לבדיקות ולתוכן דמה של משתמש).
import type { Dictionary } from './index'

export const he: Dictionary = {
  languageName: 'עברית',
  common: {
    back: 'חזרה',
    add: 'הוספה',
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
      icons: 'אייקונים',
      dates: 'תאריך ושעה',
      type: 'כתב',
    },
    sample: {
      primaryText: 'טקסט ראשי',
      mutedText: 'טקסט משני',
      start: 'התחל',
      google: 'המשך עם Google',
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
      notificationBody: '45 דק׳. השארתי את זה קטן.',
      notificationTime: '16:00',
    },
  },
}
