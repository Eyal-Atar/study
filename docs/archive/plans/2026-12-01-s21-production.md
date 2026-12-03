# S21: ייצור, "כל החבילה" — תוכנית

**הושלם 3.12.2026.** סבב הבדיקות בטלפון אמיתי (נספח א') עבר לאייל במפת הדרכים; הדומיין (Task 15) אחרי S22.

**ענף:** `s21-production` · **worktree:** `~/studyflow-manager/worktrees/s21` · **תאריך:** 1.12.2026 · **מתכנן:** planner

**המטרה:** StudyFlow רץ בענן גם כשהמק סגור: האתר, ה-API וה-worker (כולל התזכורות), מול Supabase נפרד ל-production, עם כניסה עם Google, HTTPS, ‏Sentry בלי מידע אישי, גיבוי שנבדק בשחזור, תקרת הוצאה ל-AI והתראה, בדיקת תקינות קבועה שמתריעה, והגבלת קצב. בסוף: סבב אחד של כל הבדיקות שמחכות לאייל, בטלפון אמיתי, על הכתובת האמיתית, עם התקנה באייפון.

**מוכן כש:** אייל נכנס מהאייפון עם Google לאפליקציה המותקנת, מקבל תוכנית ותזכורת Push כשהמק סגור, שגיאת בדיקה מכל אחד משלושת החלקים מגיעה ל-Sentry, בדיקת התקינות מתריעה כשמכבים את ה-worker, ושחזור מגיבוי עבר פעם אחת.

**תנאי פתיחה:** המימוש מתחיל רק אחרי ש-S47 (ענף `s47-planner-phases`, משנה את `api/` ואת המיגרציות) מוזג ל-`main`, וה-worktree עשה rebase עליו. ב-S21 **אין מיגרציה** (ראו "החלטות המתכנן"), כך שאין התנגשות מספרים. S58 עובד במסכים של `web/`; שינויי ה-web של S21 הם רק בתצורה (`vite.config.ts`, ‏`main.tsx`, ‏`AppErrorBoundary`, קבצים חדשים, ושורה אחת ב-`en.ts`).

---

## החלטות של אייל

כל המחירים נבדקו ב-1.12.2026 בדפים הרשמיים (הקישורים בטבלת המחירים בסוף). הסדר: מה שחוסם את הקוד קודם.

**התשובות (1.12.2026):** אייל בחר את ההמלצה בהחלטות 1–5: כתובת זמנית עכשיו (1א), ‏Cloudflare Pages עם פריסה מ-GitHub Actions (2א), ‏Fly.io בתשלום עכשיו ו-Supabase Free עד לפני הבטא (3), גיבוי יומי מוצפן ב-Actions ושחזור אחד שנבדק (4א), ומסך ההסכמה של Google נשאר ב-Testing עד S22 (5א). החלטות 6 ו-7 נקבעו על ידי המנהל: **6א** (‏`eyal3934` עם תווית StudyFlow), כי כל עוד מסך ההסכמה ב-Testing רק משתמשי הבדיקה רואים את מייל התמיכה, ובלי לפתוח חשבון חדש; עוברים לכתובת על הדומיין (6ג) כשהוא נקנה. **7א** (אנליטיקה נדחית לבטא). Task 15 (דומיין) נדחה לאחרי S22.

### החלטה 1: השם והדומיין

השם הסופי שייך ל-S22. השאלה היא אם להתחיל על כתובת זמנית ולעבור אחר כך, או לקנות דומיין עכשיו.

| אפשרות | מחיר | מה זה אומר |
|---|---|---|
| **א. כתובת זמנית חינמית עכשיו** (`<שם>.pages.dev` לאתר, `<שם>-api.fly.dev` ל-API), דומיין אחרי S22 | 0$ | הכול עובד מיד. המעבר לדומיין הוא משימת תצורה (Task 15), בלי קוד |
| **ב. לבחור שם זמני-קבוע ולקנות דומיין עכשיו** | ‏`.com` ‏11.81$ לשנה ב-Porkbun; ב-Cloudflare Registrar במחיר עלות, בלי תוספת (המחיר מוצג בחיפוש) | הכתובת לא תשתנה, אבל אם S22 יבחר שם אחר, נקנה שוב |

**מה עולה החלפת דומיין אחר כך** (כי כל הדברים האלה קשורים ל-origin, כלומר לכתובת המדויקת של האתר):
- **האפליקציה המותקנת באייפון** שייכת לכתובת: כל משתמש מוחק אותה מהמסך ומתקין מחדש.
- **מנויי Push** שייכים לכתובת: כל משתמש מפעיל תזכורות מחדש.
- **מה שנשמר בדפדפן** (היומן השמור ל-offline, הכניסה לחשבון, הגדרות קטנות) לא עובר: כל משתמש נכנס מחדש.
- **תצורה אצלנו:** ‏Site URL ורשימת ה-redirect ב-Supabase, ה-origins המורשים ב-Google, ‏`CORS_ORIGINS`, ה-CSP, ומסך ההסכמה של Google (דף הבית, הפרטיות והתנאים, ואם הוא כבר פורסם, ייתכן אימות מחדש).

**המלצה: א.** כל הקוד לא תלוי בכתובת (ה-redirect נבנה מ-`window.location.origin`), אז ההחלפה היא רק תצורה, והמחיר שלה הוא בעיקר למשתמשים. כרגע המשתמש היחיד הוא אייל. *כלל:* מחברים את הדומיין **לפני** שחברים מתקינים את האפליקציה (S17). אם S22 לא יסתיים לפני S17, קונים דומיין לשם שנבחר אז.

### החלטה 2: איפה מארחים את האתר (GitHub Pages)

אייל אמר "לפחות בהתחלה אפשר לארח דרך GitHub". מה שמצאתי:
- הריפו פרטי. ‏GitHub Pages מריפו פרטי בחשבון אישי דורש **GitHub Pro**. המחיר הרשמי האחרון שמצאתי הוא **4$ לחודש** (הודעה של GitHub מ-2020; דף המחירים הנוכחי לא מציג אותו, אז צריך לראות במסך הקנייה). גם עם Pro **האתר עצמו ציבורי**; אתר פרטי דורש ארגון עם Enterprise Cloud.
- התנאים של GitHub Pages אומרים שהוא לא מיועד ל-SaaS מסחרי. ל-StudyFlow כמוצר זה לא מתאים לאורך זמן.
- ‏Pages לא מאפשר headers משלנו, אז אין CSP אמיתי ואין `frame-ancestors`.
- ב-S01 כיבינו את Pages. ב-origin עדיין יש ענף `gh-pages` עם הדמיה סטטית ישנה ("Archie demo"). כל עוד Pages כבוי, היא לא מוצגת.
- ה-API וה-worker לא יכולים לרוץ ב-Pages בשום מקרה.

| אפשרות | מחיר | חסרונות |
|---|---|---|
| **א. Cloudflare Pages, פריסה מ-GitHub Actions** | 0$ | חשבון Cloudflare חדש |
| ב. GitHub Pro + Pages מהריפו הפרטי | בערך 4$ לחודש | אין headers, לא מיועד ל-SaaS. ‏Pro גם פותח environments עם אישור ידני לפריסה בריפו פרטי |
| ג. ריפו ציבורי נפרד שמחזיק רק את ה-build | 0$ | אין headers, אותם תנאים, ועוד ריפו לתחזק |

**המלצה: א.** הקוד והפריסה נשארים ב-GitHub (Actions בונה ושולח רק את תיקיית `dist`, הקוד לא יוצא), ו-Cloudflare נותן קובץ `_headers` ל-CSP. זה מקיים את "דרך GitHub" בפועל, בלי לשלם ובלי לחשוף.

### החלטה 3: חינם מול תשלום לכל רכיב

ה-worker הוא תהליך שרץ כל הזמן: הוא מושך עבודות מהתור ושולח תזכורות Push בזמן. שירות שנרדם לא מתאים לו. אין אצל אף ספק מסלול חינמי אמיתי ל-worker שרץ כל הזמן.

| רכיב | עכשיו (רק אייל) | לפני הבטא |
|---|---|---|
| אתר: Cloudflare Pages | 0$ | 0$ |
| ‏API ו-worker: ‏Fly.io, פרנקפורט | בערך 12$ לחודש לפי מחירון (API ‏512MB בערך 4.3$, ‏worker ‏1GB ‏7.73$), פחות 5$ שהמסלול החינמי נותן כל חודש כשיש כרטיס = **בערך 7$** | אותו דבר, בערך 7$–12$ |
| ‏Supabase | ‏Free: ‏0$ (מושהה אחרי שבוע בלי פעילות, אין גיבוי יומי) | ‏Pro: ‏25$ לחודש (לא מושהה, גיבוי יומי שנשמר 7 ימים) |
| ‏Sentry ‏Developer | 0$ | 0$ |
| בדיקת תקינות: Better Stack Free | 0$ | 0$ |
| ‏AI ‏(Sonnet 5.5) | בערך 1$–5$ | בערך 0.5$–1$ לסטודנט בחודש הראשון |

החלופות ל-API ול-worker שבדקתי:
- **Render:** ה-web החינמי נרדם אחרי 15 דקות בלי תנועה (דקה להתעורר), ו-worker לא יכול להיות חינמי. בתשלום: 7$ לכל אחד, 14$ ביחד.
- **Railway Hobby:** ‏5$ לחודש שכוללים 5$ שימוש, ‏RAM בערך 10$ ל-GB לחודש. לשני תהליכים של חצי GB זה בערך 10$–12$.
- **Hetzner** ‏(CPX02: מעבד אחד, ‏1GB, מ-5.49€ בהלסינקי): הכי זול, אבל זה שרת שאנחנו מתחזקים בעצמנו (עדכוני מערכת, TLS, הפעלה מחדש). בזמן הבדיקה הדף הציג אותו כ"לא זמין כרגע".

**המלצה:** ‏Fly.io בתשלום כבר עכשיו (צריך כרטיס, בערך 7$ לחודש), ו-Supabase Free עכשיו. עוברים ל-Pro לפני הבטא. *למה:* בלי worker שרץ כל הזמן אין תזכורות בזמן, וזה לב המוצר. את Supabase Free מכסים בגיבוי משלנו (החלטה 4), ובבדיקת תקינות שפונה למסד כל כמה דקות. היא כנראה גם מונעת את ההשהיה, אבל זה לא מובטח. **שים לב לפני Pro:** החיוב של Supabase Pro הוא לארגון, והוא כולל קרדיט שמכסה פרויקט Micro אחד. אם פרויקט ה-dev נשאר באותו ארגון, הוא יעלה עוד בערך 10$. לכן לפני המעבר מעבירים את ה-dev לארגון חינמי נפרד.

### החלטה 4: גיבויים

ב-18.11 הוחלט "בלי גיבוי". ב-30.11 אייל הכניס גיבויים להיקף.

| אפשרות | מחיר | מה מקבלים |
|---|---|---|
| **א. ‏pg_dump יומי חינמי ב-GitHub Actions** | 0$ | ‏dump של סכמת `app` ושל `auth.users` ו-`auth.identities`, מוצפן עם `age` במפתח ציבורי (המפתח הפרטי רק אצל אייל), נשמר כ-artifact ‏14 יום |
| ב. ‏Supabase Pro | ‏25$ לחודש | גיבוי יומי שנשמר 7 ימים, ושחזור בלחיצה בדשבורד |
| ג. ‏Pro וגם dump שבועי שלנו | ‏25$ לחודש | שתי שכבות. מסמך התכנון (7.12) כבר קבע "הגיבויים של Supabase, ועוד dump שבועי" |

בכל אפשרות: **שחזור אחד שנבדק** (Task 21), כי גיבוי שלא שוחזר אף פעם הוא רק תקווה. קובצי ה-PDF ב-Storage לא נכנסים לגיבוי: אחרי הניתוח הם צריכים רק לניתוח חוזר, ומשתמש יכול להעלות אותם שוב.

**המלצה: א עכשיו, ג לפני הבטא.** ה-workflow של א נשאר גם אחרי המעבר ל-Pro, כעותק מחוץ ל-Supabase.

### החלטה 5: מסך ההסכמה של Google

פרסום ציבורי של מסך ההסכמה דורש דף פרטיות ותנאי שימוש בכתובת של האפליקציה. הנוסח המשפטי שייך ל-S22.

| אפשרות | מה זה אומר |
|---|---|
| **א. להשאיר במצב Testing עד S22** | עד 100 משתמשי בדיקה שמוסיפים ביד (אייל והחברים). לפי Google, כשמבקשים רק `openid`, ‏`email` ו-`profile` (וזה מה שאנחנו עושים), ההרשאה לא פגה אחרי 7 ימים |
| ב. לפרסם עכשיו עם נוסח זמני שלנו | כל אחד יכול להיכנס. אבל נוסח לא מדויק הוא סיכון, ו-S22 יכתוב אותו שוב |

עוד דבר שאייל צריך לדעת: מסך ההסכמה של Google יציג את `<ref>.supabase.co` ולא את שם האפליקציה, כי Supabase הוא שמקבל את החזרה מ-Google. כדי להציג כתובת שלנו צריך את התוסף Custom Domain של Supabase, ‏10$ לחודש, ורק במסלול בתשלום.

**המלצה: א**, ולקבל את הכתובת של Supabase במסך ההסכמה עד הבטא. *למה:* החברים מעטים ומוכרים, והנוסח המשפטי ייכתב פעם אחת ב-S22.

### החלטה 6: כתובת מייל לקשר ולהתראות

כתובת אחת משמשת ל-`VAPID_SUBJECT` (שירותי ה-Push של Apple ו-Google פונים אליה אם יש בעיה, והיא לא מוצגת למשתמשים), למייל התמיכה במסך ההסכמה של Google (מוצג למשתמשים), ולהתראות של Sentry, ‏Better Stack והגיבוי.

| אפשרות | הערה |
|---|---|
| **א. ‏`eyal3934`** (החשבון המסודר) עם תווית "StudyFlow" | בלי חשבון חדש. מייל התמיכה יציג אותה לכל מי שנכנס |
| ב. ‏Gmail חדש למוצר | אייל פותח אותו בעצמו. מפריד בין המוצר לחשבון האישי |
| ג. כתובת על הדומיין (Cloudflare Email Routing, חינם) | רק אם נקנה דומיין (החלטה 1ב) |

**המלצה: ב**, כי מייל התמיכה גלוי לכל מי שנכנס עם Google. אם אייל מעדיף לא לפתוח חשבון: א, ומחליפים כשיהיה דומיין.

### החלטה 7: אנליטיקה

השורה הישנה של S21 כללה אנליטיקת מוצר (הרשמה, אונבורדינג שהושלם, תוכנית, בלוק שהושלם, יום פעיל). ההיקף של 30.11 לא מזכיר אותה.

- **א. לדחות לבטא** (המלצה): כל כלי אנליטיקה צריך להופיע במדיניות הפרטיות של S22, ועם משתמש אחד או חמישה אין מה למדוד.
- ב. להוסיף עכשיו כלי בלי cookies (למשל Plausible בתשלום, או אירועים בטבלה שלנו). זו עוד משימה ועוד ספק.

---

## איך החלקים מתחברים

```
                       הדפדפן / האפליקציה המותקנת באייפון
                         │ https://<web>  (Cloudflare Pages: dist/ + _headers עם CSP)
        ┌────────────────┼─────────────────────────────┬───────────────────────────┐
        │ Google sign-in │ Bearer JWT                   │ upload ישיר של PDF          │ Sentry (web)
        ▼                ▼                              ▼                             ▼
  Supabase Auth ◄── https://<api>  Fly.io app "studyflow-api" (fra)    Supabase Storage    sentry.io
  (prod project,     uvicorn, תהליך אחד, ‏512MB                          (bucket materials)
   Frankfurt)        rate limit בזיכרון, headers, /health/ready ──► Better Stack (כל כמה דקות)
        │            DATABASE_URL = studyflow_api (סיסמה משלו)
        ▼
  Postgres (prod) ◄── Fly.io app "studyflow-worker" (fra), ‏1GB, בלי HTTP
        ▲             WORKER_DATABASE_URL (owner), SUPABASE_SECRET_KEY, ANTHROPIC_API_KEY, VAPID_*
        │             תור עבודות + תזכורות Push + heartbeat ──► Better Stack
        │             + בדיקת הוצאת AI חודשית ──► ERROR ──► Sentry ──► מייל
        │
  GitHub Actions:  deploy.yml (ידני): migrate (alembic upgrade head) → fly deploy ×2 → wrangler pages deploy
                   backup.yml (כל לילה): pg_dump → age → artifact ‏14 יום → heartbeat
```

- **שתי אפליקציות Fly ולא אחת עם שני תהליכים.** ב-Fly הסודות שייכים לאפליקציה כולה. באפליקציה אחת ה-API היה מקבל גם את `SUPABASE_SECRET_KEY` ואת חיבור ה-owner, וזה שובר את הכלל של 7.11 ("המפתח הסודי קיים רק בתהליך ה-worker"). אותו image, שני קובצי `fly.*.toml`, וסודות נפרדים.
- **API בתהליך אחד ובמכונה אחת.** הגבלת הקצב נשמרת בזיכרון. עם מכונה אחת היא מדויקת ולא צריך Redis. כשיהיו יותר משתמשים, מוסיפים מכונות ומעבירים את המונה למסד או ל-Redis.
- **פרנקפורט לכולם** (‏Fly ‏`fra` ו-Supabase ‏`eu-central-1`): זה האזור הקרוב לישראל שיש לשני הספקים, וה-API וה-worker יושבים ליד המסד.
- **פריסה ידנית** (`workflow_dispatch`, רק מ-`main`). המנהל מריץ אותה אחרי מיזוג ובדיקות ירוקות. *למה:* המיגרציה חייבת לרוץ לפני הקוד החדש, ובריפו פרטי בלי Pro אין environments עם אישור ידני. לכן מי שמחליט מתי לפרוס הוא אדם, לא push.
- **הסודות:** ב-Fly (שתי האפליקציות), ב-GitHub (repository secrets), ב-Cloudflare וב-`.env` המקומי. אף פעם לא ב-git. **כל הקלדה של סוד או סיסמה היא של אייל**, בטרמינל שלו או בדף של השירות. סוכן לא מקליד סוד אף פעם.

## החלטות המתכנן (עם נימוק)

1. **Fly.io ל-API ול-worker.** קונטיינר רגיל, חיוב לפי שנייה, 5$ חינם בחודש, אזור בפרנקפורט, ופריסה מ-Actions עם token לכל אפליקציה. Railway דומה במחיר, אבל המחירון שלו לפי RAM יוצא יקר יותר לשני תהליכים.
2. **Cloudflare Pages לאתר** (החלטה 2א), עם direct upload מ-Actions, כך שהקוד לא מגיע ל-Cloudflare.
3. **Better Stack לבדיקת התקינות:** חשבון אחד נותן גם בדיקת HTTP וגם heartbeat (‏10 ביחד בחינם, התראה במייל). ב-UptimeRobot החינמי יש 50 בדיקות HTTP, אבל heartbeat לא מופיע ברשימה של המסלול החינמי, וזה היה מחייב עוד חשבון ב-Healthchecks.io.
4. **אין מיגרציה.** ה-heartbeat הולך לשירות חיצוני, ובדיקת ההוצאה קוראת את `app.ai_usage` שכבר קיימת, כחיבור ה-owner של ה-worker. מיגרציה הייתה מתנגשת עם S47 בלי צורך.
5. **`/docs` ו-`/openapi.json` כבויים כברירת מחדל** (`API_DOCS=false`), ונדלקים רק כש-`API_DOCS=true` ב-`.env` המקומי. *למה:* ברירת מחדל בטוחה. מי ששוכח משתנה ב-production לא חושף את המפה של ה-API.
6. **הגבלת קצב בשתי שכבות:** לפי IP ב-middleware (נגד הצפה, נדיב כי סטודנטים בקמפוס חולקים IP), ולפי משתמש בתוך `get_current_user` (ההגנה האמיתית). המכסות היומיות של ה-AI כבר קיימות ולא משתנות.
7. **מגבלת ההוצאה של Anthropic.** כשמגיעים לתקרה שאייל קבע, ה-API של Anthropic עונה 400 עם `You have reached your specified API usage limits`. היום הקוד מזהה רק `credit balance` ולכן ממפה את זה ל-`ai_rejected` ("Try uploading different files"). זה שגוי כלפי הסטודנט ולא מתריע לאייל. Task 3 מתקן.
8. **התראת קרדיט משלנו.** לא מצאתי ב-Console של Anthropic התראת מייל על יתרה נמוכה (יש רק auto-reload). לכן ה-worker מחשב כל שעה הערכה של ההוצאה החודשית מ-`app.ai_usage` לפי המחירון, ורושם ERROR פעם ביום כשהיא עוברת את `AI_MONTHLY_ALERT_USD`. ‏Sentry הופך את ה-ERROR למייל. ‏ERROR של "no credit" מגיע ל-Sentry באותה דרך.
9. **Sentry בלי performance ובלי replay** (`traces_sample_rate=0`, בלי Session Replay): פחות מקומות שמידע יכול לדלוף מהם, ונשאר בתוך 5,000 השגיאות החינמיות. רק מזהה המשתמש (uuid) נשלח, בלי מייל ובלי שם.
10. **CSP נאכף מהיום הראשון, לא Report-Only.** בדיקת העשן (Task 19) בודקת שאין הפרות בקונסול בכל המסכים העיקריים. ה-hash של שני הסקריפטים ב-`index.html` מחושב ב-build, כי הם נבנים מ-`en.ts` ומ-`theme.ts`.
11. **השחזור נבדק על Postgres המקומי** (`studyflow_restore_check`) עם ה-shim של הבדיקות, ולא על פרויקט Supabase נוסף, שהיה עובר את מגבלת שני הפרויקטים החינמיים.
12. **הפריטים של סעיף 3 במסמך הליטוש:** S21 סוגר רק את מה שתלוי באירוח: CSP ו-headers, ‏`VAPID_SUBJECT` אמיתי, מי מריץ מיגרציות ב-production ועם איזה סוד (workflow ידני עם `PROD_MIGRATION_DATABASE_URL`), סיסמה ל-`studyflow_api`, חסימת downgrade, כיבוי "Automatically expose new tables" (ובעצם כיבוי ה-Data API כולו, כי האתר משתמש רק ב-Auth וב-Storage), וכיבוי `/docs`. "בדיקת חפיפות לפני 0003" לא רלוונטית, כי ה-production מתחיל ריק. כל השאר נשאר ב-S36.

---

## Global Constraints

כללים שמחייבים כל משימה. ערכים מדויקים:

- **סודות:** רק ב-`api/.env` / `web/.env` המקומיים (ב-`.gitignore`), ב-`fly secrets`, ב-GitHub repository secrets או בהגדרות של Cloudflare. אף פעם לא ב-git, לא בלוג ולא בהודעת commit. לפני כל push: ‏`gitleaks git --redact --no-banner .` (גרסה 8.30.1, כמו ב-`secret-scan.yml`).
- **סוכן לא מקליד סוד, סיסמה, token או פרטי תשלום** בשום שדה או פקודה. אייל עושה את זה בטרמינל שלו (`fly secrets set`, ‏`gh secret set`) או בדף של השירות. קנייה, מסלול בתשלום או חשבון חדש = נקודת עצירה "אייל מאשר פריט ומחיר".
- **תלויות חדשות:** ‏`sentry-sdk[fastapi]` ב-`api/` ו-`@sentry/react` (ואם צריך, `@sentry/vite-plugin` כ-devDependency) ב-`web/`. ‏`exclude-newer = "7 days"` ו-`min-release-age=7` נשארים. לא עוקפים אותם.
- **GitHub Actions:** כל action מוצמד ל-SHA מלא עם הערת גרסה (כמו בקבצים הקיימים), גרסה בת יותר מ-7 ימים. ‏`permissions: contents: read` אלא אם צריך יותר. ‏`persist-credentials: false`.
- **Docker images** מוצמדים ל-digest ‏(`@sha256:`): ‏`python:3.14-slim`, ‏`ghcr.io/astral-sh/uv` באותה גרסה ש-CI מתקין, ו-`postgres:17`.
- **המוצר באנגלית:** כל טקסט חדש למשתמש ב-`web/src/i18n/en.ts`, בקול של Archi בגוף ראשון. אין עברית ב-`web/src` חוץ מבדיקות. אין אימוג׳י.
- **Problem חדש ב-API:** ‏`rate_limited`, סטטוס 429, כותרת בדיוק: `You're going a bit fast for me. Give me a few seconds and try again.` (גרש ישר ב-`errors.py`, כמו שאר הכותרות שם). ב-`en.ts` תחת `codes`: ‏`rate_limited: 'You’re going a bit fast for me. Give me a few seconds and try again.'` (גרש מעוקל, כמו שאר `en.ts`).
- **Sentry בלי מידע אישי ובלי תוכן:** ‏`send_default_pii=False` / `sendDefaultPii: false`; בלי request body, ‏cookies, ‏headers של Authorization, ‏query string ו-fragment; בלי משתנים מקומיים (`include_local_variables=False`); בלי breadcrumbs של HTTP יוצא ב-worker (כתובות Storage כוללות את שם הקובץ); הודעת חריגה של psycopg מוחלפת בשם המחלקה וב-SQLSTATE (‏DETAIL של Postgres מכיל ערכים, למשל שם מבחן); ב-web בלי breadcrumbs של `ui.click`, ‏`ui.input` ו-`console`. ‏`user` = ‏`{"id": <uuid>}` בלבד.
- **ערכי הגבלת הקצב** (ברירות מחדל ב-`Settings`): ‏`RATE_LIMIT_IP_PER_MINUTE=600`, ‏`RATE_LIMIT_USER_PER_MINUTE=300`, ‏`RATE_LIMIT_USER_WRITES_PER_MINUTE=60` (POST, ‏PATCH, ‏DELETE). ‏`/health` ו-`/health/ready` ובקשות `OPTIONS` לא נספרים. 0 מכבה שכבה.
- **ה-worker:** ‏`WORKER_HEARTBEAT_URL` (רשות), ‏`WORKER_HEARTBEAT_SECONDS=60`, ‏`AI_MONTHLY_ALERT_USD` (רשות, ‏float > 0). חודש = חודש קלנדרי ב-UTC, כמו מגבלות ההוצאה של Anthropic.
- **המחירון ב-`app/domain/ai_cost.py`** (דולר למיליון tokens, מ-platform.claude.com/docs/en/about-claude/pricing, נבדק ב-1.12.2026):
  - ‏`claude-sonnet-5-5`: input 2.00, output 10.00, cache write 2.50, cache read 0.10
  - ‏`claude-haiku-5-5`: input 0.10, output 0.50, cache write 0.125, cache read 0.01 (המחיר לפרומפט עד 100,000 tokens)
  - ‏`claude-opus-5-5`: input 4.00, output 20.00, cache write 5.00, cache read 0.20
  - מודל שלא ברשימה מחושב לפי המחיר של Opus, עם WARNING פעם אחת לכל מודל.
- **ה-API ב-production:** ‏`API_DOCS` לא מוגדר (false), ‏`CLIENT_IP_HEADER=Fly-Client-IP`, ‏`SENTRY_ENVIRONMENT=production`. ה-worker וה-API לא חולקים סודות.
- **שמות ב-GitHub:** secrets: ‏`PROD_MIGRATION_DATABASE_URL`, ‏`FLY_API_TOKEN_API`, ‏`FLY_API_TOKEN_WORKER`, ‏`CLOUDFLARE_API_TOKEN`, ‏`SENTRY_AUTH_TOKEN`, ‏`BACKUP_HEARTBEAT_URL`. ‏variables (ציבוריים): ‏`CLOUDFLARE_ACCOUNT_ID`, ‏`CF_PAGES_PROJECT`, ‏`FLY_APP_API`, ‏`FLY_APP_WORKER`, ‏`VITE_SUPABASE_URL`, ‏`VITE_SUPABASE_PUBLISHABLE_KEY`, ‏`VITE_API_URL`, ‏`VITE_VAPID_PUBLIC_KEY`, ‏`VITE_SENTRY_DSN`, ‏`SENTRY_ORG`, ‏`SENTRY_PROJECT_WEB`, ‏`BACKUP_AGE_RECIPIENT`.
- **אין מיגרציה ב-S21.** אם משימה מגלה שהיא חייבת אחת, היא עוצרת ומדווחת. המספר יהיה הבא אחרי מה שיש ב-`main` כשהמשימה מתחילה.
- **הבדיקות המלאות לפני כל commit:** ב-`api/`: ‏`uv run ruff check .`, ‏`uv run ruff format --check .`, ‏`uv run mypy`, ‏`uv run pytest`. ב-`web/`: ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm test`, ‏`npm run build`.
- **commit:** בעברית, מונחים באנגלית, `git add` לפי שם. באג שלא קשור למשימה נרשם ב"באגים שנרשמו" ב-artifact, ולא מתוקן.

## סדר ותלות

```
שלב A, קוד (מפתח + סוקר, נבדק מקומית). רץ אחרי מיזוג S47:
  1 → 2 → 3 → 4 → 5 → 6 → 7 → 8      (api/; ‏2 ו-4 נוגעות ב-main.py/auth.py, לכן ברצף)
  9 → 10                               (web/; אפשר במקביל ל-api, אבל ברצף ביניהן כי שתיהן נוגעות ב-vite.config.ts)
  11 (אחרי 8 ו-10) → 12 → 13
שלב B, שירותים (אייל + המנהל), אחרי ש-A מוזג ל-main:
  14 (אייל: החלטות, קניות, חשבונות) → 15 (דומיין, רק אם 1ב) → 16 (Supabase) → 17 (Google)
  → 18 (סודות) → 19 (פריסה ראשונה ובדיקת עשן) → 20 (ניטור והתראות) → 21 (שחזור) → 22 (הסבב בטלפון)
```

השמות של שלב B הם "מבצע: אייל" (הוא לוחץ ומקליד, והמנהל מסביר צעד אחר צעד), "מבצע: המנהל" (בדפדפן או בטרמינל, בלי סודות), או "מבצע: מפתח" (סוכן `developer`).

---

### Task 1: ‏API: כיבוי `/docs`, security headers ו-`/health/ready`

**מודל: `sonnet`**: שינוי מוגדר היטב בשלושה מקומות, עם בדיקות ישירות.

**קבצים:** `api/app/config.py`, ‏`api/app/main.py`, ‏`api/app/routers/health.py`, ‏`api/app/db/pool.py`, ‏`api/app/errors.py` (רק אם צריך helper ל-headers), ‏`api/.env.example`, בדיקות: ‏`api/tests/test_health.py`, ‏`api/tests/test_security_headers.py` (חדש), ‏`api/tests/test_config.py`.

**בדיקות קודם:**
1. `create_app(Settings(..., api_docs=False))`: ‏`GET /docs`, ‏`GET /redoc`, ‏`GET /openapi.json` → 404. עם `api_docs=True` → 200.
2. ברירת המחדל של `Settings().api_docs` היא `False`.
3. כל תשובה (גם 404, גם 500 מ-`CatchAllMiddleware`, וגם preflight של CORS) כוללת בדיוק:
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: no-referrer`
   - `X-Frame-Options: DENY`
   - `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`
   - `Strict-Transport-Security: max-age=31536000`
   - `Cache-Control: no-store`, אלא אם ה-handler כבר קבע `Cache-Control`.
4. `GET /health/ready` עם מסד פעיל → 200 ‏`{"status": "ok", "database": "ok"}`. בלי `database_url` → ‏503 ‏problem `database_unavailable`. כשהמסד לא עונה (pool שה-`ping` שלו זורק או חורג מ-2 שניות) → 503 ‏`database_unavailable`. ‏`/health` נשאר `{"status": "ok"}` בלי מסד.

**מימוש:**
- `Settings.api_docs: bool = False`. ב-`create_app`: ‏`FastAPI(..., docs_url="/docs" if settings.api_docs else None, redoc_url=... , openapi_url="/openapi.json" if settings.api_docs else None)`.
- middleware קטן ל-headers (ASGI טהור, כמו `CatchAllMiddleware`), שנוסף כך שהוא עוטף גם את התשובה של `CatchAllMiddleware` וגם את CORS. ההערה בקוד מסבירה את הסדר.
- `Database.ping(timeout: float = 2.0) -> None`: לוקח חיבור מה-pool עם `timeout`, מריץ `SELECT 1`, וזורק כשנכשל. ה-router מתרגם לכשל `database_unavailable`.
- ב-`api/.env.example`: שורת `API_DOCS=true` עם הערה: "Local only: the interactive docs at /docs. Never set in production."

**מוכן כש:** הבדיקות עוברות. כל ארבע בדיקות `api/` ירוקות. ‏`curl -i localhost:8000/health/ready` מקומית מראה את ה-headers.

---

### Task 2: ‏API: הגבלת קצב

**מודל: `opus`**: ‏middleware אסינכרוני עם מונים בזיכרון, מפתח לפי IP מאחורי proxy, ושילוב באימות. קל לטעות בסדר ה-middleware או בניקוי הזיכרון.

**קבצים:** `api/app/ratelimit.py` (חדש), ‏`api/app/config.py`, ‏`api/app/main.py`, ‏`api/app/auth.py`, ‏`api/app/errors.py`, ‏`web/src/i18n/en.ts` (שורה אחת ב-`codes`), בדיקות: ‏`api/tests/test_ratelimit.py` (חדש), ‏`web/src/i18n/codes.test.ts` (אם קיים מבחן שעובר על כל הקודים, להוסיף שם).

**הערכים:** ראו Global Constraints (600 / 300 / 60 לדקה, ‏0 מכבה).

**בדיקות קודם** (עם שעון מוזרק, בלי `sleep`):
1. שכבת IP: ‏601 בקשות מאותו IP בתוך 60 שניות → הבקשה ה-601 מקבלת 429, ‏`Content-Type: application/problem+json`, ‏`code: "rate_limited"`, header ‏`Retry-After` עם מספר שניות שלם ≥ 1, וגם headers של CORS ל-origin מורשה. אחרי שהחלון זז, בקשות עוברות שוב.
2. ‏`/health`, ‏`/health/ready` ו-`OPTIONS` לא נספרים ולא נחסמים.
3. ‏`CLIENT_IP_HEADER="Fly-Client-IP"`: המפתח הוא ערך ה-header. בלי ההגדרה: ‏`request.client.host`. כשההגדרה קיימת וה-header חסר, המפתח הוא `request.client.host` (לא מפתח משותף ריק).
4. שכבת משתמש (ב-`get_current_user`, אחרי אימות ה-token): ‏301 בקשות GET של אותו משתמש בדקה → 429. ‏61 כתיבות (POST, ‏PATCH, ‏DELETE) → 429, כשבקשות GET עדיין עוברות. שני משתמשים מאותו IP לא חוסמים זה את זה בשכבת המשתמש.
5. ערך 0 מכבה את השכבה שלו.
6. ניקוי: מפתח שלא נראה 10 דקות נמחק. מעל 10,000 מפתחות, הישן ביותר יוצא קודם. הזיכרון חסום.
7. הבדיקות הקיימות לא נשברות. כל `create_app` מקבל limiter חדש, כך שבדיקות לא משפיעות זו על זו.

**מימוש:**
- `SlidingWindowLimiter(limit: int, window_seconds: float = 60, clock)`: ‏deque של זמנים לכל מפתח, או מונה בשני חלונות. ‏`hit(key) -> float | None` מחזיר את מספר השניות להמתנה, או None. ‏thread-safe עם `threading.Lock`, כי `get_current_user` רץ ב-threadpool של FastAPI כשה-endpoint סינכרוני.
- middleware ל-IP שנוסף **בתוך** CORS (כמו `CatchAllMiddleware`), ומחזיר את ה-problem באותה צורה כמו `register_error_handlers`, דרך helper משותף ב-`errors.py`.
- `get_current_user`: אחרי `verifier.verify`, קורא ל-`request.app.state.user_limiter.check(user.id, request.method)`. כשיש חריגה: ‏`ApiError("rate_limited", headers={"Retry-After": str(seconds)})`.
- `PROBLEMS["rate_limited"] = Problem(429, "You're going a bit fast for me. Give me a few seconds and try again.")`.
- `en.ts` ‏→ `codes.rate_limited` בנוסח שב-Global Constraints. ‏`codes.ts` לא משתנה (ה-`default` מחזיר `en.codes[code]`). לוודא ש-`shouldRetry` לא מנסה שוב על 429 (הוא כבר לא מנסה על 4xx).

**מוכן כש:** כל הבדיקות עוברות ב-`api/` וב-`web/`. בהערה בראש `ratelimit.py`: למה בזיכרון (מכונה אחת), ומה עושים כשמוסיפים מכונות.

---

### Task 3: מגבלת ההוצאה של Anthropic ממופה ל-`ai_no_credit`

**מודל: `sonnet`**: שינוי קטן בפונקציה אחת, אבל הבדיקות צריכות לבנות שגיאות של ה-SDK בצורה נכונה.

**קבצים:** `api/app/ai/client.py`, ‏`api/tests/ai/` (קובץ הבדיקות הקיים של `client.py`; לחפש `_is_no_credit` או `ai_no_credit`).

**הרקע:** לפי platform.claude.com/docs/en/api/rate-limits (נבדק ב-1.12.2026): מגבלה שהארגון קבע לעצמו מחזירה **400** ‏`invalid_request_error`, והודעה שמתחילה ב-`You have reached your specified API usage limits` (או `You have reached your specified workspace API usage limits`). התקרה של ה-tier מחזירה **429** ‏`rate_limit_error` עם `error.details.error_code == "enforced_spend_limit_reached"`, בלי `retry-after`. היום הראשונה נופלת ל-`ai_rejected`. השנייה נתפסת רק אם ה-SDK זורק `EnforcedSpendLimitReachedError`.

**בדיקות קודם:**
1. 400 עם ההודעה `You have reached your specified API usage limits. You will regain access on ...` → ‏`AiError("ai_no_credit")`, ורשומת ERROR ‏`claude account has no credit`.
2. אותו דבר עם `specified workspace API usage limits`.
3. 429 עם body ‏`{"type":"error","error":{"type":"rate_limit_error","message":"...","details":{"error_code":"enforced_spend_limit_reached"}}}` → ‏`ai_no_credit`, **לא** `ai_unavailable` עם retry.
4. 429 רגיל של rate limit → עדיין `ai_unavailable` עם `retry=True`.
5. 400 אחר → עדיין `ai_rejected`.

**מימוש:** ב-`_is_no_credit`: ההשוואה בלי רישיות. ל-400: ‏`"credit balance" in message` או `message.startswith("you have reached your specified")`. ל-429: ‏`_error_field(body, "details")` הוא dict ו-`error_code == "enforced_spend_limit_reached"`.

**מוכן כש:** הבדיקות עוברות, וכל בדיקות `api/` ירוקות.

---

### Task 4: ‏Sentry ב-API וב-worker, בלי מידע אישי

**מודל: `opus`**: פרטיות. צריך להבין מאיפה תוכן משתמש יכול לדלוף (DETAIL של psycopg, כתובות Storage, גוף בקשה, משתנים מקומיים) ולבדוק כל אחד מהם.

**קבצים:** `api/pyproject.toml` ו-`api/uv.lock` (‏`uv add "sentry-sdk[fastapi]"`), ‏`api/app/observability.py` (חדש), ‏`api/app/config.py`, ‏`api/app/main.py` (קריאה ל-init לפי `settings.sentry_dsn`), ‏`api/app/auth.py` (‏`set_user` עם id בלבד), ‏`api/app/jobs/__main__.py`, ‏`api/.env.example`, בדיקות: ‏`api/tests/test_observability.py` (חדש).

**הגדרות חדשות ב-`Settings`:** ‏`sentry_dsn: str | None = None` (ריק = כבוי), ‏`sentry_environment: str = "development"`, ‏`sentry_release: str | None = None`. ב-`.env.example` עם הערה: "Empty means errors are not sent to Sentry. Production sets the DSN of the api project."

**בדיקות קודם** (על הפונקציות הטהורות `scrub_event(event, hint)` ו-`scrub_breadcrumb(crumb, hint)`, בלי רשת):
1. event עם `request.data`, ‏`request.cookies`, ‏`request.query_string`, ‏`request.headers["Authorization"]` → כולם יוצאים. ‏`request.url` בלי query.
2. event עם `user = {"id": "u1", "email": "a@b.c", "ip_address": "1.2.3.4"}` → ‏`{"id": "u1"}`.
3. חריגה מסוג `psycopg.errors.UniqueViolation` עם הודעה שכוללת `Key (name)=(Calculus)` → ‏`exception.values[*].value` הופך ל-`UniqueViolation (23505)`, ו-`Calculus` לא מופיע באף מקום ב-event (בודקים `json.dumps(event)`).
4. breadcrumb מסוג `httplib` / `http` עם URL של Storage → ‏`None` (נזרק). ‏breadcrumb של logging נשאר.
5. `init_sentry(settings, component="api")` כש-`sentry_dsn` הוא None → לא קורא ל-`sentry_sdk.init` (mock). עם DSN → קורא עם `send_default_pii=False`, ‏`include_local_variables=False`, ‏`max_request_body_size="never"`, ‏`traces_sample_rate=0.0`, ‏`environment`, ‏`release`, ‏`before_send=scrub_event`, ‏`before_breadcrumb=scrub_breadcrumb`, ותגית `component`.
6. בדיקה אחת מקצה לקצה עם transport מזויף (`sentry_sdk.init(transport=...)` ב-fixture): ‏endpoint שזורק חריגה → event אחד, בלי Authorization ובלי גוף.

**מימוש:**
- `init_sentry(settings, component: Literal["api", "worker"])`. ‏`LoggingIntegration(level=logging.INFO, event_level=logging.ERROR)`, כך שכל `logger.error` (‏"claude account has no credit", ‏"delete_account failed for good", ההתראה של Task 6) הופך ל-issue.
- API: הקריאה בתוך `create_app`, רק כש-`settings.sentry_dsn` מוגדר. בבדיקות הוא ריק, אז אין השפעה.
- worker: ב-`main()` אחרי `Settings()`.
- `auth.get_current_user`: ‏`sentry_sdk.set_user({"id": str(user.id)})` אחרי אימות (no-op כש-Sentry כבוי).

**מוכן כש:** הבדיקות עוברות. כל בדיקות `api/` ירוקות. בדיקה ידנית מקומית עם DSN של פרויקט בדיקה **נדחית ל-Task 19** (אין עדיין חשבון).

---

### Task 5: ‏worker: ‏heartbeat לבדיקת התקינות

**מודל: `sonnet`**: ‏thread עם `stop` כמו ה-ticker הקיים, ובדיקות עם שעון מוזרק.

**קבצים:** `api/app/jobs/ops.py` (חדש), ‏`api/app/jobs/worker.py` (חותמת `last_progress_at`), ‏`api/app/jobs/__main__.py`, ‏`api/app/config.py`, ‏`api/.env.example`, בדיקות: ‏`api/tests/jobs/test_ops.py` (חדש).

**הגדרות:** ‏`worker_heartbeat_url: SecretStr | None = None` (ה-URL הוא בעצם סוד: מי שמחזיק אותו יכול להעמיד פנים שה-worker חי), ‏`worker_heartbeat_seconds: float = Field(default=60, gt=0)`.

**בדיקות קודם:**
1. `Worker.last_progress_at` מתעדכן בתחילת כל סבב של `run_forever` (גם כשאין עבודה) ובכל keepalive מוצלח של עבודה ארוכה (חידוש ה-lock), כך ש-PDF שנקרא או ניתוח שרץ זמן רב לא נחשב תקוע.
2. `OpsLoop.tick(now)` שולח GET ל-URL רק כש:
   (א) `now - worker.last_progress_at <= 300` שניות, וגם
   (ב) ה-thread של התזכורות חי כשה-Push מוגדר (`ticker_thread.is_alive()`).
   אחרת לא שולח, ורושם WARNING ‏`heartbeat skipped: worker loop stale` או `heartbeat skipped: reminders thread is not running`.
3. כשל ברשת או סטטוס ≠ 2xx → ‏WARNING ‏`heartbeat failed: <ExceptionName or status>`, **בלי** ה-URL. הלולאה ממשיכה.
4. בלי `worker_heartbeat_url` לא נוצר thread, ויש שורת INFO ‏`heartbeat not configured`.
5. `stop.set()` עוצר את ה-thread תוך `worker_heartbeat_seconds`, וה-thread נאסף (`join`) ב-`finally` של `main`, כמו ה-ticker.

**מימוש:** ‏`OpsLoop(settings, worker, ticker_thread, stop, http_client, clock)`, עם לולאה `while not stop.wait(interval)`. ‏HTTP דרך `httpx2` (כבר תלות), ‏timeout של 10 שניות. ה-thread לא daemon, כמו ה-ticker. ב-`.env.example`: ‏`WORKER_HEARTBEAT_URL=` עם הערה ("Better Stack heartbeat URL; empty means no heartbeat. Treat it as a secret.").

**מוכן כש:** הבדיקות עוברות, וכל בדיקות `api/` ירוקות.

---

### Task 6: ‏worker: התראה על הוצאת AI חודשית

**מודל: `sonnet`**: שאילתת סכום, מחירון קבוע ו"פעם ביום". הלוגיקה פשוטה וההגדרות מדויקות כאן.

**תלוי ב:** Task 5 (‏`OpsLoop`).

**קבצים:** `api/app/domain/ai_cost.py` (חדש), ‏`api/app/jobs/ops.py`, ‏`api/app/config.py`, ‏`api/.env.example`, בדיקות: ‏`api/tests/test_ai_cost.py` (חדש), ‏`api/tests/jobs/test_ops.py` (עם Postgres המקומי, כמו שאר בדיקות ה-jobs).

**הגדרה:** ‏`ai_monthly_alert_usd: float | None = Field(default=None, gt=0)`.

**בדיקות קודם:**
1. `estimate_usd(model, input, output, cache_creation, cache_read)` לפי המחירון ב-Global Constraints. למשל Sonnet עם 1,000,000 input ו-100,000 output = ‏`2.00 + 1.00 = 3.00`. מודל לא מוכר → מחיר Opus ו-WARNING אחד לכל מודל לכל תהליך.
2. `month_to_date_usd(conn, now)` סוכם רק שורות `app.ai_usage` עם `created_at >= date_trunc('month', now AT TIME ZONE 'UTC')`, לפי מודל.
3. `OpsLoop` בודק את ההוצאה פעם בשעה (לא בכל heartbeat). כשהסכום ≥ `ai_monthly_alert_usd`, הוא רושם **ERROR** פעם אחת לכל יום UTC: ‏`ai spend alert: about $%.2f this month, alert line $%.2f`. בלי מזהי משתמשים.
4. אותו יום → אין ERROR שני. יום חדש ועדיין מעל → ERROR שוב.
5. בלי `ai_monthly_alert_usd` → לא נפתח חיבור למסד בשביל זה.
6. כשל במסד → ‏WARNING ‏`ai spend check failed: <ExceptionName>`, והלולאה ממשיכה.

**מימוש:** החיבור הוא `WORKER_DATABASE_URL` (‏owner, שכבר כותב ל-`ai_usage`), חיבור קצר לכל בדיקה. בראש `ai_cost.py`: הערה עם הקישור לדף המחירים ותאריך הבדיקה, ושההערכה נמוכה מהאמת אחרי מחיקת חשבון (השורות נמחקות בגלל ה-cascade).

**מוכן כש:** הבדיקות עוברות, וכל בדיקות `api/` ירוקות.

---

### Task 7: מיגרציות: חסימת downgrade ב-production

**מודל: `sonnet`**: שינוי קטן ב-`migrations/env.py` שצריך לבדוק דרך ה-API של Alembic.

**קבצים:** `api/migrations/env.py`, בדיקות: ‏`api/tests/db/test_migrations_guard.py` (חדש; לבדוק איך הבדיקות הקיימות ב-`api/tests/db/` מריצות Alembic ולהשתמש באותו fixture).

**בדיקות קודם:**
1. עם משתנה סביבה `STUDYFLOW_ENV=production`: ‏`command.downgrade(cfg, "-1")` נכשל **לפני** שינוי כלשהו במסד, עם הודעה שמכילה `downgrade is blocked in production`. ‏`app.alembic_version` נשאר כמו שהיה.
2. עם `STUDYFLOW_ENV=production`: ‏`command.upgrade(cfg, "head")` עובד.
3. בלי המשתנה (וגם עם `development`): הבדיקה הקיימת של "הלוך וחזור" עוברת כמו קודם.

**מימוש:** ב-`run_migrations_online`, לפני `context.run_migrations()`: לזהות downgrade דרך `context.get_context()`. אם זה קשה לפני הריצה, להעביר ל-`context.configure` ‏`on_version_apply` שזורק כש-`step.is_upgrade` שקרי, ולוודא שהכול רץ בטרנזקציה אחת (`transaction_per_migration=False`, ברירת המחדל), כך שהזריקה מבטלת. לבחור את הדרך שהבדיקה הראשונה מוכיחה. הערה בקוד: למה (‏downgrade ב-production מוחק נתונים, ו-0001 יוצר את התפקידים).

**מוכן כש:** הבדיקות עוברות, וכל בדיקות `api/` ירוקות.

---

### Task 8: ‏Dockerfile, שתי אפליקציות Fly, ובדיקת קונטיינר ב-CI

**מודל: `sonnet`**: תצורה מוכרת. אין Docker במק, ולכן האימות רץ ב-CI.

**תלוי ב:** Tasks 1–7 (ה-image מריץ את הקוד שלהן).

**קבצים:** `api/Dockerfile`, ‏`api/.dockerignore`, ‏`api/fly.api.toml`, ‏`api/fly.worker.toml`, ‏`.github/workflows/api.yml` (job חדש `image`).

**Dockerfile:**
- בסיס `python:3.14-slim@sha256:<digest>`. ‏uv מ-`COPY --from=ghcr.io/astral-sh/uv:<version>@sha256:<digest> /uv /uvx /bin/`, באותה גרסה ש-`setup-uv` מתקין ב-CI (לפי `required-version` ב-`pyproject.toml`).
- `uv sync --locked --no-dev --no-install-project` בשכבה נפרדת (cache), ואחר כך העתקת `app/`, ‏`migrations/` ו-`alembic.ini`. **לא** `eval/` ולא `tests/`.
- משתמש לא-root (`useradd --uid 10001 app`), ‏`ENV PYTHONUNBUFFERED=1 PATH=/app/.venv/bin:$PATH`.
- `ARG SENTRY_RELEASE` → `ENV SENTRY_RELEASE=$SENTRY_RELEASE`.
- `CMD` ברירת מחדל: ‏`uvicorn app.main:create_app --factory --host 0.0.0.0 --port 8000 --no-server-header`.
- `.dockerignore`: ‏`.env`, ‏`.venv`, ‏`eval/`, ‏`tests/`, ‏`**/__pycache__`, ‏`.mypy_cache`, ‏`.pytest_cache`, ‏`.ruff_cache`.

**`fly.api.toml`:** ‏`app` מתוך משתנה בזמן הפריסה (`--app`), ‏`primary_region = "fra"`. ‏`[http_service]`: ‏`internal_port = 8000`, ‏`force_https = true`, ‏`auto_stop_machines = "off"`, ‏`min_machines_running = 1`. ‏`[[http_service.checks]]`: ‏`path = "/health"`, ‏`interval = "15s"`, ‏`timeout = "5s"`. ‏`[[vm]]`: ‏`memory = "512mb"`, ‏`cpu_kind = "shared"`, ‏`cpus = 1`. ‏`[env]`: ‏`CLIENT_IP_HEADER = "Fly-Client-IP"`, ‏`SENTRY_ENVIRONMENT = "production"`. **אין סודות בקובץ.**

**`fly.worker.toml`:** אותו build. ‏`[processes] worker = "python -m app.jobs"`, בלי `http_service`, ‏`[[vm]] memory = "1gb"`, ‏`[env] SENTRY_ENVIRONMENT = "production"`. הערה: ‏1GB בגלל קריאת PDF סרוקים. אחרי שבוע של מדדים ב-Fly אפשר לנסות 512MB.

**job ‏`image` ב-`api.yml`** (‏ubuntu-24.04, Docker קיים ב-runner): ‏`docker build -t studyflow-api api`, אחר כך `docker run -d -p 8000:8000 -e SUPABASE_URL=https://example.supabase.co studyflow-api`, המתנה עד 30 שניות ל-`curl -fsS localhost:8000/health`, ‏`curl -o /dev/null -w '%{http_code}' localhost:8000/docs` = ‏`404`, ובדיקה שהתהליך רץ כ-uid 10001 (`docker exec ... id -u`). וגם `docker run --rm studyflow-api python -c "import app.jobs.__main__"`.

**מוכן כש:** ה-job ‏`image` ירוק ב-push של הענף, וה-image לא מכיל `eval/`, ‏`tests/` ו-`.env` (‏`docker run --rm studyflow-api ls /app`).

---

### Task 9: ‏web: ‏Sentry בלי מידע אישי

**מודל: `opus`**: פרטיות בדפדפן. כתובת החזרה מ-Google נושאת tokens ב-fragment, ושמות מבחנים יכולים להופיע בטקסט של לחיצות.

**קבצים:** `web/package.json` ו-`web/package-lock.json` (‏`npm install @sentry/react`), ‏`web/src/observability/sentry.ts` (חדש) ו-`sentry.test.ts`, ‏`web/src/config/env.ts` ו-`env.test.ts`, ‏`web/src/main.tsx`, ‏`web/src/app/AppErrorBoundary.tsx`, ‏`web/vite.config.ts` (קבוצת chunk ‏`sentry`), ‏`web/.env.example`.

**env חדשים (רשות):** ‏`VITE_SENTRY_DSN`, ‏`VITE_SENTRY_ENVIRONMENT` (ברירת מחדל `development`), ‏`VITE_RELEASE`. ‏`WebEnv` מקבל `sentryDsn: string | null`, ‏`sentryEnvironment: string`, ‏`release: string | null`. ‏DSN שאינו `https://...@...` → ‏`EnvError` עם הודעה ברורה.

**בדיקות קודם** (על `scrubEvent` ו-`scrubBreadcrumb` הטהורות):
1. `event.request.url = 'https://x.pages.dev/auth/callback#access_token=abc&refresh_token=def'` → ‏`'https://x.pages.dev/auth/callback'`. כך גם עם `?code=...`.
2. `event.user` → רק `{ id }`.
3. breadcrumbs עם `category` ‏`ui.click`, ‏`ui.input`, ‏`console` → ‏`null`.
4. breadcrumbs ‏`fetch`, ‏`xhr` ו-`navigation` → ה-URLs (‏`data.url`, ‏`data.from`, ‏`data.to`) בלי query ובלי fragment.
5. `initSentry(env)` כש-`sentryDsn` הוא null → לא קורא ל-`Sentry.init` (mock). עם DSN → נקרא עם `sendDefaultPii: false`, ‏`tracesSampleRate: 0`, בלי Replay integration, ‏`environment`, ‏`release`, ‏`beforeSend`, ‏`beforeBreadcrumb`.
6. `AppErrorBoundary.componentDidCatch` קורא ל-`Sentry.captureException(error)` (mock), וההתנהגות הקיימת שלו לא משתנה.

**מימוש:**
- `main.tsx`: ‏`initSentry(env)` מיד אחרי `readEnv`, לפני `createRoot`. כשה-env שבור לא מאתחלים.
- מזהה המשתמש: ‏`Sentry.setUser({ id })` כשה-session משתנה, ו-`Sentry.setUser(null)` ביציאה, דרך מאזין ל-`auth.onAuthStateChange` שנרשם ב-`initSentry` או ב-`main.tsx` (לא בתוך קומפוננטה של מסך). אם זה מחייב לגעת בקובץ ש-S58 משנה, משאירים את ה-web בלי user, וכותבים את זה ב-commit.
- `vite.config.ts`: ‏`{ name: 'sentry', test: /[\\/]node_modules[\\/]@sentry[\\/]/ }` ב-`codeSplitting.groups`.
- `web/.env.example`: שלוש השורות עם הערה ("Optional: errors go to Sentry only when the DSN is set. The DSN is public by design.").

**מוכן כש:** הבדיקות עוברות. ארבע בדיקות `web/` ירוקות. ב-`npm run build` אין chunk מעל 500kB, וגודל ה-chunk ‏`sentry` אחרי gzip נכתב בדוח של המפתח.

---

### Task 10: ‏web: ‏CSP ו-security headers בקובץ `_headers`

**מודל: `opus`**: ‏CSP שגוי שובר את האתר בשקט (כניסה, העלאה, Push, Wake Lock). צריך לחשב hash מהקובץ הסופי ולדעת מה לא לחסום.

**תלוי ב:** Task 9 (ה-origin של Sentry נכנס ל-`connect-src`).

**קבצים:** `web/src/pwa/headers.ts` (חדש, פונקציה טהורה) ו-`headers.test.ts`, ‏`web/vite.config.ts` (plugin ‏`securityHeaders()` שכותב `dist/_headers` ב-`closeBundle`).

**הקובץ שנוצר** (`dist/_headers`, בפורמט של Cloudflare Pages; ‏`<…>` נגזר מה-env של ה-build):
```
/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'sha256-<theme boot>' 'sha256-<boot fallback>'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' <VITE_API_URL origin> <VITE_SUPABASE_URL origin> <Sentry ingest origin, if DSN>; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'; upgrade-insecure-requests
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  X-Frame-Options: DENY
/index.html
  Cache-Control: no-cache
/sw.js
  Cache-Control: no-cache
/manifest.webmanifest
  Cache-Control: no-cache
/assets/*
  Cache-Control: public, max-age=31536000, immutable
```

**החלטות בתוך הקובץ (להעתיק כהערה ל-`headers.ts`):**
- `style-src 'unsafe-inline'`: ה-boot fallback ב-`index.html` משתמש ב-`setAttribute('style', ...)`, ו-React כותב `style`. הסיכון קטן, כי אין הזרקת HTML (‏`dangerouslySetInnerHTML` אסור).
- **לא** מגבילים `screen-wake-lock` ב-Permissions-Policy (מסך המיקוד, S42).
- ה-origin של Sentry נגזר מה-host של ה-DSN (למשל `https://o123.ingest.de.sentry.io`).
- `upgrade-insecure-requests` ו-HSTS נכתבים רק כש-`VITE_API_URL` הוא https. ב-build מקומי עם `http://localhost:8000` ה-CSP כולל את ה-origin הזה, בלי השניים האלה.

**בדיקות קודם:**
1. `inlineScriptHashes(html)` מחזיר `sha256-<base64>` לכל `<script>` בלי `src`, לפי התוכן המדויק בין התגיות. שינוי של תו אחד משנה את ה-hash. ‏`<script type="module" src=...>` לא נספר.
2. `buildHeaders({ html, apiUrl, supabaseUrl, sentryDsn })` מחזיר את הטקסט למעלה בדיוק (snapshot מפורש בבדיקה, לא קובץ snapshot).
3. בלי DSN אין origin של Sentry. ‏URL עם נתיב (`https://api.x.dev/v1`) נותן רק origin.
4. בדיקת אינטגרציה: אחרי `npm run build`, סקריפט בדיקה (‏vitest שקורא את `dist/`) מוודא שיש `dist/_headers`, ושכל סקריפט inline ב-`dist/index.html` מופיע ב-hash שב-CSP.

**מוכן כש:** הבדיקות עוברות, ‏`npm run build` מייצר `dist/_headers`, וארבע בדיקות `web/` ירוקות. בדיקה בדפדפן אמיתי נעשית ב-Task 19 (‏`vite preview` לא קורא `_headers`).

---

### Task 11: ‏workflow פריסה (`deploy.yml`)

**מודל: `sonnet`**: ‏workflow עם שלושה jobs ברצף, בלי לוגיקה מסובכת, אבל עם הרבה שמות שחייבים להתאים.

**תלוי ב:** Task 8 (‏Dockerfile ו-`fly.*.toml`) ו-Task 10 (`_headers`). אם `@sentry/vite-plugin` נכנס, גם Task 9.

**קבצים:** `.github/workflows/deploy.yml` (חדש), ‏`web/vite.config.ts` (העלאת source maps ל-Sentry, רק כש-`SENTRY_AUTH_TOKEN` קיים).

**ההגדרה:**
- `on: workflow_dispatch` עם input ‏`target` (choice: `all` | `migrate-only`, ברירת מחדל `all`). ‏`concurrency: { group: deploy, cancel-in-progress: false }`. כל job: ‏`if: github.ref == 'refs/heads/main'`.
- **job ‏`migrate`:** ‏setup-uv (כמו ב-`api.yml`), ‏`uv sync --locked`, ואז `uv run alembic upgrade head` עם `env: MIGRATION_DATABASE_URL: ${{ secrets.PROD_MIGRATION_DATABASE_URL }}`, ‏`STUDYFLOW_ENV: production`. הערה: הכתובת היא של ה-session pooler (‏IPv4, פורט 5432), כי ל-runners של GitHub אין IPv6.
- **job ‏`api`** (‏`needs: migrate`, ‏`if: inputs.target == 'all'`): ‏`superfly/flyctl-actions/setup-flyctl` מוצמד ל-SHA. אחר כך `flyctl deploy api --config api/fly.api.toml --app ${{ vars.FLY_APP_API }} --remote-only --build-arg SENTRY_RELEASE=${{ github.sha }}` עם `FLY_API_TOKEN: ${{ secrets.FLY_API_TOKEN_API }}`, ואותו דבר ל-worker עם `fly.worker.toml`, ‏`vars.FLY_APP_WORKER` ו-`secrets.FLY_API_TOKEN_WORKER`. ה-API קודם, ה-worker אחריו.
- **job ‏`web`** (‏`needs: api`): ‏setup-node כמו ב-`web.yml`, ‏`npm ci`, ‏`npm run build` עם `env`: כל ה-`VITE_*` מ-`vars`, ‏`VITE_SENTRY_ENVIRONMENT: production`, ‏`VITE_RELEASE: ${{ github.sha }}`, ‏`SENTRY_AUTH_TOKEN: ${{ secrets.SENTRY_AUTH_TOKEN }}`, ‏`SENTRY_ORG: ${{ vars.SENTRY_ORG }}`, ‏`SENTRY_PROJECT: ${{ vars.SENTRY_PROJECT_WEB }}`. אחר כך `cloudflare/wrangler-action` מוצמד ל-SHA עם `command: pages deploy web/dist --project-name=${{ vars.CF_PAGES_PROJECT }} --branch=main`, ‏`apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}`, ‏`accountId: ${{ vars.CLOUDFLARE_ACCOUNT_ID }}`.
- **source maps:** ‏`@sentry/vite-plugin` (devDependency) ב-`vite.config.ts`, פעיל רק כש-`process.env.SENTRY_AUTH_TOKEN` קיים, עם `sourcemaps.filesToDeleteAfterUpload: ['dist/**/*.map']`, כך שה-maps לא מוגשים לציבור. ‏`build.sourcemap: 'hidden'` רק במצב הזה. ב-build מקומי וב-CI הרגיל אין maps ואין העלאה.
- בסוף ה-job ‏`web`: ‏`curl -fsS "${{ vars.VITE_API_URL }}/health/ready"` ובדיקה שה-headers של האתר כוללים `content-security-policy` (‏`curl -sI https://<project>.pages.dev`). כתובת האתר כ-variable ‏`WEB_URL`, להוסיף לרשימת ה-variables ב-runbook.

**בדיקות:** אין בדיקות יחידה. ‏`actionlint` מקומית (`brew install actionlint` אם חסר; זו לא תלות של הריפו) עובר נקי. בדיקה שה-build הרגיל לא מייצר `*.map` בלי token: ‏`npm run build && ! ls dist/assets/*.map`.

**מוכן כש:** ‏`actionlint .github/workflows/deploy.yml` נקי, כל בדיקות `web/` ירוקות, והקובץ לא מכיל אף ערך סודי. הריצה האמיתית ב-Task 19.

---

### Task 12: ‏workflow גיבוי וסקריפט בדיקת שחזור

**מודל: `sonnet`**: ‏pg_dump, ‏age ו-artifact הם צעדים מוכרים. בסקריפט השחזור יש אי-ודאות לגבי ה-shim, ולכן יש לו דרך חלופית מוגדרת.

**תלוי ב:** החלטה 4. ב-א וב-ג המשימה נכנסת (בג: ‏`cron` שבועי `'30 1 * * 0'` במקום יומי). ב-ב לבד: מדלגים, ורושמים את זה בתוכנית.

**קבצים:** `.github/workflows/backup.yml` (חדש), ‏`ops/backup/restore_check.sh` (חדש), ‏`ops/backup/README.md` (חדש, קצר, בעברית).

**`backup.yml`:**
- `on: schedule: [{ cron: '30 1 * * *' }]` (‏01:30 UTC, ‏03:30 או 04:30 בישראל) + `workflow_dispatch`. ‏`if: github.ref == 'refs/heads/main'`.
- צעדים: ‏`sudo apt-get install -y age`. ‏`docker run --rm postgres:17@sha256:<digest> pg_dump "$URL" --format=custom --no-owner --no-privileges --schema=app > app.dump`. ‏`... pg_dump "$URL" --format=custom --no-owner --no-privileges --table=auth.users --table=auth.identities > auth.dump`. ‏`counts.tsv`: שם טבלה ומספר שורות לכל טבלה ב-`app` ול-`auth.users` (שאילתת psql מאותו image). ‏`tar` של שלושתם. ‏`age -r "${{ vars.BACKUP_AGE_RECIPIENT }}" -o backup-$(date -u +%F).tar.age`. ‏`actions/upload-artifact` מוצמד ל-SHA עם `retention-days: 14`. בסוף: ‏`curl -fsS "${{ secrets.BACKUP_HEARTBEAT_URL }}"` (heartbeat יומי ב-Better Stack).
- `URL: ${{ secrets.PROD_MIGRATION_DATABASE_URL }}` (ה-owner: ‏`auth` נקרא רק כ-postgres). אף קובץ לא מוצפן לא נשמר כ-artifact. הקבצים הלא מוצפנים נמחקים בצעד `if: always()`.

**`ops/backup/restore_check.sh <backup.tar.age-decrypted-dir>`:** מקבל תיקייה שבה אייל כבר פענח את הגיבוי (‏`age -d` רץ אצלו, עם המפתח הפרטי שלו, ראו Task 21).
1. מסרב לכל `RESTORE_DATABASE_URL` שאינו localhost (כמו הבדיקות).
2. `DROP DATABASE IF EXISTS studyflow_restore_check` ואז `CREATE`.
3. מריץ את `api/tests/db/supabase_shim.sql` כדי ליצור את סכמת `auth`, את `auth.uid()` ואת התפקידים.
4. `pg_restore --no-owner --no-privileges --data-only auth.dump`. אם המבנה של `auth.users` ב-shim לא תואם, הדרך החלופית: ‏`pg_restore` של `auth.users` ו-`auth.identities` כולל מבנה, לתוך סכמה שנוצרה ריקה (בלי ה-shim לטבלאות האלה). המפתח מתעד בדוח באיזו דרך השתמש.
5. `pg_restore --no-owner --no-privileges app.dump`.
6. משווה את מספר השורות לכל טבלה ל-`counts.tsv`, ומדפיס `restore check: OK (<n> tables, <rows> rows)` או את הפערים, עם exit 1.

**בדיקות:** בדיקה מקומית מלאה של הסקריפט: לייצר `app.dump`, ‏`auth.dump` ו-`counts.tsv` מ-Postgres המקומי של הבדיקות, אחרי `alembic upgrade head` ו-seed קטן (משתמש אחד, מבחן אחד), ולהריץ את הסקריפט. ‏`actionlint` נקי ל-`backup.yml`.

**מוכן כש:** הסקריפט עובר מקומית על dump מקומי ומדפיס OK. ‏`actionlint` נקי. הריצה האמיתית ב-Task 21.

---

### Task 13: מסמכים: ‏runbook, מסמכי התכנון ומפת `docs/`

**מודל: `sonnet`**: כתיבה טכנית בעברית מתוך מה שנבנה, בלי טקסט למשתמש.

**תלוי ב:** Tasks 1–12.

**קבצים:** `docs/ops/production.md` (חדש), ‏`docs/README.md` (שורה ל-`docs/ops/`, ובטבלת "שאר הריפו" שורה ל-`ops/`), ‏`docs/spec/2026-11-18-production-polish-design.md` (סעיף 2: שורת "גיבויים" ושורת "כתובת" לפי ההחלטות של אייל מ-30.11 ומ-Task 14; שורת S21 בסעיף 4), ‏`docs/spec/2026-10-19-studyflow-v2-design.md` (7.12: אירוח, ניטור, גיבויים, סביבות; 7.11: הגבלת קצב ו-Sentry בלי מידע אישי), ‏`CLAUDE.md` (שורה אחת ברשימת המסמכים: "ייצור: `docs/ops/production.md`"), ‏`api/.env.example` ו-`web/.env.example` (לוודא שכל משתנה חדש מתועד).

**מה ב-`docs/ops/production.md`:**
1. התרשים מ"איך החלקים מתחברים" בתוכנית הזו.
2. טבלה של כל משתנה: שם, איפה הוא מוגדר (Fly api, ‏Fly worker, ‏GitHub secret, ‏GitHub variable, ‏Cloudflare), סודי או ציבורי, ומי מקליד אותו (אייל).
3. איך פורסים: ‏`gh workflow run deploy.yml -f target=all`, ומה בודקים אחרי.
4. איך מריצים רק מיגרציה (`-f target=migrate-only`), ולמה downgrade חסום.
5. החלפת סודות: ‏VAPID (מה קורה למנויים), סיסמת `studyflow_api`, מפתח Anthropic, ‏deploy tokens של Fly, מפתח הגיבוי.
6. שחזור מגיבוי: הצעדים של Task 21.
7. מה מתריע ולאן (Better Stack: ה-API, האתר, ה-worker והגיבוי; ‏Sentry: שגיאות, no credit, התראת הוצאה).
8. עלויות חודשיות ומתי עוברים ל-Pro (מהטבלה בתוכנית).

**מוכן כש:** הקישורים במסמכים עובדים (בדיקה ידנית של כל נתיב), ואין במסמכים שום ערך סודי.

---

### Task 14: אייל: החלטות, קניות ופתיחת חשבונות

**מבצע: אייל**, והמנהל מסביר צעד אחר צעד. **מודל: אין** (אין סוכן). **נקודת עצירה:** כל פריט בתשלום, אייל מאשר פריט ומחיר לפני שמתחילים.

1. אייל עונה על החלטות 1–7 (המנהל מציג אותן בכרטיס אחד).
2. **Fly.io** (תשלום, בערך 7$ לחודש): אייל פותח חשבון ב-fly.io, מוסיף כרטיס בעצמו, ויוצר שתי אפליקציות **מהטרמינל שלו**: ‏`fly apps create <שם>-api` ו-`fly apps create <שם>-worker`. אייל בוחר את השמות; הם נכנסים לכתובת הזמנית של ה-API.
3. **Cloudflare** (חינם): אייל פותח חשבון, ויוצר פרויקט Pages מסוג "Direct Upload" בשם שבחר (Workers & Pages ← Create ← Pages ← Upload assets; מעלים קובץ placeholder אחד כדי לסיים).
4. **Sentry** (חינם, Developer): אייל פותח חשבון באזור הנתונים של אירופה, ויוצר שני פרויקטים: `studyflow-api` (Python/FastAPI) ו-`studyflow-web` (React).
5. **Better Stack** (חינם): אייל פותח חשבון (Uptime).
6. **Supabase:** בארגון הקיים, פרויקט חדש `studyflow-prod`, אזור Frankfurt (‏eu-central-1), מסלול Free. את סיסמת ה-DB אייל מייצר ושומר במנהל הסיסמאות שלו.
7. **Anthropic Console** (החלטה): ב-Settings ← Limits ← Spend limits, אייל קובע **20$ לחודש** (המלצה; מספיק לאייל ולחמישה חברים לפי ההערכה, ועוצר הפתעה), ומשאיר את ה-auto-reload כבוי.
8. **GitHub:** בלי שינוי מסלול, אלא אם אייל בחר בהחלטה 2ב.
9. אם בהחלטה 6 נבחרה כתובת חדשה: אייל פותח אותה.

**מוכן כש:** כל החשבונות קיימים. המנהל רושם ב-ledger של ה-scope את **השמות** (אפליקציות, פרויקטים, ה-ref של Supabase), בלי סודות.

---

### Task 15: חיבור דומיין (רק אם החלטה 1 = ב; אחרת אחרי S22, באותם צעדים)

**מבצע: אייל** (קנייה) **ואחר כך המנהל** (DNS ותצורה בלי סודות). **מודל: אין.** **נקודת עצירה:** אייל מאשר את הדומיין ואת המחיר לפני הקנייה.

1. אייל קונה ב-Cloudflare Registrar (במחיר עלות; כך ה-DNS כבר אצל Cloudflare).
2. אתר: ‏Pages ← Custom domains ← הדומיין (ו-`www` מפנה אליו). ‏Cloudflare מנפיק תעודה לבד.
3. ‏API: ‏`fly certs add api.<domain> -a <api-app>` (המנהל מריץ; זה לא סוד), ורשומות ה-DNS שהפקודה מציגה (‏CNAME או A/AAAA) ב-Cloudflare, **בלי** proxy (ענן אפור), כדי ש-Fly ינפיק את התעודה.
4. מעדכנים את כל המקומות ברשימה של החלטה 1 ("מה עולה החלפת דומיין"), ואת ה-variables ‏`VITE_API_URL` ו-`WEB_URL`.

**מוכן כש:** ‏`curl -sI https://<domain>` ו-`curl -fsS https://api.<domain>/health` עונים עם תעודה תקפה.

---

### Task 16: ‏Supabase production

**מבצע: המנהל בדפדפן, עם אייל לכל צעד שיש בו סוד.** **מודל: אין.**

1. **מיגרציות:** אייל שומר את כתובת ה-session pooler של ה-owner כ-secret: ‏`gh secret set PROD_MIGRATION_DATABASE_URL` בטרמינל שלו (הפקודה מבקשת את הערך; הוא לא נשמר בהיסטוריה). המנהל מריץ `gh workflow run deploy.yml -f target=migrate-only` ובודק שהריצה ירוקה ושב-`app.alembic_version` יש את ה-head של `main` (SQL Editor: ‏`select * from app.alembic_version`).
2. **סיסמה ל-`studyflow_api`:** אייל מייצר בטרמינל `openssl rand -base64 32 | tr -d '/+=' | cut -c1-32`, ומריץ בעצמו ב-SQL Editor: ‏`ALTER ROLE studyflow_api PASSWORD '<הערך>';`. הוא שומר את הערך למשימה 18. ‏(*למה סיסמה משלו:* ה-API מתחבר בתפקיד בלי הרשאות ובלי BYPASSRLS. אם הסיסמה דולפת, החשיפה מוגבלת ל-RLS.)
3. **Data API:** ‏Project Settings ← Data API: כיבוי "Enable Data API". אם אי אפשר לכבות: להשאיר את "Exposed schemas" ריק ולכבות את "Automatically expose new tables". *למה:* האתר משתמש רק ב-Auth וב-Storage, ושום דבר לא צריך את PostgREST.
4. **JWT Signing Keys:** לוודא שהמפתח הנוכחי הוא ECC (P-256) או RSA, כמו ב-dev (ה-API מקבל רק ES256/RS256 דרך JWKS).
5. **Auth ← URL Configuration:** ‏Site URL = כתובת האתר. ‏Redirect URLs = ‏`https://<web>/auth/callback` בלבד.
6. **Auth ← Providers:** ‏Email כבוי. ‏Google: ‏Client ID ו-Client Secret מ-Task 17 (אייל מדביק את ה-secret).
7. **Storage:** לוודא שה-bucket ‏`materials` קיים ופרטי (מיגרציה 0006).

**מוכן כש:** ‏`deploy.yml` ב-`migrate-only` ירוק. ‏`select rolname, rolcanlogin from pg_roles where rolname='studyflow_api'` = ‏`t`. ה-Data API כבוי. ‏Site URL ו-Redirect נכונים. צילום מסך של כל עמוד הגדרות נשמר ב-`.superpowers/s21/` (בלי סודות על המסך).

---

### Task 17: ‏Google OAuth ל-production

**מבצע: אייל ב-Google Cloud Console, המנהל מסביר.** **מודל: אין.**

1. באותו פרויקט Google Cloud של ה-dev: ‏APIs & Services ← Credentials ← Create OAuth client ID ← Web application, בשם `StudyFlow production`.
   - Authorized JavaScript origins: ‏`https://<web>`.
   - Authorized redirect URIs: ‏`https://<prod-ref>.supabase.co/auth/v1/callback`.
2. אייל מעתיק את ה-Client ID ואת ה-Secret ישר ל-Supabase (Task 16, צעד 6), ולא לשום מקום אחר.
3. **מסך ההסכמה** (לפי החלטה 5א): ‏Publishing status נשאר **Testing**. ‏Test users: אייל ומי שהוא בוחר. ‏Scopes: רק `openid`, ‏`.../auth/userinfo.email`, ‏`.../auth/userinfo.profile`. ‏App name: השם הזמני. ‏User support email: לפי החלטה 6. ‏Authorized domains: ‏`supabase.co` ו-`pages.dev` (או הדומיין). (בהחלטה 5ב: מוסיפים homepage, ‏privacy ו-terms ומפרסמים. זה דורש את הדפים של S22.)

**מוכן כש:** הלקוח קיים עם ה-origin וה-redirect המדויקים, ואייל ברשימת משתמשי הבדיקה.

---

### Task 18: סודות ומשתנים: ‏Fly, ‏GitHub ו-Cloudflare

**מבצע: אייל מקליד כל סוד; המנהל מכין את רשימת הפקודות בלי ערכים ומריץ את מה שאינו סודי.** **מודל: אין.**

1. **מפתחות VAPID חדשים ל-production** (לא של ה-dev): אייל מריץ בטרמינל שלו את הפקודה מ-`api/.env.example` ("Generate a pair"). הפקודה מדפיסה מפתח פרטי, ולכן רק אצלו.
2. **Fly ‏API** (אייל): ‏`fly secrets set -a <api-app> SUPABASE_URL=... CORS_ORIGINS='["https://<web>"]' DATABASE_URL='postgresql://studyflow_api.<ref>:<password>@<pooler-host>:5432/postgres' SENTRY_DSN=<api-dsn>`. ‏**לא** `WORKER_DATABASE_URL`, ‏**לא** `SUPABASE_SECRET_KEY`, ‏**לא** `ANTHROPIC_API_KEY`.
3. **Fly ‏worker** (אייל): ‏`SUPABASE_URL`, ‏`WORKER_DATABASE_URL` (‏owner דרך ה-session pooler), ‏`SUPABASE_SECRET_KEY` (המפתח החדש של הפרויקט, ‏`sb_secret_...`), ‏`ANTHROPIC_API_KEY` (מפתח **חדש** ל-production, ב-workspace נפרד אם אייל רוצה תקרה רק לו), ‏`AI_MODEL_ANALYSIS=claude-sonnet-5-5`, ‏`AI_MODEL_LIGHT=claude-haiku-5-5`, ‏`AI_MODEL_TIMETABLE=claude-sonnet-5-5`, ‏`VAPID_PRIVATE_KEY`, ‏`VAPID_PUBLIC_KEY`, ‏`VAPID_SUBJECT=mailto:<הכתובת מהחלטה 6>`, ‏`SENTRY_DSN=<api-dsn>`, ‏`WORKER_HEARTBEAT_URL` (מ-Task 20; אפשר להוסיף אחר כך), ‏`AI_MONTHLY_ALERT_USD=15`.
4. **Fly deploy tokens** (אייל): ‏`fly tokens create deploy -a <api-app>` ← ‏`gh secret set FLY_API_TOKEN_API`. כך גם ל-worker.
5. **Cloudflare API token** (אייל): ‏My Profile ← API Tokens ← Create ← template "Edit Cloudflare Workers" או Custom עם `Account / Cloudflare Pages / Edit` בלבד ← ‏`gh secret set CLOUDFLARE_API_TOKEN`.
6. **Sentry auth token** (אייל): ‏Settings ← Auth Tokens ← Organization token ← ‏`gh secret set SENTRY_AUTH_TOKEN`.
7. **GitHub variables** (המנהל, ערכים ציבוריים): ‏`gh variable set <NAME> --body <value>` לכל ה-variables שב-Global Constraints, וגם `WEB_URL`. ‏`VITE_SUPABASE_PUBLISHABLE_KEY` הוא ה-publishable של הפרויקט החדש. ‏`VITE_VAPID_PUBLIC_KEY` = ה-public החדש. ‏`BACKUP_AGE_RECIPIENT` מגיע מצעד 8.
8. **מפתח הגיבוי** (אייל): ‏`brew install age`, ואז `age-keygen -o ~/studyflow-manager/backups/age-key.txt` (מחוץ לריפו). הוא שומר עותק במנהל הסיסמאות. השורה `# public key: age1...` היא ה-`BACKUP_AGE_RECIPIENT`.

**מוכן כש:** ‏`fly secrets list -a <api-app>` מציג רק את ארבעת השמות של ה-API (שמות, לא ערכים). ‏`gh secret list` ו-`gh variable list` מציגים את כל השמות. ‏gitleaks על הריפו נקי.

---

### Task 19: פריסה ראשונה ובדיקת עשן

**מבצע: מפתח** (‏`developer`), עם אייל לצעדים שדורשים כניסה לחשבון. **מודל: `sonnet`**: הרצה ובדיקה לפי רשימה. כשמשהו נכשל, תיקון קוד חוזר כמשימת המשך רגילה (מפתח וסוקר).

1. `gh workflow run deploy.yml -f target=all`. כל שלושת ה-jobs ירוקים.
2. **API:** ‏`curl -fsS https://<api>/health/ready` = ‏`{"status":"ok","database":"ok"}`. ‏`/docs` ו-`/openapi.json` = ‏404. ה-headers מ-Task 1 קיימים. 650 בקשות `curl` מהירות ל-`/me` בלי token → מתישהו 429 עם `Retry-After`.
3. **אתר:** ‏`curl -sI https://<web>` כולל את ה-CSP מ-Task 10. ‏`https://<web>/some/deep/link` מחזיר את `index.html` (‏SPA). ‏`/sw.js` עם `cache-control: no-cache`.
4. **מקצה לקצה במחשב** (אייל נכנס עם Google, במק, ב-Chrome): כניסה ← אונבורדינג ← העלאת PDF ← תוכנית נוצרת. במהלך כל זה **אפס הפרות CSP בקונסול** (המפתח בודק ב-DevTools דרך הדפדפן של הסשן, ורושם את רשימת המסכים שנבדקו: ‏`/today`, היומן, מבחן, הגדרות, התקדמות, מיקוד).
5. **Sentry, אירוע בדיקה מכל חלק:**
   - API: ‏`fly ssh console -a <api-app> -C "python -c \"import os, sentry_sdk; sentry_sdk.init(os.environ['SENTRY_DSN']); sentry_sdk.capture_message('sentry smoke api'); sentry_sdk.flush()\""`.
   - worker: אותה פקודה עם `-a <worker-app>` ו-`'sentry smoke worker'`.
   - web: בקונסול של האתר הפרוס, ‏`setTimeout(() => { throw new Error('sentry smoke web') })`. השגיאה לא נתפסת, וה-handler הגלובלי של Sentry שולח אותה.
   - בכל אחד משלושת האירועים בודקים: אין מייל, אין token או query ב-URL, ואין גוף בקשה.
6. **תזכורת:** אייל מפעיל תזכורות במחשב, מזיז בלוק לעוד 12 דקות, וסוגר את המק. התזכורת מגיעה לטלפון או למחשב בזמן (‏`fly logs -a <worker-app>` מראה את השליחה בלי פרטי המנוי).
7. **ההוצאה:** אחרי הניתוח, ב-Console של Anthropic רואים את הקריאה. ‏`fly logs` של ה-worker לא מכיל תוכן חומרים.

**מוכן כש:** כל שבעת הצעדים עברו, או שכל כשל נפתח כמשימת המשך, תוקן, נפרס, ונבדק שוב. דוח קצר ב-`.superpowers/s21/smoke.md`.

---

### Task 20: ניטור והתראות

**מבצע: המנהל בדפדפן, אייל מדביק את ה-URLs הסודיים.** **מודל: אין.**

1. **Better Stack:**
   - monitor ‏HTTP ל-`https://<api>/health/ready`, בתדירות הקצרה ביותר שהמסלול החינמי מאפשר, ‏"expected status 200".
   - monitor ‏keyword ל-`https://<web>`, שמחפש את `<div id="root">`.
   - heartbeat ‏`worker`: ‏period ‏5 דקות, ‏grace ‏5 דקות. אייל מעתיק את ה-URL ל-`fly secrets set -a <worker-app> WORKER_HEARTBEAT_URL=...`.
   - heartbeat ‏`backup`: ‏period יום, ‏grace ‏6 שעות. אייל מעתיק ל-`gh secret set BACKUP_HEARTBEAT_URL`.
   - התראות במייל לכתובת מהחלטה 6.
2. **Sentry:** בשני הפרויקטים, alert rule "A new issue is created" → מייל (בדרך כלל ברירת המחדל; לוודא). ב-`studyflow-api` עוד rule: ‏issue שההודעה שלו מכילה `claude account has no credit` או `ai spend alert` → מייל **בכל** אירוע, לא רק בראשון.
3. **בדיקה שההתראות עובדות:** ‏`fly scale count 0 -a <worker-app>`, ותוך 10 דקות מגיע מייל מ-Better Stack. אחר כך `fly scale count 1 -a <worker-app>`. (המנהל מריץ; זו לא פעולה הרסנית, ומחזירים מיד.)

**מוכן כש:** ארבעת ה-monitors ירוקים, והמייל של ה-worker הכבוי הגיע ונרשם בדוח.

---

### Task 21: תרגיל שחזור מגיבוי (פעם אחת)

**מבצע: אייל מפענח, המפתח משחזר.** **מודל: `sonnet`**: הרצה של `restore_check.sh` ופתרון בעיות בשחזור.

**תלוי ב:** Task 12, ובכך שכבר יש נתונים ב-production (אחרי Task 19).

1. המנהל מריץ `gh workflow run backup.yml` ומחכה לריצה ירוקה. ה-heartbeat של ה-backup ירוק.
2. אייל מוריד את ה-artifact (‏`gh run download <run-id> -D ~/studyflow-manager/backups/`), ומפענח **בטרמינל שלו**: ‏`age -d -i ~/studyflow-manager/backups/age-key.txt -o backup.tar backup-<date>.tar.age && tar -xf backup.tar`.
3. המפתח מריץ `ops/backup/restore_check.sh ~/studyflow-manager/backups/<תיקייה>` מול Postgres המקומי.
4. אחרי שעבר: המפתח מוחק את `studyflow_restore_check` ואת הקבצים **הלא מוצפנים** מ-`~/studyflow-manager/backups/` (הקובץ המוצפן נשאר).

**מוכן כש:** הפלט הוא `restore check: OK (...)`, התאריך והמספרים נרשמים ב-`docs/ops/production.md` ("שחזור אחרון שנבדק"), והקבצים הלא מוצפנים נמחקו.

---

### Task 22: הסבב בטלפון האמיתי: רשימת הבדיקה לאייל

**מבצע: המנהל מעביר לאייל את נספח א, ואייל בודק באייפון על הכתובת האמיתית.** **מודל: אין.** כל ממצא נרשם ב"באגים שנרשמו" ב-artifact, עם ה-scope שאליו הוא שייך. ה-scope לא נחסם בגלל ממצא של מסך, אלא אם הוא שובר את הכניסה, התוכנית או התזכורת.

**מוכן כש:** אייל עבר על כל השורות בנספח א, כל שורה מסומנת "עבר" או "נכשל + מספר באג", והמנהל עדכן את "מחכה לאייל" במפת הדרכים: הפריטים של S32, ‏S33, ‏S38, ‏S42 ו-S43 נסגרים או עוברים לבאג.

---

## נספח א: רשימת הבדיקה בטלפון (לאייל)

**הכנה (פעם אחת, כ-10 דקות):** באייפון, ב-Safari, פותחים את `https://<web>`. נכנסים עם Google. ‏Share ← Add to Home Screen. פותחים מהאייקון, ומאשרים התראות כשהאפליקציה מבקשת (Settings ← Reminders). מכאן, הכול מהאפליקציה המותקנת.

**ייצור (S21)**
- [ ] הכניסה עם Google עובדת באפליקציה המותקנת, ואחרי סגירה מלאה ופתיחה מחדש עדיין מחובר.
- [ ] תוכנית נבנית מ-PDF אמיתי שהועלה מהטלפון (Files או צילום).
- [ ] תזכורת מגיעה בזמן כשהטלפון נעול והמק סגור. לחיצה עליה פותחת את `/today`.
- [ ] ‏Settings ← Delete account עובד בחשבון בדיקה (לא בחשבון הראשי).

**S32**
- [ ] גלילה ביומן ובמסכים הארוכים חלקה, בלי קפיצות.
- [ ] החלקה במגע (swipe) בין ימים ועל בלוקים עובדת, ולא נתקעת עם גלילה.
- [ ] מעוף ה-XP אחרי Done נראה טוב ונגמר במקום הנכון.
- [ ] אזורים בטוחים: שום דבר לא מוסתר מתחת ל-notch, ל-Dynamic Island או לפס הבית, לאורך ולרוחב.
- [ ] ‏VoiceOver: המסכים העיקריים נקראים בסדר הגיוני, ולכל כפתור יש שם.

**S33**
- [ ] גיליון החגיגה ב-200% טקסט (Settings ← Accessibility ← Larger Text): ‏Close בהישג יד ולא נחתך.
- [ ] שטחי הלחיצה בגן נוחים לאצבע.
- [ ] הפריחה בגן אחרי סגירת מבחן מוצגת.

**S38 (מהרשימה "Not covered" בקובץ הארכיון)**
- [ ] אחרי כניסה אמיתית, היומן נשמר במכשיר (הבדיקה: מצב טיסה ← פתיחה מחדש ← היומן מוצג עם הסימון "offline").
- [ ] חזרה לרשת עם session תקף: ההודעה נעלמת, היומן מתרענן, ונשארים מחוברים.
- [ ] יציאה מהחשבון כשיש רשת מוחקת את היומן השמור (אחרי כניסה מחדש בלי רשת, אין יומן ישן).
- [ ] ‏VoiceOver מכריז "You’re offline. Your calendar is read only..." פעם אחת, ולא שוב במעבר בין מסכים.
- [ ] האפליקציה המותקנת במצב טיסה, נפתחת מהמסך הראשי אחרי שעה בהמתנה (‏standby אמיתי, ‏service worker אמיתי).
- [ ] ‏Settings ← Appearance ← Dusk דרך הממשק.

**S42 ו-S43**
- [ ] ‏Done במסך המיקוד בלי רשת נשמר, ונשלח כשהרשת חוזרת.
- [ ] ‏Wake Lock: במסך המיקוד המסך לא נכבה.
- [ ] נעילת הטלפון באמצע מיקוד ופתיחה: הזמן נכון, ואין מצב שבור.
- [ ] ‏VoiceOver במסך המיקוד.
- [ ] שורת הסטטוס של iOS במצב ערב (Dusk) קריאה ובצבע הנכון.

**בסוף:** צילום מסך של כל דבר שנראה לא נכון, עם שורה אחת: איזה מסך ומה קרה.

---

## טבלת מחירים (נבדקה ב-1.12.2026)

| שירות | מה בדקתי | מקור |
|---|---|---|
| ‏Supabase | ‏Free: ‏0$, מושהה אחרי שבוע, בלי גיבוי, ‏500MB מסד, ‏1GB קבצים, עד 2 פרויקטים פעילים. ‏Pro: מ-25$, לא מושהה, גיבוי יומי 7 ימים, ‏PITR ‏100$ לחודש, קרדיט 10$ שמכסה Micro אחד. ‏Custom Domain: ‏10$ לחודש | https://supabase.com/pricing · https://supabase.com/docs/guides/platform/backups · https://supabase.com/docs/guides/platform/manage-your-usage/custom-domains |
| ‏Fly.io | ‏shared-cpu-1x ‏1GB בפרנקפורט 7.73$ לחודש; ‏512MB בערך 4.3$ (‏iad: ‏3.69$); ‏Free plan: ‏5$ בחודש עם כרטיס, עד 3 מכונות; ‏IPv4 משותף חינם | https://docs.fly.io/about/pricing · https://docs.fly.io/about/free-trial/ |
| ‏Render | ‏web חינמי נרדם אחרי 15 דקות, ‏worker לא חינמי, הכי זול 7$ | https://render.com/pricing · https://render.com/docs/free |
| ‏Railway | ‏Hobby ‏5$ כולל 5$ שימוש; ‏RAM בערך 10$ ל-GB לחודש; ‏Free נרדם | https://railway.com/pricing |
| ‏Hetzner | ‏CPX02 ‏(1 vCPU, ‏1GB) ‏5.49€ בהלסינקי, ‏6.49€ בגרמניה, כולל IPv4 | https://www.hetzner.com/cloud/regular-performance |
| ‏Cloudflare Pages | חינם: ‏500 builds בחודש, ‏20,000 קבצים, ‏`_headers` נתמך | https://developers.cloudflare.com/pages/platform/limits/ |
| ‏GitHub Pages | ‏Free: רק ריפו ציבורי; Pro: גם פרטי (האתר ציבורי); לא ל-SaaS מסחרי; ‏Pro בערך 4$ (הודעה מ-2020) | https://docs.github.com/en/get-started/learning-about-github/githubs-plans · https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits · https://github.blog/changelog/2020-04-14-private-repositories-with-unlimited-collaborators-available-to-all-github-accounts-and-changes-to-github-paid-plans/ |
| ‏GitHub environments | בריפו פרטי רק עם Pro | https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-deployments/managing-environments-for-deployment |
| ‏Sentry | ‏Developer: משתמש 1, ‏5,000 שגיאות, ‏30 יום; ‏Team ‏29$ | https://sentry.io/pricing/ |
| דומיין | ‏Porkbun: ‏`.com` ‏11.81$; ‏Cloudflare Registrar: במחיר עלות, ‏WHOIS privacy חינם | https://porkbun.com/products/domains · https://www.cloudflare.com/products/registrar/ |
| בדיקת תקינות | ‏Better Stack Free: ‏10 monitors ו-heartbeats ביחד, מייל; ‏UptimeRobot Free: ‏50 monitors כל 5 דקות; ‏Healthchecks.io Free: ‏20 checks | https://betterstack.com/pricing · https://uptimerobot.com/pricing/ · https://healthchecks.io/pricing/ |
| ‏Anthropic | מחירי המודלים; מגבלת הוצאה עצמית מחזירה 400 | https://platform.claude.com/docs/en/about-claude/pricing · https://platform.claude.com/docs/en/api/rate-limits |
| ‏Google OAuth | ‏Testing: עד 100 משתמשי בדיקה; עם scopes בסיסיים ההרשאה לא פגה אחרי 7 ימים | https://support.google.com/cloud/answer/15549945 |

**עלות AI:** ההערכה בלי רשת (`uv run python eval/analysis_eval.py`, ‏1.12.2026, שישה מקרים) נתנה ל-Sonnet 5.5 ‏0.064$–0.190$ לניתוח מבחן, ‏0.645$ לכל השישה (בממוצע 0.11$). הריצה האמיתית של S12 עלתה 0.266$ לשלוש קריאות. סטודנט עם 3–4 מבחנים וניתוח חוזר אחד עולה בערך 0.5$–1$ בחודש הראשון, ופחות אחר כך. קריאת מערכת שעות: בערך סנט אחד.
