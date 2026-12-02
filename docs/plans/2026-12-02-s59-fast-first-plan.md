# S59: תוכנית ראשונה מהירה

> **למפתח:** כל משימה עומדת בפני עצמה. עובדים לפי `superpowers:test-driven-development`: קודם בדיקה שנכשלת, אחר כך קוד. כל הבדיקות האוטומטיות רצות בלי רשת, בלי מפתח ובלי עלות. ‏pytest רץ תמיד עם `STUDYFLOW_TEST_DB=studyflow_test_s59` (מתוך `api/`), כי סשנים אחרים משתמשים באותו Postgres. אף מפתח לא מריץ הרצה בתשלום (`--run`): את זה עושה המנהל, ורק אחרי אישור של אייל.

## מטרה

אחרי האונבורדינג הסטודנט מחכה לבנייה ולא רואה כלום. אייל רוצה תחושת מהירות **בלי** לפגוע באיכות ובעומק של התוכנית: משימה רלוונטית וזמנים נכונים. שני שלבים, וכל אחד ממוזג לבד:

- **שלב א' (משימות 1–6): מקביליות.** הניתוחים של המבחנים רצים יחד במקום בטור. ‏3 מבחנים: בערך 35 שניות במקום 80 (נמדד ב-2.12.2026: ‏79 בטור, ‏34 במקביל, בלי 429). מבחן אחד: אין שינוי (כ-25 שניות), כי אין מה להריץ במקביל.
- **שלב ב' (משימות 7–16): לוח שמתמלא.** הסטודנט עובר ליומן כששני ימי הלימוד הראשונים כבר מלאים בבלוקים זמניים (צפי: 12–20 שניות), והשאר מתמלא כשהבנייה מסתיימת. זה השלב שעוזר גם לסטודנט עם מבחן אחד.

## איך החלקים מתחברים (בקצרה ובפשטות)

היום: ה-worker לוקח את העבודה `generate_plan`, ומנתח את המבחנים **אחד אחרי השני**. כל ניתוח הוא קריאה אחת ל-Claude ‏(20–35 שניות) שמחזירה JSON של נושאים ומשימות; הקוד בודק אותו (`_check`), מקצץ לתקציב (`trim_to_budget`), ושומר בטרנזקציה אחת. אחרי כל המבחנים, טרנזקציה אחת מריצה את המתכנן (`replan`), כותבת את הלוח, מסיימת את האונבורדינג ונותנת 50 XP. הדפדפן שואל את `GET /jobs/{id}` כל 2 שניות, ורואה רק שלב ואחוז.

```
שלב א':
  generate_plan (thread ראשי, החיבור הראשי למסד)
     |-- טוען תקציבים ובודק חומרים לכל המבחנים מראש
     |-- ticker אחד שמחדש את נעילת העבודה כל 30 שניות, לאורך כל השלב המקבילי
     |-- ThreadPool, עד AI_PARALLEL_ANALYSES=3 בבת אחת
     |      thread למבחן: חיבור משלו למסד -> analyze_exam (אותו קוד בדיוק) -> שומר משימות
     |      דיווח התקדמות ו-ai_usage: דרך החיבור הראשי, תחת מנעול אחד
     |-- מחכה לכולם, אוסף תוצאות לפי סדר ה-payload, מחליט על כשלים כמו היום
     '-- טרנזקציה אחת: load_board(lock) -> replan -> apply_result -> onboarding -> XP (בלי שינוי)

שלב ב' (נוסף על א'):
  כל thread של מבחן מקבל מה-stream את הטקסט של Claude בזמן אמת (on_text)
     '-> TaskStream: מפרק JSON חלקי, מחזיק את המשימות שכבר נסגרו (מתחיל מחדש בניסיון שני)
  ה-thread הראשי בודק כל חצי שנייה: האם לכל מבחן יש מספיק דקות של משימות לימים 1-2?
     '-> כן: מריץ את אותו מתכנן (replan) על המשימות החלקיות, שומר רק את הבלוקים של ימים 1-2
         כותב אותם ל-app.jobs.preview (עמודה חדשה, מיגרציה 0020). לא נוגע בלוח האמיתי.
  הדפדפן (polling של 2 שניות, כמו היום) רואה preview -> עובר ליומן, מצייר "בלוקים בטיוטה"
  בסוף: הבלוקים של הטיוטה שהמשימה שלהם לא השתנתה נכנסים ל-replan הסופי כבלוקים קיימים,
         והמתכנן משאיר אותם במקום כל עוד הם חוקיים. הלוח האמיתי נכתב, והטיוטה מתחלפת בו.
```

**למה כך:** הטיוטה חיה בעבודה ולא בלוח, כי המשימות עצמן עוד לא קיימות במסד עד שהניתוח עובר בדיקה; הלוח האמיתי מכיל רק נתונים שנבדקו, בדיוק כמו היום. ההבטחה לסטודנט נשמרת בכך שהמתכנן הסופי מקבל את בלוקי הטיוטה כ"בלוקים שכבר ביומן", ויודע להשאיר בלוק חוקי במקומו (זה מה ש-`replan` עושה ממילא, ‏S47 שלב 17).

## החלטות (ולמה)

1. **מקביליות ב-threads בתוך העבודה, לא עבודה נפרדת לכל מבחן.** הסיבה: העבודה כבר מטפלת בניסיונות חוזרים, בדילוג על מבחן שנותח, בכישלון חלקי וב-XP; פיצול לעבודות היה מחייב תיאום בין עבודות בתור, ותור שלא מבטיח שהן ירוצו יחד.
2. **חיבור משלו לכל thread, ו-ticker אחד לעבודה.** הסיבה: היום יש חיבור אחד, ושתי טרנזקציות על אותו חיבור משני threads מתערבבות; וה-ticker של היום (`keeping_alive`) לא מקונן, כך שלא יכולים לרוץ שלושה בבת אחת.
3. **תקרה `AI_PARALLEL_ANALYSES` ‏= 3, וערך 1 מחזיר את ההתנהגות של היום.** הסיבה: 3 נמדד בלי 429; מעבר לזה תלוי במגבלות הקצב של החשבון. הערך 1 הוא מתג כיבוי בייצור בלי deploy של קוד.
4. **כשל של מבחן אחד לא עוצר את האחרים שכבר רצים.** הסיבה: קריאה שרצה כבר עולה כסף; עצירה באמצע זורקת אותו. אחרי כשל של החשבון או כשל זמני לא *מתחילים* מבחנים חדשים, מחכים לאלה שרצים, ורק אז מחליטים, באותם כללים של היום.
5. **בדיקת החומרים של כל המבחנים לפני הקריאה הראשונה.** הסיבה: היום מבחן 1 משולם ואז מבחן 2 מחכה לחומרים; כשהכול במקביל, עדיף לחכות לפני שמשלמים על משהו. זה שינוי קטן ומכוון בהתנהגות (ראו משימה 3).
6. **הדפדפן מקבל את הטיוטה ב-polling הקיים של `GET /jobs/{id}`.** הסיבה: הוא כבר שואל כל 2 שניות, החלון קצר (כ-20 שניות), ו-realtime היה מוסיף תשתית חדשה (Supabase Realtime, publication ו-RLS) בשביל 20 שניות.
7. **הטיוטה מחושבת פעם אחת, וקפואה.** הסיבה: חישוב חוזר בכל משימה שנסגרת היה מזיז בלוקים מול העיניים של הסטודנט. ימים 3 והלאה מופיעים רק עם הלוח הסופי.
8. **הטיוטה לקריאה בלבד.** אין סימון Done ואין גרירה, כי אין עדיין משימה במסד שאפשר לסמן. החלון קצר, ו-Archi אומר את זה במילים.
9. **התאמה קפדנית בין הטיוטה לתשובה הסופית.** בלוק טיוטה נכנס ל-replan הסופי רק אם המשימה הסופית עם אותו מפתח (`K3`) זהה ב-`title`, ‏`kind`, ‏`minutes`, ‏`focus`, ‏`topic_key` ו-`depends_on`. הסיבה: ניסיון שני (`MAX_ATTEMPTS = 2`) מחזיר תשובה חדשה לגמרי, ו-`trim_to_budget` יכול להוריד משימת `practice`; התאמה לפי מפתח בלבד הייתה משבצת משימה אחרת.
10. **בדיקת איכות חינם לפני הממשק (משימה 10).** הסיבה: השאלה "האם לוח שנבנה ממשימות חלקיות גרוע יותר" ניתנת למדידה על מאגר המקרים של S47 בלי רשת ובלי כסף. אם הוא גרוע מהסף, עוצרים ושואלים את אייל לפני שבונים ממשק.
11. **`reason` לא נוגעים בו במקביליות ובטיוטה.** קיצור שלו הוא משימה נפרדת (16), תלויה בהחלטה של אייל ובמדידה בתשלום. ‏`MAX_REASON_CHARS = 300` נשאר תמיד: הורדה של המגבלה בבדיקה הייתה הופכת תשובה ארוכה לכשל ולקריאה שנייה בתשלום.

## מה מובטח לסטודנט על היומיים הראשונים

בלוק שהוצג בטיוטה נשאר במקום ובשעה, **חוץ מ:**
1. המשימה השתנתה בתשובה הסופית (ניסיון שני, `trim_to_budget`, או שהמבחן נכשל כולו).
2. הבלוק כבר מתחיל לפני הרגע שבו נכתב הלוח הסופי (כ-20 שניות אחרי הטיוטה).
3. המתכנן מצא שהשארת הבלוקים משאירה בחוץ לפחות 60 דקות ו-50% יותר עבודת ליבה (`FRESH_MIN_GAIN_MINUTES`, ‏`FRESH_MIN_GAIN_PERCENT` של S47): אז הוא בוחר תוכנית חדשה.

בכל אחד מהמקרים האלה בלוק הטיוטה נעלם והבלוק האמיתי מופיע, ו-Archi אומר כמה בלוקים שינה. בתוצאת העבודה נרשם `plan.preview = {"blocks": n, "kept": k}`, כדי שנוכל למדוד כמה פעמים זה קורה בייצור.

## גישות שנבחנו לשלב ב'

| | גישה 1: טיוטה מה-stream, נעוצה (מומלצת) | גישה 2: לוח אחרי כל מבחן | גישה 3: הלוח רק בסוף, המשימות נראות במסך הבנייה |
|---|---|---|---|
| בלוק ראשון | 12–20 שניות (צריך אימות, משימה 4) | כשהמבחן הראשון מסתיים: 20–35 שניות | 25–35 שניות (כמו שלב א') |
| מבחן אחד | עוזר (25 ← כ-15) | לא עוזר | לא עוזר, אבל ההמתנה "חיה" |
| איכות | נמדדת מראש (משימה 10); בלוק משתנה רק במקרים שלמעלה | כל לוח ביניים נכתב כגרסה, ו-replan עם בלוקים של מבחן אחד דוחק את האחרים; undo של "התוכנית הראשונה" נשבר | אפס סיכון: אין שיבוץ לפני התשובה המלאה |
| מורכבות | גבוהה: מפרק stream, מיגרציה, נעיצה, מצב "בנייה" ביומן | בינונית, אבל גרסאות רבות ובלוקים שזזים | נמוכה: מפרק stream ושדה בעבודה, בלי שינוי ביומן |
| מה הסטודנט יכול לעשות | לקרוא את הטיוטה | הכול (בלוקים אמיתיים) | לקרוא את רשימת המשימות |

**ההמלצה: גישה 1**, כי היא היחידה שעונה על מה שאייל ביקש (מעבר ליומן כשהיומיים הראשונים מלאים) והיחידה שעוזרת למבחן אחד, ומחיר האיכות שלה נמדד לפני שבונים ממשק. המשימות 7–9 של גישה 1 הן גם הצד של השרת של גישה 3, כך שאם המדידה במשימה 10 נכשלת, אפשר לעבור לגישה 3 בלי לזרוק עבודה.

## Global Constraints

- **פקודות:** מתוך `api/`: ‏`STUDYFLOW_TEST_DB=studyflow_test_s59 uv run pytest -q` (אחד בכל פעם), ‏`uv run ruff check .`, ‏`uv run ruff format --check .`, ‏`uv run mypy`. מתוך `web/`: ‏`npm test`, ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm run build`. כולן ירוקות בסוף כל משימה שנוגעת בצד שלהן.
- **אין הרצה בתשלום.** אף מפתח לא מריץ `--run` של `latency_eval.py`, ‏`generate_eval.py` או `analysis_eval.py`. הערכת עלות בלי `--run` מותרת, עם `--materials-dir /Users/eyalatar/studyflow/api/eval/materials` (ב-worktree התיקייה ריקה).
- **הקריאה ל-Claude לא משתנה:** אותו מודל (`AI_MODEL_ANALYSIS`), אותו `effort` (`medium`), אותו `max_tokens` (64000), אותו system prompt ואותה סכמה. חריג יחיד: משימה 16, ורק אחרי החלטה של אייל.
- `MAX_REASON_CHARS = 300` ו-`MAX_EVIDENCE_CHARS = 500` ב-`app/ai/schema.py` לא משתנים.
- **ההגדרה החדשה:** ב-`app/config.py`: ‏`ai_parallel_analyses: int = Field(default=3, ge=1, le=5)` (משתנה סביבה `AI_PARALLEL_ANALYSES`). ‏1 = בטור, בדיוק כמו היום.
- **התקדמות:** `EXAMS_START = 5`, ‏`EXAMS_SPAN = 80`, ‏`planning` = ‏88, ‏`reading_materials` בהתחלה = ‏2 (בלי שינוי). במקביל: האחוז הכללי הוא `5 + 80 × ממוצע האחוזים של המבחנים / 100`, מעוגל למטה, ולעולם לא יורד. השלב המדווח הוא השלב המוקדם ביותר מבין המבחנים שעוד רצים, לפי הסדר `reading_materials` < ‏`analyzing` < ‏`validating` < ‏`saving`, ולעולם לא חוזר אחורה.
- **החיבורים:** כל thread של מבחן פותח חיבור משלו (`psycopg.connect(conninfo, row_factory=dict_row, autocommit=True)`, אותו conninfo של ה-worker) וסוגר אותו בסוף. כתיבות בעל הסכמה (`heartbeat`, ‏`progress`, ‏`record_usage`, כתיבת ה-preview) עוברות רק בחיבור הראשי, תחת `threading.Lock` אחד של ה-`JobContext`. שום thread לא פותח `user_transaction` על החיבור הראשי בזמן השלב המקבילי.
- **ה-preview (שלב ב'):** `PREVIEW_DAYS = 2` (ימי לימוד, לא ימי לוח), ‏`MAX_PREVIEW_BLOCKS = 40`, ‏`MAX_PREVIEW_BYTES = 28_000` (JSON קומפקטי), ‏CHECK במסד: `preview IS NULL OR pg_column_size(preview) <= 32768`. ‏`requeue`, ‏`fail` ו-`finish` מאפסים את `preview` ל-NULL.
- **הצורה של `app.jobs.preview`:** `{"v": 1, "written_at": "<ISO UTC>", "days": ["YYYY-MM-DD", ...], "blocks": [{"exam_id": "<uuid>", "key": "K3", "title": "<str>", "kind": "<AiTaskKind>", "starts_at": "<ISO UTC>", "ends_at": "<ISO UTC>", "part_index": <int>, "part_count": <int>, "why": <BlockWhy as json or null>}]}`. הבלוקים ממוינים לפי `starts_at`.
- **המיגרציה הבאה היא `0020`.** ‏`0019` תפוסה על ידי S47 (‏`0019_planner_phases.py` בענף `s47b`). אם בזמן המימוש כבר יש `0020` ב-`main`, לוקחים את המספר הפנוי הבא ומעדכנים את `down_revision`.
- **לוגים:** מספרים, קודים ומזהים בלבד. אף פעם לא כותרת משימה, שם נושא, טקסט מהחומר, הפרומפט או התשובה. ‏`jobs.preview` מכיל כותרות (תוכן משתמש), והוא מוגן ב-RLS הקיים של `app.jobs` (`GRANT SELECT` על כל הטבלה).
- **בלי לגעת במתכנן:** `api/app/domain/planner/*` ו-`api/app/domain/rounds.py` לא משתנים ב-S59. משתמשים רק במה שמיוצא מ-`app.domain.planner` (`replan`, ‏`exam_study_dates`, ‏`ExistingBlock`, ‏`PlannedBlock`, ‏`Task` וכו').
- **ממשק:** כל טקסט ב-`web/src/i18n/en.ts`, בגוף ראשון בקול של `docs/design/archi-voice.md` (איות בריטי, בלי סימני קריאה, בלי נקודה אמצעית, שעון 24). אין עברית ב-`web/src` חוץ מבדיקות ונתוני דמה. כותרת משימה מוצגת דרך `ui/UserText`. אפס אימוג'י. אייקונים רק מ-`web/src/ui/icons/`. מסך או מצב חדש = scene חדש ב-`web/shots/scenes.ts`.
- commit לכל משימה, בעברית עם מונחים טכניים באנגלית; קבצים לפי שם.

## סדר, תלויות והתנגשויות

**מה בענפים האחרים:**
- `s47b` (‏`~/studyflow-manager/worktrees/s47`): בוצעו 11, ‏12, ‏22; נשארו 13, ‏14, ‏15, ‏17. ‏**Task 13** משנה את `app/services/analysis.py` (‏`_prepare` מקבל `analysis_budget`, ‏`analyze_exam` ו-`save_analysis` מקבלים `now`, ו-`save_analysis` קורא ל-`insert_rounds` שמוסיף משימות `source='plan'`) ואת `app/jobs/plan_jobs.py` (‏`now=ctx.now`, ‏`unscheduled_optional`). **Task 14–15** משנים את `web/src/i18n/en.ts`, ‏`calendar/BlockCard.tsx`, ‏`BlockActionsSheet.tsx`, ‏`calendar/testFixtures.ts`, ‏`web/shots/scenes.ts` והשרת המזויף של הצילומים. ‏`0019` שלהם.
- `s62-ui-tightening` **כבר מוזג** ל-`main` (‏`ee7370d`), כולל השינוי ב-`BuildingStep.tsx`. אין איתו התנגשות.

**מה חייב לחכות למיזוג של `s47b`:**
- משימות 1–4 של שלב א' (נוגעות ב-`plan_jobs.py` ובמה ש-`analyze_exam` מקבל). ‏**משימה 3 לא מתחילה לפני ש-`s47b` ממוזג ל-`main`** והענף של S59 עבר rebase.
- כל שלב ב' (נוגע ב-`analysis.py`, ב-`plan_jobs.py`, בשיבוץ שמשתנה ב-S47, וביומן).

**מה לא חייב לחכות:** משימה 5 (טווחי הזמן במסך הבנייה) ומשימה 6 (מסמכים) נוגעות ב-`onboarding/buildTime.ts`, ב-`BuildingStep.tsx` ובמפתח `en.building.intro`, ש-S47 לא נוגע בהם. אפשר להתחיל בהן מיד, ולעשות rebase אחרי המיזוג (קונפליקט טקסטואלי ב-`en.ts` אפשרי אבל לא באותן שורות).

**הסדר:** 1 → 2 → 3 → 4 → 5 → 6 (סוף שלב א', מיזוג). שלב ב': ‏7 → 8 → 9 → 10 (**שער**: אם נכשל, עוצרים ושואלים את אייל) → 11 → 12 → 13 → 14 → 15. משימה 16 (קיצור `reason`) תלויה רק בהחלטה של אייל, ויכולה לרוץ בכל אחד מהשלבים אחרי משימה 3; היא לא נוגעת באותם קבצים כמו 7–15 חוץ מ-`app/ai/prompts.py`, שאף משימה אחרת לא משנה.

## איך מודדים שהצלחנו

**מדדים:**
- `t_plan`: מתחילת העבודה (`jobs.started_at`) עד `finished_at`. היעד בשלב א': ‏3 מבחנים ב-45 שניות או פחות.
- `t_preview`: מ-`started_at` עד `preview.written_at`. היעד בשלב ב': חציון של 20 שניות או פחות, ופחות מ-`t_plan` בכל הרצה.
- `kept`: החלק של בלוקי הטיוטה שנשארו בלוח הסופי (`plan.preview.kept / plan.preview.blocks`). היעד: 0.9 ומעלה במאגר (משימה 10).
- איכות: כל מדדי ה-eval הקיימים בלי רגרסיה (`bank_eval.py planner --compare`), ו-`generate_eval.py` נותן תוכנית בלי כשל.
- בייצור: שורת לוג אחת לכל עבודה, `job <id> preview after <ms> ms blocks=<n>` ו-`job <id> plan after <ms> ms preview_kept=<k>/<n>` (מספרים בלבד).

**הרצות חינם (מפתח או מנהל, בלי אישור):**
- `uv run python eval/bank_eval.py planner --compare eval/baseline-2026-11-28.json` (אחרי כל שלב; כמה דקות).
- `uv run python eval/preview_eval.py` (משימה 10).
- `uv run python eval/latency_eval.py first-days <קובץ JSON שמור> --minutes 240,480,720` (משימה 4): מתי מגיעים לדקות של היומיים הראשונים, מהנתונים של 2.12.2026, בלי רשת.
- הערכות עלות בלי `--run` לכל כלי.

**הרצות בתשלום (רק המנהל, רק באישור מפורש של אייל; ביתרה כ-2.6 דולר).** הערכת העלות למטה מודפסת על ידי הכלים עצמם בלי `--run` (הורצה ב-2.12.2026). בפועל, ב-2.12 הרצה של 3 מקרים עלתה 0.233 דולר מול הערכה של כ-0.45, כלומר בערך חצי מההערכה.

| # | מתי | פקודה (מתוך `api/` של ה-worktree, עם `api/.env` שיש בו מפתח) | הערכה | צפי בפועל | מה בודקים |
|---|---|---|---|---|---|
| 1 | אחרי שלב א' | `uv run python eval/generate_eval.py --run --max-usd 0.9` | 0.389 (עם מקדם 2.2: ‏0.856, ולכן התקרה 0.9) | 0.2–0.4 | ‏`t_plan` של 2 מבחנים במקביל ב-worker האמיתי, תוכנית תקינה |
| 2 | אחרי שלב ב' | אותה פקודה | 0.389 | 0.2–0.4 | ‏`t_preview`, ‏`kept`, ‏`t_plan` |
| 3 | רק אם אייל בוחר לקצר `reason` (משימה 16) | `uv run python eval/latency_eval.py --run --cases calculus_scanned,exam2025a_three_moeds,solution_only --materials-dir eval/materials --max-usd 1.0` | ‏0.437 (עם מקדם: ‏0.96) | 0.2–0.3 | חלק ה-`reason` בפלט, זמן עד המשימה הראשונה, יציבות, ושאייל קורא את הכותרות ב-JSON |

סך הכול: הערכה 1.2 דולר, צפי בפועל 0.6–1.0.

## החלטות שמחכות לאייל

כל החלטה עם ההמלצה וברירת המחדל שתיכנס אם אין תשובה.

**אייל החליט ב-2.12.2026:** (1) גישה 1, טיוטה של יומיים; (2) `reason` מתקצר ל-12 מילים, אפשרות (א), כלומר משימה 16 מתבצעת; (4) המעבר ליומן אוטומטי; ומתחילים עכשיו במה שלא תלוי ב-`s47b` (משימה 5). החלטות 3, 5 ו-6 נכנסות בברירת המחדל. ההרצות בתשלום (7) עדיין דורשות אישור לפני כל הרצה.

1. **איזו גישה לשלב ב'** (טבלת הגישות למעלה). המלצה וברירת מחדל: **גישה 1**. אם המדידה החינמית במשימה 10 נכשלת: ברירת המחדל היא לעבור לגישה 3 (המשימות מופיעות ברשימה במסך הבנייה, והיומן נפתח רק עם התוכנית המלאה), ולשאול שוב לפני שבונים ממשק.
2. **`reason`.** הוא מוצג היום בשני מקומות: במסך המבחן, בשורת המשימה, מתוך התפריט ("Why this task?" בהדמיה המחייבת), ובתצוגה המקדימה של ניתוח חוזר. ‏S47 מוסיף `why` לכל **בלוק**, אבל זה הסבר אחר: *למה עכשיו* (שלב, סבב שליפה), ולא *למה המשימה הזו* (מה בחומר הוביל אליה). האפשרויות: (א) לקצר בפרומפט ל"עד 12 מילים, שמציינות מה בחומר הוביל למשימה", בלי לשנות את מגבלת הבדיקה; חוסך בערך חצי מ-14–17% מהפלט, כשנייה וחצי עד שתיים לכל מבחן; (ב) להוריד לגמרי: חוסך כ-15% (כ-3–5 שניות למבחן), אבל "Why this task?" נעלם ממסך המבחן ומהתצוגה המקדימה, בניגוד להדמיה; (ג) להשאיר. המלצה וברירת מחדל: **(א)**, כמשימה 16, עם הרצה בתשלום מס' 3. ‏`evidence` של הנושאים (12–18%) לא נוגעים: לפיו המודל מנמק את המשקל של נושא, וזה לב האיכות.
3. **מה הסטודנט יכול לעשות בבלוק טיוטה.** המלצה וברירת מחדל: **לקרוא בלבד** (לחיצה פותחת משפט קצר של Archi). אין אפשרות אחרת אמיתית: המשימה עוד לא קיימת במסד.
4. **המעבר ליומן.** המלצה וברירת מחדל: **אוטומטי**, ברגע שהטיוטה מגיעה, עם משפט של Archi במסך הבנייה שמודיע על זה מראש. החלופה: כפתור "Go to my calendar" שמופיע כשהטיוטה מוכנה.
5. **מסך "Your plan is ready".** המלצה וברירת מחדל: נשאר כמו שהוא כשהעבודה מסתיימת לפני שהגיעה טיוטה (הסטודנט עדיין במסך הבנייה). כשהסטודנט כבר ביומן, אותו סיכום (מבחנים, אזהרות, מה לא נכנס, 50 ה-XP) נפתח מתוך שורה של Archi בראש היומן.
6. **כמה ימים בטיוטה.** המלצה וברירת מחדל: **2 ימי לימוד** (מה שאייל ביקש). יום אחד היה מגיע מהר יותר בכמה שניות.
7. **ההרצות בתשלום** (הטבלה למעלה, הערכה 1.2 דולר, צפי 0.6–1.0). ברירת מחדל: לא מריצים בלי אישור; בלי הרצה 1 אין מדידה של שלב א' ב-worker האמיתי, וממזגים רק על סמך הבדיקות והמדידה של 2.12.

---

# שלב א': מקביליות

### Task 1: `JobContext` שמתאים ל-threads

**מודל למפתח: `opus`** — נעילות, חיבורים ו-ticker משותף; טעות כאן היא race שקט שמאבד נעילה של עבודה או שורת `ai_usage`.

**מה ולמה:** היום ל-`JobContext` יש חיבור אחד (`_conn`), ‏`user_transaction()` רץ עליו, וה-ticker של `keeping_alive` משתף אותו ולא מקונן. כדי שכמה ניתוחים ירוצו יחד צריך: חיבור נוסף לכל thread, מנעול אחד לכל כתיבה של בעל הסכמה על החיבור הראשי, ואישור מפורש ש-`progress` ו-`record_usage` יכולים לרוץ מתוך thread אחר בזמן שה-ticker רץ.

**קבצים:** `api/app/jobs/worker.py`; בדיקות ב-`api/tests/jobs/test_worker.py`.

**בדיקות לכתיבה קודם:**
1. `test_worker_connection_runs_as_the_user`: ‏`with ctx.worker_connection() as conn:` ואז `with ctx.user_transaction_on(conn) as c:` קורא שורה של המשתמש של העבודה (RLS חל) ולא רואה שורה של משתמש אחר; החיבור הראשי נשאר `IDLE` לאורך כל הזמן.
2. `test_worker_connection_is_closed_after_the_block`: אחרי היציאה מהבלוק (גם ביציאה עם חריגה) `conn.closed` הוא `True`.
3. `test_progress_from_threads_inside_keeping_alive`: בתוך `ctx.keeping_alive(interval=0.01)`, ארבעה threads קוראים `ctx.progress("analyzing", p)` עם אחוזים שונים 50 פעם כל אחד; אין חריגה, וה-`locked_at` של העבודה מתחדש.
4. `test_record_usage_from_threads`: ארבעה threads קוראים `ctx.record_usage([usage], exam_id=...)` עשר פעמים כל אחד בתוך `keeping_alive`; בסוף יש בדיוק 40 שורות ב-`app.ai_usage`.
5. `test_keepalive_inside_block_raises_job_lost_in_every_thread`: כשה-ticker מגלה שה-claim אבד (מעדכנים את `attempts` של השורה ידנית), קריאה ל-`ctx.keepalive()` מכל thread זורקת `JobLost`.
6. הבדיקות הקיימות של `keeping_alive` ו-`progress` עוברות בלי שינוי (כולל `RuntimeError` כשנכנסים עם טרנזקציה פתוחה על החיבור הראשי).

**מימוש:**
- `JobContext` מקבל שדה `_conninfo: str | None = field(repr=False, default=None)`, ו-`Worker.run_once` מעביר `self._conninfo`. בבדיקות, מי שבונה `JobContext` ישירות מעביר את ה-conninfo של מסד הבדיקות (ראו `tests/jobs/conftest.py`, שם החיבור של `studyflow_api` נבנה עם `make_conninfo`).
- `worker_connection()`: context manager שפותח `psycopg.connect(self._conninfo, row_factory=dict_row, autocommit=True)` וסוגר אותו ב-`finally`. בלי `_conninfo` זורק `RuntimeError("worker_connection needs the worker's conninfo")`.
- `user_transaction_on(conn)`: אותו דבר כמו `_user_transaction`, על החיבור שניתן.
- `_owner_lock: threading.Lock` (‏`field(default_factory=threading.Lock, init=False, repr=False)`). ‏`_beat`, ‏`record_usage`, וה-heartbeat בתוך ה-thread של ה-ticker רצים תחת המנעול. ‏`_require_idle` נשאר לפני הכתיבה.
- ה-docstring של `keeping_alive`: "the block itself must not use the connection" מתעדכן ל: "the block must not open a user transaction on the connection; progress and record_usage may run from any thread, under the owner lock".
- לא משנים את החתימות של `progress`, ‏`keepalive`, ‏`record_usage`.

**קריטריוני קבלה:** הבדיקות החדשות והקיימות ב-`tests/jobs/test_worker.py` עוברות (`STUDYFLOW_TEST_DB=studyflow_test_s59 uv run pytest tests/jobs/test_worker.py -q`); ‏`ruff` ו-`mypy` נקיים; אין שינוי התנהגות כשאף thread לא משתמש בכלים החדשים.

---

### Task 2: ה-runner המקבילי ודיווח ההתקדמות

**מודל למפתח: `opus`** — תיאום בין threads, ביטול של מה שעוד לא התחיל, ו-`JobLost` שהוא `BaseException`.

**מה ולמה:** הלוגיקה של "הרץ עד N בבת אחת, אסוף לפי הסדר, אל תתחיל חדשים אחרי כשל שעוצר" מופרדת ממודול העבודה, כדי שתיבדק בלי מסד ובלי Claude.

**קבצים:** `api/app/jobs/plan_parallel.py` (חדש); ‏`api/tests/jobs/test_plan_parallel.py` (חדש); ‏`api/tests/ai/fake_client.py` (תוספת).

**בדיקות לכתיבה קודם (`test_plan_parallel.py`, בלי מסד):**
1. `test_runs_at_most_limit_at_once`: ‏`run_limited(items=[1..6], fn, limit=3)` כש-`fn` רושם כמה רצים בו-זמנית (מונה תחת מנעול, עם `threading.Event` שמחזיק אותם); המקסימום הוא 3, וכל 6 רצו.
2. `test_results_keep_the_input_order`: ‏`fn` עם השהיות הפוכות; התוצאות חוזרות בסדר של `items`.
3. `test_stop_cancels_what_has_not_started`: ‏`fn` של הפריט הראשון מחזיר `Outcome(stop=True)`; עם `limit=1`, הפריטים שאחריו לא רצים ומסומנים `not_started`; עם `limit=3`, השניים שכבר רצו מסתיימים והתוצאה שלהם נשמרת.
4. `test_job_lost_waits_then_raises`: ‏`fn` של פריט אחד זורק `JobLost`; ה-runner מחכה שהאחרים שרצים יסתיימו, לא מתחיל חדשים, ואז זורק `JobLost`.
5. `test_unexpected_exception_waits_then_raises`: כמו 4, עם `RuntimeError`.
6. `test_progress_is_monotone`: ‏`ExamsProgress(report, count=3)`; דיווחים `("analyzing", 15)` מ-0, ‏`("reading_materials", 5)` מ-1, ‏`("saving", 90)` מ-2 וכו'. ‏`report` נקרא עם אחוז `5 + 80 × ממוצע / 100` (מעוגל למטה), האחוז לא יורד אף פעם, השלב הוא המוקדם ביותר מבין המבחנים שלא הסתיימו (`done(index)` מוציא מבחן מהחישוב של השלב ומכניס אותו כ-100 לממוצע), והשלב לא חוזר אחורה. דיווח שלא משנה לא אחוז ולא שלב לא קורא ל-`report`.
7. `test_progress_with_one_exam_matches_today`: עם `count=1`, ‏`("analyzing", 15)` מדווח 17 ו-`("saving", 90)` מדווח 77, כמו `_exam_progress` של היום (`int(5 + 80 × p / 100)`).

**ב-`fake_client.py`:** ‏`KeyedFakeClient(replies_by_exam: Mapping[str, Sequence[AnalysisReply | AiError]], *, barrier: threading.Barrier | None = None)`: מזהה את המבחן לפי השורה `name: <exam name>` בבקשה (‏`messages[0]["content"][0]["text"]`), מחזיר את התשובה הבאה של אותו מבחן, thread-safe (מנעול), ואם ניתן `barrier` מחכה עליו לפני שהוא עונה (כך בדיקה מוכיחה שכמה קריאות רצו יחד). ‏`calls` נשמר כרשימה תחת מנעול, עם שם המבחן.

**מימוש (`plan_parallel.py`):**
- `@dataclass(frozen=True) class Outcome[T]: value: T; stop: bool = False`.
- `run_limited(items: Sequence[I], fn: Callable[[int, I], Outcome[T]], *, limit: int) -> list[Outcome[T] | NotStarted]`: ‏`ThreadPoolExecutor(max_workers=limit, thread_name_prefix="analysis")`; מגישים פריט רק כשיש מקום ואין `stop`; ‏`BaseException` מפריט נשמרת, מחכים לכל מה שרץ, וזורקים את הראשונה (‏`JobLost` קודם לכל חריגה אחרת).
- `class NotStarted` (סמן).
- `class ExamsProgress`: מנעול, אחוז ושלב לכל מבחן, ‏`report(stage, percent)` שמקבל קולבק `(stage, percent) -> None` (בעבודה זה `ctx.progress`). ‏`for_exam(index) -> Callable[[str, int], None]` מחזיר את הקולבק של מבחן אחד, באותה חתימה כמו `progress` של `analyze_exam`. ‏`done(index)`.
- קבועים: `STAGE_ORDER: Final = ("reading_materials", "analyzing", "validating", "saving")`. ‏`EXAMS_START` ו-`EXAMS_SPAN` מיובאים מ-`plan_jobs` או מוגדרים פה ומיובאים שם (מקום אחד בלבד).

**קריטריוני קבלה:** ‏`uv run pytest tests/jobs/test_plan_parallel.py -q` עובר בלי מסד; ‏`ruff`, ‏`mypy` נקיים; אף שינוי ב-`plan_jobs.py` עדיין.

---

### Task 3: `generate_plan` מנתח במקביל

**מודל למפתח: `opus`** — מסלול שעולה כסף, עם כללי כשל וניסיון חוזר שחייבים להישאר זהים.

**תלות:** משימות 1–2, ו-**`s47b` ממוזג ל-`main`** (‏Task 13 שלו משנה את `_analyze_one` ואת `analyze_exam`). לפני שמתחילים: rebase על `main`, וקריאה של `plan_jobs.py` ו-`analysis.py` כמו שהם אחרי S47.

**מה ולמה:** הלולאה בטור ב-`generate_plan` הופכת לשלב מקבילי. ההחלטות על כל מבחן (מדולג, נותח בניסיון קודם, נכשל) וההחלטה הסופית (אף מבחן לא הצליח → כשל עם הקוד הראשון) נשארות בדיוק כמו היום.

**קבצים:** `api/app/jobs/plan_jobs.py`, ‏`api/app/config.py`; בדיקות ב-`api/tests/jobs/test_plan_jobs.py`; ‏`api/tests/test_config.py` (ההגדרה).

**בדיקות לכתיבה קודם (`test_plan_jobs.py`, עם `KeyedFakeClient`):**
1. `test_three_exams_are_analyzed_at_once`: שלושה מבחנים, `barrier=threading.Barrier(3, timeout=5)`. העבודה מסתיימת `done` (בלי barrier timeout), לכל מבחן יש משימות `ai`, והסדר של `result["exams"]` הוא הסדר של `payload["exam_ids"]`.
2. `test_parallel_one_is_serial`: עם `ai_parallel_analyses=1` ו-barrier של 2: הבדיקה מוכיחה שאין שתי קריאות יחד (ה-barrier נופל ב-timeout אם מנסים לחכות לשתיים; בפועל בונים בדיקה עם מונה של קריאות בו-זמניות שמקסימום שלו הוא 1).
3. `test_one_exam_fails_others_succeed`: מבחן 2 מחזיר פעמיים JSON לא תקין (`analysis_invalid`). העבודה `done`; מבחן 2 `failed` עם `analysis_invalid` ושורת `failed` ב-`app.analyses`; האחרים `analyzed`; הלוח נכתב מהם. (ההתנהגות של היום.)
4. `test_retryable_failure_lets_running_exams_finish`: מבחן 1 זורק `AiError("ai_unavailable", retry=True)`, מבחנים 2 ו-3 מצליחים, עם `limit=3`. העבודה חוזרת לתור (`queued`, ‏`error = 'ai_unavailable'`); למבחנים 2 ו-3 יש משימות; בניסיון הבא רק מבחן 1 נקרא (בדיקה על `calls`).
5. `test_account_failure_stops_new_exams`: ארבעה מבחנים, `limit=2`; מבחן 1 זורק `ai_no_credit`. העבודה `failed` עם `ai_no_credit`; מבחנים 3 ו-4 לא נקראו; מבחן 2, שכבר רץ, נשמר אם הצליח.
6. `test_failed_on_last_attempt_is_recorded`: כשל זמני בניסיון האחרון נרשם כ-`failed` של המבחן, והעבודה ממשיכה לשיבוץ (כמו היום).
7. `test_materials_checked_before_any_call`: מבחן 2 עם חומר `processing`, לא בניסיון האחרון. העבודה חוזרת לתור עם `materials_processing`, ו-`calls` ריק (גם מבחן 1 לא נקרא).
8. `test_usage_rows_carry_their_exam`: שלושה מבחנים במקביל; לכל שורה ב-`app.ai_usage` ה-`exam_id` של המבחן שלה (בדיקה שה-`exam_id` לא נדרס בין threads).
9. `test_progress_never_goes_back`: רושמים את כל הקריאות ל-`progress` (עוטפים את `ctx.progress`); האחוזים לא יורדים, השלבים לא חוזרים אחורה, האחרון לפני השיבוץ הוא `planning`/88.
10. `test_job_lost_in_one_thread_writes_nothing_more`: ה-claim אובד באמצע; העבודה לא נכתבת כ-done, אין `plan_generated`, ושורות ה-`ai_usage` של הקריאות שהסתיימו קיימות.
11. כל הבדיקות הקיימות ב-`test_plan_jobs.py` עוברות. בדיקות שמסתמכות על סדר הקריאות של `FakeAnalysisClient` עם יותר ממבחן אחד: מעבירים אותן ל-`KeyedFakeClient` או מריצים אותן עם `ai_parallel_analyses=1` ומוסיפים הערה למה.
12. `test_config.py`: ‏`AI_PARALLEL_ANALYSES` ריק → 3; ‏`0` ו-`6` נדחים.

**מימוש:**
- `config.py`: ‏`ai_parallel_analyses: int = Field(default=3, ge=1, le=5)` ליד `ai_max_retries`, עם הערה: "How many exams one generate_plan analyses at once (S59). 1 is the serial run."
- `generate_plan`:
  1. כמו היום: `_exam_ids`, ‏`progress("reading_materials", 2)`, תקציבים, ‏`failed_before`.
  2. מעבר ראשון בטור (חיבור ראשי, בלי קריאה): לכל מבחן מחליטים `skipped` / ‏`earlier` / ‏"צריך ניתוח", בדיוק בכללים של היום. לכל מבחן שצריך ניתוח: `_wait_for_materials(ctx, exam_id)` (זורק `materials_processing` לפני כל קריאה).
  3. אם יש מבחנים לניתוח: `client = _client(ctx)` פעם אחת (כמו היום, רק כשצריך).
  4. `with ctx.keeping_alive(interval=TICK_SECONDS):` ‏`run_limited(pending, analyze_one, limit=ctx.settings.ai_parallel_analyses)`.
  5. `analyze_one` (בתוך thread): ‏`with ctx.worker_connection() as conn:`, ‏`transaction=lambda: ctx.user_transaction_on(conn)`, ‏wrapper משלו `_UsageClient(ctx, client, exam_id)` (בלי `keeping_alive` בתוך הקריאה, כי ה-ticker כבר רץ ברמת העבודה; ‏`record_usage` אחרי כל קריאה, גם כשנזרק `JobLost`), ‏`progress=exams_progress.for_exam(i)`, ‏`keepalive=ctx.keepalive`. ‏`AnalysisFailed` מתורגם כמו ב-`_analyze_one` של היום, עם הבדל אחד: במקום `raise JobFailed(...)` מחזירים `Outcome(..., stop=True)` עם הקוד ועם סימון אם הוא של החשבון או זמני, וההחלטה נעשית אחרי שכולם הסתיימו.
  6. אחרי השלב המקבילי, בסדר: אם היה כשל של החשבון → `JobFailed(code)` (הראשון לפי סדר ה-payload). אחרת אם היה כשל זמני ולא בניסיון האחרון → `JobFailed(code, retry=True)`. כשל זמני בניסיון האחרון נרשם כ-`failed` של המבחן (`_record_failed`, דרך החיבור של אותו thread או של הראשי אחרי השלב, לא בתוך ה-ticker), כמו היום.
  7. מבחן `NotStarted` (בוטל אחרי כשל שעוצר) לא נכנס ל-`result`, כי העבודה ממילא נכשלת או חוזרת לתור.
  8. השיבוץ, ה-onboarding וה-XP: בלי שינוי.
- `_KeptAliveClient` נשאר עבור `reanalyze_exam` בלבד (קריאה אחת, בלי מקביליות), או נמחק אם `_UsageClient` + `keeping_alive` חיצוני מחליפים אותו גם שם; לבחירת המפתח, עם בדיקה קיימת שעוברת.
- ה-docstring של המודול: פסקה על השלב המקבילי, ההגדרה, והכלל "כשל לא עוצר קריאה שכבר רצה".

**פקודות:** `STUDYFLOW_TEST_DB=studyflow_test_s59 uv run pytest tests/jobs -q`, ואז כל `uv run pytest -q`; ‏`ruff`; ‏`mypy`.

**קריטריוני קבלה:** כל הבדיקות עוברות; עם `ai_parallel_analyses=1` כל בדיקה קיימת עוברת בלי שינוי בציפיות; ‏`git diff` לא נוגע ב-`app/services/analysis.py` וב-`app/domain`.

---

### Task 4: המדידה: `generate_eval.py` במקביל, ו-`first-days` חינם

**מודל למפתח: `sonnet`** — שינויים קטנים בכלי מדידה קיימים, עם בדיקות יחידה.

**תלות:** משימה 3.

**מה ולמה:** (א) ה-guard של העלות ב-`generate_eval.py` עוטף את הלקוח של ה-worker וסופר `spent`; עכשיו הוא נקרא משלושה threads, ולכן חייב מנעול. ה-eval גם צריך להדפיס את הזמנים של העבודה, כי זו המדידה של שלב א' ב-worker האמיתי. (ב) כדי להחליט על שלב ב' צריך לדעת מתי ה-stream מגיע לדקות של שני ימים *לפי פרופיל אמיתי* (240, ‏480, ‏720 דקות), ולא רק ל-240 שנמדדו. הנתונים כבר שמורים ב-JSON של 2.12.2026.

**קבצים:** `api/eval/generate_eval.py`, ‏`api/eval/latency_eval.py`, ‏`api/eval/latency_metrics.py`; בדיקות ב-`api/tests/eval_latency/` ובקובץ הבדיקות הקיים של `generate_eval` (המפתח מוצא לפי `rg -l generate_eval tests`; אם אין, ‏`api/tests/eval_latency/test_generate_guard.py` חדש); ‏`api/eval/README.md`.

**בדיקות לכתיבה קודם:**
1. ה-guard: עשרה threads קוראים יחד ל-`complete` של ה-guard מעל לקוח מזויף שמחזיר `usage` קבוע; ‏`spent` בסוף שווה בדיוק לסכום; קריאה שעוברת את `--max-usd` נדחית גם כשהיא מגיעה יחד עם אחרות (הבדיקה של `spent + estimate × CALL_SAFETY` והעדכון שלו הם צעד אחד תחת המנעול: מזמינים את העלות המוערכת לפני הקריאה ומתקנים אחריה).
2. הדפסת הזמנים: פונקציה טהורה `job_timing(job_row) -> dict` שמחזירה `queue_s` (`started_at - created_at`), ‏`run_s` (`finished_at - started_at`), ובשלב ב' גם `preview_s` (`preview.written_at - started_at`, או `None`). השורה על המסך: `job: status=done queue_s=2.1 run_s=34.2`.
3. `first-days`: ‏`first_days_times(saved_json, minutes=[240, 480, 720]) -> dict[int, list[float | None]]`: לכל קריאה מוצלחת בקובץ, הזמן (`t`) של המשימה הראשונה שה-`cumulative_minutes` שלה הוא לפחות N, או `None` אם לא הגיעו. בדיקה על JSON קטן שנבנה בבדיקה, עם שתי קריאות ושלוש משימות.

**מימוש:**
- `generate_eval.py`: ‏`threading.Lock` ב-guard; הדפסת `job_timing` אחרי שהעבודה מסתיימת, וכתיבתו ל-JSON המלא.
- `latency_eval.py`: תת-פקודה `first-days <path> [--minutes 240,480,720]`, בלי רשת, שמדפיסה לכל N חציון (מינימום–מקסימום) והכמות שלא הגיעה. הפלט: מספרים בלבד.
- `README.md` של ה-eval: שתי שורות על התוספות.

**קריטריוני קבלה:** הבדיקות עוברות; ‏`uv run python eval/latency_eval.py first-days /Users/eyalatar/studyflow/api/eval/results/latency/20261202T185636Z-latency.json --minutes 240,480,720` רץ בלי רשת ומדפיס שלוש שורות (המפתח מצרף את הפלט לדוח: זה הנתון של החלטה 1); ‏`uv run python eval/generate_eval.py` (בלי `--run`) עדיין מדפיס את ההערכה.

---

### Task 5: טווחי הזמן במסך הבנייה, לפי המדידה

**מודל למפתח: `sonnet`** — שינוי קטן בממשק עם הנוסחים כתובים כאן.

**תלות:** אין (אפשר לפני המיזוג של `s47b`). הערכים מניחים ששלב א' ייכנס; אם המשימה ממוזגת לפני משימה 3, הטווחים עדיין נכונים למבחן אחד עד שלושה כמעט תמיד (מבחן אחד: 25 שניות).

**מה ולמה:** ‏`BUILD_MINUTES` ב-`onboarding/buildTime.ts` נקבע ב-S58 כהערכה לפי מספר הקבצים (1–10 דקות). במדידה של 2.12.2026 קריאת הקבצים זניחה (0.01 שנ' לקובץ), והזמן הוא זמן הניתוח: 20–35 שניות למבחן, ובמקביל עד 3 מבחנים יחד. לכן הטווח נקבע לפי **מספר המבחנים**, ובשניות.

**קבצים:** `web/src/onboarding/buildTime.ts`, ‏`buildTime.test.ts`, ‏`BuildingStep.tsx`, ‏`web/src/i18n/en.ts` (המפתח `building.intro` בלבד); ‏`web/shots/scenes.ts` רק אם scene קיים צריך נתון אחר.

**הערכים (מדויקים):**
```ts
// How long the first plan takes to build, by the number of exams it analyses. Measured on
// 2 December 2026 (S61, api/eval/latency_eval.py): one analysis takes 20–35 seconds, and up
// to 3 run at once (S59, AI_PARALLEL_ANALYSES). Reading the files is negligible.
export const BUILD_TIME = [
  { fromExams: 7, minMinutes: 2, maxMinutes: 3 },
  { fromExams: 4, minMinutes: 1, maxMinutes: 2 },
  { fromExams: 0, minMinutes: 0, maxMinutes: 1 },
] as const
export type BuildTime = { kind: 'underMinute' } | { kind: 'minutes'; min: number; max: number }
export function buildTime(exams: number): BuildTime
```
שורה שה-`maxMinutes` שלה 1 מחזירה `{ kind: 'underMinute' }`; האחרות `{ kind: 'minutes', min, max }`. מספר שלילי מתפרש כ-0.

**הנוסחים ב-`en.building`:**
- `introUnderMinute: 'This usually takes under a minute. You can close the page: I’ll keep working, and your plan will be on your calendar when you’re back.'`
- `intro: (min: number, max: number) => \`This usually takes ${String(min)}–${String(max)} minutes. You can close the page: I’ll keep working, and your plan will be on your calendar when you’re back.\`` (בלי שינוי בנוסח, רק ההערה מעליו מפנה ל-`buildTime.ts` ול-S59).

**בדיקות לכתיבה קודם (`buildTime.test.ts`):** ‏0, ‏1, ‏3 מבחנים → `underMinute`; ‏4 ו-6 → ‏1–2; ‏7 ו-12 → ‏2–3; ‏-1 → `underMinute`. ב-`BuildingStep.test.tsx` (הבדיקה הקיימת של הטווח): עם שני מבחנים המשפט הוא `introUnderMinute`; עם חמישה, "1–2 minutes".

**מימוש:** ‏`BuildingStep` מחשב `buildTime(exams.data?.length ?? 0)` במקום `buildMinutes(files)`. ה-`useMaterials` נשאר (הוא עדיין מחכה שהחומרים יסתיימו לפני שמתחילים), אבל `files` כבר לא משמש לטווח; אם הוא לא משמש לשום דבר אחר, מוציאים אותו מה-`combine`. ‏`buildMinutes` ו-`BUILD_MINUTES` נמחקים.

**פקודות:** `npm test`, ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm run build`; ‏`npm run shots -- --filter onboarding-building --no-build` אחרי build.

**קריטריוני קבלה:** הכול ירוק; הצילום של `onboarding-building-data` מראה את המשפט החדש; אין שגיאת קונסול.

---

### Task 6: המסמכים של שלב א'

**מודל למפתח: `haiku`** — עדכון טקסט במקומות ידועים, בלי קוד.

**תלות:** משימות 1–5.

**קבצים:** `docs/spec/2026-10-19-studyflow-v2-design.md` (סעיף 7.8, הפסקה "`generate_plan`" של S12, והשלבים); ‏`docs/ops/production.md` (רשימת משתני הסביבה של ה-worker); ‏`CLAUDE.md` (רק אם יש בו רשימת משתנים של ה-worker; אם אין, לא נוגעים).

**מה כותבים:**
- ב-7.8, פסקה **(S59)** אחרי הפסקה של S12: הניתוחים רצים במקביל עד `AI_PARALLEL_ANALYSES` (‏3; ‏1 = בטור), כל אחד ב-thread עם חיבור משלו; ticker אחד לעבודה; כשל לא עוצר קריאה שכבר רצה, ואחרי כשל של החשבון או כשל זמני לא מתחילים מבחנים חדשים; החומרים של כל המבחנים נבדקים לפני הקריאה הראשונה; ההתקדמות היא ממוצע המבחנים והשלב המוקדם ביותר, ולא יורדת. המדידה: ‏3 מבחנים, 79 שניות בטור מול 34 במקביל (2.12.2026).
- ב-`production.md`: ‏`AI_PARALLEL_ANALYSES` (ברירת מחדל 3, טווח 1–5), ושכל עבודה פותחת עד מספר כזה של חיבורים נוספים למסד: לבדוק שמגבלת החיבורים של Supabase (או ה-pooler שב-`WORKER_DATABASE_URL`) מכילה אותם.

**קריטריוני קבלה:** הטקסט בעברית עם מונחים באנגלית, בלי אימוג'י; אין שינוי קוד.

---

# שלב ב': לוח שמתמלא

> כל שלב ב' מתחיל רק אחרי ששלב א' מוזג ל-`main`, ו-`s47b` כבר בפנים. אם אייל בחר בגישה 3 (החלטה 1), מבצעים רק את 7, ‏8, ‏11, והחלק של משימה 12 שכותב את רשימת המשימות שנסגרו ל-`preview` (בלי שיבוץ ובלי נעיצה), ומסך הבנייה מציג אותן במקום משימות 13–14. המנהל מבקש מהמתכנן עדכון לתוכנית במקרה כזה.

### Task 7: מפרק ה-stream עובר ל-`app/`

**מודל למפתח: `opus`** — מכונת מצבים על JSON חלקי שהמוצר עכשיו סומך עליה; טעות שקטה מציגה משימה שלא קיימת.

**מה ולמה:** ‏`ObjectScanner` (S61) נכתב ככלי מדידה ב-`api/eval/latency_stream.py`. המוצר צריך אותו, ולכן הוא עובר ל-`app/ai/stream_tasks.py`, ומעליו מחלקה שמחזיקה את המשימות שכבר נסגרו **אחרי בדיקה של כל אחת** (`TaskOut`, אותו מודל Pydantic של התשובה המלאה), והנושאים (בשביל המשקל). ה-eval מייבא משם, כך שיש קוד אחד.

**קבצים:** `api/app/ai/stream_tasks.py` (חדש); ‏`api/eval/latency_stream.py` (מייבא את `ObjectScanner` מ-`app.ai.stream_tasks` במקום להגדיר אותו); ‏`api/tests/ai/test_stream_tasks.py` (חדש); הבדיקות הקיימות ב-`api/tests/eval_latency/` עוברות בלי שינוי.

**בדיקות לכתיבה קודם:**
1. כל הבדיקות של `ObjectScanner` שיש היום ב-`tests/eval_latency/` מועתקות ל-`test_stream_tasks.py` ומייבאות מ-`app.ai.stream_tasks` (escape שנחתך באמצע chunk, מחרוזת עם `{` ו-`]`, מפתח עם escape, פריט לא תקין שנזרק).
2. `TaskStream.feed(text)` על תשובה תקינה מלאה, ב-chunks של 1, ‏7 ו-64 תווים: ‏`tasks()` מחזיר את אותם `TaskOut` שב-`parse_output(full).tasks`, באותו סדר; ‏`topic_weights()` מחזיר `{T1: 5, ...}` מאותה תשובה.
3. משימה שלא עוברת את `TaskOut` (למשל `minutes: 2`, או `kind: "custom"`, או שדה נוסף) לא נכנסת, והמשימות שאחריה כן נכנסות.
4. `new_attempt()` מאפס הכול: אחרי חצי תשובה, `new_attempt()`, ואז תשובה אחרת מלאה, ‏`tasks()` מחזיר רק את המשימות של התשובה השנייה.
5. `minutes()` הוא סכום ה-`minutes` של `tasks()`.
6. thread-safety: thread אחד מזין, thread שני קורא `snapshot()` (טאפל של המשימות והמשקלים) בלולאה; אין חריגה, וכל snapshot הוא קידומת של הרשימה הסופית.
7. אין לוג: `caplog` ריק אחרי הזנה של תשובה עם משימה לא תקינה.

**מימוש:**
- `ObjectScanner` עובר כמו שהוא (שם, התנהגות, docstring).
- `class TaskStream`: ‏`feed(text: str) -> int` (מחזיר כמה משימות חדשות נכנסו), ‏`new_attempt()`, ‏`tasks() -> tuple[TaskOut, ...]`, ‏`topic_weights() -> Mapping[str, int]`, ‏`minutes() -> int`, ‏`snapshot()`. מנעול פנימי. פריט של `topics` נבדק עם `TopicOut.model_validate` ופריט של `tasks` עם `TaskOut.model_validate`; ‏`ValidationError` נבלע בשקט.
- `latency_stream.py`: ‏`from app.ai.stream_tasks import ObjectScanner`, והגדרת המחלקה שם נמחקת. ‏`StreamObserver` נשאר ב-eval.

**קריטריוני קבלה:** ‏`uv run pytest tests/ai/test_stream_tasks.py tests/eval_latency -q` עובר; ‏`ruff`, ‏`mypy` נקיים.

---

### Task 8: הטקסט של ה-stream מגיע ל-`run_analysis`

**מודל למפתח: `sonnet`** — הרחבה קטנה של Protocol ושל לולאת הניסיונות, עם בדיקות מעל `MockTransport`.

**תלות:** משימה 7.

**מה ולמה:** כל thread צריך לראות את הטקסט של **הקריאה שלו**. ה-`on_event` של S61 הוא פרמטר של ה-constructor, והלקוח אחד לכל העבודה; לכן מוסיפים ל-`complete()` פרמטר `on_text` שמקבל רק את הטקסט (בלי אירועים של ה-SDK), ו-`run_analysis`, שיודע מתי מתחיל ניסיון, קורא ל-`new_attempt()` לפני כל קריאה. כך הפרטים של ה-SDK נשארים בלקוח, והלוגיקה של הניסיונות נשארת במקום אחד.

**קבצים:** `api/app/ai/client.py`, ‏`api/app/services/analysis.py`; ‏`api/tests/ai/fake_client.py`, ‏`api/tests/ai/test_client.py`, הבדיקות של `analysis` (`rg -l "run_analysis|analyze_exam" tests`); כל מי שמממש `complete` (`rg -n "def complete" api`): ‏`app/jobs/plan_jobs.py` (ה-wrappers), ‏`app/jobs/timetable.py` אם יש שם wrapper, ‏`eval/generate_eval.py` (ה-guard), והמזויפים ב-`tests/`.

**בדיקות לכתיבה קודם:**
1. `test_client.py`: ‏`complete(..., on_text=chunks.append)` מעל `MockTransport` עם stream של שני `text_delta`: ‏`chunks == ['{"a":', '"b"}']`; בלי `on_text` הכול כמו היום; ‏`on_text` נקרא לפני `keepalive` על אותו אירוע; אירועי `thinking_delta` לא מגיעים ל-`on_text`.
2. `run_analysis(..., stream=ts)` עם מזויף שמזרים את הטקסט ב-chunks דרך `on_text`: אחרי ניסיון ראשון לא תקין וניסיון שני תקין, ‏`ts.tasks()` הוא של הניסיון השני בלבד (בדיקה ש-`new_attempt()` נקרא לפני כל קריאה).
3. `AnalysisOutcome.output` הוא ה-`AnalysisOutput` אחרי `trim_to_budget` (המשימות שנשמרו בפועל), ו-`AnalysisOutcome.task_ids` כמו היום.
4. כל הבדיקות הקיימות עוברות (המזויפים מקבלים את הפרמטר החדש ומתעלמים ממנו, חוץ מהמזויף הזורם).

**מימוש:**
- `AnalysisClient.complete(..., on_text: Callable[[str], None] | None = None)`. ב-`AnthropicAnalysisClient.complete`: בלולאה, אחרי `on_event` (אם יש) ולפני `keepalive`: ‏`if on_text is not None and event.type == "content_block_delta" and event.delta.type == "text_delta": on_text(event.delta.text)` (עם `getattr` כמו ב-`StreamObserver`). ‏`on_event` של S61 נשאר.
- `FakeAnalysisClient`: מקבל `on_text` ומתעלם; מזויף חדש `StreamingFakeClient(replies, chunk=16)` שקורא `on_text` עם התשובה בחתיכות לפני שהוא מחזיר אותה.
- `run_analysis(..., stream: TaskStream | None = None)`: לפני כל `client.complete`: ‏`if stream is not None: stream.new_attempt()`, ומעביר `on_text=stream.feed if stream is not None else None`.
- `_prepare`, ‏`analyze_exam`: פרמטר `stream: TaskStream | None = None` שעובר הלאה. ‏`draft_analysis` לא מעביר (ניתוח חוזר לא משבץ).
- `AnalysisOutcome` מקבל `output: AnalysisOutput` (ה-`draft.output`).
- ה-wrappers ב-`plan_jobs.py` וה-guard ב-`generate_eval.py` מעבירים `on_text` הלאה.

**קריטריוני קבלה:** כל `uv run pytest -q` עובר; ‏`ruff`, ‏`mypy` נקיים; הפרמטר `on_event` עדיין עובד ב-`latency_eval.py` (הבדיקות שלו עוברות).

---

### Task 9: הדומיין של הטיוטה: הימים, המשימות החלקיות, הנעיצה

**מודל למפתח: `opus`** — לב ההבטחה לסטודנט: המרה שחייבת להיות זהה למה שהלוח האמיתי יראה, ונעיצה שלא שוברת את המתכנן.

**תלות:** משימה 8, ו-`s47b` ב-`main`.

**מה ולמה:** פונקציות טהורות (בלי מסד) שעונות על: אילו ימים הם "היומיים הראשונים", כמה דקות צריך כדי למלא אותם, איך משימות חלקיות מה-stream הופכות ל-`Task` של המתכנן, איך מחשבים את בלוקי הטיוטה, ואיך מכניסים אותם ל-`replan` הסופי ומוציאים אותם ממנו.

**קבצים:** `api/app/domain/first_days.py` (חדש; לא בתוך `app/domain/planner/`, כדי לא לגעת בחבילה של S47); ‏`api/tests/test_first_days_domain.py` (חדש); בדיקת מסד אחת ב-`api/tests/jobs/test_plan_jobs.py` או בקובץ חדש `api/tests/db/test_preview_tasks_match.py`.

**הפונקציות (חתימות מדויקות):**
```python
PREVIEW_DAYS: Final = 2

def first_study_days(profile: Profile, exams: Sequence[Exam], now: dt.datetime,
                     count: int = PREVIEW_DAYS) -> tuple[dt.date, ...]
    # The first `count` dates of the union of exam_study_dates(profile, exams, now).

def first_days_minutes(profile: Profile, exams: Sequence[Exam], now: dt.datetime,
                       days: Sequence[dt.date]) -> int
    # The planning capacity of those days, as the planner counts it (the same per-day
    # minutes exam_budgets shares: min(daily budget, the day's windows)).

def preview_task_id(job_id: UUID, exam_id: UUID, key: str) -> UUID
    # uuid5 of a fixed namespace with f"{job_id}:{exam_id}:{key}".

def preview_tasks(job_id: UUID, exam: Exam, tasks: Sequence[TaskOut],
                  topic_weights: Mapping[str, int]) -> tuple[Task, ...]
    # The planner tasks the board would have after save_analysis of these tasks: the same
    # fields load_board maps (kind, minutes, focus, depends_on, topic weight, status todo,
    # source ai, position by order, gap_days 0, optional False). A task whose depends_on is
    # not in `tasks` is dropped, and so is every task that depends on a dropped one.

def preview_blocks(profile, exams, tasks: Sequence[Task], existing: Sequence[ExistingBlock],
                   now: dt.datetime, days: Sequence[dt.date],
                   preview_ids: Collection[UUID]) -> tuple[PlannedBlock, ...]
    # replan(profile, exams, tasks, existing, now), then only the new blocks
    # (block_id is None) of tasks in preview_ids whose local start date is in `days`,
    # sorted by start, at most MAX_PREVIEW_BLOCKS.

@dataclass(frozen=True) class Pin: block_id: UUID; task_id: UUID; interval: Interval; why: BlockWhy | None

def pins_for(preview: Sequence[PreviewBlock], final_tasks: Mapping[tuple[UUID, str], tuple[UUID, TaskOut]],
             now: dt.datetime) -> tuple[Pin, ...]
    # A preview block becomes a pin only when the final task with the same (exam_id, key)
    # exists, equals the preview's TaskOut on title, kind, minutes, focus, topic_key and
    # depends_on, and the block starts at or after `now`.

def release_pins(result: PlanResult, pins: Sequence[Pin]) -> PlanResult
    # Every PlannedBlock whose block_id is a pin's becomes a new block (block_id None) with
    # the pin's why; nothing else changes.
```
`PreviewBlock` הוא dataclass עם השדות של בלוק ב-`jobs.preview` (ראו Global Constraints) ועם ה-`TaskOut` המקורי (לא נכתב ל-JSON). ‏`MAX_PREVIEW_BLOCKS = 40` מוגדר כאן.

**בדיקות לכתיבה קודם:**
1. `first_study_days`: פרופיל עם יום מנוחה מחר → היום ומחרתיים; עם שני מבחנים בטווחים שונים → האיחוד; ‏`count=1`.
2. `first_days_minutes`: פרופיל של 240 דקות ביום עם חלונות רחבים → 480; יום שהחלונות שלו 90 דקות → 240 + 90.
3. `preview_tasks`: תלות שמחוץ לקידומת נזרקת יחד עם מי שתלוי בה; המזהים יציבים (אותו קלט → אותם מזהים).
4. **התאמה למסד** (בדיקת מסד): ‏`save_analysis` של תשובה מלאה, ואז `load_board` → המשימות של המבחן; ‏`preview_tasks` של אותה תשובה → שווה להן בכל שדה חוץ מ-`id` ו-`depends_on` (שממופים דרך המפתחות). הבדיקה הזו מבטיחה שהטיוטה משובצת מאותו קלט שהלוח האמיתי יקבל. אם S47 Task 13 מוסיף ב-`save_analysis` משימות `plan` (סבבים), הבדיקה משווה רק את משימות ה-`ai`, ומתעדת בהערה שהסבבים לא נמצאים בטיוטה (הם מתחילים ממילא אחרי `gap_days = 2` מהלמידה).
5. `preview_blocks`: על לוח עם מבחן אחד ו-10 משימות, כל הבלוקים שחוזרים ביומיים הראשונים, ממוינים, ולכל אחד `why` (בלוק חדש של S47); לא חוזר בלוק של משימה שאינה ב-`preview_ids`.
6. `pins_for`: משימה שהכותרת שלה השתנתה → בלי pin; משימה שנזרקה (לא קיימת) → בלי pin; בלוק שמתחיל לפני `now` → בלי pin; התאמה מלאה → pin.
7. **הנעיצה עובדת:** ‏`replan` עם `existing + [ExistingBlock(id=pin.block_id, task_id=pin.task_id, interval=pin.interval, status=BlockStatus.PLANNED, pinned=False) for pin in pins]` ואז `release_pins`: כל ה-pins חוזרים באותו `interval`, עם `block_id is None` וה-`why` שלהם, על לוח שבו התשובה המלאה היא הקידומת ועוד משימות מאוחרות.
8. Property (hypothesis, ‏`max_examples=50`, על ה-strategies של `tests/planner/strategies.py`): לכל לוח וקידומת, ‏`release_pins(replan(... + pins))` לא מכיל בלוק עם `block_id` של pin, ואין שני בלוקים חופפים.

**קריטריוני קבלה:** הבדיקות עוברות; ‏`git diff` לא נוגע ב-`app/domain/planner/` וב-`app/domain/rounds.py`; ‏`ruff`, ‏`mypy` נקיים.

---

### Task 10: שער איכות: הטיוטה על מאגר המקרים (חינם)

**מודל למפתח: `opus`** — הגדרת מדידה שההחלטה אם לבנות ממשק נשענת עליה.

**תלות:** משימה 9.

**מה ולמה:** לפני שבונים ממשק, מודדים על מאגר המקרים של S47 (לוחות סינתטיים ותשובות שמורות של Claude) מה קורה כשהיומיים הראשונים נקבעים מקידומת של המשימות: כמה מבלוקי הטיוטה נשארים, והאם הלוח הסופי גרוע יותר מלוח שנבנה בלי נעיצה. הכול בלי רשת ובלי כסף.

**קבצים:** `api/eval/preview_eval.py` (חדש; לא נוגעים בקבצים של `eval/bank/`, שהם של S47, רק מייבאים מהם); ‏`api/tests/eval_bank/test_preview_eval.py` (חדש); ‏`api/eval/README.md` (פסקה).

**ההדמיה, לכל לוח של המאגר (`build_boards` עם אותן ברירות מחדל של `bank_eval.py planner`):**
1. `now` של הלוח; ‏`days = first_study_days(...)`; ‏`need = first_days_minutes(...)`.
2. לכל מבחן, הקידומת: המשימות לפי `position` עד שסכום הדקות מגיע ל-`min(need, budget של המבחן)` (או כל המשימות), דרך `preview_tasks` (התלויות שנזרקות נזרקות).
3. `preview = preview_blocks(...)` על המשימות של הקידומת.
4. `pinned = release_pins(replan(... כל המשימות ..., existing + pins), pins)`, כש-`pins` הם כל בלוקי הטיוטה (כאן התשובה הסופית זהה לקידומת, כך שכל בלוק מקבל pin).
5. `free = replan(... כל המשימות ..., existing)`: מה שהיה קורה היום.

**המדדים (לכל לוח, ומסוכמים):** ‏`kept` = חלק בלוקי הטיוטה שנמצאים ב-`pinned` באותו `interval`; ההפרש בין `pinned` ל-`free` בכל מדד של `schedule_metrics` ו-`s47_metrics` (מ-`eval/bank/metrics.py`); ‏`core_unscheduled_delta` = דקות הליבה שלא נכנסו ב-`pinned` פחות ב-`free`.

**הסף (השער):** עובר רק אם (א) החציון של `kept` הוא 0.9 ומעלה; (ב) ‏`core_unscheduled_delta` הוא 0 ב-95% מהלוחות לפחות, ובאף לוח לא יותר מ-60 דקות; (ג) אף מדד מסוכם של `s47_metrics` לא גרוע מ-`free` יותר מהסובלנות שה-`--compare` של `bank_eval.py` משתמש בה לרגרסיה (מייבאים את אותה פונקציה מ-`eval/bank/report.py`, לא מעתיקים ערכים). קוד יציאה 0 כשעובר, 3 כשלא.

**בדיקות לכתיבה קודם:** על שלושה לוחות קטנים שנבנים בבדיקה: ‏`kept == 1.0` כשהקידומת היא כל המשימות; מדד הדלתא הוא 0 כש-`pinned` ו-`free` זהים; קוד היציאה 3 כשמזריקים לוח שבו הנעיצה משאירה 90 דקות ליבה בחוץ. ‏`check_codes_only` של `report` עובר על הפלט (בלי כותרות).

**פלט:** שורה מסוכמת על המסך, ו-`eval/results/preview-<UTC>.json` ו-`.md` (מחוץ ל-git, כמו שאר התוצאות).

**קריטריוני קבלה:** הבדיקות עוברות; ‏`uv run python eval/preview_eval.py` רץ על כל המאגר בלי רשת. **המפתח מצרף לדוח את השורה המסוכמת ואת קוד היציאה. אם הקוד הוא 3, המנהל עוצר את שלב ב' ומעביר לאייל את החלטה 1.**

---

### Task 11: עמודת `preview` בעבודה

**מודל למפתח: `sonnet`** — מיגרציה ועמודה בסגנון שכבר קיים בפרויקט, עם בדיקת סכמה.

**תלות:** משימה 10 עברה.

**מה ולמה:** הטיוטה נשמרת בשורה של העבודה, שה-worker כבר כותב בתור בעל הסכמה ושהדפדפן כבר קורא כל 2 שניות.

**קבצים:** `api/migrations/versions/0020_job_preview.py` (חדש); ‏`api/app/jobs/queue.py`; ‏`api/app/services/jobs.py`, ‏`api/app/schemas/jobs.py`, ‏`api/app/routers/jobs.py`; בדיקות: `api/tests/db/test_job_preview_schema.py` (חדש, בסגנון `tests/db/test_first_plan_xp.py`), ‏`api/tests/jobs/test_queue.py`, ובדיקת ה-API של `GET /jobs/{id}` (`rg -l "/jobs/" tests/api`).

**המיגרציה:** `uv run alembic revision --rev-id 0020 -m "job_preview"` עם SQL מפורש:
```sql
ALTER TABLE app.jobs ADD COLUMN preview jsonb;
ALTER TABLE app.jobs ADD CONSTRAINT jobs_preview_size
  CHECK (preview IS NULL OR (jsonb_typeof(preview) = 'object' AND pg_column_size(preview) <= 32768));
```
ה-downgrade מוריד את ה-constraint ואת העמודה. ‏`down_revision = "0019"` (או המספר האחרון ב-`main` בזמן המימוש). אין צורך ב-GRANT: ל-`authenticated` יש `SELECT` על כל הטבלה, ו-INSERT רק על `(user_id, kind, payload)`, כך שמשתמש לא יכול לכתוב את העמודה.

**בדיקות לכתיבה קודם:**
1. סכמה: העמודה קיימת; ‏JSON של 40 KB נדחה; מערך נדחה; ‏`authenticated` לא יכול לעדכן אותה (`UPDATE` נכשל ב-permission).
2. `write_preview(conn, job_id, attempts, preview) -> bool`: מסונן על הגדר של ה-claim (`_FENCE`), מחזיר `False` כשה-claim אבד.
3. `requeue`, ‏`fail` ו-`finish` מאפסים את `preview` ל-NULL.
4. `GET /jobs/{id}` מחזיר `preview` (או `null`); משתמש אחר מקבל 404 כמו היום.

**מימוש:** ‏`write_preview` ב-`queue.py` ליד `heartbeat`; ‏`JobContext.publish_preview(preview: Mapping[str, Any]) -> None` ב-`worker.py`, תחת `_owner_lock`, זורק `JobLost` כשהגדר סגורה; ‏`JobOut.preview: dict[str, Any] | None`; ‏`read_job` קורא את העמודה. אחרי המיגרציה: לעדכן את ה-README של ה-ops אם יש בו רשימת מיגרציות.

**קריטריוני קבלה:** הבדיקות עוברות; ‏`uv run alembic upgrade head` על מסד הבדיקות (הבדיקות עושות את זה) ו-downgrade של צעד אחד עובדים. **המיגרציה לא מורצת על פרויקט ה-dev ב-Supabase על ידי המפתח**: המנהל מריץ אותה לפי `docs/ops/production.md` אחרי המיזוג.

---

### Task 12: ה-worker כותב טיוטה, ונועץ אותה בלוח הסופי

**מודל למפתח: `opus`** — מחבר stream, threads, מתכנן וכתיבה עם גדר; צריך לשמור על כל כללי הכשל של שלב א'.

**תלות:** משימות 9 ו-11.

**מה ולמה:** כאן הכול מתחבר: כל thread של מבחן מזין `TaskStream` משלו; ה-thread הראשי בודק כל חצי שנייה אם יש מספיק; כשיש, הוא מחשב את הטיוטה פעם אחת וכותב אותה; ובסוף הוא נועץ את מה שהתאים.

**קבצים:** `api/app/jobs/plan_jobs.py`, ‏`api/app/jobs/plan_parallel.py` (הלולאה של ההמתנה מקבלת קולבק תקופתי); בדיקות ב-`api/tests/jobs/test_plan_jobs.py` (עם `StreamingFakeClient` / ‏`KeyedFakeClient` שזורם).

**ההתנהגות (מדויקת):**
1. לפני השלב המקבילי (מחוץ ל-`keeping_alive`): ‏`snapshot = load_board(conn, user_id, ctx.clock())` בטרנזקציה של המשתמש; ‏`days = first_study_days(snapshot.profile, snapshot.exams, now)`; ‏`need = first_days_minutes(...)`. אם `days` ריק, אין טיוטה בעבודה הזו.
2. לכל מבחן שמנותח: ‏`TaskStream` משלו, שעובר ל-`analyze_exam(stream=...)`.
3. ה-runner (משימה 2) מקבל `tick: Callable[[], None]` ו-`tick_seconds = 0.5`, שנקרא ב-thread הראשי בזמן ההמתנה. ה-`tick` כאן: אם עוד לא נכתבה טיוטה, ולכל מבחן שמנותח `stream.minutes() >= min(need, budget[exam])` או שהמבחן כבר הסתיים (הצליח או נכשל), מחשבים טיוטה. מבחן שנכשל לא תורם משימות; מבחן שהצליח תורם את המשימות הסופיות שלו (מ-`AnalysisOutcome.output`).
4. החישוב: ‏`tasks = snapshot.tasks + preview_tasks(...)` לכל מבחן; ‏`blocks = preview_blocks(..., now=ctx.clock(), days=days, preview_ids=...)`. אם אין בלוקים, לא כותבים כלום (ולא מנסים שוב). אחרת בונים את ה-JSON (Global Constraints), חותכים מהסוף עד שהוא קטן מ-`MAX_PREVIEW_BYTES`, ו-`ctx.publish_preview(...)`. ה-`PreviewBlock`-ים נשמרים בזיכרון של העבודה.
5. שורת לוג: `job %s preview after %d ms blocks=%d` (מ-`ctx.now`).
6. הטיוטה נכתבת **פעם אחת בלבד** לכל ניסיון של העבודה.
7. בטרנזקציה הסופית: אחרי `load_board(lock=True)`: ‏`final_tasks` ממופה מ-`(exam_id, key)` ל-`(task_ids[key], outcome.output.tasks[...])` לכל מבחן שנותח בניסיון הזה; ‏`pins = pins_for(preview, final_tasks, now)`; ‏`result = release_pins(replan(board.profile, board.exams, board.tasks, [*board.existing, *pin_blocks], board.now), pins)`; ‏`apply_result(...)` כמו היום.
8. בתוצאה: `result["plan"]["preview"] = {"blocks": len(preview), "kept": k}` כש-`k` הוא מספר הבלוקים ב-`result.blocks` שה-`interval` וה-`task_id` שלהם זהים ל-pin; בלי טיוטה: `{"blocks": 0, "kept": 0}`. לוג: `job %s plan after %d ms preview_kept=%d/%d`.
9. כל כללי הכשל של שלב א' בלי שינוי. ניסיון חוזר של העבודה מתחיל בלי טיוטה (`requeue` אפס אותה) ויכול לכתוב חדשה. ‏`JobLost` מ-`publish_preview` עובר ל-runner כמו כל `JobLost`.

**בדיקות לכתיבה קודם:**
1. מבחן אחד, `StreamingFakeClient`: אחרי העבודה, `plan.preview.blocks > 0`, ו-`plan.preview.kept == plan.preview.blocks`; הבלוקים בלוח של היומיים הראשונים זהים ל-`interval`-ים של הטיוטה (את הטיוטה תופסים בבדיקה דרך spy על `publish_preview`).
2. הטיוטה נכתבת לפני הסוף: spy שרושם את סדר הקריאות `publish_preview` ← ‏`apply_result`.
3. ניסיון שני של הניתוח עם תשובה אחרת (כותרות אחרות): ‏`kept == 0`, והלוח הוא בדיוק מה ש-`replan` נותן בלי pins.
4. `trim_to_budget` מוריד משימת `practice` שהייתה בטיוטה: הבלוק שלה לא ב-pins, והשאר כן.
5. מבחן אחד מתוך שניים נכשל: הטיוטה נכתבת מהמבחן שהצליח (או מהקידומת שלו), והבלוקים של המבחן שנכשל לא בלוח.
6. `days` ריק (אין ימי לימוד): אין `publish_preview`, ו-`plan.preview == {"blocks": 0, "kept": 0}`.
7. ה-claim אובד ב-`publish_preview`: העבודה עוזבת בלי לכתוב לוח.
8. כל הבדיקות של משימה 3 עוברות.

**קריטריוני קבלה:** כל `uv run pytest -q` עובר; ‏`ruff`, ‏`mypy` נקיים; ‏`uv run python eval/bank_eval.py planner --quick` ו-`uv run python eval/generate_eval.py` (בלי `--run`) רצים.

---

### Task 13: הממשק מכיר את הטיוטה, והשער פותח את היומן בזמן הבנייה

**מודל למפתח: `sonnet`** — טיפוסים, ניתוב ו-polling על מבנים שכבר קיימים.

**תלות:** משימה 12 (הצורה של `preview`); ‏S47 Task 15 ב-`main`.

**מה ולמה:** היום `OnboardingGate` מחזיר כל משתמש בלי `onboarding_completed_at` לאונבורדינג, ו-`onboarding_completed_at` נכתב רק עם הלוח הסופי. כדי שהסטודנט יעבור ליומן לפני הסוף, צריך "מצב בנייה": יש עבודה רצה שנזכרת (`rememberedJob`) ויש לה טיוטה.

**קבצים:** `web/src/onboarding/types.ts`, ‏`onboarding/api.ts`, ‏`onboarding/BuildingStep.tsx`, ‏`onboarding/activeJob.ts`, ‏`web/src/app/OnboardingGate.tsx`; חדש: `web/src/onboarding/buildingMode.ts` (hook ‏`useBuildingJob()`); בדיקות ליד כל אחד (`OnboardingGate.test.tsx` אם קיים, אחרת חדש), ‏`flow.test.tsx`.

**מימוש:**
- טיפוסים: `PreviewBlock = { exam_id: string; key: string; title: string; kind: TaskKind; starts_at: string; ends_at: string; part_index: number; part_count: number; why: BlockWhy | null }`; ‏`JobPreview = { v: 1; written_at: string; days: string[]; blocks: PreviewBlock[] }`; ‏`Job.preview?: JobPreview | null`; ‏`GenerateResult.plan.preview?: { blocks: number; kept: number }`. ‏`BlockWhy` ו-`TaskKind` מיובאים מ-`board/types.ts` (S47 Task 15).
- `useBuildingJob()`: ‏`rememberedJob(userId)` + ‏`useJob(jobId)`; מחזיר `{ jobId, job, preview, building }` כש-`building` הוא `true` כל עוד העבודה `queued`/`running` ויש `preview`, או שהסטודנט כבר עבר ליומן בעבודה הזו (דגל ב-sessionStorage `studyflow:onboarding-moved:<userId>` = `jobId`, עטוף ב-try/catch כמו `activeJob.ts`).
- `OnboardingGate`: כש-`onboarding_completed_at === null` ו-`building`: נתיב היומן (`CALENDAR_PATH`) עובר; כל נתיב אחר שאינו אונבורדינג → `CALENDAR_PATH`. *למה רק היומן:* שאר המסכים (מבחנים, הגדרות) עוד לא מכירים מבחן בלי משימות באמצע בנייה, והחלון כ-20 שניות.
- `BuildingStep`: כש-`job.data.preview` מגיע והעבודה עוד רצה: מסמן את הדגל ו-`navigate(CALENDAR_PATH)` (החלטה 4, ברירת מחדל אוטומטי). כשהעבודה מסתיימת לפני שהגיעה טיוטה, הכול כמו היום (מסך "Your plan is ready").
- כשהעבודה `done` בזמן שהסטודנט ביומן: ‏`invalidateQueries` של `meKey`, ‏`progressKey` (אם `first_plan_xp > 0`), ושל ה-plan וה-today (המפתחות מ-`board/api.ts`), ‏`clearMarkedCells()`, ‏`forgetJob`. הדגל נשאר עד שהסטודנט ראה את הסיכום (משימה 14).
- כשהעבודה `failed` בזמן שהסטודנט ביומן: הדגל נמחק; ‏`forgetJob` לא נקרא, כדי שהשער יחזיר אותו למסך הבנייה עם `?job=`, שבו כבר יש את כרטיס הכשל והכפתורים.

**בדיקות לכתיבה קודם:**
1. השער: משתמש בלי onboarding, עם עבודה רצה שנזכרת ויש לה `preview` → `/calendar` מוצג; ‏`/exams` → מנותב ל-`/calendar`; בלי `preview` → מנותב למסך הבנייה כמו היום.
2. `BuildingStep`: עבודה `running` עם `preview` → ניווט ל-`/calendar`; עבודה שמסתיימת בלי `preview` → מסך "Your plan is ready" כמו היום.
3. עבודה שנכשלת אחרי המעבר → השער מחזיר למסך הבנייה עם `?job=` וכרטיס הכשל.
4. עבודה שמסתיימת אחרי המעבר → ה-invalidations נקראים (spy על `queryClient`).
5. sessionStorage שזורק: הכול עובד, רק בלי דגל (הסטודנט נשאר במסך הבנייה עד הסוף).

**פקודות:** `npm test`, ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm run build`.

**קריטריוני קבלה:** הכול ירוק; ‏`sourceGuards.test.ts` עובר.

---

### Task 14: היומן בזמן הבנייה: בלוקי טיוטה, ימים שעוד נכתבים, ו-Archi

**מודל למפתח: `fable`** — עיצוב של מצב חדש ביומן וניסוחים של Archi.

**תלות:** משימה 13.

**מה ולמה:** זה מה שהסטודנט רואה. בלוקי הטיוטה מצוירים ב-`GhostBlock` הקיים (קו מקווקו על משטח רגיל), כי בשפת העיצוב של הפרויקט "רוח" כבר אומרת "עוד לא אמיתי" (ההחלטה של סעיף 10 במסמך הביקורת). ימים אחרי היומיים הראשונים מסומנים כ"עוד נכתבים". Archi מסביר בשורה בראש היומן.

**מקורות:** `docs/design/archi-voice.md`, ‏`docs/design/2026-11-21-archi-ux-audit.md` (ההנחיה על ghosts ועל גוף ראשון), ‏`docs/design/design-language.md`, ‏`docs/design/voiceover-checklist.md`, והמסכים "Calendar" ו-"Building" ב-`docs/design/prototype/all-screens.html`.

**קבצים:** `web/src/calendar/CalendarPage.tsx`, ‏`TimeGrid.tsx` (מקבל רשימת ghosts נוספת), ‏`ghost.ts` (`ghostOfPreview(block, exams)`, ‏tone ‏`target` עם `label`), ‏`CalendarBanner.tsx` + שורה חדשה `BuildingRow.tsx`, ‏`DayStrip.tsx` / ‏`PhoneHeader.tsx` רק אם צריך לסמן יום שעוד נכתב; ‏`web/src/i18n/en.ts` (מפתח חדש `en.calendar.building`); רכיב הסיכום: ‏`Summary` (ו-`Ready` אם צריך) יוצא מ-`onboarding/BuildingStep.tsx` לקובץ משלו `onboarding/PlanSummary.tsx`, כדי שגם היומן יפתח אותו בגיליון; הבדיקות שלידם.

**מה מציירים:**
1. **בלוק טיוטה:** ghost בצבע המבחן, עם האייקון של הסוג (`KIND_ICON`), הכותרת דרך `UserText` והשעות. ‏`aria-label` שאומר שזו טיוטה. לחיצה (או Enter) פותחת גיליון קצר עם הכותרת, השעות ומשפט של Archi; בלי Done, בלי גרירה, בלי Defer.
2. **יום שעוד נכתב:** כל יום אחרי `preview.days` שבתוך השבוע המוצג, כל עוד העבודה רצה: תווית שקטה בראש העמודה (בטלפון: במקום המצב הריק של היום) עם משפט של Archi. בלי אנימציה מהבהבת; ב-`prefers-reduced-motion` שום תנועה.
3. **שורה של Archi בראש היומן (`BuildingRow`):** בזמן הבנייה: מה קורה. בסוף: התוכנית מוכנה, כמה בלוקים השתנו (רק אם `kept < blocks`), וכפתור שפותח את הסיכום בגיליון (המבחנים, האזהרות, מה לא נכנס, וצ'יפ ה-XP כשיש). אחרי שהגיליון נסגר, הדגל של משימה 13 נמחק והשורה נעלמת.
4. **כשהלוח הסופי מגיע:** ghosts נעלמים, הבלוקים האמיתיים מופיעים. ההופעה של הימים שאחרי הטיוטה מדורגת (כ-120ms בין יום ליום, עד 6 ימים), וב-`prefers-reduced-motion` מיידית.
5. **live region אחד** (`aria-live="polite"`) שאומר את השורה של Archi כשהיא משתנה (טיוטה הגיעה, התוכנית מוכנה), ולא כל בלוק.

**נוסחים (כיוון; ה-fable מלטש לפי `archi-voice.md`, ומצרף לדוח את כולם ברשימה אחת):**
- `writing`: "I’m still writing your plan. Your first two days are ready, and I’m filling in the rest now."
- `pendingDay`: "I’m still writing this day."
- `draftLabel` (לבלוק, ל-aria): "Draft"; `draftSheet`: "I’m still checking this block. You can mark it once your plan is ready."
- `ready`: "Your plan is ready."; כפתור: "See what I built".
- `changed(count)`: "I changed 1 block in your first days after my last check." / "I changed 3 blocks in your first days after my last check."
- במסך הבנייה, `en.building.toCalendarSoon`: "I’ll take you to your calendar as soon as your first two days are ready."

**בדיקות לכתיבה קודם:**
1. `CalendarPage` במצב בנייה עם שלושה בלוקי טיוטה: שלושה ghosts עם הכותרות; אין כפתור Done; לחיצה פותחת את הגיליון עם `draftSheet`.
2. ימים אחרי `preview.days` מציגים `pendingDay`; היומיים הראשונים לא.
3. מעבר ל-`done`: ה-ghosts נעלמים, הבלוקים מה-plan מוצגים, השורה אומרת `ready`; עם `kept < blocks` גם `changed`.
4. הכפתור פותח גיליון עם `PlanSummary`, וצ'יפ ה-XP מופיע רק כש-`first_plan_xp > 0`.
5. ‏`prefers-reduced-motion`: אין `transition` על ההופעה.
6. הבדיקות הקיימות של היומן ושל `BuildingStep` עוברות.

**פקודות:** `npm test`, ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm run build`.

**קריטריוני קבלה:** הכול ירוק; ‏`sourceGuards.test.ts` עובר; המפתח מצרף את רשימת הנוסחים, ומעבר ידני של `voiceover-checklist.md` על המצב החדש (בסימולציה של קורא מסך דרך `read_page` בצילום, או בתיאור של הסדר שבו הדברים נקראים).

---

### Task 15: צילומים, נגישות ומסמכים של שלב ב'

**מודל למפתח: `sonnet`** — scenes ונתונים מזויפים בכלי קיים, ועדכון מסמכים.

**תלות:** משימה 14.

**קבצים:** `web/shots/scenes.ts`, השרת המזויף של מכונת הצילום (`web/shots/app/server/` — הקובץ של העבודות ושל היומן); ‏`docs/spec/2026-10-19-studyflow-v2-design.md` (7.5 "שלב ב", ‏7.7 `GET /jobs/{id}`, ‏7.8, ‏7.9 היומן); ‏`docs/design/voiceover-checklist.md` (שורה למצב הבנייה ביומן); ‏`docs/ops/production.md` (המיגרציה 0020 בסדר ההחלה).

**scenes חדשים:** ‏`calendar-building-preview` (יומן עם שלושה בלוקי טיוטה וימים שעוד נכתבים), ‏`calendar-building-draft-sheet` (הגיליון של בלוק טיוטה פתוח, עם `act: 'pressBlock:<id>'` או המקבילה של ghost), ‏`calendar-building-ready` (השורה "Your plan is ready" עם `changed`), ‏`calendar-building-summary` (גיליון הסיכום פתוח). ‏`scenes.test.ts` עובר.

**פקודות:** `npm run build`; ‏`SHOTS_STRICT=1 npm run shots -- --filter calendar-building --no-build`; ‏`npm run shots -- --filter calendar-building --keys --no-build`; ‏`npm run shots -- --filter calendar-building --zoom --no-build`.

**קריטריוני קבלה:** הצילומים בשתי הערכות ובשני הרוחבים בלי שגיאת קונסול, בלי הפרת axe, בלי גלילה אופקית, ויעדים של 44px לפחות; מעבר Tab מגיע לכל בלוק טיוטה ולכפתור של השורה; הצילומים מצורפים לדוח. המסמכים מתארים: הצורה של `jobs.preview`, ההבטחה על היומיים הראשונים (שלושת החריגים), ושהטיוטה לקריאה בלבד.

---

### Task 16: `reason` קצר יותר (רק אם אייל בחר באפשרות א' בהחלטה 2)

**מודל למפתח: `sonnet`** — שינוי של משפט אחד בפרומפט, עם בדיקה שהמגבלות לא זזו.

**תלות:** החלטה 2 של אייל; משימה 3 (כדי שהמדידה בתשלום תמדוד את המצב החדש). לא תלויה בשלב ב'.

**מה ולמה:** ‏`reason` הוא 14–17% מהפלט. קיצור שלו בפרומפט מקצר כל ניתוח בלי לגעת בבדיקות, כי המגבלה ב-`schema.py` נשארת 300 תווים: תשובה שעדיין ארוכה לא נכשלת.

**קבצים:** `api/app/ai/prompts.py` (המשפט "reason is one short sentence." בלבד); ‏`api/tests/ai/test_prompts.py` (או הקובץ הקיים שבודק את `SYSTEM_PROMPT`).

**הנוסח המדויק:** במקום `reason is one short sentence.` כותבים: `reason is one short clause of at most 12 words that names what in the materials led to the task (for example "appears in 3 of 4 past exams").`

**בדיקות לכתיבה קודם:** ה-`SYSTEM_PROMPT` מכיל את המשפט החדש ולא את הישן; ‏`MAX_REASON_CHARS == 300`; השורה "task reason: at most 300 characters" עדיין בפרומפט; ה-system prompt עדיין קבוע (בלי תאריך ובלי תקציב), כמו שהבדיקה הקיימת דורשת.

**מדידה:** אחרי המיזוג, המנהל מבקש מאייל אישור להרצה בתשלום מס' 3 (‏`latency_eval.py --run ...`, הערכה 0.437 דולר). מצליח אם חלק ה-`reason` בפלט יורד ל-8% או פחות, ‏`stable` נשאר 5/5 בכל קריאה, ואין עלייה ב-`second attempt`. אם `second attempt` עולה, מחזירים את המשפט הישן (revert של ה-commit).

**קריטריוני קבלה:** הבדיקות עוברות; ‏`uv run python eval/latency_eval.py --materials-dir /Users/eyalatar/studyflow/api/eval/materials` (בלי `--run`) מדפיס הערכה; ‏`git diff` נוגע רק בשני הקבצים.
