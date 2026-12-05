# WhatsNext

המוצר נקרא WhatsNext מ-5.12.2026 (קודם: StudyFlow, ובממשק Archi). שמות פנימיים נשארו: תיקיית הריפו `studyflow`, תפקיד המסד `studyflow_api`, והפרויקטים בענן עד W02.

## מסמכים

המפה המלאה: `docs/README.md`.

- מסמך התכנון של המוצר: `docs/spec/2026-12-05-whatsnext-design.md`. הוא גובר על כל מסמך ישן ממנו בכל מה שנוגע למוצר, למסכים ולטקסטים.
- מסמך התכנון של השרת (מודל נתונים, API, מתכנן, AI): `docs/spec/2026-10-19-studyflow-v2-design.md`
- עיצוב וקול: `docs/design/design-language.md`. ההדמיה המחייבת: [קנבס WhatsNext](https://claude.ai/artifact/UN67PGznBbiVozpzk1vAVi)
- ייצור: `docs/ops/production.md`
- תוכניות של scopes פעילים: `docs/plans/` (גם כש-skill מציע נתיב אחר). scope שהושלם: התוכנית שלו עוברת ל-`docs/archive/plans/`.
- `docs/archive/`: היסטוריה. לא קוראים משם אלא אם התבקש.
- מפת הדרכים והסטטוסים: [artifact](https://claude.ai/code/artifact/29a3c52e-d399-425e-90b6-7c05e9146bfa). ה-scopes הם W01 עד W10, ורק בטבלה שלהם מעדכנים סטטוס.

## צוות ותהליך

אייל מדבר רק עם **המנהל**: השיחה הראשית שנפתחת מ-`~/studyflow`. המנהל לא כותב קוד. הוא מפעיל שלושה סוכנים שמוגדרים ב-`.claude/agents/`, ואייל רואה אותם בשיחה:

| תפקיד | סוכן | מה הוא עושה |
| --- | --- | --- |
| מתכנן | `planner` | כותב תוכנית ל-scope ב-`docs/plans/`, עם משימות `### Task N` |
| מפתח | `developer` | מממש משימה אחת: בדיקה לפני קוד, commit, דוח קצר |
| סוקר | `reviewer` | בודק כל משימה מול הדרישות ואיכות הקוד, ובסוף את כל הענף |

הסדר לכל scope: תוכנית ← לכל משימה מפתח ואז סוקר (תיקונים חוזרים למפתח) ← סקירה סופית של הענף ← המנהל מריץ את כל הבדיקות, ממזג ומעדכן את מפת הדרכים. המנהל עובד לפי ה-skill ‏`superpowers:subagent-driven-development`.

- כל scope בענף וב-worktree משלו: `~/studyflow-manager/worktrees/wNN`. scopes שלא תלויים זה בזה רצים במקביל.
- כל קריאה לסוכן מקבלת `model` לפי הקושי: `haiku` לשינוי מכני, `sonnet` למימוש רגיל, `opus` ללוגיקה עדינה ולסקירה, `fable` לעיצוב, לניסוחים של המוצר ולסקירה הסופית.
- קובצי העבודה של הסוכנים (תקצירים, דוחות, חבילות סקירה) נכתבים ל-`.superpowers/`, שמחוץ ל-git, ונמחקים כשה-scope מוזג. לא יוצרים קובצי דוח או תכנון במקום אחר.

## כללי עבודה

- באג שאינו קשור למשימה הנוכחית לא מתוקן. הוא נרשם בסעיף "באגים שנרשמו" במפת הדרכים, באמצעות כלי ה-Docs, והעבודה במשימה נמשכת.
- הגרסה הראשונה (`legacy/`) נמחקה מהריפו ב-21.11.2026. הסיכום שלה: `docs/archive/legacy-summary.md`.
- commit, push, מיזוג ל-`main` (רק `--ff-only`) ומחיקת ענף שמוזג מאושרים מראש. מדווחים מה נעשה. git רץ בשיחה הראשית, ומוסיפים קבצים לפי שם.
- מסמכים, תוכניות, commits והודעות: בעברית, מונחים טכניים באנגלית.
- **לא מוסיפים דבר שאינו ב-W01 עד W10.** קודם האפליקציה עובדת מקצה לקצה; תוספות רק אחרי W10 ובאישור של אייל.
- **שפת המוצר:** המשתמש בוחר עברית או אנגלית, בלי ערבוב. טקסט של מסך חדש נכתב בשני המילונים `web/src/i18n/dict/en.ts` ו-`he.ts`, עם אותם מפתחות, ונקרא דרך `useT()`. עברית מותרת ב-`web/src` רק במילון העברי, בבדיקות ובנתוני דמה של תוכן משתמש. `web/src/i18n/en*.ts` שייך למסכים הישנים ונמחק ב-W04. הקול: סעיף 8 ב-`docs/design/design-language.md`.
- **הקוד של Archi עד W04:** הגיימיפיקציה, הגן, הדמות (`web/src/archie/`, `web/src/companion/`), מצב ערב, הצבעים הישנים (`web/src/index.css`) והרכיבים הישנים (`web/src/ui/*.tsx`) עוד בקוד ונמחקים ב-W04. לא בונים עליהם. מסך חדש נבנה רק מהערכה ב-`web/src/wn/`.
- תוכן המשתמש (שם מבחן, משימה, קובץ, אירוע) מוצג דרך `ui/UserText` ב-JSX, ודרך `isolate()` (`i18n/bidi.ts`) בתוך מחרוזת.
- המנוי נקרא רק דרך `useTier()`.
- אפס אימוג׳י. אייקון הוא רכיב מ-`web/src/ui/icons/` (גם הגליפים של lucide מיובאים רק משם); האייקונים של העיצוב החדש הם `Wn*Icon` מ-`wn.tsx`.

## פקודות `api/`

הפקודות רצות מתוך `api/`.

| פעולה | פקודה |
| --- | --- |
| התקנת תלויות | `uv sync` |
| הרצת השרת | `uv run uvicorn app.main:create_app --factory --reload` |
| הרצת ה-worker | `uv run python -m app.jobs` (גם התזכורות, כשמפתחות VAPID ב-`api/.env`) |
| בדיקות | `uv run pytest` |
| lint | `uv run ruff check .` |
| בדיקת פורמט | `uv run ruff format --check .` |
| טיפוסים | `uv run mypy` |
| Postgres מקומי לבדיקות | `brew services start postgresql@17` (פעם אחת; הבדיקות יוצרות את `studyflow_test` לבד) |
| מיגרציות על פרויקט ה-dev | `uv run alembic upgrade head` (קורא את `MIGRATION_DATABASE_URL` מ-`api/.env`) |
| מיגרציה חדשה | `uv run alembic revision --rev-id <NNNN> -m "<name>"`, עם SQL מפורש ב-`op.execute` |
| ה-evals (ניתוח, זמנים, מחומר ועד לוח, מאגר המקרים, פלט המתכנן) | בלי `--run` כולם רק מעריכים עלות, בלי רשת. `--run` בתשלום, ורק באישור של אייל. הפקודות והדגלים: `api/eval/README.md` (טבלת הקיצור בסוף) |

`api/eval/materials/` מקומית בלבד ומוגנת ב-`.gitignore` (רק ה-README שלה נכנס ל-git): יש בה קבצים אמיתיים לבדיקות, ולא שמים בה קבצים שצריכים להיכנס ל-git. בדיקת העשן: `uv run python eval/pdf_smoke.py eval/materials`.

הבדיקות פונות רק ל-`TEST_DATABASE_URL` (ברירת מחדל `postgresql://localhost:5432/postgres`), ומסרבות לכתובת שאינה מקומית. הן יוצרות ב-Postgres המקומי תפקידים שחלים על כל ה-cluster: `anon`, ‏`authenticated`, ‏`service_role`, ו-`studyflow_api` עם LOGIN ובלי סיסמה. לכן ה-Postgres הזה משמש רק לפיתוח. ‏`psql` נמצא ב-`/opt/homebrew/opt/postgresql@17/bin`. כל טבלה חדשה בסכמה `app` צריכה RLS, ו-`tests/db/test_schema.py` נכשל בלעדיו.

ב-`api/pyproject.toml` מוגדר `exclude-newer = "7 days"`: תלות צעירה מ-7 ימים לא נכנסת ל-lock (הגנת supply-chain), וזה מעכב גם תיקוני אבטחה; לתיקון דחוף מוסיפים את החבילה הבודדת ל-`exclude-newer-package` ב-`[tool.uv]` (או מעבירים `--exclude-newer-package <pkg>=<date>` ל-`uv lock`) ומסירים אותה אחר כך.

## פקודות `web/`

הפקודות רצות מתוך `web/`.

| פעולה | פקודה |
| --- | --- |
| התקנת תלויות | `npm ci` |
| הרצת שרת הפיתוח | `npm run dev` (פורט 5173 בלבד) |
| בדיקות | `npm test` |
| lint | `npm run lint` |
| טיפוסים | `npm run typecheck` |
| build | `npm run build` |
| ה-build עם service worker (בדיקת PWA ו-Push) | `npm run build && npm run preview` (פורט 5173) |
| צילום כל המסכים (בלי חשבון ובלי שרת) | `npm run shots` (`-- --filter <text>`, `--theme`, `--viewport`, `--no-build`, `--keys`, `--zoom`; הפלט ב-`web/.shots/app/`; `SHOTS_STRICT=1` לשער המחמיר; כל הדגלים והפירוט: `web/shots/README.md`) |
| הגלריה של הערכה החדשה | `npm run dev` ואז `/dev/gallery`; צילום: `npm run shots -- --filter gallery` |
| אייקוני ה-PWA, ה-favicon וה-badge (`web/public/icons/`) | `npm run icons` (מצייר את שבעת הקבצים מהסימן של WhatsNext, עיגול שחור וחץ לבן על ליים, שכתוב ב-`web/shots/run/iconMark.ts`; מריצים שוב אחרי שינוי בסימן; צריך Google Chrome ב-`/Applications`) |

מסך או מצב חדש מוסיפים כ-scene ב-`web/shots/scenes.ts` (הבדיקה `scenes.test.ts` דורשת scene לכל route).

ב-`web/.npmrc` מוגדר `min-release-age=7`: גרסה צעירה מ-7 ימים לא מותקנת (הגנת supply-chain), וזה מעכב גם תיקוני אבטחה; לתיקון דחוף מוסיפים את החבילה הבודדת ל-`web/.npmrc` בשורה `min-release-age-exclude=<pkg>` (ואם היא נעולה לחבילות אחיות שיצאו איתה, גם אותן, בשורה נוספת כמו `min-release-age-exclude[]=@typescript-eslint/*`), מתקינים ומסירים את השורה אחר כך, וכותבים בקומיט למה. `devEngines` עוצר Node או npm בגרסה אחרת.
