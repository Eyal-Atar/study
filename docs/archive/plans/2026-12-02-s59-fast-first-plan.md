# S59: תוכנית ראשונה מהירה

> **למפתח:** כל משימה עומדת בפני עצמה. עובדים לפי `superpowers:test-driven-development`: קודם בדיקה שנכשלת, אחר כך קוד. כל הבדיקות האוטומטיות רצות בלי רשת, בלי מפתח ובלי עלות. ‏pytest רץ תמיד עם `STUDYFLOW_TEST_DB=studyflow_test_s59` (מתוך `api/`), כי סשנים אחרים משתמשים באותו Postgres. אף מפתח לא מריץ הרצה בתשלום (`--run`): את זה עושה המנהל, ורק אחרי אישור של אייל.

> **רענון 3.12.2026:** התוכנית עודכנה מול `main` ‏`e7b7272`, אחרי ש-S47 מוזג במלואו. מה ש-S47 שינה ואיך זה נוגע בתוכנית: הסעיף "מה S47 שינה" למטה. משימה 5 גמורה (commits ‏`9e32ef8..b4bd12b`) ונשארת על הענף עד סוף שלב א'.

## מטרה

אחרי האונבורדינג הסטודנט מחכה לבנייה ולא רואה כלום. אייל רוצה תחושת מהירות **בלי** לפגוע באיכות ובעומק של התוכנית: משימה רלוונטית וזמנים נכונים. שני שלבים, וכל אחד ממוזג לבד:

- **שלב א' (משימות 1–6 ו-16): מקביליות.** הניתוחים של המבחנים רצים יחד במקום בטור. ‏3 מבחנים: בערך 35 שניות במקום 80 (נמדד ב-2.12.2026: ‏79 בטור, ‏34 במקביל, בלי 429). מבחן אחד: אין שינוי (כ-25 שניות), כי אין מה להריץ במקביל. משימה 16 מקצרת את `reason` ומורידה עוד כשתי שניות מכל ניתוח.
- **שלב ב' (משימות 7–15): לוח שמתמלא.** הסטודנט עובר ליומן כשבשני ימי הלימוד הראשונים כבר יש בלוקים זמניים, והשאר מתמלא כשהבנייה מסתיימת. זה השלב שעוזר גם לסטודנט עם מבחן אחד.

## איך החלקים מתחברים (בקצרה ובפשטות)

היום (אחרי S47): ה-worker לוקח את העבודה `generate_plan`, ומנתח את המבחנים **אחד אחרי השני**. כל ניתוח הוא קריאה אחת ל-Claude ‏(20–35 שניות). הניתוח מקבל 80% מהתקציב של המבחן (`analysis_budget`), ומחזיר JSON של נושאים ומשימות; הקוד בודק אותו (`_check`), מקצץ לתקציב (`trim_to_budget`), ושומר בטרנזקציה אחת (`save_analysis`). באותה טרנזקציה `insert_rounds` (‏`app/services/rounds.py`) מוסיף את הסבבים של הקוד מתוך 20% הנותרים: שליפה (`recall`) וחזרה מסכמת (`final_review`), עם `source='plan'`. אחרי כל המבחנים, טרנזקציה אחת מריצה את המתכנן (`replan`), כותבת את הלוח, מסיימת את האונבורדינג ונותנת 50 XP. הדפדפן שואל את `GET /jobs/{id}` כל 2 שניות, ורואה רק שלב ואחוז.

המתכנן של S47 **מפזר** את העבודה של כל מבחן על ימי הלימוד שלו בשלושה שלבים (`phase_bounds`): למידה, תרגול וסימולציות, וחזרה מסכמת. בתוך שלב הלמידה, "קו קצב" קובע כמה דקות למידה מגיעות עד סוף כל יום: סך דקות הלמידה של המבחן כפול החלק של הימים שעברו. זה חשוב לשלב ב': היומיים הראשונים מקבלים חלק יחסי מ**כל** הלמידה, ולא "כמה שנכנס".

```
שלב א':
  generate_plan (thread ראשי, החיבור הראשי למסד)
     |-- טוען תקציבים ובודק חומרים לכל המבחנים מראש
     |-- ticker אחד שמחדש את נעילת העבודה כל 30 שניות, לאורך כל השלב המקבילי
     |-- ThreadPool, עד AI_PARALLEL_ANALYSES=3 בבת אחת
     |      thread למבחן: חיבור משלו למסד -> analyze_exam(now=ctx.now) (אותו קוד בדיוק)
     |      -> save_analysis שומר משימות + insert_rounds מוסיף סבבים (טרנזקציה אחת, נעילת משתמש)
     |      דיווח התקדמות ו-ai_usage: דרך החיבור הראשי, תחת מנעול אחד
     |-- מחכה לכולם, אוסף תוצאות לפי סדר ה-payload, מחליט על כשלים כמו היום
     '-- טרנזקציה אחת: load_board(lock) -> replan -> apply_result -> onboarding -> XP (בלי שינוי)

שלב ב' (נוסף על א'):
  כל thread של מבחן מקבל מה-stream את הטקסט של Claude בזמן אמת (on_text)
     '-> TaskStream: מפרק JSON חלקי, מחזיק את המשימות שכבר נסגרו (מתחיל מחדש בניסיון שני)
  ה-thread הראשי בודק כל חצי שנייה: האם כל מבחן הגיע ל-PREVIEW_READY_PERCENT מתקציב הניתוח
  שלו (או כבר הסתיים)?
     '-> כן: מריץ את אותו מתכנן (replan) על המשימות החלקיות (בלי סבבים), שומר רק את הבלוקים
         של ימים 1-2, כל אחד עם ה-why שלו
         כותב אותם ל-app.jobs.preview (עמודה חדשה, מיגרציה 0020). לא נוגע בלוח האמיתי.
  הדפדפן (polling של 2 שניות, כמו היום) רואה preview -> עובר ליומן, מצייר "בלוקים בטיוטה"
  בסוף: הבלוקים של הטיוטה שהמשימה שלהם לא השתנתה נכנסים ל-replan הסופי כבלוקים קיימים,
         והמתכנן משאיר אותם במקום כל עוד הם חוקיים. הלוח האמיתי (עם הסבבים) נכתב,
         והטיוטה מתחלפת בו.
```

**למה כך:** הטיוטה חיה בעבודה ולא בלוח, כי המשימות עצמן עוד לא קיימות במסד עד שהניתוח עובר בדיקה; הלוח האמיתי מכיל רק נתונים שנבדקו, בדיוק כמו היום. ההבטחה לסטודנט נשמרת בכך שהמתכנן הסופי מקבל את בלוקי הטיוטה כ"בלוקים שכבר ביומן", ויודע להשאיר בלוק חוקי במקומו (זה מה ש-`replan` עושה ממילא, ‏S47 שלב 17).

## מה S47 שינה, ואיך זה נוגע בתוכנית

1. **החתימות.** `analyze_exam` ו-`save_analysis` מקבלים `now` כ-keyword חובה (ממנו נספרים החלון והדקות של הסבבים); ‏`generate_plan` כבר מעביר `now=ctx.now` ב-`_analyze_one`. ה-thread של משימה 3 מעביר את אותו `ctx.now`. ‏`draft_analysis` (ניתוח חוזר) לא מקבל `now`, כי הוא לא כותב משימות.
2. **80% לניתוח.** `_prepare` נותן ל-Claude ‏`min(analysis_budget(budget), settings.max_analysis_minutes)`. לכן סכום הדקות שה-stream מגיע אליו הוא בערך 80% מהתקציב של המבחן, ולא 100%. הסף של הטיוטה (משימות 9 ו-12) נמדד מול **תקציב הניתוח**, אחרת הוא לא היה מתקיים אף פעם לפני סוף ה-stream.
3. **הסבבים נוספים רק ב-`save_analysis`.** לטיוטה אין סבבים, כי הם נבנים מכל הנושאים ומהלמידה האחרונה של כל נושא (`study_rounds`), ואלה ידועים רק בסוף. זה כמעט לא פוגע ביומיים הראשונים: `recall` הראשון מחכה 2 ימי לוח אחרי הלמידה האחרונה של הנושא (`RECALL_GAPS[0]`), ו-`final_review` נכנס רק לשלב האחרון. היוצא מן הכלל: כשיום מנוחה מפריד בין שני ימי הלימוד הראשונים, שליפה של נושא שנלמד ביום הראשון יכולה ליפול ביום השני של הלוח הסופי; אז היא נכנסת לצד בלוקי הטיוטה, ולא במקומם. המדידה במשימה 10 בונה את הלוח הסופי **עם** הסבבים (`planner_tasks(board)`), כך שהשאלה הזו נבדקת ולא רק מונחת.
4. **פיזור בשלבים וקווי קצב.** המתכנן ממלא את היומיים הראשונים לפי קו קצב שתלוי בסך דקות הלמידה של המבחן. טיוטה מקידומת של המשימות (סך קטן יותר) מקבלת קו נמוך יותר: היא מציבה ביומיים הראשונים **פחות** ממה שהלוח הסופי יציב שם, ובאותו סדר (המשימות הראשונות לפי `position`). מכאן שתי מסקנות: (א) הסף הישן "דקות ≥ הקיבולת של היומיים" כבר לא נכון, כי הלוח הסופי לא ממלא את היומיים עד הקיבולת; הוא מוחלף ב-`PREVIEW_READY_PERCENT` מתקציב הניתוח (החלטה 12). (ב) הלוח הסופי בדרך כלל **מוסיף** בלוקים ליומיים הראשונים סביב בלוקי הטיוטה. זה לא שינוי של בלוק שהוצג, אבל זה אומר ש"היומיים מלאים" מתקיים רק בסוף. משימה 10 מודדת את זה (`fill`), ומשימה 4 מודדת כמה זמן לוקח להגיע לכל אחוז.
5. **`why`.** כל בלוק חדש של המתכנן נושא `PlannedBlock.why` (‏`BlockWhy`: ‏`code`, ‏`round`, ‏`days`, ‏`layer`), והוא נשמר ב-`blocks.why` דרך `why_json` (‏`app/services/plan_writes.py`). הטיוטה משתמשת באותו מתכנן, ולכן כל בלוק טיוטה מקבל `why`; הוא נכתב ל-`jobs.preview` באותה צורה של `why_json`, ובלוק שנעוץ בסוף מקבל אותו בחזרה (`release_pins`).
6. **`StudyCalendar` ו-`exam_study_dates`.** `exam_study_dates(profile, exams, now)` מיוצא מ-`app.domain.planner` ונותן לכל מבחן את ימי הלימוד שלו בדיוק כמו שהמתכנן סופר אותם (גם `insert_rounds` משתמש בו). "היומיים הראשונים" הם שני התאריכים הראשונים באיחוד שלהם. ‏`StudyCalendar` הוא מטמון פנימי של המתכנן ולא מיוצא; S59 לא משתמש בו.
7. **`unscheduled_count` ו-`unscheduled_optional`.** בתוצאה של העבודה `unscheduled_count` הוא הליבה בלבד, ו-`unscheduled_optional` סופר את משימות הרשות שלא נכנסו. משימה 12 מוסיפה לצדם `preview` בלי לגעת בהם.
8. **הממשק.** הסוגים `recall` ו-`final_review`, התווית Extra והשורה "Why this day" (‏`whyText` ב-`web/src/i18n/codes.ts`) קיימים. ‏`MIN_BLOCK_PX = 24` ב-`TimeGrid.tsx`. ‏`GhostBlock` הוא **תמונה** (`aria-hidden`, ‏`pointer-events-none`), ולכן בלוק טיוטה שאפשר ללחוץ עליו הוא רכיב חדש באותו מראה (משימה 14).
9. **מיגרציות.** `0019_planner_phases.py` תפוסה; העמודה של משימה 11 היא `0020`. הבדיקה `tests/db/test_planner_phases_schema.py` מניחה ש-`0019` הוא ה-head (שורה 77, ובסוף `test_downgrade_drops_the_new_rows_and_columns_and_upgrade_returns`), ומשימה 11 מעדכנת אותה.

## החלטות (ולמה)

1. **מקביליות ב-threads בתוך העבודה, לא עבודה נפרדת לכל מבחן.** הסיבה: העבודה כבר מטפלת בניסיונות חוזרים, בדילוג על מבחן שנותח, בכישלון חלקי וב-XP; פיצול לעבודות היה מחייב תיאום בין עבודות בתור, ותור שלא מבטיח שהן ירוצו יחד.
2. **חיבור משלו לכל thread, ו-ticker אחד לעבודה.** הסיבה: היום יש חיבור אחד, ושתי טרנזקציות על אותו חיבור משני threads מתערבבות; וה-ticker של היום (`keeping_alive`) לא מקונן, כך שלא יכולים לרוץ שלושה בבת אחת.
3. **תקרה `AI_PARALLEL_ANALYSES` ‏= 3, וערך 1 מחזיר את ההתנהגות של היום.** הסיבה: 3 נמדד בלי 429; מעבר לזה תלוי במגבלות הקצב של החשבון. הערך 1 הוא מתג כיבוי בייצור בלי deploy של קוד.
4. **כשל של מבחן אחד לא עוצר את האחרים שכבר רצים.** הסיבה: קריאה שרצה כבר עולה כסף; עצירה באמצע זורקת אותו. אחרי כשל של החשבון או כשל זמני לא *מתחילים* מבחנים חדשים, מחכים לאלה שרצים, ורק אז מחליטים, באותם כללים של היום.
5. **בדיקת החומרים של כל המבחנים לפני הקריאה הראשונה.** הסיבה: היום מבחן 1 משולם ואז מבחן 2 מחכה לחומרים; כשהכול במקביל, עדיף לחכות לפני שמשלמים על משהו. זה שינוי קטן ומכוון בהתנהגות (ראו משימה 3).
6. **הדפדפן מקבל את הטיוטה ב-polling הקיים של `GET /jobs/{id}`.** הסיבה: הוא כבר שואל כל 2 שניות, החלון קצר, ו-realtime היה מוסיף תשתית חדשה (Supabase Realtime, publication ו-RLS) בשביל כמה שניות.
7. **הטיוטה מחושבת פעם אחת, וקפואה.** הסיבה: חישוב חוזר בכל משימה שנסגרת היה מזיז בלוקים מול העיניים של הסטודנט. ימים 3 והלאה מופיעים רק עם הלוח הסופי.
8. **הטיוטה לקריאה בלבד.** אין סימון Done ואין גרירה, כי אין עדיין משימה במסד שאפשר לסמן. החלון קצר, ו-Archi אומר את זה במילים.
9. **התאמה קפדנית בין הטיוטה לתשובה הסופית.** בלוק טיוטה נכנס ל-replan הסופי רק אם המשימה הסופית עם אותו מפתח (`K3`) זהה ב-`title`, ‏`kind`, ‏`minutes`, ‏`focus`, ‏`topic_key` ו-`depends_on`. הסיבה: ניסיון שני (`MAX_ATTEMPTS = 2`) מחזיר תשובה חדשה לגמרי, ו-`trim_to_budget` יכול להוריד משימת `practice`; התאמה לפי מפתח בלבד הייתה משבצת משימה אחרת.
10. **בדיקת איכות חינם לפני הממשק (משימה 10).** הסיבה: השאלה "האם לוח שנבנה ממשימות חלקיות גרוע יותר" ניתנת למדידה על מאגר המקרים של S47 בלי רשת ובלי כסף. אם הוא גרוע מהסף, עוצרים ושואלים את אייל לפני שבונים ממשק.
11. **`reason` לא נוגעים בו במקביליות ובטיוטה.** קיצור שלו הוא משימה נפרדת (16), שאייל אישר. ‏`MAX_REASON_CHARS = 300` נשאר תמיד: הורדה של המגבלה בבדיקה הייתה הופכת תשובה ארוכה לכשל ולקריאה שנייה בתשלום.
12. **(חדש, אחרי S47) הסף של הטיוטה הוא אחוז מתקציב הניתוח, ולא הקיבולת של היומיים.** `PREVIEW_READY_PERCENT = 75` (נקבע ב-3.12.2026; ההתחלה הייתה 50): הטיוטה נכתבת כשלכל מבחן שמנותח יש משימות סגורות בסכום של לפחות 75% מתקציב הניתוח שלו, או שהוא כבר הסתיים. ורק כשהמבחן הקרוב רחוק מספיק (`preview_allowed`, ראו "החלטות של אייל", 3.12.2026). הסיבה: עם קווי הקצב של S47, טיוטה מ-X% מהמשימות מציבה ביומיים הראשונים בערך X% ממה שהלוח הסופי יציב שם, כך שהאחוז הוא בדיוק המתג בין "מוקדם ודליל" ל"מאוחר ומלא". הערך נקבע אחרי המדידות החינמיות של משימות 4 ו-10.
13. **(חדש) בלי סבבים בטיוטה.** הסיבה: ראו סעיף 3 של "מה S47 שינה": הם תלויים בתשובה המלאה, וכמעט אף פעם לא נוחתים ביומיים הראשונים (משימה 10 סופרת כמה פעמים כן, `rounds_in_days`).

## מה מובטח לסטודנט על היומיים הראשונים

בלוק שהוצג בטיוטה נשאר במקום ובשעה, **חוץ מ:**
1. המשימה השתנתה בתשובה הסופית (ניסיון שני, `trim_to_budget`, או שהמבחן נכשל כולו).
2. הבלוק כבר מתחיל לפני הרגע שבו נכתב הלוח הסופי.
3. המתכנן מצא שהשארת הבלוקים משאירה בחוץ לפחות 60 דקות ו-50% יותר עבודת ליבה (`FRESH_MIN_GAIN_MINUTES`, ‏`FRESH_MIN_GAIN_PERCENT` ב-`app/domain/planner/plan.py`): אז הוא בוחר תוכנית חדשה.

בכל אחד מהמקרים האלה בלוק הטיוטה נעלם והבלוק האמיתי מופיע, ו-Archi אומר כמה בלוקים שינה. **בנוסף**, הלוח הסופי יכול להוסיף בלוקים ליומיים הראשונים לצד בלוקי הטיוטה (סעיף 4 של "מה S47 שינה"); זו תוספת ולא שינוי. בתוצאת העבודה נרשם `plan.preview = {"blocks": n, "kept": k}`, כדי שנוכל למדוד כמה פעמים בלוק משתנה בייצור.

## גישות שנבחנו לשלב ב'

| | גישה 1: טיוטה מה-stream, נעוצה (נבחרה) | גישה 2: לוח אחרי כל מבחן | גישה 3: הלוח רק בסוף, המשימות נראות במסך הבנייה |
|---|---|---|---|
| בלוק ראשון | לפי `PREVIEW_READY_PERCENT` (משימה 4 מודדת) | כשהמבחן הראשון מסתיים: 20–35 שניות | 25–35 שניות (כמו שלב א') |
| מבחן אחד | עוזר | לא עוזר | לא עוזר, אבל ההמתנה "חיה" |
| איכות | נמדדת מראש (משימה 10); בלוק משתנה רק במקרים שלמעלה | כל לוח ביניים נכתב כגרסה, ו-replan עם בלוקים של מבחן אחד דוחק את האחרים; undo של "התוכנית הראשונה" נשבר | אפס סיכון: אין שיבוץ לפני התשובה המלאה |
| מורכבות | גבוהה: מפרק stream, מיגרציה, נעיצה, מצב "בנייה" ביומן | בינונית, אבל גרסאות רבות ובלוקים שזזים | נמוכה: מפרק stream ושדה בעבודה, בלי שינוי ביומן |
| מה הסטודנט יכול לעשות | לקרוא את הטיוטה | הכול (בלוקים אמיתיים) | לקרוא את רשימת המשימות |

אייל בחר בגישה 1 ב-2.12.2026. המשימות 7–9 של גישה 1 הן גם הצד של השרת של גישה 3, כך שאם המדידה במשימה 10 נכשלת, אפשר לעבור לגישה 3 בלי לזרוק עבודה.

## Global Constraints

- **פקודות:** מתוך `api/`: ‏`STUDYFLOW_TEST_DB=studyflow_test_s59 uv run pytest -q` (אחד בכל פעם), ‏`uv run ruff check .`, ‏`uv run ruff format --check .`, ‏`uv run mypy`. מתוך `web/`: ‏`npm test`, ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm run build`. כולן ירוקות בסוף כל משימה שנוגעת בצד שלהן.
- **אין הרצה בתשלום.** אף מפתח לא מריץ `--run` של `latency_eval.py`, ‏`generate_eval.py` או `analysis_eval.py`. הערכת עלות בלי `--run` מותרת, עם `--materials-dir /Users/eyalatar/studyflow/api/eval/materials` (ב-worktree התיקייה ריקה).
- **הקריאה ל-Claude לא משתנה:** אותו מודל (`AI_MODEL_ANALYSIS`), אותו `effort` (`medium`), אותו `max_tokens` (64000), אותו system prompt ואותה סכמה. חריג יחיד: משימה 16 (אייל אישר).
- `MAX_REASON_CHARS = 300` ו-`MAX_EVIDENCE_CHARS = 500` ב-`app/ai/schema.py` לא משתנים.
- **ההגדרה החדשה:** ב-`app/config.py`: ‏`ai_parallel_analyses: int = Field(default=3, ge=1, le=5)` (משתנה סביבה `AI_PARALLEL_ANALYSES`). ‏1 = בטור, בדיוק כמו היום.
- **התקדמות:** `EXAMS_START = 5`, ‏`EXAMS_SPAN = 80`, ‏`planning` = ‏88, ‏`reading_materials` בהתחלה = ‏2 (בלי שינוי). במקביל: האחוז הכללי הוא `5 + 80 × ממוצע האחוזים של המבחנים / 100`, מעוגל למטה, ולעולם לא יורד. השלב המדווח הוא השלב המוקדם ביותר מבין המבחנים שעוד רצים, לפי הסדר `reading_materials` < ‏`analyzing` < ‏`validating` < ‏`saving`, ולעולם לא חוזר אחורה.
- **החיבורים:** כל thread של מבחן פותח חיבור משלו (`psycopg.connect(conninfo, row_factory=dict_row, autocommit=True)`, אותו conninfo של ה-worker) וסוגר אותו בסוף. כתיבות בעל הסכמה (`heartbeat`, ‏`progress`, ‏`record_usage`, כתיבת ה-preview) עוברות רק בחיבור הראשי, תחת `threading.Lock` אחד של ה-`JobContext`. שום thread לא פותח `user_transaction` על החיבור הראשי בזמן השלב המקבילי.
- **הניתוח של S47 לא משתנה:** `save_analysis` ממשיך לקרוא ל-`insert_rounds` באותה טרנזקציה, עם `now=ctx.now` (זמן ה-claim) מכל thread. ‏`app/services/rounds.py` ו-`app/domain/rounds.py` לא משתנים.
- **ה-preview (שלב ב'):** `PREVIEW_DAYS = 2` (ימי לימוד לפי `exam_study_dates`, לא ימי לוח), ‏`PREVIEW_READY_PERCENT = 75` (מתקציב הניתוח `min(analysis_budget(budget), settings.max_analysis_minutes)`; נקבע ב-3.12.2026 אחרי משימה 10), ‏`PREVIEW_MIN_DAYS_TO_EXAM = 8` (בלי טיוטה כשהמבחן הקרוב בעוד 7 ימי לוח או פחות, לפי אזור הזמן של הפרופיל: `preview_allowed(profile, exams, now)`), ‏`MAX_PREVIEW_BLOCKS = 40`, ‏`MAX_PREVIEW_BYTES = 28_000` (JSON קומפקטי), ‏CHECK במסד: `preview IS NULL OR (jsonb_typeof(preview) = 'object' AND pg_column_size(preview) <= 32768)`. ‏`requeue`, ‏`fail`, ‏`finish` וה-claim (`_CLAIM`) מאפסים את `preview` ל-NULL. בלי סבבים בטיוטה.
- **הצורה של `app.jobs.preview`:** `{"v": 1, "written_at": "<ISO UTC>", "days": ["YYYY-MM-DD", ...], "blocks": [{"exam_id": "<uuid>", "key": "K3", "title": "<str>", "kind": "<AiTaskKind>", "starts_at": "<ISO UTC>", "ends_at": "<ISO UTC>", "part_index": <int>, "part_count": <int>, "why": {"code": "<WhyCode>", "round"?: <int>, "days"?: <int>, "layer"?: <int>} | null}]}`. ה-`why` באותה צורה בדיוק של `why_json` (מפתח רק כשיש לו ערך). הבלוקים ממוינים לפי `starts_at`.
- **המיגרציה של S59 היא `0020`** (`down_revision = "0019"`). אם בזמן המימוש כבר יש `0020` ב-`main`, לוקחים את המספר הפנוי הבא ומעדכנים את `down_revision`.
- **לוגים:** מספרים, קודים ומזהים בלבד. אף פעם לא כותרת משימה, שם נושא, טקסט מהחומר, הפרומפט או התשובה. ‏`jobs.preview` מכיל כותרות (תוכן משתמש), והוא מוגן ב-RLS הקיים של `app.jobs` (`GRANT SELECT` על כל הטבלה, מ-0005).
- **בלי לגעת במתכנן:** `api/app/domain/planner/*` ו-`api/app/domain/rounds.py` לא משתנים ב-S59, ו-`git diff main -- api/app/domain/planner api/app/domain/rounds.py` ריק בסוף כל משימה. משתמשים רק במה שמיוצא מ-`app.domain.planner` (`replan`, ‏`exam_study_dates`, ‏`ExistingBlock`, ‏`PlannedBlock`, ‏`BlockWhy`, ‏`Task` וכו'). לכן מסלול המתכנן של מאגר המקרים לא משתנה (אותו `planner_fingerprint`), ואין צורך להריץ את `bank_eval.py planner --compare` כבדיקת רגרסיה של S59.
- **ממשק:** כל טקסט ב-`web/src/i18n/en.ts`, בגוף ראשון בקול של `docs/design/archi-voice.md` (איות בריטי, בלי סימני קריאה, בלי נקודה אמצעית, שעון 24). אין עברית ב-`web/src` חוץ מבדיקות ונתוני דמה. כותרת משימה מוצגת דרך `ui/UserText`. אפס אימוג'י. אייקונים רק מ-`web/src/ui/icons/`. מסך או מצב חדש = scene חדש ב-`web/shots/scenes.ts`.
- commit לכל משימה, בעברית עם מונחים טכניים באנגלית; קבצים לפי שם.

## סדר, תלויות והתנגשויות

**המצב:** `s47b` מוזג (`main` ‏`e7b7272`), והענף `s59-fast-first-plan` עבר rebase עליו. משימה 5 גמורה. אין ענף פעיל אחר שנוגע באותם קבצים.

**שלב א':** 1 → 2 → 3 → 4 → 16 → 6, ואז סקירה סופית של הענף ומיזוג.
- 1 ו-2 לא תלויות זו בזו (קבצים שונים), אבל 3 צריכה את שתיהן; מריצים אותן בטור כדי שסוקר אחד יראה הכול.
- 4 תלויה ב-3 (ה-guard של ה-eval נקרא משלושה threads רק אחרי 3), ונותנת את המדידה החינמית של `first-days` שהחלטה 12 נשענת עליה.
- 16 לא תלויה בקוד של 1–4 (רק `app/ai/prompts.py`), אבל רצה אחרי 3 כדי שהרצה בתשלום מס' 1 ומס' 3 ימדדו את המצב החדש. היא בשלב א' כי אייל כבר החליט עליה.
- 6 (מסמכים) אחרונה, כי היא מתארת את 1–5 ו-16.

**שלב ב'** (רק אחרי ששלב א' מוזג): 7 → 8 → 9 → 10 (**שער**: אם נכשל, עוצרים ושואלים את אייל) → 11 → 12 → 13 → 14 → 15.
- 11 (מיגרציה) יכולה לרוץ גם לפני 10, אבל אין טעם להוסיף עמודה לפני שהשער עבר.
- 13–15 בטור: 13 קובעת את הטיפוסים וה-hook ש-14 מציירת, ו-15 מצלמת את מה ש-14 בנתה.

## איך מודדים שהצלחנו

**מדדים:**
- `t_plan`: מתחילת העבודה (`jobs.started_at`) עד `finished_at`. היעד בשלב א': ‏3 מבחנים ב-45 שניות או פחות.
- `t_preview`: מ-`started_at` עד `preview.written_at`. היעד בשלב ב': פחות מ-`t_plan` בכל הרצה, וחציון שנקבע יחד עם `PREVIEW_READY_PERCENT` (משימה 4 נותנת את הצפי לכל אחוז).
- `kept`: החלק של בלוקי הטיוטה שנשארו בלוח הסופי (`plan.preview.kept / plan.preview.blocks`). היעד: 0.9 ומעלה במאגר (משימה 10).
- `fill`: דקות הטיוטה ביומיים הראשונים חלקי דקות הלוח הסופי באותם ימים (משימה 10, מידע בלבד). אומר כמה "מלאים" היומיים כשהסטודנט מגיע ליומן.
- איכות: הלוח עם הנעיצה לא גרוע מהלוח בלי נעיצה מעבר לספים של `eval/bank/report.py` (משימה 10), ו-`generate_eval.py` נותן תוכנית בלי כשל.
- בייצור: שורת לוג אחת לכל עבודה, `job <id> preview after <ms> ms blocks=<n>` ו-`job <id> plan after <ms> ms preview_kept=<k>/<n>` (מספרים בלבד).

**הרצות חינם (מפתח או מנהל, בלי אישור):**
- `uv run python eval/preview_eval.py` (משימה 10).
- `uv run python eval/latency_eval.py first-days <קובץ JSON שמור> --minutes 240,480,720 --percent 25,50,75,100` (משימה 4): מתי ה-stream מגיע לכל סף, מהנתונים של 2.12.2026, בלי רשת.
- הערכות עלות בלי `--run` לכל כלי.

**הרצות בתשלום (רק המנהל, רק באישור מפורש של אייל; ביתרה כ-2.6 דולר).** ההערכות מודפסות על ידי הכלים עצמם בלי `--run` (הורצו ב-2.12.2026, לפני S47; המנהל מדפיס אותן שוב לפני כל בקשת אישור, כי S47 שינה את התקציב שנכנס לפרומפט). בפועל, ב-2.12 הרצה של 3 מקרים עלתה 0.233 דולר מול הערכה של כ-0.45, כלומר בערך חצי מההערכה.

| # | מתי | פקודה (מתוך `api/` של ה-worktree, עם `api/.env` שיש בו מפתח) | הערכה | צפי בפועל | מה בודקים |
|---|---|---|---|---|---|
| 1 | אחרי שלב א' | `uv run python eval/generate_eval.py --run --max-usd 0.9` | 0.389 (עם מקדם 2.2: ‏0.856, ולכן התקרה 0.9) | 0.2–0.4 | ‏`t_plan` של 2 מבחנים במקביל ב-worker האמיתי, תוכנית תקינה עם סבבים |
| 2 | אחרי שלב ב' | אותה פקודה | 0.389 | 0.2–0.4 | ‏`t_preview`, ‏`kept`, ‏`t_plan` |
| 3 | אחרי שלב א' (משימה 16) | `uv run python eval/latency_eval.py --run --cases calculus_scanned,exam2025a_three_moeds,solution_only --materials-dir eval/materials --max-usd 1.0` | ‏0.437 (עם מקדם: ‏0.96) | 0.2–0.3 | חלק ה-`reason` בפלט, זמן עד המשימה הראשונה, יציבות, ושאייל קורא את הכותרות ב-JSON |

סך הכול: הערכה 1.2 דולר, צפי בפועל 0.6–1.0.

## החלטות של אייל

**אייל החליט ב-2.12.2026:** (1) גישה 1, טיוטה של יומיים; (2) `reason` מתקצר ל-12 מילים, אפשרות (א), כלומר משימה 16 מתבצעת; (4) המעבר ליומן אוטומטי; ומתחילים במה שלא תלוי ב-`s47b` (משימה 5, גמורה). החלטות 3, 5 ו-6 נכנסות בברירת המחדל. ההרצות בתשלום (7) עדיין דורשות אישור לפני כל הרצה.

**אייל החליט ב-3.12.2026 (אחרי משימה 10):** גישה 1 נשארת, עם כלל: **טיוטה רק למבחן רחוק**, ו-`PREVIEW_READY_PERCENT = 75`.
- **למה:** במדידה של משימה 10 (462 לוחות, בלי רשת) השער נכשל בכל אחוז. הכשל היה מרוכז בלוחות שהמבחן הקרוב בהם בעוד 7 ימים או פחות: שם הלוח הסופי הזיז כרבע מבלוקי הטיוטה, והנעיצה השאירה בחוץ עד 390 דקות ליבה. ההחלטה מבוססת על מדידה של חלופות על אותו מאגר. "טיוטה בלי נעיצה" נבדקה ונדחתה: ב-P=50 נשארו באותה שעה רק 61% מבלוקי הטיוטה בממוצע, ובמבחן קרוב 22%.
- **הכלל:** `preview_allowed(profile, exams, now)` ב-`app/domain/first_days.py` מחזיר false כשהמבחן הקרוב בעוד פחות מ-`PREVIEW_MIN_DAYS_TO_EXAM = 8` ימי לוח, לפי אזור הזמן של הפרופיל. אז אין טיוטה, והבנייה נראית כמו היום: הסטודנט מחכה במסך הבנייה עד הסוף.
- **המספרים ב-P=75 (משימה 10b):**
  - 79% מהלוחות מקבלים טיוטה (364 מ-462). ה-98 שלא מקבלים הם בדיוק הלוחות שהמבחן הקרוב בהם במרחק 4–7 ימים; במאגר אין לוח במרחק 8–14.
  - חציון `kept` הוא 1.0, והממוצע 0.998.
  - ה-churn הוא 0.3%: שלושה בלוקים זזו, ואף אחד לא נעלם.
  - חציון `fill` הוא 1.0, והממוצע 0.87 על הלוחות שיש בהם טיוטה.
  - דקות הליבה לא גדלות ב-99% מהלוחות, ואף מדד של S47 לא גרוע מהסף.
  - השער עובר (exit 0).
- **החריג:** תקרת 60 הדקות של סעיף (ב) בשער לא חלה על שני לוחות, `s04_essay_history_he:f100:parent` ו-`s05_open_book_law_he:f100:parent` (`CORE_MAX_EXEMPT` ב-`eval/preview_eval.py`). בשניהם הלוח בלי נעיצה כבר משאיר בחוץ 555 דקות ליבה, והנעיצה מוסיפה 75; זה עומס של הלוח ולא טיוטה שמסתירה עבודה. בכל שאר הלוחות התוספת היא 20 דקות לכל היותר.

1. **איזו גישה לשלב ב'.** נבחרה גישה 1, ומ-3.12.2026 רק כשהמבחן הקרוב בעוד 8 ימים או יותר (ראו למעלה). אם המדידה החינמית במשימה 10 נכשלת: ברירת המחדל היא לעבור לגישה 3 (המשימות מופיעות ברשימה במסך הבנייה, והיומן נפתח רק עם התוכנית המלאה), ולשאול שוב לפני שבונים ממשק.
2. **`reason`.** נבחרה אפשרות (א): לקצר בפרומפט ל"עד 12 מילים, שמציינות מה בחומר הוביל למשימה", בלי לשנות את מגבלת הבדיקה (משימה 16, הרצה בתשלום מס' 3). ‏`reason` הוא *למה המשימה הזו*; ה-`why` של S47 על כל בלוק הוא *למה ביום הזה*, ושניהם נשארים.
3. **מה הסטודנט יכול לעשות בבלוק טיוטה.** ברירת מחדל: **לקרוא בלבד** (לחיצה פותחת משפט קצר של Archi, והשורה "Why this day" כשיש `why`).
4. **המעבר ליומן.** נבחר: **אוטומטי**, ברגע שהטיוטה מגיעה, עם משפט של Archi במסך הבנייה שמודיע על זה מראש.
5. **מסך "Your plan is ready".** ברירת מחדל: נשאר כמו שהוא כשהעבודה מסתיימת לפני שהגיעה טיוטה. כשהסטודנט כבר ביומן, אותו סיכום (מבחנים, אזהרות, מה לא נכנס, 50 ה-XP) נפתח מתוך שורה של Archi בראש היומן.
6. **כמה ימים בטיוטה.** ברירת מחדל: **2 ימי לימוד**.
7. **ההרצות בתשלום** (הטבלה למעלה). ברירת מחדל: לא מריצים בלי אישור.
8. **(חדש, אחרי S47) `PREVIEW_READY_PERCENT`: כמה מוקדם לעבור ליומן.** עם הפיזור של S47, טיוטה מוקדמת יותר מציבה פחות ביומיים הראשונים, והלוח הסופי משלים אותם. האפשרויות: 25 (מוקדם מאוד, יומיים דלילים), **50** (ברירת המחדל), 75 (מאוחר, כמעט מלא), או לוותר על הטיוטה ולעבור לגישה 3 אם גם 75 לא מקדים מספיק. ההחלטה נלקחת אחרי משימה 4 (זמן לכל אחוז) ומשימה 10 (`kept` ו-`fill` לכל אחוז), והמנהל מביא לאייל את שני המספרים יחד. **נקבע ב-3.12.2026: 75**, יחד עם הכלל של מבחן רחוק.

---

# שלב א': מקביליות

### Task 1: `JobContext` שמתאים ל-threads

**מודל למפתח: `opus`** — נעילות, חיבורים ו-ticker משותף; טעות כאן היא race שקט שמאבד נעילה של עבודה או שורת `ai_usage`.

**תלות:** אין. S47 לא שינה את `app/jobs/worker.py`.

**מה ולמה:** היום ל-`JobContext` (‏`api/app/jobs/worker.py`) יש חיבור אחד (`_conn`), ‏`user_transaction()` רץ עליו, וה-ticker של `keeping_alive` משתף אותו ולא מקונן (`_ticker_lost` אחד). כדי שכמה ניתוחים ירוצו יחד צריך: חיבור נוסף לכל thread, מנעול אחד לכל כתיבה של בעל הסכמה על החיבור הראשי, ואישור מפורש ש-`progress` ו-`record_usage` יכולים לרוץ מתוך thread אחר בזמן שה-ticker רץ.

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

**תלות:** אין (קובץ חדש). לא נוגעת ב-`plan_jobs.py`.

**מה ולמה:** הלוגיקה של "הרץ עד N בבת אחת, אסוף לפי הסדר, אל תתחיל חדשים אחרי כשל שעוצר" מופרדת ממודול העבודה, כדי שתיבדק בלי מסד ובלי Claude. ה-runner מקבל כבר עכשיו קולבק תקופתי (`tick`) שרץ ב-thread הראשי בזמן ההמתנה, כדי שמשימה 12 תשתמש בו בלי לפתוח את הקובץ שוב.

**קבצים:** `api/app/jobs/plan_parallel.py` (חדש); ‏`api/tests/jobs/test_plan_parallel.py` (חדש); ‏`api/tests/ai/fake_client.py` (תוספת).

**בדיקות לכתיבה קודם (`test_plan_parallel.py`, בלי מסד):**
1. `test_runs_at_most_limit_at_once`: ‏`run_limited(items=[1..6], fn, limit=3)` כש-`fn` רושם כמה רצים בו-זמנית (מונה תחת מנעול, עם `threading.Event` שמחזיק אותם); המקסימום הוא 3, וכל 6 רצו.
2. `test_results_keep_the_input_order`: ‏`fn` עם השהיות הפוכות; התוצאות חוזרות בסדר של `items`.
3. `test_stop_cancels_what_has_not_started`: ‏`fn` של הפריט הראשון מחזיר `Outcome(stop=True)`; עם `limit=1`, הפריטים שאחריו לא רצים ומסומנים `NotStarted`; עם `limit=3`, השניים שכבר רצו מסתיימים והתוצאה שלהם נשמרת.
4. `test_job_lost_waits_then_raises`: ‏`fn` של פריט אחד זורק `JobLost`; ה-runner מחכה שהאחרים שרצים יסתיימו, לא מתחיל חדשים, ואז זורק `JobLost`.
5. `test_unexpected_exception_waits_then_raises`: כמו 4, עם `RuntimeError`.
6. `test_tick_runs_in_the_calling_thread_while_waiting`: עם `tick` שרושם את `threading.get_ident()` ו-`tick_seconds=0.01`, ו-`fn` שמחכה 0.1 שניות: ‏`tick` נקרא לפחות 3 פעמים, תמיד מה-thread שקרא ל-`run_limited`, ופעם אחת אחרונה אחרי שכל הפריטים הסתיימו. ‏`JobLost` שנזרק מ-`tick` מתנהג כמו `JobLost` של פריט (מחכים לרצים, לא מתחילים חדשים, זורקים).
7. `test_progress_is_monotone`: ‏`ExamsProgress(report, count=3)`; דיווחים `("analyzing", 15)` מ-0, ‏`("reading_materials", 5)` מ-1, ‏`("saving", 90)` מ-2 וכו'. ‏`report` נקרא עם אחוז `5 + 80 × ממוצע / 100` (מעוגל למטה), האחוז לא יורד אף פעם, השלב הוא המוקדם ביותר מבין המבחנים שלא הסתיימו (`done(index)` מוציא מבחן מהחישוב של השלב ומכניס אותו כ-100 לממוצע), והשלב לא חוזר אחורה. דיווח שלא משנה לא אחוז ולא שלב לא קורא ל-`report`.
8. `test_progress_with_one_exam_matches_today`: עם `count=1`, ‏`("analyzing", 15)` מדווח 17 ו-`("saving", 90)` מדווח 77, כמו `_exam_progress` של היום (`int(5 + 80 × p / 100)`).

**ב-`fake_client.py`:** ‏`KeyedFakeClient(replies_by_exam: Mapping[str, Sequence[AnalysisReply | AiError]], *, barrier: threading.Barrier | None = None)`: מזהה את המבחן לפי השורה `name: <exam name>` בבקשה (‏`messages[0]["content"][0]["text"]`; ‏`build_request` ב-`app/ai/prompts.py` כותב את השם דרך `_attr`, ולכן בבדיקות משתמשים בשמות ASCII פשוטים), מחזיר את התשובה הבאה של אותו מבחן, thread-safe (מנעול), ואם ניתן `barrier` מחכה עליו לפני שהוא עונה (כך בדיקה מוכיחה שכמה קריאות רצו יחד). ‏`calls` נשמר כרשימה תחת מנעול, עם שם המבחן. החתימה של `complete` זהה ל-`FakeAnalysisClient.complete` (‏`system`, ‏`messages`, ‏`schema`, ‏`keepalive`).

**מימוש (`plan_parallel.py`):**
- `@dataclass(frozen=True) class Outcome[T]: value: T; stop: bool = False`.
- `class NotStarted` (סמן).
- `run_limited(items: Sequence[I], fn: Callable[[int, I], Outcome[T]], *, limit: int, tick: Callable[[], None] | None = None, tick_seconds: float = 0.5) -> list[Outcome[T] | NotStarted]`: ‏`ThreadPoolExecutor(max_workers=limit, thread_name_prefix="analysis")`; מגישים פריט רק כשיש מקום ואין `stop`; ההמתנה היא `concurrent.futures.wait(..., timeout=tick_seconds, return_when=FIRST_COMPLETED)` בלולאה, ו-`tick()` נקרא אחרי כל המתנה וגם פעם אחת אחרי שהכול הסתיים; ‏`BaseException` מפריט או מ-`tick` נשמרת, מחכים לכל מה שרץ, וזורקים את הראשונה (‏`JobLost` קודם לכל חריגה אחרת).
- `class ExamsProgress`: מנעול, אחוז ושלב לכל מבחן, ‏`report(stage, percent)` שמקבל קולבק `(stage, percent) -> None` (בעבודה זה `ctx.progress`). ‏`for_exam(index) -> Callable[[str, int], None]` מחזיר את הקולבק של מבחן אחד, באותה חתימה כמו `progress` של `analyze_exam`. ‏`done(index)`.
- קבועים: `STAGE_ORDER: Final = ("reading_materials", "analyzing", "validating", "saving")`. ‏`EXAMS_START: Final = 5` ו-`EXAMS_SPAN: Final = 80` **עוברים לכאן**; משימה 3 מוחקת אותם מ-`plan_jobs.py` (שורות 89–91 היום) ומייבאת מכאן. הכיוון הזה (‏`plan_jobs` מייבא מ-`plan_parallel`, ולא להפך) מונע import מעגלי. עד משימה 3 הערכים קיימים בשני המקומות, וזה בסדר לרגע.

**קריטריוני קבלה:** ‏`uv run pytest tests/jobs/test_plan_parallel.py -q` עובר בלי מסד; ‏`ruff`, ‏`mypy` נקיים; אף שינוי ב-`plan_jobs.py` עדיין.

---

### Task 3: `generate_plan` מנתח במקביל

**מודל למפתח: `opus`** — מסלול שעולה כסף, עם כללי כשל וניסיון חוזר שחייבים להישאר זהים, ושמירות של S47 שרצות עכשיו מכמה threads.

**תלות:** משימות 1–2. ‏S47 כבר ב-`main` ובענף.

**מה ולמה:** הלולאה בטור ב-`generate_plan` (‏`api/app/jobs/plan_jobs.py`) הופכת לשלב מקבילי. ההחלטות על כל מבחן (מדולג, נותח בניסיון קודם, נכשל) וההחלטה הסופית (אף מבחן לא הצליח → כשל עם הקוד הראשון) נשארות בדיוק כמו היום. ‏`save_analysis` (עם `insert_rounds` בפנים) רץ עכשיו מכמה threads, כל אחד על החיבור שלו; הוא נועל את המשתמש (`lock_user`), ולכן השמירות עצמן עוברות אחת אחרי השנייה, והקריאות ל-Claude, שהן רוב הזמן, רצות יחד.

**קבצים:** `api/app/jobs/plan_jobs.py`, ‏`api/app/config.py`; בדיקות ב-`api/tests/jobs/test_plan_jobs.py`; ‏`api/tests/test_config.py` (ההגדרה).

**בדיקות לכתיבה קודם (`test_plan_jobs.py`, עם `KeyedFakeClient`):**
1. `test_three_exams_are_analyzed_at_once`: שלושה מבחנים, `barrier=threading.Barrier(3, timeout=5)`. העבודה מסתיימת `done` (בלי barrier timeout), לכל מבחן יש משימות `ai`, והסדר של `result["exams"]` הוא הסדר של `payload["exam_ids"]`.
2. `test_parallel_one_is_serial`: עם `ai_parallel_analyses=1`, ‏client שסופר קריאות בו-זמניות (מונה תחת מנעול, עם השהיה קצרה בתוך `complete`): המקסימום הוא 1.
3. `test_one_exam_fails_others_succeed`: מבחן 2 מחזיר פעמיים JSON לא תקין (`analysis_invalid`). העבודה `done`; מבחן 2 `failed` עם `analysis_invalid` ושורת `failed` ב-`app.analyses`; האחרים `analyzed`; הלוח נכתב מהם. (ההתנהגות של היום.)
4. `test_retryable_failure_lets_running_exams_finish`: מבחן 1 זורק `AiError("ai_unavailable", retry=True)`, מבחנים 2 ו-3 מצליחים, עם `limit=3`. העבודה חוזרת לתור (`queued`, ‏`error = 'ai_unavailable'`); למבחנים 2 ו-3 יש משימות; בניסיון הבא רק מבחן 1 נקרא (בדיקה על `calls`).
5. `test_account_failure_stops_new_exams`: ארבעה מבחנים, `limit=2`; מבחן 1 זורק `ai_no_credit`. העבודה `failed` עם `ai_no_credit`; מבחנים 3 ו-4 לא נקראו; מבחן 2, שכבר רץ, נשמר אם הצליח.
6. `test_failed_on_last_attempt_is_recorded`: כשל זמני בניסיון האחרון נרשם כ-`failed` של המבחן, והעבודה ממשיכה לשיבוץ (כמו היום).
7. `test_materials_checked_before_any_call`: מבחן 2 עם חומר `processing`, לא בניסיון האחרון. העבודה חוזרת לתור עם `materials_processing`, ו-`calls` ריק (גם מבחן 1 לא נקרא).
8. `test_usage_rows_carry_their_exam`: שלושה מבחנים במקביל; לכל שורה ב-`app.ai_usage` ה-`exam_id` של המבחן שלה (בדיקה שה-`exam_id` לא נדרס בין threads).
9. `test_progress_never_goes_back`: רושמים את כל הקריאות ל-`progress` (עוטפים את `ctx.progress`); האחוזים לא יורדים, השלבים לא חוזרים אחורה, האחרון לפני השיבוץ הוא `planning`/88.
10. `test_job_lost_in_one_thread_writes_nothing_more`: ה-claim אובד באמצע; העבודה לא נכתבת כ-done, אין `plan_generated`, ושורות ה-`ai_usage` של הקריאות שהסתיימו קיימות.
11. `test_rounds_for_each_parallel_exam`: שלושה מבחנים במקביל, עם `barrier` של 3 גם **לפני השמירה** (עוטפים את `save_analysis` דרך `monkeypatch` כך ששלושת ה-threads מגיעים אליה יחד). כל מבחן מקבל משימות `ai` ומשימות `source='plan'` (לפחות `final_review` אחד; תאריך המבחן בנתוני הבדיקה 30 יום ומעלה מ-`now`), וה-`analysis_id` של הסבבים הוא של הניתוח של אותו מבחן. מוכיח ש-`insert_rounds` עובד כשהשמירות מגיעות יחד (נעילת המשתמש מסדרת אותן) ושה-`now` שהועבר הוא `ctx.now`.
12. כל הבדיקות הקיימות ב-`test_plan_jobs.py` עוברות. בדיקות שמסתמכות על סדר הקריאות של `FakeAnalysisClient` עם יותר ממבחן אחד: מעבירים אותן ל-`KeyedFakeClient` או מריצים אותן עם `ai_parallel_analyses=1` ומוסיפים הערה למה.
13. `test_config.py`: ‏`AI_PARALLEL_ANALYSES` ריק → 3; ‏`0` ו-`6` נדחים.

**מימוש:**
- `config.py`: ‏`ai_parallel_analyses: int = Field(default=3, ge=1, le=5)` ליד `ai_max_retries`, עם הערה: "How many exams one generate_plan analyses at once (S59). 1 is the serial run."
- `EXAMS_START` ו-`EXAMS_SPAN` נמחקים מ-`plan_jobs.py` ומיובאים מ-`app.jobs.plan_parallel`. ‏`_exam_progress` נמחק (‏`ExamsProgress.for_exam` מחליף אותו).
- `generate_plan`:
  1. כמו היום: `_exam_ids`, ‏`progress("reading_materials", 2)`, ‏`_budgets` (תקציב מלא לכל מבחן; ‏`analyze_exam` לוקח ממנו 80% בעצמו), ‏`failed_before`.
  2. מעבר ראשון בטור (חיבור ראשי, בלי קריאה): לכל מבחן מחליטים `skipped` / ‏`earlier` / ‏"צריך ניתוח", בדיוק בכללים של היום. לכל מבחן שצריך ניתוח: `_wait_for_materials(ctx, exam_id)` (זורק `materials_processing` לפני כל קריאה).
  3. אם יש מבחנים לניתוח: `client = _client(ctx)` פעם אחת (כמו היום, רק כשצריך).
  4. `with ctx.keeping_alive(interval=TICK_SECONDS):` ‏`run_limited(pending, analyze_one, limit=ctx.settings.ai_parallel_analyses)`.
  5. `analyze_one` (בתוך thread): ‏`with ctx.worker_connection() as conn:`; ‏`analyze_exam(transaction=lambda: ctx.user_transaction_on(conn), storage=ctx.storage, client=_UsageClient(ctx, client, exam_id), settings=ctx.settings, user_id=..., exam_id=..., budget_minutes=budget, today=today, now=ctx.now, progress=exams_progress.for_exam(i), keepalive=ctx.keepalive, job_id=ctx.job.id)`. ‏`_UsageClient` הוא wrapper משלו לכל מבחן (בלי `keeping_alive` בתוך הקריאה, כי ה-ticker כבר רץ ברמת העבודה; ‏`record_usage` אחרי כל קריאה, גם כשנזרק `JobLost`), עם `exam_id` קבוע ב-constructor (לא שדה שמשתנה, כמו `_KeptAliveClient.exam_id` של היום). ‏`AnalysisFailed` מתורגם כמו ב-`_analyze_one` של היום, עם הבדל אחד: במקום `raise JobFailed(...)` מחזירים `Outcome(..., stop=True)` עם הקוד ועם סימון אם הוא של החשבון או זמני, וההחלטה נעשית אחרי שכולם הסתיימו. בסוף מקראים ל-`exams_progress.done(i)`.
  6. אחרי השלב המקבילי, בסדר: אם היה כשל של החשבון → `JobFailed(code)` (הראשון לפי סדר ה-payload). אחרת אם היה כשל זמני ולא בניסיון האחרון → `JobFailed(code, retry=True)`. כשל זמני בניסיון האחרון נרשם כ-`failed` של המבחן (`_record_failed`, דרך החיבור של אותו thread או של הראשי אחרי השלב, לא בתוך ה-ticker), כמו היום.
  7. מבחן `NotStarted` (בוטל אחרי כשל שעוצר) לא נכנס ל-`result`, כי העבודה ממילא נכשלת או חוזרת לתור.
  8. השיבוץ, ה-onboarding, ה-XP ו-`_plan_result` (כולל `unscheduled_count` של הליבה ו-`unscheduled_optional`): בלי שינוי.
- `_KeptAliveClient` נשאר עבור `reanalyze_exam` בלבד (קריאה אחת, בלי מקביליות, דרך `draft_analysis` שלא מקבל `now`), או נמחק אם `_UsageClient` + `keeping_alive` חיצוני מחליפים אותו גם שם; לבחירת המפתח, עם בדיקה קיימת שעוברת.
- ה-docstring של המודול: פסקה על השלב המקבילי, ההגדרה, הכלל "כשל לא עוצר קריאה שכבר רצה", ושהשמירות (עם הסבבים) עוברות אחת אחרי השנייה תחת נעילת המשתמש. הפסקה "Each Claude call runs inside `ctx.keeping_alive()`" מתעדכנת: ticker אחד לכל השלב המקבילי.

**פקודות:** `STUDYFLOW_TEST_DB=studyflow_test_s59 uv run pytest tests/jobs -q`, ואז כל `uv run pytest -q`; ‏`ruff`; ‏`mypy`.

**קריטריוני קבלה:** כל הבדיקות עוברות; עם `ai_parallel_analyses=1` כל בדיקה קיימת עוברת בלי שינוי בציפיות; ‏`git diff` לא נוגע ב-`app/services/analysis.py`, ב-`app/services/rounds.py` וב-`app/domain`.

---

### Task 4: המדידה: `generate_eval.py` במקביל, ו-`first-days` חינם

**מודל למפתח: `sonnet`** — שינויים קטנים בכלי מדידה קיימים, עם בדיקות יחידה.

**תלות:** משימה 3.

**מה ולמה:** (א) ה-guard של העלות ב-`generate_eval.py` (`CappedClient`) עוטף את הלקוח של ה-worker וסופר `spent`; עכשיו הוא נקרא משלושה threads, ולכן חייב מנעול. ה-eval גם צריך להדפיס את הזמנים של העבודה, כי זו המדידה של שלב א' ב-worker האמיתי. (ב) כדי לקבוע את `PREVIEW_READY_PERCENT` (החלטה 12) צריך לדעת מתי ה-stream מגיע לכל אחוז מתקציב הניתוח, ולא רק ל-240 דקות שנמדדו. ‏`latency_eval.py` כבר מחשב `t_first_days` לסף אחד (`--first-days-minutes`, ‏`time_to_cumulative` ב-`latency_metrics.py`), והנתונים שמורים ב-JSON של 2.12.2026: לכל קריאה `tasks_stream` (זמן `t` ו-`cumulative_minutes` לכל משימה שנסגרה) ו-`budget` (התקציב שנכנס לפרומפט, כלומר תקציב הניתוח).

**קבצים:** `api/eval/generate_eval.py`, ‏`api/eval/latency_eval.py`, ‏`api/eval/latency_metrics.py`; בדיקות ב-`api/tests/eval_latency/` (‏`test_metrics.py`, ‏`test_cli.py`) ו-`api/tests/eval_latency/test_generate_guard.py` (חדש, כי אין היום בדיקות ל-`generate_eval`); ‏`api/eval/README.md`.

**בדיקות לכתיבה קודם:**
1. ה-guard: עשרה threads קוראים יחד ל-`complete` של `CappedClient` מעל לקוח מזויף שמחזיר `usage` קבוע; ‏`spent` בסוף שווה בדיוק לסכום; קריאה שעוברת את `--max-usd` נדחית גם כשהיא מגיעה יחד עם אחרות (הבדיקה של `spent + estimate × CALL_SAFETY` והעדכון שלו הם צעד אחד תחת המנעול: מזמינים את העלות המוערכת לפני הקריאה ומתקנים אחריה).
2. הדפסת הזמנים: פונקציה טהורה `job_timing(job_row) -> dict` שמחזירה `queue_s` (`started_at - created_at`), ‏`run_s` (`finished_at - started_at`), ובשלב ב' גם `preview_s` (`preview.written_at - started_at`, או `None` כשאין `preview` בשורה). השורה על המסך: `job: status=done queue_s=2.1 run_s=34.2`.
3. `first_days_times(saved_json, minutes=[240, 480, 720], percents=[25, 50, 75, 100]) -> dict[str, list[float | None]]`: לכל קריאה מוצלחת בקובץ, הזמן (`t`) של המשימה הראשונה שה-`cumulative_minutes` שלה הוא לפחות N דקות (מפתח `"m240"` וכו'), ולכל אחוז P הזמן של המשימה הראשונה שה-`cumulative_minutes` שלה לפחות `ceil(budget × P / 100)` (מפתח `"p50"` וכו'). סף דקות שלא הגיעו אליו נותן `None`; סף אחוז שלא הגיעו אליו נותן את ה-`seconds` של הקריאה, כי ב-worker מבחן שהסתיים נחשב מוכן לטיוטה (משימה 12), והתשובה מותר לה להסתיים מתחת לתקציב. גם `"end"`: ה-`seconds` של הקריאה. בכל קובץ השמור מ-2.12 ה-`budget` הוא התקציב שנכנס לפרומפט (לפני S47 זה היה התקציב המלא), ולכן האחוז נמדד מולו. בדיקה על JSON קטן שנבנה בבדיקה, עם שתי קריאות ושלוש משימות.

**מימוש:**
- `generate_eval.py`: ‏`threading.Lock` ב-`CappedClient`; הדפסת `job_timing` אחרי שהעבודה מסתיימת, וכתיבתו ל-JSON המלא.
- `latency_eval.py`: תת-פקודה `first-days <path> [--minutes 240,480,720] [--percent 25,50,75,100]`, בלי רשת, שמדפיסה לכל סף חציון (מינימום–מקסימום) והכמות שלא הגיעה (בסף אחוז: כמה הסתיימו מתחתיו), ושורה אחרונה של `end`. הפלט: מספרים בלבד. ההרצה הרגילה (עם `--first-days-minutes`) לא משתנה.
- `README.md` של ה-eval: שתי שורות על התוספות.

**קריטריוני קבלה:** הבדיקות עוברות; ‏`uv run python eval/latency_eval.py first-days /Users/eyalatar/studyflow/api/eval/results/latency/20261202T185636Z-latency.json --minutes 240,480,720 --percent 25,50,75,100` רץ בלי רשת ומדפיס שמונה שורות (המפתח מצרף את הפלט לדוח, וגם את אותה פקודה על `20261202T185803Z-latency.json`: זה הנתון של החלטה 8); ‏`uv run python eval/generate_eval.py` (בלי `--run`) עדיין מדפיס את ההערכה.

---

### Task 5: טווחי הזמן במסך הבנייה, לפי המדידה

> **גמורה** (commits ‏`9e32ef8..b4bd12b`, הסקירה נקייה). נשארת על הענף ומתמזגת עם שלב א'. הטקסט למטה נשמר כמו שהיה.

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

---

### Task 6: המסמכים של שלב א'

**מודל למפתח: `haiku`** — עדכון טקסט במקומות ידועים, בלי קוד.

**תלות:** משימות 1–5 ו-16.

**קבצים:** `docs/spec/2026-10-19-studyflow-v2-design.md` (סעיף 7.8 "עבודות רקע", הפסקה על `generate_plan`; וסעיף 7.5 "צינור ה-AI" לגבי הניסוח של `reason`); ‏`docs/ops/production.md` (רשימת משתני הסביבה של ה-worker); ‏`CLAUDE.md` (רק אם יש בו רשימת משתנים של ה-worker; אם אין, לא נוגעים).

**מה כותבים:**
- ב-7.8, פסקה **(S59)** אחרי הפסקה על `generate_plan`: הניתוחים רצים במקביל עד `AI_PARALLEL_ANALYSES` (‏3; ‏1 = בטור), כל אחד ב-thread עם חיבור משלו; ticker אחד לעבודה; כשל לא עוצר קריאה שכבר רצה, ואחרי כשל של החשבון או כשל זמני לא מתחילים מבחנים חדשים; החומרים של כל המבחנים נבדקים לפני הקריאה הראשונה; השמירות (עם הסבבים של S47, `insert_rounds`) עוברות אחת אחרי השנייה תחת נעילת המשתמש; ההתקדמות היא ממוצע המבחנים והשלב המוקדם ביותר, ולא יורדת. המדידה: ‏3 מבחנים, 79 שניות בטור מול 34 במקביל (2.12.2026).
- ב-7.5, ליד ההגדרה של `reason`: הפרומפט מבקש עד 12 מילים שמציינות מה בחומר הוביל למשימה (S59), והמגבלה בבדיקה נשארת 300 תווים.
- ב-`production.md`: ‏`AI_PARALLEL_ANALYSES` (ברירת מחדל 3, טווח 1–5), ושכל עבודה פותחת עד מספר כזה של חיבורים נוספים למסד: לבדוק שמגבלת החיבורים של Supabase (או ה-pooler שב-`WORKER_DATABASE_URL`) מכילה אותם.

**קריטריוני קבלה:** הטקסט בעברית עם מונחים באנגלית, בלי אימוג'י; אין שינוי קוד.

---

# שלב ב': לוח שמתמלא

> כל שלב ב' מתחיל רק אחרי ששלב א' מוזג ל-`main`. אם אחרי משימה 10 אייל בוחר בגישה 3 (החלטה 1 או 8), מבצעים רק את 7, ‏8, ‏11, והחלק של משימה 12 שכותב את רשימת המשימות שנסגרו ל-`preview` (בלי שיבוץ ובלי נעיצה), ומסך הבנייה מציג אותן במקום משימות 13–14. המנהל מבקש מהמתכנן עדכון לתוכנית במקרה כזה.

### Task 7: מפרק ה-stream עובר ל-`app/`

**מודל למפתח: `opus`** — מכונת מצבים על JSON חלקי שהמוצר עכשיו סומך עליה; טעות שקטה מציגה משימה שלא קיימת.

**תלות:** שלב א' ב-`main`.

**מה ולמה:** ‏`ObjectScanner` (S61) נמצא היום רק ב-`api/eval/latency_stream.py`, ככלי מדידה. המוצר צריך אותו, ולכן הוא עובר ל-`app/ai/stream_tasks.py`, ומעליו מחלקה שמחזיקה את המשימות שכבר נסגרו **אחרי בדיקה של כל אחת** (`TaskOut`, אותו מודל Pydantic של התשובה המלאה), והנושאים (בשביל המשקל). ה-eval מייבא משם, כך שיש קוד אחד.

**קבצים:** `api/app/ai/stream_tasks.py` (חדש); ‏`api/eval/latency_stream.py` (מייבא את `ObjectScanner` מ-`app.ai.stream_tasks` במקום להגדיר אותו); ‏`api/tests/ai/test_stream_tasks.py` (חדש); הבדיקות הקיימות ב-`api/tests/eval_latency/` (‏`test_stream.py` ואחרות) עוברות בלי שינוי.

**בדיקות לכתיבה קודם:**
1. כל הבדיקות של `ObjectScanner` שיש היום ב-`tests/eval_latency/test_stream.py` מועתקות ל-`test_stream_tasks.py` ומייבאות מ-`app.ai.stream_tasks` (escape שנחתך באמצע chunk, מחרוזת עם `{` ו-`]`, מפתח עם escape, פריט לא תקין שנזרק).
2. `TaskStream.feed(text)` על תשובה תקינה מלאה, ב-chunks של 1, ‏7 ו-64 תווים: ‏`tasks()` מחזיר את אותם `TaskOut` שב-`parse_output(full).tasks`, באותו סדר; ‏`topic_weights()` מחזיר `{T1: 5, ...}` מאותה תשובה.
3. משימה שלא עוברת את `TaskOut` (למשל `minutes: 2`, או `kind: "recall"`, שאינו `AiTaskKind`, או שדה נוסף) לא נכנסת, והמשימות שאחריה כן נכנסות.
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

**מה ולמה:** כל thread צריך לראות את הטקסט של **הקריאה שלו**. ה-`on_event` של S61 הוא פרמטר של ה-constructor של `AnthropicAnalysisClient` ("eval only"), והלקוח אחד לכל העבודה; לכן מוסיפים ל-`complete()` פרמטר `on_text` שמקבל רק את הטקסט (בלי אירועים של ה-SDK), ו-`run_analysis`, שיודע מתי מתחיל ניסיון, קורא ל-`new_attempt()` לפני כל קריאה. כך הפרטים של ה-SDK נשארים בלקוח, והלוגיקה של הניסיונות נשארת במקום אחד.

**קבצים:** `api/app/ai/client.py`, ‏`api/app/services/analysis.py`; ‏`api/tests/ai/fake_client.py`, ‏`api/tests/ai/test_client.py`, ‏`api/tests/jobs/test_analysis.py`; כל מי שמממש `complete` (`rg -n "def complete\b" api`): ‏`app/jobs/plan_jobs.py` (‏`_UsageClient` של משימה 3, ו-`_KeptAliveClient` אם נשאר), ‏`app/jobs/timetable.py` (ה-wrapper בשורה 61), ‏`eval/generate_eval.py` (‏`S11Client` ו-`CappedClient`), והמזויפים ב-`tests/` (‏`tests/ai/fake_client.py`, ‏`KeyedFakeClient`; המזויפים עם `**kwargs` ב-`tests/jobs/test_plan_jobs.py`, ‏`test_analysis.py` ו-`test_timetable.py` לא צריכים שינוי).

**בדיקות לכתיבה קודם:**
1. `test_client.py`: ‏`complete(..., on_text=chunks.append)` מעל `MockTransport` עם stream של שני `text_delta`: ‏`chunks == ['{"a":', '"b"}']`; בלי `on_text` הכול כמו היום; ‏`on_text` נקרא לפני `keepalive` על אותו אירוע; אירועי `thinking_delta` לא מגיעים ל-`on_text`.
2. `run_analysis(..., stream=ts)` עם מזויף שמזרים את הטקסט ב-chunks דרך `on_text`: אחרי ניסיון ראשון לא תקין וניסיון שני תקין, ‏`ts.tasks()` הוא של הניסיון השני בלבד (בדיקה ש-`new_attempt()` נקרא לפני כל קריאה).
3. `analyze_exam(..., now=..., stream=ts)` מחזיר `AnalysisOutcome` שה-`output` שלו הוא ה-`AnalysisOutput` אחרי `trim_to_budget` (המשימות של Claude שנשמרו בפועל, בלי הסבבים), ו-`AnalysisOutcome.task_ids` כמו היום (מפתחות `K` של משימות ה-`ai` בלבד).
4. כל הבדיקות הקיימות עוברות (המזויפים מקבלים את הפרמטר החדש ומתעלמים ממנו, חוץ מהמזויף הזורם).

**מימוש:**
- `AnalysisClient.complete(..., on_text: Callable[[str], None] | None = None)` (ה-Protocol בשורה 42 של `client.py`). ב-`AnthropicAnalysisClient.complete`: בלולאה, אחרי `on_event` (אם יש) ולפני `keepalive`: ‏`if on_text is not None and event.type == "content_block_delta" and event.delta.type == "text_delta": on_text(event.delta.text)` (עם `getattr` כמו ב-`StreamObserver`). ‏`on_event` של S61 נשאר.
- `FakeAnalysisClient`: מקבל `on_text` ומתעלם; מזויף חדש `StreamingFakeClient(replies, chunk=16)` שקורא `on_text` עם התשובה בחתיכות לפני שהוא מחזיר אותה. ‏`KeyedFakeClient` מקבל פרמטר `stream_chunk: int | None = None` שעושה אותו דבר.
- `run_analysis(..., stream: TaskStream | None = None)`: לפני כל `client.complete`: ‏`if stream is not None: stream.new_attempt()`, ומעביר `on_text=stream.feed if stream is not None else None`.
- `_prepare`: פרמטר `stream: TaskStream | None` (keyword, ברירת מחדל `None`) שעובר ל-`run_analysis`. ‏`analyze_exam`: פרמטר `stream: TaskStream | None = None` שעובר ל-`_prepare` (אחרי `now`, שנשאר חובה). ‏`draft_analysis` לא מעביר (ניתוח חוזר לא משבץ).
- `AnalysisOutcome` מקבל שדה `output: AnalysisOutput` (ה-`prepared.draft.output`).
- ה-wrappers ב-`plan_jobs.py` ו-`timetable.py` וה-clients ב-`generate_eval.py` מעבירים `on_text` הלאה (או מקבלים ומתעלמים, ב-`S11Client` שלא זורם).

**קריטריוני קבלה:** כל `uv run pytest -q` עובר; ‏`ruff`, ‏`mypy` נקיים; הפרמטר `on_event` עדיין עובד ב-`latency_eval.py` (הבדיקות שלו עוברות).

---

### Task 9: הדומיין של הטיוטה: הימים, הסף, המשימות החלקיות, הנעיצה

**מודל למפתח: `opus`** — לב ההבטחה לסטודנט: המרה שחייבת להיות זהה למה שהלוח האמיתי יראה, ונעיצה שצריכה להחזיק גם כשהלוח הסופי מקבל את הסבבים של S47.

**תלות:** משימה 8.

**מה ולמה:** פונקציות טהורות (בלי מסד) שעונות על: אילו ימים הם "היומיים הראשונים", מתי מבחן מוכן לטיוטה, איך משימות חלקיות מה-stream הופכות ל-`Task` של המתכנן, איך מחשבים את בלוקי הטיוטה (עם ה-`why` שלהם), ואיך מכניסים אותם ל-`replan` הסופי ומוציאים אותם ממנו. אחרי S47 שתי נקודות חדשות: הסף נמדד מול תקציב הניתוח (80%), והטיוטה בלי סבבים, בעוד הלוח הסופי איתם (ראו "מה S47 שינה", סעיפים 2–4).

**קבצים:** `api/app/domain/first_days.py` (חדש; לא בתוך `app/domain/planner/`, כדי לא לגעת בחבילה של S47); ‏`api/tests/test_first_days_domain.py` (חדש); בדיקת מסד אחת ב-`api/tests/db/test_preview_tasks_match.py` (חדש).

**הפונקציות (חתימות מדויקות):**
```python
PREVIEW_DAYS: Final = 2
PREVIEW_READY_PERCENT: Final = 50  # decision 12 of the S59 plan; set after Task 10
MAX_PREVIEW_BLOCKS: Final = 40

def first_study_days(profile: Profile, exams: Sequence[Exam], now: dt.datetime,
                     count: int = PREVIEW_DAYS) -> tuple[dt.date, ...]
    # The first `count` dates of the union of exam_study_dates(profile, exams, now).

def ready_minutes(budget_minutes: int, max_analysis_minutes: int,
                  percent: int = PREVIEW_READY_PERCENT) -> int
    # ceil(min(analysis_budget(budget_minutes), max_analysis_minutes) * percent / 100):
    # the closed tasks' minutes at which an exam is ready for the preview. The same
    # analysis budget _prepare gives Claude (before minimum_budget, which only raises it).

def preview_task_id(job_id: UUID, exam_id: UUID, key: str) -> UUID
    # uuid5 of a fixed namespace with f"{job_id}:{exam_id}:{key}" (a topic: key "T3").

def drop_dangling(tasks: Sequence[Task]) -> tuple[Task, ...]
    # The tasks in order, without a task whose depends_on is not among them, and without
    # every task that depends on a dropped one (transitively).

def preview_tasks(job_id: UUID, exam: Exam, tasks: Sequence[TaskOut],
                  topic_weights: Mapping[str, int]) -> tuple[Task, ...]
    # The planner tasks the board would have for these AI tasks after save_analysis, in
    # the same order (load_board orders by position, the answer's order): the fields
    # load_board maps for a source 'ai' task (kind, estimated_minutes, focus, depends_on,
    # topic_id, topic_weight, status TODO, bite_minutes None, gap_days 0, optional False).
    # topic_id is preview_task_id(job_id, exam.id, topic_key). A task with a topic_key
    # not in topic_weights, or a key seen before, is dropped; then drop_dangling.
    # No study rounds: insert_rounds adds them only when the analysis is saved.

def preview_blocks(profile: Profile, exams: Sequence[Exam], tasks: Sequence[Task],
                   existing: Sequence[ExistingBlock], now: dt.datetime,
                   days: Collection[dt.date], preview_ids: Collection[UUID]
                   ) -> tuple[PlannedBlock, ...]
    # replan(profile, exams, tasks, existing, now), then only the new blocks
    # (block_id is None) of tasks in preview_ids whose study date (study_date(profile,
    # start)) is in `days`, sorted by start, at most MAX_PREVIEW_BLOCKS. Each keeps the
    # why the planner gave it.

@dataclass(frozen=True) class PreviewBlock:
    exam_id: UUID; key: str; task: TaskOut; interval: Interval
    part_index: int; part_count: int; why: BlockWhy | None
    # task is the TaskOut the block was planned from; it is not written to the JSON.

def preview_json(written_at: dt.datetime, days: Sequence[dt.date],
                 blocks: Sequence[PreviewBlock], max_bytes: int) -> dict[str, Any]
    # The jobs.preview object of the Global Constraints, cut from the end while its
    # compact JSON is over max_bytes. why is written as why_json writes it (code, and
    # round/days/layer only when set).

@dataclass(frozen=True) class Pin:
    block_id: UUID; task_id: UUID; interval: Interval; why: BlockWhy | None

def pins_for(preview: Sequence[PreviewBlock],
             final_tasks: Mapping[tuple[UUID, str], tuple[UUID, TaskOut]],
             now: dt.datetime) -> tuple[Pin, ...]
    # A preview block becomes a pin only when the final task with the same (exam_id, key)
    # exists, equals the preview's TaskOut on title, kind, minutes, focus, topic_key and
    # depends_on, and the block starts at or after start_minute(now). block_id is
    # uuid5(namespace, f"pin:{task_id}:{interval.start.isoformat()}").

def pin_blocks(pins: Sequence[Pin]) -> tuple[ExistingBlock, ...]
    # ExistingBlock(id=pin.block_id, task_id=pin.task_id, interval=pin.interval,
    #               status=BlockStatus.PLANNED, pinned=False) for each pin.

def release_pins(result: PlanResult, pins: Sequence[Pin]) -> PlanResult
    # Every PlannedBlock whose block_id is a pin's becomes a new block (block_id None)
    # with the pin's why; a pin's id in result.removed is dropped from removed (it was
    # never in the database); nothing else changes.
```
**למה `pinned=False`:** בלוק נעוץ (`pinned=True`) הוא "fixed", והמתכנן לא היה מזיז אותו גם כשהוא כבר לא חוקי; כ-candidate הוא נשאר רק כשהוא חוקי (`valid_blocks`), וזה מה שמגן על איכות הלוח הסופי. **למה `release_pins`:** בלוק עם `block_id` נחשב ב-`apply_result` לבלוק שכבר במסד; בלוק טיוטה לא נכתב אף פעם ל-`app.blocks`, ולכן הוא חוזר להיות "חדש" ונכתב כרגיל, עם ה-`why` שלו.

**בדיקות לכתיבה קודם (`test_first_days_domain.py`, על ה-factories של `tests/planner/factories.py`):**
1. `first_study_days`: פרופיל עם יום מנוחה מחר → היום ומחרתיים; עם שני מבחנים בטווחים שונים → האיחוד; ‏`count=1`; בלי מבחנים → טאפל ריק.
2. `ready_minutes`: תקציב 3000, תקרה 6000, 50% → ‏1200 (‏80% של 3000 הם 2400); תקציב 3000, תקרה 1000 → ‏500; אחוז 100 → כל תקציב הניתוח; תקציב 0 → 0.
3. `preview_tasks`: תלות שמחוץ לקידומת נזרקת יחד עם מי שתלוי בה; `topic_key` שאינו ב-`topic_weights` נזרק; מפתח כפול נזרק; המזהים יציבים (אותו קלט → אותם מזהים); הסדר הוא סדר התשובה.
4. `drop_dangling`: שרשרת של שלוש משימות שהראשונה חסרה → שלושתן נזרקות.
5. `preview_blocks`: על לוח עם מבחן אחד ו-10 משימות, הבלוקים שחוזרים כולם ביומיים הראשונים, ממוינים, ולכל אחד `why` שאינו `None` (בלוק חדש של S47); לא חוזר בלוק של משימה שאינה ב-`preview_ids`.
6. `preview_json`: הצורה של Global Constraints; ‏`why` בלי מפתחות של ערכים ריקים; חיתוך מהסוף כש-`max_bytes` קטן.
7. `pins_for`: משימה שהכותרת שלה השתנתה → בלי pin; משימה שנזרקה (לא קיימת) → בלי pin; בלוק שמתחיל לפני `now` → בלי pin; התאמה מלאה → pin.
8. **הנעיצה עובדת עם הסבבים:** לוח עם מבחן אחד, 30 יום ומעלה עד המבחן, ופרופיל בלי ימי מנוחה (ימי הלימוד רצופים, כך ששליפה לא יכולה ליפול ביום השני). הטיוטה: `preview_blocks` מ-50% מהמשימות (לפי הסדר, דרך `drop_dangling`). הסופי: כל המשימות **ועוד הסבבים** שלהן, שנבנים כמו ש-`eval/bank/boards.py::_rounds` בונה אותם (`study_rounds` ו-`round_tasks` מ-`app.domain.rounds`, עם החלון של `exam_study_dates` והדקות שהרשימה משאירה מהתקציב). ‏`release_pins(replan(..., [*existing, *pin_blocks(pins)], now), pins)`: כל ה-pins חוזרים באותו `interval`, עם `block_id is None` וה-`why` שלהם, ואין בלוק סבב (`recall`, ‏`final_review`) ביומיים הראשונים.
9. Property (hypothesis, ‏`max_examples=50`, על ה-strategies של `tests/planner/strategies.py`): לכל לוח וקידומת, ‏`release_pins(replan(... + pin_blocks))` לא מכיל בלוק עם `block_id` של pin, ואין שני בלוקים חופפים.

**בדיקת מסד (`tests/db/test_preview_tasks_match.py`):** ‏`save_analysis(conn, user_id, exam_id, prepared, now=now)` של תשובה מלאה, ואז `load_board(conn, user_id, now)` → משימות המבחן עם `source='ai'` (מסננים לפי המזהים ב-`SavedAnalysis.task_ids`); ‏`preview_tasks` של אותה תשובה → שוות להן בכל שדה של `Task` חוץ מ-`id`, ‏`depends_on` ו-`topic_id` (שממופים דרך המפתחות: `task_ids[key]` מול `preview_task_id(..., key)`). הבדיקה מתעדת בהערה שמשימות ה-`plan` (הסבבים, שאותה שמירה הוסיפה) לא נמצאות בטיוטה, ולמה (סעיף 3 של "מה S47 שינה"). הבדיקה הזו מבטיחה שהטיוטה משובצת מאותו קלט שהלוח האמיתי יקבל.

**קריטריוני קבלה:** הבדיקות עוברות; ‏`git diff main -- api/app/domain/planner api/app/domain/rounds.py` ריק; ‏`ruff`, ‏`mypy` נקיים.

---

### Task 10: שער איכות: הטיוטה על מאגר המקרים (חינם)

**מודל למפתח: `opus`** — הגדרת מדידה שההחלטה אם לבנות ממשק, ובאיזה סף, נשענת עליה.

**תלות:** משימה 9.

**מה ולמה:** לפני שבונים ממשק, מודדים על מאגר המקרים של S47 (לוחות סינתטיים ותשובות שמורות של Claude, עם הסבבים) מה קורה כשהיומיים הראשונים נקבעים מקידומת של המשימות: כמה מבלוקי הטיוטה נשארים, כמה מהיומיים הם ממלאים, והאם הלוח הסופי גרוע יותר מלוח שנבנה בלי נעיצה. מודדים כמה אחוזים, כי עם קווי הקצב של S47 האחוז קובע כמה הטיוטה מלאה (החלטה 12). הכול בלי רשת ובלי כסף.

**קבצים:** `api/eval/preview_eval.py` (חדש; לא נוגעים בקבצים של `eval/bank/`, רק מייבאים מהם); ‏`api/tests/eval_bank/test_preview_eval.py` (חדש); ‏`api/eval/README.md` (פסקה).

**ההדמיה, לכל לוח של המאגר (`build_boards` עם אותן ברירות מחדל של `bank_eval.py planner`, כלומר `eval/bank/boards.py`), ולכל `P` ב-`(25, 50, 75, 100)`:**
1. `now = board.now`; ‏`days = first_study_days(board.profile, board.exams, now)`; ‏`budgets = exam_budgets(board.profile, board.exams, now)`.
2. לכל מבחן, הקידומת: המשימות של `board.tasks` של אותו מבחן לפי הסדר, עד שסכום הדקות מגיע ל-`ready_minutes(budgets[exam], max_analysis_minutes, P)` (או כל המשימות), ואז `drop_dangling`. ‏`max_analysis_minutes` מ-`Settings` (ברירת המחדל של `app/config.py`). בלי `board.rounds` (הטיוטה בלי סבבים).
3. `preview = preview_blocks(profile, exams, קידומת, (), now, days, preview_ids = מזהי הקידומת)`.
4. `pins` = כל בלוקי הטיוטה (כאן התשובה הסופית זהה לקידומת, כך שכל בלוק מקבל pin).
5. `pinned = release_pins(replan(profile, exams, planner_tasks(board), pin_blocks(pins), now), pins)`: הלוח הסופי **עם הסבבים**, כמו שהוא נכתב בייצור.
6. `free = replan(profile, exams, planner_tasks(board), (), now)`: מה שהיה קורה היום.

**המדדים (לכל לוח ו-`P`, ומסוכמים):**
- `kept` = חלק בלוקי הטיוטה שנמצאים ב-`pinned` עם אותו `task_id` ואותו `interval`.
- `fill` = דקות בלוקי הטיוטה חלקי דקות הבלוקים של `free` באותם `days` (מידע בלבד; ‏`None` כש-`free` ריק שם).
- `rounds_in_days` = מספר בלוקי הסבבים (`TaskKind.RECALL`, ‏`TaskKind.FINAL_REVIEW`) של `free` ב-`days` (מידע; מאשר את ההנחה של החלטה 13).
- ההפרש בין `pinned` ל-`free` בכל מדד של `schedule_metrics` ו-`s47_metrics` (מ-`eval/bank/metrics.py`).
- `core_unscheduled_delta` = דקות הליבה שלא נכנסו ב-`pinned` פחות ב-`free` (ליבה: `eval.bank.metrics.is_core`).
- פילוח: `saved` (תשובות שמורות, `fill is None` של הלוח) מול סינתטי, ולוחות שבהם `len(days) < 2` או שלמבחן יש פחות מ-7 ימי לימוד ב-`exam_study_dates` (חלון קצר, שבו סימולציה יכולה ליפול ביומיים הראשונים).

**הסף (השער), לכל `P`:** עובר רק אם (א) החציון של `kept` הוא 0.9 ומעלה; (ב) ‏`core_unscheduled_delta` הוא 0 ב-95% מהלוחות לפחות, ובאף לוח לא יותר מ-60 דקות; (ג) אף מדד מסוכם של `s47_metrics` לא גרוע מ-`free` יותר מ-`report.threshold(metric)`, בכיוון של `report.DIRECTION[metric]` (מייבאים מ-`eval/bank/report.py`, לא מעתיקים ערכים; מדד שכיוונו `"info"` לא נבדק). הכלי מדפיס טבלה של כל ה-`P` (עובר/לא, חציון `kept`, חציון `fill`), וקוד היציאה נקבע לפי `PREVIEW_READY_PERCENT` של `app/domain/first_days.py`: 0 כשהוא עובר, 3 כשלא.

**בדיקות לכתיבה קודם:** על שלושה לוחות קטנים שנבנים בבדיקה: ‏`kept == 1.0` כשהקידומת היא כל המשימות; מדד הדלתא הוא 0 כש-`pinned` ו-`free` זהים; קוד היציאה 3 כשמזריקים לוח שבו הנעיצה משאירה 90 דקות ליבה בחוץ; ‏`fill` מחושב נכון על לוח שבו הטיוטה היא חצי מהלוח החופשי. ‏`report.check_codes_only` עובר על הפלט (בלי כותרות).

**פלט:** הטבלה על המסך, ו-`eval/results/preview-<UTC>.json` ו-`.md` (מחוץ ל-git, כמו שאר התוצאות).

**קריטריוני קבלה:** הבדיקות עוברות; ‏`uv run python eval/preview_eval.py` רץ על כל המאגר בלי רשת. **המפתח מצרף לדוח את הטבלה ואת קוד היציאה. המנהל מביא לאייל את הטבלה יחד עם הפלט של משימה 4 (החלטה 8). אם אף `P` לא עובר, המנהל עוצר את שלב ב' ומעביר לאייל את החלטה 1. אם אייל בוחר `P` אחר מ-50, המנהל משנה את `PREVIEW_READY_PERCENT` ב-commit קטן לפני משימה 12.**

---

### Task 10b: טיוטה רק למבחן רחוק (אחרי ההחלטה של 3.12.2026)

**מה ולמה:** ההחלטה של אייל מ-3.12.2026 (ראו "החלטות של אייל"): השער של משימה 10 נכשל בגלל מבחנים קרובים, ולכן אין טיוטה כשהמבחן הקרוב בעוד 7 ימי לוח או פחות.

**קבצים:**
- `api/app/domain/first_days.py`: ‏`PREVIEW_READY_PERCENT = 75`, ‏`PREVIEW_MIN_DAYS_TO_EXAM = 8`, ו-`preview_allowed(profile, exams, now) -> bool`. הפונקציה מחזירה false כשאין מבחנים, או כשהמבחן הקרוב בעוד פחות מ-8 ימי לוח לפי `profile.timezone`.
- `api/eval/preview_eval.py`: הכלי מפעיל את הכלל, כך שבלי טיוטה הלוח הסופי הוא `free`. נוספת העמודה `draft`, ונוסף `CORE_MAX_EXEMPT` עם שני לוחות מנומקים.
- הבדיקות: `api/tests/test_first_days_domain.py` ו-`api/tests/eval_bank/test_preview_eval.py`.

**קריטריון קבלה:** ‏`uv run python eval/preview_eval.py` יוצא ב-0 ב-P=75.

---

### Task 11: עמודת `preview` בעבודה

**מודל למפתח: `sonnet`** — מיגרציה ועמודה בסגנון שכבר קיים בפרויקט, עם בדיקת סכמה.

**תלות:** משימה 10 עברה.

**מה ולמה:** הטיוטה נשמרת בשורה של העבודה, שה-worker כבר כותב בתור בעל הסכמה ושהדפדפן כבר קורא כל 2 שניות.

**קבצים:** `api/migrations/versions/0020_job_preview.py` (חדש); ‏`api/app/jobs/queue.py` (‏`JOB_COLUMNS`, ‏`JobRow`, ‏`_CLAIM`, ‏`finish`, ‏`requeue`, ‏`fail`, ‏`write_preview` חדש); ‏`api/app/jobs/worker.py` (‏`publish_preview`); ‏`api/app/schemas/jobs.py` (‏`JobOut`); ‏`api/app/routers/jobs.py` רק אם הוא בונה את `JobOut` שדה-שדה; בדיקות: `api/tests/db/test_job_preview_schema.py` (חדש, בסגנון `tests/db/test_planner_phases_schema.py`), ‏`api/tests/jobs/test_queue.py`, ‏`api/tests/jobs/test_worker.py`, ובדיקת ה-API של `GET /jobs/{id}` (`rg -l "/jobs/" tests/api`); ‏**`api/tests/db/test_planner_phases_schema.py`** (שתי הנחות על ה-head, ראו למטה).

**המיגרציה:** `uv run alembic revision --rev-id 0020 -m "job_preview"`, ‏`down_revision = "0019"`, עם docstring בסגנון של 0019 (מה ולמה, למה אין GRANT), ו-SQL מפורש:
```python
def upgrade() -> None:
    op.execute("ALTER TABLE app.jobs ADD COLUMN preview jsonb")
    op.execute(
        "ALTER TABLE app.jobs ADD CONSTRAINT jobs_preview_size CHECK ("
        "preview IS NULL OR (jsonb_typeof(preview) = 'object' "
        "AND pg_column_size(preview) <= 32768))"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE app.jobs DROP CONSTRAINT jobs_preview_size")
    op.execute("ALTER TABLE app.jobs DROP COLUMN preview")
```
אין צורך ב-GRANT: ל-`authenticated` יש `SELECT` על כל `app.jobs`, ו-INSERT רק על `(user_id, kind, payload)` (מיגרציה 0005), כך שמשתמש לא יכול לכתוב את העמודה. העמודה nullable בלי default, ולכן ההוספה היא שינוי metadata בלבד.

**ההנחות על ה-head ב-`test_planner_phases_schema.py`:** ‏`test_one_head` (שורה 77, ‏`== ["0019"]`) הופך ל-`assert len(ScriptDirectory.from_config(config).get_heads()) == 1`, כמו ב-`test_first_plan_xp.py`; ובסוף `test_downgrade_drops_the_new_rows_and_columns_and_upgrade_returns`, הבדיקה של `alembic_version` אחרי `upgrade head` משווה ל-`ScriptDirectory.from_config(config).get_current_head()` במקום ל-`"0019"`. כך מיגרציה הבאה לא תשבור אותן שוב.

**בדיקות לכתיבה קודם:**
1. סכמה: העמודה קיימת; ‏JSON של 40 KB נדחה (`jobs_preview_size`); מערך נדחה; ‏`authenticated` לא יכול לעדכן אותה (`UPDATE` נכשל ב-permission); downgrade ל-`0019` מוריד אותה, ו-upgrade מחזיר.
2. `write_preview(conn, job_id, attempts, preview) -> bool`: מסונן על הגדר של ה-claim (`_FENCE`), מחזיר `False` כשה-claim אבד.
3. `requeue`, ‏`fail` ו-`finish` מאפסים את `preview` ל-NULL; וגם ה-claim (`_CLAIM`), כדי שניסיון שתופס עבודה שקרסה לא יירש טיוטה של ניסיון קודם (ה-pins של הניסיון ההוא היו רק בזיכרון שלו).
4. `JobContext.publish_preview(preview)`: כותב תחת `_owner_lock`, זורק `JobLost` כשהגדר סגורה, ו-`RuntimeError` כשיש טרנזקציה פתוחה על החיבור הראשי (כמו `progress`).
5. `GET /jobs/{id}` מחזיר `preview` (או `null`); משתמש אחר מקבל 404 כמו היום.

**מימוש:** ‏`"preview"` נוסף ל-`JOB_COLUMNS` ושדה `preview: Mapping[str, Any] | None` ל-`JobRow`; ‏`write_preview` ב-`queue.py` ליד `heartbeat`; ‏`preview = NULL` ב-`_CLAIM`, ‏`finish`, ‏`requeue` ו-`fail`; ‏`JobContext.publish_preview(preview: Mapping[str, Any]) -> None` ב-`worker.py`; ‏`JobOut.preview: dict[str, Any] | None`.

**ההחלה על פרויקט ה-dev:** המפתח **לא** מריץ את המיגרציה על Supabase. המנהל מחיל את 0020 על פרויקט ה-dev במיזוג של שלב ב' (לפני שה-worker החדש רץ מול ה-dev), בדרך הרגילה: render אופליין של Alembic והרצה ב-SQL Editor, עם בדיקת SHA. ה-SQL שהמיגרציה מייצרת (`uv run alembic upgrade 0019:0020 --sql`):
```sql
BEGIN;

-- Running upgrade 0019 -> 0020

ALTER TABLE app.jobs ADD COLUMN preview jsonb;

ALTER TABLE app.jobs ADD CONSTRAINT jobs_preview_size CHECK (preview IS NULL OR (jsonb_typeof(preview) = 'object' AND pg_column_size(preview) <= 32768));

UPDATE app.alembic_version SET version_num='0020' WHERE app.alembic_version.version_num = '0019';

COMMIT;
```
(השורות שאינן SQL, כמו ההערה, יכולות להיות שונות מעט בפלט של Alembic; התוכן של שלוש הפקודות הוא המחייב.) ה-production מקבל אותה בפריסה הבאה דרך `deploy.yml` (‏`alembic upgrade head`).

**קריטריוני קבלה:** הבדיקות עוברות, כולל `tests/db/test_planner_phases_schema.py` ו-`tests/db/test_migrations.py`; ‏`uv run alembic upgrade head` על מסד הבדיקות (הבדיקות עושות את זה) ו-downgrade של צעד אחד עובדים; המפתח מצרף לדוח את הפלט של `uv run alembic upgrade 0019:0020 --sql` (בלי חיבור למסד).

---

### Task 12: ה-worker כותב טיוטה, ונועץ אותה בלוח הסופי

**מודל למפתח: `opus`** — מחבר stream, threads, מתכנן וכתיבה עם גדר; צריך לשמור על כל כללי הכשל של שלב א'.

**תלות:** משימות 9, 10b ו-11 (`PREVIEW_READY_PERCENT = 75` ו-`preview_allowed`).

**מה ולמה:** כאן הכול מתחבר: כל thread של מבחן מזין `TaskStream` משלו; ה-`tick` של `run_limited` (משימה 2) בודק כל חצי שנייה אם כל מבחן מוכן; כשכן, הוא מחשב את הטיוטה פעם אחת וכותב אותה; ובסוף הוא נועץ את מה שהתאים בלוח הסופי, שכבר כולל את הסבבים ש-`save_analysis` הוסיף.

**קבצים:** `api/app/jobs/plan_jobs.py`; בדיקות ב-`api/tests/jobs/test_plan_jobs.py` (עם `StreamingFakeClient` / ‏`KeyedFakeClient(stream_chunk=...)`).

**ההתנהגות (מדויקת):**
1. לפני השלב המקבילי (מחוץ ל-`keeping_alive`, בטרנזקציה של המשתמש על החיבור הראשי): ‏`snapshot = load_board(conn, user_id, ctx.now)`; ‏`days = first_study_days(snapshot.profile, snapshot.exams, ctx.now)`. אם `days` ריק, **או ש-`preview_allowed(snapshot.profile, snapshot.exams, ctx.now)` מחזיר false** (המבחן הקרוב בעוד 7 ימי לוח או פחות; כל מבחני הלוח, לא רק אלה שמנותחים), אין טיוטה בעבודה הזו: אין `TaskStream` ואין `tick` של טיוטה, והעבודה רצה בדיוק כמו בשלב א'. לכל מבחן שמנותח: ‏`ready[exam_id] = ready_minutes(budgets[exam_id], ctx.settings.max_analysis_minutes)` (התקציב המלא מ-`_budgets`; ‏`ready_minutes` לוקח ממנו 80%).
2. לכל מבחן שמנותח: ‏`TaskStream` משלו, שעובר ל-`analyze_exam(stream=...)`.
3. `run_limited(..., tick=tick, tick_seconds=0.5)`. ה-`tick`: אם עוד לא נכתבה טיוטה, ולכל מבחן שמנותח `stream.minutes() >= ready[exam_id]` או שהמבחן כבר הסתיים (הצליח או נכשל), מחשבים טיוטה. מבחן שנכשל לא תורם משימות; מבחן שהצליח תורם את המשימות הסופיות שלו (מ-`AnalysisOutcome.output.tasks` והמשקלים מ-`output.topics`), ומבחן שעוד רץ את ה-`snapshot()` של ה-stream שלו.
4. החישוב: ‏`tasks = [*snapshot.tasks, *preview_tasks(ctx.job.id, exam, ...) לכל מבחן]`; ‏`blocks = preview_blocks(snapshot.profile, snapshot.exams, tasks, snapshot.existing, now=ctx.clock(), days=days, preview_ids=...)`. אם אין בלוקים, לא כותבים כלום (ולא מנסים שוב). אחרת בונים `PreviewBlock`-ים (עם ה-`TaskOut` וה-`why`), ‏`preview_json(ctx.clock(), days, blocks, MAX_PREVIEW_BYTES)`, ו-`ctx.publish_preview(...)`. ה-`PreviewBlock`-ים נשמרים בזיכרון של העבודה.
5. שורת לוג: `job %s preview after %d ms blocks=%d` (הזמן מ-`ctx.now`).
6. הטיוטה נכתבת **פעם אחת בלבד** לכל ניסיון של העבודה.
7. בטרנזקציה הסופית: אחרי `load_board(lock=True)` (הלוח כולל עכשיו את משימות ה-`ai` ואת הסבבים, `source='plan'`, של כל מבחן שנשמר): ‏`final_tasks` ממופה מ-`(exam_id, key)` ל-`(outcome.task_ids[key], task)` לכל `task` ב-`outcome.output.tasks` של מבחן שנותח בניסיון הזה; ‏`pins = pins_for(preview, final_tasks, now)`; ‏`result = release_pins(replan(board.profile, board.exams, board.tasks, [*board.existing, *pin_blocks(pins)], board.now), pins)`; ‏`apply_result(...)` כמו היום.
8. בתוצאה: `_plan_result` מקבל `preview: Mapping[str, int]` ומוסיף `result["plan"]["preview"] = {"blocks": len(preview), "kept": k}`, כש-`k` הוא מספר הבלוקים ב-`result.blocks` שה-`interval` וה-`task_id` שלהם זהים ל-pin; בלי טיוטה: `{"blocks": 0, "kept": 0}`. ‏`unscheduled_count` ו-`unscheduled_optional` בלי שינוי. לוג: `job %s plan after %d ms preview_kept=%d/%d`.
9. כל כללי הכשל של שלב א' בלי שינוי. ניסיון חוזר של העבודה מתחיל בלי טיוטה (`requeue` וה-claim אפסו אותה) ויכול לכתוב חדשה. ‏`JobLost` מ-`publish_preview` עובר ל-runner כמו כל `JobLost`. ‏`fit_result` לא צריך שינוי (‏`preview` בתוצאה הוא שני מספרים).

**בדיקות לכתיבה קודם:**
1. מבחן אחד, זורם: אחרי העבודה, `plan.preview.blocks > 0`, ו-`plan.preview.kept == plan.preview.blocks`; הבלוקים בלוח של היומיים הראשונים כוללים את ה-`interval`-ים של הטיוטה (את הטיוטה תופסים בבדיקה דרך spy על `publish_preview`), וה-`why` שלהם ב-`app.blocks` הוא ה-`why` של הטיוטה.
2. הטיוטה נכתבת לפני הסוף: spy שרושם את סדר הקריאות `publish_preview` ← ‏`apply_result`.
3. ניסיון שני של הניתוח עם תשובה אחרת (כותרות אחרות): ‏`kept == 0`, והלוח הוא בדיוק מה ש-`replan` נותן בלי pins.
4. `trim_to_budget` מוריד משימת `practice` שהייתה בטיוטה: הבלוק שלה לא ב-pins, והשאר כן.
5. מבחן אחד מתוך שניים נכשל: הטיוטה נכתבת מהמבחן שהצליח (או מהקידומת שלו), והבלוקים של המבחן שנכשל לא בלוח.
6. `days` ריק (אין ימי לימוד): אין `publish_preview`, ו-`plan.preview == {"blocks": 0, "kept": 0}`.
7. ה-claim אובד ב-`publish_preview`: העבודה עוזבת בלי לכתוב לוח.
8. הסבבים: אחרי עבודה עם טיוטה, למבחן יש משימות `source='plan'`; ה-JSON של `preview` לא מכיל `kind` של `recall` או `final_review`; ובפרופיל בלי ימי מנוחה אין בלוק סבב ביומיים הראשונים.
9. סף: עם `ready_minutes` שמחזיר את כל תקציב הניתוח, הטיוטה נכתבת רק כשהמבחן הסתיים (ה-stream לא מגיע ל-100% לפני הסוף בתשובה של הבדיקה).
10. כל הבדיקות של משימה 3 עוברות.
11. מבחן בעוד 7 ימים (או מבחן רחוק ועוד מבחן בעוד 7 ימים): אין `publish_preview`, ‏`plan.preview == {"blocks": 0, "kept": 0}`, והלוח זהה ללוח של עבודה בלי טיוטה. מבחן בעוד 8 ימים: הטיוטה נכתבת.

**קריטריוני קבלה:** כל `uv run pytest -q` עובר; ‏`ruff`, ‏`mypy` נקיים; ‏`uv run python eval/preview_eval.py` ו-`uv run python eval/generate_eval.py` (בלי `--run`) רצים.

---

### Task 13: הממשק מכיר את הטיוטה, והשער פותח את היומן בזמן הבנייה

**מודל למפתח: `sonnet`** — טיפוסים, ניתוב ו-polling על מבנים שכבר קיימים.

**תלות:** משימה 12 (הצורה של `preview`).

**מה ולמה:** היום `OnboardingGate` (‏`web/src/app/OnboardingGate.tsx`) מחזיר כל משתמש בלי `onboarding_completed_at` לאונבורדינג (או למסך הבנייה של העבודה שנזכרת ב-`rememberedJob`), ו-`onboarding_completed_at` נכתב רק עם הלוח הסופי. כדי שהסטודנט יעבור ליומן לפני הסוף, צריך "מצב בנייה": יש עבודה רצה שנזכרת ויש לה טיוטה.

**קבצים:** `web/src/onboarding/types.ts`, ‏`onboarding/api.ts`, ‏`onboarding/BuildingStep.tsx`, ‏`onboarding/activeJob.ts`, ‏`web/src/app/OnboardingGate.tsx`; חדש: `web/src/onboarding/buildingMode.ts` (hook ‏`useBuildingJob()`); בדיקות: `app/OnboardingGate.test.tsx` (קיים), ‏`onboarding/BuildingStep.test.tsx`, ‏`onboarding/flow.test.tsx`, ‏`onboarding/buildingMode.test.ts` (חדש).

**מימוש:**
- טיפוסים ב-`onboarding/types.ts`: `JobPreviewBlock = { exam_id: string; key: string; title: string; kind: TaskKind; starts_at: string; ends_at: string; part_index: number; part_count: number; why: BlockWhy | null }`; ‏`JobPreview = { v: 1; written_at: string; days: string[]; blocks: JobPreviewBlock[] }`; ‏`Job.preview?: JobPreview | null` (אופציונלי: API ישן בלי העמודה נקרא כ-`null`); ‏`GenerateResult.plan.preview?: { blocks: number; kept: number }`. ‏`BlockWhy` ו-`TaskKind` מיובאים מ-`board/types.ts`. השם `JobPreviewBlock` ולא `PreviewBlock`, כדי לא להתבלבל עם התצוגה המקדימה של `POST /plan/replan` (‏`previewFixture`, ‏`useReplanPreview`).
- `useBuildingJob()`: ‏`rememberedJob(userId)` + ‏`useJob(jobId)`; מחזיר `{ jobId, job, preview, building }` כש-`building` הוא `true` כל עוד העבודה `queued`/`running` ויש `preview`, או שהסטודנט כבר עבר ליומן בעבודה הזו (דגל ב-sessionStorage `studyflow:onboarding-moved:<userId>` = `jobId`, עטוף ב-try/catch כמו `activeJob.ts`).
- `OnboardingGate`: כש-`onboarding_completed_at === null` ו-`building`: נתיב היומן (`CALENDAR_PATH`) עובר; כל נתיב אחר שאינו אונבורדינג → `CALENDAR_PATH`. *למה רק היומן:* שאר המסכים (מבחנים, הגדרות) עוד לא מכירים מבחן בלי משימות באמצע בנייה, והחלון קצר.
- **בלי טיוטה:** כשהמבחן הקרוב בעוד 7 ימים או פחות, השרת לא כותב `preview` (משימה 12), ולכן `building` נשאר `false` והכול כמו היום: הסטודנט מחכה במסך הבנייה עד הסוף ורואה את "Your plan is ready". הממשק לא מחשב את הכלל בעצמו; הוא רק מגיב לנוכחות של `preview`.
- `BuildingStep`: כש-`job.data.preview` מגיע והעבודה עוד רצה: מסמן את הדגל ו-`navigate(CALENDAR_PATH)` (החלטה 4, אוטומטי). כשהעבודה מסתיימת לפני שהגיעה טיוטה, הכול כמו היום (מסך "Your plan is ready").
- כשהעבודה `done` בזמן שהסטודנט ביומן: ‏`invalidateQueries` של `meKey`, ‏`progressKey` (אם `first_plan_xp > 0`), ושל ה-plan וה-today (המפתחות מ-`board/api.ts`), ‏`clearMarkedCells()`, ‏`forgetJob`. הדגל נשאר עד שהסטודנט ראה את הסיכום (משימה 14).
- כשהעבודה `failed` בזמן שהסטודנט ביומן: הדגל נמחק; ‏`forgetJob` לא נקרא, כדי שהשער יחזיר אותו למסך הבנייה עם `?job=`, שבו כבר יש את כרטיס הכשל והכפתורים.

**בדיקות לכתיבה קודם:**
1. השער: משתמש בלי onboarding, עם עבודה רצה שנזכרת ויש לה `preview` → `/calendar` מוצג; ‏`/exams` → מנותב ל-`/calendar`; בלי `preview` → מנותב למסך הבנייה כמו היום.
2. `BuildingStep`: עבודה `running` עם `preview` → ניווט ל-`/calendar`; עבודה שמסתיימת בלי `preview` → מסך "Your plan is ready" כמו היום.
3. עבודה שנכשלת אחרי המעבר → השער מחזיר למסך הבנייה עם `?job=` וכרטיס הכשל.
4. עבודה שמסתיימת אחרי המעבר → ה-invalidations נקראים (spy על `queryClient`).
5. sessionStorage שזורק: הכול עובד, רק בלי דגל (הסטודנט נשאר במסך הבנייה עד הסוף).
6. `Job` בלי השדה `preview` (API ישן) → `building` הוא `false`.
7. עבודה רצה שלא מגיעה אליה טיוטה עד הסוף (מבחן קרוב) → הסטודנט נשאר במסך הבנייה, ואז "Your plan is ready", כמו היום.

**פקודות:** `npm test`, ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm run build`.

**קריטריוני קבלה:** הכול ירוק; ‏`sourceGuards.test.ts` עובר.

---

### Task 14: היומן בזמן הבנייה: בלוקי טיוטה, ימים שעוד נכתבים, ו-Archi

**מודל למפתח: `fable`** — עיצוב של מצב חדש ביומן וניסוחים של Archi.

**תלות:** משימה 13.

**מה ולמה:** זה מה שהסטודנט רואה. בלוקי הטיוטה מצוירים במראה של `GhostBlock` (קו מקווקו על משטח רגיל), כי בשפת העיצוב של הפרויקט "רוח" כבר אומרת "עוד לא אמיתי" (ההנחיה של סעיף 10 במסמך הביקורת). אבל `GhostBlock` עצמו הוא תמונה (`aria-hidden`, ‏`pointer-events-none`, "a picture and not a control"), ובלוק טיוטה צריך להיפתח בלחיצה ולהיקרא בקורא מסך; לכן הוא רכיב חדש, `DraftBlock`, באותו מראה. ימים אחרי היומיים הראשונים מסומנים כ"עוד נכתבים". Archi מסביר בשורה בראש היומן.

**מקורות:** `docs/design/archi-voice.md`, ‏`docs/design/2026-11-21-archi-ux-audit.md` (ההנחיה על ghosts ועל גוף ראשון), ‏`docs/design/design-language.md`, ‏`docs/design/voiceover-checklist.md`, והמסכים "Calendar" ו-"Building" ב-`docs/design/prototype/all-screens.html`.

**קבצים:** `web/src/calendar/CalendarPage.tsx`; ‏`TimeGrid.tsx` (מקבל רשימת בלוקי טיוטה ומצייר `DraftBlock`, עם אותו גובה מינימלי `MIN_BLOCK_PX = 24` ואותה מיקום של בלוק); חדש: `web/src/calendar/DraftBlock.tsx` (כפתור במראה של `GhostBlock`: גבול מקווקו `border-2 border-dashed` בצבע המבחן, `bg-surface`, אייקון הסוג מ-`KIND_ICON`, הכותרת דרך `UserText`); ‏`ghost.ts` רק אם משותף שם חישוב גאומטריה (`localMinutes`); ‏`CalendarBanner.tsx` + ‏`BannerRow.tsx` (שם חדש `'building'` ב-`BannerRow` וב-`BANNER_ROWS`, ראשון במערך) + שורה חדשה `BuildingRow.tsx`; ‏`DayStrip.tsx` / ‏`PhoneHeader.tsx` רק אם צריך לסמן יום שעוד נכתב; ‏`web/src/i18n/en.ts` (מפתח חדש `en.calendar.building`, ו-`en.building.toCalendarSoon`); רכיב הסיכום: ‏`Summary` (ו-`Ready` אם צריך) יוצא מ-`onboarding/BuildingStep.tsx` לקובץ משלו `onboarding/PlanSummary.tsx`, כדי שגם היומן יפתח אותו בגיליון; הבדיקות שלידם (כולל הבדיקה של סדר `BANNER_ROWS` ב-`CalendarBanner.test.tsx`).

**כשאין טיוטה** (המבחן הקרוב בעוד 7 ימים או פחות, ולכן `building` הוא `false`): שום דבר מהמשימה הזו לא מופיע. אין `DraftBlock`, אין ימים ש"עוד נכתבים" ואין `BuildingRow`, והסטודנט מחכה במסך הבנייה כמו היום. המשפט `toCalendarSoon` במסך הבנייה מבטיח מעבר ליומן, ולכן הוא מוצג רק כשהמבחן הקרוב (מהמבחנים של האונבורדינג) בעוד 8 ימים או יותר; אחרת הוא לא מוצג. הסף הוא אותו `PREVIEW_MIN_DAYS_TO_EXAM` של השרת, כקבוע אחד בצד ה-web עם הערה שמפנה אליו.

**מה מציירים:**
1. **בלוק טיוטה (`DraftBlock`):** בצבע המבחן (`exam_color_index` של המבחן מ-`exams`, לפי `exam_id`), עם האייקון של הסוג, הכותרת דרך `UserText` והשעות. ‏`aria-label` שאומר שזו טיוטה (`en.calendar.building.draftLabel` + הכותרת + השעות). לחיצה (או Enter) פותחת גיליון קצר עם הכותרת, השעות, משפט של Archi, והשורה "Why this day" כש-`whyText(block.why)` אינו `null` (אותו רכיב או אותו סגנון של `BlockActionsSheet`, עם `en.board.why.title`); בלי Done, בלי גרירה, בלי Defer. יעד לחיצה של 44px לפחות (כמו בלוק רגיל).
2. **יום שעוד נכתב:** כל יום אחרי `preview.days` שבתוך השבוע המוצג, כל עוד העבודה רצה: תווית שקטה בראש העמודה (בטלפון: במקום המצב הריק של היום) עם משפט של Archi. בלי אנימציה מהבהבת; ב-`prefers-reduced-motion` שום תנועה.
3. **שורה של Archi בראש היומן (`BuildingRow`):** בזמן הבנייה: מה קורה. בסוף: התוכנית מוכנה, כמה בלוקים השתנו (רק אם `kept < blocks`), וכפתור שפותח את הסיכום בגיליון (המבחנים, האזהרות, מה לא נכנס, וצ'יפ ה-XP כשיש). אחרי שהגיליון נסגר, הדגל של משימה 13 נמחק והשורה נעלמת.
4. **כשהלוח הסופי מגיע:** בלוקי הטיוטה נעלמים, הבלוקים האמיתיים מופיעים (ביומיים הראשונים בדרך כלל יש יותר בלוקים מבטיוטה: זה צפוי, ולא "שינוי"). ההופעה של הימים שאחרי הטיוטה מדורגת (כ-120ms בין יום ליום, עד 6 ימים), וב-`prefers-reduced-motion` מיידית.
5. **live region אחד** (`aria-live="polite"`) שאומר את השורה של Archi כשהיא משתנה (טיוטה הגיעה, התוכנית מוכנה), ולא כל בלוק.

**נוסחים (כיוון; ה-fable מלטש לפי `archi-voice.md`, ומצרף לדוח את כולם ברשימה אחת):**
- `writing`: "I’m still writing your plan. I’ve started your first two days, and I’m filling in the rest now."
- `pendingDay`: "I’m still writing this day."
- `draftLabel` (לבלוק, ל-aria): "Draft"; `draftSheet`: "I’m still checking this block. You can mark it once your plan is ready."
- `ready`: "Your plan is ready."; כפתור: "See what I built".
- `changed(count)`: "I changed 1 block in your first days after my last check." / "I changed 3 blocks in your first days after my last check."
- במסך הבנייה, `en.building.toCalendarSoon`: "I’ll take you to your calendar as soon as your first two days are under way."

(הנוסח של `writing` ו-`toCalendarSoon` לא מבטיח "יומיים מלאים", כי עם הפיזור של S47 הלוח הסופי מוסיף בלוקים ליומיים האלה.)

**בדיקות לכתיבה קודם:**
1. `CalendarPage` במצב בנייה עם שלושה בלוקי טיוטה: שלושה `DraftBlock` עם הכותרות וה-`aria-label`; אין כפתור Done; לחיצה פותחת את הגיליון עם `draftSheet`, ועם השורה "Why this day" כשיש `why` (ובלעדיה כשאין).
2. ימים אחרי `preview.days` מציגים `pendingDay`; היומיים הראשונים לא.
3. מעבר ל-`done`: בלוקי הטיוטה נעלמים, הבלוקים מה-plan מוצגים, השורה אומרת `ready`; עם `kept < blocks` גם `changed`.
4. הכפתור פותח גיליון עם `PlanSummary`, וצ'יפ ה-XP מופיע רק כש-`first_plan_xp > 0`.
5. ‏`prefers-reduced-motion`: אין `transition` על ההופעה.
6. `BANNER_ROWS` מתחיל ב-`'building'`, והשורה לא מוצגת בלי מצב בנייה.
7. מבחן קרוב (7 ימים): מסך הבנייה בלי `toCalendarSoon`; מבחן בעוד 8 ימים: עם המשפט.
7. הבדיקות הקיימות של היומן ושל `BuildingStep` עוברות.

**פקודות:** `npm test`, ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm run build`.

**קריטריוני קבלה:** הכול ירוק; ‏`sourceGuards.test.ts` עובר; המפתח מצרף את רשימת הנוסחים, ומעבר ידני של `voiceover-checklist.md` על המצב החדש (בסימולציה של קורא מסך דרך `read_page` בצילום, או בתיאור של הסדר שבו הדברים נקראים).

---

### Task 15: צילומים, נגישות ומסמכים של שלב ב'

**מודל למפתח: `sonnet`** — scenes ונתונים מזויפים בכלי קיים, ועדכון מסמכים.

**תלות:** משימה 14.

**קבצים:** `web/shots/scenes.ts` (עם ה-helper ‏`cal(id, state, note, extra)`, כמו `calendar-adjacent-short-blocks`); השרת המזויף של מכונת הצילום (`web/shots/app/server/onboarding.ts` לעבודה ול-`preview`, ‏`web/shots/app/server/calendar.ts` ליומן); ‏`docs/spec/2026-10-19-studyflow-v2-design.md` (7.5 "צינור ה-AI", ‏7.7 `GET /jobs/{id}`, ‏7.8 "עבודות רקע", ‏7.9 "Frontend"; וטבלת `jobs` בסעיף הנתונים: העמודה `preview`); ‏`docs/design/voiceover-checklist.md` (שורה למצב הבנייה ביומן); ‏`docs/ops/production.md` (המיגרציה 0020 בסדר ההחלה).

**scenes חדשים:** ‏`calendar-building-preview` (יומן עם שלושה בלוקי טיוטה וימים שעוד נכתבים), ‏`calendar-building-draft-sheet` (הגיליון של בלוק טיוטה פתוח, עם `why`), ‏`calendar-building-ready` (השורה "Your plan is ready" עם `changed`), ‏`calendar-building-summary` (גיליון הסיכום פתוח). ‏`scenes.test.ts` עובר.

**פקודות:** `npm run build`; ‏`SHOTS_STRICT=1 npm run shots -- --filter calendar-building --no-build`; ‏`npm run shots -- --filter calendar-building --keys --no-build`; ‏`npm run shots -- --filter calendar-building --zoom --no-build`.

**קריטריוני קבלה:** הצילומים בשתי הערכות ובשני הרוחבים בלי שגיאת קונסול, בלי הפרת axe, בלי גלילה אופקית, ויעדים של 44px לפחות; מעבר Tab מגיע לכל בלוק טיוטה ולכפתור של השורה; הצילומים מצורפים לדוח. המסמכים מתארים: הצורה של `jobs.preview`, הסף (`PREVIEW_READY_PERCENT` מתקציב הניתוח), ההבטחה על היומיים הראשונים (שלושת החריגים, ושהלוח הסופי יכול להוסיף בלוקים), שהטיוטה בלי סבבים, ושהיא לקריאה בלבד.

---

### Task 16: `reason` קצר יותר

**מודל למפתח: `haiku`** — שינוי של משפט אחד בפרומפט, בנוסח שכתוב כאן, עם בדיקה שהמגבלות לא זזו.

**תלות:** משימה 3 (כדי שהמדידה בתשלום תמדוד את המצב החדש). רצה בשלב א', אחרי משימה 4 ולפני משימה 6. אייל בחר באפשרות א' בהחלטה 2 (2.12.2026).

**מה ולמה:** ‏`reason` הוא 14–17% מהפלט. קיצור שלו בפרומפט מקצר כל ניתוח בלי לגעת בבדיקות, כי המגבלה ב-`schema.py` נשארת 300 תווים: תשובה שעדיין ארוכה לא נכשלת. ‏`reason` הוא "למה המשימה הזו" (מוצג במסך המבחן ובתצוגה המקדימה של ניתוח חוזר), ולא ה-`why` של S47 על בלוק.

**קבצים:** `api/app/ai/prompts.py` (המשפט "reason is one short sentence." בלבד, בסוף ה-bullet של `focus` ב-`SYSTEM_PROMPT`); ‏`api/tests/ai/test_prompts.py`.

**הנוסח המדויק:** במקום `reason is one short sentence.` כותבים: `reason is one short clause of at most 12 words that names what in the materials led to the task (for example "appears in 3 of 4 past exams").`

**בדיקות לכתיבה קודם:** ה-`SYSTEM_PROMPT` מכיל את המשפט החדש ולא את הישן; ‏`MAX_REASON_CHARS == 300`; השורה "task reason: at most 300 characters" עדיין בפרומפט; ה-system prompt עדיין קבוע (בלי תאריך ובלי תקציב), כמו שהבדיקה הקיימת דורשת.

**מדידה:** אחרי המיזוג של שלב א', המנהל מבקש מאייל אישור להרצה בתשלום מס' 3 (‏`latency_eval.py --run ...`). מצליח אם חלק ה-`reason` בפלט יורד ל-8% או פחות, ‏`stable` נשאר 5/5 בכל קריאה, ואין עלייה ב-`second attempt`. אם `second attempt` עולה, מחזירים את המשפט הישן (revert של ה-commit).

**קריטריוני קבלה:** הבדיקות עוברות; ‏`uv run python eval/latency_eval.py --materials-dir /Users/eyalatar/studyflow/api/eval/materials` (בלי `--run`) מדפיס הערכה; ‏`git diff` נוגע רק בשני הקבצים.
