# S40 — Archi ב': נוכחות הדמות: תוכנית עבודה

נכתב ב-28.11.2026, מול `main` ‏`fd5f2a3` (כולל S33). ענף: `s40-archi-presence`, ‏worktree: `~/studyflow-manager/worktrees/s40`.

**מה בונים:** Archi עומד קבוע בתחתית כל מסך של משתמש מחובר, ולחיצה אחת עליו פותחת גיליון שבו הוא מוביל: מה שיש לו לומר עכשיו (סקירת הבוקר, משימה שלא נכנסה, סיכום היום), הסבר על המסך, טיפ ללמידה ו-"I have free time now". למנוי Pro אותה לחיצה נפתחת על הכניסה לשיחה (השיחה עצמה היא S20).

**השער ממפת הדרכים:** "Archi זמין בכל מסך בלחיצה אחת, בלי רקע כחול ובלי מסגרת, ולחיצה עליו פותחת את התפריט המתאים למנוי".

**המקור המחייב:** `docs/design/2026-11-21-archi-ux-audit.md`, הנחיות 3, 4 ו-8 (גובר על מסמכי עיצוב ישנים), ו-`docs/design/archi-voice.md`.

**אומדן:** כ-15 שעות. **רק `web/`:** אין שינוי ב-`api/`, אין מיגרציה, אין בקשת רשת חדשה.

**תנאי פתיחה:** S38 מוזג ל-`main`, והענף של S40 עבר rebase עליו. המשימות כתובות מול הקוד שלפני S38; הסעיף "קבצים משותפים עם S38" אומר מה לקרוא מחדש.

## איך החלקים מתחברים

```mermaid
flowchart TD
  shell["AppShell (header)"] --> comp["ArchiCompanion<br/>מחזיק: פתוח/סגור"]
  comp --> anchor["ArchiAnchor<br/>הכפתור הקבוע"]
  comp --> sheet["ArchiSheet<br/>home / screen / tip / coach"]
  comp -- "tier" --> tier["useTier(): 'free'"]
  comp -- "readOnly" --> ro["useReadOnly() של S38"]
  comp -- "lead, פעם אחת בפתיחה" --> cache["מטמון השאילתות<br/>review, today, plan"]
  sheet -- "onAct(intent)" --> intent["intent.ts<br/>בקשה אחת, 30 שניות"]
  intent --> cal["CalendarPage"]
  cal --> ft["FreeTimeSheet (S32)"]
  cal --> day["CelebrationSheet 'day' (S33)"]
  cal --> rows["CalendarBanner: שורת review / report (S18, S32)"]
```

1. **העוגן** (`ArchiAnchor`) הוא כפתור אחד, `fixed`, שיושב בתוך ה-`header` של `AppShell`, ליד הניווט. *למה שם:* הניווט כבר חי שם כ-`fixed`, ולכן הכלל "איפה שיש ניווט יש Archi" יוצא מהמבנה: באונבורדינג ובמסך המיקוד (`bare`) אין `header` מלא, ולכן אין עוגן, בלי תנאי נוסף.
2. **הגיליון** (`ArchiSheet`) הוא ה-`Dialog` המשותף, עם Archi על הקצה העליון, כמו ב-`FreeTimeSheet`. *למה `Dialog` ולא `Menu`:* הסבר על מסך וטיפ הם פסקאות, לא פריטי תפריט; ו-`Dialog` כבר נותן מלכודת פוקוס, Escape, ‏scrim, ו-toast שעולה לראש המסך.
3. **ה-lead** הוא מה שיש ל-Archi לומר עכשיו. הוא נקרא פעם אחת, ברגע הפתיחה, מהמטמון של TanStack Query, ורק מנתונים שהתעדכנו ב-5 הדקות האחרונות. *למה מהמטמון:* `useToday`, ‏`useReview` ו-`usePlan` שואלים את השרת כל דקה; אם העוגן היה מרכיב אותם, כל מסך באפליקציה היה שולח שלוש בקשות בדקה. היומן (מסך הבית) כבר ממלא את המטמון.
4. **ה-intent** הוא הדרך של הגיליון לבקש משהו מהיומן: מחסן קטן מחוץ ל-React (כמו `celebrate/inbox.ts`), ש-`CalendarPage` מושך ממנו כשהוא מוכן. *למה לא hash ב-URL:* ‏hash נשאר בכתובת, ורענון או "אחורה" היו פותחים את הגיליון שוב.
5. **המנוי** (`useTier`) מחזיר היום תמיד `'free'`. זו נקודת ההחלפה היחידה ל-S20.
6. **הדברים ש-Archi מוביל כבר קיימים:** שורת סקירת הבוקר ו-`ReviewCard` (S18, S32), שורת "לא נכנס" ו-`PlanReport` (S14, S32), גיליון "היום הושלם" (`CelebrationSheet`, ‏S33) ו-`FreeTimeSheet` (S35, S32). S40 רק פותח אותם; הוא לא בונה אותם מחדש.

## מה מצאתי בקוד (28.11.2026)

1. **הנחיה 3 כבר בוצעה ב-S39.** ששת האיורים שקופים (`web/src/assets/archie/*-450.webp`, ‏`*-900.webp`), ואין שמיים, עיגול או מסגרת סביב Archi באף מסך. ה-tokens ‏`sky`, ‏`sky-from`, ‏`sky-to` משמשים רק את `garden/GardenScene.tsx` (שמי הגן) ואת `dev/paletteSections.tsx`. אייקון האפליקציה (`public/icons/`) הוא סימן V על ירוק, בלי Archi. מה שנשאר ל-S40: בדיקה ששומרת על זה.
2. **Archi מופיע היום ב-14 קבצים,** כולם דרך `web/src/archie/Archie.tsx` (נקודת ההחלפה היחידה): `Logo` (‏`avatar` ‏34px), ‏`ArchiSays` (פס היומן וסרגל הצד), ‏`ArchiLead` (אונבורדינג), ‏`FreeTimeSheet`, ‏`CelebrationSheet`, ‏`MoedBSheet` (האיור של גיליונות הסגירה), ‏`BreakNotice`, ‏`FocusPage`, ‏`BuildingStep`, ‏`ExamsPage` (ריק), ‏`CalendarPage` (ריק), ‏`LoginPage`, ‏`GoodbyePage`, ‏`NotFoundPage`. בכולם הוא אומר משהו; באף אחד מהם אי אפשר לפנות אליו.
3. **בהדמיה המחייבת אין עוגן ואין תפריט.** `all-screens.html` נכתבה לפני שהנחיה 4 תוכננה לפרטים: אין בה `fab`, ‏`anchor` או `menu`. לכן המראה נקבע כאן לפי הטקסט של הביקורת ולפי הדפוסים שכבר בהדמיה (`.on-edge` של הגיליון, `.peek`, ‏`.opt`), והמנהל מעדכן את ההדמיה ב-Task 8.
4. **אין מושג של מנוי בשום מקום.** אין `tier`, ‏`plan`, ‏`is_pro` או `subscription` (חוץ מ-`push_subscriptions`) ב-`api/app`, ב-`MeResponse` (`api/app/schemas/me.py`) או ב-`web/src`. גם במסמך התכנון הראשי אין Free ו-Pro; הם מופיעים רק בהנחיה 4 של הביקורת.
5. **מה כבר תופס את תחתית המסך בטלפון** (מתחת ל-`lg`, מלמטה למעלה):
   - הניווט: `fixed bottom-0 z-40`, גובה `--spacing-bottombar` (3.5rem, ‏56px) ועוד ה-safe-area.
   - הבר של `TasksSheet` (רק ביומן): `fixed inset-x-2 z-30`, ‏6px מעל הניווט, כ-54px גובה, לכל הרוחב.
   - ה-toast: `fixed inset-x-4 z-[60]`, ‏6rem (96px) מעל התחתית. היום הוא מכסה את 20 הפיקסלים העליונים של הבר.
   - `main` מקבל `pb-[calc(7rem+env(safe-area-inset-bottom))]` (112px): בדיוק ניווט של 56 ועוד 56.
6. **תיבת הסימון של בלוק יושבת בקצה ה-end שלו** (`BlockCheck`, אזור לחיצה של 44px). עוגן שעומד מעל הבר, בפינת ה-end של הרשת, היה יושב על העמודה של הפעולה הראשית של היומן. זו הסיבה להחלטה 2.
7. **`Dialog` שנסגר ב-`isOpen={false}` נשאר בעץ בזמן אנימציית היציאה** (240ms), ו-React Aria מחזיר את הפוקוס לפותח רק כשהוא יורד. `CalendarSheets` עוקף את זה: הוא מרנדר את הגיליון רק כשהוא פתוח. `ArchiSheet` חייב לעשות אותו דבר (החלטה 9).
8. **`ui/modalOpen.ts`** (`useModalOpen`) כבר אומר אם `Dialog` כלשהו פתוח. היומן יכול לחכות לו, בלי מחסן חדש.
9. **`calendar/archi.ts` כבר מדרג את הרגעים:** `archiMoment` מחזיר `review` לפני `report` לפני `dayDone`. ה-lead משתמש באותה פונקציה, כדי שלא יהיו שני סדרים.
10. **נשימה כבר קיימת:** `archie-breathe` (‏1.4% ב-7 שניות) רץ ב-`card` וב-`scene` מאז S31. ב-`avatar` אין שום תנועה. זה רלוונטי ל-S41, לא ל-S40.
11. **`docs/plans/` לא קיימת ב-`fd5f2a3`** (התוכנית של S33 עברה לארכיון). הקובץ הזה יוצר אותה; אחרי ה-rebase על S38 תהיה בה גם התוכנית של S38.

## ההחלטות שלי

1. **עוגן אחד, במקום אחד, בכל מסך שיש בו ניווט.** מתחת ל-`lg`: בפינת ה-end, עומד על הקצה העליון של הניווט התחתון. מ-`lg`: בפינת ה-end, עומד על הקצה התחתון של החלון. *למה:* "עוגן קבוע" פירושו שהיד לומדת מקום אחד; ופינת ה-end היא המקום של FAB, שהביקורת אומרת שהוא מחליף.
2. **ביומן בטלפון הבר של `TasksSheet` מתקצר ב-70px בצד ה-end, ו-Archi עומד לידו, לא מעליו.** *למה:* מעל הבר הוא היה מכסה את תיבות הסימון (ממצא 6). סטייה מודעת מה-`.peek` של ההדמיה, שהוא לכל הרוחב.
3. **Archi של העוגן הוא `avatar` של `joy`: ראש וכתפיים, ‏56px בטלפון ו-72px במחשב, בלי שום תנועה.** *למה `avatar`:* ב-56px איור מלא נותן פנים של 18px; ה-`avatar` נותן פנים של כ-35px, והמסכה שלו כבר מצוירת כ"חזה שעולה מהמשטח" (`archie.css`). *למה `joy`:* זה המצב של "Archi מקבל אותך", כמו בלוגו. *למה בלי תנועה:* האנימציה שייכת ל-S41.
4. **בלי רקע, בלי עיגול, בלי צל ובלי תג.** הדבר היחיד שמצויר סביבו הוא טבעת הפוקוס של המקלדת. *למה:* הנחיה 3.
5. **ה-toast עולה ב-24px בטלפון כשיש עוגן** (מ-6rem ל-7.5rem). *למה:* ב-6rem הוא מכסה את ראשו של Archi ב-16px. ב-7.5rem הוא גם מפסיק לכסות את הבר של `TasksSheet`.
6. **אין עוגן באונבורדינג ובמסך המיקוד.** *למה:* בשניהם Archi כבר עומד בגדול ומוביל; באונבורדינג יש בתחתית סרגל פעולות קבוע, ומסך המיקוד נבנה כמסך שקט בלי שום דבר מסביב. זו סטייה מהמילים "בכל מסך" של השער, והיא ברשימת ההחלטות של אייל.
7. **הגיליון הוא מכונת מצבים של ארבעה מבטים:** `home`, ‏`screen`, ‏`tip`, ‏`coach`. הכותרת היא תמיד משפט של Archi והיא שם הדיאלוג; מתחתיה רק מה שעונה לו. *למה:* הנחיה 8, ואותו דפוס כמו `ClosureSheet`.
8. **למנוי Free אין כרטיס של Pro בתפריט.** מנוי Pro נפתח ישר על `coach`, שהוא מצב placeholder מסומן. *למה:* כך כתוב בהנחיה 4 (ל-Free: הסברים, טיפים ופעולות; ל-Pro: שיחה), ואין עדיין מחיר ושיחה להבטיח. מכיוון ש-`useTier` מחזיר `'free'`, אף משתמש לא רואה את `coach` היום. ב-build של פיתוח בלבד, `localStorage['archi.tier'] = 'pro'` מציג אותו, כדי שאייל והצילומים יראו אותו.
9. **`ArchiSheet` מורכב רק כשהוא פתוח** (`open ? <ArchiSheet /> : null`), בלי אנימציית יציאה. *למה:* ממצא 7; אחרת הפוקוס חוזר לעוגן 240ms אחרי שהיומן כבר העביר אותו לשורה שנפתחה.
10. **ה-lead נקבע פעם אחת, בלחיצה על העוגן, ולא משתנה כל עוד הגיליון פתוח.** *למה:* כותרת שמתחלפת מתחת לאצבע מבלבלת, ואין בקשת רשת שצריך לחכות לה.
11. **בקשה מפורשת של הסטודנט קודמת לכל מה שנפתח לבד.** כשמחכה intent, גיליון הסגירה והחגיגה מחכים. *למה:* הוא לחץ עכשיו; הם יכולים לחכות לסגירת הגיליון.
12. **"What’s on this screen" מופיע רק במסך שיש לו הסבר.** ב-`/settings/delete-account` ובנתיב לא מוכר אין כרטיס. *למה:* כל משפט של Archi צריך להיות נכון, והסבר כללי אינו הסבר.
13. **תשעה טיפים, קבועים בקוד, לפי היום בשנה.** "Another tip" עובר לבא בתור. *למה:* אותו כלל כמו `archiLine`: יציב במשך היום ושונה ממחר; ובלי AI, כי זה המנוי החינמי.
14. **במצב קריאה בלבד (S38):** הכרטיס "I have free time now" מנוטרל ואומר למה; ה-lead של `review` ושל `report` לא מוצע (היומן לא מציג את הפס בלי רשת); הסבר, טיפ, סיכום היום ו-`coach` עובדים כרגיל.
15. **שם הקוד: `companion`** (`web/src/companion/`, ‏`en.companion`). *למה:* כך קוראת הביקורת להנחיה 4 (Persistent Companion), ו-`archie/` שמור לדמות עצמה.

## קבצים משותפים עם S38

S38 מתמזג לפני שהמשימות של S40 מתחילות. לפני כל משימה שנוגעת בקובץ מהטבלה: לקרוא אותו מחדש, ולא לגעת בשורות של S38.

| קובץ | מה S38 שינה | מה S40 משנה | משימה |
| --- | --- | --- | --- |
| `web/src/app/AppShell.tsx` | `OfflineAnnouncer` ליד `ToastRegion`, ‏`OfflineNotice` במקום של `InstallHint` | `ArchiCompanion` בתוך ה-`header`, ‏`lifted` ל-`ToastRegion` | 4 |
| `web/src/i18n/en.ts` | `offline: enOffline`, ‏`errors.offline` | `companion: enCompanion` (שורה אחת ו-import) | 1 |
| `web/src/calendar/CalendarPage.tsx` | `readOnly`, ההודעה, `if (readOnly) return` ב-effect של הסגירה | ריפוד בגלילה של המחשב (4); intent, ‏`modalOpen`, ‏`bannerRequest` (5) | 4, 5 |
| `web/src/calendar/TasksSheet.tsx` | `readOnly` → ‏`isDisabled` על שני הכפתורים | הרוחב של הבר | 4 |
| `web/src/offline/useReadOnly.ts` | חדש: `useReadOnly(): boolean` | רק קוראים לו | 4 |

S40 לא נוגע ב-`web/src/auth/`, ב-`web/src/offline/`, ב-`CalendarSheets.tsx`, ב-`Archie.tsx`, ב-`archie.css`, ב-`ReviewCard.tsx`, ב-`PlanReport.tsx`, ב-`FreeTimeSheet.tsx` וב-`CelebrationSheet.tsx`.

## Global Constraints

- **רק `web/`.** אין שינוי ב-`api/`, אין שדה חדש ב-`/me`, אין בקשת רשת חדשה ואין `refetchInterval` חדש. `ArchiCompanion` לא קורא ל-`useToday`, ‏`useReview` או `usePlan`.
- **טקסטים:** כל מחרוזת שהמשתמש רואה או שומע (גם `aria-label`) באה מ-`web/src/i18n/`. הטקסטים החדשים הם בדיוק אלה של Task 1, ב-`web/src/i18n/enCompanion.ts`, שנחשף כ-`en.companion`. משימה אחרת לא כותבת מחרוזת חדשה. הגרש הוא המעוקל `’`, כמו בשאר `en.ts`.
- **הקול:** גוף ראשון, בלי סימן קריאה, משפט נגמר בנקודה, כפתור וכותרת בלי נקודה (כותרת שהיא משפט שלם של Archi או שאלה שלו שומרת על הסימן שלה, כמו ב-`ClosureSheet`). "Archi" אינו נושא של משפט; המקום היחיד שהשם מופיע בו הוא השם הנגיש של העוגן, `Ask Archi`.
- **אפס אימוג׳י. אייקונים רק מ-`web/src/ui/icons/`.** גליף חדש של lucide נכנס דרך `ui/icons/glyphs.ts` בלבד.
- **צבע רק דרך tokens, בשתי הערכות.** אין hex, אין `rgb(`, אין `white` או `black`, אין שקיפות על טקסט. `web/src/companion/` לא משתמש ב-`sky`.
- **אין תנועה חדשה.** ב-`web/src/companion/` אין `@keyframes`, אין `animate-`, אין `transition`, אין `.animate(` ואין קובץ CSS. מותר: `entrance="hop"` הקיים של `Archie`, והמעברים שכבר יש ל-`Dialog`. ‏`prefers-reduced-motion` מכובד מעצמו, כי אין מה לעצור.
- **`web/src/archie/Archie.tsx` ו-`archie.css` לא משתנים.**
- **העוגן, הערכים המדויקים:**
  - הרכיב: `Button` של `react-aria-components`, עם `aria-label={en.companion.anchor}`, ‏`aria-haspopup="dialog"` ו-`data-archi-anchor=""`.
  - המחלקות: `fixed z-30 data-[focus-visible]:z-50 end-[max(0.5rem,env(safe-area-inset-right))] bottom-[calc(var(--spacing-bottombar)+1px+env(safe-area-inset-bottom))] size-14 cursor-pointer rounded-full lg:end-6 lg:bottom-1 lg:size-[72px]`, ועוד `FOCUS_RING` מ-`ui/styles` (עודכן בסבב הסופי: 1px של הגבול העליון של הניווט, וטבעת הפוקוס גלויה במלואה).
  - בתוכו: `<Archie mood="joy" size="avatar" decorative eager className="size-14 lg:size-[72px]" />`.
  - ‏`z-30`: מתחת לניווט (`z-40`), מתחת ל-scrim של `Dialog` (`z-50`) ומתחת ל-toast (`z-[60]`).
- **הבר של `TasksSheet`:** `start-2 end-[4.375rem]` במקום `inset-x-2` (‏70px: ‏8 שוליים, 56 עוגן, 6 רווח).
- **ה-toast:** `ToastRegion` מקבל `lifted?: boolean`. כש-`lifted` והוא למטה: `bottom-[calc(env(safe-area-inset-bottom)+7.5rem)] lg:bottom-4`. בלי `lifted`: כמו היום, `6rem`. המיקום למעלה (כש-`Dialog` פתוח) לא משתנה.
- **הגלילה של היומן במחשב:** `pb-20` על ה-`div` עם `data-calendar-scroller`.
- **Archi על קצה הגיליון:** גובה של כ-110px. הרוחב לפי המצב: `joy` ‏118px, ‏`intentions` ‏112px, ‏`flow` ‏138px, ‏`wisdom` ‏156px, ‏`eureka` ‏118px.
- **קבועים:** `LEAD_FRESH_MS = 300_000`, ‏`INTENT_TTL_MS = 30_000`, ‏`DEV_TIER_KEY = 'archi.tier'`.
- **המנוי:** `useTier()` מחזיר `'free'`. הערך `'pro'` אפשרי רק כש-`import.meta.env.DEV` וגם `localStorage['archi.tier'] === 'pro'`.
- **נגישות:** יעד מגע של 44px לפחות; טבעת פוקוס גלויה למקלדת; Enter ורווח פותחים; Escape סוגר; הפוקוס חוזר לעוגן; `h1` אחד למסך לא משתנה.
- **כיוון:** רק logical properties (`start-`, ‏`end-`, ‏`ms-`, ‏`me-`).
- **בדיקה לפני קוד,** ב-vitest ו-testing-library. כל משימה נגמרת ב-`npm test`, ‏`npm run lint`, ‏`npm run typecheck` ירוקים, מתוך `web/`.
- **commit אחד למשימה,** בעברית עם מונחים באנגלית: `feat(web): S40 Task N: …`. את ה-git מריץ המנהל.
- **באג שלא קשור למשימה לא מתוקן:** מדווחים למנהל, והוא רושם אותו ב-artifact.

## Review Focus

1. שום דבר לא מכוסה ב-390px: הניווט, הבר של `TasksSheet`, ה-toast, תיבות הסימון של היומן, וכפתור ראשי בסוף גלילה.
2. העוגן לא מופיע באונבורדינג, במסך המיקוד ובמסכים שמחוץ לשלד.
3. אין `Dialog` מעל `Dialog`: בזמן שהגיליון של Archi פתוח, היומן לא פותח סגירה או חגיגה.
4. intent נצרך פעם אחת (גם ב-StrictMode), ולא נשאר אחרי 30 שניות.
5. במצב קריאה בלבד שום כרטיס לא מוביל לכתיבה.
6. הפוקוס אחרי כל פעולה: חוזר לעוגן, עובר לגיליון שנפתח, או לכפתור של השורה שנפתחה.
7. `ArchiCompanion` לא מוסיף בקשת רשת לאף מסך.
8. הקול: כל משפט חדש נכון מול המסך שהוא מתאר.

## סדר ותלויות

| משימה | מודל | תלויה ב | קבצים עיקריים |
| --- | --- | --- | --- |
| Task 1: הטקסטים | `fable` | — | `i18n/enCompanion.ts`, ‏`en.ts` |
| Task 2: הלוגיקה הטהורה והמחסנים | `sonnet` | 1 | `companion/tier.ts`, ‏`screenOf.ts`, ‏`lead.ts`, ‏`intent.ts`, ‏`tips.ts` |
| Task 3: הגיליון `ArchiSheet` | `fable` | 1, 2 | `companion/ArchiSheet.tsx`, ‏`ui/ActionCard.tsx`, ‏`ui/icons/glyphs.ts` |
| Task 4: העוגן בשלד | `fable` | 2, 3, ו-S38 | `companion/ArchiAnchor.tsx`, ‏`ArchiCompanion.tsx`, ‏`AppShell.tsx`, ‏`toast.tsx`, ‏`TasksSheet.tsx` |
| Task 5: היומן עונה ל-Archi | `opus` | 4 | `CalendarPage.tsx`, ‏`CalendarBanner.tsx`, ‏`celebrate/rules.ts` |
| Task 6–9 | מנהל | 5 | צילומים, סקירה, מסמכים, מיזוג |

המשימות רצות אחת אחרי השנייה. שתי משימות נוגעות ב-`CalendarPage.tsx` (4 ואז 5), ולכן אין להריץ אותן במקביל.

---

### Task 1: הטקסטים של Archi בעוגן ובגיליון

**מודל:** `fable`. הטקסטים קבועים כאן, אבל המפתח הוא הקורא האחרון בקול של Archi, והוא בודק כל משפט מול המסך שהוא מתאר.

**תלוי ב:** כלום.

**קבצים:**
- חדש: `web/src/i18n/enCompanion.ts`, ‏`web/src/i18n/enCompanion.test.ts`
- שינוי: `web/src/i18n/en.ts` (‏import אחד, ושורה אחת: `companion: enCompanion`, ליד `closure: enClosure`)

**בדיקות קודם** (`enCompanion.test.ts`, בסגנון של `enFocus.test.ts`):
- כל מחרוזת שווה בדיוק לטקסט שלמטה.
- כל פריט ב-`tips` וב-`points`, וכן `coach.body` וכל `*Hint` ו-`freeTimeOffline`: נגמר בנקודה או בסימן שאלה.
- כפתורים ותוויות (`anchor`, ‏`home.screen`, ‏`home.tip`, ‏`lead.day`, ‏`tip.another`, ‏`coach.more`) וכותרות המסכים: בלי נקודה בסוף.
- אין `!`, אין `'` ישר, אין `·`, ואין אות עברית.
- `tips` באורך 9, ולכל מסך 3 או 4 `points`.
- המפתחות של `screens` הם בדיוק: `calendarPhone`, ‏`calendarDesktop`, ‏`exams`, ‏`exam`, ‏`progress`, ‏`settings`.
- `en.companion` הוא `enCompanion`.

**הטקסטים, בדיוק כך:**

```ts
// What Archi says from his place at the bottom of every screen (S40): the anchor and his sheet.
export const enCompanion = {
  // The accessible name of the anchor. The one place the name is said: as an object, never a subject.
  anchor: 'Ask Archi',
  home: {
    title: 'How can I help?',
    screen: 'What’s on this screen',
    screenHint: 'I’ll walk you through it.',
    tip: 'A study tip',
    tipHint: 'One small thing to try today.',
    freeTimeHint: 'I’ll bring your next block forward to now.',
    freeTimeOffline: 'I can do this once you’re back online.',
  },
  // What he brings up first. The sentences themselves are en.review.lead, en.calendar.side.banner.report
  // and en.garden.celebrate.dayTitle; the names of the first two cards are en.review.title and
  // en.board.report.title.
  lead: {
    onCalendar: 'I’ll open it on your calendar.',
    day: 'Today’s summary',
    dayHint: 'What you got done today.',
  },
  tip: {
    title: 'Here’s something to try',
    another: 'Another tip',
  },
  tips: [
    'Starting is the hard part. Open one of today’s blocks and choose Just 5 minutes. If you stay, I’ll keep the timer going.',
    'A block that keeps slipping is probably too big. After you defer a task three times, I’ll offer to split it into smaller bites.',
    'After 90 minutes in a row, take five minutes away from the screen.',
    'Mark your busy time before the week starts, and I’ll plan around it.',
    'Found a gap in your day? Tell me you have free time, and I’ll bring your next block forward.',
    'Sit a simulation the way you’ll sit the exam: in one go, with a clock and without notes.',
    'Go over a simulation soon after you sit it. That’s what the simulation review is for.',
    'One block a day keeps your streak going. Small days count too.',
    'Each morning, tell me what happened with yesterday’s blocks, and I’ll find a new spot for what you move to today.',
  ],
  // The entry to the conversation of the Pro tier. The conversation itself is S20: until then this
  // is a marked placeholder that no one on the free tier reaches.
  coach: {
    title: 'What would you like to ask me?',
    body: 'This is where we’ll talk. It isn’t ready yet.',
    more: 'Other things I can do',
  },
  screens: {
    calendarPhone: {
      title: 'This is your calendar',
      points: [
        'Each block is one stretch of study. Tap a block to mark it done, defer it, move it or skip it.',
        'The strip at the top is your week. Tap a day to open it.',
        'Swipe a block to the left to defer or skip it.',
        'The hatched areas are your busy time. Tap an empty spot to mark more.',
      ],
    },
    calendarDesktop: {
      title: 'This is your calendar',
      points: [
        'Each block is one stretch of study. Click a block to mark it done, defer it, move it or skip it.',
        'Drag a block up or down to move it within its day. I’ll lock it at its new time.',
        'The hatched areas are your busy time. Click or drag on an empty spot to mark more.',
        'The side panel has your next block, today’s progress and your exams.',
      ],
    },
    exams: {
      title: 'These are your exams',
      points: [
        'Each row is one exam, with its date and how much of its plan is done.',
        'Open an exam to see its topics, its tasks and its materials.',
        'Add your next exam with New exam, and I’ll build a plan for it.',
      ],
    },
    exam: {
      title: 'This is one exam, from today to exam day',
      points: [
        'Until the exam shows every day that’s left: what’s planned and what’s done.',
        'Topics and tasks is what I built from your materials. You can edit a task or add your own.',
        'Materials holds your files. When they change, I can analyse them again.',
      ],
    },
    progress: {
      title: 'This is your progress',
      points: [
        'The garden grows as you study. Every 100 XP adds a leaf, and the plant at the centre changes as your level rises.',
        'Tap anything in the garden, and I’ll tell you what it stands for.',
        'Your streak counts the days in a row on which you studied.',
        'Each badge is a stone. One you haven’t earned yet shows how far along you are.',
      ],
    },
    settings: {
      title: 'These are your settings',
      points: [
        'Study preferences is how many hours a day I plan, and when. After you save, I’ll offer to update your plan.',
        'Busy time is your work, classes and other fixed hours. I schedule around them.',
        'Reminders lets me remind you before each block. You turn them on for each device.',
        'Appearance switches between Day and Dusk, or lets me choose by the hour.',
      ],
    },
  },
} as const
```

**בדיקת אמת (חלק מהמשימה):** לקרוא כל `point` וכל טיפ מול הקוד של המסך (`calendar/`, ‏`exam/`, ‏`progress/`, ‏`settings/`, ‏`session/`). אם משפט לא נכון, לא לתקן לבד: לדווח למנהל עם השורה בקוד שסותרת אותו.

**פקודות** (מתוך `web/`): `npm test -- src/i18n src/test/sourceGuards.test.ts`, ‏`npm run lint`, ‏`npm run typecheck`.

**קבלה:** הבדיקות ירוקות; `sourceGuards.test.ts` עובר (הוא בודק גם את `enCompanion.ts`: גוף ראשון, אפס אימוג׳י, אפס עברית); אין שינוי בקובץ אחר.

---

### Task 2: הלוגיקה הטהורה והמחסנים של `companion`

**מודל:** `sonnet`. פונקציות קטנות עם חתימות וכללים מפורטים, בלי UI.

**תלוי ב:** Task 1 (הטיפוס של המסכים נגזר מ-`en.companion.screens`).

**קבצים:**
- חדש: `web/src/companion/tier.ts`, ‏`screenOf.ts`, ‏`lead.ts`, ‏`intent.ts`, ‏`tips.ts`, ובדיקה לכל אחד (`*.test.ts`)
- שינוי: `web/src/calendar/archi.ts`: להוסיף `export` ל-`dayOfYear` (מילה אחת)

**מה כל קובץ עושה, ולמה הוא נפרד:** כל אחד הוא כלל אחד שאפשר לבדוק בלי דפדפן. הגיליון (Task 3) והעוגן (Task 4) רק מחברים אותם.

**`tier.ts`**
```ts
export type Tier = 'free' | 'pro'
export const DEV_TIER_KEY = 'archi.tier'
export function readTier(dev?: boolean): Tier   // dev defaults to import.meta.env.DEV
export function useTier(): Tier                 // returns readTier(); the one place S20 replaces
```
- `readTier`: `'pro'` רק כש-`dev` וגם `localStorage.getItem(DEV_TIER_KEY) === 'pro'`; אחרת `'free'`. אחסון שזורק: `'free'`. *למה פרמטר:* כך בודקים את ה-build של production בלי לשנות את הסביבה של הבדיקות; ב-build אמיתי Vite מחליף את `import.meta.env.DEV` ב-`false`, והענף נמחק.
- בדיקות: בלי מפתח → ‏`'free'`; עם `'pro'` → ‏`'pro'`; ערך אחר → ‏`'free'`; ‏`getItem` שזורק → ‏`'free'`; ‏`readTier(false)` עם המפתח `'pro'` → ‏`'free'`.

**`screenOf.ts`**
```ts
export type ScreenKey = keyof typeof en.companion.screens
export function screenOf(pathname: string, desktop: boolean): ScreenKey | null
```
- `/calendar` → ‏`desktop ? 'calendarDesktop' : 'calendarPhone'`; ‏`/exams` → ‏`'exams'`; ‏`/exams/<משהו>` (מקטע אחד) → ‏`'exam'`; ‏`/progress` → ‏`'progress'`; ‏`/settings` → ‏`'settings'`; כל השאר (גם `/settings/delete-account`) → ‏`null`. לוכסן בסוף לא משנה.
- בדיקות: שורה לכל נתיב למעלה, ‏`/exams/abc/` → ‏`'exam'`, ‏`/exams/a/b` → ‏`null`, ‏`/` → ‏`null`.

**`lead.ts`**
```ts
export type Lead = { kind: 'review'; count: number } | { kind: 'report'; count: number } | { kind: 'day' } | null
export const LEAD_FRESH_MS = 300_000
export function pickLead(input: { readOnly: boolean; reviewCount: number | undefined; unplacedCount: number | undefined; todayBlocks: Block[] | undefined }): Lead
export function readLead(queryClient: QueryClient, userId: string | null, readOnly: boolean, now: number): Lead
```
- `pickLead`, לפי הסדר: לא `readOnly` ו-`reviewCount > 0` → ‏`review`; לא `readOnly` ו-`unplacedCount > 0` → ‏`report`; ‏`todayBlocks` קיים ו-`archiMoment({ reviewCount: 0, unplacedCount: 0, todayIsRest: false, todayBlocks, hour: 0 }) === 'dayDone'` → ‏`day`; אחרת `null`. *למה `archiMoment`:* זה הכלל הקיים ל"כל הבלוקים של היום בוצעו" (בלי `missed` ו-`skipped`), ולא כותבים אותו פעמיים.
- `readLead`: קורא `queryClient.getQueryState` של `reviewKey(userId)`, ‏`todayKey(userId)` ו-`planKey(userId)` (מ-`board/api`). נתון נחשב רק אם `data` קיים וגם `now - dataUpdatedAt <= LEAD_FRESH_MS`. ‏`reviewCount` הוא מספר הבלוקים עם `status === 'planned'`; ‏`unplacedCount` הוא `plan.unplaced.length`; ‏`todayBlocks` הוא `today.blocks`. ‏`userId === null` → ‏`null`. הפונקציה לא שולחת בקשה ולא נרשמת למטמון.
- בדיקות ל-`pickLead`: הסדר (review לפני report לפני day); ‏`readOnly` משאיר רק `day`; יום שכל הבלוקים שלו `skipped` → ‏`null`; ‏`todayBlocks` ריק → ‏`null`; הכול `undefined` → ‏`null`.
- בדיקות ל-`readLead`: עם `QueryClient` אמיתי ו-`setQueryData(key, data, { updatedAt })`: נתון טרי נספר; נתון בן 6 דקות לא; מטמון ריק → ‏`null`; ואחרי הקריאה `queryClient.isFetching()` הוא 0.

**`intent.ts`** (מחסן מחוץ ל-React, בדפוס של `celebrate/inbox.ts`)
```ts
export type ArchiIntent = 'review' | 'report' | 'day' | 'freeTime'
export const INTENT_TTL_MS = 30_000
export function sendIntent(intent: ArchiIntent, now?: number): void   // replaces a waiting one
export function takeIntent(now: number): ArchiIntent | null           // removes it; older than the TTL: null
export function useIntentWaiting(): boolean                           // useSyncExternalStore
export function clearIntent(): void                                   // for tests
```
- בדיקות: שליחה ואז לקיחה מחזירה פעם אחת ואז `null`; שליחה שנייה מחליפה; אחרי 30,001ms ‏`null`, והמחסן ריק; ‏`useIntentWaiting` מתעדכן בשליחה ובלקיחה (`renderHook`).

**`tips.ts`**
```ts
export function tipIndex(date: string, step: number, count: number): number
```
- `((dayOfYear(date) + step) % count + count) % count`. ‏`count <= 0` → ‏0.
- בדיקות: אותו תאריך נותן אותו מספר; יום אחרי נותן את הבא; ‏`step` עוטף אחרי `count`; ‏`step` שלילי לא נותן מספר שלילי.

**פקודות** (מתוך `web/`): `npm test -- src/companion src/calendar/archi.test.ts`, ‏`npm run lint`, ‏`npm run typecheck`.

**קבלה:** הבדיקות ירוקות; אין JSX בתיקייה; `grep -rn "useQuery\|refetchInterval" web/src/companion` ריק.

---

### Task 3: הגיליון של Archi, `ArchiSheet`

**מודל:** `fable`. זה המקום שבו Archi מדבר ומוביל: הסדר, הניסוח על המסך והמראה בשתי הערכות קובעים אם הוא מרגיש כדמות או כתפריט.

**תלוי ב:** Tasks 1 ו-2.

**קבצים:**
- חדש: `web/src/companion/ArchiSheet.tsx`, ‏`web/src/companion/ArchiSheet.test.tsx`
- שינוי: `web/src/ui/ActionCard.tsx` (‏prop אופציונלי `autoFocus?: boolean`, שעובר ל-`Button`); `web/src/ui/icons/glyphs.ts` (להוסיף `Lightbulb` לרשימת ה-export מ-`lucide-react`, במקומו לפי האלף-בית). אם הגרסה המותקנת של `lucide-react` לא מייצאת `Lightbulb`: לא לבחור גליף אחר לבד, לדווח למנהל.

**הממשק:** הרכיב לא יודע על router, על רשת או על המטמון. הכול מגיע ב-props, כדי שאפשר יהיה לבדוק כל מבט לבד.
```ts
export interface ArchiSheetProps {
  tier: Tier
  screen: ScreenKey | null
  lead: Lead
  readOnly: boolean
  today: string                       // YYYY-MM-DD, for the tip of the day
  onAct: (intent: ArchiIntent) => void
  onClose: () => void
}
```
הרכיב תמיד פתוח (`<Dialog isOpen …>`): מי שמרכיב אותו מוריד אותו מהעץ כדי לסגור (Task 4), כמו `CelebrationSheet`.

**המבטים** (`type View = 'home' | 'screen' | 'tip' | 'coach'`). המבט הראשון: `tier === 'pro' ? 'coach' : 'home'`.

| מבט | הכותרת (שם הדיאלוג) | Archi על הקצה | התוכן | ה-footer |
| --- | --- | --- | --- | --- |
| `home`, בלי lead | `en.companion.home.title` | `joy` | הכרטיסים | אין |
| `home`, ‏lead `review` | `en.review.lead(count)` | `intentions` | הכרטיסים, הראשון של ה-lead | אין |
| `home`, ‏lead `report` | `en.calendar.side.banner.report(count)` | `flow` | כנ"ל | אין |
| `home`, ‏lead `day` | `en.garden.celebrate.dayTitle` | `eureka` | כנ"ל | אין |
| `screen` | `en.companion.screens[screen].title` | `joy` | `ul` עם `li` לכל `point`, ‏`text-body`, ‏`gap-2` | ראשי `en.common.close`, שקט `en.common.back` |
| `tip` | `en.companion.tip.title` | `wisdom` | `p` אחד עם הטיפ, `text-body` | ראשי `en.companion.tip.another`, שקט `en.common.back` |
| `coach` | `en.companion.coach.title` | `joy` | `p` אחד עם `en.companion.coach.body` | ראשי `en.common.close`, שקט `en.companion.coach.more` (עובר ל-`home`) |

**הכרטיסים של `home`** (`ActionCard`, בעמודה עם `gap-2`), לפי הסדר:

| # | מתי | אייקון | `title` | `description` | לחיצה |
| --- | --- | --- | --- | --- | --- |
| 1 | lead `review` | `ListChecks` | `en.review.title` | `en.companion.lead.onCalendar` | `onAct('review')` |
| 1 | lead `report` | `CircleAlert` | `en.board.report.title` | `en.companion.lead.onCalendar` | `onAct('report')` |
| 1 | lead `day` | `CalendarCheck` | `en.companion.lead.day` | `en.companion.lead.dayHint` | `onAct('day')` |
| 2 | `screen !== null` | `Info` | `en.companion.home.screen` | `en.companion.home.screenHint` | מבט `screen` |
| 3 | תמיד | `Lightbulb` | `en.companion.home.tip` | `en.companion.home.tipHint` | מבט `tip` |
| 4 | תמיד | `FreeTimeIcon` | `en.calendar.side.freeTime` | לא `readOnly`: ‏`freeTimeHint`; ‏`readOnly`: ‏`freeTimeOffline` | `onAct('freeTime')`; ב-`readOnly` ‏`isDisabled` |

אין כרטיס של Pro ב-`home` (החלטה 8). ב-`tier === 'pro'` מגיעים ל-`home` דרך "Other things I can do", והוא אותו `home`.

**הטיפ:** `en.companion.tips[tipIndex(today, step, tips.length)]`, ‏`step` מתחיל ב-0 בכל כניסה למבט, ו-"Another tip" מעלה אותו ב-1.

**Archi על הקצה** (ה-`figure` של `Dialog`): `<div style={{ width }}><Archie mood={mood} decorative entrance={…} /></div>`, עם הרוחב לפי המצב: `joy` ‏118, ‏`intentions` ‏112, ‏`flow` ‏138, ‏`wisdom` ‏156, ‏`eureka` ‏118 (פיקסלים). `entrance="hop"` רק בפעם הראשונה שהגיליון מציג אותו; אחרי החלפת מבט המצב מתחלף בלי קפיצה. *למה:* הקפיצה היא "הוא הגיע", לא "עברת עמוד".

**פוקוס וקורא מסך:**
- בפתיחה: ההתנהגות הרגילה של `Dialog` (הדיאלוג עצמו מקבל פוקוס), בלי `autoFocus`.
- במעבר ל-`screen`, ‏`tip` או `coach` (מתוך `home`): הכפתור הראשי של המבט מקבל `autoFocus`.
- בחזרה ל-`home`: הכרטיס שממנו יצאו מקבל `autoFocus` (הכרטיס של `screen` או של `tip`); בחזרה מ-`coach`: הכרטיס הראשון.
- `<p role="status" className="sr-only">` אחד, שתוכנו הכותרת הנוכחית: כך מעבר בין מבטים נאמר.
- ה-X, ‏Escape וה-scrim קוראים ל-`onClose`.

**בדיקות קודם** (`ArchiSheet.test.tsx`; הרכיב מרונדר ישירות, בלי router):
- `free`, בלי lead, עם `screen="exams"`: שם הדיאלוג `How can I help?`; שלושה כפתורים בסדר: screen, tip, free time; אין `Talk`, אין `Pro`.
- כל אחד משלושת ה-leads: הכותרת, המצב של האיור (`[data-mood]`), הכרטיס הראשון, ו-`onAct` נקרא פעם אחת עם ה-intent הנכון.
- `screen={null}`: אין הכרטיס "What’s on this screen".
- מבט `screen`: הכותרת של המסך, מספר ה-`li` שווה ל-`points.length`; ‏Back מחזיר ל-`home` והפוקוס על הכרטיס של `screen`; ‏Close קורא ל-`onClose`.
- מבט `tip`: מוצג הטיפ של `tipIndex(today, 0, 9)`; "Another tip" מציג את הבא; אחרי 9 לחיצות חוזר לראשון; Back מחזיר, והפוקוס על הכרטיס של `tip`.
- `readOnly`: הכרטיס של free time מנוטרל, ה-`description` הוא `freeTimeOffline`, ולחיצה לא קוראת ל-`onAct`.
- `tier="pro"`: נפתח על `coach` עם הכותרת שלו; "Other things I can do" עובר ל-`home`; ‏Close קורא ל-`onClose`.
- ה-`status`: אחרי כל מעבר התוכן שלו שווה לכותרת.
- הקפיצה: בפתיחה ל-frame יש `archie-hop`; אחרי מעבר מבט, ל-frame החדש אין.
- Escape קורא ל-`onClose`.

**פקודות** (מתוך `web/`): `npm test -- src/companion src/ui`, ‏`npm run lint`, ‏`npm run typecheck`.

**קבלה:** הבדיקות ירוקות; אין מחרוזת באנגלית ב-JSX (ESLint); בקובץ אין `transition`, ‏`animate` או צבע; `Archie.tsx` לא השתנה.

---

### Task 4: העוגן בשלד

**מודל:** `fable`. זה הרגע שבו רואים את Archi בכל מסך: המקום, הגודל והיחס לסרגלים בשתי הערכות הם עבודת עיצוב, גם כשהמספרים קבועים.

**תלוי ב:** Tasks 2 ו-3, ו-S38 מוזג (`web/src/offline/useReadOnly.ts` קיים). אם הקובץ חסר או שהחתימה שונה מ-`useReadOnly(): boolean`: לעצור ולדווח `BLOCKED`.

**קבצים:**
- חדש: `web/src/companion/ArchiAnchor.tsx`, ‏`ArchiCompanion.tsx`, ‏`ArchiCompanion.test.tsx`, ‏`presenceGuards.test.ts`
- שינוי: `web/src/app/AppShell.tsx`, ‏`AppShell.test.tsx`; ‏`web/src/ui/toast.tsx`, ‏`toast.test.tsx`; ‏`web/src/calendar/TasksSheet.tsx` (והבדיקה שלו ב-`calendar/phone.test.tsx`); ‏`web/src/calendar/CalendarPage.tsx` (שורה אחת)

**`ArchiAnchor({ onPress })`:** רק הכפתור. הערכים בדיוק:
- `Button` של `react-aria-components`, ‏`aria-label={en.companion.anchor}`, ‏`aria-haspopup="dialog"`, ‏`data-archi-anchor=""`.
- `className`: ‏`fixed z-30 end-[max(0.5rem,env(safe-area-inset-right))] bottom-[calc(var(--spacing-bottombar)+env(safe-area-inset-bottom))] size-14 cursor-pointer rounded-full lg:end-6 lg:bottom-0 lg:size-[72px]` ועוד `FOCUS_RING`.
- בתוכו: `<Archie mood="joy" size="avatar" decorative eager className="size-14 lg:size-[72px]" />`.
- בלי רקע, גבול, צל, תג, hover או תנועה. **נקודת החיבור ל-S41:** האנימציה של המתנה תיכנס ל-`Archie.tsx` (ל-`avatar`), והעוגן לא ישתנה.

**`ArchiCompanion()`:** מחבר את הכול.
- state: ‏`open: boolean` ו-`lead: Lead`.
- קורא: `useTier()`, ‏`useReadOnly()`, ‏`useIsDesktop()` (מ-`calendar/useIsDesktop`), ‏`useLocation().pathname`, ‏`useNavigate()`, ‏`useQueryClient()`, ‏`useBoardUserId()`, ‏`useProfileTimezone()` ו-`dateIn(tz)` (מ-`board/time`).
- לחיצה על העוגן: `setLead(readLead(queryClient, userId, readOnly, Date.now()))` ואז `setOpen(true)`. ה-lead לא מחושב שוב עד הלחיצה הבאה.
- מרנדר `<ArchiAnchor />`, ו-`open ? <ArchiSheet … /> : null` (לא `isOpen={false}`: החלטה 9).
- `onClose`: ‏`setOpen(false)`.
- `onAct(intent)`: ‏`sendIntent(intent)`, ‏`setOpen(false)`, ואם `pathname !== '/calendar'`: ‏`void navigate('/calendar')`. הנתיב כתוב כמחרוזת, כי `app/routes.tsx` מייבא את `AppShell` (אותה סיבה שבגללה `DESTINATIONS` שם כתוב במחרוזות).
- `screen`: ‏`screenOf(pathname, desktop)`.
- הוא לא מרכיב `useToday`, ‏`useReview`, ‏`usePlan` או `useQuery` כלשהו.

**`AppShell.tsx`:**
- `<ArchiCompanion />` בתוך ה-fragment של `{onboarding ? null : (<>…</>)}`, אחרי ה-`div` של `ProgressChip` ו-`ProfileMenu`. כך הוא בתוך ה-`banner`, סדר ה-Tab הוא "פרופיל ואז Archi ואז `main`", ובאונבורדינג וב-`bare` הוא לא קיים בלי תנאי נוסף. הוא לא בתוך ה-`div` שמקבל `max-lg:hidden`.
- `<ToastRegion lifted={!onboarding && !bare} />`.
- לא לגעת בשורות של S38 (`OfflineAnnouncer`, ‏`OfflineNotice`) ושל S33 (`useCelebrationInbox`, ‏`useBloomListener`).

**`toast.tsx`:** ‏`ToastRegion({ lifted = false }: { lifted?: boolean })`. כשהמיקום למטה: `lifted ? 'bottom-[calc(env(safe-area-inset-bottom)+7.5rem)] lg:bottom-4' : 'bottom-[calc(env(safe-area-inset-bottom)+6rem)] lg:bottom-4'`. לעדכן את ההערה שמעל הרכיב.

**`TasksSheet.tsx`:** ב-`div` של הבר, `inset-x-2` הופך ל-`start-2 end-[4.375rem]`. בשורת התוויות (`flex items-baseline justify-between gap-3`) להוסיף `flex-wrap` ולהחליף `gap-3` ב-`gap-x-3`, כדי שבמסך צר מ-390px הספירה תרד שורה ולא תיחתך. לשמור על ה-`isDisabled` ש-S38 הוסיף.

**`CalendarPage.tsx`:** ב-`div` עם `data-calendar-scroller`, להוסיף `pb-20`. *למה:* במחשב העוגן עומד על פינת הרשת, והריפוד נותן לשעה האחרונה להיגלל מעליו. שום שינוי אחר בקובץ במשימה הזו.

**בדיקות קודם:**

`AppShell.test.tsx` (להוסיף):
- ב-`/exams`, ‏`/calendar`, ‏`/progress` ו-`/settings` יש כפתור אחד בשם `en.companion.anchor`, בתוך ה-`banner`, עם `aria-haspopup="dialog"`.
- ב-`/onboarding/exams` וב-`/focus/<id>` אין כפתור כזה.
- Tab אחרי כפתור הפרופיל מגיע אליו; Enter פותח דיאלוג בשם `en.companion.home.title`; ‏Escape סוגר, והפוקוס חוזר לעוגן.
- `ToastRegion` מקבל את המחלקה של `7.5rem` ב-`/exams`, ואת של `6rem` ב-`/onboarding/exams`.

`ArchiCompanion.test.tsx` (דרך `renderRoute`):
- לעוגן יש בדיוק המחלקות של Global Constraints; בתוכו `[data-size="avatar"][data-mood="joy"]` עם `alt=""`, בלי `.archie-fx` ובלי `archie-breathe`.
- ב-`/exams`: "What’s on this screen" מציג את `en.companion.screens.exams.title`. ב-`/settings/delete-account`: הכרטיס לא קיים.
- lead מהמטמון: אחרי `queryClient.setQueryData(reviewKey(userId), <שני בלוקים planned>)` הכותרת היא `en.review.lead(2)` והכרטיס הראשון `en.review.title`. אותו נתון עם `updatedAt` של לפני 6 דקות: הכותרת `en.companion.home.title`.
- פתיחת הגיליון לא שולחת בקשה: מספר הקריאות ל-API המזויף לפני ואחרי שווה.
- "I have free time now" ב-`/exams`: הנתיב נעשה `/calendar`, הגיליון של Archi ירד, ו-`takeIntent(Date.now())` מחזיר `'freeTime'`.
- קריאה בלבד (לסמלץ כמו שעושה `web/src/offline/useReadOnly.test.tsx`): הכרטיס מנוטרל עם `freeTimeOffline`, וגם עם נתון טרי של review הכותרת נשארת `en.companion.home.title`.
- `localStorage['archi.tier'] = 'pro'`: הלחיצה נפתחת על `en.companion.coach.title`.

`toast.test.tsx`: ‏`lifted` נותן `7.5rem`; בלעדיו `6rem`; כש-`Dialog` פתוח המיקום למעלה בשני המקרים.

`phone.test.tsx`: לבר של `TasksSheet` יש `start-2` ו-`end-[4.375rem]`, ואין `inset-x-2`.

`presenceGuards.test.ts` (קורא את קובצי המקור, בדפוס של `test/sourceGuards.test.ts`; הבדיקות רצות על הטקסט בלי שורות הערה, כדי שהערה שאומרת "no border" לא תיכשל):
- מחלקה או משתנה של `sky` (`/\b(?:bg|from|to|via|text|border|fill|stroke)-sky\b|--color-sky/`) מופיעים רק ב-`garden/GardenScene.tsx`, ב-`dev/paletteSections.tsx` וב-`index.css` (בלי קובצי בדיקה). זו השמירה על "בלי רקע כחול".
- ב-`companion/ArchiAnchor.tsx` אין `bg-`, ‏`border`, ‏`shadow-` או `ring-` (טבעת הפוקוס באה מהקבוע `FOCUS_RING`, שמיובא). זו השמירה על "בלי מסגרת".
- בכל קובצי המוצר של `companion/` (בלי בדיקות) אין `@keyframes`, ‏`animate-`, ‏`transition` או `.animate(`, ואין קובץ `.css` בתיקייה. זו השמירה על "התנועה שייכת ל-S41".

בדיקות קיימות שסופרות את כל הכפתורים של מסך דרך `renderRoute` עלולות להיכשל בגלל הכפתור החדש: מתקנים את השאילתה של הבדיקה, לא את המוצר, ומדווחים אילו.

**פקודות** (מתוך `web/`): `npm test`, ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm run build`.

**קבלה:** כל הבדיקות ירוקות; ב-`npm run dev` העוגן נראה בכל ארבעת המסכים ונעלם באונבורדינג ובמיקוד; ‏`git diff --stat` לא מראה את `Archie.tsx`, ‏`archie.css`, ‏`CalendarSheets.tsx` או קובץ ב-`offline/` וב-`auth/`.

---

### Task 5: היומן עונה לבקשות של Archi

**מודל:** `opus`. שלושה effects שמתחרים על "גיליון אחד בכל רגע", StrictMode, ופוקוס שצריך לנחות אחרי ש-React Aria מחזיר אותו.

**תלוי ב:** Task 4. לקרוא מחדש את `CalendarPage.tsx` אחרי S38: ה-effect של הסגירה כבר מתחיל ב-`if (readOnly) return`, ואין לגעת בזה.

**קבצים:**
- שינוי: `web/src/calendar/CalendarPage.tsx`, ‏`web/src/calendar/CalendarBanner.tsx`, ‏`web/src/celebrate/rules.ts`
- חדש: `web/src/calendar/companionFlow.test.tsx`
- שינוי: `web/src/calendar/CalendarBanner.test.tsx`, ‏`web/src/celebrate/rules.test.ts`

**מה קורה היום:** `sendIntent` של Task 4 כותב בקשה שאף אחד לא קורא. המשימה הזו גורמת ליומן לבצע אותה, עם מה שכבר בנוי.

**`celebrate/rules.ts`:** ‏`export function dayCelebration(day: string): Celebration` שמחזיר `{ lead: 'day', level: null, stageBefore: null, stageAfter: null, badges: [], day }`. *למה כאן:* זה הטיפוס של הקובץ, ו-`CelebrationSheet` כבר יודע לצייר אותו.

**`CalendarPage.tsx`:**
1. `const intentWaiting = useIntentWaiting()` ו-`const modalOpen = useModalOpen()` (מ-`ui/modalOpen`).
2. state חדש: `bannerRequest: { row: 'review' | 'report'; id: number } | null`, ומונה ב-`useRef` ל-`id`.
3. effect חדש, **לפני** ה-effect של הסגירה:
   - חוזר אם `!intentWaiting`, או `modalOpen`, או `sheet !== null`, או `tasksOpen`, או `today === undefined`. ל-`review` ול-`report` גם אם `!ready` (הפס עוד לא מצויר); מכיוון ש-`ready` מחושב אחרי ה-effects בקובץ, להעלות את החישוב שלו או להשתמש ב-`todayData !== undefined && planData !== undefined`.
   - `const intent = takeIntent(Date.now())`; ‏`null` → חוזר.
   - `readOnly` ו-`intent !== 'day'` → חוזר (הבקשה נזרקת).
   - `'freeTime'` → ‏`setSheet({ kind: 'freeTime' })`; ‏`'day'` → ‏`setSheet({ kind: 'celebration', celebration: dayCelebration(today) })`; ‏`'review'` / ‏`'report'` → ‏`setBannerRequest({ row: intent, id: ++counter.current })`.
   - ה-`setState` בתוך ה-effect מקבל את אותה הערת ESLint שיש ל-effect של החגיגה (תשובה למחסן חיצוני, פעם אחת).
   - `'day'` לא כותב ל-`celebrate/seen.ts` ולא קורא ל-`noteArchiInterrupt`: הסטודנט ביקש, זו לא חגיגה.
4. ה-effect של הסגירה: להוסיף לתנאי החזרה `|| modalOpen || intentWaiting`, ולרשימת התלויות.
5. ה-effect של החגיגה: להוסיף ל-`waiting` את `modalOpen || intentWaiting`, ולרשימת התלויות.
6. להעביר `request={bannerRequest}` ל-`CalendarBanner`.

*למה `modalOpen`:* הגיליון של Archi אינו אחד מ-`CalendarSheets`, ולכן `sheet === null` גם כשהוא פתוח; בלי התנאי, סגירה או חגיגה היו נפתחות מעליו. כשהגיליון של היומן עצמו פתוח, ה-effects כבר חוזרים בגלל `sheet !== null`, כך שהתנאי החדש לא משנה להם דבר.

**`CalendarBanner.tsx`:** ‏prop חדש `request?: { row: 'review' | 'report'; id: number } | null`.
- בזמן הרינדור (הדפוס של `shownOffer` באותו קובץ): כש-`request.id` חדש, ‏`setOpen(request.row)`, אבל רק אם השורה מוצגת (`count > 0` ל-`review`, ‏`unplacedCount > 0` ל-`report`). שורה שלא קיימת: לא קורה כלום.
- effect על `request?.id`: ב-`requestAnimationFrame` (הדפוס של `CalendarSheets.tsx`, שורות 87–98, עם ביטול ב-cleanup), ‏`scrollIntoView({ block: 'nearest' })` על `[data-banner-row="<row>"]` ופוקוס על הכפתור שלה עם `aria-expanded`. *למה frame:* React Aria מחזיר את הפוקוס לעוגן ב-frame שהוא מבקש כשהדיאלוג יורד; ה-frame שלנו בא אחריו.
- `expandTo` (ה-`#report`) נשאר כמו שהוא.

**בדיקות קודם** (`companionFlow.test.tsx`, דרך `renderRoute` עם API מזויף, כמו `calendarFlow.test.tsx` ו-`celebrate/celebrationFlow.test.tsx`):
- ב-`/calendar`: העוגן → "I have free time now" → נפתח דיאלוג בשם `en.calendar.sheets.freeTime.title`, והגיליון של Archi כבר לא בעץ.
- מ-`/exams`: אותה לחיצה → הנתיב `/calendar`, והגיליון של הזמן הפנוי פתוח אחרי שהיומן נטען.
- יום שכל הבלוקים שלו `done`: העוגן → "Today’s summary" → דיאלוג בשם `en.garden.celebrate.dayTitle`, גם כשתיבת החגיגות ריקה; ‏`localStorage` במפתח `archi.celebrated.<userId>` לא השתנה.
- שני בלוקים בסקירה: העוגן → "Morning review" → לכפתור של `[data-banner-row="review"]` יש `aria-expanded="true"`, והוא בפוקוס.
- משימה שלא נכנסה: העוגן → "What didn’t fit" → כנ"ל ל-`report`.
- `sendIntent('review')` כשאין בלוקים בסקירה: שום שורה לא נפתחת, אין שגיאה, והבקשה נצרכה.
- מבחן `pending` שעוד לא הוצג במכשיר, והגיליון של Archi פתוח: גיליון הסגירה לא נפתח; אחרי Escape הוא נפתח. (בבדיקה: להחזיק את התשובה של `GET /closures` עד אחרי שהגיליון של Archi נפתח, אחרת הסגירה נפתחת ראשונה.)
- `sendIntent('freeTime', Date.now() - 31_000)` ואז כניסה ליומן: שום גיליון לא נפתח.
- StrictMode (`renderRoute` כבר עוטף): הגיליון נפתח פעם אחת.
- קריאה בלבד עם `sendIntent('freeTime')`: שום גיליון לא נפתח.

`CalendarBanner.test.tsx`: ‏`request` פותח את השורה; ‏`id` חדש לאותה שורה אחרי שנסגרה פותח שוב; ‏`request` לשורה שלא מוצגת לא עושה כלום; ‏`expandTo="report"` עדיין עובד.

`rules.test.ts`: ‏`dayCelebration('2026-11-28')` שווה לאובייקט שלמעלה.

**פקודות** (מתוך `web/`): `npm test`, ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm run build`.

**קבלה:** כל הבדיקות ירוקות, כולל `celebrationFlow.test.tsx`, ‏`closureFlow.test.tsx` ו-`CalendarPage.test.tsx` בלי שינוי בהתנהגות שהן בודקות; `CalendarSheets.tsx`, ‏`FreeTimeSheet.tsx`, ‏`CelebrationSheet.tsx`, ‏`ReviewCard.tsx` ו-`PlanReport.tsx` לא השתנו.

---

## משימות המנהל (השיחה הראשית; לא נשלחות כמשימת מימוש)

### Task 6: צילומים ביום ובערב

**מודל:** subagent של `sonnet` לצילום; המנהל משווה. *למה:* הרצה מכנית של סקריפט, וההשוואה היא שיקול של המנהל.

- harness חדש: `~/studyflow-manager/screens/s40-shots-harness` (להעתיק מ-`s33-shots-harness`), פלט ל-`~/studyflow-manager/screens/s40-screens/`, עם `REPORT.md`. פורטים 4240 ו-4340 בלבד; **אף פעם לא 5173**.
- כל מצב ביום וב-Dusk, ב-390×844 וב-1280×800.
- **המסכים:** יומן (עם הבר ועם העוגן); יומן עם toast של Done; יומן ריק; רשימת המבחנים בסוף הגלילה; מסך מבחן; התקדמות; הגדרות בסוף הגלילה (המתגים ליד העוגן); אונבורדינג ומסך המיקוד (בלי עוגן).
- **הגיליון:** `home` בלי lead; עם lead של `review`, של `report` ושל `day`; ‏`screen` של היומן ושל ההגדרות; ‏`tip`; ‏`coach` (עם `archi.tier = pro`); ‏`home` בקריאה בלבד.
- **מה ש-Archi פותח:** `FreeTimeSheet` מהעוגן; שורת הסקירה פתוחה; גיליון סיכום היום.
- **נגישות:** טבעת הפוקוס על העוגן; 200% טקסט ביומן בטלפון; מסך ברוחב 360px (הבר עם שתי שורות).
- **בדיקה בסקריפט, לא בעין:** `getBoundingClientRect` של `[data-archi-anchor]` לא נחתך עם הניווט, עם הבר של `TasksSheet`, עם אזור ה-toast ועם כפתור ראשי בסוף הגלילה. כל חיתוך נכתב ב-`REPORT.md`.
- **מה המנהל מחפש:** Archi נראה כחלק מהמסך ולא כמדבקה; אין קצה של ריבוע; ב-Dusk אין הילה בהירה סביבו; שני Archi במסך אחד (העוגן וסרגל הצד, העוגן ושורת הפס) לא נראים כטעות.
- סטייה שמתקבלת נרשמת ב-Task 8; סטייה שלא מתקבלת חוזרת למפתח של Task 3 או 4.

### Task 7: סקירה סופית של הענף

**מודל:** הסוקר ב-`fable`. *למה:* זו סקירה של דמות וקול, לא רק של קוד.

לפי Review Focus, מול הצילומים של Task 6. ממצאים חוזרים למפתח של המשימה הרלוונטית.

### Task 8: מסמכים

**מודל:** המנהל; subagent של `fable` לעדכון ההדמיה. *למה:* ההדמיה היא עיצוב.

- `docs/design/design-language.md`: סעיף חדש **6ד, "Archi הקבוע: העוגן והגיליון (S40)"**: המקום והמידות, ארבעת המבטים, ה-lead, ה-intent, המנוי, קריאה בלבד, הסטיות שהתקבלו בצילומים. בסעיף 6: העוגן ב-`header`, ‏`lifted` של ה-toast, והרוחב של הבר. בסעיף 7: להחליף את "העוגן הקבוע בתחתית והתפריט שייכים ל-S40" בהפניה ל-6ד. בסעיף 6ג ("ה-toast כשגיליון פתוח"): שורה על `lifted`.
- `docs/spec/2026-10-19-studyflow-v2-design.md`, סעיף 7.9: פסקה על S40, ומה נשאר ל-S20 (מקור המנוי והשיחה).
- `docs/spec/2026-11-18-archie-look-and-gamification.md`: שורה ל-S40 בטבלה של סעיף 5; בסעיף 3.3 ("כמה ארצ׳י"): העוגן אינו הודעה, ולכן הכלל "פעם אחת בכל רגע" חל על מה ש-Archi אומר, לא על הנוכחות שלו.
- `docs/design/prototype/all-screens.html`: העוגן במסכי הטלפון והמחשב (ב-`tabbar` וב-`desktop()`), ה-`.peek` המקוצר, ו-band חדש עם ארבעת המבטים. `sourceGuards.test.ts` בודק שאין בה אימוג׳י.
- `CLAUDE.md`: שורה אחת בכללי העבודה: הנוכחות הקבועה של Archi היא `web/src/companion/`, והמנוי נקרא רק דרך `useTier()`.
- התוכנית הזו עוברת ל-`docs/archive/plans/`.

### Task 9: כל הפקודות, מיזוג ומפת הדרכים

**מודל:** המנהל.

- מתוך `web/`: ‏`npm test`, ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm run build`. ‏`api/` לא השתנה, ולכן הפקודות שלו לא נדרשות.
- `git merge --ff-only` ל-`main`, מחיקת הענף, ועדכון הסטטוס של S40 בלשונית "מצב עכשיו" של ה-artifact.
- ההחלטות לבעל המוצר שנשארו פתוחות נרשמות ב-artifact.

## מה נרשם ל-scopes אחרים

- **S41 (תנועה):** שלוש נקודות חיבור, בלי קוד חדש ב-`companion/`. (1) העוגן מרנדר `<Archie size="avatar">`: נשימה ומצמוץ נכנסים ל-`Archie.tsx`. (2) הגיליון משתמש ב-`entrance="hop"`: נפנוף יחליף אותו ב-prop אחד. (3) המצב לכל מבט הוא טבלה אחת ב-`ArchiSheet.tsx`: ‏`wisdom` של הטיפ עומד במקום `archi-thinking`.
- **S20 (שיחת Pro):** `useTier()` הוא המקום היחיד שמחליט; המבט `coach` הוא המקום שהשיחה נכנסת אליו; ושדה המנוי ב-`GET /me` הוא שינוי שרת של S20.
- **S29 (ליטוש):** axe על הגיליון; שלושה ניסוחים ל-`home.title`; הסבר ל-`/settings/delete-account`; עוגן שזז מעל המקלדת של הטלפון (בדיקה במכשיר).
- **לא נבנה כאן, בכוונה:** תג "יש לי מה לומר" על העוגן (דורש נתונים בכל מסך); `Raise to … a day` ככפתור ראשי עם "Not now" ב-`PlanReport`, כמו בהדמיה; פתיחה עצמית של סקירת הבוקר (החלטה 5 למטה).

## החלטות לבעל המוצר

1. **כרטיס Pro בתפריט החינמי.** א: אין כרטיס, ומנוי Pro נפתח ישר על השיחה (מה שתוכנן; כך כתוב בביקורת). ב: כרטיס "Talk to me" שמסומן Pro ואומר שהוא עוד לא פתוח. **המלצה: א**, עד שיש מחיר ושיחה אמיתית.
2. **מאיפה בא המנוי.** אין שדה כזה בשרת. א: `tier` ב-`GET /me`, כחלק מ-S20. ב: ספק תשלומים, ב-scope נפרד. **המלצה: א.** עד אז כולם Free, ו-Pro נראה רק ב-build של פיתוח.
3. **איפה אין עוגן.** באונבורדינג ובמסך המיקוד (שם Archi כבר מוביל בגדול). זו סטייה מ"בכל מסך" של השער. א: להשאיר כך. ב: עוגן גם במיקוד. **המלצה: א.**
4. **הבר "Today’s blocks" מתקצר** כדי ש-Archi יעמוד לידו. החלופה: Archi מעל הבר, מעל תיבות הסימון של הבלוקים. **המלצה: הבר המקוצר**; לאשר מול הצילומים.
5. **סקירת הבוקר נפתחת לבד בטלפון,** פעם ביום, כמו בהדמיה ("Archi opens the day"). היום היא שורה סגורה עם כפתור. א: להשאיר סגורה; Archi מוביל אליה מהגיליון שלו. ב: לפתוח לבד בכניסה הראשונה של היום (כשעה נוספת, מעל ה-`request` של Task 5). **המלצה: ב, אחרי שרואים את S40 בצילומים.**
6. **ה-toast בטלפון עולה ב-24px,** כדי לא לכסות את Archi. החלופה: Archi נעלם בזמן toast. **המלצה: להעלות**; לאשר מול הצילומים.
7. **במחשב: עוגן צף בפינה, גם ביומן,** שם Archi כבר עומד בראש סרגל הצד. החלופה: ביומן במחשב Archi של סרגל הצד הוא העוגן. **המלצה: עוגן אחד באותו מקום בכל מסך.**
