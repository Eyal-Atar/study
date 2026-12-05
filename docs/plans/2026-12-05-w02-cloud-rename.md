# W02: ענן בשם WhatsNext, על הכתובות החינמיות

**מקור:** מסמך התכנון `docs/spec/2026-12-05-whatsnext-design.md`, סעיף 5.9; מפת הדרכים, שורת W02. **נשען על:** `docs/ops/production.md`, ‏`ops/prod/prod-secrets.sh`, ‏`ops/prod/heartbeats.sh`, ‏`.github/workflows/deploy.yml`.

**השער:** האתר והשרת רצים בפרויקטים החדשים (Cloudflare Pages ו-Fly), והישנים נמחקו אחרי בדיקה. ב-Supabase וב-Sentry רואים את השם WhatsNext.

**לא ב-W02:** הדומיין, דפי הפרטיות והתנאים, וכל דבר ב-Google Cloud (אימות האפליקציה, שם מסך ההסכמה). כל אלה ב-W10, לפי החלטת אייל מ-5.12. אין שינוי ב-`web/src` (‏W04 רץ במקביל ומשכתב את המסכים).

---

## איך המעבר בנוי, ולמה בסדר הזה

**מה אי אפשר לשנות ומה כן.** ב-Fly השם של אפליקציה הוא גם הכתובת שלה (`<name>.fly.dev`), וב-Cloudflare Pages השם של הפרויקט קובע את הכתובת (`<name>.pages.dev`). לשניהם אין "שינוי שם", ולכן פותחים פרויקטים חדשים. ב-Supabase שם הפרויקט הוא רק תווית: הכתובת נקבעת לפי ה-ref (‏`welolpmeasambuexgnxv`), שלא משתנה. לכן ב-Supabase משנים רק את השם, והמסד, המשתמשים והנתונים נשארים בדיוק כמו שהם. ב-Sentry ה-DSN בנוי ממספרים (מספר הארגון ומספר הפרויקט), לא מהשמות, ולכן אפשר לשנות שם ו-slug בלי לשבור את שליחת השגיאות.

**שני צדדים על מסד אחד.** במשך כמה ימים רצים יחד:

```
   האתר הישן  studyflow-app-3qx.pages.dev ──► ה-API הישן  studyflow-api.fly.dev ──┐
                                                                                  ├──► אותו Supabase (מסד, Auth, Storage)
   האתר החדש  <whatsnext>.pages.dev       ──► ה-API החדש  whatsnext-api.fly.dev ──┘
                                                         worker אחד בלבד: קודם הישן, אחר כך החדש
```

כל אתר מכיר רק את ה-API שלו, כי `VITE_API_URL` נאפה לתוך ה-bundle בזמן ה-build. לכן האתר הישן ממשיך לעבוד בלי שינוי עד שמוחקים אותו, ומי שמשתמש בו היום לא נשבר. ה-API החדש צריך ב-`CORS_ORIGINS` רק את האתר החדש. ה-CSP נבנה מתוך `VITE_API_URL` ב-`web/src/pwa/headers.ts` בכל build, ולכן החלפת המשתנה ב-GitHub מספיקה, בלי שינוי קוד ב-web.

**הסודות עוברים מהמכונה הישנה ישר לאפליקציה החדשה.** את רוב הסודות אי אפשר להקליד מחדש: הסיסמה של `studyflow_api` נוצרה בסקריפט ואף אחד לא ראה אותה, וגם המפתח הפרטי של VAPID. ‏Fly לא מציג ערך של סוד. אבל הסודות יושבים כמשתני סביבה במכונה שרצה, ולכן הסקריפט החדש מריץ `fly ssh console -C printenv` על המכונה הישנה, מסנן רק את השמות שברשימה, ומעביר את השורות בצינור ישר ל-`fly secrets import` של האפליקציה החדשה. אף ערך לא מגיע למסך, לקובץ או לשורת פקודה. **אסור להשתמש כאן בחלק המסד של `prod-secrets.sh`:** הוא מגדיר סיסמה חדשה ל-`studyflow_api` (‏`ALTER ROLE`), וזה מנתק מיד את ה-API הישן, כלומר את האתר שאנשים משתמשים בו.

**ה-worker: אף פעם לא שניים.** ה-worker לא מקבל HTTP, הוא רק מושך עבודות מהמסד ושולח תזכורות. התזכורות ותור העבודות כבר מוגנים מכפילות במסד (`FOR UPDATE SKIP LOCKED` ו-`notified_at IS NULL`), אבל לא הכול: התראת ההוצאה החודשית זוכרת "כבר התרעתי היום" בזיכרון של התהליך (`api/app/jobs/ops.py`, ‏`_last_alert_day`), כך ששני workers ישלחו שתי התראות, ו-heartbeat משותף יסתיר worker אחד מת. לכן **הסדר: קודם עוצרים את הישן (`fly scale count worker=0`), ורק אז פורסים את החדש.** המחיר הוא כמה דקות בלי worker: עבודות מחכות בתור (`app.jobs`) ולא הולכות לאיבוד, ותזכורת שהגיע זמנה נשלחת באיחור עד `PUSH_GRACE_MINUTES` (‏10 דקות). ההפך (חדש קודם) היה נותן חפיפה בלי תמורה.

**Push: המנויים לא קשורים לאתר אלא למפתח.** מנוי Push נוצר ב-service worker של origin מסוים, אבל מי ששולח הוא ה-worker, עם מפתח ה-VAPID. כל עוד המפתח זהה (הסקריפט מעתיק אותו), המנויים הקיימים ממשיכים לקבל תזכורות גם מה-worker החדש. ההתראה מוצגת על ידי האפליקציה הישנה, ולחיצה עליה פותחת את האתר הישן (`web/src/sw.ts` בונה את היעד מ-`self.location.origin`). זה בסדר בזמן החפיפה, אבל אחרי שמוחקים את האתר הישן זה הופך לבעיה: ה-service worker הישן נשאר בטלפון, ממשיך להציג התראות, ולחיצה מובילה לדף שגיאה. ומי שהפעיל תזכורות גם באתר החדש יקבל כל תזכורת פעמיים. לכן לפני המחיקה מנקים את המנויים מהאתר הישן (צעד 14 לאייל). מי שמשתמש היום צריך להיכנס לאתר החדש, להתחבר שוב עם Google (ה-session וה-localStorage שייכים ל-origin), להתקין מחדש את האפליקציה בטלפון ולהפעיל תזכורות. השפה חוזרת לבד מ-`profiles.locale`.

**מה הסקריפט עושה ומה אייל עושה.** סוכן לא פותח חשבון, לא יוצר פרויקט ולא מקליד סוד. המפתחים כותבים סקריפט אחד, `ops/prod/w02-move.sh`, עם חמש פקודות שאייל מריץ בטרמינל שלו לפי הסדר: `prepare` (בונה את הצד החדש בלי לגעת בישן), ‏`sentry` (מעדכן את GitHub אחרי שינוי השם ב-Sentry), ‏`cutover` (מעביר את GitHub לצד החדש, עוצר את ה-worker הישן ומפעיל פריסה), ‏`verify` (בודק), ו-`rollback` (מחזיר אם משהו נכשל). המחיקה של הישנים היא צעד ידני אחרון של אייל, אחרי ימים של בדיקה.

**איך חוזרים אחורה.** עד המחיקה הישנים חיים: האתר הישן וה-API הישן לא נעצרים אף פעם, ורק ה-worker הישן ב-0. ‏`rollback` עוצר את ה-worker החדש, מחזיר את הישן ל-1, ומחזיר את המשתנים וה-tokens ב-GitHub לאפליקציות הישנות.

---

## Global Constraints

- **סוכן לא מקליד סוד, לא פותח חשבון, לא יוצר פרויקט ולא מריץ את הסקריפטים של `ops/prod/`.** כל `fly apps create`, ‏`fly secrets *`, ‏`fly tokens create`, ‏`gh secret set`, ‏`gh variable set`, יצירת פרויקט Pages ושינוי בדף של שירות נעשים על ידי אייל, בטרמינל שלו או בדפדפן. המפתחים כותבים רק קוד, סקריפטים, בדיקות ומסמכים.
- **אף ערך סודי לא נכתב לקובץ, למסך, להיסטוריה או לשורת פקודה.** ערך עובר רק ב-stdin (צינור) או במשתנה סביבה של פקודה אחת. אין ערך סודי בריפו, בתוכנית, ב-runbook או בפלט של הבדיקות. בבדיקות משתמשים בערכים מזויפים שמסומנים כך (`FAKE-...`).
- **לא נוגעים ב-`web/src`.** אין צורך בשינוי שם: ה-CSP נבנה מ-`VITE_API_URL`, וה-redirect של Google מ-`window.location.origin`. גם `web/src/pwa/headers.test.ts` עם `https://studyflow-api.fly.dev` נשאר (נתון בדיקה).
- **שמות פנימיים נשארים:** תיקיית הריפו `studyflow`, תפקיד המסד `studyflow_api`, ‏`STUDYFLOW_ENV`, שמות החבילות (`studyflow-api` ב-`api/pyproject.toml`, ‏`studyflow-web` ב-`web/package.json`), ה-tag של ה-image ב-`.github/workflows/api.yml`, ומפתחות ה-localStorage.
- **השמות החדשים (ברירת מחדל):**
  - אפליקציית ה-API ב-Fly: `whatsnext-api` → ‏`https://whatsnext-api.fly.dev`
  - אפליקציית ה-worker ב-Fly: `whatsnext-worker`
  - פרויקט Pages: `whatsnext`. שם הפרויקט שייך לחשבון, אבל ה-subdomain גלובלי: אם `whatsnext.pages.dev` תפוס, Cloudflare נותן כתובת עם סיומת אקראית (כמו `whatsnext-abc.pages.dev`), והכתובת **בפועל** היא מה שנכנס ל-`WEB_URL`, ל-`CORS_ORIGINS`, ל-Supabase ול-runbook.
  - אם שם של אפליקציית Fly תפוס, מריצים שוב עם `NEW_API_APP=whatsnext-api-<n>` או `NEW_WORKER_APP=whatsnext-worker-<n>`.
  - Supabase: שם התצוגה `whatsnext-prod` (ה-ref, הכתובת וה-pooler לא משתנים).
  - Sentry (לפי שאלה 1): ארגון `whatsnext` (או `whatsnext-<n>` אם תפוס), פרויקטים `whatsnext-api` ו-`whatsnext-web`.
- **השמות הישנים (קבועים בסקריפט, מזהים ולא סודות):** ‏`studyflow-api`, ‏`studyflow-worker`, ‏`https://studyflow-app-3qx.pages.dev`, פרויקט Pages `studyflow-app`, ארגון Sentry `studyflow-gs`.
- **רשימת הסודות שמועתקים (allowlist, בדיוק אלה):**
  - API: `DATABASE_URL`, ‏`SUPABASE_URL`, ‏`SENTRY_DSN`, ‏`RATE_LIMIT_IP_PER_MINUTE`, ‏`RATE_LIMIT_USER_PER_MINUTE`, ‏`RATE_LIMIT_USER_WRITES_PER_MINUTE`. חובה: `DATABASE_URL`, ‏`SUPABASE_URL`. בנוסף הסקריפט כותב `CORS_ORIGINS='["<NEW_SITE>"]'`.
  - worker: `WORKER_DATABASE_URL`, ‏`SUPABASE_URL`, ‏`SUPABASE_SECRET_KEY`, ‏`ANTHROPIC_API_KEY`, ‏`VAPID_PRIVATE_KEY`, ‏`VAPID_PUBLIC_KEY`, ‏`VAPID_SUBJECT`, ‏`WORKER_HEARTBEAT_URL`, ‏`WORKER_HEARTBEAT_SECONDS`, ‏`AI_MONTHLY_ALERT_USD`, ‏`AI_PARALLEL_ANALYSES`, ‏`SENTRY_DSN`. חובה: `WORKER_DATABASE_URL`, ‏`SUPABASE_URL`, ‏`SUPABASE_SECRET_KEY`, ‏`ANTHROPIC_API_KEY`, ‏`VAPID_PRIVATE_KEY`, ‏`VAPID_PUBLIC_KEY`, ‏`VAPID_SUBJECT`.
  - לא מועתקים: מה שבא מ-`[env]` של `api/fly.*.toml` (`SENTRY_ENVIRONMENT`, ‏`CLIENT_IP_HEADER`, ‏`AI_MODEL_*`), ‏`SENTRY_RELEASE` (מה-Dockerfile), וכל `FLY_*`, ‏`PATH`, ‏`HOME` וכו'.
- **סדר ה-worker:** `fly scale count worker=0 --app studyflow-worker --yes` **לפני** `gh workflow run deploy.yml`. שם ה-process group (`worker=`) חובה (סעיף 1 ב-runbook).
- **משתני GitHub שמשתנים ב-`cutover`:** `FLY_APP_API`, ‏`FLY_APP_WORKER`, ‏`CF_PAGES_PROJECT`, ‏`VITE_API_URL` (`https://<NEW_API_APP>.fly.dev`), ‏`WEB_URL` (`<NEW_SITE>`). ‏secrets: `FLY_API_TOKEN_API`, ‏`FLY_API_TOKEN_WORKER` (deploy tokens חדשים, `-x 8760h`). ב-`sentry`: המשתנים `SENTRY_ORG`, ‏`SENTRY_PROJECT_WEB` וה-secret `SENTRY_AUTH_TOKEN`. לא משתנים: `VITE_SENTRY_DSN`, ‏`VITE_SUPABASE_URL`, ‏`VITE_SUPABASE_PUBLISHABLE_KEY`, ‏`VITE_VAPID_PUBLIC_KEY`, ‏`CLOUDFLARE_ACCOUNT_ID`, ‏`CLOUDFLARE_API_TOKEN` (הרשאת Pages לכל החשבון), ‏`PROD_MIGRATION_DATABASE_URL`, ‏`BACKUP_*`.
- **שפת הסקריפטים:** הסקריפט החדש ב-bash שעובד עם `/bin/bash` 3.2 של macOS (בלי associative arrays, בלי `mapfile`, בלי `${x,,}`), כדי ש-shellcheck יוכל לבדוק אותו (shellcheck לא תומך ב-zsh). שני הסקריפטים הקיימים נשארים zsh, ונבדקים ב-`zsh -n`. הודעות למשתמש בעברית, כמו בסקריפטים הקיימים; הערות בקוד באנגלית.
- **בלי תוספות:** אין דומיין, אין דפי פרטיות, אין Google Cloud, אין שינוי ב-`deploy.yml` או ב-`api/fly.*.toml` (הם כבר מקבלים את השמות ממשתנים).
- **כל המשימות בענף `w02`, ב-worktree `/Users/eyalatar/studyflow-manager/worktrees/w02`.** בלי commit של המפתח מעבר למה שהמנהל מבקש.

---

## סדר המשימות ותלויות

Task 1 ← Task 2 ← Task 3 ← Task 4 ← **צעדים 0–13 של אייל** ← Task 5 ← צעדים 14–16 של אייל.

משימות 1–4 הן קוד ומסמכים בלבד ולא משנות שום דבר בענן, ולכן **מומלץ למזג אותן ל-`main` לפני הצעדים של אייל**, כדי שהוא מריץ את הסקריפט מ-`~/studyflow`. ‏Task 5 ממלא את הכתובות בפועל אחרי שהמעבר נעשה, ואחריו W02 נסגר (אחרי המחיקה).

---

### Task 1: הסקריפט `w02-move.sh`, הבדיקות שלו והפקודה `prepare`

**מודל: `opus`.** טיפול בסודות דרך צינורות, סינון מדויק ובדיקות עם כלים מזויפים: טעות קטנה כאן מדליפה סוד או מנתקת את הייצור.

**קבצים:** חדש `ops/prod/w02-move.sh` (‏executable), חדש `ops/prod/test_w02_move.sh` (‏executable).

**ההקשר.** אייל יריץ את הסקריפט בטרמינל שלו. ‏Fly לא מציג ערכי סודות, אבל הם משתני סביבה במכונה שרצה, ולכן מעתיקים אותם מהמכונה הישנה לאפליקציה החדשה בצינור. קרא את `ops/prod/prod-secrets.sh` לסגנון (פונקציות `ok`/`bad`/`step`, הודעות בעברית) ואת `ops/backup/test_restore_check.sh` לסגנון הבדיקה (`check name expected actual`, ‏`fail=1`, יציאה עם `$fail`).

**הבדיקה קודם** (`ops/prod/test_w02_move.sh`, bash, ‏`set -euo pipefail`). היא יוצרת תיקייה זמנית (`mktemp -d`, נמחקת ב-`trap`) עם stubs בשם `fly`, ‏`gh`, ‏`curl` ו-`open` (‏`python3` הוא האמיתי), ושמה אותה בראש `PATH`. כל stub כותב את ה-argv שלו כשורה לקובץ `calls.log`, ואת ה-stdin שלו (כשיש) לקובץ `stdin.<n>.log`. ההתנהגות של ה-stubs נקבעת במשתני סביבה של הבדיקה:

- `fly ssh console -a studyflow-api -q -C printenv` מדפיס env מזויף עם `\r` בסוף שורה אחת, שכולל: `DATABASE_URL=postgresql://studyflow_api.ref:FAKE-DBPW@host:5432/postgres`, ‏`SUPABASE_URL=https://ref.supabase.co`, ‏`SENTRY_DSN=https://FAKE-DSN@o1.ingest.de.sentry.io/2`, ‏`CORS_ORIGINS=["https://old.example"]`, ‏`SENTRY_ENVIRONMENT=production`, ‏`SENTRY_RELEASE=abc`, ‏`CLIENT_IP_HEADER=Fly-Client-IP`, ‏`FLY_ALLOC_ID=x`, ‏`PATH=/usr/bin`, ‏`HOME=/home/app`.
- `fly ssh console -a studyflow-worker ...` מדפיס env מזויף עם כל שבעת שמות החובה של ה-worker (ערכים `FAKE-...`), ‏`WORKER_HEARTBEAT_URL=https://uptime.betterstack.com/api/v1/heartbeat/FAKE-HB`, ‏`AI_MODEL_ANALYSIS=claude-sonnet-5-5`, ‏`FLY_REGION=lhr`.
- `fly apps list --json` מחזיר JSON עם או בלי האפליקציות החדשות (לפי משתנה).
- `fly status -a studyflow-worker --json` מחזיר מכונה ב-`started` או בלי מכונות (לפי משתנה).

המקרים (כל אחד `check` נפרד):

1. `bash -n ops/prod/w02-move.sh` עובר, ו-`shellcheck -s bash ops/prod/w02-move.sh ops/prod/test_w02_move.sh` בלי ממצאים (אם `shellcheck` לא מותקן: `skip` מודפס, לא כישלון).
2. `prepare` בלי `NEW_SITE`: יוצא בקוד שאינו 0, ולא נרשמה אף קריאה ל-`fly secrets`.
3. `prepare` עם `NEW_SITE=https://evil.example.com` או `NEW_SITE=http://whatsnext.pages.dev` או עם `/` בסוף: יוצא בקוד שאינו 0. התבנית המותרת: `^https://[a-z0-9-]+\.pages\.dev$`.
4. `prepare` תקין (`NEW_SITE=https://whatsnext-x1.pages.dev`), כשהאפליקציות החדשות לא קיימות: נרשמו `fly apps create whatsnext-api` ו-`fly apps create whatsnext-worker`; כשהן קיימות: אין `apps create`.
5. ה-stdin של `fly secrets import --stage -a whatsnext-api` מכיל **בדיוק** את השורות `DATABASE_URL="..."`, ‏`SUPABASE_URL="..."`, ‏`SENTRY_DSN="..."`, ‏`CORS_ORIGINS='["https://whatsnext-x1.pages.dev"]'`, בלי `\r`, ובלי `SENTRY_ENVIRONMENT`, ‏`SENTRY_RELEASE`, ‏`CLIENT_IP_HEADER`, ‏`FLY_*`, ‏`PATH`, ‏`HOME`, ובלי ה-`CORS_ORIGINS` הישן.
6. ה-stdin של `fly secrets import --stage -a whatsnext-worker` מכיל את שמות ה-worker מהרשימה בלבד (כולל `WORKER_HEARTBEAT_URL`), בלי `AI_MODEL_ANALYSIS` ובלי `FLY_REGION`.
7. **אף ערך מזויף לא מופיע ב-argv:** `grep -c FAKE- calls.log` שווה 0. ואף ערך מזויף לא מופיע ב-stdout או ב-stderr של הסקריפט (לוכדים אותם לקובץ ובודקים).
8. כשבפלט של ה-worker חסר `ANTHROPIC_API_KEY`: הסקריפט יוצא בקוד שאינו 0, מדפיס את **השם** החסר (לא ערכים), ולא קרא ל-`fly secrets import` של ה-worker.
9. כשערך מכיל `"` או `\`: הסקריפט מסרב לאותה אפליקציה ומדפיס את שם המשתנה בלבד.
10. כשה-worker הישן בלי מכונה ב-`started`: `prepare` עוצר לפני ההעתקה של ה-worker, ומדפיס את הפקודה `fly scale count worker=1 --app studyflow-worker` כהוראה (לא מריץ אותה).
11. `prepare` לא קורא אף פעם ל-`gh secret set`, ‏`gh variable set`, ‏`fly scale` או `gh workflow run` (‏prepare לא נוגע בצד הישן ולא ב-GitHub).
12. סריקת סודות על כל `ops/prod/*.sh` (פונקציה בבדיקה, Task 3 יוסיף לה את שני הסקריפטים הקיימים, היא כבר רצה על הכול בגלל ה-glob): אין התאמה לאף אחת מהתבניות `sb_secret_[A-Za-z0-9]`, ‏`sk-ant-[A-Za-z0-9]`, ‏`sntrys_[A-Za-z0-9]`, ‏`AGE-SECRET-KEY-`, ‏`-----BEGIN`, ‏`FlyV1 `, ‏`fm2_`, ‏`betterstack\.com/api/v1/heartbeat/[A-Za-z0-9]`, ו-`postgres(ql)?://[^ ]*:[^$@<{ ]+@` (סיסמה מילולית בכתובת; `$API_PW` מותר כי הוא מתחיל ב-`$`). קבצי הבדיקה עצמם (`test_*.sh`) מוחרגים מהסריקה, כי הם מכילים את התבניות.

הרצה: `ops/prod/test_w02_move.sh`. היא נכשלת לפני שהסקריפט קיים.

**המימוש** (`ops/prod/w02-move.sh`, ‏`#!/usr/bin/env bash`, ‏`set -euo pipefail`):

- כותרת בהערה, באותו סגנון של `prod-secrets.sh`: אזהרה שרץ רק בטרמינל של אייל ואף פעם לא מסוכן; מה הוא עושה; הפקודות והסדר (`prepare`, ‏`sentry`, ‏`cutover`, ‏`verify`, ‏`rollback`); המשתנים (`NEW_SITE` חובה ל-`prepare`, ‏`cutover` ו-`verify`; ‏`NEW_API_APP` ברירת מחדל `whatsnext-api`; ‏`NEW_WORKER_APP` ברירת מחדל `whatsnext-worker`; ‏`NEW_PAGES_PROJECT` ברירת מחדל `whatsnext`); ושימוש: `NEW_SITE=https://whatsnext.pages.dev ops/prod/w02-move.sh prepare`.
- `ROOT="$(cd "$(dirname "$0")/../.." && pwd)"` ו-`cd "$ROOT"` (לא `~/studyflow`, כדי שירוץ גם מ-worktree).
- קבועים: `OLD_API_APP=studyflow-api`, ‏`OLD_WORKER_APP=studyflow-worker`, ‏`OLD_SITE=https://studyflow-app-3qx.pages.dev`, ‏`OLD_PAGES_PROJECT=studyflow-app`; רשימות `API_KEYS`, ‏`API_REQUIRED`, ‏`WORKER_KEYS`, ‏`WORKER_REQUIRED` בדיוק כמו ב-Global Constraints; ‏`SLEEP="${W02_SLEEP:-5}"` (הבדיקה שמה 0).
- `fetch_env <old-app> <keys...>`: ‏`fly ssh console -a "$1" -q -C printenv | tr -d '\r' | grep -E "^(${keys joined by |})="`. הפלט נשמר במשתנה מקומי בלבד, ומתבטל (`unset`) מיד אחרי השימוש. בודקים בו רק **שמות** (`cut -d= -f1`): חסר שם חובה ← `bad` עם השם ויציאה. ערך עם `"` או `\` ← `bad` עם השם ויציאה.
- `to_import`: הופך כל `NAME=VALUE` ל-`NAME="VALUE"` (‏`sed 's/^\([A-Z_]*\)=\(.*\)$/\1="\2"/'`), ונשלח ב-`printf '%s\n'` לצינור של `fly secrets import --stage -a <new-app>`.
- `prepare`:
  1. `require_site` (התבנית מ-Global Constraints), ‏`fly auth whoami` ו-`gh auth status` מצליחים.
  2. לכל אפליקציה חדשה: אם לא מופיעה ב-`fly apps list --json`, ‏`fly apps create <name>`. כשל ← `bad` עם ההוראה להריץ שוב עם `NEW_API_APP=...-2` (או worker) ויציאה.
  3. ה-API: `fetch_env "$OLD_API_APP" API_KEYS`, מוסיפים `CORS_ORIGINS='["'"$NEW_SITE"'"]'`, ושולחים ל-`fly secrets import --stage -a "$NEW_API_APP"`.
  4. ה-worker: קודם בודקים ב-`fly status -a "$OLD_WORKER_APP" --json` שיש מכונה ב-`started`; אם לא, מדפיסים את ההוראה מהמקרה 10 ויוצאים. אחר כך `fetch_env "$OLD_WORKER_APP" WORKER_KEYS` ושולחים ל-`fly secrets import --stage -a "$NEW_WORKER_APP"`.
  5. סיכום: שמות הסודות בכל אפליקציה חדשה (שמות בלבד, כמו הסיכום ב-`prod-secrets.sh`), ושורה: "השלב הבא: `ops/prod/w02-move.sh cutover`".
- שאר הפקודות (`sentry`, ‏`cutover`, ‏`verify`, ‏`rollback`) קיימות ב-`case` ומדפיסות "לא ממומש עדיין" עם יציאה 2 (‏Task 2 ממלא אותן). פקודה לא מוכרת או בלי פקודה ← הדפסת שימוש ויציאה 2.

**מוכן כש:** `ops/prod/test_w02_move.sh` ירוק (כל ה-`ok`), ‏`shellcheck -s bash` נקי על שני הקבצים, ‏`git grep -n FAKE- -- ops/prod/w02-move.sh` ריק.

---

### Task 2: הפקודות `sentry`, ‏`cutover`, ‏`verify` ו-`rollback`

**מודל: `opus`.** הסדר של ה-worker, ההחלפה ב-GitHub וה-rollback הם הנקודות שבהן טעות משאירה שני workers או אתר בלי שרת.

**תלוי ב:** Task 1. **קבצים:** `ops/prod/w02-move.sh`, ‏`ops/prod/test_w02_move.sh`.

**ההקשר.** `prepare` כבר בנה את הצד החדש. עכשיו: (א) לעדכן את GitHub אחרי שאייל משנה שם ב-Sentry, (ב) להעביר את הפריסה לצד החדש, לעצור את ה-worker הישן ולפרוס, (ג) לבדוק, (ד) לחזור אחורה אם צריך. ‏`deploy.yml` קורא את שמות האפליקציות, הפרויקט והכתובות ממשתני GitHub, ולכן החלפת המשתנים היא כל ההחלפה של הפריסה.

**הבדיקות קודם** (מוסיפים ל-`ops/prod/test_w02_move.sh`, עם אותם stubs; ה-stub של `gh run list` מחזיר `[{"databaseId":123}]`, ושל `curl` מחזיר לפי משתנים: קוד 200 ל-`/health/ready`, ו-headers עם או בלי CSP ו-`access-control-allow-origin`):

1. `cutover` כשהתשובה לאישור היא לא `yes` (stdin `no`): יציאה בקוד שאינו 0, ואין `fly scale`, ‏`gh variable set`, ‏`gh secret set` או `gh workflow run` ב-`calls.log`.
2. `cutover` כשחסר שם חובה ב-`fly secrets list -a whatsnext-worker --json`: יציאה לפני האישור.
3. `cutover` תקין (stdin `yes`): ב-`calls.log`, **לפי הסדר**: `gh secret set FLY_API_TOKEN_API`, ‏`gh secret set FLY_API_TOKEN_WORKER`, חמשת ה-`gh variable set` עם הערכים `FLY_APP_API=whatsnext-api`, ‏`FLY_APP_WORKER=whatsnext-worker`, ‏`CF_PAGES_PROJECT=whatsnext`, ‏`VITE_API_URL=https://whatsnext-api.fly.dev`, ‏`WEB_URL=https://whatsnext-x1.pages.dev`; אחר כך `fly scale count worker=0 --app studyflow-worker --yes`; ורק אחריו `gh workflow run deploy.yml --ref main -f target=all`. (בדיקת הסדר: מספר השורה של `scale` קטן ממספר השורה של `workflow run`.)
4. ה-tokens עוברים בצינור: `fly tokens create deploy -a whatsnext-api ...` ו-`gh secret set FLY_API_TOKEN_API` בלי ערך ב-argv (‏ה-stub של `fly tokens create` מדפיס `FAKE-TOKEN`; ‏`grep -c FAKE- calls.log` = 0, וה-stdin של `gh secret set` הוא `FAKE-TOKEN`).
5. `cutover` מדפיס שורה `cutover-at: <זמן UTC בפורמט ISO 8601, כמו 2026-12-06T10:15:00Z>` אחרי שה-worker הישן נעצר.
6. `sentry` עם `NEW_SENTRY_ORG=whatsnext NEW_SENTRY_PROJECT_WEB=whatsnext-web` ו-stdin עם `sntrys_FAKE-x`: ‏`gh variable set SENTRY_ORG`, ‏`gh variable set SENTRY_PROJECT_WEB`, ו-`gh secret set SENTRY_AUTH_TOKEN` עם הערך ב-stdin בלבד. עם token שלא מתחיל ב-`sntrys_`: אין `gh secret set`, והודעת דילוג. בלי `NEW_SENTRY_ORG`: יציאה 2 לפני כל קריאה.
7. `verify` כש-curl מחזיר הכול תקין: יציאה 0 ושורת `ok` לכל בדיקה. כשה-CSP לא מכיל `https://whatsnext-api.fly.dev`: יציאה שאינה 0, והבדיקה הזאת מסומנת `✗`. כש-`access-control-allow-origin` לא שווה ל-`NEW_SITE`: יציאה שאינה 0.
8. `rollback` עם stdin `yes`: לפי הסדר `fly scale count worker=0 --app whatsnext-worker --yes`, ואחריו `fly scale count worker=1 --app studyflow-worker --yes`; חמשת המשתנים חוזרים ל-`studyflow-api`, ‏`studyflow-worker`, ‏`studyflow-app`, ‏`https://studyflow-api.fly.dev`, ‏`https://studyflow-app-3qx.pages.dev`; שני tokens חדשים לאפליקציות הישנות בצינור. בלי `yes`: כלום.
9. אף אחת מהפקודות לא קוראת ל-`fly apps destroy` או ל-`wrangler`/`pages project delete` (`grep -c 'destroy\|delete' calls.log` = 0).

**המימוש:**

- `sentry`: דורש `NEW_SENTRY_ORG` ו-`NEW_SENTRY_PROJECT_WEB` (תבנית `^[a-z0-9-]+$`). פותח `https://$NEW_SENTRY_ORG.sentry.io/settings/auth-tokens/` ב-`open`, קורא token ב-`read -rs` (‏Enter = לדלג), בודק שמתחיל ב-`sntrys_`, ושולח `printf '%s' "$v" | gh secret set SENTRY_AUTH_TOKEN`. אחר כך `gh variable set SENTRY_ORG -b "$NEW_SENTRY_ORG"` ו-`gh variable set SENTRY_PROJECT_WEB -b "$NEW_SENTRY_PROJECT_WEB"`. הסבר בהערה: אחרי שינוי slug בארגון, token ישן עלול להחזיק את ה-slug הישן, וה-upload של source maps נכשל בשקט (לא מכשיל את ה-build), ולכן token חדש.
- `cutover`:
  1. `require_site`. בודק ב-`fly secrets list -a <new> --json` ששמות החובה (ו-`CORS_ORIGINS` ב-API) קיימים בשתי האפליקציות החדשות; חסר ← יציאה עם השם.
  2. מדפיס את מה שיקרה (שינוי חמשת המשתנים ושני ה-tokens, עצירת `studyflow-worker`, פריסה של `main`), ומבקש `yes` (‏`read -r`).
  3. tokens: לכל זוג (`$NEW_API_APP` ↔ `FLY_API_TOKEN_API`, ‏`$NEW_WORKER_APP` ↔ `FLY_API_TOKEN_WORKER`): ‏`fly tokens create deploy -a <app> -n "github-actions-<app>" -x 8760h | gh secret set <name>`.
  4. המשתנים: חמשת `gh variable set` מ-Global Constraints.
  5. `fly scale count worker=0 --app "$OLD_WORKER_APP" --yes`, ואז לולאה (עד 24 פעמים, ‏`sleep "$SLEEP"`) עד ש-`fly status -a "$OLD_WORKER_APP" --json` בלי מכונה ב-`started`. לא נעצר ← `bad` ויציאה **לפני** הפריסה.
  6. `print cutover-at: $(date -u +%Y-%m-%dT%H:%M:%SZ)`, עם הסבר בשורה הבאה: "שמור את הזמן הזה: הוא נדרש לניקוי המנויים הישנים (צעד 14)".
  7. `gh workflow run deploy.yml --ref main -f target=all`, ‏`sleep "$SLEEP"`, ‏`id=$(gh run list --workflow deploy.yml -L 1 --json databaseId -q '.[0].databaseId')`, ‏`gh run watch "$id" --exit-status`. כשל ← `bad` עם הפניה ל-`rollback`.
- `verify` (כל בדיקה מודפסת `✓`/`✗`, והקוד בסוף שאינו 0 אם אחת נכשלה):
  1. `curl -fsS --retry 3 https://$NEW_API_APP.fly.dev/health/ready`.
  2. `curl -fsSI "$NEW_SITE"`: יש `content-security-policy`, וה-`connect-src` שלו מכיל `https://$NEW_API_APP.fly.dev`.
  3. preflight: `curl -sS -o /dev/null -D - -X OPTIONS -H "Origin: $NEW_SITE" -H "Access-Control-Request-Method: GET" https://$NEW_API_APP.fly.dev/me`: ה-header `access-control-allow-origin` שווה בדיוק ל-`$NEW_SITE`.
  4. `fly status -a "$NEW_API_APP" --json`: מכונה אחת בדיוק ב-`started`. ‏`fly status -a "$NEW_WORKER_APP" --json`: מכונה אחת ב-`started`. ‏`fly status -a "$OLD_WORKER_APP" --json`: אין מכונה ב-`started`.
  5. האתר הישן עדיין חי: `curl -fsS https://$OLD_API_APP.fly.dev/health/ready` (עד המחיקה).
  6. מידע בלבד (לא מכשיל): לכל שם שהועתק, האם ה-digest ב-`fly secrets list --json` זהה בין הישנה לחדשה ("זהה" / "שונה"). שורת הסבר: אם כולם "שונה", כנראה Fly מחשב digest לכל אפליקציה בנפרד, והבדיקות 1 ו-4 הן הקובעות.
  7. בסוף מדפיס את הבדיקות הידניות שנשארו: כניסה עם Google באתר החדש, קונסול בלי שגיאת CSP, התקנה בטלפון, הפעלת תזכורות וקבלת תזכורת אחת.
- `rollback`: אישור `yes`; ‏`fly scale count worker=0 --app "$NEW_WORKER_APP" --yes`, ואז `fly scale count worker=1 --app "$OLD_WORKER_APP" --yes` (בסדר הזה, כדי שאף פעם לא ירוצו שניים); חמשת המשתנים חוזרים לערכים הישנים מ-Global Constraints; tokens חדשים לשתי האפליקציות הישנות בצינור (`fly tokens create deploy -a studyflow-api ...`). לא מפעיל פריסה: האתר הישן לא נעצר אף פעם, וה-API הישן עדיין רץ. הודעה בסוף: "האתר הישן לא הושפע. הצד החדש נשאר בלי worker, ואפשר לתקן ולהריץ `cutover` שוב".

**מוכן כש:** `ops/prod/test_w02_move.sh` ירוק עם כל המקרים של Task 1 ו-Task 2, ‏`shellcheck -s bash` נקי, וקריאה ל-`ops/prod/w02-move.sh` בלי פקודה מדפיסה את חמש הפקודות.

---

### Task 3: ‏`prod-secrets.sh` ו-`heartbeats.sh` קוראים את השמות מ-GitHub

**מודל: `sonnet`.** החלפה של קבועים בקריאה ל-`gh variable get` ותיקון טקסטים, בלי לוגיקה חדשה.

**תלוי ב:** Task 1 (סריקת הסודות בבדיקה). **קבצים:** `ops/prod/prod-secrets.sh`, ‏`ops/prod/heartbeats.sh`, ‏`ops/prod/test_w02_move.sh`.

**ההקשר.** שני הסקריפטים האלה הזינו את הסודות ב-S21, והם הדרך להחליף סוד בעתיד (runbook, סעיף 5). היום שמות האפליקציות, האתר וארגון Sentry כתובים בהם כקבועים, ואחרי המעבר הם יפנו לאפליקציות שנמחקו. כדי שזה לא יקרה שוב, המקור היחיד לשמות יהיה משתני GitHub, שאותם `deploy.yml` כבר קורא.

**הבדיקות קודם** (ב-`ops/prod/test_w02_move.sh`):

1. `zsh -n ops/prod/prod-secrets.sh` ו-`zsh -n ops/prod/heartbeats.sh` עוברים.
2. `grep -nE 'studyflow-api|studyflow-worker|studyflow-app-3qx|studyflow-gs' ops/prod/prod-secrets.sh ops/prod/heartbeats.sh` ריק. (‏`studyflow_api`, תפקיד המסד, נשאר ולא נבדק.)
3. סריקת הסודות מ-Task 1 עוברת על שני הקבצים (היא כבר רצה על `ops/prod/*.sh`).

**השינויים:**

- `prod-secrets.sh`:
  - במקום `API_APP=studyflow-api`, ‏`WORKER_APP=studyflow-worker`, ‏`SITE=...`: ‏`API_APP=$(gh variable get FLY_APP_API)`, ‏`WORKER_APP=$(gh variable get FLY_APP_WORKER)`, ‏`SITE=$(gh variable get WEB_URL)`, ‏`SENTRY_ORG=$(gh variable get SENTRY_ORG)`. אם אחד מהם ריק: הודעה ויציאה 1 לפני כל צעד.
  - `cd ~/studyflow` מוחלף ב-`cd "${0:A:h}/../.."` (‏zsh: התיקייה של הסקריפט), כדי שירוץ גם מ-worktree.
  - הכותרת: "the production secrets of WhatsNext (first stored for StudyFlow on 2-3.12.2026)"; השורה על ה-REF והשמות: ה-REF וה-POOLER הם המזהים של פרויקט ה-Supabase (לא סודות), ושמות האפליקציות והאתר נקראים ממשתני GitHub.
  - **אזהרה חדשה בכותרת ובהודעה של צעד 1:** "צעד המסד מגדיר סיסמה חדשה ל-studyflow_api. כל אפליקציית API אחרת שעדיין רצה עם הסיסמה הישנה מתנתקת מיד. לא מריצים אותו כשיש שני API (למשל בזמן מעבר)".
  - הטקסטים: `"סיסמת המסד (postgres) של פרויקט ה-Supabase"` (בלי `studyflow-prod`); ‏`"Anthropic: מפתח חדש בשם whatsnext-production (sk-ant-...)"`.
  - Sentry: ה-DSN נפתח ב-`https://$SENTRY_ORG.sentry.io/settings/projects/` עם הטקסט `"Sentry: ה-DSN של פרויקט ה-API (Settings ← Projects ← הפרויקט של ה-API ← Client Keys)"`; ה-token נפתח ב-`https://$SENTRY_ORG.sentry.io/settings/auth-tokens/`.
- `heartbeats.sh`: ‏`fly secrets import -a studyflow-worker` מוחלף ב-`-a "$(gh variable get FLY_APP_WORKER)"` (נקרא פעם אחת למשתנה בראש, ויציאה אם ריק); ‏`cd ~/studyflow` כמו למעלה; הטקסטים `'studyflow worker'` ו-`'studyflow daily backup'` הופכים ל-`'whatsnext worker'` ו-`'whatsnext daily backup'` (אייל משנה את השם ב-Better Stack בצעד 11). המזהים `t645613`, ‏`547438`, ‏`547439` נשארים (אותם heartbeats, אותם URLs).

**מוכן כש:** הבדיקה ירוקה, ‏`zsh -n` על שני הקבצים עובר, ו-`git diff --stat` מראה רק את שלושת הקבצים.

---

### Task 4: ה-runbook וההערה ב-`api/.env.example`

**מודל: `sonnet`.** עדכון מסמך ארוך בעברית לפי מה שנבנה, בלי החלטות חדשות.

**תלוי ב:** Tasks 1–3. **קבצים:** `docs/ops/production.md`, ‏`api/.env.example`, ‏`docs/README.md`.

**ההקשר.** ה-runbook מתאר את הייצור, ואחרי המעבר הוא צריך לתאר את WhatsNext. הכתובות בפועל ידועות רק אחרי שאייל יוצר את הפרויקטים (Task 5 ממלא אותן), ולכן כאן כותבים את המבנה עם `<WEB_URL>` ו-`<FLY_APP_API>` במקום שבו הערך עוד לא ידוע. אין ערך סודי במסמך.

**השינויים ב-`docs/ops/production.md`:**

1. כותרת: `# ייצור: ה-runbook של WhatsNext`. ההערה מ-5.12 מוחלפת בהערה: "מ-W02 הייצור רץ בפרויקטים בשם WhatsNext על הכתובות החינמיות. הדומיין, דפי הפרטיות והתנאים ואימות Google הם W10. שמות פנימיים נשארו: `studyflow_api`, ‏`STUDYFLOW_ENV`, שמות החבילות".
2. סעיף 1, התרשים: `https://<WEB_URL>` במקום `studyflow-app-3qx.pages.dev`; ‏`(whatsnext-prod, eu-west-1)` במקום `studyflow-prod`.
3. סעיף 1, טבלת החשבונות: Supabase "פרויקט `whatsnext-prod` (שם תצוגה; עד 5.12.2026 `studyflow-prod`), ref ‏`welolpmeasambuexgnxv`"; Fly "שתי אפליקציות, `<FLY_APP_API>` ו-`<FLY_APP_WORKER>`" ; Cloudflare Pages "פרויקט `<CF_PAGES_PROJECT>`, הכתובת `<WEB_URL>`"; Sentry "ארגון `<SENTRY_ORG>` באזור EU, פרויקטים `<API project>` ו-`<SENTRY_PROJECT_WEB>`". שורה מתחת: "הערכים בפועל: `gh variable list`". המשפט על ה-Custom Domain: "הדומיין: W10".
4. סעיף 2: "ה-DSN של `studyflow-api`" ← "ה-DSN של פרויקט ה-API ב-Sentry" (בשני המקומות).
5. סעיף 3, הבדיקה 3: "פרויקט ה-web ב-Sentry (`SENTRY_PROJECT_WEB`)".
6. סעיף 5: בתיאור `prod-secrets.sh`, השמות נקראים ממשתני GitHub, והאזהרה על צעד המסד (סיסמה חדשה ל-`studyflow_api` מנתקת כל API אחר שרץ עם הסיסמה הישנה).
7. סעיף 7: "Sentry (פרויקט ה-API ופרויקט ה-web)".
8. סעיף 9: "מסך ההסכמה של Google נשאר ב-Testing עד W10" (במקום S22).
9. סעיף 10, השורה על Sentry: "וכלל every event לפרויקט ה-API".
10. **סעיף חדש `## 11. המעבר ל-WhatsNext (W02, ‏<תאריך>)`**, עם תת-סעיפים:
    - **למה פרויקטים חדשים:** הפסקה הראשונה מ"איך המעבר בנוי" בתוכנית הזאת, בקיצור.
    - **הסקריפט `ops/prod/w02-move.sh`:** חמש הפקודות, מה כל אחת עושה, ומה כל אחת **לא** עושה (`prepare` לא נוגע בצד הישן ולא ב-GitHub; אף פקודה לא מוחקת דבר). הרשימה המדויקת של הסודות שמועתקים (מ-Global Constraints), ולמה מעתיקים ולא מקלידים (סיסמת `studyflow_api` ומפתח VAPID לא ידועים לאף אחד; החלק של המסד ב-`prod-secrets.sh` היה מנתק את ה-API הישן).
    - **ה-worker:** הסדר (ישן ל-0 לפני הפריסה), הנימוק (התראת ההוצאה וה-heartbeat; התזכורות והעבודות מוגנות במסד), והמחיר (עבודות מחכות בתור, תזכורות עד 10 דקות באיחור).
    - **Push:** המנויים קשורים למפתח VAPID ולא לאתר; המפתח הועתק ולכן המנויים הישנים המשיכו לעבוד; לפני מחיקת האתר הישן נמחקו המנויים שנוצרו לפני `cutover-at` (ה-SQL מצעד 14, מילה במילה); מי שהשתמש באתר הישן נכנס לחדש, מתחבר שוב, מתקין מחדש ומפעיל תזכורות.
    - **rollback:** מה הפקודה עושה, ושעד המחיקה האתר הישן וה-API הישן לא נעצרים.
    - **הכתובות הישנות** (לתיעוד, אחרי המחיקה לא קיימות): `https://studyflow-app-3qx.pages.dev`, ‏`https://studyflow-api.fly.dev`, ‏`studyflow-worker`, ארגון Sentry `studyflow-gs`.
    - שורה ריקה למילוי ב-Task 5: "מה נלמד במעבר".

**`api/.env.example`:** ההערה "both use the studyflow-api project" ← "both use the API project in Sentry".

**`docs/README.md`:** בשורה של `ops/production.md`, המשפט "השמות בו הם עדיין של StudyFlow, עד W02" נמחק.

**איך בודקים:**

- `git grep -n -E 'studyflow-app|3qx|studyflow-gs|studyflow-prod' -- docs/ops/production.md` מחזיר רק שורות בתת-סעיף "הכתובות הישנות" ובשורת Supabase ("עד 5.12.2026 `studyflow-prod`").
- `git grep -n -E 'sb_secret_[A-Za-z0-9]|sk-ant-[A-Za-z0-9]|sntrys_[A-Za-z0-9]|heartbeat/[A-Za-z0-9]' -- docs/ops/production.md` ריק.
- `ops/prod/test_w02_move.sh` עדיין ירוק.
- הבדיקות של הריפו כולו, כדי שהענף מוכן למיזוג (אין שינוי קוד, הן צריכות להיות ירוקות כמו ב-`main`):
  - מ-`api/`: `uv run pytest --deselect tests/planner/test_pace_properties.py::test_a_replan_right_after_a_paced_replan_changes_nothing`, ‏`uv run ruff check .`, ‏`uv run ruff format --check .`, ‏`uv run mypy`.
  - מ-`web/`: `npm test`, ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm run build`.

**מוכן כש:** כל הבדיקות למעלה ירוקות, ואין ערך סודי במסמכים.

---

### Task 5: הכתובות בפועל אחרי המעבר

**מודל: `haiku`.** מילוי ערכים ידועים במקומות מסומנים.

**תלוי ב:** Task 4, ובצעדים 0–13 של אייל (המנהל מעביר למפתח את הערכים: `gh variable list`, ‏`cutover-at`, ותאריך המעבר). **קבצים:** `docs/ops/production.md`.

**השינויים:**

- כל `<WEB_URL>`, ‏`<FLY_APP_API>`, ‏`<FLY_APP_WORKER>`, ‏`<CF_PAGES_PROJECT>`, ‏`<SENTRY_ORG>`, ‏`<SENTRY_PROJECT_WEB>`, ‏`<API project>` בסעיף 1 מוחלף בערך בפועל (מזהים ציבוריים, לא סודות), והתאריך בכותרת של סעיף 11.
- בסעיף 11, "מה נלמד במעבר": מה שהמנהל מעביר מהדיווח של אייל (למשל אם שם היה תפוס, אם `fly ssh` נכשל, כמה זמן ה-worker היה למטה). אם אין: השורה נמחקת.
- אחרי צעד 16 (המחיקה) בלבד: בתת-סעיף "הכתובות הישנות", "נמחקו ב-<תאריך>".

**איך בודקים:** `git grep -n -E '<(WEB_URL|FLY_APP_API|FLY_APP_WORKER|CF_PAGES_PROJECT|SENTRY_ORG|SENTRY_PROJECT_WEB|API project)>' -- docs/ops/production.md` ריק; סריקת הסודות מ-Task 4 ריקה; ‏`ops/prod/test_w02_move.sh` ירוק.

**מוכן כש:** אין placeholder במסמך, והערכים תואמים את `gh variable list`.

---

## צעדים לאייל

המנהל מציג את הרשימה הזאת לאייל אחרי שמשימות 1–4 מוזגו. כל צעד בטרמינל של אייל או בדף של השירות. הפקודות רצות מ-`~/studyflow` על `main`.

0. **פריסה רגילה לפני המעבר (המנהל, באישור אייל).** ‏`gh workflow run deploy.yml -f target=all` לאפליקציות הישנות, ובדיקה לפי runbook סעיף 3. **הצעד מחליף את האתר הישן ואת ה-API וה-worker הישנים לקוד של `main`, כולל המסכים של W03.** המיגרציות 0020 עד 0023 כבר על הייצור מ-5.12, כך שהצעד לא נדרש בשבילן. הסיבה שהוא נשאר: לבדוק את הקוד החדש על הכתובות הישנות לפני שמשנים כתובות. כך הפריסה של המעבר תפרוס בדיוק את אותו commit, ותקלה במעבר לא תתערבב עם תקלה בקוד. **הריצה צריכה להסתיים בירוק לפני צעד 6** (`cutover` מסרב כל עוד יש ריצת פריסה פעילה). **מצעד 0 ועד צעד 16 לא ממזגים ל-`main` שום דבר עם מיגרציה**, כדי שהפריסה של המעבר תהיה אותו קוד ואותו מסד.
1. **Supabase: שם תצוגה.** ‏Project Settings ← General ← Project name: ‏`whatsnext-prod` ← Save. (אם רוצים: גם שם הארגון.) שום דבר לא נשבר: הכתובת וה-ref לא משתנים.
2. **Sentry (לפי התשובה לשאלה 1), בסדר הזה:**
   1. שינוי השם ב-Sentry: ‏Organization Settings ← General: ‏Display Name `WhatsNext`, ‏Organization Slug `whatsnext` (או `whatsnext-<n>` אם תפוס). בכל פרויקט, Settings ← General ← Name ו-Slug: ‏`studyflow-api` ← `whatsnext-api`, ‏`studyflow-web` ← `whatsnext-web`.
   2. הרצת הסקריפט, עם ה-slug **בפועל** של הארגון (אם `whatsnext` היה תפוס, מעבירים את מה שנבחר, למשל `whatsnext-2`):
      `NEW_SENTRY_ORG=whatsnext NEW_SENTRY_PROJECT_WEB=whatsnext-web ops/prod/w02-move.sh sentry`
   3. הסקריפט פותח את דף ה-Auth Tokens של הארגון החדש. שם: Create New Token בשם `github-actions`, מעתיקים, ומדביקים בטרמינל (ההקלדה מוסתרת). **ה-token מוצג פעם אחת בלבד**, ולכן מדביקים מיד. ה-token הישן נמחק בצעד 16.
   ה-DSN לא משתנה ולכן אין עוד מה לעדכן.
3. **Cloudflare Pages: פרויקט חדש.** ‏`npx wrangler pages project create whatsnext --production-branch=main` (בכניסה הראשונה wrangler פותח את הדפדפן להתחברות). רושמים את הכתובת שהוא מדפיס (`https://whatsnext.pages.dev`, או עם סיומת אם תפוס). מכאן היא `NEW_SITE`, **בלי `/` בסוף** (wrangler מדפיס אותה עם `/`, והסקריפט מסרב לה כך).
4. **Supabase Auth: כתובת חזרה נוספת.** ‏Authentication ← URL Configuration ← Redirect URLs ← Add URL: ‏`<NEW_SITE>/auth/callback`. **לא** מוחקים את הישנה ולא משנים עדיין את Site URL, כדי שהאתר הישן ימשיך להתחבר.
5. **בניית הצד החדש.** ‏`NEW_SITE=<הכתובת מצעד 3> ops/prod/w02-move.sh prepare`. הוא יוצר את `whatsnext-api` ו-`whatsnext-worker` ומעתיק את הסודות מהמכונות הישנות. אם שם תפוס, מריצים שוב עם `NEW_API_APP=whatsnext-api-2` (או `NEW_WORKER_APP=...`). **מכאן ועד צעד 16 כל פקודה מקבלת את אותם ערכי `NEW_*`**; הכי פשוט להריץ פעם אחת בטרמינל `export NEW_SITE=<...> NEW_API_APP=<...> NEW_WORKER_APP=<...>` ולהריץ את כל הפקודות מאותו חלון. האפליקציות נוצרות בארגון `personal` של Fly; לארגון אחר: `FLY_ORG=<slug>`.
6. **המעבר.** ‏`NEW_SITE=<...> ops/prod/w02-move.sh cutover`, ומקלידים `yes`. הוא מחליף את המשתנים וה-tokens ב-GitHub, עוצר את ה-worker הישן, ופורס לצד החדש. **רושמים את שורת `cutover-at`.** אם הפריסה נכשלת: קודם בודקים את הריצה ב-`gh run view <id>` (ה-id מופיע בהודעה); אם היא עדיין רצה, מחכים או מבטלים (`gh run cancel <id>`), ורק אז `ops/prod/w02-move.sh rollback`, ומדווחים למנהל.
7. **בדיקה אוטומטית.** ‏`NEW_SITE=<...> ops/prod/w02-move.sh verify`. הכול `✓`.
8. **בדיקה ידנית במחשב.** פותחים את `<NEW_SITE>`, נכנסים עם Google, פותחים את הקונסול (אין שגיאת CSP), ופותחים מסך עם נתונים (הם אותם נתונים כמו באתר הישן).
9. **בדיקה ידנית בטלפון.** פותחים את `<NEW_SITE>` ב-Safari, "הוסף למסך הבית", נכנסים עם Google, מפעילים תזכורות, ומחכים לתזכורת אחת (או קובעים בלוק בעוד כמה דקות). ההתראה מגיעה, ולחיצה עליה פותחת את האתר **החדש**.
10. **Supabase Site URL.** ‏Authentication ← URL Configuration ← Site URL: ‏`<NEW_SITE>`.
11. **Better Stack.** ‏monitor חדש ל-`https://<NEW_API_APP>.fly.dev/health/ready`, ו-monitor חדש לאתר `<NEW_SITE>` עם keyword `<div id="root">`, שניהם כל 3 דקות, כמו הקיימים. שינוי שם ל-heartbeats: `studyflow worker` ← `whatsnext worker`, ‏`studyflow daily backup` ← `whatsnext daily backup` (ה-URLs לא משתנים, וה-worker החדש כבר שולח לאותו URL). ה-monitors הישנים נשארים עד צעד 15.
12. **Sentry, שגיאה ראשונה מהאתר החדש.** בפריסה של המעבר בודקים ש-source maps הגיעו לפרויקט `whatsnext-web` (Settings ← Source Maps), כמו בפריסה הראשונה ב-S21.
13. **מדווחים למנהל:** הכתובות בפועל, `cutover-at`, ומה לא עבד. המנהל מריץ את Task 5.
14. **ניקוי מנויי Push מהאתר הישן, 48 שעות אחרי `verify` ירוק ותזכורת אחת שהגיעה מהאתר החדש** (שאלה 3). באפליקציה הישנה בטלפון: כיבוי תזכורות, ואז מחיקת האפליקציה ממסך הבית. אחר כך ב-Supabase ← SQL Editor, עם הזמן מצעד 6, **קודם ה-`SELECT` ורק אחריו ה-`DELETE`**:
    ```sql
    SELECT count(*) FROM app.push_subscriptions WHERE created_at < timestamptz '<cutover-at>';
    DELETE FROM app.push_subscriptions WHERE created_at < timestamptz '<cutover-at>';
    ```
    הראשון מראה כמה יימחקו, השני מוחק. מנוי שנוצר באתר החדש נוצר אחרי `cutover-at` ונשאר.
15. **Better Stack:** ‏Pause ואז Delete ל-monitors של `studyflow-api.fly.dev` ושל `studyflow-app-3qx.pages.dev` (אחרת הם יתריעו ברגע המחיקה).
16. **מחיקת הישנים, אחרון.** ‏`fly apps destroy studyflow-api` ו-`fly apps destroy studyflow-worker` (כל אחת מבקשת אישור; ה-deploy tokens הישנים מתים איתן). ‏`npx wrangler pages project delete studyflow-app` (או בדשבורד: Workers & Pages ← studyflow-app ← Settings ← Delete). ב-Supabase Auth ← Redirect URLs: מחיקת `https://studyflow-app-3qx.pages.dev/auth/callback`. ב-Sentry: מחיקת ה-token הישן ב-Auth Tokens. מדווחים למנהל, והוא סוגר את W02.

---

## שאלות פתוחות לאייל

1. **Sentry: שינוי שם או ארגון חדש?**
   - א. שינוי שם לארגון ולשני הפרויקטים, כולל slugs (`whatsnext`, ‏`whatsnext-api`, ‏`whatsnext-web`). ההיסטוריה, כללי ההתראה וה-DSN נשארים; צריך token חדש ולעדכן `SENTRY_ORG` ו-`SENTRY_PROJECT_WEB` (הפקודה `sentry`). קישורים ישנים ל-`studyflow-gs.sentry.io` ישברו.
   - ב. רק שם תצוגה, בלי slugs. הכי פשוט, אבל ה-`studyflow-*` נשאר בכתובות וב-GitHub.
   - ג. ארגון חדש. DSN חדש בשלושה מקומות (`VITE_SENTRY_DSN` ו-`SENTRY_DSN` בשתי האפליקציות), כללי ההתראה נבנים מחדש וההיסטוריה אובדת.
   - **המלצה: א.** אותה תוצאה כמו ג בלי לאבד דבר, והמחיר הוא token אחד.
2. **VAPID: להעתיק או לייצר מחדש?** העתקה (מה שהתוכנית עושה) שומרת את המנויים הקיימים פעילים בזמן החפיפה. זוג חדש מנתק את כל המנויים מיד, ודורש מכל משתמש להפעיל תזכורות מחדש. **המלצה: להעתיק.** ממילא כל משתמש מפעיל מחדש באתר החדש, אבל כך אף אחד לא מפספס תזכורת עד שהוא עובר.
3. **כמה זמן מחכים לפני מחיקת הישנים?** **המלצה: 48 שעות** אחרי `verify` ירוק ותזכורת אחת שהגיעה מהאתר החדש, כדי לראות לילה של גיבוי ו-heartbeat ירוקים.
4. **מי עוד משתמש באתר הישן חוץ ממך?** אם יש משתמשי בדיקה, צריך לשלוח להם את הכתובת החדשה לפני המחיקה (הם יתחברו מחדש ויתקינו מחדש). **המלצה:** הודעה אישית ביום המעבר.
5. **מסך ההסכמה של Google** ממשיך להציג את השם הישן ו-`<ref>.supabase.co` עד W10. זה לפי ההחלטה מ-5.12, אבל זה המקום היחיד שמשתמש עוד יראה StudyFlow אחרי W02. **המלצה:** להשאיר ל-W10, כי כל שינוי שם שם מתחבר לאימות.

### מה אייל החליט (5.12.2026)

1. Sentry: א, שינוי שם כולל slugs.
2. VAPID: להעתיק את הזוג הקיים.
3. מחיקת הישנים: 48 שעות אחרי `verify` ירוק.
4. לא נשאל; ההנחה: אייל הוא המשתמש היחיד באתר הישן. אם יש עוד, הוא יגיד לפני המחיקה.
5. מסך ההסכמה של Google: נשאר עם השם הישן עד W10.
