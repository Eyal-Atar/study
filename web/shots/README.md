# צילום המסכים (`npm run shots`)

הועבר מ-`CLAUDE.md` ב-4.12.2026. מצלם את כל המסכים בלי חשבון ובלי שרת. רץ מתוך `web/`.

- `-- --filter <text>` התאמה של מחרוזת בתוך ה-id של ה-scene, `--viewport phone\|desktop\|both`, `--no-build` מדלג על ה-build, `--grey`
- axe רץ על כל צילום (העמודה `axe` בדוח)
- `--keys` מעבר Tab על כל scene בשני הרוחבים, ל-`keys.md` (עצירות לפי הסדר, ופוקוס שאבד, עצירה מוסתרת, עצירה בלי טבעת, יציאה מדיאלוג פתוח ואלמנט שלא הגיעו אליו)
- `--zoom` טקסט ב-200% בטלפון (`phone-200`) וחלון 640x400 בקנה מידה 2 (`desktop-200`), ל-`zoom/` ול-`report-zoom.md` (גלילה אופקית וגיליון שיוצא מהחלון)
- `--keys` ו-`--zoom` לא יחד
- הפלט והדוח ב-`web/.shots/app/`, מחוץ ל-git. יש ערכת צבעים אחת (מצב הערב נמחק ב-W04), ולכן אין דגל `--theme`; התצלומים נכתבים ל-`day/` (תיקיית `dusk/` ישנה ב-`.shots` אפשר למחוק)
- נכשל על שגיאת קונסול
- `SHOTS_STRICT=1` גם על גלילה אופקית, יעד קטן מ-44px והפרת axe, עם `--keys` על כל ממצא חוץ מ'לא הגיעו אליו', ועם `--zoom` על גלילה, גיליון בחוץ ו-act שלא רץ (פטור: `allowKeys` ו-`allowZoom` ב-scene)
- `SHOTS_PORT=<port>` מחליף את הפורט (ברירת מחדל 4258) ו-`OUT_DIR=<תיקייה>` את היעד
- צריך Google Chrome ב-`/Applications`
- `npm test` מריץ גם את בדיקות הכלי ב-`web/shots/`

הגלריה של ערכת wn מצולמת ב-`npm run shots -- --filter gallery` (שלושה scenes, `gallery-en`, `gallery-he` ו-`gallery-switch`, בשתי השפות). ה-route שלה, `/dev/gallery`, קיים רק ב-build של הצילומים (`VITE_GALLERY`) וב-dev, לא ב-build של המוצר. `SCALE` ב-`run/checks.ts` כולל את 16 גדלי הכתב של wn (13 של W03, ו-28, 36 ו-88 של W04) לצד חמשת הגדלים הישנים שמשרתים את המסכים הישנים שנשארו (איחוד).

מסך או מצב חדש מוסיפים כ-scene ב-`scenes.ts` (הבדיקה `scenes.test.ts` דורשת scene לכל route).

## המסכים היומיומיים של W04

ה-routes שלהם הם `/`, `/focus/:blockId` ו-`/calendar` (עם `?view=list` לרשימת השבוע), וה-scenes שלהם, באנגלית ובעברית (סיומת `-he`; scene עברי של משתמש מחובר צריך גם `storage: { 'whatsnext.locale': 'he' }` וגם `data: ['he']`):

| מסך | scenes |
| --- | --- |
| המסך הראשי (`/`) | `next-data-en`, `next-data-he`, `next-sent-toast-he` (ה-toast של "בוצע" שנשמר בלי רשת), `next-long-title-he`, `next-many-en` (עשרה בלוקים: המספר במילים), `next-simulation-en`, `next-moved-en` (אחרי "Not now" על הבלוק האחרון של היום: השורה "Moved to 12:45."), `next-missed-en`, `next-missed-he`, `next-missed-full-en` (בלי מקום היום: בלי כפתור הזזה), `next-day-done-en`, `next-day-done-he`, `next-loading`, `next-error`, `next-offline` |
| הביצוע (`/focus/:blockId`) | `focus-en`, `focus-he`, `focus-paused-en`, `focus-long-en` (בלוק של 90 דקות, `1:30:00`), `focus-loading`, `focus-error`, `focus-offline` |
| הסיום (אותו route אחרי "בוצע") | `done-en`, `done-he`, `done-last-en` (אחרי הבלוק האחרון של היום), `done-reduced-en` (הפחתת תנועה: הפריים האחרון מיד) |
| היומן היומי (`/calendar`) | `calendar-en`, `calendar-he`, `calendar-missed-en`, `calendar-empty-en`, `calendar-loading`, `calendar-error`, `calendar-offline` (מצילום מצב שנשמר), `calendar-offline-unsaved` (בלי שבוע שמור), `calendar-other-day-en` (יום אחר נבחר: טבעת חלולה להיום), `calendar-evening-en`, `calendar-evening-he` (20:10: הדף נפתח על "עכשיו") |
| רשימת השבוע (`/calendar?view=list`) | `week-en`, `week-he`, `week-offline` |

הצילום של מסך הסיום נלקח אחרי שהאנימציה נגמרה, וה-scene `done-reduced-en` מוכיח שגם בלי תנועה המסך שלם.
