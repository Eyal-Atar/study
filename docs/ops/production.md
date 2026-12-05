# ייצור: ה-runbook של WhatsNext

> **מ-W02** הייצור עובר לפרויקטים בשם WhatsNext (המעבר: סעיף 11). הדומיין, דפי הפרטיות והתנאים ואימות Google הם W10. שמות פנימיים נשארו: `studyflow_api`, ‏`STUDYFLOW_ENV`, שמות החבילות.

מה רץ בענן, איפה כל סוד יושב, איך פורסים, מה מתריע ואיך משחזרים. המסמך מתאר את מה שנבנה ב-S21 (תוכנית: `docs/archive/plans/2026-12-01-s21-production.md`). **במסמך אין אף ערך סודי, ואסור שיהיה: רק שמות.** כל הקלדה של סוד, סיסמה או token היא של אייל, בטרמינל שלו או בדף של השירות. סוכן לא מקליד סוד.

## 1. איך החלקים מתחברים

```
                       הדפדפן / האפליקציה המותקנת באייפון
                         │ https://<WEB_URL>  (Cloudflare Pages: dist/ + _headers עם CSP)
        ┌────────────────┼─────────────────────────────┬───────────────────────────┐
        │ Google sign-in │ Bearer JWT                   │ upload ישיר של PDF          │ Sentry (web)
        ▼                ▼                              ▼                             ▼
  Supabase Auth ◄── https://<api>  Fly.io app (FLY_APP_API, lhr)       Supabase Storage    sentry.io (EU)
  (whatsnext-prod,    uvicorn, תהליך אחד, ‏512MB                          (bucket materials)
   eu-west-1)        rate limit בזיכרון, headers, /health/ready ──► Better Stack (כל כמה דקות)
        │            DATABASE_URL = studyflow_api (סיסמה משלו)
        ▼
  Postgres (prod) ◄── Fly.io app (FLY_APP_WORKER, lhr), ‏1GB, בלי HTTP
        ▲             WORKER_DATABASE_URL (owner), SUPABASE_SECRET_KEY, ANTHROPIC_API_KEY, VAPID_*
        │             תור עבודות + תזכורות Push + heartbeat ──► Better Stack
        │             + בדיקת הוצאת AI חודשית ──► ERROR ──► Sentry ──► מייל
        │
  GitHub Actions:  deploy.yml (ידני): migrate (alembic upgrade head) → fly deploy ×2 → wrangler pages deploy
                   backup.yml (כל לילה): pg_dump → age → artifact ‏14 יום → heartbeat
```

מה שנקבע בפועל, ושונה מהתוכנית המקורית:

- **אזורים.** ‏Supabase production הוא הפרויקט `whatsnext-prod` ב-eu-west-1 (אירלנד; בחינם אין בחירת עיר). ‏Fly: ‏`primary_region = "lhr"` בשתי האפליקציות, כדי לשבת ליד המסד. (התוכנית אמרה פרנקפורט.)
- **שתי אפליקציות Fly ולא אחת עם שני תהליכים.** ב-Fly הסודות שייכים לאפליקציה כולה. באפליקציה אחת ה-API היה מקבל גם את `SUPABASE_SECRET_KEY` ואת חיבור ה-owner. אותו image, שני קובצי `api/fly.api.toml` ו-`api/fly.worker.toml`, וסודות נפרדים. ה-API וה-worker לא חולקים סודות.
- **API במכונה אחת בתהליך אחד.** הגבלת הקצב בזיכרון, לכן מכונה נוספת מחייבת להעביר את המונה למסד או ל-Redis. אם בכל זאת נוצרו שתי מכונות: ‏`fly scale count app=1 -a <FLY_APP_API>`, ו-`fly scale count worker=1 -a <FLY_APP_WORKER>` ל-worker. שם ה-process group חובה: ‏`fly scale count 0` או `1` בלי שם נכשל ב-`unknown process groups [app]` באפליקציית ה-worker.
- **אין מיגרציה ב-S21.** ה-production הוא מסד ריק שמקבל את כל המיגרציות הקיימות בפריסה הראשונה.

### החשבונות והשמות (נפתחו ב-1.12.2026)

| שירות | מה פתוח |
|---|---|
| Supabase | פרויקט `whatsnext-prod` (שם תצוגה; עד 5.12.2026 `studyflow-prod`), ref ‏`welolpmeasambuexgnxv`, ‏eu-west-1, מסלול Free |
| Fly.io | חשבון personal עם כרטיס; שתי אפליקציות, `<FLY_APP_API>` ו-`<FLY_APP_WORKER>` |
| Cloudflare Pages | פרויקט `<CF_PAGES_PROJECT>`, הכתובת `<WEB_URL>` |
| Sentry | ארגון `<SENTRY_ORG>` באזור EU, פרויקטים `<API project>` ו-`<SENTRY_PROJECT_WEB>` |
| Better Stack | team ‏`t645613` |
| Anthropic | קרדיט שנטען מראש, **בלי תקרת הוצאה ובלי auto-reload** (ההתראה היא שלנו, סעיף 7) |

הערכים בפועל: `gh variable list`.

מייל ההתראות והקשר: `eyal3934` (החלטה 6א). אנליטיקה נדחתה לבטא (החלטה 7א). הדומיין: W10.

## 2. טבלת המשתנים

הכול נקרא מהקבצים שנבנו: `api/fly.*.toml`, ‏`.github/workflows/deploy.yml` ו-`backup.yml`, ‏`api/.env.example`, ‏`web/.env.example`. "מקליד" הוא תמיד אייל.

### Fly: ‏API (`fly secrets set --app <FLY_APP_API>`)

| שם | סודי? | הערה |
|---|---|---|
| `DATABASE_URL` | סודי | התפקיד `studyflow_api`, דרך ה-session pooler, עם הסיסמה שלו |
| `SUPABASE_URL` | ציבורי | כתובת הפרויקט, בלי path |
| `CORS_ORIGINS` | ציבורי | רשימת JSON עם ה-origin של האתר, בדיוק כמו שהדפדפן שולח |
| `SENTRY_DSN` | ציבורי לפי תכנון, מטופל כמו סוד | ה-DSN של פרויקט ה-API ב-Sentry. ה-DSN מאפשר רק לשלוח אירועים ולכן ציבורי מטבעו (ב-web הוא variable שנכנס ל-bundle); ב-Fly הוא בכל זאת ב-secrets כי אין סיבה לחשוף אותו בקובץ ב-git, ומי שמחזיק אותו יכול להציף את המכסה של Sentry |
| `CLIENT_IP_HEADER` | ציבורי | מוגדר ב-`fly.api.toml` (`Fly-Client-IP`), לא צריך להקליד. **חייב להיות מוגדר**: בלעדיו כל הבקשות נספרות על כתובת ה-proxy, כלומר 600 בקשות בדקה לכל האפליקציה |
| `SENTRY_ENVIRONMENT` | ציבורי | `production`, מוגדר ב-`fly.api.toml` |
| `API_DOCS` | | **לא מוגדר** (ברירת המחדל false): `/docs` ו-`/openapi.json` כבויים |
| `RATE_LIMIT_IP_PER_MINUTE`, ‏`RATE_LIMIT_USER_PER_MINUTE`, ‏`RATE_LIMIT_USER_WRITES_PER_MINUTE` | ציבורי, רשות | ברירות מחדל 600, ‏300 ו-60 (כתיבה: POST, ‏PATCH, ‏DELETE). 0 מכבה שכבה. `/health`, ‏`/health/ready` ו-`OPTIONS` לא נספרים |

### Fly: ‏worker (`fly secrets set --app <FLY_APP_WORKER>`)

| שם | סודי? | הערה |
|---|---|---|
| `WORKER_DATABASE_URL` | סודי | ה-owner (`postgres`), דרך ה-session pooler |
| `SUPABASE_SECRET_KEY` | סודי | `sb_secret_...`, רק ב-worker |
| `ANTHROPIC_API_KEY` | סודי | |
| `VAPID_PRIVATE_KEY` | סודי | |
| `VAPID_PUBLIC_KEY` | ציבורי | אותו ערך כמו `VITE_VAPID_PUBLIC_KEY` |
| `VAPID_SUBJECT` | ציבורי | `mailto:` אמיתי של אייל. ‏`ops/prod/prod-secrets.sh` מקבל אותו ממשתנה הסביבה החובה `VAPID_CONTACT` |
| `WORKER_HEARTBEAT_URL` | **סודי** | ה-URL עצמו הוא הסוד: מי שמחזיק אותו יכול להעמיד פנים שה-worker חי |
| `WORKER_HEARTBEAT_SECONDS` | ציבורי, רשות | ברירת מחדל 60 |
| `AI_MONTHLY_ALERT_USD` | ציבורי, רשות | קו ההתראה בדולרים לחודש (UTC). מגדירים מתחת לקרדיט שנטען |
| `AI_PARALLEL_ANALYSES` | ציבורי, רשות | ברירת מחדל 3, טווח 1–5 (ב-`app/config.py`). כמה ניתוחי מבחנים רצים יחד ב-`generate_plan`; 1 = בטור. עד 7 חיבורים קבועים לכל worker (ראשי, עד 5 ניתוחים, התזכורות), ועוד אחד רגעי לבדיקת ההוצאה כש-`AI_MONTHLY_ALERT_USD` מוגדר. לפני העלאה מעל 3, לבדוק שמגבלת החיבורים של ה-session pooler שב-`WORKER_DATABASE_URL` מכילה אותם. זיכרון: כל ניתוח מחזיק עד כ-20 MiB של סריקות, ועוד base64 וגוף הבקשה; ב-5 במקביל זה מאות MB על מכונה של 1GB (`api/fly.worker.toml`), ולכן לא מעלים את הערך מעל 3 בלי להגדיל את המכונה |
| `SUPABASE_URL` | ציבורי | |
| `SENTRY_DSN` | ציבורי לפי תכנון, מטופל כמו סוד | אותו DSN של פרויקט ה-API ב-Sentry כמו ב-API (אין פרויקט נפרד ל-worker; ה-tag `component` מבדיל בין השניים) |
| `SENTRY_ENVIRONMENT` | ציבורי | `production`, מוגדר ב-`fly.worker.toml` |
| `AI_MODEL_ANALYSIS`, ‏`AI_MODEL_LIGHT`, ‏`AI_MODEL_TIMETABLE` | ציבורי | מוגדרים ב-`[env]` של `fly.worker.toml` (`claude-sonnet-5-5`, ‏`claude-haiku-5-5`, ‏`claude-sonnet-5-5`), לא צריך להקליד. אין להם ברירת מחדל בקוד: בלעדיהם כל עבודת AI נכשלת ב-`ai_not_configured`. רק ה-worker קורא אותם, ולכן הם לא ב-`fly.api.toml` |

### GitHub: ‏secrets (`gh secret set <שם>`)

| שם | מי משתמש | הערה |
|---|---|---|
| `PROD_MIGRATION_DATABASE_URL` | deploy (migrate), ‏backup | ה-owner, דרך ה-session pooler (IPv4, פורט 5432): ל-runners של GitHub אין IPv6 |
| `FLY_API_TOKEN_API` | deploy | deploy token של אפליקציית ה-API בלבד |
| `FLY_API_TOKEN_WORKER` | deploy | deploy token של אפליקציית ה-worker בלבד |
| `CLOUDFLARE_API_TOKEN` | deploy | הרשאת Pages בלבד |
| `SENTRY_AUTH_TOKEN` | deploy (build של web) | העלאת source maps |
| `BACKUP_HEARTBEAT_URL` | backup | סודי, כמו ה-heartbeat של ה-worker |

### GitHub: ‏variables (`gh variable set <שם>`, ציבוריים)

`CLOUDFLARE_ACCOUNT_ID`, ‏`CF_PAGES_PROJECT`, ‏`FLY_APP_API`, ‏`FLY_APP_WORKER`, ‏`VITE_SUPABASE_URL`, ‏`VITE_SUPABASE_PUBLISHABLE_KEY`, ‏`VITE_API_URL`, ‏`VITE_VAPID_PUBLIC_KEY`, ‏`VITE_SENTRY_DSN`, ‏`SENTRY_ORG`, ‏`SENTRY_PROJECT_WEB`, ‏`BACKUP_AGE_RECIPIENT` (המפתח **הציבורי** של age), ו-**`WEB_URL`** (כתובת האתר; `deploy.yml` בודק בה שנשלח header של CSP).

כל משתני ה-`VITE_` נכנסים ל-bundle שבדפדפן, ולכן רק ערכים ציבוריים: ב-`VITE_SUPABASE_PUBLISHABLE_KEY` אף פעם לא המפתח הסודי. ‏`VITE_SENTRY_ENVIRONMENT` ו-`VITE_RELEASE` נקבעים ב-`deploy.yml` עצמו (`production` ו-SHA של ה-commit).

### Cloudflare

אין משתנים בפרויקט Pages עצמו: הפריסה היא direct upload מ-GitHub Actions, וה-build רץ ב-Actions. ה-`CLOUDFLARE_API_TOKEN` הוא ב-GitHub, והוא לא יוצר חשבון או הרשאה מעבר ל-Pages.

### מקומי (לא ייצור)

`api/.env` ו-`web/.env` (ב-`.gitignore`), לפי `api/.env.example` ו-`web/.env.example`. **‏`STUDYFLOW_ENV=production`:** המשתנה שחוסם downgrade במיגרציות. ‏`deploy.yml` מגדיר אותו. חייבים להגדיר אותו גם מקומית בכל פעם ש-`MIGRATION_DATABASE_URL` מצביע על ה-production, ולעולם לא לפרויקט ה-dev.

## 3. פריסה

הפריסה ידנית, ורק מ-`main` (המנהל מריץ אותה אחרי מיזוג ובדיקות ירוקות; בריפו פרטי בלי Pro אין environments עם אישור):

```sh
gh workflow run deploy.yml -f target=all
gh run watch
```

הסדר: ‏`migrate` (`alembic upgrade head` על ה-production) ← ‏`api` (‏`flyctl deploy` של ה-API ואז של ה-worker, כל אחד עם ה-token שלו) ← ‏`web` (‏build, בדיקות CSP, ‏`wrangler pages deploy`). כל שלב תלוי בקודם: מיגרציה שנכשלה עוצרת הכול. ‏`flyctl` מוצמד ל-0.5.16 ב-`deploy.yml`: מעדכנים את הגרסה בכוונה, לא בטעות. ‏`flyctl deploy` רץ מתוך `api/` עם `--config fly.*.toml`.

**מיגרציה 0020 (S59, `jobs.preview` ו-`jobs.preview_expected`).** ‏`migrate` רץ ראשון, וזה הסדר הנכון בלי חלון: שתי העמודות nullable בלי ברירת מחדל (שינוי של metadata בלבד, בלי כתיבה מחדש של הטבלה), וה-CHECK ‏`jobs_preview_size` נבדק על כל שורות `app.jobs` בזמן ההוספה (כולן עם `preview` NULL, והטבלה קטנה), בנעילה קצרה. worker ישן שרץ עד שה-deploy שלו מסתיים לא קורא ולא כותב אותן, וה-API החדש מחזיר null. ה-downgrade חסום בייצור (`STUDYFLOW_ENV=production`).

**מיגרציה 0021 (S48, הקצב האישי: `profiles.pace_percent`, ‏`pace_measured_at`, ‏`preferred_window` ו-`blocks.focused_minutes`).** ‏`migrate` רץ ראשון, וזה הסדר הנכון בלי חלון: ארבע עמודות nullable בלי ברירת מחדל (שינוי של metadata בלבד, בלי כתיבה מחדש של הטבלאות), והאילוצים (`pace_percent` בין 50 ל-100, ‏`preferred_window` מהארבעה, ‏`focused_minutes` בין 1 ל-600, ו-`profiles_pace_measured_together` ש-`pace_percent` ו-`pace_measured_at` ריקים או מלאים יחד) נבדקים על השורות הקיימות, שבכולן העמודות NULL, בנעילה קצרה. בטוחה על נתונים: אין backfill ואין מחיקה, ומשתמש קיים מתחיל בלי קצב (`GET /me` מחזיר `pace.percent: null`) עד שהשרת מודד אותו בפעם הראשונה, אחרי 5 ימי לימוד. אין טבלה חדשה, ולכן אין RLS חדש, ואין GRANT: העמודות יורשות את ההרשאות של הטבלה, והשרת כותב את הקצב ואת `focused_minutes` רק מקוד השרת, אף פעם לא מגוף בקשה (חוץ מ-`focused_minutes` ב-`complete`, בטווח שהאילוץ בודק). API ו-worker ישנים שרצים עד שה-deploy שלהם מסתיים לא קוראים את העמודות ולא כותבים אותן. ה-downgrade חסום בייצור (`STUDYFLOW_ENV=production`).

**מיגרציה 0022 (S48, שעת המבחן: `exams.start_time` ו-`exams.exam_day_notified_at`).** ‏`migrate` רץ ראשון, והמיגרציה לבדה בטוחה לקוד הישן: שתי עמודות nullable בלי ברירת מחדל (שינוי של metadata בלבד, בלי כתיבה מחדש של הטבלה ובלי נעילה ארוכה), בלי אילוצים, ובכל שורה קיימת הן NULL, כלומר מבחן בלי שעה, שהלוח שלו וה-Push של הסגירה שלו (19:00) זהים לקודם. אין טבלה חדשה, ולכן אין RLS חדש, ואין GRANT: העמודות יורשות את ההרשאות של הטבלה. API ו-worker ישנים שרצים עד שה-deploy שלהם מסתיים לא קוראים את העמודות ולא כותבים אותן. **הכיוון ההפוך אסור:** קוד חדש בלי 0022 מחזיר 500 בכמעט כל מסלול של מבחנים, כי השאילתות שלו קוראות את `start_time` (`GET /exams` ו-`POST`/`PATCH`, ‏`GET /closures`, פתיחת מועד ב', ה-worker של ההתראות, וכל טעינה של הלוח); לכן אסור לפרוס את הקוד לפני `migrate` או לדלג עליו. אתר חדש מול שרת ישן עובד, חוץ מדבר אחד: שמירה של מבחן **עם** שעה נדחית (422, כי הסכמה הישנה היא `extra="forbid"`) עד שהשרת עולה. `POST /exams` בלי שעה משמיט את המפתח `start_time` בכוונה, ולכן יצירה בלי שעה ממשיכה לעבוד גם מול שרת ישן. **Rollback של הקוד:** רשומת Undo של פתיחת מועד ב' שנכתבה בקוד החדש (עם `start_time` ו-`exam_day_notified_at` ב-`exam_before`) לא מתבטלת בקוד הישן, כי `_restore_exam` שם מקבל רק תת-קבוצה של תשעת השדות הישנים ודוחה מפתח אחר (`SnapshotError`, 409); לכן אחרי rollback של הקוד, Undo של מועד ב' שנפתח בגרסה החדשה נכשל. ה-downgrade חסום בייצור (`STUDYFLOW_ENV=production`).

**מיגרציה 0023 (W03, שפת הממשק: `profiles.locale`).** ‏`migrate` רץ ראשון. עמודה אחת nullable עם CHECK (`'he'` או `'en'`), ו-`UPDATE` אחד שכותב `'en'` לכל הפרופילים הקיימים (הטבלה קטנה, ולכן הנעילה קצרה). אין טבלה חדשה ואין RLS חדש, ואין GRANT. API ו-worker ישנים לא קוראים את העמודה (`ProfileRow` לוקח רק את השדות שהוא מכיר). אתר חדש מול שרת ישן עובד: `locale` חסר ב-`GET /me` נקרא כ"לא ידוע", ושום `PATCH` לא נשלח בלי בחירה במכשיר. **הכיוון ההפוך אסור:** `PATCH /me {locale}` מקוד חדש בלי 0023 מחזיר 500, ולכן אסור לפרוס את הקוד לפני `migrate`. ה-downgrade חסום בייצור (`STUDYFLOW_ENV=production`).

**W04 (המסך הראשי והמסכים היומיומיים החדשים).** אין מיגרציה. **הסדר חשוב, והוא `api` לפני `web`:** המסך הראשי החדש קורא `GET /next`, שהשרת הישן לא מכיר (404), ואתר חדש מול שרת ישן מציג שגיאה במקום המסך הראשי. `target=all` שומר על הסדר; אם מפעילים `web` לבד, מוודאים קודם שה-API החדש רץ. הכיוון ההפוך בטוח: שרת חדש מול אתר ישן עובד, כי `GET /next` ושדה `tomorrow` ב-`reschedule` רק נוספו. ה-Push של סגירת מבחן פותח מעכשיו `/exams/<id>`, וה-service worker הישן מטפל בו כמו בכל נתיב יחסי. מצב הערב (dusk) והסקריפט שקבע את הערכה לפני הציור נמחקו מ-`index.html`, ולכן ה-hash של ה-CSP ב-`dist/_headers` משתנה: הוא מחושב בכל build (`closeBundle` ב-`vite.config.ts`) מ-`index.html` הסופי, ו-`deploy.yml` בודק אותו שוב לפני הפריסה. שלב 4 למטה (כניסה, בלי שגיאת CSP בקונסול) חשוב כאן במיוחד.

מה בודקים אחרי כל פריסה (חלק מזה ה-workflow כבר בודק, והשאר ביד):

1. ה-workflow ירוק. הצעדים האחרונים שלו בודקים `GET <VITE_API_URL>/health/ready` ושהאתר שולח `content-security-policy`.
2. ‏`fly status --app <FLY_APP_API>`: מכונה אחת בדיוק (`--ha=false` ב-`deploy.yml` מונע את המכונה השנייה ש-`flyctl` יוצר כברירת מחדל; מגבלות הקצב בזיכרון נספרות לכל מכונה בנפרד). ‏`fly status --app <FLY_APP_WORKER>`: מכונה אחת ב-`started`, ו-`fly logs` של ה-worker בלי שגיאות. אחרי כמה דקות ה-heartbeat ב-Better Stack ירוק.
3. **בפריסה הראשונה בלבד:** ש-source maps הגיעו ל-Sentry (פרויקט ה-web ב-Sentry, `SENTRY_PROJECT_WEB`, ‏Source Maps). כשל בהעלאה לא מכשיל את ה-build, ולכן בלי בדיקה ידנית אפשר לגלות שהם חסרים רק כששגיאה אמיתית מגיעה בלי stack קריא.
4. כניסה עם Google בדפדפן, והאתר לא מציג שגיאת CSP בקונסול.

כשל בשלב `web` אחרי ש-`api` הצליח משאיר API חדש מול אתר ישן: מריצים שוב `target=all` אחרי התיקון (פריסה חוזרת של אותו קוד בטוחה).

## 4. מיגרציה בלבד

```sh
gh workflow run deploy.yml -f target=migrate-only
```

רץ רק שלב `migrate`: שימושי כשרוצים להחיל מיגרציה לפני שמוכנים לפרוס את הקוד, או לבדוק אותה על ה-production לבד.

**ה-downgrade חסום בכוונה.** ‏`downgrade` מוחק טבלאות ועמודות (ו-`downgrade` של 0001 גם מבטל חברות של תפקידים בכל ה-cluster). ב-`api/migrations/env.py`, כש-`STUDYFLOW_ENV=production`, כל צעד שאינו upgrade זורק `RuntimeError`, והמיגרציה כולה (טרנזקציה אחת) מתבטלת. מתקנים קדימה: מיגרציה חדשה. ה-guard תלוי במשתנה, אז בלי `STUDYFLOW_ENV=production` הוא לא פועל: ראו סעיף 2.

מיגרציה חדשה מקבלת את המספר הבא אחרי מה שיש ב-`main`, עם SQL מפורש ב-`op.execute`, ו-RLS לכל טבלה חדשה בסכמת `app`.

## 5. החלפת סודות

אייל מקליד כל ערך חדש בטרמינל שלו. אחרי כל החלפה בודקים שההתראות בסעיף 7 עדיין ירוקות.

**הסקריפטים שהזינו את הסודות בפריסה הראשונה** נמצאים ב-`ops/prod/`, ורצים **רק בטרמינל של אייל** (סוכן לא מריץ אותם; הם קוראים ערכים בהסתרה ושולחים ישר ל-`fly secrets import --stage` או ל-`gh secret set`, כך שאף ערך לא מגיע למסך, להיסטוריה או לשורת פקודה). אפשר להריץ שוב: תשובה ריקה מדלגת על הפריט ומשאירה את מה שכבר שמור.

- `VAPID_CONTACT="mailto:<כתובת>" ops/prod/prod-secrets.sh`: מסד הנתונים, VAPID, מפתח age, tokens של Fly, והמפתחות מהדפים של Supabase, ‏Anthropic, ‏Sentry ו-Cloudflare. ‏`VAPID_CONTACT` חובה והופך ל-`VAPID_SUBJECT`. הסקריפט בודק את סיסמת ה-owner (`postgres`) מול המסד לפני שהוא שומר אותה, ומגדיר בעצמו סיסמה חדשה ל-`studyflow_api` דרך `ALTER ROLE` בחיבור ה-owner (ובודק שהיא מתחברת). ל-`psql` לא עוברת סיסמה בשורת הפקודה: הכתובת בלי סיסמה, והסיסמה ב-`PGPASSWORD` של אותה פקודה בלבד; הכתובות שנשמרות ב-Fly כוללות סיסמה ועוברות רק ב-stdin. ‏`ALTER ROLE` מקבל את הסיסמה החדשה כטקסט ב-stdin (Supabase לא רושם statements כברירת מחדל). שמות האפליקציות, האתר וארגון Sentry נקראים ממשתני GitHub (`FLY_APP_API`, ‏`FLY_APP_WORKER`, ‏`WEB_URL`, ‏`SENTRY_ORG`), והסקריפט עוצר לפני כל צעד אם אחד מהם ריק. ה-ref של Supabase וה-pooler בראש הסקריפט הם של הפרויקט: משנים אותם רק אם הוא נבנה מחדש. **אזהרה:** צעד המסד מגדיר סיסמה חדשה ל-`studyflow_api`, וכל API אחר שעדיין רץ עם הסיסמה הישנה מתנתק מיד. לכן לא מריצים אותו כשיש שני API (למשל בזמן מעבר). הערה: הסקריפט מציב `--stage`, כלומר הסודות נכנסים בפריסה או בהפעלה הבאה.
- `ops/prod/heartbeats.sh`: שני ה-heartbeat URLs של Better Stack, של ה-worker ל-Fly (שם ה-worker נקרא מ-`FLY_APP_WORKER`, והשמירה מפעילה אותו מחדש) ושל הגיבוי ל-GitHub.

- **VAPID.** יוצרים זוג חדש (הפקודה ב-`api/.env.example`, רצה בטרמינל של אייל בלבד, כי היא מדפיסה את המפתח הפרטי). מעדכנים `VAPID_PRIVATE_KEY` ו-`VAPID_PUBLIC_KEY` ב-worker, ואת המשתנה `VITE_VAPID_PUBLIC_KEY` ב-GitHub, ופורסים `target=all`. **מנויי ה-Push הקיימים שייכים למפתח הישן ויפסיקו לעבוד**: כל משתמש צריך להפעיל תזכורות מחדש. לכן מחליפים רק כשהמפתח הפרטי דלף.
- **סיסמת `studyflow_api`.** ‏`ALTER ROLE studyflow_api PASSWORD ...` מהטרמינל של אייל על ה-production, ואז `fly secrets set DATABASE_URL=... --app <FLY_APP_API>` (ה-secrets מפעיל מחדש את המכונה). **אזהרה:** סיסמה חדשה מנתקת מיד כל API שעדיין רץ עם הסיסמה הישנה, לכן לא עושים זאת כשיש שני API (בזמן מעבר). הסיסמה של `studyflow_api` אינה הסיסמה של `postgres`.
- **סיסמת ה-owner (`postgres`).** מחליפים בדשבורד של Supabase, ואז מעדכנים בשלושה מקומות: `WORKER_DATABASE_URL` ב-worker, ‏`PROD_MIGRATION_DATABASE_URL` ב-GitHub, ובמנהל הסיסמאות של אייל.
- **מפתח Anthropic.** יוצרים מפתח חדש ב-Console, ‏`fly secrets set ANTHROPIC_API_KEY=... --app <FLY_APP_WORKER>`, ומוחקים את הישן ב-Console רק אחרי שניתוח אחד עבר.
- **Deploy tokens של Fly.** ‏`fly tokens create deploy --app <שם>` לכל אפליקציה בנפרד, ואז `gh secret set FLY_API_TOKEN_API` / `FLY_API_TOKEN_WORKER`. מבטלים את הישן (`fly tokens revoke`).
- **מפתח הגיבוי (age).** המפתח הפרטי נשאר אצל אייל (מחוץ לריפו) והציבורי הוא `BACKUP_AGE_RECIPIENT`. אחרי החלפה, גיבויים ישנים עדיין דורשים את המפתח **הישן**: לא מוחקים אותו כל עוד יש artifact (14 יום) שהוצפן בו. אחרי שהמפתח הפרטי אבד, אי אפשר לפענח גיבוי.
- **מפתח סודי של Supabase, ‏`SENTRY_AUTH_TOKEN`, ‏`CLOUDFLARE_API_TOKEN`, ‏heartbeat URLs.** כל אחד נוצר מחדש בדף של השירות שלו, ומוזן למקום שבטבלה בסעיף 2. ‏heartbeat URL חדש דורש גם עדכון ב-Better Stack (המוניטור הישן מת).

## 6. שחזור מגיבוי

הגיבוי (`backup.yml`) רץ כל יום ב-01:30 UTC ומוצפן ב-`age`. פרטים: `ops/backup/README.md`.

1. המנהל מריץ `gh workflow run backup.yml` ומחכה לריצה ירוקה (וה-heartbeat של הגיבוי ירוק).
2. אייל מוריד את ה-artifact: ‏`gh run download <run-id> -n backup -D ~/studyflow-manager/backups/`, ומפענח **בטרמינל שלו**, בלי להשאיר `backup.tar` לא מוצפן, ו**לא לתוך התיקייה של `age-key.txt`** (כך הנתונים המפוענחים לא נשארים ליד המפתח, וניקוי התיקייה לא יימחק אותו או יחמיץ אותם). מפענחים לתיקייה זמנית נפרדת: ‏`d=$(mktemp -d) && chmod 700 "$d" && age -d -i ~/studyflow-manager/backups/age-key.txt ~/studyflow-manager/backups/backup-<date>.tar.age | tar -xf - -C "$d"`.
3. מריצים `ops/backup/restore_check.sh "$d"` מול ה-Postgres המקומי: הוא משחזר למסד `studyflow_restore_check` (דרך SQL, אחרי הסרת שורות `pg_attver` הייחודיות ל-Supabase; ראו `ops/backup/README.md`) ומשווה את מספר השורות של כל טבלה ל-`counts.tsv`. הצלחה: `restore check: OK (<n> tables, <rows> rows)`.
4. מוחקים את `studyflow_restore_check` (הסקריפט עושה זאת בהצלחה; בכישלון ידנית: `dropdb studyflow_restore_check`) ומוחקים את התיקייה הזמנית עם הקבצים **הלא מוצפנים**: ‏`rm -rf "$d"` (הנתונים המפוענחים הם נתוני production). הקובץ המוצפן נשאר.

מגבלות שחשוב להכיר:

- **הגיבוי הוא מסד הנתונים בלבד.** קבצים ב-Supabase Storage לא נכללים (אחרי הניתוח הם נחוצים רק לניתוח חוזר, ומשתמש יכול להעלות שוב). ‏sessions, ‏refresh tokens ו-MFA לא מגובים: המשתמשים נכנסים מחדש.
- **`--no-privileges`.** בשחזור אמיתי לפרויקט Supabase חדש צריך להחיל מחדש את ה-GRANTs של המיגרציות (ראו המתווה למטה).
- **`app.dump` ו-`auth.dump` אינם snapshot אחד**, וטבלאות `app` מצביעות ב-FK ל-`auth.users`. אם שחזור נכשל בגלל זה, מריצים שוב.
- **לא מריצים `restore_check.sh` כשיש מנהרה או proxy ל-production שמאזינים על localhost.**
- **ה-artifact נשמר 14 יום.** עותק לטווח ארוך דורש `gh run download` ושמירה אצל אייל.

**מתווה לשחזור אמיתי לפרויקט Supabase חדש (לא נבדק; מקור: `restore_check.sh` ומיגרציות 0001 ואילך).** התרגול למעלה משחזר למסד מקומי בלבד. שחזור אמיתי הוא תחילה פרויקט Supabase ריק, ובסדר הזה:

1. הרשאות ותפקידים: להחיל את החלק של `api/migrations/versions/0001_*` שיוצר את `anon`, `authenticated`, `service_role` ו-`studyflow_api` (ב-Supabase הראשונים כבר קיימים) ואת חברויות התפקידים.
2. **סינון `pg_attver`.** אין לעשות `pg_restore` ישר מה-dump למסד: ממירים כל dump ל-SQL ומסירים את שורות ה-`pg_attver` בדיוק כמו ב-`restore_check.sh`: `pg_restore --no-owner --no-privileges -f - <dump> | ops/backup/strip_pg_attver.sh | psql "<כתובת בלי סיסמה>" -v ON_ERROR_STOP=1`, אחרי `read -rs PGPASSWORD && export PGPASSWORD` ולפני `unset PGPASSWORD` בסוף (הסיסמה מוקלדת בהסתרה בטרמינל של אייל: לא בכתובת, לא ברשימת התהליכים ולא בהיסטוריה של zsh). את `auth.dump` מריצים עם `-v ON_ERROR_STOP=0`, כמו ב-`restore_check.sh`: ל-`auth.users` ו-`auth.identities` יש תלויות באובייקטים של Supabase, השגיאות מודפסות ומספרי השורות (`counts.tsv`) קובעים; את `app.dump` מריצים עם `ON_ERROR_STOP=1`. (פרויקט Supabase חדש מקבל גם את האפשרות הזאת, אבל השורות מגיעות מהפרויקט הישן ואין סיבה לסמוך על כך.)
3. `auth`: ה-SQL של `auth.dump` (‏`auth.users` ו-`auth.identities`) לפני `app`, כי טבלאות `app` מצביעות ב-FK ל-`auth.users`.
4. `app`: ה-SQL של `app.dump`.
5. ה-dump נוצר עם `--no-privileges`: להחיל מחדש את ה-GRANTs של המיגרציות על סכמת `app` ועל הטבלאות והרצפים שבה (בלי זה ה-API לא רואה כלום, כי RLS רץ מעל הרשאות חסרות).
6. **ה-bucket `materials` והמדיניות שלו.** הם לא ב-dump (הם בסכמה `storage`, שלא מגובה). מריצים את מיגרציה 0006 (`api/migrations/versions/0006_materials_bucket.py`) או את ה-SQL שלה על הפרויקט החדש, וכך נוצרים ה-bucket והמדיניות של `storage.objects`. בלעדיו העלאת קבצים נכשלת.
7. להגדיר סיסמה חדשה ל-`studyflow_api` (`ALTER ROLE ... PASSWORD`, בטרמינל של אייל) ולעדכן `DATABASE_URL` ב-Fly וכן את `WORKER_DATABASE_URL` ו-`PROD_MIGRATION_DATABASE_URL` לפרויקט החדש (אפשר דרך `ops/prod/prod-secrets.sh`, סעיף 5).
8. לוודא עם `counts.tsv` שמספרי השורות תואמים, ולפרוס `target=all`. טבלת `alembic_version` היא חלק מהסכמה ב-`app.dump`, ולכן לא נדרש `alembic stamp`.

**אזהרה:** הסדר והפקודות לא נבדקו בפועל. בפעם הראשונה עושים זאת קודם על פרויקט Supabase זמני, לא ב-production תחת לחץ, ורושמים כאן מה שנדרש לתקן במתווה.

**שחזור אחרון שנבדק:** 3.12.2026, ריצת גיבוי 47078258285 (pg_dump 17.11 מול Supabase Postgres 17.12). פוענח לתיקייה זמנית עם `chmod 700` ונמחק בסוף. הניסיון הראשון נכשל על `pg_attver` (הטבלאות לא נוצרו); אחרי התיקון (b0a802e): `restore check: OK (18 tables, 537 rows)`.

## 7. מה מתריע ולאן

כל ההתראות מגיעות למייל `eyal3934`.

| מה | איפה | איך זה עובד |
|---|---|---|
| ה-API | Better Stack, ‏HTTP monitor | בודק `GET /health/ready` כל כמה דקות |
| האתר | Better Stack, ‏HTTP monitor | בודק את כתובת האתר |
| ה-worker | Better Stack, ‏heartbeat (`WORKER_HEARTBEAT_URL`) | ה-worker שולח GET כל `WORKER_HEARTBEAT_SECONDS` שניות **רק כשהוא באמת עובד**: סבב של לולאת העבודות התחיל, או חודש ה-lock של עבודה ארוכה (keepalive), ב-5 הדקות האחרונות (`last_progress_at`), וכשתזכורות Push מוגדרות, גם ה-thread שלהן חי. ‏worker תקוע או בלי thread התזכורות מפסיק לשלוח, וההיעדר הוא ההתראה. עבודה ארוכה, כמו PDF סרוק, לא נחשבת תקועה כל עוד ה-keepalive מצליח |
| הגיבוי | Better Stack, ‏heartbeat (`BACKUP_HEARTBEAT_URL`) | נשלח בסוף ריצה מוצלחת של `backup.yml`; כשל או היעדר ריצה מתריעים |
| שגיאות | Sentry (פרויקט ה-API ופרויקט ה-web) | חריגות ב-API, ב-worker ובמסך (‏`RouteCrash` מדווח קריסת מסך). בלי מידע אישי (ראו להלן) |
| אין קרדיט ב-Anthropic | Sentry | ‏ERROR של "no credit" מגיע כמו כל שגיאה |
| התראת הוצאה | Sentry | ה-worker מעריך כל שעה את ההוצאה החודשית (UTC) מ-`app.ai_usage` לפי המחירון ב-`api/app/domain/ai_cost.py`, ורושם ERROR פעם ביום כשהיא ≥ `AI_MONTHLY_ALERT_USD`. ההערכה נמוכה מהאמת אחרי מחיקת חשבון. ב-Anthropic אין תקרה, אז זו ההגנה היחידה: מעדכנים את `AI_MONTHLY_ALERT_USD` כשמטעינים קרדיט |

מדיניות Sentry: ב-API וב-worker ‏`sentry-sdk` 3.x עם `data_collection` (בלי PII, בלי request body, ‏cookies, ‏headers, ‏query string ובלי משתנים מקומיים); ב-web ‏`@sentry/react` 11 עם `dataCollection` שכולו כבוי. ‏`user` הוא `{"id": <uuid>}` בלבד. ‏breadcrumbs של HTTP יוצא נזרקים (כתובות Storage כוללות שם קובץ), ואינטגרציית anthropic כבויה. ב-psycopg ההודעה מוחלפת בשם המחלקה וב-SQLSTATE. אין traces ואין replay.

## 8. עלויות חודשיות

מחירים שנבדקו ב-1.12.2026 (מקורות בטבלת המחירים שבתוכנית).

| רכיב | עכשיו (אייל בלבד) | לפני הבטא |
|---|---|---|
| אתר: Cloudflare Pages | 0$ | 0$ |
| API ו-worker: ‏Fly.io | בערך 12$ לפי מחירון (API ‏512MB כ-4.3$, ‏worker ‏1GB ‏7.73$), פחות 5$ חינם עם כרטיס: **בערך 7$** | אותו דבר |
| Supabase | ‏Free: 0$ (מושהה אחרי שבוע בלי פעילות, בלי גיבוי יומי של Supabase) | ‏Pro: ‏25$ |
| Sentry Developer | 0$ | 0$ |
| Better Stack Free | 0$ | 0$ |
| AI (Sonnet 5.5) | בערך 1$–5$ | בערך 0.5$–1$ לסטודנט בחודש הראשון |

**מתי עוברים ל-Pro:** לפני הבטא (S17), כשיש משתמשים אמיתיים. הסיבות: פרויקט Free מושהה בלי פעילות, ואין לו גיבוי יומי. ה-`backup.yml` נשאר גם אחרי המעבר, כעותק מחוץ ל-Supabase, וה-dump נעשה שבועי מעליו לפי מסמך התכנון. **לפני Pro:** החיוב הוא לארגון וכולל קרדיט שמכסה פרויקט Micro אחד; אם פרויקט ה-dev נשאר באותו ארגון הוא מוסיף כ-10$, לכן מעבירים אותו קודם לארגון חינמי נפרד. ‏Custom Domain ב-Supabase (10$ לחודש) הוא הדרך היחידה להציג כתובת שלנו במסך ההסכמה של Google.

## 9. מגבלות ידועות

- **הגבלת קצב לפי IP.** סטודנטים מאחורי NAT של קמפוס חולקים 600 בקשות בדקה לפי IP. ההגנה האמיתית היא לפי משתמש (300, וכתיבה 60).
- **CI.** ‏`web.yml` אדום גם ב-`main` מ-S38 (`calendar/offline.test.tsx`): באג קיים, לא של S21 ולא חוסם פריסה (הפריסה ידנית). ה-chunk הראשי של web גדול מ-500kB מלפני S21.
- **מסך ההסכמה של Google** נשאר ב-Testing עד W10: משתמשי בדיקה בלבד, והוא מציג את `<ref>.supabase.co`.
- **המסד ב-Free** עלול להיות מושהה בלי פעילות: בדיקת ה-API של Better Stack פונה למסד (`/health/ready`) וכנראה מונעת זאת, אבל לא מובטח.

## 10. מה נלמד בפריסה הראשונה (2–3.12.2026)

- **Supabase.** ה-Data API נמצא עכשיו ב-Integrations ← Data API ← Overview (מתג Enable Data API). הכתובות (Site URL ו-Redirect) ב-Auth ← URL Configuration. ב-Auth: ה-Email provider כבוי, ו-Google פעיל.
- **ה-pooler של production:** ‏`aws-1-eu-west-1.pooler.supabase.com:5432` (session mode), לשני חיבורי ה-Fly ול-`PROD_MIGRATION_DATABASE_URL`.
- **GitHub Actions מוגבל ל-"selected".** הריפו מתיר רק actions ברשימה, וההיתר כולל `astral-sh/setup-uv@*`, ‏`superfly/flyctl-actions/setup-flyctl@*` ו-`cloudflare/wrangler-action@*` (חוץ מ-actions של GitHub עצמה). action חדש ב-workflow דורש להוסיף אותו להיתר (Settings ← Actions ← General), אחרת כל ה-workflow נכשל ב-`startup_failure`, גם jobs שלא משתמשים בו.
- **Better Stack.** ‏monitors ל-`/health/ready` ולאתר (keyword `<div id="root">`), כל 3 דקות (המינימום בחינם). ‏heartbeats: ‏worker (כל 5 דקות + 5 דקות grace) וגיבוי (יום + 6 שעות grace). בדיקת התראה עברה ב-3.12 (`worker=0` ← מייל תוך כ-10 דקות). ‏Better Stack מגביל ל-3 sessions פתוחים בו-זמנית.
- **Sentry.** כלל "מייל על כל issue חדש" (All Projects), וכלל "every event" לפרויקט ה-API כשההודעה מכילה `claude account has no credit` או `ai spend alert`, כדי שהתראת קרדיט או הוצאה לא תיבלע כ-issue קיים.
- **תרגיל השחזור גילה באג** ב-`restore_check.sh` (`pg_attver`): סעיף 6.

## 11. המעבר ל-WhatsNext (W02, <תאריך>)

תוכנית: `docs/plans/2026-12-05-w02-cloud-rename.md` (אחרי המיזוג: `docs/archive/plans/`).

### למה פרויקטים חדשים

ב-Fly שם האפליקציה הוא גם הכתובת שלה (`<name>.fly.dev`), וב-Cloudflare Pages שם הפרויקט קובע את הכתובת (`<name>.pages.dev`). לשניהם אין שינוי שם, ולכן נפתחו פרויקטים חדשים לצד הישנים, על אותו Supabase. ב-Supabase השם הוא תווית בלבד (הכתובת נקבעת לפי ה-ref), ולכן שונה רק שם התצוגה, והמסד, המשתמשים והנתונים לא זזו. ב-Sentry ה-DSN בנוי ממספרים ולא משמות, ולכן שונו שם ו-slug (הארגון והפרויקטים) והשגיאות המשיכו להישלח. כל אתר מכיר רק את ה-API שלו (`VITE_API_URL` נאפה ל-bundle בבנייה), ולכן האתר הישן עבד בלי שינוי עד המחיקה.

### הסקריפט `ops/prod/w02-move.sh`

רץ רק בטרמינל של אייל. אף פקודה בו לא מדפיסה ערך סודי, ואף פקודה לא מוחקת דבר (מחיקת הישנים היא צעד ידני אחרון). המשתנה `NEW_SITE` (הכתובת בפועל של פרויקט ה-Pages החדש, `https://<name>.pages.dev`) חובה ב-`prepare`, ב-`cutover` וב-`verify`; ‏`NEW_API_APP`, ‏`NEW_WORKER_APP` ו-`NEW_PAGES_PROJECT` הם ברירות מחדל (`whatsnext-api`, ‏`whatsnext-worker`, ‏`whatsnext`), ואם שם של אפליקציה תפוס מריצים שוב עם `-2` ומעבירים אותם ערכים לכל הפקודות (הכי פשוט: `export` פעם אחת). ‏`FLY_ORG` (ברירת מחדל `personal`) הוא הארגון ב-Fly שבו נוצרות האפליקציות החדשות.

| פקודה | מה היא עושה | מה היא לא עושה |
| --- | --- | --- |
| `prepare` | יוצרת את שתי האפליקציות החדשות ב-Fly אם אינן קיימות, בארגון `FLY_ORG` (`fly apps create --org`), והפלט של היצירה מוצג. קוראת את הסביבה של המכונות הישנות (`fly ssh console -C printenv`), מסננת לפי הרשימה למטה, ומעבירה בצינור ל-`fly secrets import --stage` של החדשות; ל-API מוסיפה `CORS_ORIGINS` עם האתר החדש בלבד. מסרבת אם חסר שם חובה או אם ערך מכיל `"` או `\`, ומדפיסה רק את השם. דורשת שה-worker הישן רץ | לא נוגעת באפליקציות הישנות ולא ב-GitHub. הפלט של `fly` בשמירה מוסתר (שגיאה עלולה לצטט ערך) |
| `sentry` | אחרי שינוי השם ב-Sentry: פותחת את דף ה-tokens של הארגון החדש, קוראת Organization Token חדש (שמוסתר מהמקלדת, Enter מדלג, חייב להתחיל ב-`sntrys_`) ושומרת ב-`SENTRY_AUTH_TOKEN`, ומעדכנת `SENTRY_ORG` ו-`SENTRY_PROJECT_WEB`. דורשת `NEW_SENTRY_ORG` ו-`NEW_SENTRY_PROJECT_WEB`. token חדש כי אחרי שינוי slug token ישן עלול להחזיק את הישן, וההעלאה של source maps נכשלת בשקט | לא נוגעת ב-Fly. ה-DSN לא משתנה |
| `cutover` | מסרבת כשיש ריצת פריסה פעילה (ומדפיסה `gh run cancel <id>` כהוראה); בודקת שכל שמות החובה קיימים בשתי החדשות; מציגה מה יקרה ומבקשת `yes`; יוצרת deploy tokens חדשים (`-x 8760h`) ומעבירה בצינור ל-`FLY_API_TOKEN_API` ו-`FLY_API_TOKEN_WORKER`; מחליפה חמישה משתנים (`FLY_APP_API`, ‏`FLY_APP_WORKER`, ‏`CF_PAGES_PROJECT`, ‏`VITE_API_URL`, ‏`WEB_URL`); עוצרת את ה-worker הישן ומחכה עד שאין מכונה ב-`started` (עד כ-24 סבבים; אם לא נעצר, לא פורסת); מדפיסה `cutover-at` (UTC); מפעילה `deploy.yml` על `main` ומחכה לריצה **החדשה** (לפי ה-id של הריצה האחרונה לפני ההפעלה) | לא מוחקת דבר. האתר הישן וה-API הישן ממשיכים לרוץ |
| `verify` | בודקת: `/health/ready` של ה-API החדש; ‏CSP של האתר החדש כולל אותו ב-`connect-src`; ‏preflight של CORS מחזיר בדיוק את `NEW_SITE`; מכונה אחת ב-`started` בכל אחת מהחדשות ואף אחת ב-worker הישן; ה-API הישן עדיין חי והאתר הישן עדיין עונה. מדפיסה מידע (לא מכשיל) על digest של הסודות, ומפרטת את הבדיקות הידניות שנשארו. קוד יציאה שאינו 0 אם בדיקה נכשלה | לא משנה דבר |
| `rollback` | מסרבת כשיש ריצת פריסה פעילה (אחרת יישארו שני workers). אחרי `yes`: עוצרת את ה-worker החדש, **ואז** מפעילה את הישן ומחכה שיעלה, מנפיקה tokens חדשים לאפליקציות הישנות, ומחזירה את חמשת המשתנים לערכים הישנים | לא מפעילה פריסה: האתר הישן וה-API הישן לא נעצרו. הצד החדש נשאר בלי worker, ואפשר לתקן ולהריץ `cutover` שוב |

**הסודות שמועתקים (allowlist, בדיוק אלה).** ‏API: `DATABASE_URL`, ‏`SUPABASE_URL`, ‏`SENTRY_DSN`, ‏`RATE_LIMIT_IP_PER_MINUTE`, ‏`RATE_LIMIT_USER_PER_MINUTE`, ‏`RATE_LIMIT_USER_WRITES_PER_MINUTE` (חובה: `DATABASE_URL`, ‏`SUPABASE_URL`), ובנוסף `CORS_ORIGINS` שנכתב מחדש. ‏worker: `WORKER_DATABASE_URL`, ‏`SUPABASE_URL`, ‏`SUPABASE_SECRET_KEY`, ‏`ANTHROPIC_API_KEY`, ‏`VAPID_PRIVATE_KEY`, ‏`VAPID_PUBLIC_KEY`, ‏`VAPID_SUBJECT`, ‏`WORKER_HEARTBEAT_URL`, ‏`WORKER_HEARTBEAT_SECONDS`, ‏`AI_MONTHLY_ALERT_USD`, ‏`AI_PARALLEL_ANALYSES`, ‏`SENTRY_DSN` (חובה: `WORKER_DATABASE_URL`, ‏`SUPABASE_URL`, ‏`SUPABASE_SECRET_KEY`, ‏`ANTHROPIC_API_KEY`, ‏`VAPID_PRIVATE_KEY`, ‏`VAPID_PUBLIC_KEY`, ‏`VAPID_SUBJECT`). לא מועתק: מה שבא מ-`[env]` של `api/fly.*.toml` (‏`SENTRY_ENVIRONMENT`, ‏`CLIENT_IP_HEADER`, ‏`AI_MODEL_*`), ‏`SENTRY_RELEASE`, וכל `FLY_*`.

**למה מעתיקים ולא מקלידים.** סיסמת `studyflow_api` ומפתח ה-VAPID לא ידועים לאף אחד: הם נוצרו על ידי `prod-secrets.sh` ונשמרו רק ב-Fly. ובכל מקרה, החלק של המסד ב-`prod-secrets.sh` מגדיר סיסמה חדשה ל-`studyflow_api`, והיה מנתק את ה-API הישן שאנשים עדיין משתמשים בו. לכן לא מריצים אותו במהלך מעבר.

### ה-worker

הסדר: ה-worker הישן נעצר (ומאושר שנעצר) **לפני** הפריסה, כדי שלעולם לא ירוצו שניים. הסיבה: התראת ההוצאה החודשית וה-heartbeat אינם מוגנים מכפילות. התזכורות והעבודות כן מוגנות במסד. המחיר: עבודות מחכות בתור בזמן החלון, ותזכורות מגיעות עד 10 דקות באיחור.

### Push

מנויי Push קשורים למפתח ה-VAPID ולא לאתר. המפתח הועתק, ולכן המנויים הישנים המשיכו לעבוד בזמן החפיפה. מי שהשתמש באתר הישן נכנס לחדש, מתחבר שוב, מתקין מחדש ומפעיל תזכורות. אחרי תקופת ההמתנה (48 שעות אחרי `verify` ירוק ותזכורת אחת שהגיעה מהאתר החדש), ולפני מחיקת האתר הישן: באפליקציה הישנה בטלפון מכבים תזכורות ומוחקים אותה ממסך הבית, ואז ב-Supabase ← SQL Editor, עם `cutover-at`:

```sql
SELECT count(*) FROM app.push_subscriptions WHERE created_at < timestamptz '<cutover-at>';
DELETE FROM app.push_subscriptions WHERE created_at < timestamptz '<cutover-at>';
```

הראשון מראה כמה יימחקו, השני מוחק. מנוי שנוצר באתר החדש נוצר אחרי `cutover-at` ונשאר.

### rollback

עד המחיקה האתר הישן וה-API הישן לא נעצרים, ולכן `rollback` הוא בטוח: הוא מחזיר את ה-worker ואת משתני הפריסה לישן, ולא פורס. הוא גם מנפיק deploy tokens חדשים לאפליקציות הישנות, כמו בטבלה למעלה. אחרי המחיקה אין חזרה.

### הכתובות הישנות

לתיעוד; אחרי המחיקה לא קיימות: `https://studyflow-app-3qx.pages.dev`, ‏`https://studyflow-api.fly.dev`, ‏`studyflow-worker`, ארגון Sentry `studyflow-gs`. (פרויקט Pages הישן: `studyflow-app`.)

### מה נלמד במעבר

<למלא>
