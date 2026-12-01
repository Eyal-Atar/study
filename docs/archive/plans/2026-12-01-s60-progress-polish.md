# S60: ליטוש מסך ההתקדמות

תאריך: 1.12.2026. ענף: `s60-progress-polish` (מ-`main` ‏4894a1e). Worktree: ‏`~/studyflow-manager/worktrees/s60-progress`.

## למה

אייל ראה את הצילומים של S58: כל המסכים טובים, ומסך ההתקדמות חלש. שלוש סיבות: 15 תגים נעולים תופסים כ-60% מהדף בטלפון (הדף כולו 1,953px), השמיים של הגן ריקים, והמסך כמעט לא זז. הבקשה: שיפור **מאופק**. בלי קונפטי, בלי לולאות, כל תנועה פעם אחת בכניסה ועד 1200ms.

צילומי "לפני": `~/studyflow-manager/screens/s60-progress/before/day/progress-data-full-390.png` ו-`-1280.png`.

## איך החלקים מתחברים

```
ProgressPage
 └─ div.progress-board [data-entering למשך 1200ms]     ← Task 3: מתג אחד לכל תנועות הכניסה
     ├─ GardenCard → GardenScene backdrop              ← Task 2: שמש, עננים, גבעות
     ├─ LevelCard (LevelRing entrance) | StreakCard    ← Task 3
     ├─ DayStrip (עלים 20px, עמודת היום)                ← Task 3
     ├─ BadgeGrid: Earned / Next up / See all          ← Task 1
     └─ ArchiveList (לא משתנה)
```

- **מתג אחד לתנועה.** `ProgressPage` שם `data-entering` על העטיפה של הלוח ל-1200ms אחרי שהנתונים הגיעו, וכל כלל ב-`progress.css` מתחיל ב-`.progress-board[data-entering]`. *למה:* רענון של `GET /progress` לא מרכיב את העטיפה מחדש, ולכן שום דבר לא מתנגן שוב, ואף רכיב לא צריך טיימר משלו.
- **הגן נשאר בעלים של עצמו.** `GardenCard` ממשיך עם הטיימר שלו (`SWAY_MS`), והרקע החדש נע רק כש-`play === 'open'`. *למה:* הבדיקות הקיימות של הנדנוד נשארות כמו שהן.
- **בלי נכס חיצוני ובלי תלות חדשה.** Lottie, ‏Rive ו-animate.css נבדקו ונדחו (הפירוט נכתב למסמך העיצוב ב-Task 5). הכול SVG ו-CSS בקוד.

## Global Constraints

כל משימה מחויבת לכל אלה:

1. עובדים רק ב-`~/studyflow-manager/worktrees/s60-progress`. לא ב-`~/studyflow`. לא נוגעים ב-`api/` ולא במסכים אחרים.
2. טקסט שהמשתמש רואה רק ב-`web/src/i18n/en.ts` (או `enGarden.ts`), בקול של Archi בגוף ראשון (`docs/design/archi-voice.md`): רגוע, בלי סימן קריאה, איות בריטי, גרש מעוגל (`’`). אפס אימוג'י. אייקונים רק מ-`web/src/ui/icons/`.
3. תוכן משתמש דרך `ui/UserText` או `isolate()`. (שמות התגים הם טקסט של המוצר, לא של המשתמש.)
4. תנועה: כל `animation` ו-`@keyframes` חדש בתוך `@media (prefers-reduced-motion: no-preference)`; מחלקת תנועה של Tailwind עם `motion-safe:`; המשך הוא `var(--duration-…)` או `calc()` עליו, אף פעם לא `ms` או `s` גולמי; keyframes נוגעים רק ב-`opacity`, ‏`scale`, ‏`rotate`, ‏`translate`, ‏`transform`; אין `infinite` מחוץ ל-`web/src/archie/`; אין `Element.animate` חדש (`web/src/test/motionGuards.test.ts`).
5. כל תנועה חדשה רצה **פעם אחת בכניסה** ונגמרת (השהיה + משך) עד **1200ms**. עם reduced motion מוצג מצב הסיום מיד.
6. ה-tokens הקיימים: `--duration-fast: 120ms`, ‏`--duration-slow: 240ms`, ‏`--duration-gesture: 400ms`, ‏`--duration-celebrate: 600ms`, ‏`--ease-standard`. אין token חדש ואין צבע חדש.
7. tokens של sky (`sky-from`, ‏`sky-to`, ‏`sky`) רק ב-`web/src/garden/GardenScene.tsx` (`web/src/companion/presenceGuards.test.ts`).
8. אין תלות חדשה (`package.json` לא משתנה). רק דמות Archi צפה אחת בכל רגע: לא מוסיפים `Archie` או `ArchiSays` למסך.
9. יעדי מגע 44px לפחות.
10. פורט 5173 תפוס: **לא מריצים** `npm run dev` או `npm run preview`. מצלמים עם `npm run shots -- --filter progress` (מתוך `web/`).
11. לפני דוח, מתוך `web/`: ‏`npm test`, ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm run build`. כולם ירוקים.
12. בדיקה נכתבת ונכשלת לפני הקוד. ה-commit נעשה על ידי המנהל: המפתח מדווח אילו קבצים השתנו.
13. הערות בקוד באנגלית, כמו בשאר הקובץ.

## סדר ותלויות

Task 1 → Task 2 → Task 3 → Task 4 → Task 5, אחת אחרי השנייה. Task 2 לא תלויה ב-1 (קבצים אחרים), אבל רצה אחריה כדי שלא יהיו שני מפתחים באותו worktree. Task 3 תלויה ב-1 (שורת Earned) וב-2 (לא נוגעת ב-`garden.css`). Task 4 תלויה ב-1–3. Task 5 מתעדת את מה שנבנה ב-1–4.

---

### Task 1: התגים: Earned, ‏Next up, ו-See all

**מודל: `sonnet`.** מימוש רגיל של רכיב עם בדיקות, בלי החלטות עיצוב פתוחות.

**מה ולמה.** היום `BadgeGrid` מציג את כל 18 התגים בחמש קבוצות, ורובם נעולים. במקום זה, שלושה חלקים: מה שהושג, התג הבא בכל קבוצה עם פס התקדמות, וקטע סגור שפותח את הרשת המלאה. *למה:* מה שמעניין הוא מה שיש לי ומה קרוב; הרשימה המלאה נשארת במרחק לחיצה.

**קבצים**
- חדש: `web/src/progress/nextBadges.ts`, ‏`web/src/progress/nextBadges.test.ts`
- שינוי: `web/src/progress/BadgeGrid.tsx`, ‏`web/src/i18n/en.ts` (תחת `progress.badges`), ‏`web/src/progress/ProgressPage.test.tsx`
- לא משנים: `ui/ProgressBar.tsx`, ‏`ui/CollapsibleSection.tsx`, ‏`garden/BadgeStone.tsx`.

**טקסטים חדשים ב-`en.progress.badges`** (בדיוק כך):

```ts
earnedTitle: 'Earned',
nextTitle: 'Next up',
seeAll: (total: number) => `See all ${String(total)} badges`,
none: 'No badges yet. I’ll set a stone in your garden for each one you earn.',
progressTo: (name: string) => `Progress to ${name}`,
```

**`nextBadges.ts`**
- מעבירים לכאן מ-`BadgeGrid.tsx` את `GROUPS` (`['first', 'blocks', 'streak', 'level', 'xp']`) ואת `currentFor(group, progress)` ומייצאים אותם; `BadgeGrid` מייבא מכאן.
- `export function nextBadges(progress: Progress): { badge: Badge; current: number }[]`: לכל קבוצה לפי הסדר של `GROUPS`, התג **הראשון** ב-`progress.badges` (סדר השרת) ש-`earned === false`. קבוצה שכולה הושגה לא מחזירה כלום. לכל היותר 5. `current` הוא `Math.min(currentFor(group, progress), badge.threshold)`.

**`BadgeGrid.tsx`, המבנה החדש** (ה-`section` והשורה העליונה "Badges" + "4 of 18 earned" נשארות):
1. **Earned.** אם יש תג שהושג: `SectionHeading level={3}` עם `t.earnedTitle`, ו-`ul aria-label={t.earnedTitle}` עם המחלקות של הרשת הקיימת (`grid grid-cols-3 gap-2 min-[360px]:grid-cols-4`) ו-`BadgeTile` הקיים לכל תג שהושג, בסדר השרת. אם אין אף תג: `<p className="text-body">{t.none}</p>` במקום הכותרת והרשימה.
2. **Next up.** אם `nextBadges` לא ריק: `SectionHeading level={3}` עם `t.nextTitle`, ו-`ul aria-label={t.nextTitle} className="grid grid-cols-1 gap-2 sm:grid-cols-2"`. כל פריט:
   - `li className="flex items-center gap-3 rounded-card border border-dashed border-line bg-surface p-2"` עם `data-next={badge.key}`
   - `BadgeStone` ‏44px, ‏`earned={false}`, עם `tier` ו-`tiers` מ-`badgeTier(progress.badges, badge.key)`
   - `div className="flex min-w-0 flex-1 flex-col gap-1"`: שם התג (`span className="text-small font-medium"`), ומתחתיו `<ProgressBar aria-label={t.progressTo(name)} value={current} max={badge.threshold} valueText={t.towards(formatNumber(current), formatNumber(badge.threshold))} />`. הפס מציג לבד את "12 of 20" בסוף השורה.
3. **See all.** `CollapsibleSection level={3} title={t.seeAll(progress.badges.length)} isExpanded={open} onExpandedChange={setOpen}` עם `useState(false)`. בתוכו הרשת המקובצת הקיימת, בלי שינוי, חוץ מדבר אחד: כותרת הקבוצה היא `<h4 className="text-small font-medium text-ink-muted">` במקום `SectionHeading level={3}`. *למה `CollapsibleSection` ולא `ui/Disclosure`:* ל-`Disclosure` יש פאנל עם מילוי וריפוד שמתאים להערה קצרה, לא לרשת אריחים; `CollapsibleSection` כבר נותן `aria-expanded`, יעד של 56px ו-`hidden="until-found"`. *למה `h4`:* הקבוצות יושבות עכשיו מתחת ל-`h3`, ומתווה הכותרות צריך לרדת רמה.

כשהקטע פתוח, תג שהושג מופיע פעמיים (ב-Earned וברשת המלאה). זה מקובל: הרשת המלאה היא "הכול".

**בדיקות לכתוב קודם**

`nextBadges.test.ts` (עם `makeProgress` ו-`newUserProgress` מ-`testFixtures.ts`):
- `makeProgress()` מחזיר לפי הסדר: `task_master_20` (12), ‏`iron_will_10` (9), ‏`knowledge_seeker_5` (2), ‏`xp_5000` (1240). הקבוצה `first` חסרה כי הושגה.
- `newUserProgress()` מחזיר 5: `first_task` (0), ‏`task_master_10` (0), ‏`iron_will_7` (0), ‏`knowledge_seeker_5` (1), ‏`xp_1000` (0).
- כשכל התגים הושגו: מערך ריק.
- `current` לא עובר את ה-`threshold` (למשל `blocks_done: 30` עם `task_master_20` לא מושג נותן 20).

`ProgressPage.test.tsx`:
- חדש: עם `makeProgress()`, הרשימה בשם "Earned" מכילה 4 פריטים; הרשימה "Next up" מכילה 4 פריטים; ב-"10 days straight" יש `progressbar` בשם `Progress to 10 days straight` עם `aria-valuetext` ‏"9 of 10".
- חדש: הכפתור `See all 18 badges` קיים עם `aria-expanded="false"`; אחרי לחיצה `aria-expanded="true"` ויש חמש כותרות `h4` של הקבוצות.
- חדש: עם `newUserProgress()` מוצג `t.badges.none`, אין רשימה בשם "Earned", וב-"Next up" יש 5 פריטים.
- חדש: כשכל התגים הושגו אין כותרת "Next up".
- עדכון של הבדיקות הקיימות על הרשת (שורות 152–240: "badges by group", "a badge from a newer server", "a badge not earned shows how far", "earned or not is said by the icon", "18 tiles in five groups", "each group of badges is a named list"): כל אחת לוחצת קודם על `See all 18 badges` ומחפשת בתוך הפאנל שנפתח (`within`), כי אריח שהושג מופיע עכשיו גם ב-Earned. הספירות בתוך הפאנל לא משתנות (5 רשימות, 18 פריטים, 14 "Not earned yet"); כותרות הקבוצות נבדקות ב-`level: 4`.

**קבלה**
- `npm test`, ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm run build` ירוקים.
- ברירת המחדל: הקטע סגור, ואין במסך אריח נעול מחוץ ל-"Next up".
- אין עברית ואין אימוג'י בקוד; כל טקסט מ-`en.ts`.

---

### Task 2: הגן: שמש, עננים וגבעות (prop ‏`backdrop`)

**מודל: `fable`** (אם לא זמין: `opus`). ציור SVG ושיפוט מול צילום בשתי הערכות.

**מה ולמה.** השמיים של הגן הם gradient ריק. מוסיפים שכבת רקע מאחורי החול: שמש רכה, שלושה עננים ושורת גבעות רחוקה. רק מסך ההתקדמות מבקש אותה, דרך prop אופציונלי. *למה prop:* גיליון החגיגה (`celebrate/CelebrationSheet.tsx`) מצייר את אותה סצנה קטנה פעמיים ("לפני" ו"אחרי"), ושם רקע היה מעמיס.

**קבצים**
- שינוי: `web/src/garden/GardenScene.tsx`, ‏`web/src/garden/gardenShapes.ts`, ‏`web/src/garden/garden.css`, ‏`web/src/progress/GardenCard.tsx`
- בדיקות: `web/src/garden/GardenScene.test.tsx`, ‏`web/src/garden/gardenCss.test.ts`, ‏`web/src/progress/GardenCard.test.tsx`
- לא משנים: `celebrate/CelebrationSheet.tsx`.

**הסצנה.** רשת של 360 × 160, קו האדמה `GROUND_Y = 112`. ה-SVG לא חותך (`overflow="visible"`), ולכן כל מה שרחב נמשך מ-`x=-200` עד `x=560`, כמו החול.

ב-`gardenShapes.ts`, ערכי פתיחה (מותר לכוונן כל מספר עד ±6 יחידות מול הצילום, ולכתוב בדוח מה השתנה):

```ts
export const BACKDROP = {
  sun: { cx: 300, cy: 38, r: 13, halo: 21 },
  // Each cloud: its place and scale; the shape is CLOUD.
  clouds: [
    { x: 58, y: 36, scale: 1 },
    { x: 150, y: 20, scale: 0.8 },
    { x: 236, y: 44, scale: 0.65 },
  ],
  hills: 'M-200 112V103C-150 95-95 95-40 102C0 107 40 98 95 97C150 96 190 106 245 104C295 102 335 93 400 97C460 101 510 104 560 101V112Z',
} as const
// A cloud: three ellipses [cx, cy, rx, ry] around its own origin.
export const CLOUD = [[0, 0, 16, 6], [-7, -5, 8, 6], [6, -6, 10, 7]] as const
```

ב-`GardenScene.tsx`:
- prop חדש: `/** The far layer behind the sand: a sun, three clouds and a row of hills. The progress screen asks for it. */ backdrop?: boolean`.
- כש-`backdrop` אמת, **הילד הראשון** של ה-`svg` (לפני החול) הוא `<g aria-hidden="true" data-part="backdrop" pointerEvents="none">` ובו, לפי הסדר:
  1. ההילה: `circle` ברדיוס `halo`, ‏`className="fill-pebble"`, ‏`opacity={0.35}`; והשמש: `circle` ברדיוס `r`, ‏`className="fill-pebble"`. שניהם בתוך `<g data-part="sun">`.
  2. שלושה `<g data-part="cloud" transform="translate(x y) scale(s)">`, ובכל אחד `<g>` פנימי עם שלוש ה-`ellipse` של `CLOUD`, ‏`className="fill-sky-to"`, ‏`opacity={0.9}`.
  3. הגבעות: `<path data-part="hills" d={BACKDROP.hills} className="fill-sprout" opacity={0.45} />`.
- *למה הצבעים האלה:* לשלושתם יש ערך ב-Dusk בלי ענף בקוד. `pebble` הוא זהב בהיר ביום ובהיר גם בערב, כך שהעיגול נקרא שמש ביום וירח בערב. `sky-to` הוא הקצה הבהיר של השמיים, כך שענן הוא "שמיים בהירים יותר" ונשאר שקט. `sprout` שקוף למחצה נראה רחוק, והצמחים שלפניו נשארים קריאים בזכות קו ה-`brand` שלהם.
- אם ענן לא נראה מספיק באחת הערכות: מותר `fill-surface` עם `opacity={0.6}` במקום, ולכתוב זאת בדוח. אין צבע אחר.
- התנועה: כש-`backdrop` וגם `play === 'open'`, ה-`<g data-part="sun">` מקבל `className="garden-sun-rise"`, וה-`<g>` **הפנימי** של כל ענן מקבל `className="garden-cloud-drift"`. *למה הפנימי:* `transform` של CSS מחליף את ה-`transform` של ה-attribute, והמיקום יושב על החיצוני.

ב-`garden.css`, בתוך בלוק ה-`no-preference` הקיים:

```css
.garden-sun-rise {
  animation: garden-sun-rise calc(var(--duration-celebrate) * 2) var(--ease-standard) 1 both;
}
.garden-cloud-drift {
  animation: garden-cloud-drift calc(var(--duration-celebrate) * 2) var(--ease-standard) 1 both;
}
@keyframes garden-sun-rise {
  from { opacity: 0.4; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes garden-cloud-drift {
  from { transform: translateX(-8px); }
  to { transform: translateX(0); }
}
```

`calc(var(--duration-celebrate) * 2)` הוא 1200ms, בדיוק `SWAY_MS`. *למה לא `1200ms`:* קוד חדש לוקח משך מ-token (סעיף 8); שלושת המשכים הגולמיים הישנים בקובץ נשארים. מעדכנים גם את ההערה בראש הקובץ.

ב-`GardenCard.tsx`: מוסיפים `backdrop` ל-`<GardenScene … />`. שום דבר אחר.

**בדיקות לכתוב קודם**
- `GardenScene.test.tsx`: בלי `backdrop` אין `[data-part="backdrop"]`. עם `backdrop`: הוא הילד הראשון של ה-`svg`, ‏`aria-hidden="true"`, ויש בו `[data-part="sun"]` אחד, שלושה `[data-part="cloud"]` ו-`[data-part="hills"]` אחד; אין בו אף אלמנט עם `role` או `tabindex`. עם `backdrop` בלי `play`: אין `.garden-sun-rise` ואין `.garden-cloud-drift`. עם `backdrop` ו-`play: 'open'`: ‏`.garden-sun-rise` אחד ושלושה `.garden-cloud-drift`. עם `play: 'open'` בלי `backdrop`: אין אף אחד מהם.
- `gardenCss.test.ts`: שני הכללים החדשים כתובים עם `calc(var(--duration-celebrate) * 2)`; ובקובץ, אחרי הסרת ההערות, יש בדיוק ארבעה משכים גולמיים כמו היום (`1200ms` פעמיים, ‏`240ms`, ‏`400ms`).
- `GardenCard.test.tsx`: הסצנה של מסך ההתקדמות מכילה `[data-part="backdrop"]`; אחרי `SWAY_MS` אין `.garden-sun-rise`.
- בדיקה שקוראת את `celebrate/CelebrationSheet.tsx` כטקסט ומוודאת שאין בו `backdrop` (אפשר להוסיף ל-`GardenScene.test.tsx`).

**קבלה**
- ארבע הפקודות ירוקות, כולל `presenceGuards.test.ts` ו-`motionGuards.test.ts`.
- `npm run shots -- --filter progress` רץ בלי כישלון. מסתכלים על `web/.shots/app/` בשתי הערכות ובשני הרוחבים: השמש, העננים והגבעות נראים, אף אחד מהם לא מסתיר צמח, אבן או פרח, והגבעות מגיעות עד שני הקצוות גם ב-1280.
- הגיליון של החגיגה לא השתנה.

---

### Task 3: תנועת הכניסה ורצועת 14 הימים

**מודל: `fable`** (אם לא זמין: `opus`). תזמון של ארבע תנועות קטנות שצריכות להרגיש כמו רגע אחד.

**מה ולמה.** היום רק הגן זז בכניסה. מוסיפים ארבע תנועות קצרות, פעם אחת, שכולן נגמרות עד 1200ms: העלים של ימי הלימוד צומחים בזה אחר זה, טבעת הרמה מתמלאת, האבנים של Earned מתיישבות, ועלה הרצף מתנדנד. ורצועת הימים מקבלת עלים גדולים יותר ועמודה מודגשת להיום.

**קבצים**
- חדש: `web/src/progress/progress.css`, ‏`web/src/progress/useEntrance.ts`, ‏`web/src/progress/progressCss.test.ts`
- שינוי: `ProgressPage.tsx`, ‏`DayStrip.tsx`, ‏`LevelRing.tsx`, ‏`LevelCard.tsx`, ‏`StreakCard.tsx`, ‏`BadgeGrid.tsx` (כולם ב-`web/src/progress/`), ‏`web/src/test/motionGuards.test.ts`
- בדיקות: `ProgressPage.test.tsx`, ‏`DayStrip.test.tsx`
- לא משנים: `garden/*`, ‏`celebrate/*`.

**המתג.** `useEntrance.ts`: ‏`export const ENTRANCE_MS = 1200` ו-`export function useEntrance(): boolean`, שמחזיר `true` מההרכבה ועד ש-`setTimeout` של `ENTRANCE_MS` רץ, ואז `false` (אותו דפוס כמו `opening` ב-`GardenCard.tsx`, עם ניקוי הטיימר).
ב-`ProgressPage.tsx`: הענף של הנתונים (מ-`GardenCard` עד `ArchiveList`) עובר לרכיב פנימי `ProgressBoard` שקורא ל-`useEntrance()` ומחזיר `<div className="progress-board space-y-section" {...(entering ? { 'data-entering': '' } : {})}>`. הקובץ מייבא את `./progress.css`. *למה רכיב פנימי:* הטיימר צריך להתחיל כשהנתונים מוצגים, לא כשמסך הטעינה עולה.

**`progress.css`** (הכול בתוך `@media (prefers-reduced-motion: no-preference)`, חוץ משני כללי `transform-origin`):

```css
.progress-day-grow,
.progress-streak-sway {
  transform-origin: 50% 100%;
}

@media (prefers-reduced-motion: no-preference) {
  .progress-board[data-entering] .progress-day-grow {
    animation: progress-grow var(--duration-slow) var(--ease-standard) 1 both;
    animation-delay: calc(var(--duration-fast) * 0.5 * var(--i, 0));
  }
  .progress-board[data-entering] .progress-stone-settle {
    animation: progress-settle var(--duration-gesture) var(--ease-standard) 1 both;
    animation-delay: calc(var(--duration-fast) * var(--i, 0));
  }
  .progress-board[data-entering] .progress-streak-sway {
    animation: progress-sway var(--duration-celebrate) ease-in-out 1;
  }
  @keyframes progress-grow {
    from { opacity: 0; scale: 0.4; }
    to { opacity: 1; scale: 1; }
  }
  @keyframes progress-settle {
    from { opacity: 0; translate: 0 -8px; }
    to { opacity: 1; translate: 0 0; }
  }
  @keyframes progress-sway {
    0% { rotate: 0deg; }
    30% { rotate: 8deg; }
    65% { rotate: -5deg; }
    100% { rotate: 0deg; }
  }
}
```

החשבון: עלה אחרון (`--i: 13`) מתחיל ב-780ms ונגמר ב-1020ms. אבן אחרונה (`--i: 6`) מתחילה ב-720ms ונגמרת ב-1120ms. הנדנוד והטבעת: 600ms. הכול מתחת ל-1200ms.

**איפה המחלקות**
- `DayStrip.tsx`: ה-`span` שעוטף את האייקון מקבל `progress-day-grow` ו-`style={{ '--i': index } as CSSProperties}` **רק** כש-`mark === 'studied'` (`index` הוא המקום של היום ברצועה, 0–13, כך שהקצב הולך משמאל לימין).
- `BadgeGrid.tsx`: ברשימת **Earned בלבד**, האבן של כל אריח עטופה ב-`span className="progress-stone-settle"` עם `--i` של `Math.min(index, 6)`. `BadgeTile` מקבל prop אופציונלי (למשל `settle?: number`); ברשת המלאה הוא לא מועבר.
- `StreakCard.tsx`: ה-`StreakLeafIcon` מקבל גם `progress-streak-sway`, **רק** כש-`current > 0`. *למה:* רצף של אפס הוא הזמנה שקטה, לא משהו לנופף בו.
- `LevelRing.tsx`: prop אופציונלי `entrance?: boolean`. כשהוא אמת, ה-`circle` של `data-part="arc"` מקבל גם `motion-safe:transition-[stroke-dasharray] motion-safe:duration-(--duration-celebrate) motion-safe:starting:[stroke-dasharray:0_100]`. `LevelCard` מעביר `entrance`; גיליון החגיגה לא (יש לו `Element.animate` משלו). ה-`strokeDasharray` נשאר **attribute** ולא עובר ל-`style`. *למה כך:* keyframes מותרים רק ל-`opacity` ול-transform, אז המילוי הוא `transition` מ-`@starting-style`, כמו הכניסה של ה-toast; inline style היה גובר על `@starting-style` ומבטל את המעבר. דפדפן בלי `@starting-style` מציג את הטבעת מלאה מיד. רענון שמשנה את האחוז מזיז את הקשת מהערך הישן לחדש, לא מאפס.

**רצועת 14 הימים** (`DayStrip.tsx`)
- `LEAF_SIZE = 20` (במקום 18), לעלה ולספל.
- ה-`ol`: ‏`gap-0.5` במקום `gap-1`. *למה:* ב-320px עמודה היא כ-18.7px, ועם רווח של 4px עלים של 20px היו נוגעים.
- ה-`li` של היום מקבל `rounded-control bg-brand-soft py-1`, וכל `li` אחר מקבל `py-1` (כדי שהשורה לא תקפוץ). הקו התחתון `border-b-2 border-brand` נשאר. האות של היום ב-`text-ink` במקום `text-ink-muted`. *למה:* הצורה (הקו) נושאת את המשמעות והרקע רק עוזר לעין; ו-`ink` על `brand-soft` הוא זוג טקסט בטוח בשתי הערכות.

**השומר.** ב-`motionGuards.test.ts`, בבדיקה "a new animation takes its duration from a token", מוסיפים את `'progress/progress.css'` לרשימת הקבצים (היום `['archie/archie.css', 'ui/motion.css']`) ו-`expect` שהוא נמצא ברשימה. *למה:* היום כלל ה-token נאכף רק על שני הקבצים האלה, ו-`progress.css` היה עובר גם עם `ms` גולמי.

**בדיקות לכתוב קודם**
- `progressCss.test.ts` (קורא את הקובץ מהדיסק, כמו `garden/gardenCss.test.ts`): אין `infinite`; אין `ms`/`s` גולמי; כל `animation` ו-`@keyframes` בתוך בלוק ה-`no-preference`; כל כלל תנועה מתחיל ב-`.progress-board[data-entering]`.
- `ProgressPage.test.tsx` (עם `vi.useFakeTimers({ shouldAdvanceTime: true })`, כמו הבדיקה "a refresh of GET /progress does not play the opening again"): אחרי שהנתונים הגיעו ל-`.progress-board` יש `data-entering`; אחרי 1200ms אין; אחרי `invalidateQueries` ותשובה שנייה עדיין אין. במצב טעינה ובמצב שגיאה אין `.progress-board`.
- `ProgressPage.test.tsx`: ל-`[data-part="arc"]` בכרטיס הרמה יש את המחלקה `motion-safe:starting:[stroke-dasharray:0_100]`, וה-attribute ‏`stroke-dasharray` הוא הערך הסופי (`24.0 100` ל-`makeProgress()`).
- `ProgressPage.test.tsx`: `.progress-streak-sway` קיים עם `streak.current: 4` ולא קיים עם `current: 0`; ב-Earned יש `.progress-stone-settle` לכל אריח, ובפאנל של See all אין.
- `DayStrip.test.tsx`: מספר ה-`.progress-day-grow` שווה למספר ימי הלימוד, ולכל אחד `--i` לפי המקום שלו; יום `rest` ויום `open` בלי המחלקה; האייקונים ברוחב 20; ה-`li` של היום עם `bg-brand-soft` והקו `border-brand` עדיין שם.

**קבלה**
- ארבע הפקודות ירוקות.
- `npm run shots -- --filter progress` בלי כישלון; בצילום (שנלקח אחרי שהתנועה נגמרה) המסך במצב הסיום: כל העלים מלאים, הטבעת בערכה, האבנים במקומן.
- התנועה עצמה לא נראית בצילום. המפתח כותב בדוח שהיא נבדקה בקריאת ה-CSS ובבדיקות בלבד, כדי שהמנהל יסתכל עליה חי.

---

### Task 4: צילומים: scenes חדשים, נתוני ההדגמה, ו-strict ירוק

**מודל: `sonnet`.** שינויים קטנים בכלי הצילום ותיקון של מה שהשער הקשיח מוצא.

**מה ולמה.** כלי הצילום תומך בפעולה לפני הצילום (`scene.act`, ממומש ב-`web/shots/run/acts.ts`), אז מוסיפים scene לקטע התגים הפתוח ו-scene של reduced motion. ומתקנים סתירה בנתוני ההדגמה שנחשפת עכשיו.

**קבצים**
- שינוי: `web/shots/scenes.ts`, ‏`web/shots/run/acts.ts`, ‏`web/shots/app/server/progress.ts`
- אם השער מוצא משהו: הקבצים של Task 1–3 ב-`web/src/progress/`.

**שלבים**
1. `acts.ts`, פעולה חדשה:
   ```ts
   // The progress board's folded "See all badges" section (the page scrolls back up before the full-page shot).
   openBadges: async (page) => {
     await clickText(page, 'main h3 button', 'See all')
     await page.evaluate(() => {
       window.scrollTo(0, 0)
     })
     await sleep(400)
   },
   ```
2. `scenes.ts`, תחת `// ---- Progress ----`, אחרי `progress-empty`:
   ```ts
   scene('progress-badges-open', '/progress', 'data', 'onboarded', 'The progress board with "See all badges" opened: every badge by group.', { storage: CELEBRATED, act: 'openBadges' }),
   scene('progress-reduced-motion', '/progress', 'data', 'onboarded', 'The progress board with reduced motion: the end state at once.', { storage: CELEBRATED, reduced: true, viewports: ['phone'] }),
   ```
3. נתוני ההדגמה: ב-`shots/app/server/progress.ts` ל-`PROGRESS` יש `streak.longest: 9` אבל `iron_will_7` (סף 7) לא מושג, ולכן "Next up" היה מציג "A week straight, 7 of 7". מוסיפים `iron_will_7: '2026-11-21T20:00:00Z'` ל-`makeBadges` של `PROGRESS`, ומוסיפים `'iron_will_7'` למערך `badges` של `CELEBRATED` ב-`scenes.ts`. *למה שניהם:* תג שהושג ולא רשום כ"נחגג" פותח גיליון חגיגה לבד ומכסה את הצילום.
4. מריצים מתוך `web/`: ‏`npm test` (הבדיקה `scenes.test.ts` מוודאת שלכל `act` יש פעולה), ואז `SHOTS_STRICT=1 npm run shots -- --filter progress`.
5. מה שהשער מוצא (גלילה אופקית, יעד קטן מ-44px, שגיאת קונסול, טקסט מחוץ לסולם) מתקנים בקוד של `web/src/progress/`. לא מוסיפים חריג ל-`DOCUMENTED_TARGETS`.

**קבלה**
- `SHOTS_STRICT=1 npm run shots -- --filter progress` ירוק: כל ה-scenes של progress, בשתי הערכות (`day`, ‏`dusk`) ובשני הרוחבים.
- בדוח של הכלי, `progress-data` בטלפון: גובה הדף לכל היותר **1,450px** (היה 1,953px). אם הוא גבוה יותר, כותבים את המספר בדוח למנהל ולא משנים עיצוב לבד.
- בצילום של `progress-data`: ב-"Next up" ארבעה פריטים: "20 blocks" (12 of 20), ‏"10 days straight" (9 of 10), ‏"Level 5" (2 of 5), ‏"5,000 XP" (1,240 of 5,000); ב-Earned ארבע אבנים; ואף גיליון לא נפתח לבד.
- בצילום של `progress-empty`: המשפט `No badges yet. I’ll set a stone in your garden for each one you earn.` וחמישה פריטים ב-"Next up".
- ה-scenes של היומן עדיין ירוקים: `npm run shots -- --filter calendar-data` בלי גיליון חגיגה.
- ארבע הפקודות ירוקות.
- בדוח: הנתיב `web/.shots/app/` ורשימת הקבצים של progress, כדי שהמנהל יעתיק אותם ל-`~/studyflow-manager/screens/s60-progress/after/`.

---

### Task 5: מסמך העיצוב

**מודל: `sonnet`.** כתיבה מדויקת בעברית מול הקוד; אין קוד.

**מה ולמה.** `docs/design/design-language.md` הוא המקור המחייב, והוא מתאר את המסך הישן. מעדכנים אותו למה שנבנה, ורושמים את ההחלטה על נכסים חיצוניים כדי שלא תיפתח מחדש.

**קובץ:** `docs/design/design-language.md` בלבד. בעברית, מונחים טכניים באנגלית, באותו סגנון של הסעיפים שמסביב. את הערכים קוראים מהקוד (`web/src/progress/`, ‏`web/src/garden/gardenShapes.ts`, ‏`garden.css`, ‏`progress.css`), לא מהתוכנית, כי Task 2 רשאית לכוונן מספרים.

**מה מעדכנים**
1. **`### מסך ההתקדמות`** (תחת 6ג):
   - הנקודה של התגים נכתבת מחדש: Earned (האריח הקיים), ‏Next up (התג הראשון שלא הושג בכל קבוצה, עד 5, עם `ProgressBar` ו-"12 of 20"), ו-`CollapsibleSection` ‏"See all 18 badges" סגור כברירת מחדל עם הרשת המקובצת (`h4` לכל קבוצה); המשפט כשאין תגים; ולמה (S60, אייל 1.12.2026: 15 תגים נעולים תפסו כ-60% מהדף).
   - הנקודה של 14 הימים: 20px, ‏`gap-0.5`, עמודת היום על `brand-soft` עם הקו ואות ב-`ink`.
   - נקודה חדשה, "תנועת הכניסה": המתג `data-entering` על `.progress-board` ל-1200ms (`useEntrance`), וטבלה של ארבע התנועות (מה זז, keyframes או transition, משך, השהיה), כולל החשבון שהאחרונה נגמרת ב-1120ms, ומה קורה ב-reduced motion.
   - נקודה חדשה, "נכסים חיצוניים (S60)": טבלה קצרה של מה שנבדק ולמה לא.

     | מקור | רישיון | למה לא |
     | --- | --- | --- |
     | LottieFiles | Lottie Simple License, מותר שימוש מסחרי | הנגן `lottie-web` light הוא כ-47KB gzip; האנימציות הגנריות לא בקו של הגן ושל Archi שמצוירים בקוד; סעיף 8 קובע "בלי ספריית אנימציה" |
     | Rive | runtime חינמי | runtime כבד (wasm), ואותה סיבה |
     | animate.css ודומות | MIT | לא עומדות ב-`motionGuards.test.ts`: משכים שאינם מ-token ומאפיינים מחוץ לרשימה |

     והמסקנה: בלי נכס חיצוני ובלי תלות; הכול SVG ו-CSS בקוד (אייל, 25.11.2026: כל הנכסים נוצרים בקוד).
2. **`### הסצנה`** (תחת 6ג): משפט על ה-prop ‏`backdrop`: מה מצויר, באילו tokens ולמה (שמש ביום וירח בערב מאותו `pebble`), שרק `GardenCard` מבקש אותו, ושגיליון החגיגה לא.
3. **`### התנועה`** (תחת 6ג): בשורה "פתיחת מסך ההתקדמות" מוסיפים את השמש שעולה 8px ואת העננים שנעים 8px (`garden-sun-rise`, ‏`garden-cloud-drift`, ‏`calc(var(--duration-celebrate) * 2)`), ושורה חדשה לארבע תנועות הכניסה של הלוח.
4. **סעיף 8, רשימת החריגים של "מה שנכנס"** ("וזו כל הרשימה"): שני חריגים חדשים: עלה הרצף מתנדנד פעם אחת עד 8°, והעלים של 14 הימים צומחים ב-`scale` מ-0.4. ובנקודה "הכללים לקוד חדש": `progress/progress.css` נוסף לקבצים שהשומר בודק בהם משך מ-token.

**קבלה**
- כל מספר ושם מחלקה במסמך זהה לקוד (בודקים ב-`grep`).
- אין במסמך תיאור של הרשת הישנה כברירת מחדל.
- `npm test` מתוך `web/` ירוק.
- לא נוצר שום קובץ אחר.

---

## אחרי המשימות (המנהל)

סקירה סופית של הענף, כל הבדיקות, העתקת הצילומים ל-`~/studyflow-manager/screens/s60-progress/after/`, מיזוג `--ff-only`, העברת התוכנית ל-`docs/archive/plans/`, ועדכון מפת הדרכים. את התנועה עצמה צריך לראות חי (הצילומים מראים רק את מצב הסיום).
