# S62: סבב הידוק ה-UI

**הסמכות:** ל-scope הזה אין סעיף במסמך התכנון. מה שקובע הוא ההדמיה המחייבת `docs/design/prototype/all-screens.html` (ה-CSS שלה, לא הצילום) ו-`docs/design/design-language.md`, ומעליהם מסמך הביקורת `docs/design/2026-11-21-archi-ux-audit.md`. כשההדמיה והאפליקציה שונות, ההדמיה קובעת, חוץ ממקום שבו מסמך מאוחר יותר (תוכנית בארכיון או סעיף במסמך העיצוב) תיעד החלטה אחרת. מקרים כאלה הוצאו מהתוכנית ונרשמו בסוף, ב"הוצאו מהתוכנית".

**המטרה:** האפליקציה מתקרבת להדמיה בצפיפות ובמבנה, בלי עיצוב מחדש. אייל אישר ב-2.12.2026 ("צא לדרך עם סבב ההידוק"). הרקע: השוואה של כל המסכים מול ההדמיה ב-2.12.2026 (`~/studyflow/.superpowers/cook/ROUNDS.md`); הצבע קרוב (77–92), הצפיפות והמבנה רחוקים (44–89).

**הענף וה-worktree:** `s62-ui-tightening` ב-`~/studyflow-manager/worktrees/s62`, מ-`main` ‏5c71025. רק `web/` ו-`docs/` משתנים; אין שינוי בשרת.

## איך החלקים מתחברים

רוב הפער יושב בשלושה רכיבים משותפים, ולכן הם קודם, והמסכים אחריהם:

- **`ui/List.tsx` (`ListRow`)** מצייר היום כל שורה כאריח צבוע (`.task` של סרגל הצד בהדמיה). ההדמיה משתמשת באריח רק ב"Later today" בסרגל הצד; בכל רשימה בתוך כרטיס היא משטח אחד עם קו דק בין שורות (`.rows` ו-`.r`). שבעה מסכים צורכים את `ListRow` (רשימת המבחנים, שורות המשימה והחומרים במסך המבחן, שתי רשימות באונבורדינג, "התוכנית מוכנה", הארכיון בהתקדמות, התצוגה המקדימה של הניתוח), ולכן תיקון אחד ברכיב מתקן את כולם (Task 1). סרגל הצד של היומן (`calendar/TodayTasks.tsx`) לא משתמש ב-`ListRow` ונשאר אריח, כמו בהדמיה.
- **`ui/Card.tsx`** מקבל prop של ריפוד, כי שני מסכים צריכים ריפוד אחר מ-16px (הכרטיס של האונבורדינג 14px, כרטיס רשימת המבחנים 4px למעלה ולמטה), ושתי מחלקות `padding` על אותו אלמנט מוכרעות לפי סדר ה-stylesheet ולא לפי סדר המחלקות (מסמך העיצוב 5.8).
- **העוגן של Archi** (`companion/ArchiAnchor.tsx`) צף בפינה. כלל אחד, token של ריווח, אומר כמה מקום כל אזור שנגלל משאיר בסופו כדי שאפשר יהיה לגלול כל שורה אל מחוץ לעוגן (Task 8).

אחרי הרכיבים, משימה לכל מסך או מצב, ובסוף ריצת צילומים מלאה ועדכון מסמך העיצוב.

## Global Constraints

- **הערכים מההדמיה, verbatim.** כל ערך בתוכנית הזו נלקח מה-CSS של `all-screens.html` או מ-token של `design-language.md`; מפתח לא ממציא ערך. כשהערך של ההדמיה (12.5px, 13.5px) נמצא מחוץ לסולם הכתב, הוא ממופה ל-token הקרוב שהאפליקציה כבר ממפה אליו (`text-small`, 14px), כמו בכל המוצר.
- **השורה השטוחה (`.r` ו-`.rows` של ההדמיה):** `display:flex; align-items:center; gap:12px; padding:11px 0; min-height:52px`, ובין שורה לשורה `border-top:1px solid var(--line)` (על כל שורה חוץ מהראשונה). ב-Tailwind: `flex min-h-13 items-center gap-3 py-[11px] border-t border-line first:border-t-0`.
- **יעד מגע 44px** (`min-h-touch`, ‏`size-touch`) לא יורד בשום מקום בגלל ההידוק. איפה שההדמיה קטנה מ-44px לדבר שלוחצים עליו (שורת הגדרה של 40px), עולים ל-44px.
- **אפס אימוג׳י; אייקון רק מ-`web/src/ui/icons/`**, בגודל 18px בכפתור (מסמך העיצוב 5.7).
- **אין עברית ב-`web/src`** חוץ מבדיקות ונתוני דמה. כל טקסט חדש שהמשתמש רואה נכנס ל-`web/src/i18n/`; בתוכנית הזו אין טקסט חדש, רק שימוש בקיים.
- **תוכן משתמש** דרך `UserText` (`truncate` לשורה אחת שנחתכת בסוף הלוגי שלה).
- **כפתור ראשי אחד לכל היותר במסך או בכרטיס** (מסמך העיצוב 5.3).
- **כל משימה מסתיימת כך**, מתוך `web/`, וכולן עוברות:
  - `npm test`
  - `npm run lint`
  - `npm run typecheck`
  - `SHOTS_STRICT=1 npm run shots -- --filter <id>` לכל scene שהמשימה נוגעת בו (הריצה הראשונה עם build, הבאות עם `--no-build`). המשימה מפרטת את ה-filters. `SHOTS_STRICT=1` נכשל על גלילה אופקית, יעד קטן מ-44px והפרת axe; אף אחד מהם לא נשבר בגלל ההידוק.
- **commit אחד לכל משימה**, בעברית עם מונחים באנגלית, וקבצים לפי שם (`git add <path>`).
- **בדיקה לפני קוד:** הבדיקות שבסעיף "בדיקות קודם" נכתבות או מתעדכנות, נכשלות, ורק אז המימוש.
- באג שלא קשור למשימה לא מתוקן; הוא נרשם בדוח של המפתח.

## סדר ותלויות

המשימות רצות אחת אחרי השנייה, בסדר הזה. כמה מהן נוגעות באותם קבצים (`exam/ExamsPage.tsx` ב-1, 2, 6, 7; ‏`ui/states.tsx` ב-1 ו-7; ‏`onboarding/BuildingStep.tsx` ב-2 ו-9; ‏`onboarding/OnboardingLayout.tsx` ב-3 ו-9), ולכן אין הרצה במקביל.

| Task | כותרת | model | תלוי ב- |
| --- | --- | --- | --- |
| 1 | שורה שטוחה ב-`ListRow` | sonnet | — |
| 2 | שורה אחת לשם ולשורת המשנה, ותג הימים | sonnet | 1 |
| 3 | ריפוד של `Card`, וצפיפות האונבורדינג | haiku | 1 |
| 4 | ה-`Stepper` של השעות | sonnet | 3 |
| 5 | שורות ההעדפות בהגדרות | haiku | 4 |
| 6 | המצב הריק של המבחנים | sonnet | 2 |
| 7 | מצב השגיאה ברשימת המבחנים | haiku | 6 |
| 8 | המקום של העוגן בסוף כל גלילה | sonnet | — (אחרי 7 בסדר) |
| 9 | הכפתור הראשי בתחתית: כניסה ו"התוכנית מוכנה" | sonnet | 3 |
| 10 | צילומים מלאים ומסמך העיצוב | sonnet | 1–9 |

---

### Task 1: שורה שטוחה ב-`ListRow`

**model:** `sonnet`. רכיב משותף עם שבעה צרכנים ושתי בדיקות קיימות שקובעות את המראה הישן; צריך לעקוב אחרי כל צרכן בצילום.

**למה:** בהדמיה רשימה בתוך כרטיס היא משטח אחד עם קו בין שורות (`.rows > * + *{border-top:1px solid var(--line)}`, ‏`.r{…padding:11px 0;min-height:52px}`), והאריח (`.task`) שמור לסרגל הצד. היום כל `ListRow` הוא אריח `bg-canvas` בתוך כרטיס, וזה נראה כמו כרטיס בתוך כרטיס (C1, C2, C3, A2, A3, A7).

**קבצים:**
- `web/src/ui/List.tsx`
- `web/src/ui/states.tsx` (רק `SkeletonRow`)
- `web/src/onboarding/MaterialItem.tsx` (רק ה-import וה-`li` של `kindControl`)
- `web/src/exam/TaskRow.tsx` (רק ה-`li` של מצב העריכה)
- `web/src/exam/TaskList.tsx` (רק ה-`className` של `List` ב-`Group`)
- הבדיקות: `web/src/ui/display.test.tsx`, ‏`web/src/ui/states.test.tsx`

**בדיקות קודם:**
- `display.test.tsx` (הבדיקה שבשורות 180–192 היום): כל שורה עם `min-h-13`, ‏`py-[11px]`, ‏`border-t`, ‏`border-line`, ‏`first:border-t-0`, ובלי `bg-canvas`, ‏`rounded-[12px]`, ‏`mt-1.5`. ההערה בבדיקה מתעדכנת ל"a line between rows, no tile".
- `states.test.tsx` (שורות 33–36): השורה של השלד עם אותן מחלקות (`min-h-13`, ‏`py-[11px]`, ‏`border-t`, ‏`border-line`, ‏`first:border-t-0`) ובלי `bg-canvas`.

**מה עושים:**
1. ב-`List.tsx`: הקבוע `ROW_TILE` מתחלף ב-`ROW_FLAT = 'py-[11px] border-t border-line first:border-t-0'` (שם חדש, כי הוא כבר לא אריח), ו-`ROW = cx('flex min-h-13 items-center gap-3', ROW_FLAT)`. ההערה מעל מתעדכנת: השורה היא ה-`.r` של ההדמיה בתוך `.rows`; האריח `.task` הוא של סרגל הצד בלבד (`calendar/TodayTasks.tsx`).
2. ה-`STRETCHED` נשאר כמו שהוא (`after:rounded-[12px]` לטבעת הפוקוס). ה-hover (`hover:bg-surface-muted`) נשאר.
3. ההערה של `detailsWide` (`-my-2.5`) מתעדכנת: היעדים של 44px נכנסים 10px לריפוד של 11px של השורה.
4. `SkeletonRow` ב-`states.tsx`: `className="flex min-h-13 items-center gap-3 py-[11px] border-t border-line first:border-t-0"`, וההערה "The same row as a ListRow: 52px, a line between rows".
5. `MaterialItem.tsx`: ה-import של `ROW_TILE` מתחלף ב-`ROW_FLAT`, וה-`li` של `kindControl` הוא `cx(ROW_FLAT, 'flex flex-col gap-1')`.
6. `TaskRow.tsx`, ה-`li` של העריכה: `border-b border-line py-2` ← `border-t border-line py-2 first:border-t-0`, כדי שהקו יהיה באותו צד כמו בשורות.
7. `TaskList.tsx`, ב-`Group`: `className="border-t border-line pt-2"` ← `className="border-t border-line"` (בהדמיה `.rows` של הנושא הוא `margin-top:6px;border-top`, והריפוד של השורה עצמה נותן את האוויר).

**קריטריונים לקבלה:**
- בצילומים `exams-data`, ‏`exam-active`, ‏`exam-materials-open`, ‏`onboarding-exams-data`, ‏`onboarding-materials-data`, ‏`onboarding-ready`, ‏`progress-data` (הארכיון) אין אריח צבוע בתוך כרטיס: השורות על המשטח של הכרטיס, עם קו דק ביניהן ובלי קו מעל הראשונה.
- הסרגל של היומן במחשב ("Later today", ‏`calendar-day-desktop`) לא השתנה.
- הפקודות: `npm test`, ‏`npm run lint`, ‏`npm run typecheck`; ‏`SHOTS_STRICT=1 npm run shots -- --filter exam` (תופס את `exam-*` ואת `exams-*`), ואז עם `--no-build`: ‏`--filter onboarding`, ‏`--filter progress`, ‏`--filter calendar-day-desktop`.

---

### Task 2: שורה אחת לשם ולשורת המשנה, ותג הימים

**model:** `sonnet`. שלושה מסכים ורכיב אחד, עם `UserText truncate` ובדיקה קיימת של התג.

**למה:** בהדמיה שם של מבחן הוא `ut` (שורה אחת, ellipsis בסוף), ושורת המשנה לא נשברת לשתיים. התג "in N days" הוא `.chip` בלי מסגרת: `padding:3px 9px;font-size:12.5px;font-weight:500`, רקע ה-soft של המבחן וטקסט `ink`. ב"התוכנית מוכנה" מספר המשימות יושב בסוף השורה (`.end num`), לא בשורה נפרדת. (צבע התג לא משתנה ב-scope הזה.)

**קבצים:**
- `web/src/ui/ExamMark.tsx` (רק `ExamChip`)
- `web/src/exam/ExamsPage.tsx` (רק `ExamRow`, ‏`ArchivedRow` וה-`Card` של הרשימות)
- `web/src/onboarding/ExamsStep.tsx` (רק ה-`ListRow` של המבחנים וה-`List` שלו)
- `web/src/onboarding/BuildingStep.tsx` (רק `Summary`)
- (ה-`Card` של הרשימות לא משתנה כאן; Task 3 מעביר לו `padding="list"`.)
- הבדיקות: `web/src/ui/s34.test.tsx`, ‏`web/src/exam/ExamsPage.test.tsx`, ‏`web/src/onboarding/ExamsStep.test.tsx`, ‏`web/src/onboarding/BuildingStep.test.tsx`

**בדיקות קודם:**
- `s34.test.tsx` (שורה 301): `ExamChip` עם `examColor(1).soft`, ‏`text-ink`, ‏`rounded-full`, ‏`tabular-nums`, ‏`text-small`, ‏`font-medium`, ‏`px-[9px]`, ‏`py-0.5`, ו**בלי** `border` ובלי `examColor(1).line`. שם הבדיקה: "ExamChip is a pill in the soft colour of the exam, with no line, and ink text".
- `ExamsPage.test.tsx`: שם המבחן בשורה הוא `[data-user-text]` עם המחלקה `user-text-truncate`; שורת התאריך (הטקסט "… of the plan done" או "No tasks yet") בתוך אלמנט עם `truncate`.
- `ExamsStep.test.tsx`: שם המבחן עם `user-text-truncate`; שורת "<date>. Difficulty: <level>" **בלי** `truncate` (היא יכולה להישבר, כדי שרמת הקושי לא תיעלם ב-ellipsis; החלטת המנהל, 2.12.2026); וה-`List` של המבחנים עם `border-y` ו-`border-line`.
- `BuildingStep.test.tsx`: במבחן `analyzed`, "8 tasks" נמצא בתוך השורה אבל לא בתוך אלמנט שורת המשנה (`text-small text-ink-muted` שמתחת לשם), אלא בסוף השורה; במבחן `failed` ההודעה עדיין בשורת המשנה.

**מה עושים:**
1. `ExamChip`: ‏`className={cx('inline-flex items-center rounded-full px-[9px] py-0.5 text-small font-medium whitespace-nowrap text-ink tabular-nums', colour.soft)}`. בלי `border` ובלי `colour.line`. ההערה: "a pill in the soft colour of the exam, no line (the prototype's .chip: 3px 9px, 500)". הגובה יוצא 23.6px (שורה של 19.6 ועוד 2px למעלה ולמטה), מול 23.5px בהדמיה.
2. `ExamRow` ו-`ArchivedRow`: ‏`title={<UserText truncate>{exam.name}</UserText>}`. ב-`ExamRow` ה-`<span>` של השורה הוא `<span className="block truncate">`; ב-`ArchivedRow` אותו דבר.
3. `ExamsStep`: ‏`title={<UserText truncate>{exam.name}</UserText>}`; שורת המשנה נשארת `<span className="tabular-nums">` בלי `truncate`. *למה כאן בלבד:* ב-390 ה-ellipsis היה מסתיר את רמת הקושי ("Difficult…"), שהיא מה שהמשתמש בחר; המנהל קבע ב-2.12.2026 שרק כאן השורה נשברת, ובכל שאר המשימה שורה אחת עם ellipsis. ה-`List`: ‏`className="mt-3 border-y border-line"` (ההדמיה: `.rows` עם `border-top` ו-`border-bottom` מסביב לשורות).
4. `BuildingStep` ‏`Summary`: ‏`title={<UserText truncate>{examName(exam.exam_id)}</UserText>}`. במבחן `analyzed` השורה `en.building.examTasks(exam.tasks)` יוצאת משורת המשנה ועוברת ל-`trailing={<span className="text-small text-ink-muted tabular-nums">…</span>}`. `skipped`, ‏`failed`, האזהרות וה-`Disclosure` של הפערים נשארים בשורת המשנה.
5. `ListRow` לא משתנה: הוא כבר נותן `min-w-0` לעמודת הטקסט, ולכן `truncate` בתוכה עובד.

**קריטריונים לקבלה:**
- `exams-data` ב-390: "פיתוח משחקים (Unity)" בשורה אחת עם ellipsis בסוף; התג בלי מסגרת.
- `onboarding-exams-data` ב-390: כל מבחן בשורת שם אחת; שורת המשנה שלמה (גם בשתי שורות), ורמת הקושי נראית; הרשימה בין שני קווים.
- `onboarding-ready` ב-390: "8 tasks" בקצה השורה, מיושר לשם.
- הפקודות הגלובליות; ‏`SHOTS_STRICT=1 npm run shots -- --filter exams`, ואז `--no-build` עם `--filter onboarding-exams` ו-`--filter onboarding-ready`.

---

### Task 3: ריפוד של `Card`, וצפיפות האונבורדינג

**model:** `haiku`. prop אחד לרכיב, ושלושה שינויי מחלקות עם ערכים מדויקים.

**למה:** בהדמיה הכרטיס של התשובה באונבורדינג הוא `.answer{padding:14px}`, המשפט של Archi לידו הוא `.lead p{font-size:13.5px;margin-top:6px}`, הפסקה שמתחתיו `.leadp{font-size:13.5px;padding:8px 0 10px}`, ובין שדה לשדה 10px (`.lbl{margin-bottom:6px}`, ‏`.field{margin-bottom:10px}`). כרטיס רשימת המבחנים הוא `.card` עם `padding:4px 16px`. באפליקציה הכול 16px וגוף 16px, ולכן הטופס של שלב 1 לא נכנס במסך (A2, A3).

**קבצים:**
- `web/src/ui/Card.tsx`
- `web/src/ui/ArchiLead.tsx`
- `web/src/onboarding/OnboardingLayout.tsx` (רק ה-`<Card>` של התשובה)
- `web/src/onboarding/ExamsStep.tsx` (רק ה-`className` של ה-`Form`)
- `web/src/exam/ExamsPage.tsx` (רק שני ה-`<Card>` של הרשימות)
- הבדיקות: בדיקה של `Card` (בקובץ שבו `Card` כבר נבדק, `web/src/ui/display.test.tsx` או `s28.test.tsx`; מפתח מחפש `describe('Card'`), ‏`web/src/onboarding/OnboardingLayout.test.tsx`

**בדיקות קודם:**
- `Card` בלי `padding`: ‏`p-card`. עם `padding="answer"`: ‏`p-3.5` ובלי `p-card`. עם `padding="list"`: ‏`px-card` ו-`py-1`, ובלי `p-card`.
- `OnboardingLayout.test.tsx`: הכרטיס של התשובה (`[data-part="answer"]` > הכרטיס) עם `p-3.5`. משפט ה-`context` ב-`text-small`, וה-`below` ב-`text-small` עם `border-t`.

**מה עושים:**
1. `Card`: prop חדש `padding?: 'card' | 'answer' | 'list'` (ברירת מחדל `'card'`), טבלה `PADDING = { card: 'p-card', answer: 'p-3.5', list: 'px-card py-1' } as const`, וה-`p-card` הקבוע במחלקות מתחלף ב-`PADDING[padding]`. הערה: "answer: the .answer of the onboarding (14px); list: a card that holds only rows (.card with 4px 16px). One prop, because two padding classes on one element are settled by the stylesheet, not by the class list."
2. `ArchiLead`: ה-`context`: ‏`mt-1.5 text-body text-ink-muted` ← `mt-1.5 text-small text-ink-muted`. ה-`below`: ‏`text-body` ← `text-small` (שאר המחלקות, `border-t border-line pt-2 pb-2.5 text-ink-muted`, נשארות).
3. `OnboardingLayout`: ‏`<Card>{children}</Card>` ← `<Card padding="answer">{children}</Card>`.
4. `ExamsStep`, ה-`Form`: ‏`className="mt-4 flex flex-col gap-5"` ← `className="mt-4 flex flex-col gap-2.5"`.
5. `ExamsPage`: שני ה-`<Card>` שעוטפים `List` (המבחנים והארכיון) מקבלים `padding="list"`.

**קריטריונים לקבלה:**
- `onboarding-exams-data` ב-390: מ"Exam name" עד "Add exam" נכנס בגובה החלון מעל הפס התחתון, או קרוב לזה יותר מקודם (מספר הפיקסלים שנחסכו נכתב בדוח).
- `onboarding-materials-data`: "They’re optional…" ב-14px.
- `exams-data`: 4px בין קצה הכרטיס לשורה הראשונה (ועוד 11px של השורה).
- הפקודות הגלובליות; ‏`SHOTS_STRICT=1 npm run shots -- --filter onboarding`, ואז `--no-build --filter exams`.

---

### Task 4: ה-`Stepper` של השעות

**model:** `sonnet`. נוגע ב-token חדש, בכלי הצילום (רשימת החריגים) ובשני מסכים (שלב 3 וההגדרות).

**החלטה (המנהל, 2.12.2026):** ‏36px נכנס כחריג מתועד שלישי לסולם הכתב, כי ההדמיה היא הסמכות המחייבת של ה-scope הזה.

**למה:** בהדמיה (שלב 3, "How many hours a day") הכפתורים הם `width:46px;height:46px;border-radius:50%;border:1px solid var(--line-strong);background:var(--field)` עם אייקון 20px, הרווח `gap:22px`, והמספר `font-size:36px;font-weight:700;line-height:1;min-width:128px;text-align:center`. באפליקציה הכפתורים 44px בלי מסגרת על `surface-muted`, והמספר 26px (A4). 36px אינו בסולם, ולכן הוא נכנס כחריג מתועד שלישי, כמו הטיימר (44px) והלוגו (30px).

**קבצים:**
- `web/src/ui/Stepper.tsx`
- `web/src/index.css` (token)
- `web/shots/run/checks.ts` (‏`DOCUMENTED`)
- הבדיקות: הבדיקה של `Stepper` (מפתח מחפש `describe('Stepper'` תחת `web/src/ui/`), ‏`web/shots/run/checks.test.ts`

**בדיקות קודם:**
- `Stepper`: כל אחד משני הכפתורים עם `size-[46px]`, ‏`rounded-full`, ‏`border`, ‏`border-line-strong`, ‏`bg-field`; כבוי (בקצה): ‏`data-[disabled]:border-line`, ‏`data-[disabled]:bg-surface-muted`, ‏`data-[disabled]:text-ink-muted`. הערך בתוך `output`: אלמנט עם `text-stepper`, ‏`font-bold`, ‏`min-w-32`, ‏`text-center`, ו-`data-scale-exception="stepper"`. הקבוצה עם `gap-[22px]`.
- `checks.test.ts`: טקסט של 36px עם `exception: 'stepper'` לא נספר ב-`offScaleText` ומופיע ב-`documentedExceptions`; טקסט של 36px בלי סימון נספר.

**מה עושים:**
1. `index.css`, ליד `--text-timer`: ‏`--text-stepper: 2.25rem;` ו-`--text-stepper--line-height: 1;`, עם הערה: "The number of the Stepper (36px, the prototype's hours question): a documented exception, design-language section 3 and 12."
2. `checks.ts`: ‏`DOCUMENTED = { timer: 44, stepper: 36 }`.
3. `Stepper.tsx`, ‏`STEP_BUTTON`: ‏`'inline-flex size-[46px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-field text-ink transition-colors duration-(--duration-fast)'`; ה-hover וה-pressed נשארים (`brand-soft`, ‏`brand-strong`); הכבוי: ‏`data-[disabled]:cursor-not-allowed data-[disabled]:border-line data-[disabled]:bg-surface-muted data-[disabled]:text-ink-muted` (מסמך העיצוב 5.3: כבוי הוא `surface-muted` עם `ink-muted` ו-`border-line`). ההערה מעל מתעדכנת: "The round buttons of the mockup's hours question: 46px, a line-strong border on the field white".
4. האייקון בכפתור: ‏`size={20}`.
5. הקבוצה: ‏`gap-5` ← `gap-[22px]`.
6. הערך: ‏`<span data-scale-exception="stepper" className="block min-w-32 text-center text-stepper font-bold text-ink tabular-nums">`.

**קריטריונים לקבלה:**
- `onboarding-schedule-data` ב-390: שני עיגולים עם מסגרת על לבן, "4 hours" גדול, בשורה אחת.
- `settings-open` (שורת "Hours a day" פתוחה, אם ה-scene פותח אותה; אחרת `settings-data`): אותו `Stepper` נכנס ברוחב הכרטיס בלי גלילה אופקית.
- ב-`report.md` של הצילומים 36px מופיע תחת החריגים המתועדים ולא תחת "off scale".
- הפקודות הגלובליות; ‏`SHOTS_STRICT=1 npm run shots -- --filter onboarding-schedule`, ואז `--no-build --filter settings`.

---

### Task 5: שורות ההעדפות בהגדרות

**model:** `haiku`. variant אחד ל-`CollapsibleSection` וצרכן אחד.

**למה:** בהדמיה שורת העדפה היא `.set .r{min-height:40px;padding:6px 0}` עם התווית במשקל רגיל, והערך מימין ב-muted. באפליקציה כל שורה היא כותרת של 56px (`min-h-14`) ב-600, ולכן הכרטיס כבד וארוך (C5). השורה היא כפתור, ולכן הגובה עולה ל-44px (`min-h-touch`) ולא 40px.

**קבצים:**
- `web/src/ui/CollapsibleSection.tsx`
- `web/src/settings/PreferencesForm.tsx` (רק הפונקציה `row`)
- הבדיקות: הבדיקה של `CollapsibleSection` (מפתח מחפש `describe('CollapsibleSection'` תחת `web/src/ui/`), ‏`web/src/settings/SettingsPage.test.tsx`

**בדיקות קודם:**
- `CollapsibleSection` עם `variant="row"`: הכפתור עם `min-h-touch` ובלי `min-h-14`; הכותרת (`span` של ה-title) עם `font-normal` ובלי `font-semibold`; ה-`Disclosure` עם `border-t border-line` כמו `line`. בלי ה-variant: ‏`min-h-14` ו-`font-semibold`, כמו היום.
- `SettingsPage.test.tsx`: הכפתור של "Hours a day" עם `min-h-touch`.

**מה עושים:**
1. `CollapsibleSection`: ה-`variant` מקבל ערך שלישי, `'row'`: שורה בתוך כרטיס של טופס (ההעדפות). הוא מתנהג כמו `'line'` (קו מעל, `scroll-mt-4`), חוץ מהכפתור: ‏`min-h-touch` במקום `min-h-14`, והכותרת `font-normal` במקום `font-semibold`. ההערה של ה-prop מתעדכנת: "row (S62): a preference inside a form card, the .set .r of the prototype: 44px, the label in normal weight".
2. `PreferencesForm`, ב-`row()`: ‏`<CollapsibleSection variant="row" level={3} …>`.

**קריטריונים לקבלה:**
- `settings-data` ב-390 וב-1280: שש שורות ההעדפות בגובה 44px, התווית במשקל 400, הערך והחץ כמו היום; הכרטיס קצר בכ-72px מקודם (6 × 12px).
- `settings-open`: שורה פתוחה עדיין מציגה את הפקד שלה מתחתיה.
- הפקודות הגלובליות; ‏`SHOTS_STRICT=1 npm run shots -- --filter settings`.

---

### Task 6: המצב הריק של המבחנים

**model:** `sonnet`. מבנה חדש למסך אחד, ובדיקות קיימות של הכותרת והכפתור.

**למה:** בהדמיה ("Empty: exams") מצב ריק מיושר לשמאל: Archi `intentions` בגובה 230px בתוך מיכל עם `border-bottom:1px solid var(--line);padding-left:8px`, מתחתיו כותרת ב-sans מודגש (`.h1`), שורה אחת ב-muted, וכפתור ראשי אחד עם `plus` ו-"New exam", ‏`align-self:flex-start`. באפליקציה הכול ממורכז, הכותרת בגופן הלוגו (Amatic SC, 34px), ו-Archi בכל הרוחב (C6). המצב הריק של היומן (B11) לא כאן: S32 רשם את הכפתור הממורכז שלו כסטייה שהתקבלה (ראו "הוצאו מהתוכנית").

**קבצים:**
- `web/src/exam/ExamsPage.tsx` (רק `EmptyExams`)
- הבדיקות: `web/src/exam/ExamsPage.test.tsx`

**בדיקות קודם:**
- ה-`h1` "No exams yet" עם `text-display` ו-`font-bold`, ובלי `font-display`; העמודה בלי `items-center` ובלי `text-center`; הכפתור בשם "New exam" (`en.exam.list.newExam`).

**מה עושים** (ה-`useArchiInContent` וה-`document.title` נשארים):
- העטיפה: ‏`<div className="flex flex-col items-start">`.
- Archi: ‏`<div className="w-full border-b border-line ps-2"><div className="w-[233px]"><Archie mood="intentions" size="card" eager /></div></div>`. *למה 233px:* הגזירה של `intentions` היא 653×645 (`archie/moods.ts`), ולכן גובה 230px של ההדמיה הוא רוחב של 233px; `size="card"` ולא `scene`, כי `scene` ממרכז את עצמו (`mx-auto`).
- הכותרת: ‏`<h1 tabIndex={-1} className="mt-4.5 text-display font-bold text-ink outline-none">` (ה-`h1` של המסך, ולכן `text-display` ב-700, מסמך העיצוב 3; ההדמיה כותבת 22px, שאין לו token). `margin-top:18px` של ההדמיה הוא `mt-4.5`.
- השורה: ‏`<p className="mt-1 text-body text-ink-muted">` (`margin:4px 0 18px`).
- הכפתור: ‏`<Button className="mt-4.5" onPress={onAdd}><Plus aria-hidden="true" size={18} strokeWidth={ICON_STROKE} />{t.list.newExam}</Button>`.

**קריטריונים לקבלה:**
- `exams-empty` ב-390 וב-1280: הכול מיושר לשמאל, קו דק מתחת לאיור, הכותרת ב-Rubik מודגש, כפתור ראשי אחד עם `+` בקצה ההתחלה.
- העוגן עדיין לא מוצג (`useArchiInContent`).
- `calendar-empty` לא השתנה.
- הפקודות הגלובליות; ‏`SHOTS_STRICT=1 npm run shots -- --filter exams-empty`.

---

### Task 7: מצב השגיאה ברשימת המבחנים

**model:** `haiku`. שינוי של `variant` בשני מקומות, עם בדיקה לכל אחד.

**למה:** כשהרשימה לא נטענה, הפעולה שהמסך קיים בשבילה היא "Try again". היום הוא משני, ו-"New exam" בכותרת ראשי ובולט ממנו (`exams-error`). מסמך העיצוב 5.3: כפתור ראשי אחד, לפעולה האחת של המסך.

**קבצים:**
- `web/src/ui/states.tsx` (רק `ErrorState`)
- `web/src/exam/ExamsPage.tsx` (רק ה-`action` של `PageHeader`)
- הבדיקות: `web/src/ui/states.test.tsx`, ‏`web/src/exam/ExamsPage.test.tsx`

**בדיקות קודם:**
- `ErrorState` עם `figure` ו-`onRetry`: הכפתור "Try again" עם המחלקות של `primary` (`bg-brand`). בלי `figure`: עם המחלקות של `secondary`, כמו היום.
- `ExamsPage` כש-`GET /exams` נכשל: "New exam" קיים, עם המחלקות של `secondary`; "Try again" עם של `primary`. כשהרשימה נטענה: "New exam" ראשי, כמו היום.

**מה עושים:**
1. `ErrorState`: ‏`<Button variant={hasFigure ? 'primary' : 'secondary'} onPress={onRetry}>`. הערה: "A screen-wide error (figure) has nothing else to do: trying again is its one primary action. Inside a card it stays secondary, beside the card's own actions."
2. לפני השינוי, המפתח בודק את שני הצרכנים האחרים של `figure` (`exam/ExamPage.tsx`, ‏`calendar/CalendarPage.tsx`): אם באחד מהם יש כפתור ראשי אחר על המסך בזמן השגיאה, הוא נעצר ומדווח (לא אמור להיות; השגיאה שם מחליפה את כל המסך).
3. `ExamsPage`: ‏`<Button variant={exams.isError ? 'secondary' : 'primary'} onPress={open}>`. הערה: "While the list failed, Try again is the primary action and New exam steps back."

**קריטריונים לקבלה:**
- `exams-error` ב-390 וב-1280: "Try again" ירוק מלא, "New exam" בקו; ‏`calendar-error` ו-`exam-error`: "Try again" ירוק, ואין כפתור ראשי שני.
- הפקודות הגלובליות; ‏`SHOTS_STRICT=1 npm run shots -- --filter error`.

---

### Task 8: המקום של העוגן בסוף כל גלילה

**model:** `sonnet`. token אחד, שלושה צרכנים בשלד וביומן, ומדידה בצילומים.

**למה:** העוגן של Archi צף בפינת הסוף (‏56px על הסרגל התחתון בטלפון; 72px, 4px מעל תחתית החלון, מ-`lg`). ההדמיה כותבת את הכלל ללוח בטלפון: הוא לא מכסה תיבת סימון. הכלל היחיד שעובד בכל מסך הוא שכל אזור שנגלל משאיר בסופו מקום בגובה העוגן, כך שכל שורה, גם האחרונה, אפשר לגלול אל מחוץ לו. כיסוי באמצע גלילה נשאר, כמו בכל פקד צף, וזה מכוון. המדידה בקוד:
- **מתחת ל-`lg`:** ‏`main` משאיר `7rem` (112px), והעוגן מגיע ל-113px מהתחתית (56px הסרגל, 1px הקו, 56px העוגן): חסר פיקסל.
- **מ-`lg`, במסך שאינו היומן:** ‏`main` משאיר `lg:pb-12` (48px), והעוגן תופס 76px (72px ועוד 4px): השורה האחרונה של ההגדרות, מסך המבחן וההתקדמות נשארת תחתיו גם בסוף הגלילה. זה הכיסוי האמיתי.
- **היומן במחשב:** ה-scroller משאיר `pb-20` (80px), מספיק בפיקסלים, אבל בלי קשר לעוגן.

ה-toast כבר יושב מעליו ב-`7.5rem`: 3.5rem הסרגל, 3.5rem העוגן, וחצי rem אוויר (`ui/toast.tsx`). אותו חשבון הופך ל-token, וכולם קוראים ממנו.

**קבצים:**
- `web/src/index.css` (שני tokens)
- `web/src/app/AppShell.tsx` (רק ה-`className` של `main`)
- `web/src/calendar/CalendarPage.tsx` (רק ה-`div` עם `data-calendar-scroller`)
- `web/src/ui/toast.tsx` (רק ה-`bottom` של `lifted`)
- הבדיקות: `web/src/app/AppShell.test.tsx`, ‏`web/src/ui/toast.test.tsx`, ובדיקה של היומן שכבר בודקת את ה-scroller (מפתח מחפש `data-calendar-scroller` בבדיקות)

**בדיקות קודם:**
- `AppShell.test.tsx`: ב-`/settings`, ‏`main` עם `pb-[calc(var(--spacing-anchor-clear)+env(safe-area-inset-bottom))]` ועם `lg:pb-anchor-clear-lg`, ובלי `lg:pb-12`.
- `toast.test.tsx`: ‏`ToastRegion lifted` עם `bottom-[calc(env(safe-area-inset-bottom)+var(--spacing-anchor-clear))]`.
- היומן במחשב: ה-scroller עם `pb-anchor-clear-lg` ובלי `pb-20`.

**מה עושים:**
1. `index.css`, ב-`@theme` ליד `--spacing-bottombar`:
   - `--spacing-anchor-clear: 7.5rem;` עם הערה: "What every scrolling area keeps under its end below lg, so the last row can scroll clear of Archi's anchor: the bottom bar (3.5rem), his 3.5rem on it, and half a rem of air. The toast stands at the same height."
   - `--spacing-anchor-clear-lg: 5.25rem;` עם הערה: "The same from lg, where he stands on the bottom edge of the window: his 4.5rem (72px), lifted 0.25rem, and half a rem of air."
2. `AppShell`, ‏`main`: ‏`!bare && 'pb-[calc(7rem+env(safe-area-inset-bottom))]'` ← `!bare && 'pb-[calc(var(--spacing-anchor-clear)+env(safe-area-inset-bottom))]'`; ו-`'mx-auto max-w-3xl px-page py-section lg:pb-12'` ← `'mx-auto max-w-3xl px-page py-section lg:pb-anchor-clear-lg'`. ההערה מעל `main` מתעדכנת: הריווח בא מה-token, והוא מספיק גם לפס הפעולות של האונבורדינג (68px ועוד ה-safe-area).
3. `CalendarPage`, ה-scroller במחשב: ‏`pb-20` ← `pb-anchor-clear-lg`.
4. `toast.tsx`: ‏`'bottom-[calc(env(safe-area-inset-bottom)+7.5rem)] lg:bottom-4'` ← `'bottom-[calc(env(safe-area-inset-bottom)+var(--spacing-anchor-clear))] lg:bottom-4'`; ההערה בשורות 57–58 מפנה ל-token.
5. בלי שינוי: הבר של "Today’s blocks" (`calendar/TasksSheet.tsx`) כבר נגמר 70px לפני הקצה (`end-[4.375rem]`, כמו `.peek` של ההדמיה), ו-`pb-16` של היומן בטלפון נשאר.

**קריטריונים לקבלה:**
- בצילומי העמוד המלא (`full`) של `settings-data`, ‏`exam-active` ו-`progress-data` ב-1280: הקצה התחתון של השורה האחרונה (החץ, ה-"…", תיבת הסימון) מעל הקצה העליון של העוגן. אותו דבר ב-390.
- `calendar-day-desktop` (העמוד המלא): הבלוק האחרון של היום נגלל אל מעל העוגן.
- `calendar-done-toast`: ה-toast באותו מקום כמו לפני השינוי.
- הפקודות הגלובליות; ‏`SHOTS_STRICT=1 npm run shots -- --filter settings-data`, ואז `--no-build` עם `--filter exam-active`, ‏`--filter progress-data`, ‏`--filter calendar-day-desktop`, ‏`--filter calendar-done-toast`.

---

### Task 9: הכפתור הראשי בתחתית: כניסה ו"התוכנית מוכנה"

**model:** `sonnet`. שני מסכים עם פריסה שונה בטלפון ובמחשב, ושימוש חוזר בפס של האונבורדינג.

**למה:** בהדמיה, בטלפון, הכפתור הראשי של שני המסכים יושב בתחתית (`margin-top:auto;padding-bottom:26px`), בהישג האגודל, והתוכן מעליו. במסך הכניסה הטקסט מיושר לשמאל (אין `text-align:center`), והשורה שמתחת לשם היא `font-size:19px;font-weight:500` בצבע `ink`. זה גם מה ש-S28 החליט (החלטה 7: "מיושרים להתחלה כמו כל מסך אחר, לא ממורכזים"), והאפליקציה סטתה ממנו. באפליקציה הכול ממורכז, השורה ב-muted במשקל 400, והכפתור באמצע המסך (A1, A7).

**קבצים:**
- `web/src/pages/LoginPage.tsx`
- `web/src/onboarding/OnboardingLayout.tsx` (רק הוצאת המחלקות של הפס לקבוע מיוצא)
- `web/src/onboarding/BuildingStep.tsx` (רק `Ready`)
- הבדיקות: `web/src/pages/LoginPage.test.tsx`, ‏`web/src/onboarding/BuildingStep.test.tsx`, ‏`web/src/onboarding/OnboardingLayout.test.tsx`

**בדיקות קודם:**
- `LoginPage.test.tsx`: העמודה של הטקסט בלי `text-center`; ה-tagline (`en.tagline`) עם `text-title`, ‏`font-medium`, ‏`text-ink`, ובלי `text-ink-muted`; הקבוצה של "Continue with Google" עם `mt-auto` ו-`lg:mt-0`; שורת התנאים עם `text-center`.
- `OnboardingLayout.test.tsx`: הפס של הפעולות עם המחלקות של `ACTION_BAR` (הבדיקה הקיימת, אם יש, עוברת לקבוע).
- `BuildingStep.test.tsx`: ב-Ready, "Go to my calendar" בתוך אלמנט עם המחלקות של `ACTION_BAR` (`fixed`, ‏`bottom-0`, ‏`md:sticky`).

**מה עושים:**
1. `OnboardingLayout`: המחרוזת של הפס (`'fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface px-page pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] md:sticky md:bottom-0 md:z-10 md:mt-3 md:bg-canvas md:px-0 md:pt-3 md:pb-4'`) עוברת לקבוע מיוצא `export const ACTION_BAR = …` באותו קובץ, עם ההערה שכבר יש שם, והפס משתמש בו. (ה-`eslint` של `react-refresh/only-export-components` עלול להתלונן על ייצוא שאינו רכיב; אם כן, הקבוע עובר ל-`web/src/onboarding/actionBar.ts` ומיובא משם בשני המקומות.)
2. `Ready` ב-`BuildingStep`: ה-`Button` יוצא מהעמודה אל `<div className={ACTION_BAR}><div className="flex items-center gap-2"><Button className="flex-1 md:flex-none" onPress={onContinue}>…</Button></div></div>`, כמו כל שלב של האונבורדינג. ‏`main` של האונבורדינג כבר משאיר מקום לפס (Task 8). *למה הפס ולא `mt-auto`:* "התוכנית מוכנה" גבוה יותר מהמסך כשיש כמה מבחנים, והפס הוא הכלל שכבר קיים לכפתור הראשי של האונבורדינג.
3. `LoginPage`:
   - `main`: ‏`'mx-auto grid min-h-dvh w-full max-w-5xl content-center gap-8 px-page py-10 lg:grid-cols-2 lg:items-center lg:gap-16'` ← `'mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-8 px-page pt-[calc(1.875rem+env(safe-area-inset-top))] pb-[calc(1.625rem+env(safe-area-inset-bottom))] lg:grid lg:grid-cols-2 lg:content-center lg:items-center lg:gap-16 lg:py-10'` (30px למעלה ו-26px למטה, ה-`padding-top:30px` וה-`padding-bottom:26px` של ההדמיה).
   - העמודה של הטקסט: ‏`'flex flex-col gap-6 text-center lg:text-start'` ← `'flex flex-1 flex-col gap-6 lg:flex-none'`.
   - ה-tagline: ‏`'mx-auto mt-3 max-w-prose text-body text-ink-muted lg:mx-0'` ← `'mt-2.5 max-w-prose text-title font-medium text-ink'` (`margin-top:10px`; 19px של ההדמיה ממופה ל-`text-title`, 20px, כי בסולם אין 19).
   - הקבוצה של הכפתור: ‏`'flex flex-col gap-3'` ← `'mt-auto flex flex-col gap-3 lg:mt-0'`.
   - שורת התנאים: מוסיפים `text-center` (ההדמיה: `text-align:center` מתחת לכפתור). מ-`lg`: ‏`lg:text-start`.
   - ה-`InkButton` נשאר `w-full lg:w-auto lg:self-start`.

**קריטריונים לקבלה:**
- `login-data` ב-390: השם והשורה מיושרים לשמאל, השורה ב-ink במשקל 500, "Continue with Google" בתחתית המסך ו-26px מעליה, התנאים ממורכזים מתחתיו. ב-1280: הפריסה של שני הטורים כמו היום.
- `onboarding-ready` ו-`onboarding-ready-xp0` ב-390: "Go to my calendar" בפס הדבוק בתחתית; ב-1280 בתחתית העמודה כמו בשאר השלבים.
- הפקודות הגלובליות; ‏`SHOTS_STRICT=1 npm run shots -- --filter login`, ואז `--no-build --filter onboarding-ready`.

---

### Task 10: צילומים מלאים ומסמך העיצוב

**model:** `sonnet`. ריצה מלאה וכתיבה מדויקת בעברית במסמך ארוך, בלי קוד חדש.

**למה:** כל משימה צילמה רק את ה-scenes שלה, ב-day. כאן רואים את כל המסכים בשתי הערכות, ומסמך העיצוב מתעדכן בכל ערך שהשתנה, כדי שהוא יישאר המקור.

**קבצים:**
- `docs/design/design-language.md`
- (בלי שינוי ב-`web/src`, אלא אם הריצה המלאה מוצאת כשל שנגרם באחת המשימות 1–9; אז התיקון כאן, בקובץ שבו נוצר, ומדווח.)

**מה עושים:**
1. מתוך `web/`: ‏`SHOTS_STRICT=1 npm run shots -- --theme both` (שני הרוחבים כברירת מחדל). אחר כך `npm test`, ‏`npm run lint`, ‏`npm run typecheck`.
2. מעבר בעין על הצילומים של Dusk בכל scene ששונה (רשימות, תג הימים בלי מסגרת על `surface` של Dusk, ה-`Stepper`, המצב הריק של המבחנים, הכניסה).
3. `design-language.md`:
   - **סעיף 3:** חריג שלישי לסולם: המספר של `Stepper`, ‏36px, ה-token ‏`--text-stepper` (‏`2.25rem`, גובה שורה 1), ‏`data-scale-exception="stepper"`, ו*למה* (ההדמיה של שלב 3).
   - **סעיף 4:** "שורה ברשימה גבוהה לפחות 64px" ← 52px (`min-h-13`, ה-`.r` של ההדמיה), ובטבלת הריווח שני ה-tokens ‏`anchor-clear` (‏7.5rem) ו-`anchor-clear-lg` (‏5.25rem), עם החשבון.
   - **סעיף 5.2:** השורה היא ה-`.r` של ההדמיה בתוך `.rows`: משטח אחד, `py-[11px]`, ‏`min-h-13`, קו `border-line` בין שורות ובלי קו מעל הראשונה; האריח `.task` נשאר רק ב"Later today" של סרגל הצד (`TodayTasks`). *למה (S62):* אריח בתוך כרטיס נראה ככרטיס בתוך כרטיס. ‏`ROW_TILE` נקרא עכשיו `ROW_FLAT`.
   - **סעיף 5.5 / 5.8 (`ExamChip`):** בלי קו, ‏`px-[9px] py-0.5 text-small font-medium`.
   - **סעיף 5.8:** ‏`Card` עם `padding` (`card`, ‏`answer`, ‏`list`); ‏`CollapsibleSection` עם `variant="row"`; ‏`ErrorState` עם `figure`: "Try again" ראשי; ‏`Stepper`: כפתורים של 46px עם `border-line-strong` על `bg-field`, והמספר 36px.
   - **סעיף 6ד:** הכלל של `anchor-clear`: כל אזור שנגלל מתחת לעוגן נגמר במקום בגובה שלו; כיסוי באמצע גלילה מכוון.
   - **סעיף 12:** שורה לחריג `stepper` בטבלת החריגים.
   - מתחת לכל שינוי: "(S62, 2.12.2026)".
4. העברת התוכנית לארכיון היא של המנהל, לא כאן.

**קריטריונים לקבלה:**
- `SHOTS_STRICT=1 npm run shots -- --theme both` עובר בלי כשל; ‏`report.md` בלי גלילה אופקית, בלי יעד קטן מ-44px ובלי הפרת axe חדשה, ו-36px רק תחת החריגים המתועדים.
- ארבע הפקודות עוברות.
- כל ערך שהשתנה ב-Tasks 1–9 כתוב במסמך העיצוב.

---

## הוצאו מהתוכנית

כל פריט מהתקציר של ה-scope שלא נכנס לתוכנית, במקום אחד, עם מה שגובר עליו. רוב הפריטים יצאו כי scope מאוחר מההדמיה (21.11.2026) תיעד החלטה אחרת, והכלל של ה-scope אומר שהחלטה כזו גוברת על ההדמיה. השאר יצאו כי הקוד כבר עושה את מה שהפריט ביקש, או כי מה שהמבקרים ראו בצילום אינו פגם. כל פריט יכול לחזור רק בהחלטה של אייל.

| פריט בתקציר | מה גובר עליו | הפירוט |
| --- | --- | --- |
| 2: שם משימה בשורה אחת במסך המבחן | **S58** (30.11.2026), מסמך העיצוב 5.2 | שם בשתי שורות לכל היותר, ופרטים בשתי שורות, כי בשורה אחת ב-390 ה-focus והמקום ביומן נחתכו. |
| 4: גובה שעה של 50px ברשת בטלפון | **S32 החלטה 3** (22.11.2026), מסמך העיצוב 6א | ‏60px בטלפון בכוונה, כדי שבלוק של חצי שעה יציג שורת כותרת שלמה. |
| 4: הפס הריק מעל השעה הראשונה | **S32 החלטה 3** (גבולות הרשת); אינו פגם | זו השעה הראשונה של יום המשתמש (לפי שעת הקימה). גם בהדמיה אין לה תווית (`hours()` מתחיל ב-`S+1`); שם היא פשוט נגללה החוצה. הגלילה ("עכשיו" בשליש העליון) לא גוללת מעל 0. |
| 5: הפס הדביק חותך תוכן באונבורדינג | אינו פגם (בדיקה בקוד) | `main` משאיר 112px (מ-Task 8: ‏120px) מתחת לתוכן, יותר מגובה הפס (כ-69px). בצילום רואים רק את ראש העמוד. |
| 5: שבוע הזמן התפוס קומפקטי (A5) | **S58**, מסמך העיצוב 5.8 (`WeekPainter`) | שורת שעה של 44px ותיבה בגובה קבוע, בשביל יעד המגע. |
| 7: כרטיסי הרמה והרצף אופקיים בטלפון | **S58** (30.11.2026), בחירה של אייל (אפשרות א'), מסמך העיצוב 6ג | בטלפון הטבעת או העלה מעל המילים, ומ-`sm` לצידן. |
| 7: רצועת 14 הימים כמשבצות מלאות | **S33 החלטה 18** ו-**S60** (ספל התה: **S56**) | עלים: מלא, קו, ספל תה, כך שהמצב נבדל בצורה ולא רק בצבע. |
| 8: המצב הריק של היומן (B11), מיושר לשמאל עם כפתור משני | **S32**, מסמך העיצוב 6א ("סטיות מהצילומים שהתקבלו בלי תיקון") | הכפתור הראשי הממורכז במצב הריק נרשם כסטייה שהתקבלה. החלטת המנהל (2.12.2026): החלק של היומן יוצא מ-Task 6, שנשאר רק עם המצב הריק של המבחנים. |
| 10: Done ראשי במסך המיקוד | **S42 החלטה 8** (25.11.2026), מסמך העיצוב 6ב | Done משני בזמן הטיימר ("סיימתי מוקדם"), וראשי כשהזמן נגמר. |
| 10: קשת התקדמות נראית בטבעת הזמן | הקוד כבר עושה את זה | הקשת קיימת (`ProgressRing`, ‏`stroke-brand-strong`). ה-scene ‏`focus-data` מצלם את המפגש ברגע שהתחיל, ולכן אורכה אפס. |
| 11: Save נראה ראשי וברור לאיזה כרטיס הוא שייך | הקוד כבר עושה את זה; המיקום: **S34 החלטה 15** | הוא ראשי כשיש שינוי (`isDisabled={!dirty}`, ברירת המחדל `primary`) ואפור כשאין. הוא יושב מתחת להעדפות כי Busy time ו-Reminders נשמרים מיד. |
