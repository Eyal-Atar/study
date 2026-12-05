# W04: המסכים היומיומיים

**תאריך:** 2026-12-05 · **ענף:** `w04` (יצא מ-`main` ‏`2ef1a02`) · **Worktree:** `~/studyflow-manager/worktrees/w04`

**מקורות:** `docs/spec/2026-12-05-whatsnext-design.md` (סעיפים 1 עד 4 ו-5.1), `docs/design/design-language.md` (כולו), `docs/design/canvas/` (`Main`, `MainHe`, `Focus`, `Done`, `Missed`, `Calendar`, `Week`), `docs/spec/2026-10-19-studyflow-v2-design.md` (7.6, 7.7, 7.9), ומה שהועבר מ-W01 ומ-W03.

**מה ה-scope נותן:** אפשר לעבור יום שלם בטלפון: לראות את הדבר הבא, להתחיל עם שעון, לסיים, לדחות, לטפל בפספוס ולראות את היומן, בעברית ובאנגלית. המסכים הישנים של היומיום, הגיימיפיקציה, הגן, Archi ומצב ערב נמחקים מהממשק.

**מה ה-scope לא נותן:** מסכי הסימולציה, תפריט ההוספה והמאגר (W05, W07), מסך השפה והפתיחה (W05), ההגדרות (W08), ניסוחי ההתראות ומסך ההרשאה (W09).

---

## החלטות בעלים שמחכות לאייל

התוכנית כתובה לפי ברירת המחדל שמסומנת "נבחר". שינוי של כל אחת מהן מקומי למשימות שמצוינות.

1. **גבול המחיקה.** `CLAUDE.md` אומר ש-`web/src/ui/*.tsx`, `index.css` ו-`i18n/en*.ts` נמחקים ב-W04. בפועל מסכי הפתיחה, המבחן, החומרים, הסגירה, ההגדרות והכניסה עדיין בנויים מהם, ובלעדיהם משתמש חדש לא מגיע לתוכנית. **נבחר:** ב-W04 נמחקים רק מסכי היומיום הישנים, הגיימיפיקציה, הגן, Archi ומצב ערב (הרשימה המדויקת ב-Tasks 16 עד 19). הרכיבים הישנים, הטוקנים הישנים והחלקים של `en*.ts` שהמסכים שנשארו קוראים נשארים עד ה-scope שמחליף כל מסך (W05, W07, W08). אפשרות אחרת: למחוק הכול ולהשאיר את האפליקציה בלי פתיחה עד W05 (לא מומלץ: אי אפשר לבדוק את השער).
2. **קוד הגיימיפיקציה בשרת נשאר.** `app.xp_events` אינה טבלה רדומה: `services/friction.py` ו-`services/plan_writes.py` קוראים אותה כיומן של "מתי בוצע בלוק". **נבחר:** W04 לא נוגע בגיימיפיקציה של השרת; הממשק פשוט מפסיק לקרוא את `progress`. ניקוי השרת הוא scope נפרד אחרי W10.
3. **"לא עכשיו" במסך הראשי.** **נבחר:** הכפתור דוחה את הבלוק בשרת לחלון הפנוי הבא (`POST /blocks/{id}/defer` עם `to: "next"`, קיים), כך שהיומן נשאר נכון. אפשרות אחרת: רק לדלג בתצוגה בלי לשנות את התוכנית, ואז הבלוק יהפוך לפספוס כשהשעה תעבור.
4. **פספוס מימים קודמים.** השרת מחזיק "בלוקים שלא סומנו" שבעה ימים אחורה. **נבחר:** כרטיס הפספוס מציג אותם אחד אחד, מהחדש לישן, עם אותן שלוש פעולות. אפשרות אחרת: סידור אוטומטי של כל מה שישן מהיום בלי לשאול (דורש התנהגות חדשה בשרת; מומלץ לשקול יחד עם W09).
5. **מסך "היום נגמר" לא צויר בקנבס.** **נבחר:** כרטיס אפור שקט במקום הכרטיס הצבעוני, עם כותרת, שורה אחת ושורת ימי השבוע (Task 8).
6. **ניסוחים בעברית.** בקנבס יש עברית רק למסך הראשי. את העברית של שאר המסכים, ואת האנגלית של מצבים שלא צוירו (שגיאה, אין רשת, היום נגמר, אין מקום היום), כתבתי לפי סעיף 8 בשפת העיצוב. הטבלה המלאה ב-Task 5. **נבחר:** נכנסים כמו שהם; אייל מתקן ב-`he.ts` אחרי שיראה אותם בצילומים.
7. **כפתור הפלוס עד W05.** תפריט ההוספה נבנה ב-W05. **נבחר:** עד אז הפלוס במסך הראשי מוביל לרשימת המבחנים הישנה (`/exams`), שממנה מגיעים גם להגדרות. אפשרות אחרת: להסתיר אותו.
8. **בחירת שפה לבדיקה.** מסך השפה הוא W05. **נבחר:** פרמטר בכתובת, `?lang=he` או `?lang=en`, שמחליף שפה ושומר אותה במכשיר ובפרופיל (Task 14). W05 מחליט אם להשאיר.

---

## איך החלקים מתחברים

```
המתכנן כותב בלוקים (app.blocks)            ← לא משתנה
        │
        ▼
GET /next  (חדש, קריאה בלבד)                ← Task 1
  מחליט: task | missed | simulation | day_done
  ומחזיר גם: מה אחר כך, כמה נשאר היום, ימי השבוע
        │
        ▼
web/src/daily/api.ts  (useNext)             ← Task 6
        │
        ├── NextPage  "/"                   ← Tasks 7, 8   (ליים: הדבר הבא · קורל: פספוס · אפור: היום נגמר)
        │      │ "להתחיל"
        │      ▼
        ├── FocusPage "/focus/:blockId"     ← Tasks 9, 10  (שעון, הפסקה, עצירה)
        │      │ "בוצע" → POST /blocks/{id}/complete (קיים), או תור במכשיר בלי רשת
        │      ▼
        │   DoneView (באותו route)          ← Task 11      (אנימציה, ימי השבוע, "אחר כך")
        │
        └── CalendarPage "/calendar"        ← Tasks 12, 13 (יום: GET /plan של השבוע · רשימה: GET /plan של 7 ימים)

פעולות דחייה (כולן קיימות בשרת, חוץ מ"מחר" לפספוס):
  לא עכשיו            → POST /blocks/{id}/defer       {to: "next"}
  להזיז ל-18:00       → POST /blocks/{id}/reschedule  {today_only: true}
  מחר (לפספוס)        → POST /blocks/{id}/reschedule  {tomorrow: true}     ← Task 2
```

- **למה נקודת קצה אחת.** ההחלטה "מה הדבר הבא" תלויה בשעה, בסטטוס של כל בלוק ובמקום הפנוי היום. אם הדפדפן יחליט, אותה לוגיקה תיכתב שוב ב-W09 (התראות) וב-W08 (יומן Google). השרת מחליט פעם אחת.
- **למה אין מודל חדש.** כל ארבעת המצבים נגזרים מ-`app.blocks`: בלוק `planned` שעוד לא נגמר הוא "הבא", בלוק `planned` שנגמר בלי סימון הוא "פספוס" (זו ההגדרה הקיימת של `GET /review` מ-S18), ו-`task_kind = simulation` הוא סימולציה.
- **מעקב שבועי.** שורת הימים במסך הסיום נספרת מבלוקים בסטטוס `done` לפי `study_date` שלהם, ראשון עד שבת. לא נוגעים בטבלאות הגיימיפיקציה.
- **שתי מסגרות עד W08.** המסכים החדשים חיים במסגרת חדשה (`DailyFrame`, בלי סרגל ניווט). המסכים הישנים שנשארו (מבחנים, הגדרות, פתיחה) נשארים ב-`AppShell` הישן, מקוצץ, ותמיד באנגלית ומשמאל לימין. מעל שתיהן יושב `OnboardingGate`, שקורא `/me`: זה מה ש-`LocaleSync` הפסיבי צריך.
- **בלי רשת.** `GET /next` נשמר בצילום המצב שבמכשיר כמו `/today`. "בוצע" בלי רשת נכנס לתור הקיים (`pendingDone`) ונשלח כשהרשת חוזרת. כל פעולה אחרת שכותבת (דחייה, הזזה) מושבתת בלי רשת.
- **סדר הבנייה.** קודם השרת, אחר כך המסכים החדשים בכתובות זמניות (`/next`, `/next/focus/:blockId`, `/next/calendar`) לצד הישנים, אחר כך החלפת הכתובות (Task 15), ורק אז המחיקה. כך כל commit ירוק.

---

## Decisions

כל החלטה שלי, עם הסיבה.

1. **`GET /next` קורא ולא כותב.** GET שמשנה תוכנית מפתיע ומקשה על cache בלי רשת.
2. **פספוס קודם לבלוק הבא.** הקנבס מציג את הפספוס במקום המסך הראשי, והוא "עדיין נכנס היום" רק אם מטפלים בו עכשיו.
3. **השעה בכפתור "להזיז ל-18:00" מחושבת בשרת בהרצה יבשה של `place_task`,** באותו קוד שהפעולה עצמה מריצה, כדי שכפתור שמוצג לא ייכשל.
4. **"מחר" לפספוס הוא שדה חדש ב-`reschedule`, לא נקודת קצה חדשה.** `defer` הקיים מסרב לבלוק שכבר נגמר, ו-`reschedule` כבר יודע לסמן `missed` ולמקם מחדש.
5. **סימולציה מוצגת ב-W04 ככרטיס ליים רגיל.** השרת כבר מחזיר `state: "simulation"`, כך ש-W07 מחליף רק את התצוגה. הכרטיס הכחול והניסוחים שלו שייכים ל-W07.
6. **מסך הסיום הוא מצב של `/focus/:blockId` ולא route.** רענון אחרי "בוצע" מוצא בלוק שכבר בוצע וחוזר למסך הראשי, בלי מצב ביניים שצריך לשמור.
7. **מסך הסיום מחושב מהתשובה האחרונה של `/next` ולא מחכה לרשת** (`afterDone`), כדי שהאנימציה תתחיל מיד וגם בלי רשת.
8. **מודל שעון חדש (`daily/focusSession.ts`) ולא הישן.** הישן סופר דקות, אין בו הפסקה, ויש בו "חמש דקות" והפסקות של Archi. הקנבס מציג `mm:ss`, הפסקה והמשך.
9. **השעון נגזר משעת הקיר ולא סופר.** טלפון נעול לא מריץ טיימרים; חישוב מהשעה נשאר נכון אחרי נעילה ורענון.
10. **התור של "בוצע" בלי רשת עובר כמו שהוא ל-`daily/`,** עם אותו מפתח במכשיר (`archi.pendingDone.<userId>`), כי ייתכן שיש בו לחיצות שמחכות.
11. **הקוד החדש ב-`web/src/daily/`, והוא לא מייבא ממסכים ישנים.** מותר לו: `api/`, `auth/`, `offline/`, `board/api.ts`, `board/types.ts`, `i18n/` (החדש), `wn/`, `ui/UserText`, `ui/icons/wn`. כך המחיקה ב-Task 16 לא שוברת אותו.
12. **יומן יומי ורשימה הם route אחד, `/calendar`, עם `?view=list`.** המתג בקנבס הוא בחירה בין שתי תצוגות של אותו מסך, ו-`SegmentedToggle` הוא קבוצת רדיו.
13. **היומן היומי מציג את השבוע הנוכחי (ראשון עד שבת) בלי ניווט בין שבועות,** כמו בקנבס. ניווט בין שבועות הוא תוספת.
14. **בלוקים ביומן לא לחיצים.** בקנבס אין פעולה על בלוק; הפעולות קורות במסך הראשי.
15. **צבע בלוק ביומן לפי מצב ולא לפי קורס:** הבא ליים, מתוכנן לילך, לא סומן קורל, בוצע אפור עם וי. קורל שמור ל"דורש תשומת לב" בשפת העיצוב, ולכן לא יכול להיות גם צבע של קורס.
16. **שורת "מה" בכרטיס היא סוג המשימה ושם המבחן.** בקנבס כתוב "שאלות 3 עד 5", אבל במודל אין שדה כזה: יש כותרת, סוג וחלק.
17. **הנימוק מורכב בדפדפן מקוד (`why.code`) ומספר הימים למבחן,** בשני המילונים. כך הוא בשפת המשתמש בלי קריאה ל-AI.
18. **כותרת המשימה מוצגת כתוכן משתמש (`UserText`).** היא נכתבת על ידי ה-AI בעברית (ההנחיה ב-`api/app/ai/prompts.py` קובעת עברית), ושינוי ההנחיה דורש eval בתשלום. ראה "סתירות" בסוף.
19. **המסכים הישנים שנשארו נעולים לאנגלית ומשמאל לימין (`LegacyEnglish`).** בלי זה משתמש עברי רואה טקסט אנגלי בפריסה הפוכה.
20. **מצב "הכנה" של S59 (מעבר ליומן עם טיוטה בזמן שהתוכנית נבנית) מכובה.** היומן הישן שצייר את הטיוטה נמחק; הסטודנט נשאר במסך הבנייה עד הסוף, כמו לפני S59. W05 בונה את הפתיחה מחדש.
21. **פיצול, זמן פנוי, אירועים תפוסים וסקירת הבוקר נעלמים מהממשק.** הם חיו רק ביומן הישן. השרת שלהם נשאר. סגירת מבחן ומועד ב' נשארים דרך עמוד המבחן הישן.
22. **ארבעה טוקנים חדשים מהקנבס:** שלושה גדלי כתב (28, 36, 88 פיקסלים) וצבע קישוט `#C9C9C4`. כולם מופיעים בקובצי הקנבס של המסכים האלה.
23. **`CLAUDE.md` לא משתנה במשימה.** הנוסח המוצע בסוף התוכנית, והמנהל מחיל אותו באישור אייל, כמו ב-W03.

---

## Global Constraints

חלים על כל משימה.

**תהליך**
- בדיקה נכתבת ונכשלת לפני הקוד. commit אחד למשימה, בעברית עם מונחים באנגלית.
- לא משנים דבר מחוץ לרשימת הקבצים של המשימה, חוץ מייבוא שנשבר בגללה.
- באג שלא קשור למשימה לא מתוקן; מדווחים עליו בדוח.
- לא מוסיפים dependency. `web/src/test/motionGuards.test.ts` נועל את רשימת החבילות.
- evals עם `--run` אסורים.
- אין מיגרציה ב-W04. אם משימה מגלה שצריך טבלה, עוצרים ומדווחים (המיגרציה הבאה היא 0024, וכל טבלה ב-`app` צריכה RLS).

**פקודות (רצות מהתיקייה שמצוינת)**
- `api/`: `uv run pytest --deselect tests/planner/test_pace_properties.py::test_a_replan_right_after_a_paced_replan_changes_nothing` · `uv run ruff check .` · `uv run ruff format --check .` · `uv run mypy`
- `web/`: `npm test` · `npm run lint` · `npm run typecheck` · `npm run build` · `npm run shots` (עם `-- --filter <text>` למסך אחד)

**קוד חדש ב-web**
- נכתב ב-`web/src/daily/`. מותר לייבא רק מ: `api/`, `auth/`, `offline/`, `board/api.ts`, `board/types.ts`, `i18n/dict`, `i18n/LocaleProvider`, `i18n/locales`, `i18n/format`, `i18n/bidi`, `wn/`, `ui/UserText`, `ui/icons/wn`.
- רכיבים רק מ-`web/src/wn/` (`index.ts`). צבע רק דרך `Surface` והטבלה ב-`wn/surfaces.ts`; מסך לא כותב `bg-wn-*` לטקסט או לכפתור בעצמו. גודל כתב רק כטוקן `text-wn-*`.
- כל טקסט שמשתמש רואה או שומע: מפתח בשני המילונים `web/src/i18n/dict/en.ts` ו-`he.ts`, נקרא דרך `useT()`. אין מחרוזת טקסט בתוך רכיב.
- תוכן משתמש (כותרת משימה, שם מבחן, שם אירוע): `UserText` ב-JSX, ‏`isolate()` בתוך מחרוזת.
- אפס אימוג׳י. אייקון רק `Wn*Icon` מ-`web/src/ui/icons/wn.tsx`.
- פריסה רק במחלקות לוגיות (`ps-`, `pe-`, `ms-`, `me-`, `start-`, `end-`, `text-start`). שעות, תאריכים במספרים והלוגו נשארים `dir="ltr"`.
- תנועה רק תחת `@media (prefers-reduced-motion: no-preference)`, ורק האנימציה של "בוצע".
- כפתור: לחוץ שקיפות 0.85, לא פעיל 0.4, בלי hover ובלי transition (כבר ב-`wn/Pressable`).

**ערכים מחייבים (מהקנבס ומשפת העיצוב)**
- מסך: רוחב 390, ריפוד `28px 20px 28px`, רווח 20 בין החלקים. במחשב: עמודה ברוחב 390 במרכז.
- צבעים: רקע `#FAFAF8`, שחור `#0B0B0C`, אפור טקסט `#5E5E63`, אפור משטח `#EFEFEB`, קו `#E6E6E2`, ליים `#C8F250`, לילך `#CDBDFF`, קורל `#FF8A65`, כחול `#3D5AFE`, לבן `#FFFFFF`, אפור על שחור `#A9A9AE`, שחור מורם `#1F1F22`, קישוט `#C9C9C4`.
- כרטיס גדול: פינות 36, ריפוד `28px 24px 24px`. כפתור ראשי: גובה 68. כפתור משני: 60. כפתור עגול: 44. שטח לחיצה: 44 לפחות.
- ניגודיות 4.5:1 לכל טקסט. axe נקי בכל scene.

**צילומים**
- כל מסך או מצב חדש מקבל scene ב-`web/shots/scenes.ts`, באנגלית ובעברית. scene עברי של משתמש מחובר צריך גם `storage: { 'whatsnext.locale': 'he' }` וגם `data: ['he']` (ה-`/me` המזויף מחזיר `locale: 'he'`; בלי זה `LocaleSync` מחזיר לאנגלית).
- `web/shots/scenes.test.ts` דורש scene לכל route.

---

## סדר, תלויות ומקביליות

| # | משימה | תלויה ב | מודל |
| --- | --- | --- | --- |
| 1 | `GET /next` | אין | opus |
| 2 | "מחר" ב-`reschedule` | אין | sonnet |
| 3 | צורה אחת ל-cache של `me` | אין | sonnet |
| 4 | תוספות לערכת `wn` | אין | fable |
| 5 | המילונים של המסכים היומיומיים | אין | fable |
| 6 | שכבת הנתונים `daily/` | 1, 2, 5 | sonnet |
| 7 | המסך הראשי: הדבר הבא | 4, 5, 6 | fable |
| 8 | פספוס והיום נגמר | 7 | fable |
| 9 | מודל השעון והתור בלי רשת | 6 | opus |
| 10 | מסך הביצוע | 4, 5, 9 | fable |
| 11 | מסך הסיום | 10 | fable |
| 12 | יומן יומי | 4, 5, 6 | fable |
| 13 | רשימת שבוע | 12 | sonnet |
| 14 | `?lang=` ונעילת המסכים הישנים לאנגלית | 3 | sonnet |
| 15 | החלפת ה-routes | 7 עד 14 | opus |
| 16 | מחיקת מסכי היומיום הישנים, הגיימיפיקציה, הגן וה-companion | 15 | opus |
| 17 | מחיקת הדמות מהמסכים שנשארו | 16 | sonnet |
| 18 | מחיקת מצב ערב | 17 | sonnet |
| 19 | ניקוי `en*.ts`, ה-guards וההערות | 18 | sonnet |
| 20 | מסמכים ושער הסיום | 19 | sonnet |

רצות אחת אחרי השנייה לפי המספר. המשימות 1 עד 5 לא תלויות זו בזו, אבל נוגעות בקבצים משותפים (`he.ts`, `scenes.ts`), ולכן גם הן בסדר.

---

### Task 1: `GET /next`, מה הדבר הבא

**מודל:** `opus`. הלוגיקה תלויה בשעה, בסטטוסים ובהרצה יבשה של המתכנן, וטעות בה מציגה משימה לא נכונה.

**מטרה:** נקודת קצה אחת, קריאה בלבד, שמחזירה את מצב המסך הראשי.

**קבצים**
- חדש: `api/app/services/next.py`, `api/app/schemas/next.py`, `api/tests/api/test_next.py`
- שינוי: `api/app/routers/plan.py` (ה-route), `api/app/services/review.py` (פונקציה משותפת, ראה למטה), `api/app/services/plan_views.py` (רק שינוי שם: `_blocks_in_days` הופך ל-`blocks_in_days` ציבורי)

**התנהגות**

```
GET /next  →  200
{
  "state": "task" | "missed" | "simulation" | "day_done",
  "date": "2026-12-04",              // יום הלימוד של היום (study_date)
  "block": NextBlock | null,         // null רק ב-day_done
  "then":  NextBlock | null,         // הבלוק שיבוא אחרי block היום
  "move_to": "2026-12-04T16:00:00Z" | null,   // רק ב-missed: לאן "להזיז היום" ימקם; אחרת null
  "today": { "total": 3, "done": 0 },
  "week":  { "days": [ { "date": "2026-11-29", "done": 2 }, ... 7 ימים ], "done": 11 }
}
NextBlock = כל השדות של BlockOut (schemas/plan.py) + "minutes": int + "days_to_exam": int
```

הכללים, לפי הסדר:
1. `today = study_date(profile, now)`.
2. **missed:** `review_blocks(conn, user_id, now)` (קיים; שבעה ימי לימוד אחורה, רק `planned` שנגמר, משימה `todo`, מבחן חי ופתוח). אם הרשימה לא ריקה: `state = "missed"`, ‏`block` הוא זה עם ה-`starts_at` המאוחר ביותר.
3. אחרת, המועמדים הם הבלוקים של `today` בסטטוס `planned` עם `ends_at > now`, לפי `(starts_at, id)`. אין מועמדים: `state = "day_done"`, ‏`block = null`.
4. אחרת `block` הוא המועמד הראשון. `state = "simulation"` אם `task_kind == simulation`, אחרת `"task"`.
5. `then`: המועמד הראשון (מסעיף 3) שאינו `block`. ב-`missed` זה המועמד הראשון; ב-`day_done` זה `null`.
6. `move_to`: רק ב-`missed`. פונקציה חדשה ב-`services/review.py`, ‏`preview_reschedule_today(conn, user_id, block_id, now) -> datetime | None`, שמריצה את אותו `place_task` ש-`reschedule_block(today_only=True)` מריץ, בלי נעילה ובלי כתיבה. מחזירה את ההתחלה המוקדמת ביותר של בלוק חדש, או `None` אם המיקום נכשל, אם אין בלוק חדש, או אם בלוק חדש כלשהו נופל מחוץ ל-`today`. `reschedule_block` עובר להשתמש באותה פונקציית עזר פנימית לחישוב, כך ששתיהן לא יכולות להתפצל.
7. `today.total`: בלוקים של `today` בסטטוס `planned` או `done`. `today.done`: אלה שב-`done`.
8. `week.days`: שבעה ימים מיום ראשון שב-`today` או לפניו (`today - ((today.weekday() + 1) % 7)`). `done` בכל יום: מספר הבלוקים בסטטוס `done` שה-`study_date` שלהם הוא אותו יום. `week.done`: הסכום.
9. `minutes`: אורך הבלוק בדקות. `days_to_exam`: ‏`exam_date` פחות התאריך המקומי של `now` (`local_date`), בימים.
10. אין כתיבה, אין `lock_user`. בלוק של משימה או מבחן שנמחקו לא נספר (כמו ב-`GET /today`).

**בדיקות שנכתבות קודם** (`tests/api/test_next.py`, בדפוס של `tests/api/test_review.py`: ‏`make_api_user`, ‏`set_profile(**TEST_PROFILE)`, ‏`clock.set`, ‏`insert_exam` / `insert_task` / `insert_block`)
- לוח ריק: `day_done`, ‏`block` ו-`then` הם `null`, ‏`today` הוא `{total: 0, done: 0}`, ב-`week.days` שבעה ימים שהראשון יום ראשון.
- שלושה בלוקים היום שעוד לא התחילו: `task`, ‏`block` הראשון, `then` השני, `today.total == 3`.
- בלוק שרץ עכשיו (`starts_at <= now < ends_at`): הוא ה-`block`.
- בלוק היום שנגמר בלי סימון ועוד בלוק עתידי: `missed`, ‏`block` הוא זה שנגמר, `then` העתידי.
- שני בלוקים שלא סומנו, אתמול והיום: ה-`block` הוא של היום.
- `missed` עם מקום פנוי היום: `move_to` שווה ל-`starts_at` שמחזיר `POST /blocks/{id}/reschedule` עם `{"today_only": true}` באותו שעון.
- `missed` בלי מקום היום: `move_to` הוא `null`, ו-`reschedule` עם `today_only` נכשל ב-`placement_failed`.
- הבלוק הבא הוא `simulation`: ‏`state == "simulation"`.
- כל הבלוקים של היום `done`: ‏`day_done`, ‏`today.done == today.total`.
- `week`: בלוק `done` ביום ראשון ושניים ביום שלישי נותנים `1`, `0`, `2` בימים המתאימים ו-`week.done == 3`; בלוק `done` משבוע שעבר לא נספר.
- `days_to_exam` ו-`minutes` נכונים; מבחן שנמחק לא מופיע.
- שתי קריאות רצופות לא משנות אף שורה ב-`app.blocks` ולא כותבות `plan_versions`.
- משתמש אחר לא רואה את הבלוקים (בדפוס של `tests/api/test_ownership.py`).

**פקודות:** מ-`api/`: ארבע הפקודות שב-Global Constraints.

**קריטריוני קבלה:** כל הבדיקות עוברות; `ruff` ו-`mypy` נקיים; אין שינוי ב-`GET /today`, ב-`GET /plan` או ב-`GET /review`; הבדיקות הקיימות של `test_review.py` עוברות בלי שינוי.

---

### Task 2: "מחר" ב-`POST /blocks/{id}/reschedule`

**מודל:** `sonnet`. הרחבה קטנה של פעולה קיימת עם דפוס קיים (`defer_block` עם `tomorrow`).

**מטרה:** בלוק שפוספס אפשר לדחות למחר. היום `reschedule` ממקם מעכשיו, ו-`defer` מסרב לבלוק שנגמר.

**קבצים:** `api/app/schemas/review.py`, `api/app/routers/review.py`, `api/app/services/review.py`, `api/tests/api/test_review.py`

**התנהגות**
- `RescheduleRequest` מקבל שדה `tomorrow: bool = False`. כש-`tomorrow` הוא `true`, ‏`today_only` לא נבדק. גוף בלי השדה מתנהג בדיוק כמו היום.
- `reschedule_block(..., tomorrow=True)`: מעביר ל-`place_task` את `not_before = awake_span(profile, study_date(profile, now) + 1 יום).start`. אם ה-span הוא `None`: ‏`placement_failed` עם `reason: "no_study_days"`. שאר הזרימה זהה: הבלוק מסומן `missed`, נכתבת גרסה `review_moved`, והתשובה היא `RescheduleResponse`.

**בדיקות שנכתבות קודם** (ב-`test_review.py`)
- `{"tomorrow": true}` על בלוק שלא סומן: הבלוק `missed`, הבלוק החדש ב-`study_date` של מחר או אחריו, לא לפני שעת ההתחלה של מחר.
- אותה בקשה כשיש מקום פנוי היום: עדיין לא ממקמת היום.
- `{"tomorrow": true}` בלי `today_only` בגוף: 200 (לא שגיאת ולידציה).
- undo של הגרסה מחזיר את הבלוק ל-`planned` (כמו בבדיקה הקיימת של `review_moved`).
- גוף ריק וגוף עם `today_only` בלבד: בלי שינוי בהתנהגות.

**פקודות:** מ-`api/`: ארבע הפקודות שב-Global Constraints.

**קריטריוני קבלה:** הבדיקות עוברות; `extra="forbid"` נשאר; אף בדיקה קיימת לא השתנתה.

---

### Task 3: צורה אחת ל-cache של `me`

**מודל:** `sonnet`. תיקון באג מוגדר היטב בשלושה קבצים.

**מטרה:** היום שלושה מקומות כותבים ל-cache של `me` בשלוש צורות: `toMe` ב-`web/src/onboarding/api.ts` בונה שדה שדה ומשמיט `pace` ו-`locale`; ‏`LocaleSync` ו-`useChangeLocale` שומרים את תשובת ה-PATCH הגולמית, עם `plan_affected`. אחרי שמירת הגדרות השפה נעלמת מה-cache עד ה-`/me` הבא.

**קבצים:** `web/src/api/me.ts`, `web/src/api/me.test.ts` (חדש), `web/src/onboarding/api.ts`, `web/src/onboarding/api.test.tsx`, `web/src/i18n/LocaleSync.tsx`, `web/src/i18n/LocaleSync.test.tsx`

**התנהגות**
- ב-`api/me.ts` פונקציה מיוצאת אחת: `toMe(answer: MePatchResponse): Me`. היא מסירה רק את `plan_affected` (destructuring ו-rest), כך ששדה חדש בפרופיל לא יכול להישמט שוב.
- `onboarding/api.ts` מוחק את ה-`toMe` שלו ומייבא את המשותף.
- `LocaleSync.tsx`: שני ה-`setQueryData(..., answer)` הופכים ל-`toMe(answer)`.

**בדיקות שנכתבות קודם**
- `me.test.ts`: ‏`toMe` שומר `locale` ו-`pace`, ומסיר `plan_affected`.
- `onboarding/api.test.tsx`: אחרי `useUpdateMe` ה-cache מחזיק `locale: 'he'` ו-`pace` כשהתשובה מחזיקה אותם.
- `LocaleSync.test.tsx`: הבדיקה שנועלת היום את `plan_affected` ב-cache (בסביבת שורה 143) מתהפכת: אחרי ה-PATCH אין `plan_affected` ב-cache.

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`.

**קריטריוני קבלה:** `grep -rn "function toMe" web/src` מחזיר שורה אחת; אין `setQueryData(meKey` שמקבל `MePatchResponse` גולמי.

---

### Task 4: תוספות לערכת `wn`

**מודל:** `fable`. טוקנים ואנימציה של העיצוב, ובדיקה בעין בגלריה.

**מטרה:** מה שהמסכים של W04 צריכים ואין בערכה: שלושה גדלי כתב, צבע קישוט, האנימציה של "בוצע", ו-`UserText` חתוך שמיושר נכון בעברית.

**קבצים:** `web/src/wn/wn.css`, `web/src/wn/motion.css` (חדש, מיובא מ-`wn.css`), `web/src/wn/tokens.test.ts`, `web/src/wn/noMotion.test.ts`, `web/src/wn/surfaces.ts` (רק הוספת הטוקן לטיפוס ולמפות), `web/src/wn/contrast.test.ts`, `web/src/index.css` (רק שני הכללים של `UserText`), `web/src/ui/userTextCss.test.ts`, `web/src/legacyTokens.test.ts` (נמחק), `web/shots/run/checks.ts` ו-`checks.test.ts` (‏`WN_SCALE`), `web/src/dev/GalleryPage.tsx` (סעיף הכתב)

**ערכים**
- גדלי כתב ב-`@theme`:
  - `--text-wn-heading: 1.75rem` (28 פיקסלים), ‏`--text-wn-heading--line-height: 1.15`. כותרת המשימה במסך הביצוע.
  - `--text-wn-title-xs: 2.25rem` (36), ‏`--text-wn-title-xs--line-height: 1`. כותרת התאריך ביומן היומי.
  - `--text-wn-timer-sm: 5.5rem` (88), ‏`--text-wn-timer-sm--line-height: 1`. שעון של שעה ומעלה.
- צבע: `--color-wn-faint: #C9C9C4`. רק לסימן קישוט (נקודה, טבעת), אף פעם לא לטקסט. ב-`surfaces.ts`: נוסף ל-`Token`, ל-`BG`, ל-`TEXT` ול-`FOCUS_VAR`. ב-`contrast.test.ts`: בדיקה שאף זוג טקסט בטבלאות לא משתמש בו.
- `WN_SCALE` ב-`checks.ts`: נוספים 28, 36, 88.
- `motion.css`, הכול בתוך `@media (prefers-reduced-motion: no-preference)`, בערכים של `Done.dc.html`:
  - `@keyframes wn-pop { 0% { transform: scale(0) } 60% { transform: scale(1.18) } 100% { transform: scale(1) } }`
  - `@keyframes wn-draw { from { stroke-dashoffset: 30 } to { stroke-dashoffset: 0 } }`
  - `@keyframes wn-fly { 0% { transform: translate(0,0) scale(0.4); opacity: 1 } 70% { opacity: 1 } 100% { transform: translate(var(--x), var(--y)) scale(1); opacity: 0 } }`
  - `@keyframes wn-rise { from { opacity: 0; transform: translateY(18px) } to { opacity: 1; transform: none } }`
  - מחלקות: `.wn-pop { animation: wn-pop 0.5s cubic-bezier(0.3, 1.4, 0.5, 1) both }`, ‏`.wn-draw { stroke-dasharray: 30; animation: wn-draw 0.35s 0.3s ease-out both }`, ‏`.wn-fly { animation: wn-fly var(--d, 0.7s) var(--delay, 0.15s) cubic-bezier(0.2, 0.7, 0.3, 1) both }`, ‏`.wn-rise { animation: wn-rise 0.45s var(--delay, 0.25s) ease-out both }`.
  - מחוץ ל-media: `.wn-fly { opacity: 0 }` בתוך `@media (prefers-reduced-motion: reduce)`, כדי שהצורות לא יישארו על המסך בלי תנועה.
- `UserText`: ב-`index.css`, בכללים `.user-text-truncate` ו-`.user-text-clamp`, ‏`text-align: left` הופך ל-`text-align: start`, וההערה שמעליהם מתעדכנת (המוצר כבר לא LTR בלבד). האלמנט עצמו `dir="auto"`, ולכן צריך לוודא שהיישור נלקח מכיוון ה**מסך** ולא מכיוון הטקסט: אם `start` נפתר לפי ה-`dir="auto"` של האלמנט, עוטפים ב-`UserText.tsx` את הטקסט החתוך ב-span פנימי עם `dir="auto"` ומשאירים את האלמנט החיצוני בלי `dir`. המפתח בודק בגלריה בשתי השפות.

**בדיקות שנכתבות קודם**
- `tokens.test.ts`: שלושת הגדלים והצבע קיימים בערכים האלה.
- `noMotion.test.ts`: `motion.css` הוא הקובץ היחיד בערכה שמותר בו `@keyframes` ו-`animation`, וכל כלל תנועה בו יושב בתוך `prefers-reduced-motion: no-preference`. שאר הקבצים נשארים בלי תנועה.
- `userTextCss.test.ts`: אין `text-align: left` בשני הכללים.
- `checks.test.ts`: 28, 36 ו-88 בסולם.
- `GalleryPage.test.tsx`: סעיף הכתב מציג את שלושת הגדלים החדשים (מספר הדוגמאות נגזר מהרשימה).

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run shots -- --filter gallery`.

**קריטריוני קבלה:** `legacyTokens.test.ts` לא קיים; הגלריה מצולמת בשתי השפות בלי ממצאים; שם עברי חתוך בגלריה העברית נצמד לימין, ושם עברי חתוך בגלריה האנגלית נצמד לשמאל.

---

### Task 5: המילונים של המסכים היומיומיים

**מודל:** `fable`. ניסוחים של המוצר בשתי שפות.

**מטרה:** כל הטקסט של W04 בשני המילונים, עם אותם מפתחות, ועוזרי משך וספירה.

**קבצים:** `web/src/i18n/dict/en.ts`, `web/src/i18n/dict/he.ts`, `web/src/i18n/dict/dict.test.ts`

**שינויים בקיים (החלטת אייל, 5.12):** ב-`he.ts`: ‏`gallery.sample.start` מ-`'התחל'` ל-`'להתחיל'`, ו-`gallery.sample.google` מ-`'המשך עם Google'` ל-`'כניסה עם Google'`. `'51 ימים'` נשאר.

**מפתחות חדשים.** מחרוזת שמקבלת שם של משתמש עוטפת אותו ב-`isolate()` (`i18n/bidi.ts`). התווית באנגלית נכתבת באותיות רגילות; `Label` מגדיל אותה.

| מפתח | אנגלית | עברית |
| --- | --- | --- |
| `common.calendar` | `Calendar` | `יומן` |
| `common.loading` | `Loading` | `טוען` |
| `common.loadError` | `That didn’t load.` | `זה לא נטען.` |
| `common.retry` | `Try again` | `לנסות שוב` |
| `common.offline` | `No connection. This is the last plan I saved.` | `אין חיבור. זו התוכנית האחרונה ששמרתי.` |
| `common.actionError` | `That didn’t go through. Try again.` | `זה לא עבר. אפשר לנסות שוב.` |
| `common.duration(minutes)` | `45 min` · `3 h` · `1 h 30 min` | `45 דק׳` · `3 שע׳` · `1 שע׳ 30 דק׳` |
| `next.label` | `Next` | `הבא` |
| `next.start` | `Start` | `להתחיל` |
| `next.notNow` | `Not now` | `לא עכשיו` |
| `next.count(index, total)` | `1 of 3 today` | `1 מתוך 3 היום` |
| `next.noRoom` | `I found no other time for it.` | `לא מצאתי לזה זמן אחר.` |
| `next.part(index, count)` | `Part 2 of 3` | `חלק 2 מתוך 3` |
| `next.kind.learn` | `Learn` | `לימוד` |
| `next.kind.practice` | `Practice` | `תרגול` |
| `next.kind.review` | `Review` | `חזרה` |
| `next.kind.simulation` | `Practice exam` | `מבחן מלא` |
| `next.kind.simulation_review` | `Exam review` | `מעבר על המבחן` |
| `next.kind.custom` | `Task` | `משימה` |
| `next.kind.recall` | `Recall` | `חזרה קצרה` |
| `next.kind.final_review` | `Final review` | `חזרה אחרונה` |
| `next.examIn(days)` | `Exam today.` (0) · `Exam tomorrow.` (1) · `Exam in 51 days.` | `המבחן היום.` · `המבחן מחר.` · `המבחן בעוד יומיים.` (2) · `המבחן בעוד 51 ימים.` |
| `next.why.phase_learn` | `The material first, so there is time to practise.` | `קודם החומר, כדי שיישאר זמן לתרגל.` |
| `next.why.phase_practice` | `Practice, while there is still time to fix things.` | `תרגול, כשעוד יש זמן לתקן.` |
| `next.why.phase_final` | `A last pass, so it is fresh on the day.` | `מעבר אחרון, כדי שיהיה טרי במבחן.` |
| `next.why.recall_round` | `A short return to something already learned.` | `חזרה קצרה על משהו שכבר נלמד.` |
| `next.why.simulation_spread` | `A full exam, after going through the material.` | `מבחן מלא, אחרי שעוברים על החומר.` |
| `next.why.after_simulation` | `Soon after the practice exam, while the answers are fresh.` | `קרוב למבחן התרגול, כשהתשובות עוד טריות.` |
| `next.why.catch_up` | `This one slipped earlier. I found it a new spot.` | `זה התפספס קודם. מצאתי לו מקום חדש.` |
| `next.why.optional_layer` | `Extra. I had room for it here.` | `תוספת. היה לי מקום בשבילה כאן.` |
| `missed.label` | `Missed one` | `פספוס אחד` |
| `missed.title(name)` | `{name} slipped.` | `התפספס: {name}` |
| `missed.fitsToday` | `It happens. It still fits today.` | `זה קורה. זה עדיין נכנס היום.` |
| `missed.noRoomToday` | `It happens. Today is full.` | `זה קורה. היום כבר מלא.` |
| `missed.planned(time)` | `Planned for 16:00` | `תוכנן ל-16:00` |
| `missed.plannedOn(day, time)` | `Planned for Thu 3 Dec, 16:00` | `תוכנן: יום ה׳ 3 בדצמ׳, 16:00` |
| `missed.doNow` | `Do it now` | `לעשות עכשיו` |
| `missed.moveTo(time)` | `Move it to 18:00` | `להזיז ל-18:00` |
| `missed.tomorrow` | `Tomorrow` | `מחר` |
| `dayDone.label` | `Today` | `היום` |
| `dayDone.title` | `That’s it for today.` | `זהו להיום.` |
| `dayDone.count(done)` | `Nothing planned today.` (0) · `1 thing done today.` · `3 things done today.` | `אין שום דבר מתוכנן להיום.` · `דבר אחד בוצע היום.` · `3 דברים בוצעו היום.` |
| `focus.now` | `Now` | `עכשיו` |
| `focus.stop` | `Stop` | `לעצור` |
| `focus.done` | `Done` | `בוצע` |
| `focus.pause` | `Pause` | `הפסקה` |
| `focus.resume` | `Continue` | `להמשיך` |
| `focus.left(minutes)` | `1 minute left` · `45 minutes left` | `נשארה דקה` · `נשארו 45 דקות` |
| `done.title` | `Done.` | `בוצע.` |
| `done.name(name)` | `{name}, done.` | `{name}: בוצע.` |
| `done.left(count)` | `Nothing left today.` (0) · `One left today.` (1) · `2 left today.` | `לא נשאר כלום להיום.` · `נשאר עוד אחד להיום.` · `נשארו עוד 2 להיום.` |
| `done.weekAria(days)` | `This week: nothing done yet.` (רשימה ריקה) · `This week: done on Sunday, Monday and today.` | `השבוע: עוד לא בוצע כלום.` · `השבוע: בוצע בימים ראשון, שני והיום.` |
| `done.weekCount(count)` | `1 thing done this week.` · `11 things done this week.` | `דבר אחד בוצע השבוע.` · `11 דברים בוצעו השבוע.` |
| `done.today` | `today` | `היום` |
| `done.then` | `Then` | `אחר כך` |
| `done.keepGoing` | `Keep going` | `להמשיך` |
| `done.enough` | `Enough for today` | `מספיק להיום` |
| `done.finish` | `That’s it for today` | `זהו להיום` |
| `calendar.back` | `Back to Next` | `חזרה להבא` |
| `calendar.view` | `View` | `תצוגה` |
| `calendar.day` | `Day` | `יום` |
| `calendar.list` | `List` | `רשימה` |
| `calendar.today` | `Today` | `היום` |
| `calendar.allDone` | `all done` | `הכול בוצע` |
| `calendar.now(time)` | `Now, 15:20` | `עכשיו, 15:20` |
| `calendar.busy` | `Busy` | `תפוס` |
| `calendar.empty` | `Nothing planned.` | `אין שום דבר מתוכנן.` |
| `calendar.state.next` | `Next` | `הבא` |
| `calendar.state.done` | `Done` | `בוצע` |
| `calendar.state.missed` | `Missed` | `התפספס` |
| `week.title` | `This week` | `השבוע` |
| `week.today(day)` | `Today · Fri 4` | `היום · יום ו׳ 4` |
| `week.rest` | `Rest. Nothing planned.` | `מנוחה. אין שום דבר מתוכנן.` |

- `done.weekAria(days: string[])` מקבל שמות ימים מוכנים (מי שקורא בונה אותם מ-`Intl`, ו-`done.today` ליום של היום) ומחבר אותם עם `Intl.ListFormat` של השפה.
- `common.duration`: פחות מ-60 דקות, דקות. כפולה שלמה של 60, שעות. אחרת שעות ודקות.

**בדיקות שנכתבות קודם** (`dict.test.ts`)
- המפתחות זהים בשני המילונים (הבדיקה הקיימת מכסה).
- לכל פונקציה: הערכים שבטבלה, בשתי השפות, כולל המקרים 0, 1, 2 ורבים.
- `missed.title('אלגוריתמים')` ו-`done.name(...)` מחזיקים את תווי ה-isolate ‏(`⁨`, ‏`⁩`) סביב השם.
- ה-guards הקיימים של הקול (בלי סימן קריאה, בלי שלוש נקודות) עוברים.

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run shots -- --filter gallery`.

**קריטריוני קבלה:** אין עברית מחוץ ל-`he.ts` (`sourceGuards.test.ts`); הגלריה העברית מציגה "להתחיל" ו"כניסה עם Google".

---

### Task 6: שכבת הנתונים `web/src/daily/`

**מודל:** `sonnet`. hooks של React Query לפי דפוס קיים, ופונקציות טהורות.

**מטרה:** מקום אחד שממנו המסכים החדשים קוראים וכותבים, בלי להישען על `board/actions.ts` הישן (toast, XP, `en`).

**קבצים (כולם חדשים, ב-`web/src/daily/`):** `paths.ts`, `types.ts`, `api.ts`, `api.test.tsx`, `afterDone.ts`, `afterDone.test.ts`, `time.ts`, `time.test.ts`. שינוי: `web/src/offline/snapshot.ts` ו-`snapshot.test.ts`, ‏`web/src/test/fakeApi.ts` רק אם חסר בו משהו לבדיקות.

**תוכן**
- `paths.ts`: ‏`NEXT_PATH = '/next'`, ‏`FOCUS_PATH = '/next/focus'`, ‏`CALENDAR_PATH = '/next/calendar'`, ‏`focusPath(blockId)`, ‏`calendarPath({ view?: 'list', date?: string })`. אלה כתובות זמניות; Task 15 משנה אותן כאן בלבד. אף קובץ אחר ב-`daily/` לא כותב נתיב כמחרוזת.
- `types.ts`: ‏`NextState = 'task' | 'missed' | 'simulation' | 'day_done'`; ‏`NextBlock = Block & { minutes: number; days_to_exam: number }` (‏`Block` מ-`board/types.ts`); ‏`Next` לפי התשובה של `GET /next` (Task 1).
- `api.ts`:
  - `nextKey(userId) = [...boardKey(userId), 'next']`. תחת `board`, כדי שכל פעולה על הלוח תרענן אותו.
  - `useNext()`: ‏`GET /next`, ‏`refetchInterval: 60_000`, ‏`enabled` כשיש משתמש (`useBoardUserId`).
  - `useComplete()`: ‏`POST /blocks/{id}/complete` עם `{ focused_minutes?, completed_at? }`.
  - `useDefer()`: ‏`POST /blocks/{id}/defer` עם `{ to: 'next' }`.
  - `useReschedule()`: ‏`POST /blocks/{id}/reschedule` עם `{ today_only: true }` או `{ tomorrow: true }`.
  - כל mutation: ב-`onSettled` מבטל את `boardKey(userId)`. בלי toast. השגיאה חוזרת למסך דרך ה-mutation.
  - `actionErrorKey(error): 'noRoom' | 'actionError'`: ‏`placement_failed` הוא `noRoom`, כל השאר `actionError`.
- `afterDone.ts`, טהור:
  - `afterDone(next: Next, blockId: string): { left: number; week: Next['week']; then: NextBlock | null }`. ‏`left = max(0, today.total - today.done - 1)`. ב-`week`, ליום `next.date` נוסף 1, וגם ל-`week.done`. ‏`then` הוא `next.then` אם `blockId === next.block?.id`, אחרת `next.block` (ו-`null` אם הוא במצב `missed`).
  - `advanceNext(next: Next, blockId: string): Next`: מה שה-cache מציג עד שהשרת עונה. ‏`block` הופך ל-`then` של `afterDone`, ‏`then` ל-`null`, ‏`today.done` ועוד 1, ‏`week` מעודכן, ‏`move_to` ל-`null`, ו-`state` הוא `day_done` כשאין `block`, ‏`simulation` או `task` לפי `task_kind` אחרת. בלוק שאינו ב-`next` מחזיר את אותו אובייקט.
- `time.ts`: ‏`useTimezone()` (ה-`timezone` של `useMe()`, ואם אין, של הדפדפן); ‏`timeOf(iso, locale, tz)` ו-`dayOf(date, locale)` מעל `i18n/format.ts`; ‏`weekdayNarrow(date, locale)` ו-`weekdayLong(date, locale)` מ-`Intl.DateTimeFormat(INTL_LOCALE[locale], …)`; ‏`todayIn(tz, now)`.
- `offline/snapshot.ts`: ‏`'next'` נוסף ל-`BOARD_PARTS`. ‏`VERSION` לא משתנה (לא השתנתה צורה של תשובה שמורה).

**בדיקות שנכתבות קודם**
- `afterDone.test.ts`: כל המקרים שלמעלה, כולל הבלוק האחרון של היום, ‏do-it-now על פספוס, ובלוק לא מוכר.
- `api.test.tsx` (עם `fakeApi` ו-`renderHook` כמו ב-`board/actions.test.tsx`): ‏`useNext` קורא `GET /next`; כל mutation שולח את הגוף המדויק ומבטל את `['board', userId]`; ‏`actionErrorKey`.
- `time.test.ts`: אותיות הימים בשתי השפות, ושעה ב-24 שעות.
- `snapshot.test.ts`: ‏`['board', uid, 'next']` נשמר ומשוחזר.

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`.

**קריטריוני קבלה:** אין ב-`web/src/daily/` ייבוא מחוץ לרשימה שב-Global Constraints (בדיקה חדשה ב-`web/src/test/sourceGuards.test.ts` שקוראת את הייבואים של התיקייה ונכשלת על כל אחר).

---

### Task 7: המסך הראשי, "הדבר הבא"

**מודל:** `fable`. מסך עיצוב ראשי מול הקנבס, בשתי שפות.

**מטרה:** המסך של `Main.dc.html` ו-`MainHe.dc.html` במצב `task` (וגם `simulation`, באותה תצוגה), עם טעינה, שגיאה ובלי רשת. המסגרת של כל המסכים החדשים.

**קבצים:** חדשים ב-`web/src/daily/`: ‏`Screen.tsx`, `DailyFrame.tsx`, `NextPage.tsx`, `TaskCard.tsx`, `TopBar.tsx`, `StatusLine.tsx`, `whyText.ts`, ובדיקות `NextPage.test.tsx`, `whyText.test.ts`. שינוי: `web/src/app/routes.tsx` (route זמני), `web/shots/scenes.ts`, `web/shots/scenes.test.ts`, `web/shots/app/server/next.ts` (חדש), `web/shots/app/server/index.ts`, `web/shots/app/server/me.ts` (דגל `he`).

**מבנה**
- `Screen({ tone, children })`: ‏`Surface` כ-`main` עם `min-h-dvh`, ובתוכו עמודה `mx-auto flex min-h-dvh w-full max-w-97.5 flex-col gap-5 px-5 pt-7 pb-7` ועוד `env(safe-area-inset-*)`. `tone` הוא `bg`, ‏`ink` או `lilac`.
- `DailyFrame`: layout route. מרכיב `TimezoneSync`, ‏`PushSync`, ‏`OfflineAnnouncer` ואת `Outlet`, וקורא ל-`useRouteFocus` (מ-`app/`; אלה שירותים, לא מסכים, והם היחידים שמותר ל-`DailyFrame` לייבא מ-`app/` ומ-`notifications/`. מוסיפים אותם לרשימה המותרת בבדיקה מ-Task 6, לקובץ הזה בלבד).
- `TopBar`: ‏`Wordmark` בצד ההתחלה, ו-`IconButton` עם `WnPlusIcon`, ‏`aria-label={t.common.add}`, ‏`to="/exams"` בצד הרחוק. ריפוד צדדי של 4 פיקסלים (`px-1`).
- `TaskCard({ next })`: ‏`NextCard tone="lime" className="flex-1"`.
  - `header`: ‏`<Label>{t.next.label}</Label>`. ‏`chip`: ‏`<StatusChip>{t.common.duration(block.minutes)}</StatusChip>`.
  - גוף, `flex flex-col gap-4`: ‏`h1` עם `font-wn-display font-semibold tracking-wn-title` ובתוכו `UserText` של `task_title`; גודל `text-wn-title` (52) עד 28 תווים, ומעל זה `text-wn-title-sm` (44), עם `wrap-anywhere`. שורת "מה", ‏`text-wn-lead font-medium`: סוג המשימה (`t.next.kind[task_kind]`), אם `part_count > 1` גם `t.next.part(...)`, ואז `UserText` של `exam_name`, מופרדים ב-` · `. שורת "למה", ‏`text-wn-body`: ‏`whyText(t, block)`.
  - `footer`: ‏`PrimaryButton` עם `to={focusPath(block.id)}`, ‏`iconEnd={WnArrowIcon}`, הטקסט `t.next.start`.
- `whyText(t, block)`: ‏`t.next.examIn(days_to_exam)`, ואם `why.code` מוכר ב-`t.next.why`, רווח והמשפט שלו. קוד לא מוכר או `why` חסר: רק המשפט הראשון.
- שורת התחתית, `flex items-center justify-between px-1`: ‏`TextButton` ‏`t.next.notNow`; הנקודות; ‏`TextButton` עם `to={calendarPath()}` ‏`t.common.calendar`.
  - הנקודות: `div` עם `dir="ltr"`, ‏`role="img"`, ‏`aria-label={t.next.count(done + 1, total)}`, רווח 6. נקודה לכל בלוק של היום: הנוכחית `22×6` בשחור (`bg-wn-ink`), השאר `6×6` ב-`bg-wn-faint`, כולן `rounded-full`. כש-`total > 8`: במקום הנקודות, אותו טקסט גלוי ב-`text-wn-small` אפור.
  - "לא עכשיו": ‏`useDefer()` על הבלוק. בזמן הבקשה שלושת הפקדים `isDisabled`. שגיאה: `StatusLine` עם `t.next.noRoom` או `t.common.actionError`.
- `StatusLine({ children })`: שורה מעל שורת התחתית, `text-wn-small` אפור, `role="status"`.
- **טעינה** (אין נתון ואין cache): ‏`Screen` עם `TopBar` ו-`h1` ‏`sr-only` עם `t.common.loading`. בלי שלד.
- **שגיאה** (אין נתון): ‏`TopBar`, פסקה `t.common.loadError` ב-`text-wn-lead`, ו-`SecondaryButton` ‏`t.common.retry` שקורא `refetch`.
- **בלי רשת** (`useReadOnly()`): מוצג ה-cache. ‏`StatusLine` עם `t.common.offline` ו-`data-offline-notice`. "לא עכשיו" מושבת. "להתחיל" פעיל.
- **route זמני** ב-`routes.tsx`, בתוך `OnboardingGate`, לצד הישנים: ‏`{ Component: DailyFrame, children: [{ path: NEXT_PATH, Component: NextPage }] }`. מכיוון ש-`AppShell` עוטף היום את ה-gate, עד Task 15 המסך החדש מופיע בתוך המסגרת הישנה במצב `bare`: מוסיפים ל-`AppShell` תנאי אחד, ש-route שמתחיל ב-`/next` הוא `bare` (כמו `focusRoute`). Task 15 מסיר אותו.

**צילומים**
- `shots/app/server/next.ts`: ‏`GET /next` לפי דגלי ה-scene: ברירת מחדל `task` עם הנתונים של הקנבס ("Practice shortest paths" באנגלית אינו תוכן משתמש אמיתי; משתמשים בכותרת עברית `לתרגל מסלולים קצרים`, מבחן `אלגוריתמים`, 45 דקות, 51 ימים, ‏`why.code: 'phase_practice'`, ‏`today: { total: 3, done: 0 }`). דגלים: `missed`, `missed-full`, `day-done`, `simulation`, `long-title`, `many` (‏`total: 10`).
- `me.ts`: דגל `he` מחזיר `locale: 'he'`.
- scenes, route ‏`/next`, ‏`user: 'onboarded'`: ‏`next-data-en`, `next-data-he`, `next-long-title-he`, `next-many-en`, `next-simulation-en`, `next-loading`, `next-error`, `next-offline` (‏`prepare: 'snapshot'` לפי הדפוס של ה-scenes הקיימים של offline).

**בדיקות שנכתבות קודם** (`NextPage.test.tsx`, עם `renderRoute` ו-`fakeApi`)
- במצב `task`: ‏`h1` עם הכותרת, קישור "Start" ל-`focusPath(id)`, שורת "מה" עם הסוג ושם המבחן, שורת "למה" עם "Exam in 51 days." והמשפט של הקוד.
- בעברית (`LocaleProvider` עם `he`): "להתחיל", "לא עכשיו", "יומן", ו-`dir="rtl"` על `<html>`.
- "Not now" שולח `POST /blocks/{id}/defer` עם `{ to: 'next' }`; ‏`placement_failed` מציג את `t.next.noRoom`.
- `total: 10`: אין נקודות, יש טקסט "1 of 10 today".
- בלי רשת: "Not now" מושבת, השורה של אין חיבור מוצגת.
- טעינה ושגיאה; "Try again" קורא שוב.
- `simulation`: אותה תצוגה, הסוג "Practice exam".
- axe נקי בכל מצב, בשתי השפות (`web/src/test/axe.ts`).
- `whyText.test.ts`: כל הקודים, קוד לא מוכר, ו-`why: null`.

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run shots -- --filter next`.

**קריטריוני קבלה:** הצילומים `next-data-en` ו-`next-data-he` ב-390 תואמים לקנבס במבנה, בצבעים ובמרווחים (העיגולים מתהפכים בעברית; החץ מתהפך); הכותרת הארוכה לא יוצאת מהכרטיס ולא נכנסת מתחת לכפתור; אין גלילה אופקית; axe נקי.

---

### Task 8: פספוס, והיום נגמר

**מודל:** `fable`. שני מצבים של המסך הראשי, אחד מהם בלי ציור בקנבס.

**מטרה:** `NextPage` מציג את `Missed.dc.html` כש-`state` הוא `missed`, וכרטיס שקט כש-`state` הוא `day_done`.

**קבצים:** חדשים ב-`web/src/daily/`: ‏`MissedCard.tsx`, `DayDoneCard.tsx`, `WeekRow.tsx`, ובדיקות `MissedCard.test.tsx`, `DayDoneCard.test.tsx`, `WeekRow.test.tsx`. שינוי: `NextPage.tsx`, `NextPage.test.tsx`, `web/shots/scenes.ts`.

**פספוס**
- `NextCard tone="coral" className="flex-1"`. ‏`header`: ‏`<Label>{t.missed.label}</Label>`. בלי chip.
- גוף, `gap-4`: ‏`h1` ‏(`font-wn-display text-wn-title font-semibold tracking-wn-title`, ו-`text-wn-title-sm` מעל 28 תווים של השם) עם `t.missed.title(task_title)`. שורה `text-wn-lead font-medium`: ‏`t.missed.fitsToday` כש-`move_to` אינו `null`, אחרת `t.missed.noRoomToday`. שורה `text-wn-body`: ‏`t.missed.planned(שעה)` כשה-`study_date` של הבלוק הוא `next.date`, אחרת `t.missed.plannedOn(יום, שעה)`; אחריה ` · `, ‏`UserText` של `exam_name`, ‏` · `, ‏`t.common.duration(minutes)`.
- `footer`, ‏`flex flex-col gap-2.5`: ‏`PrimaryButton` ‏`t.missed.doNow` עם `to={focusPath(block.id)}` ו-`iconEnd={WnArrowIcon}`. מתחתיו, רק כש-`move_to` אינו `null`: ‏`SecondaryButton` ‏`t.missed.moveTo(שעה של move_to)` שקורא `useReschedule()` עם `{ today_only: true }`.
- שורת התחתית: ‏`TextButton` ‏`t.missed.tomorrow` (‏`useReschedule()` עם `{ tomorrow: true }`), ובצד הרחוק `t.common.calendar`. בלי נקודות.
- בזמן בקשה כל הפקדים `isDisabled`. שגיאה: `StatusLine` כמו ב-Task 7. בלי רשת: שתי פעולות ההזזה מושבתות, "לעשות עכשיו" פעיל.

**היום נגמר** (לא צויר; החלטת בעלים 5)
- `Surface tone="surface"` עם `flex-1 rounded-wn-card px-6 pt-7 pb-6 flex flex-col justify-between`.
- למעלה `<Label>{t.dayDone.label}</Label>`. באמצע, `gap-4`: ‏`h1` ‏`text-wn-title` עם `t.dayDone.title`, ושורה `text-wn-lead font-medium` עם `t.dayDone.count(today.done)`. למטה `WeekRow`.
- שורת התחתית: רק `t.common.calendar`, בצד הרחוק.

**`WeekRow({ week, today, popToday? })`** (משותף עם מסך הסיום)
- רשת של שבע עמודות, רווח 6, ‏`role="img"`, ‏`aria-label={t.done.weekAria(ימים שבהם done > 0)}`.
- לכל יום עיגול של 36 ומתחתיו אות היום (`weekdayNarrow`) ב-`text-wn-caption font-semibold`.
  - היום: רקע ליים, וי שחור (`WnCheckIcon`, 16) כש-`done > 0`.
  - יום עבר עם `done > 0`: רקע שחור, וי לבן.
  - יום עבר בלי: טבעת של 2 פיקסלים בצבע הטקסט.
  - יום עתידי: טבעת מקווקוות של 2 פיקסלים. (בפועל, `DayMark` מצייר יום עתידי עם `done > 0` מלא, כמו יום שעבר, כדי שהעיגול יסכים עם ה-`aria-label`; מקווקוות רק כשלא בוצע בו דבר.)
- `popToday`: העיגול של היום מקבל `wn-pop` עם השהיה של 0.9 שניות (למסך הסיום).
- מתחת לרשת: ‏`t.done.weekCount(week.done)` ב-`text-wn-body`.

**בדיקות שנכתבות קודם**
- `MissedCard`: שלושת הכפתורים והגופים שהם שולחים; בלי `move_to` אין כפתור הזזה והשורה היא `noRoomToday`; בלוק מאתמול מציג `plannedOn`; בעברית הכותרת `התפספס: …` עם השם מבודד.
- `DayDoneCard`: 0, 1 ו-3 דברים.
- `WeekRow`: ארבעת סוגי העיגול, ה-`aria-label` בשתי השפות, והאותיות `S M T W T F S`.
- axe בשתי השפות.

**צילומים:** `next-missed-en`, `next-missed-he`, `next-missed-full-en` (בלי `move_to`), `next-day-done-en`, `next-day-done-he`.

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run shots -- --filter next`.

**קריטריוני קבלה:** `next-missed-en` תואם ל-`Missed.dc.html` (עיגול ליים של 250 בפינה הרחוקה, עיגול לילך של 130, כפתור לבן בגובה 60); axe נקי; אין גלילה אופקית.

---

### Task 9: מודל השעון, והתור של "בוצע" בלי רשת

**מודל:** `opus`. לוגיקה של זמן, אחסון במכשיר ותור שלא מאבד לחיצות.

**מטרה:** החלקים שאינם ציור של מסך הביצוע: שעון עם הפסקה, שמחזיק רענון ונעילה, והעברת התור הקיים ל-`daily/`.

**קבצים**
- חדשים: `web/src/daily/focusSession.ts`, `focusSession.test.ts`, `useFocusTimer.ts`, `useFocusTimer.test.tsx`
- מועברים ב-`git mv` מ-`web/src/session/` ל-`web/src/daily/`, עם הבדיקות שלהם: `pendingDone.ts`, `PendingDoneSync.tsx`, `useWakeLock.ts`
- שינוי ייבואים בלבד: `web/src/session/FocusPage.tsx`, `web/src/app/AppShell.tsx`, `web/src/auth/AuthProvider.tsx` והבדיקות שלהם
- שינוי: `web/src/daily/DailyFrame.tsx` (מרכיב `PendingDoneSync`)

**`focusSession.ts`, טהור**
```ts
interface FocusSession { v: 2; blockId: string; totalMs: number; startedAt: number; pausedAt: number | null; pausedMs: number }
newSession(block, now): FocusSession            // totalMs = block.minutes * 60_000
elapsedMs(s, now)   = clamp((s.pausedAt ?? now) - s.startedAt - s.pausedMs, 0, s.totalMs)
remainingMs(s, now) = s.totalMs - elapsedMs(s, now)
pause(s, now) / resume(s, now)                  // resume מוסיף ל-pausedMs את now - pausedAt
focusedMinutes(s, now): number                  // elapsedMs בדקות, מעוגל, בתחום 1..600 (הטווח של השרת)
clockText(ms): string                           // 'mm:ss' מתחת לשעה, 'h:mm:ss' משעה; ms מעוגל למעלה לשנייה
readSession / writeSession / clearSession       // localStorage, מפתח `whatsnext.focus.<userId>`
SESSION_MAX_AGE_MS = 43_200_000                 // סשן ישן מזה נקרא כ-null ונמחק
```
- קריאה של ערך שאינו בצורה הזאת מחזירה `null` ומוחקת את המפתח. אין קריאה של המפתח הישן `archi.focus.*`.

**`useFocusTimer(block)`**
- בעלייה: אם יש סשן שמור לאותו `blockId` שלא התיישן, ממשיך ממנו; אחרת יוצר ושומר.
- מחזיר `{ remainingMs, paused, toggle(), stop(), focusedMinutes() }`. ‏`stop` מוחק את הסשן.
- מתעדכן פעם בשנייה כשהוא רץ והעמוד גלוי. ב-`visibilitychange` וב-`pageshow` לוקח את שעת הקיר מיד. בהפסקה אין טיימר.
- כש-`remainingMs` מגיע ל-0 הוא נשאר 0; אין פעולה אוטומטית.

**התור**
- `pendingDone.ts`: מפתח האחסון נשאר `archi.pendingDone.<userId>`. ‏`applyPending` מפסיק לייבא `replaceBlock` מ-`board/actions`: עוזר מקומי מסמן את הבלוק `done` בכל נתון של `['board', uid, …]` שיש בו מערך `blocks`, ובנוסף מריץ `advanceNext` (Task 6) על `nextKey(uid)`.
- `PendingDoneSync.tsx`: ההתנהגות נשארת. הייבוא של `completeBody` מ-`board/actions` מוחלף בבנייה מקומית של אותו גוף (`focused_minutes`, ‏`completed_at`).

**בדיקות שנכתבות קודם**
- `focusSession.test.ts`: התקדמות, הפסקה והמשך (זמן ההפסקה לא נספר), שתי הפסקות, סוף הזמן, `clockText` (‏`45:00`, `00:59`, `1:30:00`, `00:00`), `focusedMinutes` (מינימום 1, מקסימום 600), אחסון (ערך שבור, סשן ישן, משתמש אחר).
- `useFocusTimer.test.tsx` (שעון מזויף): ממשיך אחרי mount מחדש; ‏`visibilitychange` מתקן אחרי קפיצה של חמש דקות; הפסקה עוצרת את הטיימר.
- הבדיקות שעברו עם הקבצים (`pendingDone.test.ts`, `PendingDoneSync.test.tsx`) עוברות, ועוד שתיים: לחיצה שמחכה מקדמת את ה-cache של `next`, ומסמנת את הבלוק `done` ב-cache של `today`.

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run shots -- --filter focus` (המסך הישן עדיין מצולם ועובד).

**קריטריוני קבלה:** מסך הביצוע הישן והיומן הישן עובדים כמו קודם (הבדיקות שלהם עוברות בלי שינוי חוץ מנתיבי ייבוא); `web/src/session/` מחזיק רק את קובצי המסך הישן.

---

### Task 10: מסך הביצוע

**מודל:** `fable`. מסך עיצוב מול הקנבס, בשתי שפות.

**מטרה:** `Focus.dc.html` במצב `task`. מצב `exam` (תווית "PRACTICE EXAM", "I finished", הגלולה "Phone face down") שייך ל-W07.

**קבצים:** חדשים: `web/src/daily/FocusPage.tsx`, `FocusPage.test.tsx`. שינוי: `web/src/app/routes.tsx`, `web/shots/scenes.ts`, `web/shots/app/server/next.ts`.

**מבנה** (`Screen tone="ink"`, העמודה `justify-between`)
- **למעלה,** `flex items-center justify-between px-1`: ‏`<Label>{t.focus.now}</Label>` בצבע המשני של המשטח, ו-`TextButton` ‏`t.focus.stop`: ‏`stop()` וניווט ל-`NEXT_PATH` עם `replace`.
- **באמצע,** `flex flex-col items-center gap-5 px-1 text-center`:
  - השעון: ‏`font-wn-display font-semibold tabular-nums` בליים (`text-wn-lime`; זה הצבע היחיד שהמסך בוחר, ולכן נוסף ל-`wn/surfaces.ts` כ-`TIMER: Token = 'lime'` ונבדק ב-`contrast.test.ts` מול `ink`). ‏`text-wn-timer` (112) מתחת לשעה, ‏`text-wn-timer-sm` (88) משעה. ‏`dir="ltr"`, ‏`letter-spacing: -0.04em` (מחלקה שרירותית אחת, מתועדת בהערה). הספרות `aria-hidden`; לצדן `span` ‏`sr-only` עם `role="timer"` ו-`t.focus.left(דקות, מעוגל למעלה)`, שמשתנה פעם בדקה.
  - `h1`: ‏`font-wn-display text-wn-heading font-semibold` עם `UserText` של `task_title`.
  - שורה `text-wn-lead-sm` בצבע המשני: סוג המשימה, ‏` · `, ‏`UserText` של `exam_name`.
- **למטה,** `flex flex-col gap-2`: ‏`PrimaryButton` (על שחור הוא ליים עם טקסט שחור, מהטבלה) עם `iconStart={WnCheckIcon}` ו-`t.focus.done`; מתחתיו `TextButton` ברוחב מלא, ‏`t.focus.pause` או `t.focus.resume`.

**התנהגות**
- הבלוק נמצא לפי `:blockId` בסדר הזה: ‏`next.block`, ‏`next.then`, ואז `blocks` של `GET /today` (‏`useToday` מ-`board/api.ts`). לא נמצא, או שהוא `done`: ניווט ל-`NEXT_PATH` עם `replace`. בזמן טעינה: מסך שחור עם `h1` ‏`sr-only` ‏`t.common.loading`.
- `useFocusTimer(block)`, ו-`useWakeLock(!paused)`.
- "בוצע": עם רשת, `useComplete()` עם `{ focused_minutes: focusedMinutes(), completed_at: now }`. בהצלחה: מוחקים את הסשן ועוברים למצב "הסתיים" (Task 11 מצייר אותו; במשימה הזאת מנווטים ל-`NEXT_PATH`). כישלון שאינו רשת: `t.common.actionError` מתחת לכפתורים, נשארים במסך. בלי רשת (`useReadOnly()`): ‏`addPending({ blockId, at, focusedMinutes })` ואותו מעבר.
- לפני המעבר, בשני המקרים: ‏`queryClient.setQueryData(nextKey, advanceNext(...))`.
- route זמני: ‏`{ path: `${FOCUS_PATH}/:blockId`, Component: FocusPage }` תחת `DailyFrame`.

**בדיקות שנכתבות קודם** (`FocusPage.test.tsx`, שעון מזויף)
- מציג `45:00`, הכותרת, הסוג ושם המבחן; אחרי דקה `44:00`.
- "Pause" עוצר, הכפתור הופך ל-"Continue", והמשך ממשיך מאותה נקודה.
- "Stop" מוחק את הסשן וחוזר ל-`/next`.
- "Done" עם רשת שולח `focused_minutes` ו-`completed_at`; כישלון 500 משאיר במסך עם הודעה.
- "Done" בלי רשת מוסיף לתור ולא שולח.
- בלוק `done` או לא קיים: ניווט החוצה.
- רענון באמצע (mount מחדש אחרי שלוש דקות): `42:00`.
- בעברית: "עכשיו", "לעצור", "בוצע", "הפסקה", והשעון נשאר משמאל לימין.
- axe בשתי השפות.

**צילומים:** `next-focus-en`, `next-focus-he`, `next-focus-paused-en` (act חדש `pressPause` ב-`shots/run/acts.ts`), `next-focus-long-en` (בלוק של 90 דקות, `1:30:00`), `next-focus-loading`, `next-focus-error`, `next-focus-offline`.

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run shots -- --filter next-focus`.

**קריטריוני קבלה:** `next-focus-en` תואם ל-`Focus.dc.html` (רקע `#0B0B0C`, שעון ליים 112, כפתור ליים 68); `1:30:00` נכנס ברוחב 390 בלי גלילה; axe נקי.

---

### Task 11: מסך הסיום

**מודל:** `fable`. האנימציה היחידה של ה-scope, ומסך עיצוב מול הקנבס.

**מטרה:** `Done.dc.html`: אחרי "בוצע", באותו route, עם האנימציה, ימי השבוע ו"אחר כך".

**קבצים:** חדשים: `web/src/daily/DoneView.tsx`, `DoneView.test.tsx`, `Burst.tsx`. שינוי: `FocusPage.tsx`, `FocusPage.test.tsx`, `web/shots/scenes.ts`, `web/shots/run/acts.ts`.

**מבנה** (`Screen tone="lilac"`, העמודה `justify-between`)
- **למעלה:** ‏`Wordmark`, בגובה 44, ‏`px-1`.
- **באמצע,** `flex flex-col px-1`, רווח 22 (`gap-5.5`):
  - `Burst`: ריבוע יחסי של 88. שש צורות `aria-hidden` עם `wn-fly`, כולן מתחילות ב-`start: 36px; top: 36px`, בערכי הקנבס:

    | גודל | צבע | `--x` | `--y` | `--d` | `--delay` |
    | --- | --- | --- | --- | --- | --- |
    | 16×16 | קורל | 96px | -64px | 0.7s | 0.15s |
    | 12×12 | כחול | 120px | 10px | 0.75s | 0.2s |
    | 20×10 | לבן | 70px | 74px | 0.7s | 0.18s |
    | 14×14 | שחור | -30px | -84px | 0.7s | 0.22s |
    | 10×10 | קורל | -20px | 86px | 0.8s | 0.16s |
    | 18×18 | ליים | 150px | -40px | 0.85s | 0.24s |

    בעברית ה-`--x` מתהפך בסימן (הצורות עפות לצד הרחוק). מעליהן עיגול ליים `inset-0 rounded-full` עם `wn-pop`, ובו `WnCheckIcon` בגודל 40 שהנתיב שלו מקבל `wn-draw`.
  - `h1`: ‏`font-wn-display text-wn-title-lg font-semibold` ‏(64), ‏`t.done.title`, עם `wn-rise` והשהיה 0.25s.
  - שורה `text-wn-lead`: ‏`t.done.name(task_title)`, רווח, ‏`t.done.left(left)`. ‏`wn-rise`, ‏0.35s.
  - `WeekRow` עם `popToday`, עטוף ב-`wn-rise`, ‏0.45s.
- **למטה,** `flex flex-col gap-3`, עם `wn-rise` ו-0.6s:
  - כשיש `then`: ‏`Surface tone="white"` עם `rounded-wn-row-lg px-5.5 py-4.5 flex flex-col gap-1.5`: ‏`<Label>{t.done.then}</Label>` אפור; הכותרת (`UserText`) ב-`text-wn-button font-semibold`; שורה אפורה `text-wn-body`: ‏`UserText` של `exam_name`, ‏` · `, ‏`t.common.duration(minutes)`.
  - כשיש `then`: ‏`PrimaryButton` ‏`t.done.keepGoing` עם `iconEnd={WnArrowIcon}` ו-`to={focusPath(then.id)}`, ומתחתיו `TextButton` ‏`t.done.enough` עם `to={NEXT_PATH}`.
  - כשאין `then`: רק `PrimaryButton` ‏`t.done.finish` עם `to={NEXT_PATH}`.
- הטקסט המשני על לילך שחור (מהטבלה), לא `#26242E` של הקנבס (החלטה מ-W03).

**התנהגות**
- `FocusPage`: אחרי "בוצע" מוצלח או בתור, שומר ב-state את `afterDone(next, blockId)` ואת הבלוק, ומצייר `DoneView` במקום השעון. החישוב נעשה **לפני** `advanceNext`.
- הפוקוס עובר ל-`h1` של מסך הסיום (`tabIndex={-1}`), כדי שקורא מסך יכריז "Done.".
- מי שביקש להפחית תנועה רואה את המסך הסופי מיד, בלי הצורות.

**בדיקות שנכתבות קודם**
- `DoneView.test.tsx`: עם `then` (הכרטיס הלבן, "Keep going" ל-`focusPath(then.id)`, "Enough for today" ל-`/next`) ובלי (רק "That’s it for today"); הטקסטים של `left` ל-0, 1 ו-2; `WeekRow` עם היום מסומן; בעברית; axe בשתי השפות.
- `FocusPage.test.tsx`: אחרי "Done" מוצג `h1` "Done." והפוקוס עליו; הספירה היא של אחרי ההשלמה (אם היה `today: { total: 3, done: 0 }`, מוצג "2 left today."); רענון אחריו מנווט ל-`/next`.

**צילומים:** act חדש `pressDone`. ‏`next-done-en`, `next-done-he`, `next-done-last-en` (בלי `then`), ו-`next-done-reduced-en` עם `reduced: true`. הצילום נלקח אחרי שהאנימציה נגמרה (המתנה של 1.6 שניות ב-act, או `ready` על מחלקה שנוספת ב-`animationend` של האלמנט האחרון).

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run shots -- --filter next-done`.

**קריטריוני קבלה:** כל האנימציה נגמרת בפחות משנייה וחצי (ההשהיה הארוכה 0.9s ועוד 0.5s); `next-done-reduced-en` זהה ל-`next-done-en` במצב הסופי; `next-done-en` תואם ל-`Done.dc.html`; axe נקי.

---

### Task 12: יומן יומי

**מודל:** `fable`. גיאומטריה של ציר זמן ומסך עיצוב מול הקנבס.

**מטרה:** `Calendar.dc.html`: יום אחד על ציר שעות, עם רצועת ימי השבוע.

**קבצים:** חדשים ב-`web/src/daily/`: ‏`CalendarPage.tsx`, `CalendarHeader.tsx`, `DayStrip.tsx`, `DayView.tsx`, `dayGeometry.ts`, `useMinute.ts`, ובדיקות `CalendarPage.test.tsx`, `dayGeometry.test.ts`. שינוי: `web/src/app/routes.tsx`, `web/shots/scenes.ts`, `web/shots/app/server/next.ts` (‏`GET /plan` לטווח השבוע).

**נתונים**
- השבוע: יום ראשון שב-`todayIn(tz)` או לפניו, ועוד שישה ימים. ‏`usePlan(from, to, { keepPrevious: true })` מ-`board/api.ts` נותן `blocks` ו-`busy`.
- היום הנבחר: ‏`?date=YYYY-MM-DD` אם הוא בשבוע הזה, אחרת היום. בחירת יום מעדכנת את הכתובת ב-`replace`.
- "הבא": ‏`useNext().data?.block?.id`.

**מבנה** (`Screen tone="bg"`, רווח 16, ריפוד תחתון 20)
- `CalendarHeader({ view })`, ‏`flex items-center justify-between px-1`: ‏`IconButton` עם `WnBackIcon`, ‏`aria-label={t.calendar.back}`, ‏`to={NEXT_PATH}`; ‏`SegmentedToggle` עם `aria-label={t.calendar.view}` ושתי אפשרויות, `day` ו-`list`, שמחליף את `?view` ב-`replace`.
- `h1`: ‏`font-wn-display text-wn-title-xs font-semibold tracking-wn-title px-1` ‏(36), התאריך המלא של היום הנבחר (`formatDayLong`).
- `DayStrip`: רשת של שבע עמודות, רווח 4. כל יום הוא כפתור בגובה 68 (`h-17`) עם פינות 20 (`rounded-[1.25rem]`, מתועד בהערה): אות היום ב-`text-wn-caption font-semibold`, המספר ב-`text-wn-lead-sm font-semibold tabular-nums`, ונקודה של 6.
  - היום הנבחר: רקע שחור וטקסט לבן (`Surface tone="ink"`). השאר שקופים.
  - הנקודה: כל הבלוקים של היום `done` (ויש לפחות אחד): שחורה, ולבנה על הנבחר. היום הנוכחי שלא הושלם: ליים. אחרת שקופה.
  - `aria-label`: ‏`t.calendar.today` (אם זה היום), המספר, ו-`t.calendar.allDone` (אם הושלם), מופרדים בפסיק. ‏`aria-pressed` על הנבחר.
- `DayView`: מכל יחסי. `dayGeometry.ts`, טהור:
  - `HOUR = 54` פיקסלים.
  - השעה הראשונה: המוקדמת מבין 8 והשעה (מעוגלת למטה) של הפריט הראשון ביום. מספר השורות: לפחות 10, ועד השעה (מעוגלת למעלה) של סוף הפריט האחרון. גובה המכל: שורות כפול 54. המסך גולל אנכית.
  - קו שעה: התווית `H:00` ברוחב 44 ב-`text-wn-caption` אפור עם `tabular-nums` ו-`dir="ltr"`, מוזזת 7 פיקסלים למעלה, וקו של פיקסל אחד ב-`bg-wn-line`.
  - בלוק: ‏`top = round((start - first) * 54 + 1)`, ‏`height = round(length * 54) - 3`, מתחיל 52 מהצד של התוויות (`start-13`) עד הקצה הרחוק, פינות 12, ריפוד צדדי 12, התוכן ממורכז אנכית עם רווח 2. שורה ראשונה: הכותרת (`UserText truncate`) ב-`text-wn-small font-semibold`. שורה שנייה, רק כשהגובה 38 ומעלה: ‏`UserText` של `exam_name`, ‏` · `, ‏`t.common.duration` ב-`text-wn-label` במשקל רגיל.
- צבע הבלוק לפי מצב, תמיד דרך `Surface`:
  - "הבא": ‏`lime`. ‏`aria-label` מתחיל ב-`t.calendar.state.next`.
  - `planned` שעוד לא נגמר: ‏`lilac`.
  - `planned` שנגמר (`state === 'overdue'`): ‏`coral`, עם `WnReturnIcon` (14) לפני הכותרת, ו-`t.calendar.state.missed` ב-`aria-label`.
  - `done`: ‏`surface`, עם `WnCheckIcon` (14) לפני הכותרת, ו-`t.calendar.state.done` ב-`aria-label`.
  - `missed` ו-`skipped`: לא מצוירים.
  - זמן תפוס (`busy`): ‏`surface` עם טקסט אפור; הכותרת היא שם האירוע (`UserText`) או `t.calendar.busy` כשאין שם.
- קו "עכשיו", רק כשהיום הנבחר הוא היום: מתחיל 38 מהצד של התוויות, נקודה שחורה של 12 וקו שחור של 2, ‏`role="img"`, ‏`aria-label={t.calendar.now(שעה)}`. ‏`useMinute()` מרענן פעם בדקה ובחזרה לעמוד.
- יום בלי פריטים: במקום הציר, ‏`t.calendar.empty` ב-`text-wn-lead` אפור.
- טעינה, שגיאה ובלי רשת: כמו ב-Task 7 (`t.common.loading` ‏`sr-only` עם הכותרת והרצועה; ‏`loadError` ו-`retry`; ‏`StatusLine` עם `data-offline-notice`).
- כש-`?view=list`: במשימה הזאת מצויר רק ה-`CalendarHeader` ו-`h1` ‏`t.week.title`; הרשימה נבנית ב-Task 13.
- route זמני: ‏`{ path: CALENDAR_PATH, Component: CalendarPage }` תחת `DailyFrame`.

**בדיקות שנכתבות קודם**
- `dayGeometry.test.ts`: הערכים של הקנבס (בלוק ב-16:00 באורך 45 דקות כשהשעה הראשונה 12: ‏`top = 217`, ‏`height = 38`; בלוק של חצי שעה: `height = 24`, בלי שורה שנייה); יום שמתחיל ב-07:00; יום שנגמר ב-23:30; לפחות עשר שורות.
- `CalendarPage.test.tsx`: הכותרת של היום; שבעה כפתורי יום, הנבחר `aria-pressed`; לחיצה על יום מחליפה כותרת וכתובת; ארבעת מצבי הבלוק עם ה-`aria-label` שלהם; זמן תפוס בלי שם; קו "עכשיו" רק היום; יום ריק; בעברית (כותרת עברית, אותיות ימים עבריות, שעות משמאל לימין); המתג מחליף ל-`?view=list`; axe בשתי השפות.

**צילומים:** `next-calendar-en`, `next-calendar-he`, `next-calendar-empty-en`, `next-calendar-loading`, `next-calendar-error`, `next-calendar-offline`. (בפועל השמות הם `calendar-*`, ונוספו אחרי הסקירות: `calendar-missed-en`, `calendar-offline-unsaved` (בלי שבוע שמור), `calendar-other-day-en` (יום אחר נבחר), `calendar-evening-en` ו-`calendar-evening-he` (20:10, עם בלוק של 20 דקות). הרשימה המלאה: `web/shots/README.md`.) הנתונים: זמן תפוס 12:00 עד 14:00, שלושה בלוקים ב-16:00, 17:15 ו-20:00, ובלוק `done` ב-09:00.

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run shots -- --filter next-calendar`.

**קריטריוני קבלה:** `next-calendar-en` תואם ל-`Calendar.dc.html` במבנה ובמידות; שם עברי ארוך נחתך עם שלוש נקודות בצד הנכון בשתי השפות; יעדי לחיצה 44 ומעלה; axe נקי.

---

### Task 13: רשימת שבוע

**מודל:** `sonnet`. רשימה פשוטה מעל נתון קיים, לפי דפוס שכבר נבנה ב-Task 12.

**מטרה:** `Week.dc.html`: מה מתוכנן בשבעת הימים הקרובים, מקובץ לפי יום.

**קבצים:** חדשים: `web/src/daily/WeekList.tsx`, `WeekList.test.tsx`. שינוי: `CalendarPage.tsx`, `CalendarPage.test.tsx`, `web/shots/scenes.ts`, `web/shots/app/server/next.ts` (‏`GET /plan` עם טווח).

**נתונים:** `usePlan(days[0], days[6])`: טווח של 7 ימים מהיום לפי אזור הזמן של הפרופיל, אותו `sevenDays(today)` שהרשימה מציירת (בלי טווח השרת מתחיל ב-`study_date`, שנשאר "אתמול" מחצות עד שעת ההשכמה). מוצגים בלוקים `planned` בלבד, לפי `study_date` ואז `starts_at`.

**מבנה** (בתוך `CalendarPage` כש-`?view=list`; רווח המסך 24)
- `h1`: ‏`font-wn-display text-wn-title-sm font-semibold tracking-wn-title px-1` ‏(44), ‏`t.week.title`.
- רשימה, `flex flex-col px-1`, רווח 22 בין ימים. לכל אחד משבעת הימים `section` עם רווח 10:
  - כותרת היום כ-`h2` בתוך `Label` אפור: היום הוא `t.week.today(יום)`, השאר `יום` בלבד, כש"יום" הוא שם יום קצר ומספר (`Intl` עם `weekday: 'short'` ו-`day: 'numeric'`).
  - לכל בלוק שורה, `flex items-center gap-3.5 min-h-11`: סימן של 12 (`rounded-full shrink-0`); עמודה `min-w-0 flex-1` עם הכותרת (`UserText`) ב-`text-wn-lead-sm font-semibold` ושם המבחן (`UserText`) ב-`text-wn-small` אפור; ובצד הרחוק `t.common.duration(minutes)` ב-`text-wn-small font-medium` אפור, ‏`whitespace-nowrap`.
  - הסימן: ה"בא" (לפי `useNext`) מלא ליים עם מסגרת שחורה של 2; השאר מסגרת של 2 ב-`wn-faint`.
  - יום בלי בלוקים: שורה אחת עם סימן רגיל ו-`t.week.rest` כטקסט (לא תוכן משתמש).
- הרשימה היא `ul` לכל יום; הסימן `aria-hidden`; ב-`li` של ה"בא" יש `span` ‏`sr-only` עם `t.calendar.state.next`.
- טעינה, שגיאה ובלי רשת: כמו ב-Task 12.

**בדיקות שנכתבות קודם** (`WeekList.test.tsx`): שבעה ימים בסדר, הראשון "Today · …"; בלוקים `done` לא מוצגים; יום ריק מציג "Rest. Nothing planned."; ה"בא" מסומן; בעברית; axe בשתי השפות. ב-`CalendarPage.test.tsx`: המתג חוזר מ-`list` ל-`day`.

**צילומים:** `next-week-en`, `next-week-he` (route ‏`/next/calendar`, ‏`path` עם `?view=list`), ו-`next-week-offline`.

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run shots -- --filter next-week`.

**קריטריוני קבלה:** `next-week-en` תואם ל-`Week.dc.html`; כותרת ארוכה נשברת לשורות בלי לדחוף את המשך; axe נקי.

---

### Task 14: `?lang=`, ונעילת המסכים הישנים לאנגלית

**מודל:** `sonnet`. שני שינויים קטנים ומוגדרים בשכבת השפה.

**מטרה:** דרך לעבור לעברית לפני שמסך השפה קיים, ושהמסכים הישנים שנשארו לא ייראו הפוכים בעברית.

**קבצים:** `web/src/i18n/LangParam.tsx` ו-`LangParam.test.tsx` (חדשים), `web/src/i18n/LocaleProvider.tsx`, `LocaleProvider.test.tsx`, `web/src/i18n/LegacyEnglish.tsx` ו-`LegacyEnglish.test.tsx` (חדשים), `web/src/app/AppProviders.tsx`, `web/src/app/AppShell.tsx`, `web/src/pages/LoginPage.tsx`, `LegalPage.tsx`, `NotFoundPage.tsx`, `AuthCallbackPage.tsx`, `web/src/settings/GoodbyePage.tsx`

**`LangParam`**
- רכיב בלי ציור, בתוך הראוטר (ב-route השורש שב-`routes.tsx`, לצד ה-`ErrorBoundary`; אם זה דורש שינוי ב-`routes.tsx`, הוא חלק מהמשימה).
- כשבכתובת יש `lang=he` או `lang=en`: קורא ל-`useChangeLocale()` פעם אחת, ומסיר את הפרמטר מהכתובת ב-`replace` (שאר הפרמטרים נשארים). ערך אחר: מסיר בלי לשנות שפה.
- משתמש מחובר: השפה נשמרת גם בפרופיל (`useChangeLocale` כבר עושה את זה), ולכן מגיעה גם לאפליקציה המותקנת בטלפון ב-`/me` הבא.

**`LegacyEnglish`**
- `LocaleProvider` מקבל מונה פנימי של "מסכים ישנים מורכבים". כשהוא גדול מאפס, ‏`<html>` מקבל `lang="en"` ו-`dir="ltr"`, ו-`AriaLocale` (ב-`AppProviders.tsx`) מעביר `en-IL`. ‏`locale`, ‏`choice` ו-`useT()` שב-context **לא משתנים**, כך ש-`LocaleSync` לא רואה הבדל ולא שולח PATCH.
- `<LegacyEnglish>{children}</LegacyEnglish>`: מעלה את המונה ב-`useLayoutEffect` ומוריד בניקוי.
- עוטף את: התוכן של `AppShell` (כל המסכים הישנים המחוברים), ואת חמשת העמודים הישנים שמחוץ לו (כניסה, תנאים ופרטיות, 404, חזרה מ-Google, פרידה).

**בדיקות שנכתבות קודם**
- `LangParam.test.tsx`: ‏`?lang=he` מחליף ל-`he`, שומר ב-`localStorage` (`whatsnext.locale`), ומסיר את הפרמטר; ‏`?lang=xx` רק מסיר; פרמטרים אחרים נשמרים; משתמש מחובר שולח `PATCH /me` עם `{ locale: 'he' }` פעם אחת.
- `LegacyEnglish.test.tsx`: עם שפה `he`, בזמן שהרכיב מורכב `<html>` הוא `lang="en" dir="ltr"`, ואחרי הסרה חוזר ל-`he` ו-`rtl`; ‏`useAppLocale().locale` נשאר `he` לאורך כל הזמן; שני רכיבים מקוננים ואחד שיורד: עדיין אנגלית.
- `LocaleSync.test.tsx`: בזמן `LegacyEnglish` לא יוצא שום `PATCH /me`.

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run shots -- --filter exams` (מסך ישן, לוודא שלא השתנה).

**קריטריוני קבלה:** scene חדש `exams-data-he-profile` (מסך המבחנים הישן עם `storage: { 'whatsnext.locale': 'he' }` ו-`data: ['he']`) זהה פיקסל בפיקסל ל-`exams-data`; המסכים החדשים בעברית לא הושפעו.

---

### Task 15: החלפת ה-routes

**מודל:** `opus`. עץ ה-routes, ה-gate והזרימה של משתמש חדש; טעות כאן נועלת משתמשים בחוץ.

**מטרה:** המסכים החדשים הופכים לבית של האפליקציה. הישנים של היומיום כבר לא נגישים (הקוד שלהם נמחק ב-Task 16).

**קבצים:** `web/src/daily/paths.ts`, `web/src/app/routes.tsx`, `routes.test.tsx`, `web/src/app/OnboardingGate.tsx`, `OnboardingGate.test.tsx`, `web/src/app/AppShell.tsx`, `AppShell.test.tsx`, `web/src/app/legacyRedirects.tsx`, `web/src/onboarding/BuildingStep.tsx`, `BuildingStep.test.tsx`, `web/src/onboarding/flow.test.tsx`, `web/shots/scenes.ts`, `web/shots/scenes.test.ts`, `web/shots/app/server/*.ts`

**כתובות** (`daily/paths.ts`): ‏`NEXT_PATH = '/'`, ‏`FOCUS_PATH = '/focus'`, ‏`CALENDAR_PATH = '/calendar'`.

**עץ ה-routes אחרי המשימה**
```
RequireAuth
  OnboardingGate                    ← קורא useMe(): התנאי של LocaleSync
    DailyFrame                      ← חדש
      /                             NextPage
      /focus/:blockId               FocusPage (daily)
      /calendar                     CalendarPage (daily)
    AppShell (ישן, מקוצץ)
      /exams, /exams/:examId
      /settings, /settings/delete-account
      /onboarding/*
    /today     → /
    /week      → /calendar?view=list
    /progress  → /
```
- `OnboardingGate` עולה מעל שתי המסגרות (היום `AppShell` מעליו). ‏`TimezoneSync` ו-`PushSync` נשארים בכל מסגרת בנפרד.
- `OnboardingGate`:
  - כל `CALENDAR_PATH` הישן הופך ל-`NEXT_PATH`.
  - הענפים של מצב ההכנה (`building`, `waiting`, ‏`useBuildingJob`, ‏`useFinishWhileBuilding`) יורדים. משתמש בלי תוכנית הולך לפתיחה, או למסך הבנייה של העבודה שנזכרה, כמו היום.
  - בזמן שה-`me` נטען: מסך ריק ברקע `bg-wn-bg` עם `h1` ‏`sr-only` ‏(`t.common.loading`). בשגיאה: ‏`t.common.loadError` ו-`SecondaryButton` ‏`t.common.retry` בתוך `Surface tone="bg"`. ה-gate מפסיק לייבא `ui/states` ו-`en`.
- `BuildingStep`: ה-effect שמעביר ליומן כשמגיעה טיוטה (`markMoved` ו-`navigate(CALENDAR_PATH)`) נמחק; הסטודנט נשאר במסך הבנייה עד שהעבודה מסתיימת. ‏`toToday` מנווט ל-`/`. הייבוא מ-`calendar/calendarState` יורד.
- `AppShell`: ‏`DESTINATIONS` הופך לשניים: ‏`/` עם `en.shell.next` (מפתח חדש ב-`en.ts` הישן: ‏`'Next'`) ו-`/exams`. היעדים `calendar` ו-`progress` יורדים. התנאי הזמני של `/next` מ-Task 7 וה-`focusRoute` יורדים (שני המסכים כבר לא בתוכו). שאר המעטפת לא משתנה במשימה הזאת.
- `legacyRedirects.tsx`: שלוש ההפניות שלמעלה. `/today` חייב להישאר: הוא `start_url` של האפליקציה המותקנת (`pwa/manifest.ts`) והיעד של ההתראות (`REMINDER_URL` בשרת).
- ב-`routes.tsx` ה-routes הישנים של `/calendar`, ‏`/focus/:blockId` ו-`/progress` יורדים, יחד עם הייבוא של `CalendarPage`, ‏`FocusPage` ו-`ProgressPage` הישנים.

**צילומים**
- ה-scenes של `/next…` עוברים לכתובות הסופיות, וה-id שלהם מאבד את הקידומת `next-` רק איפה שאין התנגשות: ‏`next-*` (המסך הראשי) נשארים, ‏`next-focus-*` הופכים ל-`focus-*`, ‏`next-done-*` ל-`done-*`, ‏`next-calendar-*` ל-`calendar-*`, ‏`next-week-*` ל-`week-*`.
- ה-scenes הישנים של `/calendar`, ‏`/focus/:blockId` ו-`/progress` נמחקים, ואיתם `calendarScene`, ‏`focusScene`, ‏`CELEBRATED`, ‏`TALL_CELEBRATED` והקבועים שרק הם קראו; ‏`shots/app/server/calendar.ts` ו-`progress.ts` נמחקים אם אף scene שנשאר לא צריך אותם (מסכי המבחן והפתיחה קוראים `GET /plan` ו-`GET /today`: מה שהם צריכים עובר ל-`next.ts` או נשאר).
- `REQUIRED_STATES`: ‏`'/'`: ‏`data, empty, loading, error, offline` (‏`empty` הוא `next-day-done-en`); ‏`'/focus/:blockId'`: ‏`data, loading, error, offline`; ‏`'/calendar'`: ‏`data, empty, loading, error, offline`; ‏`'/progress'` יורד.
- `SKIPPED` ב-`scenes.test.ts`: ‏`'/'` יורד (הוא מסך עכשיו); ‏`'/progress': 'redirect'` נוסף.
- ה-acts שרק ה-scenes שנמחקו קראו נמחקים מ-`shots/run/acts.ts`.

**בדיקות שנכתבות קודם**
- `routes.test.tsx`: ‏`/` מציג את המסך הראשי החדש; ‏`/calendar` את היומן החדש; ‏`/today`, ‏`/week` ו-`/progress` מפנים; ‏`/exams` ו-`/settings` עדיין בתוך המעטפת הישנה.
- `OnboardingGate.test.tsx`: משתמש בלי תוכנית שפותח `/`, ‏`/calendar` או `/focus/x` מגיע ל-`/onboarding/exams`; משתמש עם תוכנית שפותח `/onboarding/exams` מגיע ל-`/`; עבודה זכורה מחזירה למסך הבנייה; מצב טעינה ושגיאה בשתי השפות; `useMe` נקרא מתחת לכל route מחובר (בדיקה שעוברת על `routes` ומוודאת שכל route תחת `RequireAuth` הוא צאצא של `OnboardingGate`).
- `BuildingStep.test.tsx` ו-`flow.test.tsx`: טיוטה בזמן ריצה לא מנווטת; בסיום, הכפתור מוביל ל-`/`.
- `AppShell.test.tsx`: שני יעדים בניווט, והראשון מוביל ל-`/`.
- `LocaleSync`: בדיקת שילוב אחת: משתמש עם `locale: 'he'` בפרופיל שפותח `/` רואה את המסך בעברית בלי שום פעולה.

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run shots`.

**קריטריוני קבלה:** `npm run shots` המלא עובר; משתמש חדש עובר בבדיקה מהכניסה, דרך הפתיחה הישנה ומסך הבנייה, אל `/` החדש; אף route לא מייבא מ-`calendar/`, `session/` או `progress/`; ‏`grep -rn "'/next" web/src web/shots` לא מחזיר נתיב זמני.

---

### Task 16: מחיקת מסכי היומיום הישנים, הגיימיפיקציה, הגן וה-companion

**מודל:** `opus`. מחיקה רחבה עם הרבה תלויות צולבות; צריך לפרום בלי לשבור את המסכים שנשארו.

**מטרה:** הקוד שאף route כבר לא מגיע אליו יוצא מהריפו.

**נמחק כולו (תיקיות ב-`web/src/`):** `calendar/`, `today/`, `session/`, `celebrate/`, `garden/`, `companion/`, `progress/`.

**נמחק (קבצים, עם הבדיקות שלהם):**
- `app/`: ‏`ProgressChip.tsx`, `ShellToolbar.tsx`, `shellFrame.ts`
- `board/`: ‏`MoveDialog.tsx`, `PlanReport.tsx`, `actions.ts`, `actionsFor.ts`, `blockControls.ts`, `blockName.ts`, `focus.ts`, `move.ts`, `offerReplan.ts`, `progressText.ts`, `review.ts`, `xpEvents.ts`
- `ui/`: ‏`ActionCard.tsx`, `Badge.tsx`, `BlockCheck.tsx`, `OptionGrid.tsx`, `ProgressRing.tsx`
- `dev/`: ‏`ComponentsPage.tsx` וכל `*Sections.tsx`, ‏`Section.tsx`, ‏`devText.ts`, ‏`archieText.ts` (עמוד הרכיבים הישן `/dev/components`, וה-route שלו ב-`routes.tsx`). נשארים: ‏`GalleryPage.tsx`, ‏`sampleContent.ts`.
- `i18n/`: ‏`enCalendarArchi.ts`, `enCalendarCodes.ts`, `enCalendarGrid.ts`, `enCalendarPage.ts`, `enCalendarSheets.ts`, `enCalendarSide.ts`, `enCompanion.ts`, `enFocus.ts`, `enGarden.ts`, עם הבדיקות `enCalendar.test.ts`, `enCompanion.test.ts`, `enFocus.test.ts`, `enGarden.test.ts`, והשורות שמצרפות אותם ב-`en.ts`.

הרשימה חושבה מגרף הייבואים. לפני מחיקת כל קובץ שמחוץ לתיקיות: לוודא ב-`grep` שאין לו קורא שנשאר. קובץ שיש לו קורא נשאר, ומדווחים עליו.

**פרימה במסכים שנשארו** (אלה הייבואים שנשברים):
- `app/AppShell.tsx`: יורדים `useCelebrationInbox`, ‏`useBloomListener`, ‏`ArchiCompanion`, ‏`hasAnchor`, ‏`useArchiShownInContent`, ‏`ProgressChip`, ‏`ShellFrameRequest`, ‏`ShellToolbarSlot`, והמצבים `frame`, `bare`, `toolbar`. ‏`PendingDoneSync` מיובא מ-`daily/`. הריפוד התחתון שנשמר ל"עוגן של Archi" (`--spacing-anchor-clear`) מוחלף בריפוד הרגיל של הסרגל התחתון.
- `auth/AuthProvider.tsx`: הקריאה ל-`celebrate/inbox` (ניקוי ביציאה) יורדת.
- `exam/ClosureCard.tsx`: יורדים `useProgress`, ‏`ArchiSays` ו-`BloomSlot`; הכרטיס נשאר עם הטקסט והכפתורים שלו.
- `exam/ExamPage.tsx`, `exam/ExamsPage.tsx`, `ui/states.tsx`: ‏`ErrorFigure` ו-`useArchiInContent` יורדים; מצב שגיאה מציג את הטקסט והכפתור בלי דמות.
- `closure/MoedBSheet.tsx`: ‏`BloomSlot` יורד.
- `onboarding/BuildingStep.tsx`, `onboarding/buildingMode.ts`: ‏`progressKey` והטיפול ב-`first_plan_xp` יורדים. מה שנשאר ב-`buildingMode.ts` בלי קורא נמחק.
- `offline/asOf.ts`: ‏`shortDate` מ-`calendar/days` מוחלף ב-`formatDay` של `board/time.ts`.
- `offline/snapshot.ts`: ‏`'progress'` יורד מ-`BOARD_PARTS`.
- `test/boardFixtures.tsx` ושאר ה-fixtures: מה שרק הבדיקות שנמחקו קראו, נמחק.

**לא נוגעים במשימה הזאת:** `archie/`, `theme/`, ‏`ui/ArchiLead.tsx`, ‏`app/Logo.tsx`, ‏`en.ts` מעבר לשורות הצירוף (Tasks 17 עד 19).

**בדיקות שנכתבות קודם**
- ב-`web/src/test/sourceGuards.test.ts`: התיקיות `calendar`, `today`, `session`, `celebrate`, `garden`, `companion`, `progress` לא קיימות ב-`web/src`, ואין ייבוא שמתחיל באחת מהן.
- `AppShell.test.tsx`: אין chip של התקדמות ואין עוגן של Archi; הניווט, תפריט הפרופיל והקישור "דלג לתוכן" עובדים.
- הבדיקות של `ClosureCard`, `ExamPage`, `ExamsPage`, `MoedBSheet` ו-`states` מתעדכנות: בלי דמות ובלי פריחה, אותו טקסט ואותן פעולות.
- `snapshot.test.ts`: ‏`progress` לא נשמר.

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run shots`.

**קריטריוני קבלה:** כל חמש הפקודות עוברות; ‏`GET /progress` לא נקרא מאף מקום ב-`web/src`; מסכי המבחן, הסגירה, מועד ב', ההגדרות והפתיחה מצולמים בלי שגיאות; גודל ה-build ירד (מדווחים את המספר לפני ואחרי).

---

### Task 17: מחיקת הדמות מהמסכים שנשארו

**מודל:** `sonnet`. הסרה מכנית של רכיב אחד מכעשרה מסכים, עם עדכון בדיקות.

**מטרה:** אין Archi בשום מקום שמשתמש רואה או שומע (סעיף 5.9 במסמך התכנון).

**נמחק:** `web/src/archie/` (כולה), `web/src/assets/archie/` (כולה), `web/src/ui/ArchiLead.tsx`, `web/src/ui/s34lead.test.tsx`, `web/src/ui/icons/archi.tsx` (אם אין לו קורא שנשאר), והמפתחות `en.archie.*` ב-`en.ts`.

**שינוי**
- `app/Logo.tsx`: הדמות יורדת; הלוגו הוא `Wordmark` מ-`wn/` בתוך הקישור הקיים.
- `pages/LoginPage.tsx`, `pages/NotFoundPage.tsx`, `settings/GoodbyePage.tsx`, `exam/ExamsPage.tsx`, `closure/MoedBSheet.tsx`, `onboarding/OnboardingLayout.tsx`, `onboarding/BuildingStep.tsx`: האיור יורד; הכותרת, הטקסט והכפתורים נשארים במקומם. ב-`OnboardingLayout` ה-props ‏`mood` ו-`entrance` יורדים מהחתימה ומכל מי שמעביר אותם.
- כל מי שקרא ל-`ArchiLead`: מציג את אותה כותרת ואותו טקסט בלי האיור.
- `web/src/test/motionGuards.test.ts`: הייבוא מ-`archie/moods` והבדיקות שנשענות עליו יורדים; הבדיקה של רשימת ה-dependencies נשארת.
- שמות בדיקות ונתוני דמה שמצטטים את המשפט הישן של הדמות: ‏`onboarding/ExamsStep.test.tsx` (בסביבת שורה 195), ‏`onboarding/OnboardingLayout.test.tsx` (שורה 12).
- `web/vite.config.ts`, `web/shots/`: כל התייחסות ל-`assets/archie` או לדמות.

**בדיקות שנכתבות קודם**
- `sourceGuards.test.ts`: אין `web/src/archie`, אין `web/src/assets/archie`, אין ייבוא מהן, ואין המילה `Archi` באף מחרוזת של `en*.ts`. הבדיקות `THIRD_PERSON` ו-`I'm Archi` מוחלפות בבדיקה הזאת.
- `Logo` מציג `whatsnext` באותיות קטנות.
- לכל מסך ששונה: הבדיקה הקיימת עוברת בלי `img` של הדמות.

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run shots`.

**קריטריוני קבלה:** `grep -rni "archi" web/src --include="*.ts" --include="*.tsx" --include="*.css"` מחזיר רק מזהים פנימיים מותרים (`archi.pendingDone.`, ושמות מפתחות אחסון ישנים אחרים שמתועדים בהערה) והערות היסטוריות; בצילומי הפתיחה והכניסה אין איור.

---

### Task 18: מחיקת מצב ערב

**מודל:** `sonnet`. הסרה של תכונה מוגדרת, כולל מכונת הצילום.

**מטרה:** ערכת צבעים אחת. אין `data-theme`, אין בחירת מראה.

**נמחק:** `web/src/theme/` (כולה), `web/src/settings/AppearanceSection.tsx` והבדיקה שלה.

**שינוי**
- `web/src/app/AppProviders.tsx`: ‏`ThemeProvider` יורד.
- `web/src/settings/SettingsPage.tsx`: סעיף המראה יורד, עם המפתחות שלו ב-`enSettingsScreen.ts` או ב-`en.ts`.
- `web/index.html`, `web/shots/index.html`: ה-script של אתחול הערכה (`%THEME_BOOT%`) וההערות עליו יורדים. ‏`theme-color` נשאר `#C8F250` בשניהם.
- `web/vite.config.ts`, `web/shots/vite.config.ts`: ‏`fillThemeBoot` והייבוא שלו יורדים. ‏`web/src/pwa/headers.ts` מחשב את ה-hash של ה-CSP מה-scripts שבעמוד, ולכן מתעדכן לבד; הבדיקות `headers.test.ts` ו-`headersDist.test.ts` מתעדכנות למספר ה-scripts החדש.
- `web/src/index.css`: כל בלוק של `:root[data-theme='dusk']` ושל `data-theme-switching` יורד, עם ההערות עליהם. הטוקנים של היום לא משתנים.
- `web/src/theme.test.ts` (בשורש `src`): הבדיקות של ערכי הערב יורדות; הבדיקות של ערכי היום נשארות.
- `dusk:` כ-variant (שלושה קבצים) יורד.
- מכונת הצילום: ‏`Theme` הוא `'day'` בלבד, ‏`THEMES = ['day']`, הדגל `--theme` יורד מ-`shots/run/args.ts` (ומ-`USAGE`), והאחסון `archi.theme` לא נכתב. מבנה תיקיות הפלט (`day/…`) נשאר, כדי לא לשבור את הדוח. ‏`web/shots/README.md` מתעדכן.
- מפתח האחסון הישן `archi.theme` לא נמחק ממכשירים; הוא פשוט לא נקרא.

**בדיקות שנכתבות קודם**
- `sourceGuards.test.ts`: אין `web/src/theme`, אין `data-theme` ואין `dusk` ב-`web/src` וב-`web/index.html`.
- `args.test.ts`: ‏`--theme` הוא אפשרות לא מוכרת.
- `SettingsPage.test.tsx`: אין סעיף מראה; שאר הסעיפים במקומם.
- `colorGuards.test.ts`: מתעדכן לערכה אחת.

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build && npm run preview` (בדיקה ידנית אחת: העמוד עולה בלי שגיאת CSP בקונסול), `npm run shots`.

**קריטריוני קבלה:** מספר הצילומים בדוח ירד בחצי בערך (ערכה אחת); אין שגיאת קונסול; ‏`dist/_headers` מחזיק hash לכל script שנשאר ב-`index.html`.

---

### Task 19: ניקוי `en*.ts`, ה-guards וההערות

**מודל:** `sonnet`. ניקוי מפתחות שאין להם קורא, לפי בדיקה מכנית.

**מטרה:** במילון הישן נשאר רק מה שהמסכים שנשארו קוראים, וההערות לא מפנות למסמכים שנמחקו.

**קבצים:** `web/src/i18n/en.ts` ושאר `en*.ts` שנשארו, הבדיקות שלהם, `web/src/test/sourceGuards.test.ts`, `web/src/i18n/codes.ts`, `web/shots/run/checks.ts`, ו-`web/src/closure/sheetParts.ts`

**שינוי**
- לכל מפתח עליון וסעיף ב-`en` (למשל `en.board`, ‏`en.calendar`, ‏`en.focus`, ‏`en.progress`, ‏`en.garden`, ‏`en.celebrate`, ‏`en.review`): אם אין לו קורא ב-`web/src` או ב-`web/shots` מחוץ לבדיקות של המילון עצמו, הוא נמחק יחד עם הבדיקות שלו. מפתח שיש לו קורא נשאר.
- `i18n/codes.ts`: קודים שרק המסכים שנמחקו הציגו יורדים, אם אין להם קורא.
- `sourceGuards.test.ts`: הערת הפתיחה מתארת את WhatsNext; ‏`SHARED_WE` מאבד את השורות של קבצים שנמחקו; ה-guard של הקול הישן קורא רק את קובצי `en*.ts` שנשארו.
- `i18n/en.test.ts`: ההפניות ל-`archi-voice.md` יורדות.
- `closure/sheetParts.ts` (שורה 28): ההפניה ל-`archi-voice.md` יורדת.
- `shots/run/checks.ts`: שלוש ההערות שמפנות ל"design-language section 12" (שורות 10, 29, 102) מתוקנות: החריגים של יעד מגע ושל סולם הכתב מתועדים בקובץ עצמו.
- הערות "all-screens mockup" ב-`index.css`, `ui/styles.ts`, `ui/TileList.tsx`, `ui/InkButton.tsx`, `ui/fieldLook.test.tsx`, `theme.test.ts`: מוחלפות ב"the old design (until W08)". ההדמיה הישנה נמחקה ב-W01.

**בדיקות שנכתבות קודם**
- בדיקה חדשה ב-`sourceGuards.test.ts`: אף קובץ ב-`web/src` או ב-`web/shots` לא מזכיר `archi-voice.md`, ‏`all-screens mockup` או `section 12`.
- `en.test.ts` ושאר בדיקות המילון עוברות אחרי המחיקה.

**פקודות:** מ-`web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run shots`.

**קריטריוני קבלה:** `npm run typecheck` נקי (מפתח שנמחק בטעות נתפס שם); מדווחים כמה שורות ירדו מ-`en*.ts`.

---

### Task 20: מסמכים ושער הסיום

**מודל:** `sonnet`. עדכון מסמכים לפי מה שנבנה, והרצה של כל הבדיקות.

**מטרה:** המסמכים מתארים את הקוד, והשער של W04 נבדק.

**קבצים:** `docs/design/design-language.md`, `docs/spec/2026-10-19-studyflow-v2-design.md`, `docs/README.md`, `web/shots/README.md`. לא נוגעים ב-`CLAUDE.md` (ראה הסעיף הבא).

**שינוי**
- `design-language.md`:
  - פסקת הפתיחה: הטוקנים והרכיבים הישנים נשארים עד W05, W07 ו-W08 לפי המסך; מצב ערב נמחק; יש תנועה אחת (מסך הסיום), ב-`wn/motion.css`.
  - סעיף 2: שורה לצבע `#C9C9C4` ("קישוט: נקודה או טבעת, אף פעם לא טקסט").
  - סעיף 3: שלושת הגדלים החדשים (28 לכותרת במסך הביצוע, 36 לכותרת היומן, 88 לשעון של שעה ומעלה).
  - סעיף 5: היומן היומי (גובה שעה 54, צבע בלוק לפי מצב), שורת ימי השבוע, והמסגרת `daily/Screen`.
  - סעיף 7: ‏`LegacyEnglish` (המסכים הישנים תמיד באנגלית), `?lang=`, ו-`OnboardingGate` כמי שקורא `/me` מעל כל route מחובר.
- מסמך השרת, 7.7: ‏`GET /next` עם הצורה המלאה והכללים של Task 1, והשדה `tomorrow` ב-`POST /blocks/{id}/reschedule`. ב-7.9: הערה שהמסכים היומיומיים הם של `web/src/daily/` ושהפירוט הישן היסטורי.
- `docs/README.md`: התוכנית הזאת ברשימת התוכניות הפעילות.
- `web/shots/README.md`: בלי `--theme`, ורשימת ה-scenes של המסכים החדשים.

**שער הסיום (מריצים ומדווחים תוצאה לכל שורה)**
1. `api/`: ארבע הפקודות שב-Global Constraints.
2. `web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.
3. `web/`: `SHOTS_STRICT=1 npm run shots`, ואז `npm run shots -- --keys` ו-`npm run shots -- --zoom`. כל ממצא חדש במסכים של `daily/` מתוקן או מקבל חריג מנומק ב-scene.
4. בדיקה בעין של הצילומים ב-390, באנגלית ובעברית, מול הקנבס: המסך הראשי, פספוס, ביצוע, סיום, יומן יומי, רשימת שבוע.
5. `grep` אחרון: אין ייבוא מ-`daily/` אל מחוץ לרשימה המותרת; אין עברית מחוץ ל-`he.ts`, לבדיקות ולתוכן הדמה; אין `'/next` כנתיב.
6. רשימה למנהל לבדיקה בטלפון (אי אפשר לבדוק אותה אוטומטית): להתחיל משימה, לנעול את הטלפון לשתי דקות ולראות שהשעון נכון; "בוצע" במצב טיסה ואז חזרה לרשת; "לא עכשיו"; פספוס עם "להזיז" ועם "מחר"; היומן והרשימה; הכול שוב אחרי `/?lang=he`.

**קריטריוני קבלה:** כל הפקודות עוברות; המסמכים לא מזכירים קובץ או פקודה שנמחקו; הדוח מפרט מה לא נבדק ולמה.

---

## עדכון `CLAUDE.md` (המנהל, באישור אייל; לא חלק מאף משימה)

אחרי המיזוג `CLAUDE.md` סותר את הקוד בשלושה מקומות. הנוסח המוצע:

- **שפת המוצר** (סוף הפסקה): במקום "`web/src/i18n/en*.ts` שייך למסכים הישנים ונמחק ב-W04": "‏`web/src/i18n/en*.ts` שייך למסכים הישנים שנשארו (פתיחה, מבחן, הגדרות), תמיד באנגלית (`LegacyEnglish`), ונמחק עם כל מסך ב-W05, W07 ו-W08."
- **הקוד של Archi עד W04** מוחלף ב: "**הקוד הישן שנשאר:** מסכי הפתיחה, המבחן, הסגירה וההגדרות עדיין בנויים מ-`web/src/ui/*.tsx` ומהטוקנים הישנים ב-`web/src/index.css`, ונמחקים ב-scope שמחליף כל אחד מהם. לא בונים עליהם. מסך חדש נבנה רק מ-`web/src/wn/`, והמסכים היומיומיים נמצאים ב-`web/src/daily/`. הגיימיפיקציה נשארה בשרת בלבד (`xp_events` משמשת את המתכנן)."
- **טבלת הפקודות של `web/`**: בשורת `npm run shots` יורד `--theme`. נוספת שורה: "מעבר שפה לבדיקה | לפתוח `/?lang=he` או `/?lang=en`".

## הערות למנהל

- אין מיגרציה ב-W04. עדיין צריך לבדוק אילו מ-0021 עד 0023 כבר רצו על dev ועל prod (הועבר מ-W03).
- סדר הפריסה: ה-API לפני ה-web. המסך הראשי החדש קורא `GET /next`, שלא קיים בשרת הישן.
- פריטים שהועברו ולא טופלו כאן, בכוונה: המרווח של 20 פיקסלים בכרטיס הכחול (הכרטיס הכחול נבנה ב-W07); היפוך `rtl:` בתוך אי LTR ו-`SegmentedToggle` שלא אוכף משטח (אף מסך של W04 לא נתקל בהם: המתג יושב על רקע, ואין חץ בתוך אי LTR); הסולם המאוחד ב-`checks.ts` שמסתיר גדלים במסכים הישנים (נשאר כל עוד הם קיימים).
