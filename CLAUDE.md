# StudyFlow v2

## מסמכים

המפה המלאה: `docs/README.md`.

- מסמך התכנון: `docs/spec/2026-10-19-studyflow-v2-design.md`
- עיצוב: `docs/design/design-language.md`, הקול: `docs/design/archi-voice.md`, ההדמיה המחייבת: `docs/design/prototype/all-screens.html`, רשימת הבדיקה ל-VoiceOver: `docs/design/voiceover-checklist.md`
- ייצור: `docs/ops/production.md`
- תוכניות של scopes פעילים: `docs/plans/` (גם כש-skill מציע נתיב אחר). scope שהושלם: התוכנית שלו עוברת ל-`docs/archive/plans/`.
- `docs/archive/`: היסטוריה. לא קוראים משם אלא אם התבקש.
- מפת הדרכים והסטטוסים: [artifact](https://claude.ai/code/artifact/29a3c52e-d399-425e-90b6-7c05e9146bfa). הלשונית "מצב עכשיו" קצרה, ורק בה מעדכנים סטטוס.

## צוות ותהליך

אייל מדבר רק עם **המנהל**: השיחה הראשית שנפתחת מ-`~/studyflow`. המנהל לא כותב קוד. הוא מפעיל שלושה סוכנים שמוגדרים ב-`.claude/agents/`, ואייל רואה אותם בשיחה:

| תפקיד | סוכן | מה הוא עושה |
| --- | --- | --- |
| מתכנן | `planner` | כותב תוכנית ל-scope ב-`docs/plans/`, עם משימות `### Task N` |
| מפתח | `developer` | מממש משימה אחת: בדיקה לפני קוד, commit, דוח קצר |
| סוקר | `reviewer` | בודק כל משימה מול הדרישות ואיכות הקוד, ובסוף את כל הענף |

הסדר לכל scope: תוכנית ← לכל משימה מפתח ואז סוקר (תיקונים חוזרים למפתח) ← סקירה סופית של הענף ← המנהל מריץ את כל הבדיקות, ממזג ומעדכן את מפת הדרכים. המנהל עובד לפי ה-skill ‏`superpowers:subagent-driven-development`.

- כל scope בענף וב-worktree משלו: `~/studyflow-manager/worktrees/sNN`. scopes שלא תלויים זה בזה רצים במקביל.
- כל קריאה לסוכן מקבלת `model` לפי הקושי: `haiku` לשינוי מכני, `sonnet` למימוש רגיל, `opus` ללוגיקה עדינה ולסקירה, `fable` לעיצוב, לניסוחים של Archi ולסקירה הסופית.
- קובצי העבודה של הסוכנים (תקצירים, דוחות, חבילות סקירה) נכתבים ל-`.superpowers/`, שמחוץ ל-git, ונמחקים כשה-scope מוזג. לא יוצרים קובצי דוח או תכנון במקום אחר.

## כללי עבודה

- באג שאינו קשור למשימה הנוכחית לא מתוקן. הוא נרשם בטבלה "באגים שנרשמו" ב-artifact, באמצעות כלי ה-Docs, והעבודה במשימה נמשכת.
- הגרסה הראשונה (`legacy/`) נמחקה מהריפו ב-21.11.2026. הסיכום שלה: `docs/archive/legacy-summary.md`.
- commit, push, מיזוג ל-`main` (רק `--ff-only`) ומחיקת ענף שמוזג מאושרים מראש. מדווחים מה נעשה. git רץ בשיחה הראשית, ומוסיפים קבצים לפי שם.
- מסמכים, תוכניות, commits והודעות: בעברית, מונחים טכניים באנגלית.
- **המוצר עצמו באנגלית (מ-S39, 21.11.2026):** כל טקסט שהמשתמש רואה נכתב ב-`web/src/i18n/en.ts`, בקול של Archi בגוף ראשון (`docs/design/archi-voice.md`). אין עברית ב-`web/src` חוץ מבדיקות ומנתוני דמה של תוכן משתמש.
- תוכן המשתמש (שם מבחן, משימה, קובץ, אירוע) מוצג דרך `ui/UserText` ב-JSX, ודרך `isolate()` (`i18n/bidi.ts`) בתוך מחרוזת.
- הנוכחות הקבועה של Archi היא `web/src/companion/`, והמנוי נקרא רק דרך `useTier()`.
- אפס אימוג׳י. אייקון הוא רכיב מ-`web/src/ui/icons/` (גם הגליפים של lucide מיובאים רק משם).
- מסמך הביקורת `docs/design/2026-11-21-archi-ux-audit.md` גובר על מסמכי עיצוב ישנים ממנו.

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
| eval ניתוח הקורס | `uv run python eval/analysis_eval.py` (הערכת עלות בלי רשת); `--run --max-usd 5` להרצה אמיתית (דורש `ANTHROPIC_API_KEY` ב-`api/.env`) |
| eval זמני הניתוח | `uv run python eval/latency_eval.py [--efforts low,medium] [--cases ...]` (הערכת עלות בלי רשת); `--run --max-usd 1.5 [--parallel]` להרצה אמיתית (בתשלום, רק באישור של אייל) (דורש `ANTHROPIC_API_KEY` ב-`api/.env`); `analyze` מחשב בלי רשת את חלקם של reason, evidence ו-gaps על תוצאות שמורות |
| eval מחומר ועד לוח | `uv run python eval/generate_eval.py` (הערכת עלות בלי רשת ובלי מסד); `--run --max-usd 1.5 [--reanalyze]` להרצה אמיתית על המסד המקומי `studyflow_eval` (נמחק ונוצר מחדש בכל ריצה; דורש `ANTHROPIC_API_KEY` ב-`api/.env`) |
| eval מאגר המקרים: מתכנן וסטודנטים וירטואליים | `uv run python eval/bank_eval.py planner` (חינם, בלי רשת, כמה דקות); `--compare eval/baseline-<תאריך>.json` להשוואה מול הבסיס; `--quick` להרצה קצרה |
| הפלט המלא של המתכנן, להשוואה בין שתי גרסאות קוד | `uv run python eval/placement_dump.py [--bank 120] OUT.pickle` (בלי רשת ובלי מסד; הקובץ מחוץ ל-git), ואחר כך `--compare A.pickle B.pickle` (יוצא ב-1 על ההבדל הראשון); ב-worktree מוסיפים `--results-dir ~/studyflow/api/eval/results` |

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
| צילום כל המסכים (בלי חשבון ובלי שרת) | `npm run shots` (`-- --filter <text>` התאמה של מחרוזת בתוך ה-id של ה-scene, `--theme day\|dusk\|both`, `--viewport phone\|desktop\|both`, `--no-build` מדלג על ה-build, `--grey`; axe רץ על כל צילום (העמודה `axe` בדוח); `--keys` מעבר Tab על כל scene בערכת day ושני הרוחבים, ל-`keys.md` (עצירות לפי הסדר, ופוקוס שאבד, עצירה מוסתרת, עצירה בלי טבעת, יציאה מדיאלוג פתוח ואלמנט שלא הגיעו אליו); `--zoom` טקסט ב-200% בטלפון (`phone-200`) וחלון 640x400 בקנה מידה 2 (`desktop-200`), ל-`zoom/` ול-`report-zoom.md` (גלילה אופקית וגיליון שיוצא מהחלון), בערכת day אלא אם ניתן `--theme`; `--keys` ו-`--zoom` לא יחד; הפלט והדוח ב-`web/.shots/app/`, מחוץ ל-git; נכשל על שגיאת קונסול; `SHOTS_STRICT=1` גם על גלילה אופקית, יעד קטן מ-44px והפרת axe, עם `--keys` על כל ממצא חוץ מ'לא הגיעו אליו', ועם `--zoom` על גלילה, גיליון בחוץ ו-act שלא רץ (פטור: `allowKeys` ו-`allowZoom` ב-scene); `SHOTS_PORT=<port>` מחליף את הפורט (ברירת מחדל 4258) ו-`OUT_DIR=<תיקייה>` את היעד; צריך Google Chrome ב-`/Applications`; `npm test` מריץ גם את בדיקות הכלי ב-`web/shots/`) |
| צילום ההדמיה להשוואה | `npm run shots:prototype` (`web/.shots/prototype/`; טוען Google Fonts מהרשת, בלי רשת חוזר לגופני מערכת) |
| אייקוני ה-PWA, ה-favicon וה-badge (`web/public/icons/`) | `npm run icons` (מצייר את שבעת הקבצים מ-`src/assets/archie/joy.svg` על רקע `background_color` של ה-manifest; מריצים שוב אחרי שינוי באיור או בצבע ה-`canvas`; צריך Google Chrome ב-`/Applications`) |
| ציור מחדש של Archi (ה-SVG ב-`src/assets/archie/`) | `npm run archie:art` (המקור ב-`web/scripts/archie-art/`; `-- --preview <תיקייה>` כותב גם דף השוואה מול החיתוכים הישנים) |

מסך או מצב חדש מוסיפים כ-scene ב-`web/shots/scenes.ts` (הבדיקה `scenes.test.ts` דורשת scene לכל route).

ב-`web/.npmrc` מוגדר `min-release-age=7`: גרסה צעירה מ-7 ימים לא מותקנת (הגנת supply-chain), וזה מעכב גם תיקוני אבטחה; לתיקון דחוף מוסיפים את החבילה הבודדת ל-`web/.npmrc` בשורה `min-release-age-exclude=<pkg>` (ואם היא נעולה לחבילות אחיות שיצאו איתה, גם אותן, בשורה נוספת כמו `min-release-age-exclude[]=@typescript-eslint/*`), מתקינים ומסירים את השורה אחר כך, וכותבים בקומיט למה. `devEngines` עוצר Node או npm בגרסה אחרת.
