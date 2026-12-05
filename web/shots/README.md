# צילום המסכים (`npm run shots`)

הועבר מ-`CLAUDE.md` ב-4.12.2026. מצלם את כל המסכים בלי חשבון ובלי שרת. רץ מתוך `web/`.

- `-- --filter <text>` התאמה של מחרוזת בתוך ה-id של ה-scene, `--viewport phone\|desktop\|both`, `--no-build` מדלג על ה-build, `--grey`
- axe רץ על כל צילום (העמודה `axe` בדוח)
- `--keys` מעבר Tab על כל scene בשני הרוחבים, ל-`keys.md` (עצירות לפי הסדר, ופוקוס שאבד, עצירה מוסתרת, עצירה בלי טבעת, יציאה מדיאלוג פתוח ואלמנט שלא הגיעו אליו)
- `--zoom` טקסט ב-200% בטלפון (`phone-200`) וחלון 640x400 בקנה מידה 2 (`desktop-200`), ל-`zoom/` ול-`report-zoom.md` (גלילה אופקית וגיליון שיוצא מהחלון), 
- `--keys` ו-`--zoom` לא יחד
- הפלט והדוח ב-`web/.shots/app/`, מחוץ ל-git. יש ערכת צבעים אחת (מצב הערב נמחק ב-W04), ולכן אין דגל `--theme`; התצלומים נכתבים ל-`day/` (תיקיית `dusk/` ישנה ב-`.shots` אפשר למחוק)
- נכשל על שגיאת קונסול
- `SHOTS_STRICT=1` גם על גלילה אופקית, יעד קטן מ-44px והפרת axe, עם `--keys` על כל ממצא חוץ מ'לא הגיעו אליו', ועם `--zoom` על גלילה, גיליון בחוץ ו-act שלא רץ (פטור: `allowKeys` ו-`allowZoom` ב-scene)
- `SHOTS_PORT=<port>` מחליף את הפורט (ברירת מחדל 4258) ו-`OUT_DIR=<תיקייה>` את היעד
- צריך Google Chrome ב-`/Applications`
- `npm test` מריץ גם את בדיקות הכלי ב-`web/shots/`

הגלריה של ערכת wn מצולמת ב-`npm run shots -- --filter gallery` (שלושה scenes, `gallery-en`, `gallery-he` ו-`gallery-switch`, בשתי השפות). ה-route שלה, `/dev/gallery`, קיים רק ב-build של הצילומים (`VITE_GALLERY`) וב-dev, לא ב-build של המוצר. `SCALE` ב-`run/checks.ts` כולל 13 גדלי הכתב של wn לצד הסולם הישן (איחוד; W04 מסיר את הישן).

מסך או מצב חדש מוסיפים כ-scene ב-`scenes.ts` (הבדיקה `scenes.test.ts` דורשת scene לכל route).
