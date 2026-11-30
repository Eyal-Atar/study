# S56: ההחלטות של אייל מ-29.11 (מול הצילומים של S33, S38, S40–S45b) — תוכנית

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. המנהל (השיחה הראשית) מריץ מפתח אחד לכל Task, לפי הסדר, ואחריו סוקר. git רץ רק בשיחה הראשית.

**מטרה:** שבעה סעיפים שאייל החליט עליהם ב-29.11.2026 אחרי שראה את הצילומים (התקציר: `.superpowers/s56-scope-brief.md`). הנוסח שלו הוא המחייב, ומועתק כאן:

1. **סקירת הבוקר נפתחת לבד (S40):** בטלפון, בכניסה הראשונה של היום, ורק כשיש בלוק שעבר בלי סימון.
2. **כרטיס Pro נעול** בתפריט של Archi (מספר ש-Pro מגיע, בלי תשלום). דמות צפה אחת בלבד.
3. **S42/S43:** "Start" גם מכרטיס Up next; "I have free time now" פותח ישר את המיקוד על הבלוק הראשון; Auto של מצב הערב לפי המצב הכהה של המכשיר ולא לפי השעון; עמודות planned בהירות יותר בערב. (נשאר: בלי Done אוטומטי בסוף הזמן, והמראה של מצב הערב.)
4. **S33:** ספל תה ב-14 הימים ביום שלא היה בו לימוד מתוכנן, וכותרת ממורכזת בגיליונות החגיגה בלבד.
5. **S38:** לא נלחמים על offline. היומן השמור בלי גבול 7 ימים (נמחק רק ביציאה מהחשבון), וחריג אחד: Done במסך המיקוד עובד בלי רשת ונשלח כשהיא חוזרת.
6. **S32/S34:** Back משלב 4 של האונבורדינג צריך לשמור מה שהוקלד.
7. **S45b:** כפתור בארכיון שפותח מבחן ל-retake אחרי חלון ה-Undo; השאלה (סגירת מבחן) עולה שעתיים אחרי שעת המבחן, ובלי שעה ידועה (עד S48) מ-19:00.

**גישה בקצרה:** כמעט הכול בצד הדפדפן. בשרת משתנה כלל אחד (מבחן `done` במועד א' מקבל `moed_b`), בשני קבצים ש-S47 לא נוגע בהם, בלי מיגרציה. "שעתיים אחרי שעת המבחן" לא נכתב בקוד עכשיו, כי עוד אין שעת מבחן (היא `exams.start_time` של S48); היום ההתנהגות כבר "19:00 כשאין שעה", והכלל נרשם במסמכים כדי ש-S48 יממש אותו.

**כלים:** כמו ב-S40–S45b: ‏React 19, ‏TypeScript strict, ‏TanStack Query 5, ‏React Aria Components, ‏Vitest; ‏pytest בשרת. בלי תלויות חדשות.

**מקורות, לפי סדר הכוח:** `CLAUDE.md`; מסמך הביקורת `docs/design/2026-11-21-archi-ux-audit.md`; ‏`docs/design/archi-voice.md`; ‏`docs/design/design-language.md` (2.10, 5.8, 6א, 6ב, 6ג, 6ד); ההדמיה `docs/design/prototype/all-screens.html`; מסמך התכנון הראשי (7.9, 7.13).

---

## איך החלקים מתחברים

```mermaid
flowchart TB
  subgraph calendar["היומן (calendar/)"]
    page["CalendarPage"] -->|"BannerRequest {row:'review', focus:false}"| banner["CalendarBanner: שורת הסקירה נפתחת"]
    auto["reviewAutoOpen.ts: טלפון, פעם ביום, יש בלוק בסקירה"] --> page
    next["NextCard (Up next)"] -->|"Start now"| start["useStartFocus (session/)"]
    free["FreeTimeSheet"] -->|"POST /plan/free-time ואז הבלוק הראשון"| start
  end
  start --> focus["/focus/:blockId (FocusPage)"]
  focus -->|"Done בלי רשת"| queue["pendingDone.ts: localStorage archi.pendingDone.<uid>"]
  queue --> sync["PendingDoneSync (ב-AppShell): כשהרשת חוזרת, POST /blocks/{id}/complete"]
  snap["offline/snapshot.ts: בלי MAX_AGE"] -.->|"היומן השמור"| calendar
  theme["theme/: Auto = prefers-color-scheme: dark"] -.-> all["כל המסכים"]
  archive["ArchiveList (progress/)"] -->|"Retake: POST /exams/{id}/close {moed_b}"| server["api: closure_options(DONE, 1) = (MOED_B,)"]
  strip["DayStrip (progress/)"] -->|"GET /plan?from&to (14 הימים)"| tea["ספל תה ביום בלי בלוקים"]
```

- **למה הסקירה נפתחת דרך `BannerRequest` ולא מנגנון חדש:** ב-S40 כבר בנינו "בקשה" שהיומן מקבל פעם אחת ופותח בה שורה בפס (`CalendarBanner`, ‏`request` ו-`onRequestTaken`). פתיחה לבד היא אותה בקשה, רק בלי להעביר פוקוס; כך אין שני קודים שפותחים את אותה שורה.
- **למה ה-Done בלי רשת הוא תור משלו ולא mutation מושהה של TanStack:** ב-S38 כל כתיבה בלי רשת נכשלת מיד (`networkMode: 'always'` והשומר ב-`createAppApi`), וגם mutation מושהה חי רק בזיכרון: סגירת האפליקציה בלי קליטה הייתה מוחקת אותו. תור ב-`localStorage` שורד רענון, ושולח רק כשיש רשת וסשן.
- **למה ספל התה בא מ-`GET /plan` ולא משדה חדש ב-`GET /progress`:** `GET /plan?from&to` כבר מחזיר גם בלוקים של ימים שעברו (עד 62 ימים בטווח), כך שאין שינוי בשרת. שדה חדש ב-`/progress` היה נכון יותר לטווח ארוך, אבל הוא שינוי סכמה בשביל אייקון.
- **למה Auto עובר ל-`prefers-color-scheme`:** כך אייל ביקש; המכשיר כבר יודע מתי לעבור לכהה (לפי השקיעה או לפי בחירה), והאפליקציה מתיישרת עם שאר המכשיר במקום להחזיק שעון משלה.

---

## מה מצאתי בקוד (29.11.2026, ‏main d8aec19)

1. **Back משלב 4 כבר לא מאבד את השעות המסומנות בתוך הלשונית:** הן ב-store של המודול (`onboarding/markedHours.ts`). מה ש"לא נשמר" הוא השרת: רק "Build my plan" שולח אותן, ולכן רענון, מכשיר אחר או סגירת הלשונית אחרי Back מוחקים אותן. מסמך התכנון (שורה ~632) אומר במפורש: "Back משלב 4 לא שומר כלום". זה מה שאייל דחה. כל השאר בשלב (שעות מדויקות מהדיאלוג, צילום מערכת השעות) כבר נשמר מיד.
2. **"Up next" קיים רק בסרגל הצד של המחשב** (`calendar/NextCard.tsx`, נקרא מ-`Sidebar.tsx`). בטלפון אין כרטיס כזה; הכניסה למיקוד שם היא מגיליון הבלוק. ‏`NextCard` מציג היום Done ו-Defer בלבד.
3. **התשובה של `POST /plan/free-time` כבר כוללת את הבלוקים** (`FreeTimeResponse.blocks`, ‏`session_starts_at`, ‏`placed_task_ids`), ולכן אפשר למצוא את הבלוק הראשון בלי שינוי בשרת. ‏`useFreeTime` מרענן את הלוח ב-`onSuccess` (‏`useRefreshBoard` מחזיר `Promise`), כך ש-`mutateAsync` נפתר אחרי ש-`GET /today` חזר.
4. **Auto של הערב הוא שעון** (`theme/theme.ts`: ‏19:00–06:00, ‏`nextSwitchAt`), והוא כתוב פעמיים: ב-`resolveTheme` ובסקריפט ה-boot (`theme/themeBoot.ts`). ההגדרות (`settings/AppearanceSection.tsx`) מציגות את השעות דרך `clockOf`. מכונת הצילום של S58 מייבאת `THEME_STORAGE_KEY` מ-`theme.ts` ואת `fillThemeBoot` מ-`themeBoot.ts`, וקובעת `archi.theme` במפורש ל-`day`/`dusk`.
5. **"עמודות planned" הן העמודות של ציר הזמן במסך המבחן** (`exam/Timeline.tsx`): עמודה ב-`colour.soft` עם גבול `colour.line`. בערב `--color-exam-0-soft` הוא `#2a2d18` על משטח כהה, כמעט בלתי נראה.
6. **ה-14 ימים** (`progress/DayStrip.tsx`) יודעים רק XP לכל יום (`Progress['days']`: ‏`{date, xp}`); אין בהם "היה לימוד מתוכנן".
7. **הכותרת של `ui/Dialog`** תמיד בצד ההתחלה, עם X בצד הסוף. ‏`CelebrationSheet` מעביר כותרת ב-`font-display`.
8. **היומן השמור נמחק אחרי 7 ימים** (`offline/snapshot.ts`: ‏`MAX_AGE_MS`, נבדק ב-`restoreSnapshot`, וגם `gcTime: MAX_AGE_MS` ב-`hydrate`). הוא כבר נמחק ביציאה מהחשבון (`auth/AuthProvider.tsx`, ‏`clearSnapshot`).
9. **Done במסך המיקוד מושבת בלי רשת** (`session/FocusPage.tsx`, ‏`readOnly`), עם המשפט `en.offline.focusDone`. מסמך העיצוב 6ב אומר "אין תור כתיבות".
10. **השרת לא מאפשר לפתוח מחדש מבחן `done`:** ‏`closure_options(ExamState.DONE, …)` מחזיר `()` (`api/app/domain/closure.py`), ו-`close_exam` (`api/app/services/closures.py`) דוחה ב-`invalid_state`. ‏`GET /closures` לא מחזיר מבחנים `done`, ולכן שינוי הכלל לא משנה את מה שהגיליון מציע.
11. **השאלה של הסגירה תמיד ב-19:00** (`CLOSURE_HOUR`, ‏`closure_opens_at`), כי אין שעת מבחן. ‏S48 מוסיף `exams.start_time` (מסמך `docs/spec/2026-11-26-plan-quality-implementation.md`, סעיף 5, פריט 5).
12. **S47 לא נוגע** ב-`api/app/domain/closure.py`, ב-`api/app/services/closures.py` או ב-`api/tests/test_closure_domain.py` / `api/tests/api/test_closures.py` (בדקתי את `git diff --stat main...HEAD` בענף שלו ואת רשימת הקבצים בתוכנית שלו). הוא נוגע ב-`services/moed_b.py`, ‏`domain/moed_b.py`, ‏`services/board.py`, ‏`schemas/plan.py` ובמתכנן, ובדפדפן ב-`board/types.ts`, ‏`board/PlanReport.tsx`, ‏`calendar/BlockCard.tsx`, ‏`exam/TaskRow.tsx`, ‏`exam/types.ts`, ‏`ui/icons/kinds.tsx` ו-i18n. S56 לא נוגע באף אחד מהם חוץ מ-i18n (קבצים אחרים בתוכו).

---

## Global Constraints

- **אפס אימוג׳י**, בקוד, בטקסטים ובבדיקות. אייקון הוא רכיב מ-`web/src/ui/icons/` בלבד (גם גליף של lucide מיובא רק משם; `Lock` ו-`TeaCupIcon` כבר מיוצאים מ-`ui/icons`).
- **טקסט חדש נכתב רק ב-`web/src/i18n/`** (‏`en.ts` והקבצים שהוא מייבא: ‏`enCompanion.ts`, ‏`enOffline.ts`, ‏`enClosure.ts`, ‏`enSettingsScreen.ts`), בקול של Archi (`docs/design/archi-voice.md`): גוף ראשון, בלי סימני קריאה, נקודה בסוף משפט ובלי נקודה בכפתור ובכותרת, אנגלית בריטית, גרש מעוקל (`’`). בלי עברית ב-`web/src` חוץ מבדיקות ונתוני דמה. כלל ה-ESLint אוסר טקסט ישיר ב-JSX.
- **תוכן משתמש** (שם מבחן, משימה) דרך `ui/UserText` ב-JSX, ודרך `isolate()` (`i18n/bidi.ts`) בתוך מחרוזת.
- **המנוי נקרא רק דרך `useTier()`** (`companion/tier.ts`). אין בדיקת `localStorage['archi.tier']` מחוץ לשם.
- **הנוכחות הקבועה של Archi היא `web/src/companion/`.** דמות צפה אחת בלבד: S56 לא מוסיף Archi צף; Archi בתוך תוכן (שורת הסקירה, גיליון) מותר.
- **תנועה:** S56 לא מוסיף תנועה. אם בכל זאת נדרשת, היא רק ב-`web/src/archie/` או ב-CSS בתוך `@media (prefers-reduced-motion: no-preference)`, עם משך מ-token (`--duration-*`), כמו שקובעים ה-guards של S41.
- **RLS:** S56 לא מוסיף טבלה. כל טבלה חדשה בסכמה `app` הייתה צריכה RLS (`tests/db/test_schema.py`).
- **בלי מיגרציה.** בשרת משתנים רק `api/app/domain/closure.py`, ‏`api/app/services/closures.py` (אם צריך), ‏`api/tests/test_closure_domain.py`, ‏`api/tests/api/test_closures.py`. אסור לגעת בקבצים ש-S47 משנה (ממצא 12).
- **מפתחות במכשיר (מדויק):**
  - `archi.reviewOpened.<userId>` — מחרוזת `YYYY-MM-DD`: יום הלימוד (`GET /today` ‏`date`) שבו כבר נבדקה הפתיחה לבד של הסקירה.
  - `archi.pendingDone.<userId>` — JSON: ‏`{"v":1,"items":[{"blockId":"<uuid>","at":<ms>}]}`, לכל היותר 50 פריטים.
  - `archi.theme` נשאר כמו שהוא (`auto` / `day` / `dusk`).
- **ערכים מדויקים:**
  - `DARK_QUERY = '(prefers-color-scheme: dark)'` ב-`theme/theme.ts`.
  - ה-tokens החדשים של ציר הזמן: `--color-exam-<n>-bar` ו-`--color-exam-<n>-bar-line` לכל `n` מ-0 עד 7. ביום: ‏`bar` = הערך של `exam-<n>-soft` ביום, ‏`bar-line` = הערך של `exam-<n>-line` ביום (בלי שינוי נראה). בערב: ‏`bar` = הערך של `exam-<n>-line` בערב, ‏`bar-line` = הערך של `exam-<n>` (החזק) בערב. ערכי hex מועתקים, לא `var()`.
  - `MAX_PENDING_DONE = 50`.
- **בדיקות לפני קוד** בכל משימה: הבדיקה נכתבת, רצה ונכשלת, ורק אז הקוד. בסוף כל משימה ב-`web/`: ‏`npm test`, ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm run build`. בשרת (`api/`): ‏`uv run pytest`, ‏`uv run ruff check .`, ‏`uv run ruff format --check .`, ‏`uv run mypy`.
- **בדיקה קיימת משתנה רק כשהיא נשענת על התנהגות שהמשימה משנה במפורש,** והציפייה נבנית מ-`en.<key>` ולא מטקסט מועתק.
- **אין שינוי ב-`web/shots/`** חוץ מ-Task 14 (מותנה), ואין שינוי בטקסט או ב-selector ש-S58 נשען עליו חוץ ממה שכתוב בסעיף "תיאום מול S58".
- **`docs/design/design-language.md`:** לא מוסיפים בסוף הקובץ (S58 מוסיף שם סעיף 12). מעדכנים רק בתוך הסעיפים הקיימים (Task 13).

---

## החלטות שהמתכנן קיבל (ומה זה עולה אם טעיתי)

1. **"הכניסה הראשונה של היום" היא הפעם הראשונה שהיומן נפתח בטלפון ביום הלימוד הזה, במכשיר הזה,** אחרי ש-`GET /review` ענה. אם אז אין בלוק בסקירה, היום מסומן כנבדק, והשורה לא נפתחת לבד מאוחר יותר באותו יום. *למה:* כך כתוב "בכניסה הראשונה", ואחרת השורה הייתה קופצת באמצע היום. *אם טעיתי:* שורה אחת (לסמן רק כשנפתחה).
2. **הפתיחה לבד לא מזיזה פוקוס ולא גוללת.** *למה:* אחרי מעבר עמוד הפוקוס בכותרת של העמוד (כלל ה-route), ו-`useAutoScroll` כבר עוצר את הגלילה הראשונה בראש הפס, כך שהשורה הפתוחה נראית. *אם טעיתי:* `focus: true` בבקשה.
3. **לא נפתחת לבד בלי רשת, בזמן שמחכה בקשה של Archi, או כשיש כבר `bannerRequest`,** ובמצב כזה היום לא מסומן (תנסה שוב בכניסה הבאה). *אם טעיתי:* תנאי אחד.
4. **כרטיס ה-Pro הוא שורה לא לחיצה** (לא `ActionCard`), עם אייקון `Lock`, אחרונה ברשימה, רק ל-`tier === 'free'`. *למה:* "נעול" ו"בלי תשלום": אין לאן להוביל, וכפתור מושבת לא נשמע בקורא מסך (הממצא של S40). מסמך העיצוב 5.5 אומר ש-"Locked" אינו מצב ולכן אין לו `Badge`; המילה Pro נמצאת בשורת המשנה. *אם טעיתי:* להפוך לכרטיס שפותח מבט "Pro is coming" (משימה קטנה).
5. **"Start" ב-Up next הוא `en.focus.start` ("Start now")** כמו בגיליון הבלוק, ובשורה נפרדת מעל Done ו-Defer. *למה:* שם אחד לאותה פעולה בכל היומן; שלושה כפתורים בשורה לא נכנסים ב-300px של הסרגל. כשיש מפגש חי: `en.focus.resume` ("Back to focus") במקומו. ‏"Just 5 minutes" לא נכנס לכרטיס. *אם טעיתי:* כפתור נוסף.
6. **בזמן פנוי, "הבלוק הראשון" הוא הבלוק `planned` שמתחיל ב-`session_starts_at`;** אם אין כזה, הבלוק `planned` המוקדם ביותר של `placed_task_ids[0]`; אם אין אף אחד, הגיליון נסגר כמו היום. ה-toast עם Undo נשאר. *אם טעיתי:* Undo שנלחץ כשהמשתמש כבר במיקוד מחזיר את הבלוק למקומו, ומסך המיקוד יעבור ל-`gone`/`notToday` לבד (ההתנהגות הקיימת של מסך המיקוד מול בלוק שהשתנה).
7. **Auto = מצב המכשיר בלבד,** בלי שעון בכלל; `day` ו-`dusk` נשארים בחירות קבועות. *אם טעיתי:* להחזיר את השעון כגיבוי כש-`matchMedia` לא קיים (היום הגיבוי הוא `day`).
8. **"עמודות planned" = העמודות של ציר הזמן במסך המבחן** (והמקרא שלו). שום מקום אחר לא משתנה. *אם טעיתי ואייל התכוון למקום אחר:* אותם tokens משמשים שם.
9. **ספל תה ביום שאין בו אף בלוק בכלל (בכל סטטוס) ואין בו XP.** יום עם XP הוא תמיד עלה מלא. בזמן ש-`GET /plan` נטען, נכשל או לא שמור בלי רשת: עלה ריק, כמו היום. המשפט לקורא מסך לא משתנה. *אם טעיתי:* כלל אחד ב-`dayMark`.
10. **הכותרת הממורכזת היא prop של `ui/Dialog`** (`titleAlign: 'center'`), ורק `CelebrationSheet` מעביר אותו. *למה:* ה-X נשאר באותו מקום בכל הגיליונות, ומרווח שקוף באותו רוחב בצד השני שומר על המרכז האמיתי.
11. **תור ה-Done נשלח בלי זמן הסימון:** השרת מקבל `complete` בלי שעה, ולכן ה-XP נרשם ליום שבו הרשת חזרה. *אם טעיתי:* ברוב המקרים זה אותו יום; Done שנשלח למחרת יכול להזיז יום ברצף. תיקון אמיתי הוא שדה ב-`complete` (לחבר ל-`focused_minutes` של S48).
12. **אחרי שליחת התור אין חגיגה,** רק toast אחד שאומר כמה נשלחו. *למה:* החגיגה נשענת על `emitCompleted` מתוך `useBlockActions`, והרגע של הסימון כבר עבר. *אם טעיתי:* לקרוא `emitCompleted` עם ה-progress שבתשובה.
13. **ביציאה מהחשבון התור נמחק** (כמו היומן השמור). *אם טעיתי:* Done שלא נשלח הולך לאיבוד אצל מי שיצא בלי רשת; מקרה נדיר.
14. **Back בשלב 4 שולח את השעות המסומנות כמו "Build my plan", בלי `flushDeletes` ובלי בנייה, ואז חוזר לשלב 3.** אם שליחה נכשלת, חוזרים בכל זאת: מה שלא נשלח נשאר מסומן ב-store, כמו היום. רק החץ של המסך; "אחורה" של הדפדפן לא שולח. *למה:* Back לא אמור לתקוע את הסטודנט כשהרשת חלשה. *אם טעיתי:* הודעה ועצירה במקום (כמה שורות).
15. **הכפתור בארכיון: `Retake`** רק למבחן במועד א' (`sitting === 1`), ‏בכל רגע (גם בתוך חלון ה-Undo; ה-Undo שב-toast הוא דרך נוספת, לא תנאי). אחרי הצלחה עוברים ל-`/exams/<id>`, שם הכרטיס של `waiting_moed_b` מציע "Plan the retake", וה-toast `en.closure.sheet.kept(name)` עם Undo מוצג כמו היום. *אם טעיתי:* לפתוח את `MoedBSheet` ישר מהארכיון.
16. **"שעתיים אחרי שעת המבחן" לא נכתב בקוד ב-S56,** רק במסמכים (מסמך התכנון 7.13 ומסמך S48), עם הכלל המדויק: ‏`opens_at = min(start_time + 2h, 23:00)` בשעון המקומי של יום המבחן, ו-19:00 כש-`start_time` ריק. *למה:* אין שדה של שעה, והפונקציה הייתה מקבלת פרמטר שאף אחד לא מעביר. *אם טעיתי:* פונקציה ובדיקה (חצי שעה) בתחילת S48.

---

## תיאום מול S58

S58 (ענף `s58-ux-polish`) בשלב A: מכונת צילום ב-`web/shots/`, ושינוי אחד ב-`web/src`: ‏`@source not "../shots";` בראש `web/src/index.css`. שלב B (עוד לא כתוב) יתקן מסכים בכל `web/src`. ה-scenes שלו (Tasks 3–4 בתוכנית שלו) לוחצים לפי טקסט ו-selectors.

| קובץ / טקסט / selector | S56 (משימה) | S58 | מה קורה ומה עושים |
| --- | --- | --- | --- |
| "Yes, I do" (`en.onboardingFlow.fixedHours.yes`) | Task 5 לא משנה | act `answerYes` | בלי השפעה. |
| `[data-banner-row=review]`, הכפתור "Review" | Task 9: **בטלפון השורה נפתחת לבד** ביום הראשון (הכפתור נקרא "Close") | scenes ‏`calendar-review`, ‏`calendar-review-open` (act `openReview`), ‏`calendar-archi-sheet-lead` | **משתנה התנהגות.** בטלפון `openReview` ילחץ על "Close" או לא ימצא "Review". מי שממזג שני: ב-`storage` של ה-scenes האלה לקבוע `archi.reviewOpened.user-a = '2026-11-24'` כדי שהשורה תתחיל סגורה, ולהוסיף scene ‏`calendar-review-auto` (phone, בלי המפתח) שמראה את הפתיחה לבד. |
| `[data-block-id]` | לא משתנה | `pressBlock`, ‏`checkBlock` | בלי השפעה. |
| "I have free time now" | הטקסט לא משתנה; Task 8: "Start now" בגיליון מנווט ל-`/focus/<id>` | act `freeTime` (פותח את הגיליון בלבד) | בלי השפעה על ה-act. scene שלוחץ גם Start יגיע למסך המיקוד: השרת המזויף צריך להחזיר `blocks` ב-`POST /plan/free-time`. |
| `[data-archi-anchor]`, הגיליון של Archi | Task 6: כרטיס Pro נעול נוסף בסוף `home` | `calendar-archi-sheet`, ‏`-lead` | ה-act עובד; הצילום משתנה (גיליון גבוה יותר). בדוח "לפני" זה ממצא צפוי, לא באג. |
| `web/src/index.css` | Task 2: 16 tokens בבלוק של היום ו-16 בבלוק של הערב | שורה 3 (`@source not`) | שני מקומות שונים בקובץ; rebase פשוט. |
| `theme/theme.ts`, ‏`theme/themeBoot.ts` | Task 1: Auto לפי המכשיר; `DUSK_STARTS_MIN`, ‏`DAY_STARTS_MIN`, ‏`nextSwitchAt`, ‏`clockOf` יוצאים | `shoot.ts` מייבא `THEME_STORAGE_KEY`; ‏`shots/vite.config.ts` מייבא `fillThemeBoot` | שניהם נשארים בשם ובחתימה. ה-scenes קובעים `day`/`dusk` במפורש, ולכן Auto לא משפיע עליהם. **אסור** ל-Task 1 לשנות את השמות האלה. |
| `ui/Dialog.tsx` | Task 3: prop ‏`titleAlign` | שלב B צפוי לגעת בגיליונות | prop אופציונלי; rebase. |
| `calendar/NextCard.tsx`, ‏`Sidebar.tsx` | Task 7 | `calendar-data` במחשב | הצילום משתנה (Start now ב-Up next). |
| `progress/DayStrip.tsx` ובקשה חדשה `GET /plan?from=<13 ימים לפני>&to=<היום>` במסך ההתקדמות | Task 4 | `server/progress.ts` המזויף | **סיכון לכישלון:** S58 נכשל על שגיאת קונסול, ובקשה בלי handler מחזירה שגיאה. מי שממזג שני מוסיף handler ל-`/plan` עם `from`/`to` (מערך בלוקים ריק מספיק). |
| `progress/ArchiveList.tsx` | Task 12: כפתור "Retake" | `progress-data` | הצילום משתנה כשיש ארכיון. |
| `session/FocusPage.tsx`, ‏`en.offline.focusDone` | Task 11: Done פעיל בלי רשת, משפט חדש | `focus-offline` | **הטקסט משתנה** (`en.offline.focusDone`). ה-scene לא לוחץ, ולכן רק הצילום משתנה. |
| `offline/snapshot.ts` | Task 10: ‏`MAX_AGE_MS` יוצא | `calendar-offline-start` קורא את `SNAPSHOT_KEY` ו-`WRITE_DELAY_MS` | שניהם נשארים. |
| `app/AppShell.tsx` | Task 11: `<PendingDoneSync />` ליד `<OfflineAnnouncer />` | שלב B אפשרי | שורה אחת; rebase. |
| `docs/design/design-language.md` | Task 13: עדכונים בתוך 2.8, 2.10, 5.8, 6א, 6ב, 6ג, 6ד, 7, 11 | Task 5 שלו מוסיף `## 12.` בסוף | S56 לא נוגע בסוף הקובץ. אם שניהם נגעו באותה שורה בסעיף 11 (הסעיף האחרון לפני 12), פותרים ידנית. |
| `docs/design/prototype/all-screens.html` | Task 13: Up next, הגיליון, ה-14 ימים | `npm run shots:prototype` ומשווה את `calendar-data` לקטע `s2` | הצילום של ההדמיה משתנה ב-Up next בלבד, כמו המוצר. |

**סדר המיזוג:** S56 צפוי להתמזג **לפני שלב B של S58** (שלב B מתקן מסכים ש-S56 משנה, ועדיף שיצלם אותם אחרי השינוי). מי שממזג שני עושה rebase על `main`, ואם `web/shots/` כבר ב-main, מעדכן את `web/shots/run/acts.ts`, ה-`storage` של ה-scenes ואת השרת המזויף לפי הטבלה (ב-S56 זה Task 14). שלב A של S58 יכול להתמזג לפני S56 או אחריו.

---

## סדר המשימות והתלויות

המשימות רצות אחת אחרי השנייה, לפי המספר. אין שתי משימות שמשנות את אותו קובץ קוד חוץ מ-i18n (כל אחת בקובץ אחר שלו) ומ-`docs/` (רק Task 13).

| # | משימה | מודל | תלויה ב- | קבצים עיקריים |
| --- | --- | --- | --- | --- |
| 1 | Auto לפי המצב הכהה של המכשיר | sonnet | — | `theme/*`, ‏`settings/AppearanceSection.tsx`, ‏`i18n/enSettingsScreen.ts` |
| 2 | עמודות planned בהירות בערב | sonnet | — | `index.css`, ‏`ui/examColor.ts`, ‏`exam/Timeline.tsx`, ‏`theme.test.ts` |
| 3 | כותרת ממורכזת בגיליון החגיגה | haiku | — | `ui/Dialog.tsx`, ‏`celebrate/CelebrationSheet.tsx` |
| 4 | ספל תה ב-14 הימים | sonnet | — | `progress/DayStrip.tsx`, ‏`progress/ProgressPage.tsx` |
| 5 | Back משלב 4 שומר | sonnet | — | `onboarding/FixedHoursStep.tsx` |
| 6 | כרטיס Pro נעול | sonnet | — | `companion/ArchiSheet.tsx`, ‏`i18n/enCompanion.ts` |
| 7 | Start now ב-Up next | sonnet | — | `calendar/NextCard.tsx`, ‏`calendar/Sidebar.tsx` |
| 8 | זמן פנוי פותח את המיקוד | sonnet | — | `calendar/freeTimeActions.ts`, ‏`calendar/FreeTimeSheet.tsx` |
| 9 | סקירת הבוקר נפתחת לבד בטלפון | opus | — | `calendar/reviewAutoOpen.ts` (חדש), ‏`CalendarPage.tsx`, ‏`CalendarBanner.tsx` |
| 10 | היומן השמור בלי גבול זמן | haiku | — | `offline/snapshot.ts` |
| 11 | Done במיקוד בלי רשת, ותור | opus | 10 | `session/pendingDone.ts` (חדש), ‏`session/PendingDoneSync.tsx` (חדש), ‏`FocusPage.tsx`, ‏`AppShell.tsx`, ‏`AuthProvider.tsx`, ‏`i18n/enOffline.ts` |
| 12 | Retake מהארכיון (שרת ודפדפן) | sonnet | — | `api/app/domain/closure.py`, בדיקות שרת, ‏`progress/ArchiveList.tsx`, ‏`i18n/enClosure.ts` |
| 13 | מסמכי העיצוב, מסמך התכנון וההדמיה | opus | 1–12 | `docs/` |
| 14 | התאמת מכונת הצילום של S58 (מותנה) | sonnet | 1–12, ו-S58 שלב A ב-main | `web/shots/` |

---

### Task 1: Auto של מצב הערב לפי המצב הכהה של המכשיר

**מודל:** `sonnet` — שינוי של כלל אחד שכתוב בשלושה מקומות (הפונקציה, סקריפט ה-boot וה-provider), עם בדיקות קיימות שמכסות אותו.

**הקשר:** ב-S43 Auto היה Dusk מ-19:00 עד 06:00 לפי שעון המכשיר. אייל החליט: Auto הולך לפי המצב הכהה של המכשיר (`prefers-color-scheme: dark`), ולא לפי שעון. ‏`day` ו-`dusk` נשארים בחירות קבועות. הכלל כתוב פעמיים בכוונה: ‏`resolveTheme` לאפליקציה, וסקריפט ה-boot (`themeBoot.ts`) שרץ ב-`<head>` לפני ה-bundle כדי שאין הבזק בהיר בלילה. ‏`themeBoot.test.ts` מריץ את הסקריפט ומשווה ל-`resolveTheme`.

**קבצים:**
- שינוי: `web/src/theme/theme.ts`, ‏`web/src/theme/themeBoot.ts`, ‏`web/src/theme/ThemeProvider.tsx`, ‏`web/src/settings/AppearanceSection.tsx`, ‏`web/src/i18n/enSettingsScreen.ts`.
- בדיקות: `web/src/theme/theme.test.ts`, ‏`web/src/theme/themeBoot.test.ts`, ‏`web/src/theme/ThemeProvider.test.tsx`, והבדיקה של `AppearanceSection` אם יש (לחפש `autoNote` בבדיקות).

**ההתנהגות המדויקת:**
- ב-`theme.ts`: ‏`export const DARK_QUERY = '(prefers-color-scheme: dark)'`. ‏`resolveTheme(choice: ThemeChoice, prefersDark: boolean): Theme` — ‏`auto` → ‏`prefersDark ? 'dusk' : 'day'`; ‏`day`/`dusk` → עצמם. ‏`export function prefersDark(): boolean` — ‏`window.matchMedia?.(DARK_QUERY).matches === true`, בתוך `try`; כל חריגה או חוסר `matchMedia` → `false`.
- יוצאים מ-`theme.ts`: ‏`DUSK_STARTS_MIN`, ‏`DAY_STARTS_MIN`, ‏`nextSwitchAt`, ‏`clockOf`. נשארים בשם ובחתימה: ‏`THEME_STORAGE_KEY`, ‏`THEME_CHOICES`, ‏`THEME_COLOR`, ‏`isThemeChoice`, ‏`readChoice`, ‏`writeChoice`, ‏`deviceStorage`, הטיפוסים. (S58 מייבא את `THEME_STORAGE_KEY`.)
- סקריפט ה-boot (ES5): במקום השעון — ‏`var d = false; try { d = !!(window.matchMedia && window.matchMedia(<DARK_QUERY>).matches) } catch (e) {}` ו-`var t = c === 'auto' ? (d ? 'dusk' : 'day') : c`. ‏`DARK_QUERY` נכנס דרך `literal()`. ‏`fillThemeBoot` נשאר בשם ובחתימה (S58 מייבא אותו).
- `ThemeProvider`: ה-prop ‏`now` מוחלף ב-`media?: Pick<MediaQueryList, 'matches' | 'addEventListener' | 'removeEventListener'> | null` (‏`undefined` = ‏`window.matchMedia(DARK_QUERY)` אם קיים, אחרת `null`). המצב ההתחלתי: ‏`resolveTheme(choice, media?.matches ?? false)`. תחת `auto` בלבד: מאזין `change` על ה-media שמחשב מחדש; ‏`visibilitychange` ו-`focus` נשארים ומחשבים מחדש מ-`media.matches` (מכשיר שהתעורר). הטיימר יוצא. ה-fade של `data-theme-switching` לא משתנה.
- `enSettingsScreen.ts`: ‏`autoNote` הופך למחרוזת: `'I follow your device: Dusk when it’s in dark mode, Day when it’s in light mode.'`. ‏`AppearanceSection` מציג אותה בלי `clockOf`.

**בדיקות לכתוב קודם:**
- `theme.test.ts`: ‏`resolveTheme('auto', true) === 'dusk'`, ‏`resolveTheme('auto', false) === 'day'`; ‏`day`/`dusk` עצמם בשני המצבים; ‏`DARK_QUERY` בדיוק `'(prefers-color-scheme: dark)'`; ‏`prefersDark()` מחזיר `false` כש-`window.matchMedia` לא מוגדר וכשהוא זורק. הבדיקות של השעות ושל `nextSwitchAt` ו-`clockOf` נמחקות (ההתנהגות שלהן בוטלה במפורש).
- `themeBoot.test.ts`: הסקריפט רץ עם `matchMedia` מזויף (`matches` ‏true/false), עם `matchMedia` שזורק ובלעדיו, לכל אחת משלוש הבחירות ולערך לא מוכר, ותמיד מסכים עם `resolveTheme(choice, matches)`.
- `ThemeProvider.test.tsx`: ‏media מזויף; ‏`auto` עם `matches: true` → ‏`data-theme="dusk"`; ‏`change` ל-`false` → ‏`day` (עם `data-theme-switching` רק בלי reduced motion, כמו היום); ‏`dusk` קבוע לא מגיב ל-`change`; ‏`media: null` → ‏`day`.
- ההערה בהגדרות: הטקסט מ-`en` (לא מועתק).

**קבלה:** כל הבדיקות; אין `19:00`/`06:00` ב-`web/src/theme` ובהגדרות; ‏`npm test`, ‏lint, ‏typecheck, ‏build עוברים; ‏`dist/index.html` מכיל את `prefers-color-scheme`.

---

### Task 2: עמודות planned בהירות יותר בערב (ציר הזמן של מסך המבחן)

**מודל:** `sonnet` — tokens חדשים בשתי הערכות ושימוש אחד, עם בדיקת ניגודיות קיימת שצריך להרחיב בזהירות.

**הקשר:** ב-`exam/Timeline.tsx` עמודה של יום מתוכנן היא `colour.soft` עם גבול `colour.line`. בערב ה-soft כמעט בצבע המשטח, והעמודות נבלעות. ביום שום דבר לא משתנה.

**קבצים:**
- שינוי: `web/src/index.css` (בבלוק של היום ובבלוק `:root[data-theme='dusk']`), ‏`web/src/ui/examColor.ts`, ‏`web/src/exam/Timeline.tsx`.
- בדיקות: `web/src/exam/Timeline.test.tsx`, ‏`web/src/ui/examColor.test.ts`, ‏`web/src/theme.test.ts` (שורש `web/src`, הבדיקה של זוגות הצבעים).

**ההתנהגות המדויקת:**
- 16 tokens בכל ערכה, לפי Global Constraints: ‏`--color-exam-<n>-bar` ו-`--color-exam-<n>-bar-line`, ‏`n` = 0–7, כ-hex מועתק (ביום = ‏soft ו-line של היום; בערב = ‏line והחזק של הערב). ליד כל זוג הערה אחת: "the planned bar of the exam timeline".
- `examColor.ts`: שדה חדש `bar` לכל צבע, מחרוזת ליטרלית `'bg-exam-<n>-bar border-exam-<n>-bar-line'` (Tailwind צריך שם מלא בקוד). התיעוד בממשק: "The planned bar of the exam timeline: the soft fill by day, a brighter one in Dusk."
- `Timeline.tsx`: העמודה `data-mark="planned"` והריבוע של המקרא משתמשים ב-`cx(PLANNED_BASE, colour.bar)` במקום `colour.soft, colour.line`. ה-done (`bg-success`) לא משתנה.

**בדיקות לכתוב קודם:**
- `Timeline.test.tsx`: העמודה planned והריבוע במקרא עם `COLOR.bar` (הבדיקה בשורה ~69 משתנה מ-`COLOR.soft, COLOR.line` ל-`COLOR.bar`).
- `examColor.test.ts`: לכל אחד משמונת הצבעים `bar` הוא בדיוק `bg-exam-<n>-bar border-exam-<n>-bar-line`.
- `theme.test.ts`: ביום, ‏`exam-<n>-bar` שווה ל-`exam-<n>-soft` ו-`exam-<n>-bar-line` ל-`exam-<n>-line`; בערב, ‏`exam-<n>-bar` שווה ל-`exam-<n>-line` של הערב ו-`exam-<n>-bar-line` ל-`exam-<n>` של הערב; ובערב `exam-<n>-bar-line` מול `surface` לפחות 3:1 (חלק של רכיב, 2.6), לכל `n`.

**קבלה:** הבדיקות; ביום ה-CSS שנבנה זהה בצבעים לציר הזמן של היום (אותם ערכים); ארבע הפקודות עוברות.

---

### Task 3: כותרת ממורכזת בגיליונות החגיגה בלבד

**מודל:** `haiku` — prop אחד ברכיב משותף ושימוש אחד, עם ערכים מדויקים.

**הקשר:** `ui/Dialog` שם את הכותרת בצד ההתחלה ואת ה-X בצד הסוף. אייל רוצה כותרת ממורכזת רק בגיליון החגיגה (`celebrate/CelebrationSheet.tsx`: יום שהושלם, רמה, תג).

**קבצים:** שינוי `web/src/ui/Dialog.tsx`, ‏`web/src/celebrate/CelebrationSheet.tsx`. בדיקות: `web/src/ui/Dialog.test.tsx`, ‏`web/src/celebrate/CelebrationSheet.test.tsx`.

**ההתנהגות המדויקת:**
- `DialogProps`: ‏`titleAlign?: 'start' | 'center'` (ברירת מחדל `'start'`), עם הערה: "center: the celebration sheets only (S56)".
- ב-`'center'`: ה-`Heading` מקבל `flex-1 text-center`; כשיש X (`dismissable`), לפני ה-`Heading` נוסף `<span aria-hidden="true" data-title-spacer="" className="size-11 shrink-0 -ms-2 -mt-2" />` (אותו רוחב 44px ואותם שוליים שליליים של ה-X), כדי שהמרכז יהיה מרכז הגיליון. בלי X אין מרווח.
- `'start'`: בלי שום שינוי ב-DOM או במחלקות.
- `CelebrationSheet` מעביר `titleAlign="center"`. אף גיליון אחר לא מעביר.

**בדיקות לכתוב קודם:**
- `Dialog.test.tsx`: בלי ה-prop, ה-`heading` בלי `text-center` ואין `[data-title-spacer]`; עם `'center'` ו-X: ‏`text-center`, ומרווח אחד `aria-hidden`; עם `'center'` ו-`isDismissable={false}`: ‏`text-center` בלי מרווח.
- `CelebrationSheet.test.tsx`: ה-heading של הגיליון עם `text-center`.

**קבלה:** הבדיקות; שום גיליון אחר לא משתנה (`grep -rn "titleAlign" web/src` מראה רק את `Dialog.tsx`, הבדיקות ו-`CelebrationSheet.tsx`); ארבע הפקודות.

---

### Task 4: ספל תה ב-14 הימים ביום שלא היה בו לימוד מתוכנן

**מודל:** `sonnet` — שאילתה נוספת ושלושה מצבים לכל יום, עם מצבי טעינה ושגיאה.

**הקשר:** ב-`progress/DayStrip.tsx` כל יום הוא עלה מלא (XP) או עלה ריק. יום בלי שום בלוק (יום מנוחה, שבת, יום לפני מבחן) נראה כמו יום "שלא למדת", וזה לא הוגן. ‏`GET /plan?from&to` מחזיר גם בלוקים של ימים שעברו, בכל סטטוס, של משימות חיות (`api/app/services/plan_views.py`, ‏`_blocks_in_days`; טווח עד 62 ימים). ‏`usePlan(from, to)` ב-`board/api.ts`.

**קבצים:** שינוי `web/src/progress/DayStrip.tsx`, ‏`web/src/progress/ProgressPage.tsx` (אם הקריאה ל-`usePlan` שם). בדיקות: `web/src/progress/DayStrip.test.tsx`, ‏`web/src/progress/ProgressPage.test.tsx`.

**ההתנהגות המדויקת:**
- `DayStrip` מקבל prop חדש `planned: ReadonlySet<string> | null` — התאריכים (`YYYY-MM-DD`) שיש בהם לפחות בלוק אחד, או `null` כשלא ידוע. ‏`ProgressPage` קורא `usePlan(days[0].date, days[days.length - 1].date)` ומעביר `new Set(plan.data.blocks.map((b) => b.study_date))` כשיש `data`, אחרת `null`. (שואלים רק כשיש `progress.data`.)
- פונקציה טהורה מיוצאת `dayMark(day: {date: string; xp: number}, planned: ReadonlySet<string> | null): 'studied' | 'rest' | 'open'` — ‏`xp > 0` → ‏`'studied'`; אחרת `planned !== null && !planned.has(day.date)` → ‏`'rest'`; אחרת `'open'`.
- `'rest'`: ‏`TeaCupIcon` (מ-`ui/icons`) בגודל `LEAF_SIZE` (18) ב-`text-ink-muted`, ‏`data-day="rest"`. ‏`'studied'` ו-`'open'` כמו היום, עם `data-day` כמו היום. הקו של היום נשאר על כל אחד מהשלושה.
- הרשימה נשארת `aria-hidden`, והמשפט `t.summary(studied, days.length)` לא משתנה.

**בדיקות לכתוב קודם:**
- `dayMark`: ‏XP גובר על הכול; בלי XP ובלי בלוקים → ‏`rest`; בלי XP עם בלוק → ‏`open`; ‏`planned === null` → ‏`open`.
- `DayStrip`: יום `rest` מציג את הספל (`[data-day=rest] svg`), וגם היום יכול להיות `rest` עם הקו שלו.
- `ProgressPage`: שולח `GET /plan?from=<הראשון>&to=<האחרון>` לפי `days`; בזמן טעינה ובשגיאה של `/plan` אין `[data-day=rest]`.

**קבלה:** הבדיקות; ארבע הפקודות. במסמך לסוקר: בקשה חדשה אחת במסך ההתקדמות (נרשם בתיאום מול S58).

---

### Task 5: Back משלב 4 של האונבורדינג שומר את השעות המסומנות

**מודל:** `sonnet` — שימוש חוזר בלולאת השמירה הקיימת, עם כשל חלקי שכבר יש לו בדיקות.

**הקשר:** `onboarding/FixedHoursStep.tsx`. השעות שמסומנות בשבוע הקטן נשמרות בשרת רק ב-"Build my plan" (`leave(true)`: ‏`POST /commitments` לכל ריצה, ‏`keep()` לכל הצלחה, ‏`clearMarkedCells`, ‏`flushDeletes`, ומעבר לבנייה). ‏Back (החץ של `OnboardingLayout`) רק מנווט לשלב 3, והשעות נשארות ב-store של הלשונית (`markedHours.ts`), כך שרענון או מכשיר אחר מאבדים אותן. אייל: Back צריך לשמור.

**קבצים:** שינוי `web/src/onboarding/FixedHoursStep.tsx`. בדיקות: `web/src/onboarding/FixedHoursStep.test.tsx` (ו-`flow.test.tsx` אם הזרימה שם עוברת ב-Back).

**ההתנהגות המדויקת:**
- הלוגיקה של שליחת הריצות יוצאת מ-`leave` לפונקציה פנימית `saveMarked(): Promise<boolean>` (‏true כשהכול נשלח). ‏`leave` משתמש בה בלי שינוי בהתנהגות.
- `OnboardingLayout` מקבל `onBack={() => void back()}`. ‏`back()`: אם `leaving` — לא עושה כלום; אחרת `setLeaving(true)`; אם `chosen === 'yes'` ו-`ranges.length > 0`, ‏`await saveMarked()`, ואם הצליח — `clearMarkedCells()`; ואז, **בכל מקרה**, ‏`navigate(STEP_PATHS.schedule)`. בלי `flushDeletes`, בלי הודעת שגיאה. (החלטת מתכנן 14.)
- `chosen === 'no'` או אין ריצות: Back מנווט מיד, בלי שליחה.
- בזמן השליחה שני כפתורי התשובה מושבתים (`leaving`) כמו היום, והכפתור הראשי `isPending`.
- כשחוזרים לשלב, מה שנשמר מופיע ברשימה ובשבוע כ"שמור", ו-"Yes, I do" נבחר מראש (הלוגיקה של `seeded` הקיימת).

**בדיקות לכתוב קודם:**
- סימון ראשון 10–12, ‏Back → ‏`POST /commitments` אחד עם `{title: en.commitments.defaultTitle, kind: 'other', weekday: 0, start_time: '10:00', end_time: '12:00', valid_from: <היום>}`, ואז ניווט ל-`/onboarding/schedule`, ו-`markedCells()` ריק.
- שתי ריצות, השנייה נכשלת → ניווט בכל זאת; הראשונה ב-cache של `commitmentsKey`, השנייה עדיין ב-`markedCells()`.
- "No, I’m flexible" לפני כן עם תאים מסומנים → Back לא שולח (הבחירה `no` מנווטת לבנייה מיד, אז הבדיקה: ‏`chosen` ריק / אין ריצות → אין POST).
- לחיצה כפולה על Back שולחת פעם אחת.
- הבדיקות הקיימות של "Build my plan" עוברות בלי שינוי.

**קבלה:** הבדיקות; ארבע הפקודות. המשפט במסמך התכנון ("Back משלב 4 לא שומר כלום") מתעדכן ב-Task 13, לא כאן.

---

### Task 6: כרטיס Pro נעול בתפריט של Archi

**מודל:** `sonnet` — רכיב קטן בגיליון קיים, עם בדיקות לפי המנוי.

**הקשר:** `companion/ArchiSheet.tsx`, המבט `home`: כרטיסי `ActionCard` (lead, ‏screen, ‏tip, ‏freeTime). מנוי Pro נפתח על `coach`; ‏Free לא רואה שום דבר על Pro (החלטה 8 של S40). אייל: כרטיס Pro נעול כבר עכשיו, שמספר ש-Pro מגיע, בלי תשלום.

**קבצים:** שינוי `web/src/companion/ArchiSheet.tsx`, ‏`web/src/i18n/enCompanion.ts`. בדיקות: `web/src/companion/ArchiSheet.test.tsx`, ‏`web/src/i18n/enCompanion.test.ts`.

**ההתנהגות המדויקת:**
- `enCompanion.home.pro = { title: 'Talk with me', description: 'Coming with Pro. Soon you’ll be able to ask me anything here.' }`.
- ב-`home`, כש-`tier === 'free'`, אחרי כל הכרטיסים: שורה לא לחיצה בתוך `ArchiSheet.tsx` (פונקציה `LockedCard` באותו קובץ, לא ב-`ui/`): ‏`<div data-locked-card="" className="flex min-h-touch w-full items-center gap-3 rounded-control border border-line bg-surface-muted p-3 text-start text-ink-muted">`, אריח אייקון כמו של `ActionCard` (`size-9 rounded-control bg-surface-muted`, כאן `bg-surface`) עם `Lock` בגודל 20 ו-`ICON_STROKE`, ‏`aria-hidden`; כותרת `font-semibold` ושורת משנה `text-small`. בלי chevron, בלי `role` של כפתור, בלי `tabIndex`.
- ב-`tier === 'pro'` אין את השורה (גם במבט `home` שמגיעים אליו מ-"Other things I can do").
- קריאה בלבד: השורה מוצגת כרגיל.
- ה-`autoFocus` בחזרה ל-`home` לא נוחת עליה (היא לא ב-`cards`).

**בדיקות לכתוב קודם:**
- Free: הטקסט של `en.companion.home.pro.title` ו-`.description` מוצגים, אחרונים בגוף; אין `button` שהשם שלו מכיל את הכותרת; ‏`[data-locked-card]` אחד.
- Pro: אין `[data-locked-card]` ב-`coach` וגם לא ב-`home`.
- `enCompanion.test.ts`: שני המשפטים בלי `!`, בלי "Archi" כנושא, עם `’`.
- ה-guards של S40 (`presenceGuards.test.ts`) עוברים: אין מסגרת לדמות ואין רקע כחול.

**קבלה:** הבדיקות; ארבע הפקודות.

---

### Task 7: "Start now" גם מכרטיס Up next

**מודל:** `sonnet` — כפתור נוסף לפי הכללים של `BlockActionsSheet`, שכבר נבדקו.

**הקשר:** `calendar/NextCard.tsx` (רק בסרגל של המחשב, מ-`Sidebar.tsx`) מציג Done ו-Defer. הכניסה למיקוד היום רק מגיליון הבלוק (`BlockActionsSheet.tsx`): ‏`canFocus(block, today, now)` → ‏"Start now" (`useStartFocus()(block, 'full')`), ומפגש חי (`isLive`) → ‏"Back to focus" (`navigate(focusPath(id))`). אייל: גם מ-Up next.

**קבצים:** שינוי `web/src/calendar/NextCard.tsx`, ‏`web/src/calendar/Sidebar.tsx`. בדיקות: `web/src/calendar/Sidebar.test.tsx` (או קובץ חדש `web/src/calendar/NextCard.test.tsx`).

**ההתנהגות המדויקת:**
- `NextCardProps` מקבל `today: string` (‏`Sidebar` מעביר `today`, גם לכרטיס של `later`). ‏`NextCard` קורא `useNow()` (`calendar/useNow.ts`), ‏`useFocusSession()`, ‏`useStartFocus()` ו-`useNavigate()`.
- `focus = canFocus(block, today, now)`, ‏`live = focus && isLive(session, block.id, now)`.
- כש-`focus`: מעל השורה של Done ו-Defer, כפתור ברוחב מלא (`w-full`), בסגנון `DONE` של הכרטיס (הכפתור הבהיר) עם `FOCUS_RING_INVERSE`: ‏`live` → ‏`en.focus.resume`, ניווט ל-`focusPath(block.id)`; אחרת `en.focus.start` עם `aria-label={en.focus.startLabel(name)}`, ‏`startFocus(block, 'full')`. ‏Done ו-Defer עוברים לסגנון `DEFER` (המתאר), כדי שיהיה כפתור בהיר אחד. מרווח `gap-2` בין השורות.
- בלי `focus` (בלוק של יום אחר, בלוק שנגמר): בדיוק כמו היום.
- `readOnly`: ‏"Start now" מושבת (כמו בגיליון); ‏"Back to focus" נשאר פעיל.

**בדיקות לכתוב קודם:**
- בלוק של היום שעוד לא נגמר: יש כפתור בשם `en.focus.startLabel(<שם>)`; לחיצה כותבת מפגש (`archi.focus.<uid>`) ומנווטת ל-`/focus/<id>`.
- מפגש חי של אותו בלוק: ‏"Back to focus" במקום, ולחיצה לא כותבת מפגש חדש.
- הכרטיס של `later` (מחר): אין "Start now".
- `readOnly`: ‏"Start now" `disabled`.
- Done ו-Defer עדיין שם ועובדים.

**קבלה:** הבדיקות; ארבע הפקודות.

---

### Task 8: "I have free time now" פותח ישר את המיקוד על הבלוק הראשון

**מודל:** `sonnet` — חיבור תשובה קיימת של השרת ל-`useStartFocus`, עם בדיקה שמסך המיקוד לא נפתח ריק.

**הקשר:** `calendar/FreeTimeSheet.tsx` שולח `POST /plan/free-time` דרך `useFreeTimeWrite` (`calendar/freeTimeActions.ts`), מציג toast עם Undo ונסגר. התשובה (`FreeTimeResponse` ב-`availability/types.ts`) כוללת `session_starts_at`, ‏`placed_task_ids` ו-`blocks` (הבלוקים החיים של המשימות שהוקדמו). ‏`useFreeTime` מרענן את הלוח ב-`onSuccess`, ו-`mutateAsync` נפתר אחרי הרענון (ממצא 3). כל הכניסות לגיליון (הסרגל, ‏`TasksSheet` בטלפון, ה-intent של Archi) עוברות דרכו, כך ששינוי אחד מכסה הכול.

**קבצים:** שינוי `web/src/calendar/freeTimeActions.ts`, ‏`web/src/calendar/FreeTimeSheet.tsx`. בדיקות: `web/src/calendar/sheetsTime.test.tsx` (או הקובץ שבודק היום את `FreeTimeSheet`), ובדיקת זרימה ב-`web/src/calendar/calendarFlow.test.tsx`.

**ההתנהגות המדויקת:**
- `FreeTimeOptions.onSuccess(result: FreeTimeResponse): void` (מקבל את התשובה).
- פונקציה טהורה מיוצאת `firstFreeTimeBlock(result: FreeTimeResponse): Block | undefined` ב-`freeTimeActions.ts` — הבלוק `planned` ש-`Date.parse(starts_at) === Date.parse(result.session_starts_at)`; אחרת הבלוק `planned` המוקדם ביותר שה-`task_id` שלו הוא `placed_task_ids[0]`; אחרת `undefined`.
- ב-`FreeTimeBody.start()`: ב-`onSuccess(result)`, אם הגוף עוד מותקן: ‏`const first = firstFreeTimeBlock(result)`; ‏`onClose()`; ואם `first !== undefined` — ‏`startFocus(first, 'full')` (‏`useStartFocus` מ-`session/focusSession.ts`). ה-toast עם Undo נשאר כמו היום.
- גיליון שנסגר לפני התשובה (לא מותקן): לא מנווטים (הסטודנט כבר עבר למקום אחר).
- השגיאות (`nothing_to_place`, ‏`no_free_time`) כמו היום.

**בדיקות לכתוב קודם:**
- `firstFreeTimeBlock`: התאמה לפי `session_starts_at`; נפילה ל-`placed_task_ids[0]`; ‏`undefined` בלי בלוקים; מתעלם מבלוק `done`.
- הגיליון: אחרי "Start now" מוצלח, ניווט ל-`/focus/<id של הבלוק הראשון>` ומפגש כתוב; ה-toast מוצג.
- זרימה (`calendarFlow.test.tsx`): מהיומן, זמן פנוי, ‏Start now → מסך המיקוד מציג את הטיימר (`en.focus.timerLabel`) ולא את `en.focus.gone`, כי `GET /today` המזויף מחזיר אחרי ה-POST את הבלוק החדש.
- שגיאה `no_free_time`: אין ניווט, ההודעה בגיליון.

**קבלה:** הבדיקות; ארבע הפקודות. אם הבדיקה של הזרימה מראה `gone` לרגע, לא לעקוף: לדווח למנהל (זה אומר ש-`mutateAsync` לא מחכה לרענון).

---

### Task 9: סקירת הבוקר נפתחת לבד בטלפון, בכניסה הראשונה של היום

**מודל:** `opus` — כלל זמן ומכשיר שנכנס בין שלושה דברים שכבר נפתחים לבד או לפי בקשה (גיליון הסגירה, החגיגה, ה-intent של Archi), עם StrictMode ועם הגלילה הראשונה.

**הקשר:** בפס שמעל היומן (`calendar/CalendarBanner.tsx`) יש שורת סקירה (`ReviewRow`), שמופיעה כש-`GET /review` מחזיר בלוקים `planned` שעברו. היא נפתחת היום רק בלחיצה, או מ-Archi: ‏`CalendarPage` שם `bannerRequest = {row: 'review', id}`, והפס פותח את השורה, גולל אליה ומעביר פוקוס לכפתור שלה (`focusRow`, ב-rAF), ואז קורא `onRequestTaken(id)`. ‏`useAutoScroll` עוצר את הגלילה הראשונה בטלפון בראש הפס, כך ששורה פתוחה בראש הפס נראית. אייל: בטלפון, בכניסה הראשונה של היום, רק כשיש בלוק שעבר בלי סימון.

**קבצים:**
- חדש: `web/src/calendar/reviewAutoOpen.ts`, ‏`web/src/calendar/reviewAutoOpen.test.ts`.
- שינוי: `web/src/calendar/CalendarBanner.tsx` (שדה `focus` ב-`BannerRequest`), ‏`web/src/calendar/CalendarPage.tsx` (effect אחד).
- בדיקות: `web/src/calendar/CalendarBanner.test.tsx`, ‏`web/src/calendar/phone.test.tsx` (או `companionFlow.test.tsx`).

**ההתנהגות המדויקת:**
- `reviewAutoOpen.ts`:
  - `export function reviewOpenedKey(userId: string): string` → ‏`` `archi.reviewOpened.${userId}` ``.
  - `readReviewOpened(userId, storage = deviceStorage)` ו-`writeReviewOpened(userId, date, storage)` — עטופים ב-`try`; אחסון חסום: ‏`Map` ברמת המודול (כמו `closure/seen.ts`).
  - `export function shouldAutoOpenReview(input: { desktop: boolean; readOnly: boolean; today: string | undefined; reviewKnown: boolean; reviewCount: number; lastOpened: string | null; waiting: boolean }): 'open' | 'mark' | 'wait'` — ‏`'wait'` כש-`desktop`, ‏`readOnly`, ‏`today === undefined`, ‏`!reviewKnown` או `waiting`; ‏`'wait'` גם כש-`lastOpened === today` (כבר נבדק היום; הקורא לא עושה כלום); ‏`'open'` כש-`reviewCount > 0`; אחרת `'mark'`.
  - (`desktop` → תמיד `'wait'`, ולכן במחשב היום אף פעם לא מסומן; מעבר מהמחשב לטלפון באותו מכשיר רחב אינו מקרה אמיתי.)
- `BannerRequest` מקבל `focus?: boolean` (ברירת מחדל true). ב-`CalendarBanner`, כש-`focus === false`: ‏`setOpen('review')` כמו היום, אבל בלי `setFocusRow` (לא גוללים, לא מזיזים פוקוס). ‏`onRequestTaken` כמו היום.
- `CalendarPage`: effect אחד אחרי ה-effect של ה-intent: ‏`reviewKnown = review.data !== undefined`; ‏`waiting = intentWaiting || bannerRequest !== null || modalOpen`; ‏`today` מ-`todayData?.date`, ו-`planKnown` (אותו תנאי של ה-intent, כדי שהפס מצויר). לפי `shouldAutoOpenReview`: ‏`'open'` → ‏`writeReviewOpened(userId, today)` ו-`setBannerRequest({row: 'review', id: ++requestCount.current, focus: false})`; ‏`'mark'` → רק `writeReviewOpened`. ‏StrictMode: הכתיבה לפני ה-setState, והקריאה של `lastOpened` בתוך ה-effect, כך שהריצה השנייה מוצאת את היום מסומן.
- שום דבר אחר לא משתנה: גיליון הסגירה והחגיגה ממשיכים לפי הכללים שלהם (השורה היא לא Dialog).

**בדיקות לכתוב קודם:**
- `reviewAutoOpen.test.ts`: טבלה של כל הצירופים (מחשב, קריאה בלבד, לא ידוע, ממתין, כבר היום, 0 בלוקים → `mark`, 2 בלוקים → `open`, ‏`lastOpened` של אתמול → `open`); אחסון שזורק → זיכרון.
- `CalendarBanner.test.tsx`: בקשה עם `focus: false` פותחת את השורה (`aria-expanded="true"`), הפוקוס לא זז, ו-`onRequestTaken` נקרא; בקשה בלי `focus` מתנהגת כמו היום.
- טלפון (`phone.test.tsx`, ‏`useIsDesktop` false): כניסה ראשונה עם שני בלוקים בסקירה → השורה פתוחה ו-`localStorage['archi.reviewOpened.<uid>'] === <today>`; יציאה וחזרה לאותו יום → סגורה; אותה כניסה בלי בלוקים → סגורה, והיום מסומן; בלוק שנכנס לסקירה אחר כך באותו יום → סגורה.
- מחשב: לא נפתחת, ולא מסומן.
- בלי רשת: לא נפתחת ולא מסומן; כשהרשת חוזרת באותו ביקור → נפתחת.
- intent של Archi שממתין (`sendIntent('report')`): הסקירה לא נפתחת באותו מעבר; ה-report נפתח.

**קבלה:** הבדיקות; ארבע הפקודות; ‏`grep -rn "archi.reviewOpened" web/src` רק ב-`reviewAutoOpen.ts` ובבדיקות.

---

### Task 10: היומן השמור בלי גבול 7 ימים

**מודל:** `haiku` — מחיקת קבוע ושינוי ערך אחד, עם בדיקות קיימות שמשתנות לפי ההחלטה.

**הקשר:** `offline/snapshot.ts` שומר את היומן ב-`localStorage['studyflow.offline.v1']` ומוחק אותו בשחזור כשהוא ישן מ-`MAX_AGE_MS` (7 ימים). אייל: בלי גבול; נמחק רק ביציאה מהחשבון (כבר קורה ב-`AuthProvider`), או כשהוא שבור, מגרסה אחרת או של משתמש אחר (נשאר).

**קבצים:** שינוי `web/src/offline/snapshot.ts`. בדיקות: `web/src/offline/snapshot.test.ts` (ובדיקות אחרות שמייבאות `MAX_AGE_MS`, לחפש).

**ההתנהגות המדויקת:**
- `MAX_AGE_MS` יוצא. ‏`restoreSnapshot(client)` מוחק רק snapshot חסר, שבור או מגרסה אחרת; ה-`now` לא משמש יותר (להוריד את הפרמטר, ולעדכן קוראים).
- `hydrate(..., { defaultOptions: { queries: { gcTime: Infinity } } })`, עם הערה: "a saved calendar lives until sign-out (S56)".
- `SNAPSHOT_KEY`, ‏`WRITE_DELAY_MS`, ‏`MAX_SNAPSHOT_CHARS`, ‏`MAX_PLAN_RANGES` נשארים (S58 קורא את שני הראשונים).

**בדיקות לכתוב קודם:**
- snapshot שה-`dataUpdatedAt` החדש ביותר שלו לפני 30 יום נטען ומחזיר את ה-owner, והנתונים ב-cache.
- הבדיקה "older than 7 days is cleared" נמחקת (ההתנהגות בוטלה במפורש).
- snapshot שבור / גרסה אחרת עדיין נמחק.

**קבלה:** הבדיקות; ‏`grep -rn "MAX_AGE_MS" web/src` ריק; ארבע הפקודות.

---

### Task 11: Done במסך המיקוד עובד בלי רשת, ונשלח כשהיא חוזרת

**מודל:** `opus` — תור שחייב לשרוד רענון, לא לשלוח פעמיים, ולהסתדר עם המטמון, ה-snapshot והאימות שחוזר אחרי הרשת.

**הקשר:** `session/FocusPage.tsx`: ‏`done()` יוצא מיד כש-`readOnly` (`offline/useReadOnly.ts`: אין רשת, או `auth.status === 'offline'`), והכפתור מושבת עם `en.offline.focusDone`. כתיבות בלי רשת נכשלות מיד (`networkMode: 'always'` והשומר ב-`createAppApi`). ‏`patchBoardBlock(queryClient, boardKey(userId), id, patch)` (מיוצא מ-`board/actions.ts`) משנה בלוק בכל שאילתות הלוח ומעדכן את הדקות של `today`. ה-snapshot (`offline/snapshot.ts`) נכתב אחרי כל `success` במטמון, כולל `setQueryData`. השרת: ‏`POST /blocks/{id}/complete` אידמפוטנטי (בלוק `done` → בלי שינוי), ו-404 ‏`not_found` לבלוק שאינו.

**קבצים:**
- חדש: `web/src/session/pendingDone.ts`, ‏`web/src/session/pendingDone.test.ts`, ‏`web/src/session/PendingDoneSync.tsx`, ‏`web/src/session/PendingDoneSync.test.tsx`.
- שינוי: `web/src/session/FocusPage.tsx`, ‏`web/src/app/AppShell.tsx` (שורה אחת), ‏`web/src/auth/AuthProvider.tsx` (מחיקה ביציאה), ‏`web/src/i18n/enOffline.ts`.
- בדיקות: `web/src/session/FocusPage.test.tsx`, ‏`web/src/session/focusFlow.test.tsx`, ‏`web/src/auth/AuthProvider.test.tsx`.

**ההתנהגות המדויקת:**
- `pendingDone.ts` (טהור + אחסון, בלי React חוץ מ-hook אחד):
  - `pendingDoneKey(userId)` → ‏`` `archi.pendingDone.${userId}` ``. הפורמט והגבול לפי Global Constraints (`{"v":1,"items":[...]}`, ‏`MAX_PENDING_DONE = 50`, הישן נזרק ראשון).
  - `readPending(userId)`, ‏`addPending(userId, blockId, at)` (אותו `blockId` פעמיים → פריט אחד), ‏`removePending(userId, blockId)`, ‏`clearPending(userId)`; הכול ב-`try`, ואחסון חסום → `Map` ברמת המודול. ערך שבור → רשימה ריקה (ומחיקה).
  - `usePendingCount(): number` ב-`useSyncExternalStore` (מאזינים של המודול, ואירוע `storage` למפתח של המשתמש).
- `FocusPage.done()` כש-`readOnly`: במקום לצאת — ‏`addPending(userId, block.id, at)`; ‏`void patchBoardBlock(queryClient, boardKey(userId), block.id, (b) => ({ ...b, status: 'done', state: 'done' }))`; ‏`clearSession(userId)`; ‏`toast.show({ text: en.offline.doneQueued, tone: 'info' })`; ואז ההפסקה או היציאה בדיוק כמו ב-Done עם רשת (`breakAfterFocus` מחושב לפני ה-patch). בלי `onCompleteSettled`, בלי `actions.complete`. ‏`userId === null` → כמו היום (לא עושה כלום).
- הכפתור Done במסך המיקוד לא מושבת בגלל `readOnly` (רק בגלל `actions.pending`). המשפט מתחת: ‏`en.offline.focusDone` בנוסח החדש.
- `PendingDoneSync` (מחזיר `null`), ב-`AppShell` ליד `<OfflineAnnouncer />`: כש-`!readOnly`, ‏`userId !== null` ו-`usePendingCount() > 0`, שולח לפי הסדר `api.post(`/blocks/${id}/complete`)` לכל פריט, אחד אחרי השני (ref שמונע ריצה כפולה, גם תחת StrictMode). הצלחה או `ApiError` עם `code === 'not_found'` → ‏`removePending`. שגיאת רשת או שגיאה אחרת → עוצר ומנסה שוב בפעם הבאה שהתנאי מתקיים. בסוף ריצה שבה נשלח לפחות פריט אחד: ‏`queryClient.invalidateQueries({ queryKey: boardKey(userId) })` ו-`progressKey(userId)` (`progress/api.ts`), ו-toast אחד `en.offline.doneSent(n)` (‏`tone: 'success'`, בלי Undo, בלי חגיגה; החלטות 11–12).
- `AuthProvider`: בכל מקום ש-`clearSnapshot()` נקרא, גם `clearPending(<userId של הסשן שיוצא>)` (לפני ש-userId נעלם).
- הטקסטים ב-`enOffline.ts`:
  - `focusDone: 'You’re offline. If you mark this done, I’ll send it once the connection is back.'`
  - `doneQueued: 'You’re offline, so I’ll send this Done once the connection is back.'`
  - `doneSent: (n: number) => (n === 1 ? 'I sent the block you marked done while offline.' : `I sent the ${String(n)} blocks you marked done while offline.`)`
- היומן בלי רשת נשאר קריאה בלבד: Done מגיליון הבלוק, מ-Up next ומהסקירה מושבת כמו היום (החריג הוא רק מסך המיקוד).

**בדיקות לכתוב קודם:**
- `pendingDone.test.ts`: הוספה, כפילות, הסרה, 51 פריטים → 50 והראשון נזרק, ערך שבור, אחסון שזורק, מפתח לפי משתמש.
- `FocusPage.test.tsx` בלי רשת (`onlineManager.setOnline(false)`, כמו `offline/useReadOnly.test.tsx`): ‏Done פעיל; לחיצה → אין בקשה לשרת, ‏`readPending` עם הבלוק, הבלוק `done` ב-`GET /today` שבמטמון, המפגש נמחק, ה-toast `en.offline.doneQueued`, ניווט ליומן (או הפסקה לפי `breakAfterFocus`).
- `PendingDoneSync.test.tsx`: פריט בתור ורשת חוזרת → ‏`POST /blocks/<id>/complete` אחד, התור ריק, invalidate, toast `doneSent(1)`; ‏404 → נמחק; שגיאת רשת → נשאר, ובחזרה הבאה נשלח; ‏`auth.status === 'offline'` עם רשת → לא שולח; ‏StrictMode → בקשה אחת לכל פריט; שני פריטים → בסדר, toast אחד `doneSent(2)`.
- `focusFlow.test.tsx`: Done בלי רשת, רענון (מודל חדש מאותו localStorage), רשת חוזרת → נשלח.
- `AuthProvider.test.tsx`: יציאה מוחקת את `archi.pendingDone.<uid>`.

**קבלה:** הבדיקות; ארבע הפקודות. הסוקר בודק במיוחד: אין דרך שבה אותו פריט נשלח פעמיים באותה ריצה; ה-snapshot אחרי Done בלי רשת מכיל את הבלוק כ-`done` (רענון בלי רשת מראה אותו מסומן).

---

### Task 12: Retake מהארכיון (שרת ודפדפן)

**מודל:** `sonnet` — שינוי כלל טהור אחד בשרת, בדיקות API לפי תבנית קיימת, וכפתור ב-`trailing` של שורה קיימת.

**הקשר:** מבחן שנסגר כזיכרון (`closure = 'done'`) נמצא בארכיון במסך ההתקדמות (`progress/ArchiveList.tsx`, שורות `ListRow` עם קישור ל-`/exams/<id>`; ‏`ListRow` תומך ב-`trailing` שנלחץ בנפרד). ה-Undo של הסגירה קיים רק ב-toast. בשרת: ‏`closure_options(ExamState.DONE, sitting)` מחזיר `()`, ולכן `POST /exams/{id}/close {outcome: 'moed_b'}` על מבחן `done` נדחה ב-409 ‏`invalid_state`. ‏`close_exam` כבר יודע לעבור ל-`moed_b` (גרסה `EXAM_MOED_B` עם `exam_before`, מחיקת בלוקים פתוחים, ‏replan), ו-Undo מחזיר את `closure`/`closed_at` כמו שהיו. ‏`GET /closures` לא מחזיר מבחנים `done` (ממצא 10).

**קבצים:**
- שרת: `api/app/domain/closure.py` (‏`closure_options`), ‏`api/tests/test_closure_domain.py`, ‏`api/tests/api/test_closures.py`. ‏`api/app/services/closures.py` רק אם הבדיקה מראה שצריך (לא צפוי).
- דפדפן: `web/src/progress/ArchiveList.tsx`, ‏`web/src/i18n/enClosure.ts`. בדיקות: `web/src/progress/ProgressPage.test.tsx` (או קובץ חדש `web/src/progress/ArchiveList.test.tsx`).

**ההתנהגות המדויקת:**
- שרת: ‏`closure_options(ExamState.DONE, 1) == (Outcome.MOED_B,)`; ‏`closure_options(ExamState.DONE, 2) == ()` (אין מועד ג'). ה-docstring: "A done exam of the first sitting can still be opened for a retake (S56)." שאר השורות בטבלת הבדיקה לא משתנות.
- דפדפן, `enClosure.ts` תחת `progress`: ‏`retake: 'Retake'`, ‏`retakeLabel: (name: string) => `Retake: ${isolate(name)}``.
- `ArchiveList`: לכל `exam.sitting === 1`, ‏`trailing` = ‏`Button` ‏`variant="secondary"` עם `en.closure.progress.retake` ו-`aria-label={retakeLabel(exam.name)}`, ‏`isPending={actions.closing(exam.exam_id)}`. לחיצה: ‏`actions.close({ exam_id, exam_name: exam.name }, 'moed_b', { onSuccess: () => { void navigate(`/exams/${exam.exam_id}`); return false } })` (‏`useClosureActions` מ-`closure/closureActions.ts`). ‏`return false` משאיר ל-hook את ה-toast ‏`kept(name)` עם Undo. שגיאה: ה-toast של ה-hook (כמו היום). ‏`sitting === 2`: בלי כפתור.
- הקישור של השורה נשאר; הכפתור ב-`trailing` נלחץ בנפרד (`relative z-10` של `ListRow`).

**בדיקות לכתוב קודם:**
- `test_closure_domain.py`: השורות `(ExamState.DONE, 1, (Outcome.MOED_B,))` ו-`(ExamState.DONE, 2, ())`.
- `test_closures.py`: מבחן שנסגר `done` במועד א' → ‏`POST .../close {moed_b}` מחזיר 200 עם `state: 'waiting_moed_b'` ו-`version_id`; ‏`GET /closures` מכיל אותו ב-`waiting`; ‏`POST /plan/undo` עם ה-version מחזיר אותו ל-`done` (ו-`closed_at` הקודם); מבחן `done` במועד ב' → 409 ‏`invalid_state`.
- דפדפן: שורת ארכיון במועד א' עם כפתור בשם `retakeLabel(name)`; לחיצה שולחת `POST /exams/<id>/close` עם `{outcome: 'moed_b'}` ומנווטת ל-`/exams/<id>`; ה-toast `en.closure.sheet.kept(name)` עם Undo; במועד ב' אין כפתור.

**קבלה:** הבדיקות; ‏`uv run pytest`, ‏ruff, ‏format, ‏mypy; ארבע הפקודות של `web/`. ‏`git diff --stat` לא כולל אף קובץ מרשימת S47 (ממצא 12).

---

### Task 13: מסמכי העיצוב, מסמך התכנון וההדמיה

**מודל:** `opus` — עדכון מדויק של שלושה מסמכים לפי מה שנבנה בפועל, בלי לשבור את המבנה ובלי לגעת בסוף הקובץ ש-S58 כותב.

**הקשר:** כל מה ש-Tasks 1–12 שינו צריך להופיע במקום שבו המסמכים מתארים אותו היום. **לא מוסיפים בסוף `design-language.md`** (S58 מוסיף שם `## 12.`). קוראים קודם את ה-diff של הענף (`git diff main...HEAD -- web/src api/app`) ואת דוחות המפתחים ב-`.superpowers/`, ומתעדים מה שנבנה, לא מה שתוכנן.

**קבצים:** `docs/design/design-language.md`, ‏`docs/spec/2026-10-19-studyflow-v2-design.md`, ‏`docs/spec/2026-11-26-plan-quality-implementation.md` (סעיף 5, S48), ‏`docs/design/prototype/all-screens.html`.

**מה מתעדכן, ואיפה:**
- `design-language.md`:
  - **2.8** (צבעי המבחנים): ‏`bar` ו-`bar-line`, למה הם קיימים ומה הערכים שלהם בשתי הערכות.
  - **2.10** (Dusk): הכלל של Auto בשורה ~228 מוחלף: Auto לפי `prefers-color-scheme: dark` של המכשיר, הסקריפט ב-`<head>` קורא אותו, וה-provider מאזין ל-`change`; ‏`day`/`dusk` קבועים. להסיר את "בלי קשר למצב הכהה של המערכת".
  - **5.8** (רכיבי הבסיס): ‏`Dialog` ‏`titleAlign`.
  - **6א** (היומן): שורת הסקירה נפתחת לבד בטלפון (המפתח `archi.reviewOpened.<userId>`, התנאים, בלי פוקוס); ‏Up next עם Start now / Back to focus; זמן פנוי פותח את המיקוד על הבלוק הראשון; בשורה ~711 (19:00) ו-~735: "19:00 כל עוד אין שעת מבחן; עם S48 שעתיים אחריה, עד 23:00".
  - **6ב** (מסך המיקוד): שורה ~779 ("אין תור כתיבות") מוחלפת בתיאור התור (`archi.pendingDone.<userId>`, ‏`PendingDoneSync`, ‏toast, ההחלטות 11–13 של המתכנן); הכניסות למיקוד: גיליון הבלוק, ‏Up next, זמן פנוי.
  - **6ג** (הגן והחגיגות): ספל התה ב-14 הימים ו-`dayMark`; הכותרת הממורכזת בגיליון החגיגה; כפתור Retake בארכיון.
  - **6ד** (Archi הקבוע): כרטיס Pro הנעול (מבנה, טקסט, רק Free, לא לחיץ ולמה); ב"החלטות פתוחות של בעל המוצר" לסמן שהחלטות 1 (Pro) ו-5 (הסקירה לבד) נסגרו ב-29.11 ואיך.
  - **7/8:** רק אם יש בהם משפט שסותר (לחפש "19:00", "Auto", "השעון").
  - **11:** אם יש בו משפט על Back בשלב 4, לעדכן; לא להוסיף שורות בסוף הסעיף.
- `studyflow-v2-design.md`: שורה ~567–568 (הכלל של Auto); שורה ~632 ("Back משלב 4 לא שומר כלום" → Back שולח את המסומן, ומה קורה בכשל); 7.9 (offline: בלי גבול זמן ליומן השמור, החריג של Done במיקוד והתור); 7.13 שורות ~682, ~733, ~742 (פתיחה מחדש מהארכיון קיימת עכשיו; "החלטות זמניות" נסגרו; הכלל של 19:00 ושל שעתיים אחרי שעת המבחן לפי החלטת מתכנן 16).
- `plan-quality-implementation.md`, סעיף 5 פריט 5 (שעת המבחן): שימוש רביעי — "סגירת המבחן: ‏`opens_at = min(start_time + 2h, 23:00)` מקומי ביום המבחן, ו-19:00 כש-`start_time` ריק; ‏`closure_opens_at` מקבל את `start_time`, וגם `closure_notifications` (החלטת אייל, 29.11.2026, S56)".
- `all-screens.html`: ב-Up next של המחשב (שורה ~526) כפתור "Start now" ברוחב מלא מעל Done ו-Defer; ב-`ASK_CARDS` (שורה ~549) השורה הנעולה "Talk with me" / "Coming with Pro. Soon you’ll be able to ask me anything here." עם אייקון מנעול, אחרונה; ב-14 הימים (שורה ~734) יום אחד או שניים עם ספל תה; הכיתוב של "I have free time now" (שורה ~673) מוסיף שהמיקוד נפתח על הבלוק הראשון. בלי אימוג׳י; האייקונים דרך `icon()` הקיים של ההדמיה (אם אין `lock`, להוסיף אותו לטבלת האייקונים שלה בגליף של lucide).

**קבלה:** כל משפט שנוסף נכון מול הקוד (הסוקר בודק כל אחד); ‏`tail -5 docs/design/design-language.md` זהה לפני ואחרי; ההדמיה נפתחת בדפדפן בלי שגיאה בקונסול. בלי שינוי בקוד.

---

### Task 14: התאמת מכונת הצילום של S58 (רק אם S58 שלב A כבר ב-main)

**מודל:** `sonnet` — עדכון של scenes, אחסון ושרת מזויף לפי טבלה, ובדיקה שהריצה עוברת.

**תנאי:** המנהל מריץ את המשימה רק אם בזמן המיזוג של S56 `web/shots/` כבר ב-`main` (אחרי rebase של הענף). אחרת המשימה מדולגת, והאחריות עוברת למי שממזג את S58 (סעיף "תיאום מול S58").

**קבצים:** `web/shots/scenes.ts`, ‏`web/shots/scenes.test.ts`, ‏`web/shots/run/acts.ts`, ‏`web/shots/app/server/*.ts` (מה שקיים בפועל).

**מה עושים:**
- ב-scenes של הסקירה (`calendar-review`, ‏`calendar-review-open`, ‏`calendar-archi-sheet-lead`) ובכל scene של היומן בטלפון שלא אמור להראות את הפתיחה לבד: ‏`storage['archi.reviewOpened.user-a'] = '2026-11-24'`.
- scene חדש `calendar-review-auto`: ‏`review`, ‏phone, בלי המפתח: השורה פתוחה בכניסה.
- השרת המזויף: ‏`GET /plan` עם `from`/`to` של 14 הימים במסך ההתקדמות (לפחות מערך ריק; עדיף יום אחד בלי בלוקים כדי שספל התה ייראה); ‏`POST /plan/free-time` מחזיר `blocks` אם יש scene שלוחץ Start now.
- `npm run shots` עובר (exit 0) על כל ה-scenes, בשתי הערכות ובשני הגדלים.

**קבלה:** ‏`npm run shots` עובר; ‏`npm test` (כולל `scenes.test.ts`), ‏lint, ‏typecheck; ‏`web/src` לא משתנה במשימה הזו.

---

## בדיקה סופית של הענף (המנהל)

- `cd web && npm ci && npm test && npm run lint && npm run typecheck && npm run build`.
- `cd api && uv run pytest && uv run ruff check . && uv run ruff format --check . && uv run mypy`.
- `git diff --stat main...HEAD -- api/` מכיל רק את ארבעת הקבצים של Task 12.
- סקירה סופית (`fable`) מול שבעת הסעיפים של אייל, ובפרט: דמות צפה אחת בלבד; כל משפט חדש בקול של Archi; אין אימוג׳י.
- צילומים לאייל (טלפון ומחשב, יום וערב): הסקירה שנפתחת לבד, הגיליון של Archi עם הכרטיס הנעול, ‏Up next עם Start now, ציר הזמן בערב, 14 הימים עם ספל, גיליון חגיגה, מסך המיקוד בלי רשת, הארכיון עם Retake.
