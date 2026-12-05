# W03: בסיס העיצוב ושתי שפות

**תאריך:** 2026-12-05 · **ענף:** `w03-design-base-and-languages` · **Worktree:** `~/studyflow-manager/worktrees/w03`

**מקורות:** `docs/spec/2026-12-05-whatsnext-design.md` (סעיפים 2, 3, 4, 5.2), `docs/design/design-language.md` (כולו), `docs/design/canvas/*.dc.html` (ההדמיה המחייבת), והחלטות המנהל 1 עד 9 ל-scope הזה.

**מה ה-scope נותן:** ערכת עיצוב חדשה שחיה ליד הישנה (צבעים, גופנים, רכיבים, אייקונים), תשתית לשתי שפות (עברית ואנגלית) בממשק ובפרופיל, ועמוד גלריה שמצולם בשתי השפות. אף מסך לא נבנה כאן, ואף מסך ישן לא משתנה.

**הנחת סדר:** W01 ממוזג ל-`main` לפני שהמימוש מתחיל, והענף עבר rebase. כלומר `PRODUCT_NAME` הוא `'WhatsNext'`, האייקון הוא הליים החדש, ו-`docs/design/prototype`, `shots:prototype` ו-`archie:art` כבר לא קיימים. התוכנית לא חוזרת על שום דבר מ-W01.

---

## החלטות אייל (5.12.2026, לפני המימוש)

- **שאלה 4:** `theme_color` ו-`background_color` הם **ליים `#C8F250`** (לא `#FAFAF8`). Task 11 כתוב לפי זה.
- **שאלה 9:** שלושת הצבעים מהקנבס (`#FFFFFF`, `#A9A9AE`, `#1F1F22`) נכנסים כטוקנים רשמיים, וההיתר ל-`#5E5E63` על לבן מאושר. Task 12 מוסיף אותם ל-`design-language.md`.
- **שאלה 10:** לחיצה בשקיפות 0.85, disabled בשקיפות 0.4, בלי hover. מאושר.
- **שאלה 9, מסך הסימולציה:** התווית בכרטיס הכחול מוגבלת ל-148px רוחב ונשברת לשתי שורות; העיגול לא זז. מאושר.
- **מה עבר מ-W01 (סוף `w01-final-review.md`):** צבעי ה-manifest והמשפט "still those of the old palette until W03" ב-`web/src/pwa/manifest.ts` נכנסים ל-Task 11. הלוגו באותיות קטנות נבנה כ-`Wordmark` ב-Task 8, ו-`app/Logo.tsx` הישן לא משתנה. שאר הפריטים (הערות "all-screens mockup", הפניות ל-`archi-voice.md` ב-`en.test.ts`, חיזוק `THIRD_PERSON`) נוגעים בקבצים ישנים שהתוכנית מקפיאה, ולכן עוברים ל-W04.

## שאלות למנהל

מה שבקוד או בקנבס לא תואם להנחיות. התוכנית כבר כתובה לפי ברירת המחדל שמסומנת "נבחר". אם תרצה אחרת, השינוי מקומי למשימה שמצוינת.

1. **אין `web/public/_headers`.** ה-CSP נבנה בזמן build ב-`web/src/pwa/headers.ts` ונכתב ל-`dist/_headers`. כתוב שם `font-src 'self'`, והגופנים של היום (Rubik, Amatic SC) כבר קובצי woff2 מקומיים ב-`web/src/assets/fonts/`. **נבחר:** גם Inter, Inter Tight ו-Heebo כקבצים מקומיים, וה-CSP לא משתנה בכלל (Task 3).
2. **אי אפשר להוסיף חבילת גופנים מ-npm.** `motionGuards.test.ts` מחייב שרשימת ה-dependencies תהיה בדיוק העשר הקיימות. **נבחר:** המפתח מוריד שלושה קובצי woff2 מ-Google Fonts ושומר אותם בריפו. זה דורש גישה לרשת בזמן Task 3. **מחיר הגודל הוא הערכה, לא מדידה** (אין `node_modules` ואסור לי להריץ): כ-110 עד 130KB לשלושת הקבצים, מעל 75KB של הגופנים הישנים שנשארים עד W04. המפתח מודד ומדווח, והבדיקה חוסמת קובץ מעל 60KB וסך מעל 150KB.
3. **`theme-color` ב-`index.html` נדרס בזמן ריצה.** `theme/themeBoot.ts` ו-`ThemeProvider` כותבים לתג את `THEME_COLOR` (`#4f7a3a` ביום, `#1b1612` בערב) לפני הציור הראשון, ו-`theme/theme.test.ts` מחייב שהערך שווה ל-`--color-brand` הישן. מצב ערב נשאר ב-W03 (החלטה 1). **נבחר:** ה-manifest ו-`index.html` עוברים לצבעים החדשים (החלטה 9), ו-`THEME_COLOR` לא משתנה. התוצאה: מסך הפתיחה של האפליקציה המותקנת יהיה בצבע החדש, אבל פס הדפדפן ימשיך להיצבע בירוק הישן עד ש-W04 ימחק את מצב הערב (Task 11).
4. **איזה צבע חדש ל-`theme_color` ול-`background_color`.** שפת העיצוב לא אומרת. **נבחר:** שניהם `#FAFAF8` (הרקע של רוב המסכים), וכפתור הטעינה מחדש במסך הקריסה שחור `#0B0B0C`. אפשרות אחרת: `theme_color` ליים `#C8F250`. זו החלטת עיצוב של אייל (ראה הדוח).
5. **עמודת השפה בפרופיל: nullable.** ביקשת "ערכים 'he' או 'en', ברירת מחדל 'en' למשתמשים קיימים", וגם "בכניסה הראשונה הבחירה מהמכשיר נכתבת לפרופיל, ואחר כך הפרופיל גובר". הפרופיל נוצר ב-`GET /me` הראשון, ולכן צריך דרך לדעת "עוד לא נבחרה שפה". **נבחר:** `locale text NULL` עם CHECK על `'he'`/`'en'`; המיגרציה כותבת `'en'` לכל פרופיל קיים; פרופיל חדש נוצר עם NULL, ו-NULL פירושו "עוד לא נבחרה". כך אין דגל נוסף במכשיר, ו-W09 יקרא NULL כאנגלית. אפשרות אחרת: `NOT NULL DEFAULT 'en'` ודגל "ממתין" במכשיר. לא ממליץ, כי אז מכשיר חדש של משתמש קיים יכול לדרוס את הפרופיל (Tasks 1, 2, 6).
6. **`LOCALE = 'en-IL'` נשאר לקוד הישן.** שמונה מודולים ישנים בונים `Intl.DateTimeFormat(LOCALE, …)` ברמת המודול (`board/time.ts`, `exam/dates.ts`, `calendar/days.ts`, `progress/format.ts`, `commitments/model.ts`, `i18n/codes.ts`). להחליף אותם זה לגעת במסכים שנמחקים ב-W04, בניגוד להחלטה 1. **נבחר:** הקבוע נשאר כמו שהוא לקוד הישן, והעיצוב לפי שפה נכתב במודול חדש (`i18n/format.ts`) שרק הקוד החדש קורא. `I18nProvider` מקבל את השפה הנבחרת, ובלי בחירה הוא `en-IL` כמו היום (Tasks 4, 6).
7. **ב-W03 אין דרך לבחור עברית בייצור.** מסך השפה הוא W05, והגלריה לא נכנסת ל-build של המוצר. לכן `<html>` נשאר `lang="en" dir="ltr"` לכל משתמש אמיתי, וזה מה שמבטיח שהמסכים הישנים לא משתנים. Task 6 כולל בדיקה שמוכיחה זאת. מי שיכתוב `whatsnext.locale = he` ידנית ב-localStorage יראה את המסכים הישנים מימין לשמאל; זה מקובל עד W04.
8. **הגלריה לא יכולה להיות "DEV בלבד".** `npm run shots` בונה ב-`mode: 'production'`, ו-`/dev/components` נושר שם (ולכן הוא ברשימת `SKIPPED` ב-`scenes.test.ts`). **נבחר:** ה-route `/dev/gallery` נרשם כש-`import.meta.env.DEV` או כש-`import.meta.env.VITE_GALLERY === '1'`, ו-`shots/vite.config.ts` מגדיר את הדגל. ב-build של המוצר הדגל לא קיים וה-route נושר (Task 10).
9. **סתירות בין הקנבס ל-`design-language.md`.** המסמך אומר "מה שהמסמך לא מפרט נלקח מהקנבס", אז כך נהגתי:
   - לבן `#FFFFFF` משמש בקנבס כמשטח (כרטיס התראה, כפתור על כחול) ולא מופיע בטבלת הצבעים. **נבחר:** טוקן `white`.
   - אפור הטקסט `#5E5E63` מופיע בקנבס גם על לבן (כרטיס ההתראה), והמסמך מתיר אותו רק על הרקע ועל אפור המשטח. **נבחר:** מותר גם על לבן (6.45:1).
   - טקסט משני על שחור הוא `#A9A9AE` בקנבס (מסך הביצוע), והמסמך אומר "על שחור הטקסט לבן". **נבחר:** `#A9A9AE` לטקסט משני בלבד (8.41:1).
   - `#26242E` כטקסט משני על לילך (מסך הסיום) סותר את "על משטח צבעוני הטקסט המשני שחור". **נבחר:** לא נכנס; על לילך הטקסט המשני שחור.
   - `#1F1F22` (גלולה על שחור במסך הביצוע) לא במסמך. **נבחר:** טוקן `ink-raised`, רק למשטח של רכיב על רקע שחור.
   - במסך הסימולציה התווית הלבנה "NEXT · PRACTICE EXAM" נכנסת מעל עיגול הליים (1.29:1), בניגוד לכלל העיגולים בסעיף 2. **נבחר:** בכרטיס הכחול התווית מוגבלת ל-148px רוחב ונשברת לשתי שורות, כך שלא תגיע לעיגול. W04 צריך לדעת.
   - כפתור ראשי בגובה 76px (מסכי "מה ששמעתי" ו"היומן מוכן") מול 68 במסמך. **נבחר:** רק 68. אם W05 צריך 76, הוא מוסיף גודל.
   - במסך הכניסה העיגולים לא מתהפכים בעברית בקנבס, והמסמך אומר שמתהפכים. **נבחר:** לפי המסמך (מיקום לוגי), רלוונטי ל-W05.
   - במסך הצילום יש "או חיבור לאוניברסיטת חיפה", בניגוד ל-spec 5.5. לא נוגע ל-W03; לתשומת לב W05.
10. **מצבי לחיצה ו-disabled לא מצוירים בקנבס.** **נבחר:** לחיצה היא שקיפות 0.85 בלי מעבר, disabled הוא שקיפות 0.4, ואין מצב hover (המוצר לטלפון).
11. **שני רכיבים מעבר לרשימה שלך:** `Surface` (משטח צבע; בלעדיו אין דרך שכפתור ידע על איזה צבע הוא יושב) ו-`Wordmark` (הלוגו `whatsnext`; W01 דחה אותו במפורש ל-W03).
12. **`ui/UserText` במצבי `truncate` ו-`clamp` מיושר פיזית לשמאל** (`index.css`: "the product is LTR only"). הרכיבים החדשים משתמשים רק במצב הרגיל (`<bdi dir="auto">`). W04 יצטרך לתקן לפני שמסך עברי יחתוך שם ארוך.
13. **שמירת הקול במילונים החדשים.** ה-guard הקיים קורא רק `i18n/en*.ts` ואוסר נקודה אמצעית, שהקנבס החדש משתמש בה ("Sunday and Tuesday · until 17:00"). **נבחר:** guard נפרד למילונים החדשים: בלי סימן קריאה, בלי שלוש נקודות, בלי Oops/Awesome/successfully ובלי "כל הכבוד". הישן לא משתנה.
14. **`CLAUDE.md` מתיישן אחרי W03** (כלל השפה, כלל האייקונים, שם התיקייה החדשה). אף משימה כאן לא נוגעת בו. הנוסח המוצע נמצא בסוף התוכנית, והמנהל מחיל אותו באישור אייל.

---

## איך החלקים מתחברים

```
המכשיר (localStorage: whatsnext.locale)          הפרופיל (app.profiles.locale, דרך /me)
            │                                              │
            └──────────► LocaleProvider ◄── LocaleSync ────┘
                              │
        ┌─────────────────────┼──────────────────────────┐
        ▼                     ▼                          ▼
 <html lang dir>     המילון של השפה (useT)      I18nProvider של React Aria
        │                     │                  ו-i18n/format.ts (תאריך, שעה)
        ▼                     ▼
  היפוך הפריסה        טקסט הרכיבים והגלריה
  (מחלקות לוגיות)
```

- **שם התיקייה של הערכה החדשה: `web/src/wn/`.** הקידומת `wn` היא גם של הטוקנים (`--color-wn-lime` נותן `bg-wn-lime`) וגם של האנימציות בקנבס (`wn-pop`). סיבה: קידומת אחת מבדילה בכל מקום בין חדש לישן, ו-W04 מוחק את הישן בלי לשנות שם לחדש.
- **טוקנים חדשים בקובץ משלהם**, `web/src/wn/wn.css`, ש-`index.css` מייבא בשורה אחת. סיבה: `theme.test.ts` קורא רק את הטקסט של `index.css` ודורש שלכל צבע ב-`@theme` שלו יהיה ערך ערב. לעיצוב החדש אין מצב כהה, אז טוקן חדש בתוך `index.css` היה שובר את הבדיקה.
- **רכיב לא בוחר צבע בעצמו.** `Surface` מודיע דרך React context על איזה משטח יושבים, וכל רכיב לוקח את הצבעים שלו מטבלה אחת (`wn/surfaces.ts`). סיבה: בדיקת הניגודיות עוברת על אותה טבלה, אז זוג צבעים שלא נבדק לא יכול להגיע למסך.
- **המילונים:** `i18n/dict/en.ts` ו-`i18n/dict/he.ts`, אותם מפתחות. `en.ts` הישן וכל `i18n/en*.ts` נשארים כמו שהם עד W04.
- **אייקונים:** בקובץ חדש בתוך `web/src/ui/icons/`, כי זה המקום שהכלל ב-`CLAUDE.md` ו-ESLint אוכפים.
- **השרת רק שומר וקורא את השפה.** שימוש בה ב-Push הוא W09 וב-AI הוא W05.

---

## Global Constraints

כל מפתח מקבל את הסעיף הזה יחד עם המשימה שלו. הערכים מדויקים ומחייבים.

**כללי:**

- לא משנים איך מסך ישן נראה או מתנהג. לא נוגעים ב-`web/src/archie/`, `web/src/companion/`, `web/src/garden/`, `web/src/theme/`, ב-`web/src/i18n/en*.ts`, ב-`web/src/i18n/locale.ts` וברכיבים הקיימים ב-`web/src/ui/*.tsx`.
- ב-`web/src/index.css` מותרת תוספת אחת בלבד: השורה `@import "./wn/wn.css";` מיד אחרי `@import "tailwindcss";`.
- `web/src/theme.test.ts` לא משתנה ונשאר ירוק.
- אין מצב כהה לערכה החדשה. אף טוקן `wn` לא מקבל ערך בבלוק `:root[data-theme='dusk']`.
- אין dependency חדש ב-`web/package.json` וב-`api/pyproject.toml`.
- אפס אימוג׳י. אייקון הוא רכיב מ-`web/src/ui/icons/`.
- בדיקה נכתבת לפני הקוד ונכשלת קודם. commit אחד למשימה, בעברית עם מונחים באנגלית. git רץ אצל המנהל.
- בענף אין `node_modules` ואין `.venv`: מריצים קודם `npm ci` ב-`web/` ו-`uv sync` ב-`api/`.
- באג שלא קשור למשימה לא מתוקן. מדווחים עליו למנהל.

**צבעים (`design-language.md` סעיף 2, והשלמות מהקנבס):**

| טוקן | ערך | מקור |
| --- | --- | --- |
| `--color-wn-bg` | `#FAFAF8` | רקע |
| `--color-wn-ink` | `#0B0B0C` | שחור |
| `--color-wn-muted` | `#5E5E63` | אפור טקסט |
| `--color-wn-surface` | `#EFEFEB` | אפור משטח |
| `--color-wn-line` | `#E6E6E2` | קו |
| `--color-wn-lime` | `#C8F250` | ליים |
| `--color-wn-lilac` | `#CDBDFF` | לילך |
| `--color-wn-coral` | `#FF8A65` | קורל |
| `--color-wn-blue` | `#3D5AFE` | כחול |
| `--color-wn-white` | `#FFFFFF` | קנבס |
| `--color-wn-on-ink-muted` | `#A9A9AE` | קנבס, טקסט משני על שחור |
| `--color-wn-ink-raised` | `#1F1F22` | קנבס, משטח של רכיב על שחור |

כללי הצבע: על ליים, לילך וקורל הטקסט שחור, גם המשני. על כחול ועל שחור הטקסט לבן. `wn-muted` מותר רק על `wn-bg`, `wn-surface` ו-`wn-white`. `wn-on-ink-muted` מותר רק על `wn-ink`. ניגודיות טקסט 4.5:1 לפחות; חלק של פקד (טבעת פוקוס, אייקון) 3:1 לפחות. אין מעבר צבע ואין צל.

**טבלת המשטחים (המקור היחיד לצבעי הרכיבים, `wn/surfaces.ts`):**

| משטח | רקע | טקסט | טקסט משני | כפתור ראשי (רקע/טקסט) | כפתור משני (רקע/טקסט) | כפתור טקסט | כפתור עגול (רקע/אייקון) | טבעת פוקוס |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `bg` | bg | ink | muted | ink / white | surface / ink | muted | surface / ink | ink |
| `surface` | surface | ink | muted | ink / white | white / ink | muted | white / ink | ink |
| `white` | white | ink | muted | ink / white | surface / ink | muted | surface / ink | ink |
| `lime` | lime | ink | ink | ink / white | white / ink | ink | white / ink | ink |
| `lilac` | lilac | ink | ink | ink / white | white / ink | ink | white / ink | ink |
| `coral` | coral | ink | ink | ink / white | white / ink | ink | white / ink | ink |
| `blue` | blue | white | white | white / ink | ink / white | white | white / ink | white |
| `ink` | ink | white | on-ink-muted | lime / ink | ink-raised / white | on-ink-muted | ink-raised / white | white |

**כתב (`design-language.md` סעיף 3):**

- `--font-wn-sans: 'Inter', 'Heebo', system-ui, sans-serif` לטקסט. `--font-wn-display: 'Inter Tight', 'Heebo', 'Inter', system-ui, sans-serif` לכותרות וללוגו. אותה שרשרת בשתי השפות: אות עברית נופלת ל-Heebo לפי `unicode-range`, וספרה נשארת ב-Inter.
- גדלים (שם, rem, פיקסלים, גובה שורה): `caption` 0.75 (12) 1.3 · `label` 0.8125 (13) 1.2 · `small` 0.875 (14) 1.3 · `body` 0.9375 (15) 1.4 · `action` 1 (16) 1.25 · `lead-sm` 1.0625 (17) 1.35 · `button-sm` 1.125 (18) 1.2 · `lead` 1.1875 (19) 1.35 · `button` 1.25 (20) 1.2 · `title-sm` 2.75 (44) 1 · `title` 3.25 (52) 1.04 · `title-lg` 4 (64) 1 · `timer` 7 (112) 1.
- ריווח אותיות: `--tracking-wn-title: -0.03em`, `--tracking-wn-label: 0.12em`.
- גודל טקסט נכתב רק כטוקן (`text-wn-body`). `typeScale.test.ts` אוסר `text-[15px]` ודומיו.
- הלוגו: `whatsnext` באותיות קטנות, Inter Tight במשקל 700, 20px, ריווח -0.03em, תמיד `dir="ltr"`, גם בעברית.

**צורה (סעיף 4):** `--radius-wn-card: 2.25rem` (36) · `--radius-wn-row-lg: 2rem` (32) · `--radius-wn-row: 1.5rem` (24) · `--radius-wn-tile: 0.875rem` (14) · גלולה היא `rounded-full`. כפתור ראשי בגובה 68px, משני 60px, משני קטן 44px, כפתור עגול 44px. שטח לחיצה 44px לפחות לכל פקד.

**נגישות:** פקד אמיתי (`<button>`, `<a>`, קלט). טבעת פוקוס: `outline: 3px solid` בצבע שבטבלה, `outline-offset: 2px`, רק בפוקוס מקלדת, דרך המחלקה `wn-focus`. לא משתמשים ב-`ring-*` של Tailwind בערכה החדשה (כלל הערב ב-`index.css` דורס את `--tw-ring-offset-color`), ולא כותבים `outline-none` בקובצי `.tsx` של הערכה.

**תנועה (סעיף 6):** לרכיבי W03 אין תנועה בכלל: בלי `transition`, בלי `animate-*`, בלי `@keyframes`. שלוש התנועות של שפת העיצוב ("בוצע", הקול, "היומן מוכן") נבנות ב-W04 עד W06.

**שתי שפות (סעיף 7):**

- השפות: `'he'` ו-`'en'`. ברירת המחדל כשאין בחירה: `'en'`. מפתח המכשיר: `whatsnext.locale` ב-localStorage. `he` הוא `dir="rtl"` ו-`he-IL` ל-Intl; `en` הוא `dir="ltr"` ו-`en-IL`. שעון 24 שעות בשתיהן.
- פריסה נכתבת רק במחלקות לוגיות (`ps-`, `pe-`, `ms-`, `start-`, `end-`, `text-start`). ESLint אוסר פיזיות. כך המסך ועיגולי הקישוט מתהפכים לבד.
- חץ וחזרה מתהפכים ב-RTL. לוגו, שעות ותאריכים במספרים נשארים LTR.
- תוכן משתמש: `ui/UserText` ב-JSX ו-`isolate()` בתוך מחרוזת.
- עברית מותרת רק ב-`web/src/i18n/dict/he*.ts`, בבדיקות וב-`web/src/dev/sampleContent.ts`.
- טקסט שהמשתמש רואה ברכיב חדש בא רק מהמילון (`useT()`), לעולם לא כמחרוזת ב-JSX.

**הקול (סעיף 8):** גוף ראשון וקצר; בלי נזיפה; בלי סימני קריאה ובלי התלהבות; בעברית בלי מגדר כשאפשר ("מצלמים", "לוחצים"), והאפליקציה מדברת על עצמה בזכר ("מצאתי").

---

## סדר, תלויות ומקביליות

| # | משימה | מודל | תלויה ב- |
| --- | --- | --- | --- |
| 1 | מיגרציה 0023: `profiles.locale` | `sonnet` | - |
| 2 | `/me` מחזיר ומקבל `locale` | `sonnet` | 1 |
| 3 | טוקנים וגופנים חדשים, והקפאת הישנים | `sonnet` | - |
| 4 | ליבת השפה: סוגים, אחסון במכשיר, תאריך ושעה, `ltr()` | `sonnet` | - |
| 5 | שני מילונים ו-guards של השפה | `sonnet` | - |
| 6 | `LocaleProvider`, `<html lang dir>` וסנכרון עם הפרופיל | `opus` | 4, 5 (ואת החוזה של 2) |
| 7 | אייקוני הקו של הקנבס | `haiku` | - |
| 8 | `Surface`, ארבעת הכפתורים, `Wordmark` וטבלת הניגודיות | `fable` | 3, 6, 7 |
| 9 | כרטיס "הדבר הבא", שורה, מתג, התראה, תגית | `fable` | 8 |
| 10 | הגלריה, ה-scenes והדגל של shots | `fable` | 6, 9 |
| 11 | צבעי ה-manifest ו-`index.html` | `haiku` | 3 |
| 12 | מסמכים ושער הסיום | `sonnet` | הכול |

**מה רץ במקביל:** שני מסלולים בלי קובץ משותף. מסלול השרת, Tasks 1 ואז 2 (רק `api/`). מסלול ה-web, Tasks 3 עד 11 לפי הסדר (רק `web/`). Task 6 צריך מ-Task 2 רק את החוזה, שכתוב בו במלואו, ולכן לא מחכה לו. בתוך מסלול ה-web, Tasks 3, 4, 5 ו-7 לא חולקים קבצים ואפשר להריץ אותם יחד, אבל הם באותו worktree: `npm test` של אחד יראה קבצים חצי כתובים של אחר. ההמלצה: שני מסלולים בלבד. Task 12 אחרון.

---

### Task 1: מיגרציה 0023, עמודת `locale` בפרופיל

**מודל:** `sonnet`. מיגרציה קטנה עם backfill ובדיקת round-trip לפי דפוס קיים.

**איך זה מתחבר:** הפרופיל (`app.profiles`) הוא המקום שבו השרת יודע באיזו שפה המשתמש בחר, כדי ש-W09 יכתוב התראות בשפה הנכונה. NULL פירושו "עוד לא נבחרה שפה", וכך ה-web יודע מתי לכתוב לפרופיל את הבחירה מהמכשיר (Task 6). אין טבלה חדשה, ולכן ה-RLS של `profiles` חל על העמודה בלי שינוי.

**קבצים:**

- חדש: `api/migrations/versions/0023_profile_locale.py`
- חדש: `api/tests/db/test_profile_locale_schema.py`

לפני שמתחילים: `ls api/migrations/versions` חייב להסתיים ב-`0022_exam_start_time.py`. אם קיים כבר 0023, עוצרים ומדווחים למנהל.

**הבדיקה שנכתבת קודם** (`test_profile_locale_schema.py`, לפי הדפוס של `tests/db/test_exam_start_time_schema.py`):

1. `test_the_column_exists_and_is_null_for_a_new_profile`: ב-`information_schema.columns` יש ל-`app.profiles` עמודה `locale` מסוג `text` עם `is_nullable = 'YES'`. אחרי `INSERT INTO auth.users (id)` ו-`INSERT INTO app.profiles (id)`, הערך של `locale` הוא `None`.
2. `test_only_he_and_en_are_accepted`: `UPDATE app.profiles SET locale = 'he'` ו-`'en'` עוברים; `'fr'`, `''` ו-`'HE'` נכשלים ב-`psycopg.errors.CheckViolation`.
3. `test_upgrade_gives_existing_profiles_english_and_downgrade_drops_the_column`: מסד זמני בשם `{STUDYFLOW_TEST_DB}_0023` (`create_database`, `alembic_config`, `drop_database` מ-`tests/db/support.py`). `command.upgrade(config, "0022")`, יוצרים משתמש ופרופיל, `command.upgrade(config, "0023")`: לפרופיל הקיים `locale == 'en'`, ולפרופיל שנוצר אחרי השדרוג `locale is None`. `command.downgrade(config, "0022")`: העמודה לא קיימת, שני הפרופילים עדיין קיימים, ו-`app.alembic_version` הוא `0022`. `command.upgrade(config, "0023")` שוב: העמודה חוזרת ושני הפרופילים `'en'`.

**השינוי** (`0023_profile_locale.py`, `revision = "0023"`, `down_revision = "0022"`, SQL מפורש ב-`op.execute`, docstring בסגנון של 0022):

```sql
-- upgrade
ALTER TABLE app.profiles
  ADD COLUMN locale text NULL,
  ADD CONSTRAINT profiles_locale_check CHECK (locale IN ('he', 'en'));
UPDATE app.profiles SET locale = 'en';
-- downgrade
ALTER TABLE app.profiles DROP CONSTRAINT profiles_locale_check, DROP COLUMN locale;
```

ה-docstring אומר: NULL פירושו שהמשתמש עוד לא בחר שפה; פרופילים קיימים מקבלים `'en'` כי הממשק היה באנגלית בלבד; בלי DEFAULT, כדי שפרופיל חדש ייוולד NULL; בלי GRANT ובלי RLS חדש, כי העמודה יורשת את של הטבלה; ה-`UPDATE` נוגע בכל שורות `profiles`, טבלה קטנה, בנעילה קצרה.

**פקודות הוכחה** (מתוך `api/`): `uv run pytest tests/db/test_profile_locale_schema.py tests/db/test_schema.py tests/db/test_migrations.py tests/db/test_rls.py`, אחר כך `uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy`.

**קריטריוני קבלה:**

- שלוש הבדיקות החדשות ירוקות, ו-`tests/db/test_schema.py` (כולל `test_every_app_table_has_rls_and_an_owner_policy`) ו-`test_migrations_round_trip` ירוקות בלי שינוי.
- אין שינוי ב-`api/app/`.

---

### Task 2: `GET /me` מחזיר `locale`, ו-`PATCH /me` מקבל אותו

**מודל:** `sonnet`. שדה אחד בשלושה קבצים, לפי הדפוס של השדות הקיימים.

**תלות:** Task 1.

**איך זה מתחבר:** `GET /me` הוא המקום שממנו ה-web קורא את הפרופיל, ו-`PATCH /me` הוא המקום היחיד שבו הוא כותב אליו. `ProfileRow` (ב-`services/profiles.py`) היא השורה כמו שהקוד מכיר אותה, ו-`UPDATABLE_COLUMNS` היא הרשימה הסגורה של עמודות ש-PATCH רשאי לכתוב. שפה לא משפיעה על לוח הלימודים, ולכן היא לא נכנסת ל-`PLAN_FIELDS`. ייצוא החשבון בונה את אותו `MeResponse`, ולכן יכלול את השדה לבד.

**החוזה (מחייב, Task 6 בונה עליו):**

- `GET /me` מחזיר `"locale": "he" | "en" | null`. `null` פירושו שעוד לא נבחרה שפה.
- `PATCH /me` עם `{"locale": "he"}` או `{"locale": "en"}` שומר ומחזיר את הפרופיל המלא עם `plan_affected: false`.
- `PATCH /me` עם `{"locale": null}`, `{"locale": "fr"}` או `{"locale": "HE"}` מחזיר 422.

**קבצים:**

- `api/app/services/profiles.py`
- `api/app/schemas/me.py`
- `api/tests/api/test_me.py`
- `api/tests/api/test_account.py` (רק אם `test_export_has_the_documented_shape` נשברת)

**הבדיקות שנכתבות קודם** (`api/tests/api/test_me.py`):

1. ל-`DEFAULTS` מוסיפים `"locale": None`. הבדיקה הקיימת `test_first_get_creates_the_profile` נכשלת עד המימוש.
2. `test_patch_locale_is_saved_and_does_not_affect_the_plan`: `PATCH /me {"locale": "he"}` מחזיר 200 עם `locale == "he"` ו-`plan_affected is False`; `GET /me` אחריו מחזיר `"he"`; `PATCH {"locale": "en"}` מחזיר `"en"`.
3. `test_patch_locale_rejects_other_values`, עם `pytest.mark.parametrize` על `None`, `"fr"`, `"HE"`, `""`, `1`: כל אחד מחזיר 422, ו-`GET /me` עדיין מחזיר `locale: None`.
4. `test_two_users_keep_their_own_locale`: משתמש א' שומר `"he"`, ומשתמש ב' עדיין מקבל `None`.

**השינוי:**

- `services/profiles.py`: ל-`UPDATABLE_COLUMNS` מוסיפים `"locale"` (לא ל-`PLAN_FIELDS`). ל-`ProfileRow` מוסיפים בסוף `locale: str | None = None`, עם הערה: Migration 0023 (W03); None עד שהמשתמש בוחר שפה. ברירת המחדל חשובה: `_to_row` מסנן לפי שדות ידועים, וקוד שרץ מול מסד בלי העמודה לא נשבר בקריאה.
- `schemas/me.py`: ל-`MeResponse` מוסיפים `locale: Literal["he", "en"] | None`, ו-`from_row` ממלא אותו מ-`row.locale`. ל-`MePatch` מוסיפים `locale: Literal["he", "en"] | None = None`. ה-validator הקיים `_no_nulls_and_not_empty` כבר דוחה `null` מפורש, כי `locale` לא ב-`NULLABLE`.
- אין שינוי ב-`routers/me.py`: `changes = body.model_dump(exclude_unset=True)` מעביר את `locale` ל-`update_profile`.

**פקודות הוכחה** (מתוך `api/`): `uv run pytest tests/api/test_me.py tests/api/test_me_preferences.py tests/api/test_account.py`, אחר כך `uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy`.

**קריטריוני קבלה:**

- החוזה למעלה מתקיים, וכל חבילת הבדיקות ירוקה.
- אף קוד אחר בשרת לא קורא את `locale` (`grep -rn "locale" api/app` מראה רק את `profiles.py` ו-`schemas/me.py`).

---

### Task 3: טוקנים וגופנים חדשים, והקפאת הישנים

**מודל:** `sonnet`. קובץ CSS עם ערכים נתונים, הורדת שלושה קבצים ושלוש בדיקות. דורש גישה לרשת.

**איך זה מתחבר:** Tailwind 4 הופך כל משתנה בבלוק `@theme` למחלקה: `--color-wn-lime` נותן `bg-wn-lime`, `--text-wn-body` נותן `text-wn-body`. הטוקנים החדשים יושבים ב-`web/src/wn/wn.css`, ו-`index.css` רק מייבא אותו. כך `theme.test.ts`, שקורא את `index.css` בלבד, ממשיך לבדוק את הערכה הישנה כאילו כלום לא קרה, והערכה החדשה לא מקבלת ערכי ערב. הגופנים נטענים מהשרת שלנו, ולכן ה-CSP (`font-src 'self'` ב-`web/src/pwa/headers.ts`) לא משתנה.

**קבצים:**

- חדש: `web/src/wn/wn.css`
- חדש: `web/src/wn/tokens.test.ts`
- חדש: `web/src/legacyTokens.test.ts`
- חדש: `web/src/assets/fonts/inter-latin.woff2`, `inter-tight-latin.woff2`, `heebo-hebrew.woff2`
- חדש: `web/src/assets/fonts/OFL-Inter.txt`, `OFL-InterTight.txt`, `OFL-Heebo.txt`
- `web/src/index.css` (שורה אחת)
- `web/src/test/colorGuards.test.ts` (רשומה אחת ב-`ALLOW`)

**הבדיקות שנכתבות קודם:**

1. `web/src/legacyTokens.test.ts` (`// @vitest-environment node`), ההוכחה שהטוקנים הישנים לא השתנו: קוראים את `index.css` מהדיסק, מסירים ממנו את המחרוזת המדויקת `@import "./wn/wn.css";\n`, ומחשבים sha256 (`node:crypto`). הציפייה: `6419fb283cbc0758c6aaf958b1d2747a7c86002902a4ffcc6df17c4b815d875b`. **לפני כל עריכה** מריצים `shasum -a 256 web/src/index.css`: אם התוצאה שונה מהערך הזה, עוצרים ומדווחים למנהל (משהו שינה את הקובץ אחרי התכנון). בדיקה שנייה באותו קובץ: השורה `@import "./wn/wn.css";` מופיעה ב-`index.css` פעם אחת בדיוק, והיא השורה השנייה. הערה בראש הקובץ: הבדיקה נמחקת ב-W04 יחד עם הטוקנים הישנים.
2. `web/src/wn/tokens.test.ts` (`// @vitest-environment node`), קורא את `wn.css` מהדיסק:
   - שנים-עשר הצבעים קיימים בבלוק `@theme` עם הערכים המדויקים מ-Global Constraints (השוואה בלי תלות ברישיות).
   - אין `--color-wn-` באף מקום ב-`index.css`, ואין `data-theme` ב-`wn.css`.
   - שלושה-עשר גודלי הטקסט קיימים עם ה-rem וגובה השורה מ-Global Constraints; אף שם של גודל לא שווה לשם של צבע (אחרת `text-wn-x` דו-משמעי).
   - `--font-wn-sans`, `--font-wn-display`, שני ה-tracking וארבעת הרדיוסים שווים לערכים מ-Global Constraints.
   - יש בדיוק שלושה `@font-face`: `'Inter'`, `'Inter Tight'`, `'Heebo'`. בכל אחד `font-display: swap`, `font-weight: 400 700`, `unicode-range`, ו-`url('../assets/fonts/<שם>.woff2')` שמצביע על קובץ קיים שקטן מ-60,000 בתים. סכום שלושתם קטן מ-150,000 בתים. אין `googleapis` ואין `gstatic` בקובץ.
   - ל-Inter ול-Inter Tight אותו `unicode-range` כמו ל-`rubik-latin` ב-`index.css`, ול-Heebo אותו טווח כמו ל-`rubik-hebrew` (הבדיקה קוראת את הטווחים מ-`index.css` ומשווה).
   - כללי הפוקוס: הקובץ מכיל את `.wn-focus` ואת שני הסלקטורים שלמטה, ואין בו `@keyframes`, `animation` או `transition`.
3. `colorGuards.test.ts`: ל-`ALLOW` מוסיפים `{ path: 'wn/wn.css', reason: 'the source of the WhatsNext colour tokens' }`. בבדיקה `the allow list lets in its files…` מוסיפים `expect(isAllowed('wn/wn.css')).toBe(true)` ו-`expect(isAllowed('wn/surfaces.ts')).toBe(false)`.

**השינוי:**

- **הגופנים.** מבקשים מ-Google Fonts (עם User-Agent של Chrome עדכני, כדי לקבל woff2 משתנה) את `https://fonts.googleapis.com/css2?family=Inter:wght@400..700&family=Inter+Tight:wght@400..700&family=Heebo:wght@400..700&display=swap`. מהתשובה מורידים את קובץ ה-`latin` של Inter ושל Inter Tight ואת קובץ ה-`hebrew` של Heebo, ושומרים בשמות שלמעלה. לא שולחים בבקשה שום פרט מזהה של הפרויקט או של המשתמש. שלושת הרישיונות הם SIL OFL 1.1: קובץ רישיון לכל גופן, בדפוס של `OFL.txt` הקיים. בהערה בראש `wn.css` כותבים מאיפה כל קובץ הורד ואת ה-sha256 שלו. אם אין גישה לרשת, עוצרים ומדווחים; לא ממציאים קובץ ולא מוסיפים חבילה.
- **`wn/wn.css`**, שלושה חלקים, עם הערה באנגלית בראש כל חלק:
  1. שלושה `@font-face` (אחד לכל גופן): `font-style: normal; font-weight: 400 700; font-display: swap;`, ה-`src` וה-`unicode-range` כמו בבדיקה.
  2. בלוק `@theme { … }` אחד עם כל הטוקנים מ-Global Constraints: 12 צבעים; שני הגופנים; 13 גדלים, כל אחד עם `--text-wn-<שם>--line-height`; שני ה-tracking; ארבעת הרדיוסים.
  3. כללי הפוקוס, בדיוק כך:

     ```css
     .wn-focus { outline: none; }
     .wn-focus[data-focus-visible],
     a.wn-focus:focus-visible { outline: 3px solid var(--wn-focus, var(--color-wn-ink)); outline-offset: 2px; }
     ```

     `--wn-focus` נקבע על ידי `Surface` (Task 8). רכיב של React Aria מסמן פוקוס מקלדת ב-`data-focus-visible`, וקישור רגיל ב-`:focus-visible`.
- **`index.css`:** מוסיפים `@import "./wn/wn.css";` כשורה השנייה, מיד אחרי `@import "tailwindcss";`. שום דבר אחר.

**פקודות הוכחה** (מתוך `web/`): `npm test -- src/legacyTokens.test.ts src/wn/tokens.test.ts src/theme.test.ts src/test/colorGuards.test.ts src/test/motionGuards.test.ts src/pwa`, אחר כך `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.

**קריטריוני קבלה:**

- `git diff main -- web/src/index.css` מראה שורה אחת שנוספה. `git diff main -- web/src/theme.test.ts` ריק.
- `grep -c "font-src 'self'" web/dist/_headers` נותן 1 אחרי ה-build, ו-`web/src/pwa/headers.ts` לא השתנה.
- בדוח: הגודל בבתים של כל אחד משלושת הקבצים, והסכום.

---

### Task 4: ליבת השפה: סוגים, אחסון במכשיר, תאריך ושעה, `ltr()`

**מודל:** `sonnet`. פונקציות טהורות עם בדיקות; בלי React.

**איך זה מתחבר:** זה המודול שכל שאר התשתית נשענת עליו. `locales.ts` אומר אילו שפות יש, מה הכיוון של כל אחת ואיך קוראים וכותבים את הבחירה במכשיר. `format.ts` מעצב תאריך ושעה לפי שפה, והוא מה שמסכים חדשים יקראו במקום הקבוע `LOCALE`. `ltr()` שומר על טווח שעות משמאל לימין בתוך משפט עברי, כמו ש-`isolate()` הקיים שומר על שם של משתמש. הקוד הישן ממשיך להשתמש ב-`i18n/locale.ts` בלי שינוי.

**קבצים:**

- חדש: `web/src/i18n/locales.ts`, `web/src/i18n/locales.test.ts`
- חדש: `web/src/i18n/format.ts`, `web/src/i18n/format.test.ts`
- `web/src/i18n/bidi.ts`, וחדש: `web/src/i18n/bidi.test.ts`
- לא נוגעים ב-`web/src/i18n/locale.ts`.

**הבדיקות שנכתבות קודם:**

1. `locales.test.ts`:
   - `LOCALES` שווה `['he', 'en']`, `DEFAULT_LOCALE` שווה `'en'`, `LOCALE_STORAGE_KEY` שווה `'whatsnext.locale'`.
   - `DIRECTION` שווה `{ he: 'rtl', en: 'ltr' }`, ו-`INTL_LOCALE` שווה `{ he: 'he-IL', en: 'en-IL' }`.
   - `isLocale('he')` ו-`isLocale('en')` אמת; `isLocale('fr')`, `isLocale('HE')`, `isLocale(null)`, `isLocale(1)` שקר.
   - `readDeviceLocale(storage)`: מחזיר את הערך השמור כשהוא שפה; `null` כשאין ערך, כשהערך אינו שפה, כש-`storage` הוא `null`, וכש-`getItem` זורק.
   - `writeDeviceLocale(storage, 'he')` כותב ומחזיר `true`; מחזיר `false` בלי לזרוק כש-`storage` הוא `null` או כש-`setItem` זורק.
   - `INTL_LOCALE.en` שווה ל-`LOCALE` מ-`./locale` (כך האנגלית החדשה והישנה נשארות אותו פורמט).
2. `format.test.ts`, עם `const at = new Date('2027-01-17T07:00:00Z')` ו-`timeZone = 'Asia/Jerusalem'` (יום ראשון, 09:00 בישראל):
   - `formatTime(at, 'en', tz)` ו-`formatTime(at, 'he', tz)` שניהם `'09:00'`. עם `new Date('2027-01-17T22:05:00Z')` שניהם `'00:05'` (לא `'24:05'`, לא AM/PM).
   - `formatDay(at, 'en', tz)` הוא `'Sun, 17 January'`. `formatDay(at, 'he', tz)` מכיל `'17 בינואר'` ומתחיל ב-`'יום א'`.
   - `formatDayLong(at, 'en', tz)` הוא `'Sunday, 17 January'`. בעברית מכיל `'יום ראשון'` ו-`'17 בינואר'`.
   - `formatDate(at, 'en', tz)` הוא `'17 January 2027'`. בעברית מכיל `'17 בינואר 2027'`.
   - `formatTimeRange(at, new Date('2027-01-17T07:45:00Z'), locale, tz)` הוא `ltr('09:00–09:45')` בשתי השפות (מקף en dash, U+2013).
   - אף פלט בעברית לא מכיל אות לטינית, ואף פלט באנגלית לא מכיל אות עברית.
   - בלי `timeZone` הפונקציות לא זורקות.
   - אם הפלט העברי של ICU שונה בפיסוק מהציפייה (גרש מול אפוסטרוף), לא מתקנים את המחרוזת בקוד: מדווחים, ומשאירים את הבדיקה על מה ש-Intl נותן.
3. `bidi.test.ts`: `isolate('x')` הוא `'⁨x⁩'` (התנהגות קיימת, נעולה עכשיו). `ltr('16:00–17:15')` הוא `'⁦' + '16:00–17:15' + '⁩'`.

**השינוי:**

- `locales.ts`:

  ```ts
  export const LOCALES = ['he', 'en'] as const
  export type Locale = (typeof LOCALES)[number]
  export type Direction = 'rtl' | 'ltr'
  export const DEFAULT_LOCALE: Locale = 'en'
  export const LOCALE_STORAGE_KEY = 'whatsnext.locale'
  export const DIRECTION: Readonly<Record<Locale, Direction>>
  export const INTL_LOCALE: Readonly<Record<Locale, string>>
  export function isLocale(value: unknown): value is Locale
  export function readDeviceLocale(storage: Pick<Storage, 'getItem'> | null): Locale | null
  export function writeDeviceLocale(storage: Pick<Storage, 'setItem'> | null, locale: Locale): boolean
  ```

  הקריאה והכתיבה בדפוס של `readChoice` ו-`writeChoice` ב-`theme/theme.ts` (try/catch, אף פעם לא זורק). את האחסון עצמו מקבלים מ-`deviceStorage()` שכבר קיים שם; רק מייבאים אותו, לא משנים את הקובץ.
- `format.ts`: חמש הפונקציות מהבדיקה, כל אחת `(at: Date, locale: Locale, timeZone?: string) => string` (ו-`formatTimeRange` עם שני תאריכים). כולן בונות `Intl.DateTimeFormat(INTL_LOCALE[locale], …)`: שעה עם `hour: '2-digit', minute: '2-digit', hourCycle: 'h23'`; `formatDay` עם `weekday: 'short', day: 'numeric', month: 'long'`; `formatDayLong` עם `weekday: 'long'`; `formatDate` עם `day: 'numeric', month: 'long', year: 'numeric'`. ה-formatters נשמרים ב-`Map` לפי שפה, אזור ואפשרויות, כי בנייה שלהם יקרה. הערה בראש הקובץ: הקוד הישן משתמש ב-`LOCALE` מ-`locale.ts` עד W04; קוד חדש משתמש רק בקובץ הזה.
- `bidi.ts`: מוסיפים `export const ltr = (text: string) => \`⁦${text}⁩\`` עם הערה: שעות, טווחי שעות ותאריכים במספרים נשארים משמאל לימין בתוך משפט עברי (design-language סעיף 7). התווים נכתבים כ-escape. את `isolate` לא משנים.

**פקודות הוכחה** (מתוך `web/`): `npm test -- src/i18n`, אחר כך `npm test`, `npm run lint`, `npm run typecheck`.

**קריטריוני קבלה:** `git diff main -- web/src/i18n/locale.ts` ריק; אף קובץ מחוץ ל-`web/src/i18n/` לא השתנה.

---

### Task 5: שני מילונים ו-guards של השפה

**מודל:** `sonnet`. מבנה מילון, בדיקת שוויון מפתחות ועדכון של guard קיים.

**איך זה מתחבר:** מעכשיו יש שני מקומות לטקסט. הישן, `i18n/en*.ts`, באנגלית בלבד ונמחק ב-W04. החדש, `i18n/dict/`, מילון אחד לכל שפה עם אותם מפתחות. `sourceGuards.test.ts` הוא מה שמונע מעברית לזלוג לקוד: עד היום הוא אסר עברית בכל `web/src`, ועכשיו הוא מתיר אותה במקום אחד נוסף, המילון העברי. Task 6 מחבר את המילון לשפה הנבחרת, ו-Tasks 8 עד 10 ממלאים אותו.

**קבצים:**

- חדש: `web/src/i18n/dict/en.ts`, `web/src/i18n/dict/he.ts`, `web/src/i18n/dict/index.ts`, `web/src/i18n/dict/dict.test.ts`
- `web/src/test/sourceGuards.test.ts`
- `web/eslint/guards.js` (שתי הודעות), ו-`web/eslint/guards.test.js` אם הוא בודק את נוסח ההודעה

**הבדיקות שנכתבות קודם:**

1. `dict.test.ts`:
   - `keyPaths(en)` שווה בדיוק ל-`keyPaths(he)`, כש-`keyPaths` אוסף רקורסיבית את נתיבי העלים (`'common.back'`) ממוין. עלה הוא מחרוזת או פונקציה.
   - לכל נתיב, סוג העלה זהה בשני המילונים, ולפונקציה אותו `length`.
   - הבדיקה תופסת הבדל: `keyPaths({ a: { b: 'x' } })` שונה מ-`keyPaths({ a: { c: 'x' } })`.
   - אף מחרוזת במילון העברי לא מכילה אות לטינית (`/[A-Za-z]/`) אחרי שמסירים ממנה את המילים המותרות `['Google']`. זה הכלל "אין ערבוב" (spec סעיף 3).
   - אף מחרוזת במילון האנגלי לא מכילה אות עברית.
   - `dictionaries.en === en`, `dictionaries.he === he`, ו-`dictionaryOf('he') === he`.
2. `sourceGuards.test.ts`:
   - `mayHoldHebrew` מתיר גם קובץ שמתאים ל-`/^i18n\/dict\/he[A-Za-z]*\.ts$/`. שם הבדיקה הופך ל-`'has no Hebrew letter outside the Hebrew dictionary, tests and sample user content'`.
   - בדיקה חדשה `'the Hebrew allowance is the Hebrew dictionary alone'`: `mayHoldHebrew('i18n/dict/he.ts')` אמת; `'i18n/dict/en.ts'`, `'i18n/en.ts'`, `'wn/PrimaryButton.tsx'`, `'i18n/dict/index.ts'`, `'i18n/hebrew.ts'` שקר.
   - `describe` חדש, `'the voice of the new dictionaries'`, על הקבצים `i18n/dict/(en|he)[A-Za-z]*.ts`, עם `literalsOf` הקיים: אף מחרוזת לא מתאימה ל-`/!(\s|$)/`, ל-`/\.\.\./`, ל-`/\b(Oops|Awesome|successfully)\b/i` או ל-`/כל הכבוד/`. ועוד בדיקה שה-guard באמת קורא את `i18n/dict/en.ts` ואת `i18n/dict/he.ts`.
   - שאר הכללים בקובץ לא משתנים (אימוג׳י, קול `en*.ts`, טבעת פוקוס, שכבות, ומה ש-W01 הוסיף).

**השינוי:**

- `dict/en.ts`: `export const en = { languageName: 'English', common: { back: 'Back', add: 'Add something' } } as const`. הערה בראש: המילון של WhatsNext; אותם מפתחות ב-`he.ts`; הקול לפי design-language סעיף 8; שמות משתנים ומפתחות באנגלית.
- `dict/he.ts`: `export const he: Dictionary = { languageName: 'עברית', common: { back: 'חזרה', add: 'הוספה' } }`. (`'חזרה'` ו-`'הוספה'` הם הניסוחים של הקנבס.)
- `dict/index.ts`: מהסוג של `en` גוזרים `Dictionary` שבו כל עלה מחרוזת הוא `string` וכל פונקציה שומרת על החתימה שלה (סוג ממופה רקורסיבי, כדי ש-`he` לא יידרש להיות שווה לאנגלית אות באות). מייצאים `dictionaries: Record<Locale, Dictionary>` ו-`dictionaryOf(locale)`. ה-`Locale` מ-`../locales`. אם Task 4 עוד לא ב-`main` של הענף, מגדירים כאן זמנית `type Locale = 'he' | 'en'` ומדווחים.
- `languageName` הוא שם השפה בשפה עצמה. כך המתג בגלריה (ומסך השפה ב-W05) מציג "עברית" מתוך המילון העברי ו-"English" מתוך האנגלי, בלי אות עברית מחוץ למילון העברי.
- `eslint/guards.js`: ב-`TEXT_MESSAGE` וב-`TEXT_ATTRIBUTE_MESSAGE` מחליפים את `src/i18n/en.ts` ב-`the dictionaries (src/i18n/dict for new screens, src/i18n/en.ts for old ones)`. הכללים עצמם לא משתנים.

**פקודות הוכחה** (מתוך `web/`): `npm test -- src/i18n/dict src/test/sourceGuards.test.ts eslint`, אחר כך `npm test`, `npm run lint`, `npm run typecheck`.

**קריטריוני קבלה:**

- מחיקה של מפתח מ-`he.ts` מפילה גם את `npm run typecheck` וגם את `dict.test.ts` (המפתח בודק ידנית ומחזיר).
- `git diff main -- web/src/i18n/en.ts` ריק.

---

### Task 6: `LocaleProvider`, `<html lang dir>` וסנכרון עם הפרופיל

**מודל:** `opus`. לוגיקה עדינה: שני מקורות אמת (מכשיר ופרופיל), עדכון אופטימי, ומצב בלי רשת.

**תלות:** Tasks 4 ו-5. מ-Task 2 צריך רק את החוזה: `GET /me` מחזיר `locale: 'he' | 'en' | null`, ו-`PATCH /me {locale}` שומר ומחזיר את הפרופיל המלא עם `plan_affected`.

**איך זה מתחבר:** `LocaleProvider` מחזיק את השפה הנוכחית ועוטף את כל האפליקציה. ממנו נגזרים שלושה דברים: `lang` ו-`dir` על `<html>` (מה שהופך את הפריסה), המילון ש-`useT()` מחזיר, וה-locale ש-React Aria מקבל (`I18nProvider`). לפני כניסה המקור הוא המכשיר; אחרי כניסה `LocaleSync` משווה מול `GET /me`. ב-W03 אף אחד בייצור לא כותב שפה למכשיר (מסך השפה הוא W05), ולכן הכול נשאר אנגלית והמסכים הישנים לא משתנים. זו לא הנחה אלא בדיקה במשימה הזו.

**כללי הסנכרון (מחייבים):**

| מצב | מה קורה |
| --- | --- |
| לא מחובר | השפה היא מה שבמכשיר, או `'en'` כשאין בחירה. |
| מחובר, `me.locale` הוא `'he'` או `'en'` | הפרופיל גובר: אם הוא שונה מהשפה הנוכחית, מאמצים אותו וכותבים אותו למכשיר. בלי PATCH. |
| מחובר, `me.locale === null`, ויש בחירה במכשיר | כניסה ראשונה: `PATCH /me {locale: <המכשיר>}` פעם אחת למשתמש, ורק כשלא במצב קריאה בלבד (`useReadOnly()`). כישלון לא נשלח שוב עד טעינה מחדש. |
| מחובר, `me.locale === null`, ואין בחירה במכשיר | לא קורה כלום. נשארים ב-`'en'`, והפרופיל נשאר `null`. |
| מחובר, `me.locale === undefined` (שרת ישן, או snapshot ישן מהמכשיר) | לא קורה כלום. |
| `changeLocale(next)` כשלא מחובר | כותבים למכשיר ומחליפים שפה. |
| `changeLocale(next)` כשמחובר | מחליפים שפה וכותבים למכשיר מיד; מעדכנים אופטימית את ה-cache של `me` (`locale: next`); `PATCH /me {locale: next}`. כישלון מחזיר את ה-cache לערך הקודם, והכלל "הפרופיל גובר" מחזיר את השפה. |
| `changeLocale(next)` כשמחובר ובקריאה בלבד | לא משנה כלום, ומחזיר `false`. |

**קבצים:**

- חדש: `web/src/i18n/LocaleProvider.tsx`, `web/src/i18n/LocaleProvider.test.tsx`
- חדש: `web/src/i18n/LocaleSync.tsx`, `web/src/i18n/LocaleSync.test.tsx`
- `web/src/app/AppProviders.tsx`
- `web/src/api/me.ts` (סוגים בלבד)
- `web/shots/app/server/me.ts` (שדה אחד)

**הבדיקות שנכתבות קודם:**

1. `LocaleProvider.test.tsx` (עם `storage` מזויף שמועבר כ-prop, כמו ב-`ThemeProvider.test.tsx`):
   - בלי בחירה במכשיר: `document.documentElement.lang === 'en'` ו-`dir === 'ltr'`; `useAppLocale()` מחזיר `{ locale: 'en', dir: 'ltr' }`; `useT().common.back === 'Back'`.
   - עם `'he'` במכשיר: `lang === 'he'`, `dir === 'rtl'`, `useT().common.back === 'חזרה'`, כבר ב-render הראשון (בלי הבהוב של אנגלית: בודקים את הטקסט מיד אחרי `render`, בלי `await`).
   - `setLocale('he')` מחליף את שלושתם, כותב `'he'` למפתח `whatsnext.locale`, ומחזיר `true`; עם אחסון שזורק הוא עדיין מחליף שפה ומחזיר `false`.
   - ערך לא חוקי במכשיר (`'fr'`) מתנהג כמו אין בחירה.
   - `useAppLocale()` ו-`useT()` מחוץ ל-provider מחזירים את ברירת המחדל (`'en'`, המילון האנגלי), כדי שבדיקות של רכיב בודד לא יצטרכו עטיפה.
   - `useLocale()` של `react-aria-components` בתוך `AppProviders` מחזיר `locale: 'en-IL'`, `direction: 'ltr'` בלי בחירה, ו-`'he-IL'`, `'rtl'` עם `'he'` במכשיר.
2. `LocaleSync.test.tsx` (עם `createFakeAuth`, `fakeApi` ו-`QueryClient`, בדפוס של `app/TimezoneSync.test.tsx`): בדיקה אחת לכל שורה בטבלת הכללים. בנוסף:
   - אחרי PATCH מוצלח של "כניסה ראשונה", ה-cache של `me` מחזיק את התשובה, ו-render נוסף לא שולח PATCH שני.
   - שני משתמשים באותו מכשיר: PATCH אחד לכל משתמש.
   - **המסכים הישנים:** בלי בחירה במכשיר, ועם `me.locale` שהוא `'en'`, `null` או חסר, לא נשלח אף PATCH, ו-`<html>` נשאר `lang="en" dir="ltr"`.
   - כישלון של `changeLocale` (ה-PATCH נדחה): השפה חוזרת לערך של הפרופיל, וגם המכשיר.
3. הבדיקות הקיימות של `AppProviders`, `AppShell`, `TimezoneSync` ו-`OnboardingGate` נשארות ירוקות בלי שינוי. אם אחת נשברת כי `GET /me` נקרא עכשיו גם מ-`LocaleSync`, לא מרחיבים את ה-fake בשקט: מדווחים למנהל איזו בדיקה ולמה.

**השינוי:**

- `LocaleProvider.tsx`: מייצא `LocaleProvider({ children, storage? })`, `useAppLocale(): { locale, dir, setLocale }` ו-`useT(): Dictionary`. המצב ההתחלתי נקרא סינכרונית מ-`readDeviceLocale(storage ?? deviceStorage())`. `lang` ו-`dir` נכתבים ל-`document.documentElement` ב-`useLayoutEffect`. השם `useAppLocale` ולא `useLocale`, כדי לא להתנגש עם ה-hook של React Aria.
- `LocaleSync.tsx`: רכיב שלא מציג כלום, ו-hook `useChangeLocale(): (next: Locale) => boolean`. קורא `useMe()` ו-`useUserId()` (מ-`api/me`), `useReadOnly()` (מ-`offline/useReadOnly`), `useApi()` ו-`useQueryClient()`. את ה-PATCH שולח בעצמו: `api.patch<MePatchResponse>('/me', { locale })`, ובהצלחה `queryClient.setQueryData(meKey(userId), answer)`. לא מייבא מ-`onboarding/api` (קוד ישן שנמחק). "פעם אחת למשתמש" נשמר ב-`useRef`, כמו `sent` ב-`TimezoneSync.tsx`.
- `AppProviders.tsx`: `LocaleProvider` עוטף הכול, מיד בתוך `QueryClientProvider`. `I18nProvider` מקבל `INTL_LOCALE[locale]` במקום `LOCALE` (רכיב פנימי קטן שקורא `useAppLocale()`). `<LocaleSync />` יושב בתוך `PushProvider`, לפני `{children}`. סיבה: שם יש כבר auth, API ו-query client, והוא ישרוד את החלפת ה-shell ב-W04.
- `api/me.ts`: ל-`Me` מוסיפים `locale?: Locale | null` עם הערה (W03: null עד שנבחרה שפה; חסר ב-snapshot ישן ומול שרת ישן). ל-`MePatch` מוסיפים `'locale'` לרשימת ה-`Pick`.
- `shots/app/server/me.ts`: ל-`BASE` מוסיפים `locale: 'en'`, כדי שהמשתמש של מכונת הצילום יתנהג כמשתמש קיים אחרי המיגרציה.

**פקודות הוכחה** (מתוך `web/`): `npm test -- src/i18n src/app shots`, אחר כך `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`. ולבסוף `npm run shots -- --filter calendar-data --theme day --viewport phone`: הצילום נראה כמו לפני המשימה.

**קריטריוני קבלה:**

- כל שורה בטבלת הכללים מכוסה בבדיקה.
- `git diff main -- web/src/app/AppShell.tsx web/src/i18n/locale.ts web/src/theme` ריק.
- אין `en-IL` חדש בקוד מחוץ ל-`i18n/locales.ts`.

---

### Task 7: אייקוני הקו של הקנבס

**מודל:** `haiku`. העתקה של נתיבי SVG נתונים לתבנית קיימת.

**איך זה מתחבר:** הכלל בפרויקט הוא שאייקון הוא רכיב מ-`web/src/ui/icons/`, ו-ESLint אוכף אותו. האייקונים הישנים מצוירים עם "שכבת נייר" (מילוי שקוף) ובקו 1.75; האייקונים של הקנבס הם קו נקי ועבה יותר. לכן הם מקבלים בסיס משלהם בקובץ חדש באותה תיקייה, עם שמות שמתחילים ב-`Wn` כדי לא להתנגש עם `Check`, `Plus`, `Camera` ו-`Pencil` של lucide שמיוצאים מ-`glyphs.ts`. האייקון לוקח את הצבע מהטקסט שסביבו (`currentColor`), וכך הרכיב שמחזיק אותו קובע את הצבע.

**קבצים:**

- חדש: `web/src/ui/icons/wn.tsx`, `web/src/ui/icons/wn.test.tsx`
- `web/src/ui/icons/index.ts` (שורת `export * from './wn'` בלבד)

**הבדיקה שנכתבת קודם** (`wn.test.tsx`, בדפוס של `icons.test.tsx`):

- `WN_ICONS` מכיל בדיוק 13 רכיבים, בשמות שבטבלה.
- כל אייקון: `viewBox="0 0 24 24"`, `fill="none"`, `stroke="currentColor"`, `stroke-linecap="round"`, `stroke-linejoin="round"`, `focusable="false"`; ברירת המחדל `width="20"`, `height="20"`, `stroke-width="2.2"`; `size` ו-`strokeWidth` שהועברו מתקבלים; אין באף אחד צבע קבוע (`#`, `rgb`) ואין `fill-opacity`.
- בלי `label` האייקון `aria-hidden="true"`; עם `label` הוא `role="img"` עם `aria-label`.
- `WnArrowIcon` ו-`WnBackIcon` נושאים את המחלקה `rtl:-scale-x-100`; אחד-עשר האחרים לא.
- ה-`d` של כל נתיב שווה בדיוק למחרוזת שבטבלה.
- `ARCHI_ICONS` לא השתנה (עדיין 26), ואין שם ב-`WN_ICONS` שמיוצא גם מ-`glyphs.ts`.

**השינוי.** `wn.tsx` מייצא `createLineIcon(displayName, children, options?: { directional?: boolean })`: אותו מבנה כמו `createIcon` ב-`Icon.tsx` (אותם `IconProps`), עם `strokeWidth = 2.2` כברירת מחדל, בלי שכבת נייר, וכש-`directional` מוסיף את המחלקה `rtl:-scale-x-100` לפני ה-`className` שהועבר. מייצא גם `WN_ICONS: Record<string, IconComponent>`. הנתיבים, מילה במילה מהקנבס:

| רכיב | תוכן ה-SVG | מתהפך |
| --- | --- | --- |
| `WnArrowIcon` | `<path d="M5 12h14M13 6l6 6-6 6"/>` | כן |
| `WnBackIcon` | `<path d="M19 12H5M11 6l-6 6 6 6"/>` | כן |
| `WnCheckIcon` | `<path d="M5 12.5l4.5 4.5L19 7.5"/>` | לא |
| `WnPlusIcon` | `<path d="M12 5v14M5 12h14"/>` | לא |
| `WnMicIcon` | `<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>` | לא |
| `WnCameraIcon` | `<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>` | לא |
| `WnPhotoIcon` | `<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10.5" r="1.6"/><path d="M21 15l-4.5-4.5L8 19"/>` | לא |
| `WnPencilIcon` | `<path d="M4 20h4l10.5-10.5a2.8 2.8 0 0 0-4-4L4 16v4zM13.5 6.5l4 4"/>` | לא |
| `WnRefreshIcon` | `<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/>` | לא |
| `WnSunIcon` | `<path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M19 5l-1.4 1.4M6.4 17.6L5 19"/>` | לא |
| `WnClockIcon` | `<path d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2"/>` | לא |
| `WnLinkIcon` | `<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>` | לא |
| `WnReturnIcon` | `<path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5"/>` | לא |

`WnReturnIcon` הוא האייקון של התראת הפספוס בקנבס (חץ שחוזר אחורה); הוא לא ברשימה של המנהל אבל הקנבס משתמש בו.

**פקודות הוכחה** (מתוך `web/`): `npm test -- src/ui/icons`, אחר כך `npm test`, `npm run lint`, `npm run typecheck`.

**קריטריוני קבלה:** `git diff main -- web/src/ui/icons` מראה רק את שני הקבצים החדשים ושורה אחת ב-`index.ts`.

---

### Task 8: `Surface`, ארבעת הכפתורים, `Wordmark` וטבלת הניגודיות

**מודל:** `fable`. עיצוב חזותי: הרכיבים צריכים להיראות כמו הקנבס על כל משטח.

**תלות:** Tasks 3, 6, 7.

**איך זה מתחבר:** `Surface` הוא משטח צבע. הוא צובע את הרקע והטקסט, קובע את צבע טבעת הפוקוס (`--wn-focus`), ומודיע לילדים שלו דרך React context על איזה משטח הם יושבים. כל כפתור קורא `useSurface()` ולוקח את הצבעים שלו מהטבלה ב-`surfaces.ts`. לכן מי שבונה מסך ב-W04 כותב `<PrimaryButton>` בלי לבחור גרסה: על כחול הוא יוצא לבן, ועל שחור ליים. בדיקת הניגודיות עוברת על אותה טבלה, אז כל זוג שמגיע למסך נבדק. קבצים לקריאה לפני שמתחילים: `docs/design/canvas/Main.dc.html`, `Welcome.dc.html`, `Focus.dc.html`, `Bank.dc.html`, `Missed.dc.html`, `Voice.dc.html`.

**קבצים** (כולם חדשים, ב-`web/src/wn/`):

- `surfaces.ts`, `contrast.test.ts`, `noMotion.test.ts`
- `Surface.tsx`, `Pressable.tsx`, `PrimaryButton.tsx`, `SecondaryButton.tsx`, `TextButton.tsx`, `IconButton.tsx`, `Wordmark.tsx`
- `buttons.test.tsx`, `Surface.test.tsx`, `Wordmark.test.tsx`
- `index.ts` (מייצא את כל הערכה)

**הבדיקות שנכתבות קודם:**

1. `contrast.test.ts` (`// @vitest-environment node`): קורא את הערכים מ-`wn.css` ומחשב ניגודיות WCAG (אותן `luminance` ו-`contrast` כמו ב-`theme.test.ts`, מועתקות לכאן; לא מייבאים מקובץ בדיקה).
   - לכל אחד משמונת המשטחים ב-`SURFACES`: טקסט על רקע, טקסט משני על רקע, טקסט הכפתור הראשי על הרקע שלו, טקסט הכפתור המשני על הרקע שלו, כפתור הטקסט על המשטח: כולם 4.5:1 לפחות.
   - אייקון הכפתור העגול על הרקע שלו, וטבעת הפוקוס על המשטח: 3:1 לפחות.
   - `muted` מופיע כטקסט רק במשטחים `bg`, `surface`, `white`; `on-ink-muted` רק ב-`ink`.
   - `SURFACES` שווה בדיוק לטבלת המשטחים שב-Global Constraints (snapshot מפורש של האובייקט), כדי ששינוי בצבע יהיה שינוי מודע.
   - הכפתור המשני במצב `attention` (קורל עם טקסט שחור): 4.5:1.
2. `noMotion.test.ts`: אף קובץ תחת `src/wn/` (חוץ מבדיקות) לא מכיל `transition`, `animate-`, `duration-`, `@keyframes` או `animation`. הערה: W04 מוסיף את שלוש התנועות של שפת העיצוב, תחת `motion-safe:`, ומעדכן את הבדיקה הזו.
3. `Surface.test.tsx`: `<Surface tone="blue">` נושא `bg-wn-blue`, `text-wn-white`, `font-wn-sans` ו-`style` עם `--wn-focus: var(--color-wn-white)`; `tone="lime"` נושא `--wn-focus: var(--color-wn-ink)`. `useSurface()` מחזיר את המשטח הקרוב ביותר, ו-`'bg'` בלי `Surface`. `as="section"` משנה את התג.
4. `buttons.test.tsx`:
   - `PrimaryButton` בלי `to` הוא `<button type="button">`; עם `to="/x"` (בתוך `MemoryRouter`) הוא `<a href="/x">`. לחיצה קוראת ל-`onPress`. `isDisabled` מונע אותה.
   - `PrimaryButton` על כל אחד משמונת המשטחים נושא את מחלקות הרקע והטקסט מהטבלה (`it.each` על `SURFACES`). אותו דבר ל-`SecondaryButton`, ל-`TextButton` ול-`IconButton`.
   - כל ארבעת הכפתורים נושאים `wn-focus` ו-`font-wn-sans`; `PrimaryButton` נושא `min-h-17` ו-`w-full`; `SecondaryButton` נושא `min-h-15`, וב-`size="sm"` נושא `min-h-11`; `TextButton` נושא `min-h-11` ו-`min-w-11`; `IconButton` נושא `size-11`.
   - `IconButton` חייב `aria-label` (נבדק בסוג, עם `// @ts-expect-error` בבדיקה), והאייקון שבו `aria-hidden`.
   - `iconEnd={WnArrowIcon}` ב-`PrimaryButton` מצייר את האייקון אחרי הטקסט, בגודל 22, `aria-hidden`.
   - `SecondaryButton attention` נושא `bg-wn-coral text-wn-ink` על כל משטח חוץ מ-`coral`, ושם הוא נשאר לפי הטבלה.
   - `expectNoAxeViolations` (מ-`test/axe.ts`, עם `fragment: true`) על כל ארבעת הכפתורים בתוך `Surface tone="blue"`.
5. `Wordmark.test.tsx`: מציג בדיוק `whatsnext`; `dir="ltr"`, `lang="en"`, `translate="no"`; נושא `font-wn-display font-bold tracking-wn-title text-wn-button`; גם בתוך `LocaleProvider` עם `'he'` הוא נשאר `dir="ltr"`.

**השינוי:**

- `surfaces.ts`: `export type SurfaceTone = 'bg' | 'surface' | 'white' | 'lime' | 'lilac' | 'coral' | 'blue' | 'ink'`, ו-`export const SURFACES: Record<SurfaceTone, {…}>` עם שמות הטוקנים מהטבלה ב-Global Constraints (למשל `blue: { bg: 'blue', text: 'white', muted: 'white', primary: { bg: 'white', text: 'ink' }, secondary: { bg: 'ink', text: 'white' }, textButton: 'white', iconButton: { bg: 'white', icon: 'ink' }, focus: 'white' }`). לצד הטבלה, מיפוי משם טוקן למחלקה, כתוב במפורש (`BG: Record<Token, string> = { lime: 'bg-wn-lime', … }`, `TEXT: { … 'text-wn-ink' … }`). סיבה: Tailwind מייצר מחלקה רק אם היא מופיעה כמחרוזת שלמה בקוד, ומחרוזת שמורכבת בזמן ריצה לא תיווצר.
- `Surface.tsx`: `Surface({ tone, as = 'div', className, children })` ו-`useSurface(): SurfaceTone`. המחלקות: רקע, טקסט, `font-wn-sans`. ה-`style`: `{ '--wn-focus': 'var(--color-wn-<focus>)' }`.
- `Pressable.tsx` (פנימי): עם `to` מצייר `Link` של `react-router`; בלי `to` מצייר `Button` של `react-aria-components` עם `type="button"`. תמיד מוסיף `wn-focus font-wn-sans cursor-pointer`. לחיצה: `data-[pressed]:opacity-85` (ולקישור `active:opacity-85`); disabled: `data-[disabled]:opacity-40 data-[disabled]:cursor-not-allowed`. בלי hover ובלי transition.
- `PrimaryButton`: גלולה ברוחב מלא. `inline-flex w-full min-h-17 items-center justify-center gap-2.5 rounded-full px-6 py-3 text-wn-button font-semibold` (68px, 20px, משקל 600, רווח 10px). `min-h` ולא `h`, כדי שטקסט מוגדל ל-200% יישבר ולא ייחתך. Props: `children`, `to?`, `onPress?`, `isDisabled?`, `type?`, `iconStart?: IconType`, `iconEnd?: IconType` (גודל 22, קו 2.2).
- `SecondaryButton`: `size="md"` (ברירת מחדל): `w-full min-h-15 gap-2 rounded-full px-6 py-3 text-wn-button-sm font-semibold` (60px, 18px). `size="sm"`: `min-h-11 rounded-full px-4.5 text-wn-body font-semibold`, בלי רוחב מלא (44px, 15px, ריפוד 18px). `attention?: boolean`. `iconStart?` (גודל 18, קו 2.4).
- `TextButton`: `inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-wn-action font-medium` (16px, משקל 500), בלי רקע ובלי קו תחתון, כמו בקנבס.
- `IconButton`: `inline-flex size-11 items-center justify-center rounded-full`, אייקון בגודל 20 ובקו 2.2. Props: `icon: IconType`, `'aria-label': string` (חובה), `to?`, `onPress?`.
- `Wordmark`: `<span dir="ltr" lang="en" translate="no" className="font-wn-display text-wn-button font-bold tracking-wn-title">` עם `PRODUCT_NAME.toLowerCase()` מ-`../product`. לא נוגעים ב-`app/Logo.tsx`.
- אין טקסט בתוך הרכיבים: כל תווית מגיעה כ-prop מהמסך, שלוקח אותה מ-`useT()`.

**פקודות הוכחה** (מתוך `web/`): `npm test -- src/wn src/test`, אחר כך `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.

**קריטריוני קבלה:**

- אין צבע קבוע, אין `ring-`, אין `outline-none` ואין גודל טקסט שרירותי ב-`web/src/wn/*.tsx` (`colorGuards`, `typeScale` ו-`sourceGuards` ירוקות בלי רשומת חריגה חדשה).
- אין מחלקה פיזית (`left`, `right`, `ml-`, `pr-`): `npm run lint` ירוק.
- אף קובץ מחוץ ל-`web/src/wn/` לא השתנה.

---

### Task 9: כרטיס "הדבר הבא", שורה ברשימה, מתג תצוגה, התראה ותגית

**מודל:** `fable`. עיצוב חזותי, כולל מיקום העיגולים והיפוך שלהם.

**תלות:** Task 8.

**איך זה מתחבר:** חמשת הרכיבים האלה בנויים מעל `Surface`: כל אחד הוא משטח בעצמו (הכרטיס צבעוני, השורה אפורה, ההתראה לבנה), ולכן כפתור שיושב בתוכו מקבל את הצבעים הנכונים לבד. עיגולי הקישוט ממוקמים במחלקות לוגיות (`-end-20`), אז בעברית הם עוברים לצד השני בלי שורת קוד. קבצים לקריאה: `docs/design/canvas/Main.dc.html`, `Missed.dc.html`, `Sim.dc.html`, `Bank.dc.html`, `Screenshot.dc.html`, `Calendar.dc.html`, `Notifications.dc.html`.

**קבצים** (חדשים, ב-`web/src/wn/`): `NextCard.tsx`, `ListRow.tsx`, `SegmentedToggle.tsx`, `NotificationCard.tsx`, `StatusChip.tsx`, `Label.tsx`, `components.test.tsx`; ועדכון של `index.ts`, `surfaces.ts` ו-`contrast.test.ts`.

**הבדיקות שנכתבות קודם:**

1. `contrast.test.ts`, תוספות:
   - `CARD_CIRCLES` (למטה): לכל עיגול, הניגודיות בין צבע העיגול לצבע הטקסט של הכרטיס היא 4.5:1 לפחות, או שהעיגול מסומן `clearOfText: true`. היחיד שמסומן כך הוא הליים על הכרטיס הכחול.
   - `StatusChip`: טקסט על רקע 4.5:1 בכל משטח; במצב `quiet` (אפור משטח עם `muted`) 4.5:1, והוא מוגדר רק ל-`bg` ול-`white`.
   - `SegmentedToggle`: לבן על שחור (הנבחר) ו-`muted` על `surface` (השאר): 4.5:1.
   - `ListRow`: שחור ו-`muted` על `surface` 4.5:1; הווי השחור על עיגול הליים 3:1.
   - `NotificationCard`: שחור ו-`muted` על לבן 4.5:1; לכל אחד מחמשת האריחים ב-`TILE_TONES`, האייקון על האריח 3:1.
2. `components.test.tsx`:
   - `NextCard tone="lime"`: מצייר שני עיגולים `aria-hidden`; `tone="coral"` שניים; `tone="blue"` אחד. מחלקות המיקום של כל עיגול הן לוגיות (מכילות `-end-` או `-start-`, ולא `left`/`right`). שלושת ה-slots (`header`, `children`, `footer`) מצוירים בסדר הזה, וכל אחד נושא `relative` (מעל העיגולים). ב-`tone="blue"` ה-slot של התווית נושא `max-w-37`.
   - כפתור ראשי בתוך `NextCard tone="blue"` נושא `bg-wn-white text-wn-ink`, ובתוך `tone="lime"` נושא `bg-wn-ink text-wn-white`.
   - `ListRow` בלי `onPress` ובלי `to` הוא `<div>`; עם `onPress` הוא `<button>` אחד שמכיל הכול; עם `to` הוא `<a>`. נושא `min-h-18`. הכותרת מצוירת דרך `UserText` (יש `data-user-text` ו-`dir="auto"`). `trailing={{ kind: 'check', label: 'x' }}` מצייר עיגול עם `role="img"` ו-`aria-label="x"`; בלי `label` העיגול `aria-hidden`. הצירוף `onPress` יחד עם `trailing` מסוג `action` נדחה בסוג (`// @ts-expect-error`), כי כפתור בתוך כפתור אסור.
   - `SegmentedToggle`: `role="radiogroup"` עם ה-`aria-label` שהועבר; לכל אפשרות `role="radio"`; הנבחרת `checked`. לחיצה על אחרת קוראת ל-`onChange` עם הערך שלה. חץ ימינה עובר לאפשרות הבאה ב-LTR ולקודמת ב-RTL (בתוך `I18nProvider locale="he-IL"`). כל אפשרות נושאת `min-h-11`.
   - `NotificationCard`: מציג את `Wordmark`, את השעה בתוך אלמנט עם `dir="ltr"` ו-`tabular-nums`, את הכותרת ואת הגוף; האריח `aria-hidden`; אין בו פקד.
   - `StatusChip`: `<span>`; על `lime` נושא `bg-wn-ink text-wn-white`; על `ink` נושא `bg-wn-ink-raised text-wn-white`; `quiet` על `bg` נושא `bg-wn-surface text-wn-muted`.
   - `Label`: נושא `text-wn-label font-semibold tracking-wn-label uppercase`.
   - `expectNoAxeViolations` (עם `fragment: true`) על כל אחד מהחמישה.
3. `noMotion.test.ts` נשאר ירוק.

**השינוי:**

- `Label`: `<span>` לתווית הקטנה (13px, משקל 600, ריווח 0.12em). האותיות הגדולות באות מ-CSS (`uppercase`) ולא מהמילון, כדי שקורא מסך לא יאיית "N-E-X-T". בעברית אין לזה השפעה.
- `StatusChip({ children, quiet? })`: `inline-flex items-center rounded-full px-3.5 py-2 text-wn-small font-semibold` (ריפוד 8 על 14, 14px). הצבעים לפי המשטח: בכל משטח חוץ מ-`ink`, רקע `ink` וטקסט `white`; על `ink`, רקע `ink-raised` וטקסט `white`. `quiet`: רקע `surface`, טקסט `muted`, `font-medium`. הטבלה נוספת ל-`surfaces.ts` (`CHIP`). לא פקד.
- `NextCard({ tone, header, children, footer })`, `tone: 'lime' | 'coral' | 'blue'` (שלושת המצבים בקנבס: הבא, פספוס, סימולציה). בנוי על `Surface`: `relative flex flex-col justify-between overflow-hidden rounded-wn-card px-6 pt-7 pb-6` (פינות 36, ריפוד 28/24/24). העיגולים, ב-`surfaces.ts`:

  ```ts
  export const CARD_CIRCLES = {
    lime:  [{ color: 'lilac', className: '-end-20 -top-20 size-62.5' },       // 250px, 80px outside
            { color: 'coral', className: '-start-17.5 top-37.5 size-37.5' }], // 150px
    coral: [{ color: 'lime',  className: '-end-22.5 -top-22.5 size-62.5' },   // 250px, 90px outside
            { color: 'lilac', className: '-start-15 top-42.5 size-32.5' }],   // 130px
    blue:  [{ color: 'lime',  className: '-end-20 -top-20 size-62.5', clearOfText: true }],
  }
  ```

  כל עיגול: `<div aria-hidden className="absolute rounded-full …">`. המידות הן של הקנבס (`size-62.5` הוא 250px). ב-`tone="blue"` ה-`header` עטוף ב-`max-w-37` (148px), כדי שתווית לבנה לא תגיע לעיגול הליים (1.29:1); על ליים וקורל כל העיגולים עוברים 4.5:1 מול טקסט שחור ואין הגבלה. הרכיב הוא משטח עם שלושה אזורים; את התווית, הכותרת והכפתור המסך מעביר.
- `ListRow({ title, subtitle?, trailing?, onPress?, to? })`: בנוי על `Surface tone="surface"`: `flex min-h-18 items-center gap-3.5 rounded-wn-row px-4.5 py-3.5` (72px, פינות 24, ריפוד 14 על 18). כותרת: `UserText` בתוך `text-wn-lead font-semibold leading-tight` (19px). שורת משנה: `text-wn-body text-wn-muted` (15px). `trailing`: `{ kind: 'check', label?: string }` מצייר `size-8 rounded-full bg-wn-lime text-wn-ink` עם `WnCheckIcon` בגודל 16 ובקו 3; `{ kind: 'action', node: ReactNode }` מצייר את מה שהועבר (בדרך כלל `SecondaryButton size="sm"`). השורה כולה לחיצה רק כשאין `action`.
- `SegmentedToggle<T extends string>({ 'aria-label', options: { value: T; label: string }[], value, onChange })`: `RadioGroup` ו-`Radio` של `react-aria-components`, `orientation="horizontal"`. המסילה: `inline-flex rounded-full bg-wn-surface px-1`. כל `Radio`: `inline-flex min-h-11 cursor-pointer items-center wn-focus` (שטח לחיצה 44px), ובתוכו `span`: `inline-flex h-9 items-center rounded-full px-4 text-wn-small font-semibold` (36px גלוי, 14px). נבחר: `bg-wn-ink text-wn-white`; לא נבחר: `text-wn-muted`. הצבעים נבחרים מה-render state של React Aria (`isSelected`), לא ב-`data-[…]`. מיועד למשטחים `bg` ו-`white`.
- `NotificationCard({ tone, icon, time, title, body })`: בנוי על `Surface tone="white"`: `flex items-center gap-3.5 rounded-wn-row px-4 py-3.5` (פינות 24, ריפוד 14 על 16). אריח: `flex size-11 shrink-0 items-center justify-center rounded-wn-tile` (44px, פינות 14), אייקון בגודל 22 ובקו 2.3. `TILE_TONES` ב-`surfaces.ts`: `lime` (אייקון ink), `coral` (ink), `lilac` (ink), `blue` (white), `ink` (lime). שורת עליונה: `flex justify-between gap-2 text-wn-caption text-wn-muted` עם `Wordmark` (במחלקות של השורה, לא בגודל הלוגו) ועם `<span dir="ltr" className="tabular-nums">`. כותרת: `text-wn-action font-semibold leading-tight`. גוף: `text-wn-small text-wn-muted`. `title` ו-`body` הן מחרוזות מהמילון; שם של קורס בתוכן נעטף אצל הקורא ב-`isolate()`.

**פקודות הוכחה** (מתוך `web/`): `npm test -- src/wn src/test`, אחר כך `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.

**קריטריוני קבלה:** כמו ב-Task 8, ובנוסף: אף קובץ מחוץ ל-`web/src/wn/` לא השתנה, ו-`web/src/ui/SegmentedControl.tsx` הישן לא נגע.

---

### Task 10: הגלריה, ה-scenes והדגל של shots

**מודל:** `fable`. עמוד שמציג את העיצוב, וניסוחים בעברית בקול של המוצר.

**תלות:** Tasks 6 ו-9.

**איך זה מתחבר:** הגלריה היא השער של ה-scope: עמוד אחד שמציג כל רכיב חדש על כל משטח שמותר לו, עם מתג שפה. המתג קורא ל-`useChangeLocale()`, כלומר לאותו מנגנון שמסך השפה ישתמש בו ב-W05, ולכן לחיצה עליו הופכת את `<html dir>`, את כל הטקסט ואת העיגולים. מכונת הצילום פותחת את העמוד פעמיים: פעם עם `whatsnext.locale = en` ב-localStorage ופעם עם `he`. הטקסטים באים מהמילונים, ושמות הקורסים (תוכן משתמש) מ-`dev/sampleContent.ts`.

**קבצים:**

- חדש: `web/src/dev/GalleryPage.tsx`, `web/src/dev/GalleryPage.test.tsx`
- `web/src/i18n/dict/en.ts`, `web/src/i18n/dict/he.ts` (מפתח `gallery`)
- `web/src/app/routes.tsx` (route אחד)
- `web/shots/vite.config.ts` (`define` אחד)
- `web/shots/scenes.ts`, `web/shots/run/acts.ts`, ואם צריך `web/shots/run/acts.test.ts`
- `web/src/app/routes.test.tsx` (אם יש בו רשימה סגורה של routes)

**הבדיקות שנכתבות קודם:**

1. `GalleryPage.test.tsx` (עם `mountRoute('/dev/gallery', { auth: createFakeAuth(null) })`, כמו `ComponentsPage.a11y.test.tsx`):
   - העמוד נפתח בלי כניסה, עם `h1` אחד שהוא `en.gallery.title`.
   - יש `region` עם שם לכל אחד מהסעיפים שבטבלה למטה, ובכל אחד מופיע הרכיב שלו (למשל בסעיף הכפתור הראשי יש כפתור על כל אחד משמונת המשטחים).
   - **החלפת שפה:** לחיצה על האפשרות `he.languageName` במתג השפה: `document.documentElement.lang === 'he'` ו-`dir === 'rtl'`; ה-`h1` הוא `he.gallery.title`; אף מחרוזת מ-`en.gallery` (כל העלים) לא נמצאת עוד בטקסט של העמוד, חוץ מאלה ששוות בשני המילונים (הבדיקה קוראת את הטקסט של כל סעיף חוץ מסעיף האייקונים, שמציג שמות קוד באנגלית, ומתעלמת מהמתג עצמו); הלוגו עדיין `whatsnext` עם `dir="ltr"`. לחיצה חזרה מחזירה הכול.
   - שמות הקורסים (`sample.exams`) מופיעים זהים בשתי השפות, כל אחד בתוך אלמנט עם `data-user-text`.
   - `expectNoAxeViolations` על כל סעיף בנפרד (`fragment: true`), בשתי השפות.
2. `shots/scenes.test.ts` (קיים): אחרי הוספת ה-route, הבדיקה `covers every route with a scene` נכשלת עד שמוסיפים את ה-scenes. `/dev/gallery` לא נכנס ל-`SKIPPED`.
3. `dict.test.ts` (קיים) שומר ש-`gallery` זהה במפתחות בשני המילונים.

**השינוי:**

- `routes.tsx`: ליד `devRoutes` מוסיפים

  ```ts
  export const GALLERY_PATH = '/dev/gallery'
  const galleryRoutes: RouteObject[] =
    import.meta.env.DEV || import.meta.env.VITE_GALLERY === '1'
      ? [{ path: GALLERY_PATH, lazy: async () => ({ Component: (await import('../dev/GalleryPage')).GalleryPage }), HydrateFallback: () => null }]
      : []
  ```

  ומפזרים אותו אחרי `...devRoutes`, מחוץ ל-`RequireAuth`. ב-build של המוצר `VITE_GALLERY` לא מוגדר, Vite מחליף את התנאי ב-`false`, וה-route וה-chunk שלו נושרים.
- `shots/vite.config.ts`: מוסיפים `define: { 'import.meta.env.VITE_GALLERY': JSON.stringify('1') }`, עם הערה: הגלריה של הערכה החדשה נכנסת ל-build של הצילומים בלבד.
- `GalleryPage.tsx`: עמוד עם רקע משלו (`min-h-dvh bg-wn-bg text-wn-ink font-wn-sans`, כדי שלא יירש את הרקע הישן או את מצב הערב), עמודה ממורכזת ברוחב מרבי של 430px עם ריפוד צדדי של 20px. בראש: `Wordmark`, `h1`, ומתג שפה שהוא `SegmentedToggle` עם שתי אפשרויות: `{ value: 'he', label: dictionaries.he.languageName }` ו-`{ value: 'en', label: dictionaries.en.languageName }`, ו-`aria-label` מ-`t.gallery.language`. כל סעיף הוא `<section aria-labelledby>` עם `h2`. הסעיפים:

  | סעיף | מה מוצג |
  | --- | --- |
  | משטחים | שמונת המשטחים, בכל אחד שורת טקסט ושורת טקסט משני |
  | כפתור ראשי | על כל שמונת המשטחים; אחד עם `iconEnd={WnArrowIcon}`, אחד עם `iconStart={WnCheckIcon}`, אחד `isDisabled`, אחד כקישור (`to`) |
  | כפתור משני | `md` על כל המשטחים, `sm`, `attention`, ואחד עם `iconStart={WnPlusIcon}` |
  | כפתור טקסט | על כל המשטחים |
  | כפתור עגול | חזרה (`WnBackIcon`) והוספה (`WnPlusIcon`) על `bg`, `blue`, `ink`, `lime` |
  | כרטיס "הדבר הבא" | שלושה: `lime`, `coral`, `blue`. בכל אחד `Label` ו-`StatusChip` ב-header, כותרת ב-`font-wn-display text-wn-title font-semibold tracking-wn-title`, שורת "מה" עם שם קורס ב-`UserText`, שורת "למה", וכפתור ראשי עם חץ ב-footer. גובה מינימלי 34rem |
  | שורה ברשימה | ארבע שורות עם `sample.exams[0..3]`: שתיים עם וי, אחת עם כפתור `attention` קטן, אחת שכולה לחיצה |
  | מתג תצוגה | יום / רשימה, עם מצב מקומי |
  | התראה | חמשת האריחים (`lime` עם חץ, `coral` עם `WnReturnIcon`, `lilac` עם שמש, `blue` עם שעון, `ink` עם וי), על משטח `ink` כמו בקנבס |
  | תגית | רגילה על `lime`, `blue`, `ink`; שקטה על `bg` |
  | אייקונים | כל `WN_ICONS`, כל אחד עם שם הרכיב שלו (שם קוד, לא טקסט מוצר) |
  | תאריך ושעה | `formatDay`, `formatDayLong`, `formatDate`, `formatTime` ו-`formatTimeRange` על `new Date('2027-01-17T07:00:00Z')` ו-`'Asia/Jerusalem'`, בשפה הנוכחית |
  | כתב | שורה לכל אחד מ-13 הגדלים, והכותרת ב-`font-wn-display` |

- **המילונים**, מפתח `gallery`. מה שמסומן "קנבס" מחייב מילה במילה; השאר הצעה, והמפתח מלטש לפי סעיף 8 (גוף ראשון, קצר, בלי סימני קריאה, בלי מגדר בפנייה):

  | מפתח | en | he | מקור |
  | --- | --- | --- | --- |
  | `title` | Components | רכיבים | הצעה |
  | `language` | Language | שפה | הצעה |
  | `sections.surfaces` | Surfaces | משטחים | הצעה |
  | `sections.primary` | Primary button | כפתור ראשי | הצעה |
  | `sections.secondary` | Secondary button | כפתור משני | הצעה |
  | `sections.text` | Text button | כפתור טקסט | הצעה |
  | `sections.iconButton` | Round button | כפתור עגול | הצעה |
  | `sections.nextCard` | The next card | כרטיס הדבר הבא | הצעה |
  | `sections.listRow` | List row | שורה ברשימה | הצעה |
  | `sections.segmented` | View switch | מתג תצוגה | הצעה |
  | `sections.notification` | Notification | התראה | הצעה |
  | `sections.chip` | Chip | תגית | הצעה |
  | `sections.icons` | Icons | אייקונים | הצעה |
  | `sections.dates` | Dates and times | תאריך ושעה | הצעה |
  | `sections.type` | Type | כתב | הצעה |
  | `sample.primaryText` | Main text | טקסט ראשי | הצעה |
  | `sample.mutedText` | Secondary text | טקסט משני | הצעה |
  | `sample.start` | Start | התחל | קנבס |
  | `sample.google` | Continue with Google | המשך עם Google | קנבס |
  | `sample.done` | Done | בוצע | הצעה (design-language: "בוצע") |
  | `sample.addPastExams` | Add past exams | הוספת מבחני עבר | קנבס |
  | `sample.addShort` | Add | הוספה | קנבס |
  | `sample.notNow` | Not now | לא עכשיו | קנבס |
  | `sample.calendar` | Calendar | יומן | קנבס |
  | `sample.typeInstead` | I’d rather type | עדיף לי להקליד | קנבס |
  | `sample.next` | Next | הבא | קנבס |
  | `sample.missed` | Missed one | פספוס אחד | הצעה |
  | `sample.practiceExam` | Practice exam | מבחן מלא | הצעה |
  | `sample.duration` | 45 min | 45 דק׳ | קנבס |
  | `sample.cardTitle` | Practice shortest paths. | לתרגל מסלולים קצרים. | קנבס |
  | `sample.cardWhat` | Questions 3 to 5 | שאלות 3 עד 5 | קנבס |
  | `sample.cardWhy` | Exam in 51 days. This topic comes back every year. | המבחן בעוד 51 ימים. הנושא הזה חוזר בכל שנה. | קנבס |
  | `sample.pastExams` | 14 past exams | 14 מבחני עבר | קנבס |
  | `sample.noneYet` | None yet. I’ll plan a full exam block anyway. | עדיין אין. אתכנן מבחן מלא בלי טופס. | קנבס |
  | `sample.view` | View | תצוגה | הצעה |
  | `sample.day` | Day | יום | הצעה |
  | `sample.list` | List | רשימה | הצעה |
  | `sample.screenshot` | Your screenshot | הצילום שלך | קנבס |
  | `sample.notificationTitle` | Time for shortest paths. | הגיע הזמן למסלולים קצרים. | en קנבס, he הצעה |
  | `sample.notificationBody` | 45 min. I kept it small. | 45 דק׳. השארתי את זה קטן. | en קנבס, he הצעה |
  | `sample.notificationTime` | 16:00 | 16:00 | קנבס |

  המילה `Google` היא החריג היחיד לאותיות לטיניות במילון העברי (ברשימת המותרות של `dict.test.ts`).
- `shots/scenes.ts`, שלושה scenes חדשים (בפונקציה `scene` הקיימת):

  ```ts
  scene('gallery-en', '/dev/gallery', 'data', 'signed-out', 'Every component of the new kit, in English, left to right.', { storage: { 'whatsnext.locale': 'en' } }),
  scene('gallery-he', '/dev/gallery', 'data', 'signed-out', 'Every component of the new kit, in Hebrew, right to left.', { storage: { 'whatsnext.locale': 'he' } }),
  scene('gallery-switch', '/dev/gallery', 'data', 'signed-out', 'The gallery after its language switch was pressed: opened in English, now in Hebrew.', { storage: { 'whatsnext.locale': 'en' }, act: 'switchLanguage' }),
  ```

  ו-act חדש ב-`shots/run/acts.ts`, `switchLanguage`: לוחץ על ה-radio שהשם שלו `עברית` בתוך ה-radiogroup של מתג השפה, ומחכה ש-`document.documentElement.dir === 'rtl'`. המחרוזת העברית ב-`shots/` מותרת: `sourceGuards` סורק רק את `src/`. לא מוסיפים רשומה ל-`REQUIRED_STATES`.

**פקודות הוכחה** (מתוך `web/`): `npm test -- src/dev src/i18n shots src/app`, אחר כך `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, ואז השער: `SHOTS_STRICT=1 npm run shots -- --filter gallery`.

**קריטריוני קבלה:**

- `SHOTS_STRICT=1 npm run shots -- --filter gallery` עובר בלי `allowAxe`, `allowKeys` או `allowZoom`: אין שגיאת קונסול, אין הפרת axe (כולל ניגודיות, שנמדדת כאן על צבעים אמיתיים), אין יעד קטן מ-44px ואין גלילה אופקית, בשני הרוחבים.
- `gallery-he-390.png` הוא תמונת ראי של `gallery-en-390.png` בפריסה: העיגולים בצד השני, החצים הפוכים, הלוגו והשעות לא הפוכים, ושמות הקורסים זהים. המפתח פותח את שני הקבצים (`web/.shots/app/day/`) ובודק בעין, וכותב בדוח מה ראה.
- ב-`gallery-switch` אין מילה באנגלית חוץ מ-`whatsnext`, `Google`, השם `English` במתג ושמות הקוד של האייקונים.
- בכרטיס הכחול אין טקסט לבן מעל עיגול הליים, בשתי השפות.
- בערכת `dusk` הגלריה נראית זהה ל-`day` (אין מצב כהה לערכה החדשה).
- אחרי `npm run build`: `grep -rl "dev/gallery" web/dist` ריק.

---

### Task 11: צבעי ה-manifest ו-`index.html`

**מודל:** `haiku`. שלושה ערכי צבע ושתי בדיקות. **לפי החלטת אייל: ליים `#C8F250`, לא `#FAFAF8`.**

**תלות:** Task 3 (הבדיקה קוראת את `wn/wn.css`).

**איך זה מתחבר:** ה-manifest של ה-PWA קובע את צבע מסך הפתיחה של האפליקציה המותקנת (`background_color`) ואת צבע הפס שלה (`theme_color`). הוא לא יכול לקרוא משתני CSS, אז הערכים כתובים בו שוב, ובדיקה שומרת שהם שווים לטוקנים. W01 השאיר אותם על הצבעים הישנים. חשוב לדעת: את התג `theme-color` שב-`index.html` דורסים בזמן ריצה `themeBoot.ts` ו-`ThemeProvider` עם `THEME_COLOR` הישן, וזה נשאר כך עד W04. לכן השינוי ב-`index.html` לא ייראה בדפדפן עדיין, ומסך הפתיחה כן ישתנה.

**קבצים:**

- `web/src/pwa/manifest.ts`
- `web/index.html`
- `web/src/pwa/manifest.test.ts`
- לא נוגעים ב-`web/src/theme/theme.ts` (`THEME_COLOR`), ב-`themeBoot.ts` או בבדיקות שלהם.

**הבדיקה שנכתבת קודם** (`manifest.test.ts`):

- קוראים גם את `../wn/wn.css` מהדיסק, עם פונקציה `wnColor(name)` שמחפשת `--color-wn-<name>: #rrggbb`.
- `takes its colours from the theme` הופך ל-`takes its colours from the WhatsNext tokens`: `manifest.theme_color` ו-`manifest.background_color` שווים שניהם ל-`wnColor('lime')` (השוואה באותיות קטנות).
- `index.html takes the same brand colour` הופך ל-`index.html takes the WhatsNext colours`: התוכן של `<meta name="theme-color">` שווה ל-`wnColor('lime')`, ו-`/background:(#[0-9a-fA-F]{6});color:#fff/` ב-`index.html` נותן את `wnColor('ink')`.
- שאר הבדיקות בקובץ (האייקונים, כולל מה ש-W01 הוסיף) לא משתנות. הפונקציה `color()` שקוראת את `index.css` נמחקת אם אף בדיקה לא משתמשת בה עוד.

**השינוי:**

- `manifest.ts`: `theme_color: '#C8F250'`, `background_color: '#C8F250'`. ההערה מעל האובייקט אומרת: הצבעים חוזרים על `--color-wn-lime` שב-`wn/wn.css` (מוחקים את המשפט "still those of the old palette until W03"), ו-`manifest.test.ts` שומר שהם שווים. `lang`, `dir`, `start_url` והאייקונים לא משתנים.
- `index.html`: שורה 8 הופכת ל-`<meta name="theme-color" content="#C8F250" />`, וההערה מעליה ל-`Equal to --color-wn-lime and to theme_color in src/pwa/manifest.ts. The theme boot below still overwrites it with the old theme's colour until W04.` בכפתור הטעינה מחדש של מסך הקריסה (שורה 56): `background:#4f7a3a` הופך ל-`background:#0B0B0C`. שום דבר אחר בקובץ, ובפרט לא שני הסקריפטים (ה-hash שלהם ב-CSP מחושב ב-build ומתעדכן לבד).

**פקודות הוכחה** (מתוך `web/`): `npm test -- src/pwa src/theme`, אחר כך `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.

**קריטריוני קבלה:**

- `grep -n "4f7a3a\|eef0e4" web/src/pwa/manifest.ts web/index.html` ריק.
- `web/src/theme/theme.test.ts` ו-`themeBoot.test.ts` ירוקות בלי שינוי.
- `web/dist/manifest.webmanifest` מכיל `"theme_color":"#C8F250"` ו-`"background_color":"#C8F250"`.

---

### Task 12: מסמכים ושער הסיום

**מודל:** `sonnet`. עדכון מסמכים לפי מה שנבנה, והרצה מלאה של כל הבדיקות.

**תלות:** כל המשימות.

**איך זה מתחבר:** המסמכים הם מה שהסוכנים של W04 עד W09 יקראו. הם צריכים לומר איפה הערכה החדשה, איך מוסיפים טקסט בשתי שפות, ומה עדיין ישן. `CLAUDE.md` לא חלק מהמשימה הזו (ראו הסעיף שאחריה).

**קבצים:**

- `docs/design/design-language.md`
- `docs/spec/2026-10-19-studyflow-v2-design.md` (סעיפים 7.4 ו-7.7)
- `docs/ops/production.md` (סעיף המיגרציות)
- `docs/README.md` (אם המפה מזכירה איפה הטוקנים או המילון)
- `web/shots/README.md`

**השינוי:**

- `design-language.md`: הפסקה בשורה 5 ("הקוד עוד לא מיושר…") מוחלפת ב: הערכה החדשה נמצאת ב-`web/src/wn/` (טוקנים ב-`wn.css`, טבלת המשטחים ב-`surfaces.ts`), האייקונים ב-`web/src/ui/icons/wn.tsx`, והגלריה ב-`/dev/gallery`; הטוקנים והרכיבים של Archi עדיין ב-`index.css` וב-`web/src/ui/` ונמחקים ב-W04. לסעיף 2 מוסיפים את שלושת הצבעים שבאו מהקנבס (`#FFFFFF`, `#A9A9AE`, `#1F1F22`) ואת ההיתר ל-`#5E5E63` על לבן, (אייל אישר את שאלה 9). לסעיף 5 מוסיפים שורה: צבעי כל רכיב נקבעים לפי המשטח שהוא יושב עליו (`Surface`). לסעיף 7 מוסיפים: השפה נשמרת במכשיר (`whatsnext.locale`) ובפרופיל (`profiles.locale`); הטקסטים ב-`web/src/i18n/dict/`.
- מסמך השרת: בסעיף 7.4, לשורת `profiles` מוסיפים `locale` (`'he'` / `'en'` / NULL, W03: NULL עד שנבחרה שפה). בסעיף 7.7, ל-`GET`/`PATCH /me` מוסיפים שורה: `locale` מוחזר תמיד, מתקבל ב-PATCH כ-`'he'` או `'en'`, ולא משפיע על התוכנית.
- `production.md`: פסקה "**מיגרציה 0023 (W03, שפת הממשק: `profiles.locale`)**" בסגנון של 0021 ו-0022: `migrate` רץ ראשון; עמודה nullable עם CHECK; `UPDATE` אחד שכותב `'en'` לכל הפרופילים הקיימים (טבלה קטנה, נעילה קצרה); אין טבלה חדשה ואין RLS חדש; API ישן לא קורא את העמודה; אתר חדש מול שרת ישן עובד, כי `locale` חסר נקרא כ"לא ידוע" ושום PATCH לא נשלח בלי בחירה במכשיר; **הכיוון ההפוך:** `PATCH /me {locale}` מקוד חדש בלי 0023 מחזיר 500; ה-downgrade חסום בייצור.
- `web/shots/README.md`: שורה: הגלריה של הערכה החדשה מצולמת ב-`npm run shots -- --filter gallery` (שלושה scenes, שתי שפות), וה-route שלה קיים רק ב-build של הצילומים וב-dev.

**שער הסיום** (מריצים הכול ומדווחים פלט אמיתי):

- מתוך `api/`: `uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy`.
- מתוך `web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, `SHOTS_STRICT=1 npm run shots -- --filter gallery`, ואחריו `npm run shots` מלא (בלי STRICT) לראות שאף scene ישן לא נשבר.
- `git diff main --stat -- web/src/archie web/src/companion web/src/garden web/src/theme web/src/i18n/en.ts web/src/i18n/locale.ts web/src/theme.test.ts` ריק.
- `git diff main -- web/src/index.css` מראה שורה אחת.
- `git diff main --stat -- web/src/ui` מראה רק את `ui/icons/wn.tsx`, `ui/icons/wn.test.tsx` ו-`ui/icons/index.ts`.
- השוואה בעין של שלושה צילומים ישנים מול `main` (`calendar-data`, `exams-data`, `settings-data`, ערכת day, טלפון): זהים.

**קריטריוני קבלה:** כל הפקודות ירוקות, ארבע בדיקות ה-diff מתקיימות, ובדוח: גודל הגופנים שנמדד ב-Task 3, ורשימה של כל מה שסטה מהתוכנית.

---

## עדכון `CLAUDE.md` (המנהל, באישור אייל; לא חלק מאף משימה)

אחרי ש-W03 מוזג, שלוש שורות ב-`CLAUDE.md` כבר לא נכונות. הנוסח המוצע:

- **שפת המוצר:** "המשתמש בוחר עברית או אנגלית, בלי ערבוב. טקסט של מסך חדש נכתב בשני המילונים `web/src/i18n/dict/en.ts` ו-`he.ts`, עם אותם מפתחות, ונקרא דרך `useT()`. עברית מותרת ב-`web/src` רק במילון העברי, בבדיקות ובנתוני דמה של תוכן משתמש. `web/src/i18n/en*.ts` שייך למסכים הישנים ונמחק ב-W04. הקול: סעיף 8 ב-`docs/design/design-language.md`."
- **הקוד של Archi:** "הגיימיפיקציה, הגן, הדמות, מצב ערב, הצבעים הישנים (`web/src/index.css`) והרכיבים הישנים (`web/src/ui/*.tsx`) עוד בקוד עד W04. לא בונים עליהם. מסך חדש נבנה רק מהערכה ב-`web/src/wn/`."
- **אייקונים:** "אפס אימוג׳י. אייקון הוא רכיב מ-`web/src/ui/icons/`; האייקונים של העיצוב החדש הם `Wn*Icon` מ-`wn.tsx`."
- **טבלת הפקודות של `web/`:** שורה חדשה: "הגלריה של הערכה החדשה | `npm run dev` ואז `/dev/gallery`; צילום: `npm run shots -- --filter gallery`".

---

## דוח סיום

**המשימות:** 1 מיגרציה 0023 (`sonnet`) · 2 `/me` עם `locale` (`sonnet`) · 3 טוקנים וגופנים (`sonnet`) · 4 ליבת השפה (`sonnet`) · 5 מילונים ו-guards (`sonnet`) · 6 `LocaleProvider` וסנכרון (`opus`) · 7 אייקונים (`haiku`) · 8 `Surface` וכפתורים (`fable`) · 9 חמישה רכיבים (`fable`) · 10 גלריה ו-scenes (`fable`) · 11 צבעי ה-manifest (`haiku`) · 12 מסמכים ושער (`sonnet`).

**מקביליות:** מסלול השרת (1 ואז 2) במקביל למסלול ה-web (3 עד 11 לפי הסדר). 12 אחרון.

**שאלות למנהל:** 14, בראש הקובץ. הדחופות לפני שמתחילים: 5 (עמודה nullable), 3 ו-4 (צבעי ה-manifest), 8 (דגל `VITE_GALLERY`), 9 (צבעים שבאו מהקנבס).
