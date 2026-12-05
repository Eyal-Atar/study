# W01: שם וניקוי (חלק הקוד)

**ענף:** `w01-name-and-cleanup` · **worktree:** `~/studyflow-manager/worktrees/w01` · **תאריך:** 2026-12-05
**מקור:** `docs/spec/2026-12-05-whatsnext-design.md` סעיפים 4 ו-5.9, `docs/design/design-language.md` סעיפים 2 ו-8.

חלק המסמכים של W01 כבר מוזג (main `76243d8`). התוכנית הזו מכסה את מה שנשאר: השם בקוד, האייקון, מחיקת ההדמיה הישנה ושתי הפקודות שקוראות אותה, ובדיקה סופית.

## שאלות למנהל

דברים שבהנחיות לא תואמים לקוד, או החלטות שצריך לאשר. התוכנית כבר בנויה לפי ברירת המחדל שמסומנת "ממליץ".

1. **"12 אזכורים של Archi ב-`en.ts`":** בפועל יש שבע מחרוזות שהמשתמש רואה, והשאר הערות. שש מהן הן תיאורי תמונה של הדמות (`en.archie.alt.*`, שורות 967 עד 972) ואחת היא הפתיחה של ההיכרות (שורה 258: "Hi, I’m Archi…"). בנוסף `enCompanion.anchor` הוא "Ask Archi". הדמות עצמה נמחקת ב-W04, ולכן **רק הפתיחה משתנה ב-W01** (Task 1). שבע המחרוזות של הדמות נשארות עד W04. אם תרצה אחרת, זו שורה אחת לכל מחרוזת.
2. **`web/vite.config.ts` לא צריך שינוי.** ה-manifest וה-`<title>` נלקחים מ-`PRODUCT_NAME` ב-`web/src/product.ts`, ו-`web/index.html` ו-`web/shots/index.html` משתמשים ב-`%PRODUCT_NAME%`. שינוי אחד ב-`product.ts` מספיק. ההערה בשורה 98 של `vite.config.ts` ("Archi's drawings") היא על קבצי הדמות ונשארת.
3. **`web/shots/README.md` לא מזכיר את `shots:prototype` ולא את `archie:art`.** אין שם שורה למחוק. השורות הקיימות הן ב-`CLAUDE.md` (שתיים, בשורות 84 ו-86) וב-`docs/README.md` (שורה 11).
4. **השרת כמעט נקי מהשם הישן.** אף כותרת Push ואף טקסט שהמשתמש רואה לא כוללים Archi או StudyFlow (`domain/closure_text.py` ו-`domain/exam_day.py` מזכירים את Archi רק ב-docstring). מה שנמצא: כותרת ה-OpenAPI (`main.py`: "StudyFlow API") ושם הקובץ שהמשתמש מוריד בייצוא הנתונים (`studyflow-export-YYYY-MM-DD.json`, בשרת וב-web). שניהם משתנים ב-Task 2. מזהה הפורמט `"studyflow-export"` שבתוך קובץ הייצוא נשאר, כי הוא מזהה נתונים ולא טקסט.
5. **החלטה לאישור (צבעי ה-manifest):** `manifest.test.ts` מחייב ש-`theme_color` ו-`background_color` יהיו שווים ל-`--color-brand` (`#4f7a3a`) ול-`--color-canvas` (`#eef0e4`) ב-`index.css`, ושווים לצבע ב-`index.html`. הצבעים והטוקנים הם W03. **ממליץ:** ב-W01 משאירים את שני הצבעים ב-manifest כמו שהם, והאייקון ננעל על ליים `#C8F250` בתוך `icons.ts` ולא נקרא יותר מה-manifest. המחיר: במסך הפתיחה (splash) באנדרואיד האייקון הליים יושב על רקע ירוק-בהיר ישן עד W03, שמחליף ביחד את `index.css`, את ה-manifest ואת `index.html`. אפשרות אחרת: להחליף את הצבעים בשלושת המקומות כבר עכשיו, אבל זה חצי מ-W03 ושובר את הבדיקות של הטוקנים. לא ממליץ.
6. **הלוגו נכתב `whatsnext` באותיות קטנות** (`design-language.md` סעיף 3), בעוד ש-`PRODUCT_NAME` הוא `WhatsNext` (שם בכותרת הדפדפן, ב-manifest, בהתראות ובמשפטים). `app/Logo.tsx` מציג היום את `en.appName`, ולכן עד W03 הלוגו יופיע כ-`WhatsNext`. ההחלפה לאותיות קטנות היא W03 (רכיב הלוגו החדש), ולא נוגעים בה כאן.
7. **בענף אין `node_modules` ואין `.venv`.** המפתח מריץ קודם `npm ci` ב-`web/` ו-`uv sync` ב-`api/`. בלי זה אף בדיקה לא תרוץ.
8. `docs/spec/2026-10-19-studyflow-v2-design.md` (שורות 575 ו-727) עדיין מציין את `docs/design/prototype/all-screens.html`. זה מסמך היסטורי עם הערת פתיחה, ולכן לא נוגעים בו. הנתיב פשוט יהיה שבור.

## Global Constraints

- **השם:** `WhatsNext` בדיוק, באותיות האלה, בכל מקום שהמשתמש רואה או שומע את שם המוצר. לא `Whatsnext`, לא `Whats Next`.
- **שמות פנימיים לא משתנים:** תפקיד המסד `studyflow_api`, שם מסד הבדיקות `studyflow_test`, מפתחות `localStorage` ו-`sessionStorage` (`studyflow.offline.v1`, `studyflow.installHintSeen`, `studyflow:onboarding-job:*`, `studyflow:onboarding-moved:*`, `studyflow:exam-job:*`), `uuid5` של `studyflow:planner:new-block`, מזהה הפורמט `"studyflow-export"`, שם החבילות (`studyflow-web`, `studyflow-api`), תיקיית הריפו, ושמות Sentry והענן (W02).
- **אין נגיעה במה ש-W04 מוחק:** `web/src/archie/`, `web/src/companion/`, `web/src/garden/`, `web/src/progress/`, `web/src/celebrate/`, מצב ערב והמסכים הישנים. מותר רק לשנות הערה שמצביעה על נתיב שנמחק (Task 4). קבצי ה-SVG של הדמות ב-`web/src/assets/archie/` נשארים (הקוד של W04 עוד משתמש בהם), בלי הסקריפט שיצר אותם.
- **צבעי האייקון (מ-`design-language.md` סעיף 2):** ליים `#C8F250` לרקע, שחור `#0B0B0C` לעיגול, לבן `#FFFFFF` לחץ. אין מעבר צבע ואין צל.
- **צבעי ה-manifest ו-`index.html` לא משתנים ב-W01** (`theme_color: '#4f7a3a'`, `background_color: '#eef0e4'`).
- **קול (סעיף 8):** גוף ראשון וקצר, בלי סימני קריאה, בלי התלהבות, בלי "we" משותף. ה-guards ב-`web/src/test/sourceGuards.test.ts` נשארים ירוקים.
- **אפס אימוג׳י.** אין עברית ב-`web/src` חוץ מבדיקות ונתוני דמה.
- **בדיקה לפני קוד** בכל משימה: כותבים או מעדכנים את הבדיקה, מריצים ורואים אותה נכשלת, ורק אז משנים. כל הבדיקות ירוקות בסוף כל משימה.
- **הפקודות:** `web/`: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`. `api/`: `uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy`. Postgres מקומי: `brew services start postgresql@17`.
- git: המפתח עושה commit לפי שם קובץ בלבד, בעברית, ומסיים את ההודעה בשורת ה-Co-Authored-By שהמנהל קבע.

## סדר ותלויות

המשימות רצות אחת אחרי השנייה, 1 עד 5. אין מקביליות, כי Task 1 ו-Task 4 נוגעים שניהם ב-`web/src/test/sourceGuards.test.ts`, ו-Task 3 ו-Task 1 נוגעים שניהם ב-`web/src/pwa/`. Task 5 תלוי בכולן.

---

### Task 1: השם WhatsNext בממשק (web) — `sonnet`

**למה sonnet:** שינוי קטן אבל עם בדיקות קול (guards) שדורשות הבנה של מה הן בודקות, ועם ניסוח אחד שצריך לשבת נכון.

**איך זה מתחבר:** `web/src/product.ts` הוא המקום היחיד שבו השם כתוב. מ-`PRODUCT_NAME` נקראים: `en.appName` (כותרת הדפדפן, הלוגו, ה-h1 הנסתר), ה-manifest (`name`, `short_name`), `index.html` (`<title>` ו-`apple-mobile-web-app-title`, דרך `%PRODUCT_NAME%`), הכותרת ברירת המחדל של התראת Push ב-`pwa/notification.ts`, ושני משפטים ב-`en.ts` (שורות 850 ו-855). לכן שינוי של קבוע אחד מחליף את השם בכל אלה, והעבודה האמיתית היא בדיקות ובמחרוזת אחת שמציגה את הדמות בגוף ראשון.

**קבצים:**
- `web/src/product.ts`
- `web/src/i18n/en.ts` (שורה 258, וההערה בשורות 24 עד 26)
- `web/src/dev/archieText.ts` (שורה 46) ו-`web/src/dev/devText.ts` (שורה 524)
- `web/src/test/sourceGuards.test.ts`
- חדש: `web/src/product.test.ts`

**בדיקות שנכתבות קודם:**
1. `web/src/product.test.ts` (חדש): `PRODUCT_NAME` שווה בדיוק ל-`'WhatsNext'`; `en.appName` שווה ל-`PRODUCT_NAME`; `manifest.name` ו-`manifest.short_name` (מ-`./pwa/manifest`) שווים ל-`'WhatsNext'`; `en.onboardingExams.title` שווה ל-`'Which exams are coming up?'`; ואף מחרוזת מ-`en.pwa` (`en.pwa.ios.*` ו-`en.pwa.blockedApp` וכו', שנבנות מ-`PRODUCT_NAME`) לא מכילה `Archi`. כדי לבדוק את זה בלי להכיר את המבנה: `JSON.stringify(en.pwa)` לא מכיל `Archi` ומכיל `WhatsNext`. אם `en.pwa` אינו שם הסעיף האמיתי, המפתח מחפש ב-`en.ts` את המפתח שמכיל `${PRODUCT_NAME}` בשורות 850 ו-855.
2. `web/src/test/sourceGuards.test.ts`:
   - בבדיקה חדשה `'no source file names the product StudyFlow'`: `offenders(/StudyFlow/, (file) => file === 'test/sourceGuards.test.ts')` שווה `[]`. (הקובץ הזה מוחרג כי ה-regex כתוב בו.) הבדיקה עוברת כבר היום, והיא שומרת מפני חזרה.
   - בבדיקה חדשה `'the dictionary never introduces the product as a character'`: על הטקסטים של `DICTIONARY` בלי הערות (כמו בבדיקה `en.ts speaks in the first person`), `linesWith(strings, /I['’]m Archi/)` שווה `[]`. הבדיקה נכשלת עכשיו על שורה 258.
   - מוחקים מ-`SHARED_WE` את השורה `['i18n/en.ts', 'title', 'are we preparing']`, כי המשפט שהצדיק אותה נעלם. אם משאירים אותה, הבדיקה `every shared we in the allow-list still stands in its file` נכשלת.
   - בבדיקה `'the patterns catch what they are for'`: מחליפים את הדוגמה `"Hi, I'm Archi. What exams are we preparing for?"` (שורה 85) ב-`"I'm Archi. I keep the plan."`, שהיא עדיין "הצגה עצמית שאינה גוף שלישי". ההחלפה רק מנקה דוגמה שמצטטת משפט שנמחק, וההתנהגות של ה-regex לא משתנה. את `voiceBreaks('what are we preparing for')` בשורה 156 משאירים: הוא בודק את ה-regex של ה-"we", לא את הקובץ.

**השינוי:**
- `product.ts`: `export const PRODUCT_NAME = 'WhatsNext'`, והערת הפתיחה: "The product name: WhatsNext (the owner's decision of 5.12.2026, docs/spec/2026-12-05-whatsnext-design.md section 5.9)".
- `en.ts` שורה 258: `title: 'Which exams are coming up?'`. הנימוק: WhatsNext הוא מוצר ולא דמות, ולכן אין "אני X" בפתיחה (העיקרון: דבר אחד בכל מסך, כותרת של שלוש עד חמש מילים, `design-language.md` סעיף 1). הגוף הראשון נשמר במקומות שבהם האפליקציה מדווחת על פעולה שלה ("I’ll build your plan" ב-`tagline` נשאר). אין "we", כדי לא להוסיף חריג לרשימת ה-`SHARED_WE`.
- `en.ts` שורות 24 עד 26 (הערה): "Every text the user reads or hears, in the voice of design-language.md section 8: the app speaks in the first person, short, and addresses the user as "you". Never "WhatsNext will", never the "we" of a company." (התיקון בהערה בלבד: `docs/design/archi-voice.md` נמחק.)
- `dev/archieText.ts` שורה 46 ו-`dev/devText.ts` שורה 524: אותו טקסט חדש, `'Which exams are coming up?'`, כדי שגלריית הפיתוח תציג את אותו משפט. אלה מחרוזות דוגמה של עמוד פיתוח שנמחק ב-W04.
- בהערה בראש `sourceGuards.test.ts` (שורה 4): במקום `docs/design/2026-11-21-archi-ux-audit.md` כותבים `docs/design/design-language.md, section 8`.

**מה לא משתנה (ברשימה כדי שהמפתח לא יתפתה):** שש מחרוזות `en.archie.alt.*`, `enCompanion.anchor` ("Ask Archi") ושמות הרכיבים (`ArchiLead`, `ArchiSays`). הן של הדמות, ונמחקות ב-W04.

**טבלת הניסוחים לבדיקת המנהל** (כל מחרוזת של "אני Archi" שהאפליקציה אומרת):

| מקום | היום | חדש | נימוק |
| --- | --- | --- | --- |
| `en.onboardingExams.title` (השאלה הראשונה בהיכרות) | Hi, I’m Archi. What exams are we preparing for? | Which exams are coming up? | בלי הצגה עצמית ובלי "we"; חמש מילים |
| `dev/archieText.ts` ו-`dev/devText.ts` (גלריית פיתוח) | אותו משפט | אותו משפט חדש | עקביות |
| `en.archie.alt.*` (6), `enCompanion.anchor` | Archi ... | לא משתנה | הדמות נמחקת ב-W04 |

**פקודות הוכחה** (מתוך `web/`): `npm test -- src/product.test.ts src/test/sourceGuards.test.ts src/i18n src/pwa src/onboarding src/ui src/dev`, ואז `npm test`, `npm run lint`, `npm run typecheck`.

**קריטריוני קבלה:**
- `grep -rn "Archi" web/src/product.ts web/index.html` ריק.
- `grep -rn "I’m Archi\|I'm Archi" web/src --include=*.ts --include=*.tsx` נותן רק בדיקות (`ExamsStep.test.tsx` בשם של בדיקה, `sourceGuards.test.ts` בדוגמת ה-regex).
- כל `npm test` ירוק. אם בדיקה אחרת נכשלת בגלל המחרוזת החדשה (כמו בדיקה שמשווה כותרת מסך), מתקנים אותה לקרוא את `t.title`, לא מקודדים את הטקסט.

---

### Task 2: השם בשרת, ושם קובץ הייצוא — `haiku`

**למה haiku:** שלוש החלפות מכניות ובדיקות קיימות שמעדכנים בשורה אחת.

**איך זה מתחבר:** ה-API מחזיר את הייצוא עם `Content-Disposition: attachment; filename="..."`, והדפדפן מציע את השם הזה למשתמש. הממשק (`ExportSection.tsx`) קורא לקובץ שם משלו כשהוא מוריד JSON. שני הצדדים צריכים להסכים, ולכן הם משתנים באותה משימה.

**קבצים:**
- `api/app/main.py` (שורה 76)
- `api/app/services/account.py` (שורות 208 עד 211: `export_filename` ו-docstring)
- `api/app/domain/closure_text.py` (שורה 13), `api/app/domain/exam_day.py` (שורה 35), `api/app/services/friction.py` (שורה 1): docstrings בלבד
- `api/tests/test_health.py`, `api/tests/api/test_account.py` (שורה 479)
- `web/src/settings/ExportSection.tsx` (שורות 11 ו-25), `web/src/settings/SettingsPage.test.tsx` (שורות 723 ו-754)

**בדיקות שנכתבות קודם:**
1. `api/tests/test_health.py`: בדיקה חדשה `test_api_title_is_the_product_name(client)`: `client.app.title == "WhatsNext API"`. (הפיקסצ'ר `client` ב-`tests/conftest.py` בונה את האפליקציה דרך `create_app`.) אם `mypy` מתלונן על `client.app`, `from fastapi import FastAPI` ו-`assert isinstance(client.app, FastAPI)` לפני ההשוואה.
2. `api/tests/api/test_account.py` שורה 479: ה-header הצפוי הופך ל-`'attachment; filename="whatsnext-export-2026-11-17.json"'`. שורה 260 (`body["format"] == "studyflow-export"`) **לא משתנה**.
3. `web/src/settings/SettingsPage.test.tsx`: שם הבדיקה בשורה 723 (`export downloads the JSON as whatsnext-export-<local date>.json`) והציפייה בשורה 754 (`download: 'whatsnext-export-2026-11-16.json'`). שורה 728 (`format: 'studyflow-export'`) לא משתנה.

מריצים כל אחת ורואים שנכשלת, ורק אז משנים.

**השינוי:**
- `main.py`: `title="WhatsNext API"`.
- `account.py`: `return f"whatsnext-export-{day.isoformat()}.json"` וה-docstring `whatsnext-export-YYYY-MM-DD.json, by the user's local day.`. `EXPORT_FORMAT` נשאר `"studyflow-export"`.
- `ExportSection.tsx`: `` `whatsnext-export-${localDate()}.json` `` והערה בשורה 11 מתוקנת בהתאם.
- docstrings: `closure_text.py`: "The evening line." במקום "Archi's evening line."; `exam_day.py`: "The morning line."; `friction.py` שורה 1: "...and the split the app offers for it (S44)". שינוי טקסט בלבד, בלי נגיעה בקוד.

**פקודות הוכחה:** מתוך `api/`: `uv run pytest tests/test_health.py tests/api/test_account.py`, ואז `uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy`. מתוך `web/`: `npm test -- src/settings`, `npm run lint`, `npm run typecheck`.

**קריטריוני קבלה:** `grep -rniE "StudyFlow API|Archi" api/app` נותן רק `ArchivedExam*` (שם סוג שמכיל "Archi" כחלק מ-"Archived", לא קשור) ו-`studyflow_api` בהערות של `db/`; `grep -rn "studyflow-export" api web/src` נותן רק את `"studyflow-export"` כמזהה פורמט (`account.py:30`, `test_account.py:260`, `SettingsPage.test.tsx:728`).

---

### Task 3: אייקון WhatsNext (עיגול שחור וחץ לבן על ליים) — `sonnet`

**למה sonnet:** יש כאן עיצוב קטן של סקריפט וקבצי PNG שנוצרים בדפדפן, ובדיקה שקוראת פיקסל מתוך PNG. לא קשה, אבל דורש לוודא שהתוצאה נראית נכון.

**איך זה מתחבר:** `npm run icons` מפעיל את Chrome (דרך `playwright-core`, כמו `npm run shots`), מצייר כל אייקון כאלמנט בגודל המדויק ומצלם אותו אל `web/public/icons/`. היום כל אייקון הוא חיתוך של `src/assets/archie/joy.svg` על צבע `background_color` של ה-manifest. עכשיו הסימן קטן ופשוט: שלוש צורות. לכן אין צורך בקובץ SVG ובחיתוכים: הסימן נכתב כמחרוזת SVG בקובץ קטן שאפשר לבדוק בלי Chrome, והסקריפט רק מצלם אותו. מצב ה-maskable מתפשט בחינם: העיגול (רדיוס 34 מתוך 100) נכנס בתוך האזור הבטוח של כל מסכה (עיגול ברדיוס 40), ולכן אותו ציור משרת את כל האייקונים והתנאי `inset` נעלם.

**קבצים:**
- חדש: `web/shots/run/iconMark.ts` (פונקציות טהורות, בלי Chrome)
- חדש: `web/shots/run/iconMark.test.ts`
- `web/shots/run/icons.ts` (נכתב מחדש, קצר)
- `web/src/pwa/manifest.test.ts`
- `web/src/pwa/manifest.ts` (הערה בלבד, שורות 7 עד 9)
- נוצרים מחדש (שבעה קבצים, כולם ב-`web/public/icons/`): `icon-192.png`, `icon-512.png`, `apple-touch-icon-180.png`, `maskable-512.png`, `badge-96.png`, `favicon-32.png`, `favicon-48.png`

`manifest.ts`: **הצבעים והרשימה `icons` לא משתנים** (שאלה 5). `index.html`: לא משתנה (הקישורים לשני ה-favicon נשארים).

**בדיקות שנכתבות קודם:**
1. `web/shots/run/iconMark.test.ts` (חדש, סביבת node כמו בבדיקות האחיות):
   - `MARK_COLORS` שווה בדיוק ל-`{ ground: '#C8F250', disc: '#0B0B0C', arrow: '#FFFFFF' }`.
   - `iconSvg('full')` הוא מחרוזת שמתחילה ב-`<svg` ומכילה `viewBox="0 0 100 100"`, ריבוע ברקע `#C8F250` שממלא את כל ה-viewBox, עיגול ב-`cx="50" cy="50" r="34"` בצבע `#0B0B0C`, ונתיב חץ בצבע `#FFFFFF`. הרדיוס מוגדר כקבוע מיוצא `DISC_RADIUS = 34`, והבדיקה מוודאת `DISC_RADIUS <= 40` (נכנס באזור הבטוח של maskable).
   - `iconSvg('badge')` לא מכיל `#C8F250` ולא `#0B0B0C` ולא ריבוע רקע: צורה לבנה על כלום, והחץ חתוך ממנה (mask), כי אנדרואיד צובע את ה-badge בצבע אחד וקורא רק את הצורה.
   - `ICONS` (רשימה מיוצאת של `{ file, side, kind }`) מכילה בדיוק את שבעת הקבצים עם הגדלים 192, 512, 180, 512, 96, 32, 48, `kind: 'badge'` רק ל-`badge-96.png`, ושמות הקבצים תואמים ל-`/icons/…` ב-`manifest.icons`.
2. `web/src/pwa/manifest.test.ts`:
   - מסירים את `import { MOOD_ART } from '../archie/moods'` ואת הבדיקה האחרונה (`the icon script cuts the bust that moods.ts defines`): הסקריפט כבר לא חותך את הדמות.
   - מחליפים אותה בבדיקה `the full icons are painted lime to the corner`: לכל קובץ ב-`FULL_ICONS` קוראים את ארבעת הבתים של הפיקסל הראשון (פונקציה `firstPixel(png)` שמרחיבה את `firstPixelAlpha` הקיימת: בשורה הראשונה אף מסנן לא משנה את הפיקסל הראשון, ולכן בתים 1 עד 3 אחרי בית המסנן הם R, G, B ובית 4 הוא alpha) ומצפה ל-`[0xC8, 0xF2, 0x50, 255]`. מותר לבנות את `firstPixelAlpha` מחדש על הפונקציה החדשה. זה עובד כי `colorType` הוא 6 (Chrome כותב RGBA); הבדיקה הקיימת כבר מניחה זאת.
   - הבדיקות `takes its colours from the theme` ו-`index.html takes the same brand colour` לא משתנות.
   הבדיקה הזו נכשלת עכשיו (הפינה היא `#eef0e4`) ותעבור אחרי ההפעלה בסוף.

**השינוי:**
- `iconMark.ts`:
  - `export const MARK_COLORS = { ground: '#C8F250', disc: '#0B0B0C', arrow: '#FFFFFF' } as const`.
  - `export const DISC_RADIUS = 34`.
  - `export const ARROW_PATH = 'M38 50H62M52 40L62 50L52 60'` (קו אופקי מ-38 עד 62 וראש חץ שמצביע ימינה, ממורכז על 50), מצויר עם `fill="none" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"`.
  - `iconSvg(kind: 'full' | 'badge'): string`. `full`: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">` עם `<rect width="100" height="100" fill="#C8F250"/>`, `<circle cx="50" cy="50" r="34" fill="#0B0B0C"/>` ונתיב החץ הלבן. `badge`: אותו viewBox בלי רקע, עיגול לבן עם `<mask>` שבו הרקע לבן והחץ שחור באותו קו (כך החץ שקוף בתוצאה).
  - `export const ICONS` כמתואר בבדיקה, בלי שדות `cut` ו-`inset`.
- `icons.ts`: מוחקים את `ART`, `BUST`, `WIDE_CUT`, `MASK_*`, `headCut`, את הייבוא של `manifest` ואת קריאת קובץ ה-SVG. נשארים: `launchChrome`, יצירת תיקיית הפלט ולולאה שמצלמת כל אלמנט (`omitBackground: true` רק ל-`kind: 'badge'`). כל אלמנט: `<div id="<file>" style="width:<side>px;height:<side>px">${iconSvg(kind)}</div>`. ההערה בראש: "draws the app icons, the favicons and the notification badge from the WhatsNext mark (a black disc with a white arrow on lime, design-language.md section 2), into public/icons/".
- `manifest.ts` שורות 7 עד 9: ההערה אומרת שהאייקונים הם הסימן של WhatsNext על ליים, נכתבים ל-`public/icons` על ידי `npm run icons`, ושצבעי ה-manifest עדיין של הערכה הישנה עד W03.
- `src/assets/archie/joy.svg` **לא נמחק** (`src/archie/moods.ts` מייבא אותו, והוא נמחק ב-W04).

**הפעלה:** מתוך `web/`: `npm run icons`. הפקודה צריכה Google Chrome ב-`/Applications` (קיים בתחנה: `Google Chrome.app`). אם Chrome חסר או הפקודה נכשלת, המפתח עוצר ומדווח, ולא מייצר את ה-PNG בדרך אחרת. אחרי ההפעלה: `git status` מציג בדיוק שבעה קבצים ב-`web/public/icons/` כשונו.

**פקודות הוכחה:** `npm test -- shots/run/iconMark.test.ts src/pwa`, ואז `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` (ה-build מטמיע את האייקונים ב-service worker ולכן מוודא שהם נמצאים).

**קריטריוני קבלה:**
- המפתח פותח בכלי הקריאה את `icon-512.png`, `maskable-512.png`, `badge-96.png` ו-`favicon-32.png` ומאשר בעיניים: על ה-512 עיגול שחור במרכז, חץ לבן שמצביע ימינה, רקע ליים עד הקצה. ה-badge הוא עיגול לבן עם חץ שקוף על רקע שקוף.
- אין `import` של `moods` או של `archie` ב-`manifest.test.ts` או ב-`icons.ts`.

---

### Task 4: מחיקת ההדמיה הישנה ושתי הפקודות שקוראות אותה — `haiku`

**למה haiku:** מחיקות והחלפת הערות לפי רשימה סגורה, עם בדיקה אחת שמוכיחה שהנתיבים נעלמו.

**איך זה מתחבר:** `docs/design/prototype/all-screens.html` נקראת בשני מקומות: `npm run shots:prototype` (`web/shots/run/prototype.ts`) וה-guard `has no emoji in the binding prototype` ב-`sourceGuards.test.ts`. הסקריפט `npm run archie:art` (`web/scripts/archie-art/`) קורא את `docs/design/prototype/archie/cut` להשוואה. אחרי המחיקה ההדמיה המחייבת היא קנבס WhatsNext (קישור ב-`CLAUDE.md`).

**בדיקה שנכתבת קודם:** ב-`web/src/test/sourceGuards.test.ts`, בלוק חדש `describe('the removed prototype tools')`, עם שלוש בדיקות. הן נכשלות עכשיו:
1. `docs/design/prototype` לא קיים (`existsSync(join(process.cwd(), '..', 'docs', 'design', 'prototype'))` שווה `false`).
2. ב-`web/package.json` (נקרא כ-JSON) אין המפתחות `shots:prototype` ו-`archie:art` תחת `scripts`, ועדיין יש `shots` ו-`icons`.
3. `web/shots/run/prototype.ts` ו-`web/scripts/archie-art` לא קיימים.

ובאותו קובץ: מוחקים את הקבוע `PROTOTYPE` (שורה 12) ואת הבדיקה `has no emoji in the binding prototype` (שורות 64 עד 66).

**מה נמחק (`git rm -r`):**
- `docs/design/prototype/` כולו (`all-screens.html`, `archie-moods.html`, `archie/`)
- `web/shots/run/prototype.ts`
- `web/scripts/archie-art/` כולו (ואחר כך `web/scripts/` ריק, והתיקייה נעלמת)

**מה משתנה:**
- `web/package.json`: מוחקים את `"shots:prototype"` ואת `"archie:art"` מ-`scripts`. שימו לב לפסיק: אחרי המחיקה `"icons": "node shots/run/icons.ts"` הופך לשורה האחרונה בלי פסיק. `package-lock.json` לא משתנה (אין תלות שהשתמשה רק בהם: הסקריפטים משתמשים רק ב-`node:*`, ו-`animationsDone` ב-`browser.ts` עדיין בשימוש של `shoot.ts`).
- `tsconfig.shots-node.json`, `eslint.config.js` ו-`vite.config.ts` לא מזכירים את הקבצים (נבדק), ולכן אין שינוי.
- הערות שמצביעות על נתיב שנמחק. בכל אחת משכתבים את המשפט כך שלא יופיע נתיב, ושמשמעותו נשמרת ("the old Archi prototype, deleted in W01 (in git history)"):
  - `web/shots/app/server/calendar.ts` שורה 12 (`docs/design/prototype/all-screens.html`)
  - `web/src/ui/ArchiLead.tsx` שורה 22
  - `web/src/archie/motionLayer.tsx` שורה 8 (`archie-moods.html`)
  - `web/src/archie/archie.css` שורה 2
  - `web/src/archie/emitters.ts` שורה 4
  - `web/src/archie/moods.ts` שורה 26 (`scripts/archie-art`)
  - ההערות הכלליות "as in the prototype" בעשרות קבצי `ui/` ו-`calendar/` לא מזכירות נתיב ולא משתנות (W03 ו-W04 מחליפים את הרכיבים).
- `CLAUDE.md`: מוחקים את השורה `צילום ההדמיה להשוואה` (`shots:prototype`) ואת השורה `ציור מחדש של Archi` (`archie:art`) מטבלת `web/`.
- `docs/README.md`: מוחקים את שורה 11 (`design/prototype/`). אם מתחת לטבלה יש משפט שמסביר שהתיקייה נשארה זמנית, מסירים גם אותו.

**פקודות הוכחה** (מתוך `web/`): `npm test -- src/test/sourceGuards.test.ts`, אחר כך `npm test`, `npm run lint`, `npm run typecheck`. ומחוץ לבדיקות:
`grep -rnE "design/prototype|archie-art|archie:art|shots:prototype" --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=archive --exclude=package-lock.json .` מחזיר רק את `docs/spec/2026-10-19-studyflow-v2-design.md` (שאלה 8) ואת בדיקת `sourceGuards.test.ts` עצמה.

**קריטריוני קבלה:** שלוש הבדיקות החדשות ירוקות, `npm run typecheck` עובר (כולל `tsconfig.shots-node.json` בלי `prototype.ts`), ו-`npm run` מציג `shots` ו-`icons` בלבד מבין פקודות הצילום.

---

### Task 5: בדיקה סופית ועדכון מסמכים שהתיישנו — `sonnet`

**למה sonnet:** ההרצה מכנית, אבל אם משהו נכשל צריך להבין אם זו תקלה של W01 או תקלה קיימת, ולא לתקן באגים שאינם קשורים.

**איך זה מתחבר:** W01 נוגע בשם, בשלושה סקריפטים ובמסמכים, ולכן הסיכון הוא בדיקות במקומות לא צפויים (guards, בדיקות מחרוזות, build עם service worker). המשימה הזו מריצה את שני הצדדים כמו שהמנהל ירוץ בסוף, ומיישרת את המסמכים.

**קבצים:** `CLAUDE.md`, `docs/README.md`. (`README.md` בשורש כבר אומר "עד 5.12.2026 היא נקראה StudyFlow, ובממשק Archi": נשאר.)

**שלב א, מסמכים** (אחרי ש-Task 3 ו-Task 4 גמורות):
- `CLAUDE.md`, שורת `npm run icons`: הנוסח החדש: `אייקוני ה-PWA, ה-favicon וה-badge (web/public/icons/) | npm run icons (מצייר את שבעת הקבצים מהסימן של WhatsNext, עיגול שחור וחץ לבן על ליים, שכתוב ב-web/shots/run/iconMark.ts; מריצים שוב אחרי שינוי בסימן; צריך Google Chrome ב-/Applications)`.
- `CLAUDE.md`, הכלל "הקוד עדיין של Archi עד W01 ו-W03": הופך ל-"**הקוד עדיין של Archi עד W04:** הגיימיפיקציה, הגן, הדמות (`web/src/archie/`, `web/src/companion/`), מצב ערב והמסכים הישנים נמחקים ב-W04, והצבעים הישנים מוחלפים ב-W03. עד אז לא בונים עליהם ולא מרחיבים אותם. השם בממשק כבר WhatsNext." הנימוק: ההחלטה של המנהל שמחיקה גורפת קורית ב-W04.
- `docs/README.md`: מוודאים ששורת `design/prototype/` נמחקה (Task 4), ושאין בקובץ אזכור של `shots:prototype` או `archie:art`.
- `docs/design/design-language.md` שורה 5 ("הקוד עוד לא מיושר למסמך הזה...") נשארת כמו שהיא, כי הערכים ב-`index.css` עדיין של Archi. אל תיגעו בה.

**שלב ב, בדיקות מלאות.** מתוך `api/` (אחרי `brew services start postgresql@17` ו-`uv sync`): `uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy`. מתוך `web/` (אחרי `npm ci`): `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`, ובנוסף `npm run shots -- --filter onboarding` (בלי חשבון ובלי שרת; מוודא שהמחרוזת החדשה לא שברה את השער של הצילומים. אם `SHOTS_STRICT=1` נכשל על משהו שאינו קשור לשם או לאייקון, רושמים ולא מתקנים).

**שלב ג, בדיקת השאריות:**
- `grep -rnE "StudyFlow" web/src web/index.html web/vite.config.ts web/shots api/app` ריק (פרט ל-`sourceGuards.test.ts`).
- `grep -rn "Archi" web/src/i18n --include=*.ts | grep -v test` מציג רק את הדמות (`en.archie.alt.*`, `enCompanion.anchor`, וההערות).
- `git status` נקי חוץ ממה שהמשימות שינו.

**פקודות הוכחה ודוח:** המפתח מצרף לדוח את הפלט (שורת הסיכום) של כל אחת מהפקודות לעיל. כשל קיים מראש, שאינו קשור ל-W01, מדווח בלי תיקון (CLAUDE.md, "באג שאינו קשור למשימה הנוכחית לא מתוקן").

**קריטריוני קבלה:** כל הפקודות של שני הצדדים ירוקות; ב-`CLAUDE.md` אין `shots:prototype` ו-`archie:art` ואין `joy.svg`; הכלל על Archi אומר W04.

---

## דוח סיום

| # | משימה | מודל |
| --- | --- | --- |
| 1 | השם WhatsNext בממשק (web) | sonnet |
| 2 | השם בשרת, ושם קובץ הייצוא | haiku |
| 3 | אייקון WhatsNext | sonnet |
| 4 | מחיקת ההדמיה הישנה ושתי הפקודות | haiku |
| 5 | בדיקה סופית ועדכון מסמכים | sonnet |

שאלות למנהל: ראו "שאלות למנהל" בראש הקובץ. הדחופות: סעיף 5 (צבעי ה-manifest נשארים ישנים עד W03) וסעיף 1 (רק הפתיחה של ההיכרות מקבלת ניסוח חדש, "Which exams are coming up?").
