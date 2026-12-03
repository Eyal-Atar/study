# S48: ריאליזם אישי

> **למפתח:** כל משימה עומדת בפני עצמה. עובדים לפי `superpowers:test-driven-development`: קודם בדיקה שנכשלת, אחר כך קוד. ‏pytest רץ תמיד עם `STUDYFLOW_TEST_DB=studyflow_test_s48` (מתוך `api/`), כי סשנים אחרים משתמשים באותו Postgres. אין שום הרצה בתשלום ב-S48. קובצי עבודה (pickle, לוגים של המאגר) נכתבים ל-`.superpowers/s48/` בשורש ה-worktree, שמחוץ ל-git.

> **תנאי פתיחה:** S59 (‏`s59-fast-first-plan`) מוזג ל-`main`, והענף `s48-personal-realism` עבר rebase על `main` שאחרי המיזוג. המנהל עושה את זה לפני משימה 1. S59 תופס את מיגרציה `0020`, ולכן המיגרציות כאן מתחילות ב-`0021`.

## מטרה

תוכנית שמתאימה לאיך שהסטודנט הזה באמת לומד, ולא לאיך שהוא חושב שהוא לומד. תוכניות נכשלות בעיקר כי הן אופטימיות מדי (המקור: `docs/spec/2026-11-26-plan-quality-implementation.md`, סעיף 5). מה שנכנס:

1. **קצב אישי (`pace`)**: כמה מהזמן המתוכנן הסטודנט באמת מסמן כבוצע. הליבה מתוכננת בתוך הקצב, ושכבות הרשות ממלאות עד הדקות המלאות.
2. **השעות שבהן לומדים בפועל**: משימות במיקוד גבוה עוברות לחלון היום שבו הסטודנט מסיים הכי הרבה.
3. **הזמן האמיתי ממסך המיקוד** (`blocks.focused_minutes`) ושעת הסימון ב-`complete`, כדי ש-Done שנשלח מהתור בלי רשת יירשם ליום הנכון.
4. **שעת המבחן** (`exams.start_time`): סוף הלילה שלפני המבחן, סימולציה בחלון של שעת המבחן, תזכורת בבוקר המבחן, והסגירה (`closure_opens_at`, ‏`closure_notifications`) שעתיים אחרי השעה.
5. **התאמות נגישות**: בלוקים קצרים (`max_block_minutes`), ותוספת זמן במבחן (ראו החלטה של אייל 3).
6. **שבת, חגים ורמדאן** (`observance`), לפי עיר.

**מה לא נכנס, במפורש:** לוח מבחנים מצילום (סעיף 5 פריט 6). הוא צריך קריאה ל-AI, ואייל דחה כל פיצ'ר שצריך AI עד שיש משתמשים. גם לא נכנסים: שימוש ב-`focused_minutes` כדי לשנות הערכות זמן של משימות (ראו החלטה 9), אורך הסימולציה לפי תוספת הזמן (S49 מחשב אותו), ותכנון נקי חלקי מהיום הראשון שהושפע (הצעה (א) של S47, ראו החלטה 11).

## ארבעה שלבים, כל אחד מתמזג לבד

| שלב | משימות | מיגרציה | מה הוא נותן | למה בסדר הזה |
| --- | --- | --- | --- | --- |
| **א': הקצב והשעות בפועל** | 1–11 | `0021` | `pace`, החלון המועדף, `focused_minutes`, שעת הסימון, השקיפות בהגדרות | זה הלב של הסעיף ותנאי הסיום שלו ("הסטודנטים הווירטואליים מראים כיסוי גבוה יותר מ-S47"). יש בו שער מדיד על המאגר לפני כל ממשק. |
| **ב': שעת המבחן** | 12–16 | `0022` | סוף הלילה, סימולציה בשעת המבחן, הסגירה, תזכורת הבוקר | סוגר שלושה חובות שמסמך התכנון הראשי כבר מפנה אליהם (שורות 635, 776, 827, 869). קטן, וכמעט בלי סיכון למתכנן. |
| **ג': בלוקים קצרים** | 17–19 | `0023` | `max_block_minutes` (ותוספת זמן, לפי החלטה 3) | משנה את החוזה של `capacity.py`. עדיף שירוץ על מתכנן שכבר יציב עם הקצב. |
| **ד': שבת, חגים ורמדאן** | 20–23 | `0024` | `observance` ועיר | הכי הרבה נתונים חדשים (לוחות שנה, שקיעה), ותלוי בהחלטה 4 של אייל. |

כל שלב מסתיים בסקירה סופית של הענף ובמיזוג (`--ff-only`), ואז השלב הבא ממשיך על אותו ענף אחרי rebase על `main`. המנהל יכול לעצור אחרי כל שלב. **פריסה לייצור היא צעד נפרד שאייל מאשר**, אחרי כל מיזוג.

## איך החלקים מתחברים

```
היסטוריית הבלוקים (app.blocks, 14 ימי הלימוד האחרונים שנגמרו)
   |  services/pace.py: שאילתה אחת, רק בלוקים של משימות ליבה שנגמרו
   v
domain/pace.py: measure_pace(...)  ->  PaceMeasure(percent | None, study_days, preferred_window)
   |  next_pace(...): מתעדכן רק פעם בשבוע, או כשהקפיצה גדולה מ-10 נקודות
   v
app.profiles.pace_percent, pace_measured_at, preferred_window   (מיגרציה 0021)
   |  refresh_pace רץ בתוך load_board(lock=True), כלומר בכל פעולה שמשנה את הלוח
   v
services/profiles.to_planner_profile  ->  Profile(pace_percent=..., preferred_window=...)
   |
   v
המתכנן (app/domain/planner):
   assign.py: בכל יום, מעברי הליבה (paced, finals_back, rescue) עוצרים ב-floor(daily x pace) פחות מה שקבוע;
              מעבר הרשות (optional) ממלא עד daily, ומציע קודם את מה שנשאר מהליבה
   pack.py:   הסדר בתוך היום: משימות במיקוד 7 ומעלה מכוונות לחלון המועדף (רק סדר, לא קיבולת)
   stability.py: לא משתנה. בלוק קיים נשאר תקף לפי daily, ולכן שינוי בקצב לא מזיז את הלוח
   |
   v
PlanResult  ->  plan_writes  ->  app.blocks  ->  GET /plan, GET /exams/{id}
   |
   v
הממשק: שורה בהגדרות ("You usually finish about 70%..."), ושורה במסך המבחן כשהליבה עוברת את הקצב
```

**ומהצד השני, מה שמזין את ההיסטוריה:** מסך המיקוד (S42) שולח ב-Done את `focused_minutes`, ותור ה-Done בלי רשת (S56) שולח גם את `completed_at`. שניהם נכנסים ל-`POST /blocks/{id}/complete`.

**שעת המבחן** עוברת מ-`app.exams.start_time` דרך `load_board` ל-`Exam.start_time` של המתכנן (סוף הלילה בלי ימי מנוחה, והחלון של הסימולציה), ול-`domain/closure.py` (מתי הסגירה נפתחת, מתי ה-Push).

**בלוקים קצרים ושמירת מצוות** נכנסים כשדות של `Profile`: ‏`max_block_minutes` משנה את כלל הקיבולת ואת האריזה; שבת וחגים נכנסים כזמן תפוס (`Profile.busy`, המנגנון של S35), ולכן כל האינווריאנטים רואים אותם בלי שינוי; ימי רמדאן קלים הם תקרה יומית לפי תאריך (`Profile.day_caps`).

## החלטות (ולמה)

1. **הקצב נשמר כמספר שלם באחוזים (`pace_percent`, ‏50–100), לא כ-float.** הסיבה: השוואות, CHECK במסד ו-`placement_dump` צריכים ערך מדויק; ‏0.85 ב-float הוא לא בדיוק 0.85.
2. **ב-`Profile` של הדומיין ברירת המחדל היא 100, ובמוצר 85.** הסיבה: עם 100 המתכנן מחזיר בדיוק את מה שהוא מחזיר היום, ו-`placement_dump --compare` מוכיח שהשינוי במתכנן לא שבר כלום. ‏85 הוא מה שסטודנט חדש מקבל (`profiles.pace_percent DEFAULT 85`), עד שיש 5 ימי לימוד של נתונים.
3. **הליבה שעוברת את הקצב לא נעלמת לדוח, אלא לוקחת את מקום הרשות (רך).** הסיבה: מעבר הרשות כבר מציע קודם את מה שנשאר מהליבה (S47), ולכן משימת ליבה אף פעם לא בחוץ כשיש מקום ביום. אחרת הסטודנט היה רואה ביומן בלוקים של Extra לצד משימות חובה שלא נכנסו. מה שעובר את הקצב מדווח בנפרד כ"בסיכון" (`over_pace`), בלי לשנות את `unscheduled` ואת `shortfalls`. **זו החלטה 1 של אייל**: האפשרות השנייה היא "קשיח", כמו בלשון המסמך.
4. **הקצב משפיע רק על בלוקים חדשים.** ‏`stability.valid_blocks` ממשיך לבדוק מול `daily_study_minutes`, ולא מול הקצב. הסיבה: אחרת כל עדכון של הקצב היה הופך בלוקים קיימים ללא תקפים, ו-`replan` היה מזיז את הלוח (הכישלון הראשון ברשימה של סעיף 1 במסמך).
5. **הקצב מחושב רק מבלוקים של משימות ליבה, מימי לימוד שנגמרו (לא היום).** הסיבה: משימת רשות מותר לדלג עליה, ובלוק של היום עוד יכול לקבל סימון.
6. **הקצב מתעדכן ב-`load_board(lock=True)`.** הסיבה: כל פעולה שמשנה את הלוח עוברת שם, תחת נעילת המשתמש, כך שאין כתיבה במסלול של קריאה ואין שני עדכונים מקבילים. מסלולי קריאה משתמשים בערך השמור.
7. **הקצב מעוגל לכפולה של 5.** הסיבה: הבדל של 1–2 נקודות הוא רעש של בלוק אחד, ואין טעם להציג או לתכנן לפיו.
8. **החלון המועדף משנה רק את הסדר בתוך היום ב-`pack_day`.** הסיבה: הסדר של הפריטים חופשי בחוזה עם `day_fits` (הגבול של `capacity.py` נכון לכל סדר), ולכן כל יום עדיין נארז במלואו.
9. **‏`focused_minutes` נשמר ומוצג במדידה, אבל לא משנה עדיין את התוכנית.** הסיבה: הוא אות על *מהירות* (כמה זמן סוג משימה לוקח לסטודנט), ולא על *קצב* (כמה מהתוכנית הוא עושה). אין עליו נתונים אמיתיים, ואין לו מודל בסטודנטים הווירטואליים, כך שאי אפשר לכוונן אותו. אוספים עכשיו, משתמשים כשיהיו משתמשים (S55).
10. **הסימולציה בשעת המבחן היא העדפה של חלון, לא של שעה מדויקת.** הסיבה: החוזה של `capacity.py` מניח שהסימולציה יושבת בתחילת החלון שלה. בחירת חלון אחר נבדקת מחדש מול אותו כלל; הזזה לשעה מדויקת בתוך החלון הייתה דורשת גבול חדש.
11. **מתוך שלוש ההצעות של S47 ל-churn (`s47-2026-12-02.md`, "מה נשאר פתוח" 5):** (ג) "זמן פנוי בסוף קווי הקצב" מתקיים מעצמו, כי הקצב משאיר בכל יום מקום של רשות שמשתחרר לפני ליבה. (ב) "לשקלל את מחיר ההזזה בכלל 1" נבדקת כניסוי עם שער (משימה 5), ונכנסת רק אם היא עוברת אותו. (א) "תכנון נקי חלקי" לא נכנסת: זה שינוי של `replan` כולו, בלי מדידה שמראה שהוא נחוץ אחרי (ג) ו-(ב).
12. **שבת וחגים הם זמן תפוס ב-`Profile.busy`; רמדאן הוא גם תקרה יומית (`Profile.day_caps`).** הסיבה: זמן תפוס כבר עובר דרך כל המתכנן (S35); תקרה לפי תאריך היא המושג החדש היחיד, והיא נוגעת בשלושה מקומות ידועים (`_new_days`, ‏`exam_budgets`, ‏`valid_blocks`).
13. **חישוב שקיעה בקוד (הנוסחה של NOAA), וטבלה סטטית של חגים ושל רמדאן ל-2026–2030.** הסיבה: בלי שירות חיצוני ובלי תלות חדשה (אין בעיית רישיון, ואין `exclude-newer`); נוסחה של 40 שורות נבדקת מול ערכים ידועים, והטבלה נבדקת מול לוח שנה מפורסם.

## Global Constraints

- **פקודות:** מתוך `api/`: ‏`STUDYFLOW_TEST_DB=studyflow_test_s48 uv run pytest -q`, ‏`uv run ruff check .`, ‏`uv run ruff format --check .`, ‏`uv run mypy`. מתוך `web/`: ‏`npm test`, ‏`npm run lint`, ‏`npm run typecheck`, ‏`npm run build`. כולן ירוקות בסוף כל משימה שנוגעת בצד שלהן.
- **אין הרצה בתשלום.** ‏`bank_eval.py planner` ו-`placement_dump.py` חינמיים ומותרים.
- **קבועי הקצב** (ב-`api/app/domain/pace.py`, בדיוק בשמות האלה):
  - `DEFAULT_PACE_PERCENT: Final = 85`
  - `MIN_PACE_PERCENT: Final = 50`, ‏`MAX_PACE_PERCENT: Final = 100`
  - `PACE_STUDY_DAYS: Final = 14` (כמה ימי לימוד אחרונים נספרים)
  - `PACE_MIN_STUDY_DAYS: Final = 5` (מתחת לזה: אין מדידה, `percent = None`)
  - `PACE_STEP_PERCENT: Final = 5` (עיגול לכפולה של 5, חצי כלפי מעלה)
  - `PACE_UPDATE_EVERY: Final = dt.timedelta(days=7)`
  - `PACE_JUMP_PERCENT: Final = 10` (עדכון לפני שעבר שבוע רק כשההפרש **גדול** מ-10)
  - `PREFERRED_WINDOW_MIN_DONE: Final = 10` (פחות בלוקים שבוצעו: אין חלון מועדף)
  - `HIGH_FOCUS_MIN: Final = 7` (משימה "במיקוד גבוה" לעניין החלון המועדף)
  - הערכים 85, ‏5 ו-14 יכולים להשתנות **רק** במשימה 4, לפי המאגר, ורק עם המספרים בדוח.
- **הגדרת הקצב:** ‏`pace = done_minutes / ended_minutes` על בלוקים של משימות ליבה (`tasks.optional = false`, ‏`deleted_at IS NULL`), שה-study date שלהם (`study_date(profile, starts_at)`) הוא אחד מ-`PACE_STUDY_DAYS` ימי הלימוד האחרונים **שלפני** ה-study date של `now`, ושנגמרו (`ends_at <= now`). ‏"יום לימוד" הוא תאריך שיש בו לפחות בלוק ליבה אחד כזה. ‏`done_minutes` = הדקות של בלוקים בסטטוס `done`; ‏`ended_minutes` = הדקות של כל הבלוקים האלה, בכל סטטוס (`done`, ‏`missed`, ‏`skipped`, ‏`planned` שעבר). התוצאה מעוגלת ל-`PACE_STEP_PERCENT` ונחסמת ל-50–100.
- **הכלל במתכנן:** ‏`core_limit(day) = max(0, daily_study_minutes * pace_percent // 100 - used(day))`, כש-`used(day)` הוא הדקות של הבלוקים הקבועים באותו יום (כמו `_Limits.used` היום). מעברי הליבה (`_Pass.PACED`, ‏`_Pass.FINALS_BACK`, ‏`_Pass.RESCUE`) לא עוברים את `core_limit`; ‏`_Pass.OPTIONAL` עד `limit` המלא. עם `pace_percent = 100` הפלט זהה לחלוטין להיום (`placement_dump --compare` יוצא ב-0).
- **`over_pace`:** לכל מבחן, הדקות של בלוקים עתידיים (`starts_at >= now`) של משימות ליבה `todo`, שנמצאות בימים שבהם סך דקות הליבה עובר את `daily_study_minutes * pace_percent // 100`. העודף של יום מתחלק בין המבחנים של אותו יום לפי חלקם בדקות הליבה של היום, בשיטת השארית הגדולה (`share_day` מ-`app/domain/planner/budget.py`). מבחן בלי עודף לא מופיע.
- **הסגירה:** ‏`CLOSURE_HOUR = 19` נשאר לשעה ריקה. עם שעה: ‏`opens_at = min(start_time + 2h, 23:00)` בשעון המקומי של יום המבחן (`CLOSURE_AFTER_START: Final = dt.timedelta(hours=2)`, ‏`CLOSURE_LATEST: Final = dt.time(23, 0)`). שעה שאחרי 21:00 נותנת 23:00.
- **תזכורת בוקר המבחן:** ‏`EXAM_DAY_LEAD: Final = dt.timedelta(hours=2)`. רק למבחן עם `start_time`. מועד השליחה: `due = max(start_at - EXAM_DAY_LEAD, wake_at)`, וכש-`due >= start_at` אז `due = start_at - EXAM_DAY_LEAD`. החלון: מ-`due` ועד `start_at`. פעם אחת לכל היותר (`exams.exam_day_notified_at`).
- **`POST /blocks/{id}/complete`** מקבל גוף אופציונלי `{"focused_minutes": int 1–600 | null, "completed_at": ISO datetime | null}`. בלי גוף: בדיוק כמו היום. ‏`completed_at` מאוחר מ-`now + 5 דקות` → ‏422 `validation_error`; מאוחר מ-`now` (עד 5 דקות) → נחשב `now`. ‏`focused_minutes` נשמר ב-`blocks.focused_minutes` רק כשהבלוק עובר ל-`done` בקריאה הזו; ‏`uncomplete` מאפס אותו ל-NULL.
- **בלוקים קצרים:** ‏`max_block_minutes` ∈ {NULL, ‏25, ‏45}. כל פריט שאינו סימולציה מתחלק לחלקים של `max_block_minutes` לכל היותר, עם `BREAK_MINUTES` (10) ביניהם. סימולציה לא מתחלקת.
- **תוספת זמן:** ‏`exam_extra_time_percent` ∈ {0, ‏25, ‏50}, ברירת מחדל 0 (לפי החלטה 3 של אייל: ייתכן שעוברת ל-S49).
- **שמירת מצוות:** ‏`observance` ∈ {`none`, ‏`shabbat_holidays`, ‏`ramadan`}, ברירת מחדל `none`. ‏`observance_city` ∈ {`jerusalem`, ‏`tel_aviv`, ‏`haifa`, ‏`beer_sheva`, ‏`nazareth`, ‏`eilat`}. הדלקת נרות: ירושלים 40 דקות לפני השקיעה, חיפה 30, כל השאר 20. צאת השבת והחג: השמש 8.5° מתחת לאופק. רמדאן: ‏`RAMADAN_DAY_PERCENT: Final = 75`, והפסקת האיפטאר `sunset - 30 min` עד `sunset + 60 min` (לפי החלטה 4 של אייל).
- **מיגרציות:** ‏`0021` (שלב א'), ‏`0022` (ב'), ‏`0023` (ג'), ‏`0024` (ד'), כל אחת עם `down_revision` של הקודמת ו-SQL מפורש ב-`op.execute`. אם המספר כבר תפוס ב-`main`, לוקחים את הבא ומעדכנים את `down_revision`. כל מיגרציה בטוחה על מסד עם נתונים: עמודה חדשה היא `NULL` או עם `DEFAULT` קבוע, בלי שכתוב של שורות קיימות, ובלי נעילה ארוכה. אין טבלה חדשה ב-S48; אם בכל זאת נוספת אחת בסכמה `app`, היא צריכה RLS (`tests/db/test_schema.py` נכשל בלעדיו). הבדיקה של S59 שמניחה ש-`0020` הוא ה-head (`tests/db/test_job_preview_schema.py`) מתעדכנת במשימה 6, כמו ש-S59 עדכן את `test_planner_phases_schema.py`.
- **לוגים והמאגר:** מספרים, קודים ומזהים בלבד. אף פעם לא כותרת, שם מבחן או שם נושא. ‏`report.check_codes_only` נשאר.
- **ממשק:** כל טקסט ב-`web/src/i18n/en.ts`, בגוף ראשון בקול של `docs/design/archi-voice.md` (איות בריטי, בלי סימני קריאה, בלי נקודה אמצעית, שעון 24, `45 min`, ‏`1.5 hours`). אין עברית ב-`web/src` חוץ מבדיקות ונתוני דמה. שם מבחן דרך `ui/UserText`, ובתוך מחרוזת דרך `isolate()`. אפס אימוג'י; אייקונים רק מ-`web/src/ui/icons/`. מסך או מצב חדש = scene ב-`web/shots/scenes.ts`. מסמך הביקורת `docs/design/2026-11-21-archi-ux-audit.md` גובר על מסמכי עיצוב ישנים. ההגדרות בנויות כמו היום: שורות של `CollapsibleSection variant="row"` בתוך `PreferencesForm` (S62), ולא מסך חדש.
- **בלי לגעת במה שלא שייך:** ‏`api/app/domain/first_days.py`, ‏`api/app/jobs/plan_jobs.py` (S59) ו-`api/app/ai/*` לא משתנים ב-S48. אם משימה מגלה שהיא חייבת לגעת בהם, היא עוצרת ומדווחת למנהל.
- commit לכל משימה, בעברית עם מונחים טכניים באנגלית; קבצים לפי שם.

## חפיפה עם S59

S59 לא נוגע ב-`api/app/domain/planner/*`, ולכן השינויים במתכנן לא מתנגשים בקוד. החפיפות:

- **`app/domain/first_days.py` ו-`app/jobs/plan_jobs.py`** קוראים ל-`replan` ול-`first_study_days` עם `board.profile`. אחרי משימה 6, ה-`Profile` הזה נושא את הקצב, ולכן גם הטיוטה של היומיים הראשונים מתוכננת בקצב, וגם הלוח הסופי. זה נכון ורצוי (אותו מתכנן לשניהם), אבל אומר שה-`preview_eval.py` של S59 ירוץ על מתכנן אחר. משימה 4 מריצה גם אותו, כבדיקת רגרסיה (`uv run python eval/preview_eval.py`, יוצא ב-0).
- **`generate_plan`** קורא ל-`load_board(lock=True)`. אחרי משימה 6 זה מריץ גם את `refresh_pace`. לסטודנט חדש אין היסטוריה, ולכן זה לא כותב כלום ונשאר 85.
- **שלב ב' (`exam_cutoff`)** משנה את ימי הלימוד של מבחן עם שעה, ו-`first_study_days` של S59 משתמש בהם. מבחן בלי שעה לא משתנה.
- **`web/src/i18n/en.ts`, ‏`web/shots/scenes.ts`, ‏`web/shots/app/server/*`**: שני הענפים מוסיפים להם. אחרי ה-rebase אין התנגשות צפויה בתוכן, רק במיקום.
- **מיגרציה:** ‏`0020` של S59; ‏`tests/db/test_job_preview_schema.py` מניח שהיא ה-head (ראו Global Constraints).

## סדר ותלויות

**שלב א':** 1 → 2 → 3 → 4 (**שער**: אם נכשל, עוצרים ושואלים את אייל לפני כל ממשק) → 5 (ניסוי עם שער משלו) → 6 → 7 → 8 → 9 → 10 → 11.
- 1 לפני 2, כי 2 מייבאת את הקבועים והסוגים מ-`domain/pace.py`.
- 3 צריכה את 1 ו-2 (הסטודנטים מודדים ומתכננים בקצב).
- 4 מודדת את 1–3, וקובעת את הערכים של 85, ‏5 ו-14.
- 5 אחרי 4, כי היא משווה מול התוצאה של 4.
- 6 אחרי 4–5: אין טעם לשמור קצב במסד לפני שהשער עבר.
- 7 (complete) צריכה את העמודה של 6.
- 8 (`over_pace`) צריכה את 6 (הקצב בפרופיל).
- 9 (המיקוד ותור ה-Done בדפדפן) צריכה את 7.
- 10 (ההגדרות ומסך המבחן) צריכה את 6 ו-8.
- 11 (צילומים ומסמכים) אחרונה.

**שלב ב'** (אחרי ששלב א' מוזג): 12 → 13 → 14 → 15 → 16. ‏13 (המתכנן) לא תלויה ב-12 בקוד, אבל רצה אחריה כדי שהמיגרציה תהיה אחת וה-`Exam` של המתכנן יקבל ערך אמיתי ב-14.

**שלב ג'** (אחרי ששלב ב' מוזג): 17 → 18 → 19.

**שלב ד'** (אחרי ששלב ג' מוזג, ורק לפי החלטה 4 של אייל): 20 → 21 → 22 → 23.

## איך מודדים שהצלחנו

**שער שלב א' (משימה 4), על מאגר המקרים, מול `api/eval/s47-2026-12-02.json`:**

| # | מדד | איפה | S47 | יעד |
| --- | --- | --- | --- | --- |
| G1 | `coverage` | הסטודנטים, `typical` | 0.887 | **≥ 0.892** |
| G2 | `coverage` | הסטודנטים, `struggling` | 0.712 | **≥ 0.717** |
| G3 | `coverage` | הסטודנטים, `ideal` | 0.979 | ≥ 0.974 |
| G4 | `churn_per_replan` | `typical` / `struggling` | 5.28 / 5.00 | ≤ 5.28 / ≤ 5.00 |
| G5 | היעדים K2–K12 של S47 | כמו בדוח של S47 | | כל יעד שהיה "כן" נשאר "כן"; ב-`Regressions` אין שורה חדשה מעבר לספים של `eval/README.md` (סעיף הספים), חוץ מ-`days_util_ge90_share`, ‏`day_util_mean` ו-`new_over60_day_share`, שמדווחים ומוסברים |
| G6 | ביצועים | יחס CPU מול ה-HEAD שלפני משימה 2, באותה מכונה ולסירוגין, שלוש חזרות | | ≤ 1.25 בשני המסלולים |
| G7 | בדיקות ה-property | `tests/planner/` | | עוברות |
| G8 | `preview_eval.py` של S59 | | exit 0 | exit 0 |

**ניסוי ה-churn (משימה 5):** נכנס רק אם `churn_per_replan` של `struggling` יורד ב-0.3 לפחות מהתוצאה של משימה 4, ו-G1–G8 עדיין מתקיימים.

**שלב ג':** כל בדיקות ה-property עוברות גם עם `max_block_minutes` ∈ {25, 45}; בפרופיל `adhd` של המאגר (`max_block_minutes = 25`) אין `fallback_a` חדש מעבר ללוחות של `full_time`, ו-`unscheduled_core_minutes` של `adhd` לא עולה ביותר מ-10% מ-`full_time`.

**שלב ד':** האינווריאנט החדש: אין בלוק בזמן של שבת או חג למי שבחר `shabbat_holidays`, ואין יום רמדאן עם יותר מ-75% מ-`daily_study_minutes` למי שבחר `ramadan`.

## החלטות של אייל

כל ארבע ניתנות לשאלה בכרטיס אחד. עד שאייל עונה, ברירת המחדל היא ההמלצה, והיא **זמנית**.

1. **ליבה שלא נכנסת בקצב הריאלי.** (א) **רך (מומלץ):** היא תופסת את המקום של משימות ה-Extra, נשארת ביומן, ומסך המבחן אומר "At your usual pace, about 3 hours of this may not get done". (ב) קשיח, כמו בלשון המסמך: היא יוצאת מהיומן לרשימה "What didn't fit", גם כשיש באותו יום בלוקים של Extra. **למה (א):** ב-(ב) הסטודנט רואה Extra ביומן ומשימות חובה בחוץ באותו יום, וזה נראה כמו באג.
2. **השקיפות והשליטה בקצב.** (א) **משפט בהגדרות ומתג "Plan with my full hours" שמכבה את הקצב (מומלץ).** (ב) משפט בלבד. **למה (א):** סטודנט שלומד ולא מסמן Done יקבל קצב של 50%; המתג הוא הדרך שלו לתקן, בלי לחכות לשבוע של סימונים.
3. **התאמות נגישות** (המסמך מבקש לשאול לפני S48 אם דיברת עם סטודנטים עם התאמות). (א) **בלוקים קצרים עכשיו (שלב ג'), ותוספת הזמן עוברת ל-S49 (מומלץ).** (ב) שניהם עכשיו, כמו במסמך. (ג) שניהם רק אחרי שיחה עם 2–3 סטודנטים. **למה (א):** ב-S48 לתוספת הזמן אין שום השפעה על התוכנית (את אורך הסימולציה מחשב S49), ושדה בהגדרות שלא עושה כלום הוא הבטחה ריקה. בלוקים קצרים משנים את התוכנית כבר עכשיו.
4. **שבת, חגים ורמדאן.** (א) **שלושתם בשלב ד', ורמדאן = ימים של 75% והפסקה בלי לימוד מחצי שעה לפני השקיעה ועד שעה אחריה (מומלץ).** (ב) רק שבת וחגים עכשיו, ורמדאן אחרי שיחה עם 2–3 סטודנטים מוסלמים. (ג) הכול ב-scope נפרד אחרי S49. **למה (א):** רמדאן 2027 מתחיל בערך ב-8 בפברואר, כלומר בתקופת מועדי ב' של הסמסטר הזה. המסמך אומר "החלונות זזים לאחרי האיפטאר", אבל הרבה צמים לומדים גם ביום; הפסקה סביב האיפטאר מכבדת את הזמן החשוב בלי למחוק את הבוקר.

---

# שלב א': הקצב והשעות בפועל

### Task 1: הדומיין של הקצב: `measure_pace` ו-`next_pace`

**מודל למפתח: `sonnet`** — פונקציות טהורות עם הגדרה מדויקת; העדינות היא בהגדרה של "יום לימוד" ובעיגול, וכולה כתובה כאן.

**תלות:** אין.

**מה ולמה:** הקצב הוא פונקציה טהורה מתוך היסטוריית הבלוקים, כמו שהמסמך דורש, כדי שהשרת והסטודנטים הווירטואליים ישתמשו באותו קוד בדיוק. הקובץ לא בתוך `planner/`, כי המתכנן לא קורא היסטוריה: הוא מקבל רק את התוצאה ב-`Profile`.

**קבצים:** `api/app/domain/pace.py` (חדש); ‏`api/tests/test_pace_domain.py` (חדש).

**הממשק:**
```python
@dataclass(frozen=True, slots=True, kw_only=True)
class PaceBlock:
    interval: Interval          # UTC
    status: BlockStatus
    # Only core blocks are given; the caller filters optional tasks out.

@dataclass(frozen=True, slots=True, kw_only=True)
class PaceMeasure:
    percent: int | None                     # None below PACE_MIN_STUDY_DAYS
    study_days: int                         # how many study days were counted (0..14)
    preferred_window: StudyWindow | None    # None below PREFERRED_WINDOW_MIN_DONE done blocks
    done_blocks: int

def measure_pace(profile: Profile, history: Sequence[PaceBlock], now: dt.datetime) -> PaceMeasure: ...
def next_pace(stored_percent: int, measured_at: dt.datetime | None,
              measured: PaceMeasure, now: dt.datetime) -> tuple[int, bool]: ...
def window_of(profile: Profile, instant: dt.datetime) -> StudyWindow | None: ...
```

**הכללים:**
- כל הקבועים של Global Constraints, בשמות שם.
- `measure_pace`: לוקח רק בלוקים עם `interval.end <= now` ו-`study_date(profile, interval.start) < study_date(profile, now)`. ממיין את ה-study dates השונים, לוקח את `PACE_STUDY_DAYS` האחרונים, וסופר רק בלוקים מהם. ‏`percent = round_half_up(100 * done / ended, step=5)`, חסום ל-50–100; ‏`None` כשיש פחות מ-`PACE_MIN_STUDY_DAYS` ימים או `ended == 0`.
- **החלון המועדף:** על אותם בלוקים, לכל `StudyWindow`: ‏`rate = done_minutes / ended_minutes` לפי `window_of(profile, interval.start)` (החלון של `STUDY_WINDOW_HOURS` שמכיל את השעה המקומית; ‏`night` חוצה חצות). כשיש לפחות `PREFERRED_WINDOW_MIN_DONE` בלוקים `done`, החלון עם ה-rate הגבוה ביותר; שוויון → לפי הסדר של `StudyWindow` (morning קודם). בלוק שלא נופל באף חלון לא נספר בחלונות.
- `next_pace`: כש-`measured.percent is None` → ‏`(stored_percent, False)`. אחרת, כש-`measured_at is None`, או `now - measured_at >= PACE_UPDATE_EVERY`, או `abs(measured.percent - stored_percent) > PACE_JUMP_PERCENT` → ‏`(measured.percent, True)`. אחרת `(stored_percent, False)`.

**בדיקות לכתיבה קודם (`test_pace_domain.py`):**
1. `test_no_history_gives_none`: היסטוריה ריקה → ‏`percent is None`, ‏`study_days == 0`, ‏`preferred_window is None`.
2. `test_four_days_is_not_enough`: 4 ימי לימוד עם בלוקים → ‏`None`; 5 ימים → מספר.
3. `test_percent_rounds_to_five_and_clamps`: ‏done 70 מתוך 100 דקות → 70; ‏72 → 70; ‏73 → 75 (חצי כלפי מעלה ב-72.5); ‏30 מתוך 100 → 50; ‏100 → 100.
4. `test_only_last_14_study_days`: 20 ימי לימוד, הראשונים 6 כולם `missed` והאחרונים 14 כולם `done` → 100.
5. `test_today_and_unfinished_blocks_do_not_count`: בלוק `missed` של היום, ובלוק `planned` שעוד לא נגמר, לא משנים את התוצאה.
6. `test_planned_past_counts_as_not_done`: בלוק `planned` של אתמול שנגמר → נספר ב-`ended` ולא ב-`done`.
7. `test_late_sleeper_block_after_midnight_belongs_to_the_evening`: עם `sleep_time = 02:00`, בלוק שמתחיל ב-00:30 שייך ל-study date של אתמול (משתמשים ב-`study_date`).
8. `test_preferred_window_needs_ten_done`: 9 בלוקים `done` → ‏`None`; 10 → החלון עם ה-rate הגבוה; שוויון → `morning` לפני `evening`.
9. `test_next_pace_rules`: (א) בלי מדידה → נשאר; (ב) `measured_at=None` → מתעדכן; (ג) 6 ימים אחרי, הפרש 10 → נשאר; (ד) 6 ימים אחרי, הפרש 15 → מתעדכן; (ה) 7 ימים אחרי, הפרש 5 → מתעדכן.

**קריטריוני קבלה:** הבדיקות עוברות (`STUDYFLOW_TEST_DB=studyflow_test_s48 uv run pytest tests/test_pace_domain.py -q`, בלי מסד בפועל); ‏`ruff`, ‏`mypy` נקיים; שום קובץ אחר לא משתנה.

---

### Task 2: המתכנן בקצב: תקרת ליבה, והסדר לפי החלון המועדף

**מודל למפתח: `opus`** — שינוי ב-`assign.py` של S47 (מעברים, קווי קצב, השומר של `plan()`), שחייב להשאיר את כל האינווריאנטים ואת בדיקות ה-property.

**תלות:** Task 1.

**מה ולמה:** הקצב נכנס ל-`Profile`, והמתכנן מתכנן את הליבה בתוך `daily × pace` ואת הרשות עד `daily` (סעיף 5 פריט 2). החלון המועדף משנה רק את הסדר ב-`pack_day` (פריט 4). עם `pace_percent = 100` ו-`preferred_window = None` (ברירות המחדל של הדומיין) הפלט זהה להיום, וזו ההוכחה שהשינוי לא שבר כלום.

**לפני שנוגעים בקוד:** מריצים את `placement_dump` על ה-HEAD הנוכחי ושומרים: `uv run python eval/placement_dump.py --bank 120 --results-dir /Users/eyalatar/studyflow/api/eval/results ../.superpowers/s48/before.pickle` (מתוך `api/`; יוצרים את התיקייה אם אין).

**קבצים:** `api/app/domain/planner/model.py`, ‏`assign.py`, ‏`pack.py`, ‏`plan.py` (רק אם `pack_assignment` צריך להעביר את הפרופיל), ‏`__init__.py` (ייצוא); בדיקות: `api/tests/planner/test_pace.py` (חדש), ‏`api/tests/planner/test_pace_properties.py` (חדש), ‏`api/tests/planner/strategies.py` (אסטרטגיה ל-`pace_percent` ול-`preferred_window`).

**מימוש:**
- `Profile`: ‏`pace_percent: int = 100` (int, ‏50–100, אחרת `PlannerInputError`), ‏`preferred_window: StudyWindow | None = None`.
- `assign.py`: ל-`_Day` נוסף `core_budget` (מאותחל ל-`core_limit` של Global Constraints). במעברים `PACED`, ‏`FINALS_BACK`, ‏`RESCUE` כל `fits`, ‏`fits_simulation` ו-`part` חסומים גם ב-`core_budget`; כל פריט שנכנס בכל מעבר מוריד גם מ-`core_budget` וגם מ-`budget`. ב-`OPTIONAL` רק `budget`. ‏`planning_capacity` לקווי הקצב ול-`_eligible_days` מקבל את `core_limit` במקום `limit`, כדי שהקווים יתפרסו על הקיבולת הריאלית. ‏`_fill_empty_day` משווה ל-`context.daily` כמו היום (יום בלי בלוק קבוע). את פרטי השילוב ב-`_fill_day`, ‏`_pull` ו-`_rescue_finals` המפתח קובע, בתנאי שהבדיקות למטה עוברות.
- `stability.py`: **לא משתנה** (החלטה 4). בדיקה מפורשת מוודאת את זה.
- `pack.py`: כש-`profile.preferred_window` קיים ויש ביום חלון שמתחיל בו (לפי `window_of` של Task 1), הסדר של `rest` נבנה כך: הפריטים במיקוד `< HIGH_FOCUS_MIN` קודם, מהמיקוד הנמוך לגבוה, עד שסכום הדקות שלהם מגיע לסכום החלונות שלפני החלון המועדף; אחריהם הפריטים במיקוד `>= HIGH_FOCUS_MIN` מהגבוה לנמוך; ואחריהם השאר. דרישה מוקדמת באותו יום תמיד לפני התלויה בה (כמו `_order` היום). בלי חלון מועדף, או כשהחלון המועדף הוא הראשון ביום: בדיוק `_order` של היום. ‏`pack_day` מקבל את החלון המועדף כפרמטר keyword (`preferred: Interval | None = None`), ו-`pack_assignment` מעביר אותו.

**בדיקות לכתיבה קודם:**
1. `test_pace_100_is_today` (`test_pace.py`): על שלושה לוחות מ-`strategies.py`, ‏`plan()` עם `pace_percent=100` שווה ל-`plan()` בלי השדה.
2. `test_core_stays_within_pace_when_it_fits`: מבחן אחד, ‏`daily=240`, ‏`pace_percent=75`, ליבה של 60% מקיבולת החלון ורשות בשפע: בכל יום, דקות הליבה ≤ 180 ודקות הכול ≤ 240, והרשות ממלאת את השאר.
3. `test_core_over_pace_takes_the_optional_room`: אותו לוח, ליבה של 95% מקיבולת החלון ב-`daily`: אף משימת ליבה לא ב-`unscheduled`, ו-`shortfalls` ריק (החלטה 3).
4. `test_pace_does_not_invalidate_blocks`: לוח עם `pace_percent=100`, ואז `replan` של התוצאה עם `pace_percent=60` באותו `now`: שום בלוק לא זז ושום בלוק לא נמחק (`removed == ()`).
5. `test_preferred_window_gets_high_focus`: יום עם חלון בוקר וחלון ערב, ‏`preferred_window=evening`, פריט במיקוד 8 ופריט במיקוד 3 באורך שווה: הפריט במיקוד 8 בערב. בלי חלון מועדף: הוא בבוקר (כמו היום).
6. `test_preferred_window_keeps_prerequisite_order`: תלות בתוך אותו יום נשמרת גם כשהתלויה במיקוד גבוה.
7. **property** (`test_pace_properties.py`, ‏hypothesis, כמו `test_plan_properties.py`): עם `pace_percent` ∈ {50, ‏60, ‏75, ‏85, ‏100} ו-`preferred_window` אקראי: (א) כל האינווריאנטים שהבדיקות הקיימות בודקות (אין חפיפה, אין בלוק מחוץ לחלון, אף משימה לא נעלמת, כל יום שעבר את `day_fits` נארז); (ב) אף משימת ליבה לא ב-`unscheduled` כשאותו לוח עם `pace_percent=100` לא מדווח אותה; (ג) `replan` של התוצאה באותו `now` לא מזיז כלום (N4).

**בסוף:** `uv run python eval/placement_dump.py --bank 120 --results-dir /Users/eyalatar/studyflow/api/eval/results ../.superpowers/s48/after.pickle`, ואז `uv run python eval/placement_dump.py --compare ../.superpowers/s48/before.pickle ../.superpowers/s48/after.pickle` יוצא ב-0 (ברירות המחדל לא משנות כלום).

**קריטריוני קבלה:** כל `tests/planner/` עובר, כולל הבדיקות החדשות והקיימות בלי שינוי; ה-compare יוצא ב-0; ‏`ruff`, ‏`mypy` נקיים; ‏`git diff -- api/app/domain/planner/stability.py` ריק.

---

### Task 3: הסטודנטים הווירטואליים לומדים את הקצב

**מודל למפתח: `sonnet`** — חיבור של פונקציות קיימות לסימולציה קיימת, לפי כללים כתובים; בלי לוגיקה חדשה במתכנן.

**תלות:** Tasks 1–2.

**מה ולמה:** תנאי הסיום של S48 נמדד על הסטודנטים הווירטואליים (`eval/bank/students.py`). כדי שהמדידה תהיה אמיתית, הם צריכים לחיות את הקצב כמו במוצר: להתחיל ב-`DEFAULT_PACE_PERCENT`, למדוד אותו מההיסטוריה שלהם עם `measure_pace`, ולעדכן לפי `next_pace`.

**קבצים:** `api/eval/bank/students.py`, ‏`api/eval/bank/boards.py` (הפרופיל של לוח ב-`DEFAULT_PACE_PERCENT`), ‏`api/eval/bank/report.py` (שורת יעדים), ‏`api/eval/placement_dump.py` (רק אם הוא בונה Profile בעצמו); בדיקות: `api/tests/eval_bank/test_students.py` (קיים, הוספה).

**מימוש:**
- **מסלול המתכנן:** כל לוח מתוכנן עם `pace_percent=DEFAULT_PACE_PERCENT` ו-`preferred_window=None`, כי זה מה שסטודנט חדש מקבל במוצר.
- **הסטודנטים:** ב-`_State` נשמרים `pace_percent` (התחלה: `DEFAULT_PACE_PERCENT`), ‏`pace_measured_at` (‏`None`) ו-`preferred_window` (‏`None`). בכל בוקר, לפני סקירת הבוקר, נבנה `history` מכל הבלוקים של משימות ליבה עם הסטטוס שלהם (`done` למה שבוצע, גם בלוק "חלקי" של `slowdown`; ‏`missed` למה שפוספס), ‏`measure_pace` ו-`next_pace` רצים, והפרופיל של היום הוא `replace(profile, pace_percent=..., preferred_window=...)`. החלון המועדף מתעדכן באותו רגע שהקצב מתעדכן (רק כש-`next_pace` מחזיר `True`), כמו במוצר (Task 6).
- `PeriodResult` מקבל `final_pace_percent: int` ו-`pace_updates: int`, והדוח מציג את הממוצע שלהם לכל התנהגות (קוד ומספר בלבד).
- `report.py`: שורת היעדים של S48 מתעדכנת ליעדים G1–G4 של התוכנית הזו (`s48_coverage_typical` ‏≥ 0.892 וכו', במבנה של `TARGETS`), ו-`render_markdown` מדפיס את `final_pace_percent` לכל התנהגות.

**בדיקות לכתיבה קודם:**
1. `test_ideal_student_ends_at_full_pace`: תקופה של `ideal` על לוח של 21 ימים → ‏`final_pace_percent == 100`.
2. `test_struggling_student_pace_drops`: ‏`struggling` על אותו לוח → ‏`final_pace_percent` בין 50 ל-80.
3. `test_pace_updates_at_most_weekly_unless_jump`: בין שני עדכונים רצופים עוברים 7 ימים לפחות, חוץ מעדכון שבו ההפרש גדול מ-10 (הבדיקה רושמת את התאריך וההפרש של כל עדכון ב-`_State`); עם `Behavior` שה-`drift` שלו 0.6 יש לפחות עדכון אחד כזה לפני שעבר שבוע.
4. `test_period_is_deterministic`: אותו לוח, התנהגות ו-seed → אותה תוצאה בדיוק (כמו הבדיקה הקיימת).
5. הבדיקות הקיימות של `students.py` ושל `report.py` עוברות; אם בדיקה קיימת קובעת מספר מדויק שהשתנה בגלל הקצב, היא מתעדכנת עם הערה בקומיט.

**קריטריוני קבלה:** ‏`uv run pytest tests/eval_bank -q` עובר; ‏`uv run python eval/bank_eval.py planner --quick` רץ בלי כשל ובלי `period_errors`; אף פלט לא מכיל מחרוזת שאינה קוד או מספר (`check_codes_only`).

---

### Task 4: שער האיכות של הקצב על המאגר

**מודל למפתח: `opus`** — מדידה, כיוונון של שלושה קבועים, ושיפוט אם השער עובר. טעות כאן מכניסה למוצר מתכנן גרוע יותר.

**תלות:** Tasks 1–3.

**מה ולמה:** S48 משנה את המתכנן, ולכן אין ממשק לפני מדידה (העיקרון של S46: "אין שינוי במתכנן בלי מדידה"). זה השער של הטבלה "איך מודדים שהצלחנו".

**קבצים:** `api/eval/s48-<YYYY-MM-DD>.md` ו-`api/eval/s48-<YYYY-MM-DD>.json` (חדשים, נכנסים ל-git); ‏`api/app/domain/pace.py` (רק הקבועים, ורק אם הכיוונון בחר ערך אחר); ‏`api/eval/README.md` (פסקה על S48).

**הצעדים:**
1. **בדיקת אפס:** על ה-HEAD שלפני Task 2 (‏`.superpowers/s48/before.pickle` קיים) אין מה להריץ; מוודאים רק ש-`s47-2026-12-02.json` הוא הבסיס.
2. **ההרצה המלאה:** `uv run python eval/bank_eval.py planner --compare eval/s47-2026-12-02.json` (בלי `--quick`, ‏`--seed 1`). שומרים את הפלט ב-`.superpowers/s48/`.
3. **כיוונון, רק אם G1 או G2 לא מתקיימים:** הרצות `--periods 240` (מדגם אחיד) עם `DEFAULT_PACE_PERCENT` ∈ {80, ‏85, ‏90}, ‏`PACE_MIN_STUDY_DAYS` ∈ {3, ‏5}, ‏`PACE_STUDY_DAYS` ∈ {10, ‏14}. בוחרים את הצירוף עם `coverage` הגבוה ביותר של `struggling` שעובר את G3–G5; שוויון → הקרוב לערכים של המסמך (85, ‏5, ‏14). הרצה מלאה חוזרת עם הערכים שנבחרו.
4. **ביצועים (G6):** שלוש חזרות לסירוגין, ‏`process_time`, של ה-HEAD הנוכחי מול ה-HEAD שלפני Task 2, כמו ב-`s47-2026-12-02.md` (סעיף "ביצועים").
5. **S59 (G8):** `uv run python eval/preview_eval.py` יוצא ב-0.
6. **הדוח:** `s48-<date>.md` במבנה של `s47-2026-12-02.md`: טבלת G1–G8 עם "לפני / אחרי / מתקיים", הסטודנטים לפי התנהגות (כולל `final_pace_percent`), נסיגות עם הסבר, הכיוונון (כל ניסוי ומה יצא), והביצועים. מספרים וקודים בלבד.

**אם השער נכשל:** לא ממשיכים ל-Task 5. המשימה מסתיימת בדוח, והמנהל מביא לאייל את המספרים ואת האפשרויות (למשל: לשחרר את G4, או קצב רק לסטודנטים עם 5 ימי נתונים, בלי ברירת מחדל של 85).

**קריטריוני קבלה:** הדוח וה-JSON ב-git; כל G1–G8 "כן", או דוח כישלון ברור; ‏`eval/README.md` מתאר את S48 בפסקה אחת; כל הבדיקות של `api/` עוברות.

---

### Task 5: ניסוי: מחיר ההזזה בכלל 1 (`_fresh_wins`)

**מודל למפתח: `opus`** — שינוי ב-`replan` שמשפיע על יציבות הלוח, עם הוכחה במאגר שהוא לא פוגע.

**תלות:** Task 4 (השער עבר).

**מה ולמה:** ב-S47, ‏`churn_per_replan` עלה (‏`struggling` מ-4.23 ל-5.00), כי התוכנית הנקייה (`_fresh`) מנצחת לפי `_fresh_wins` ב-21 מתוך 120 לוחות f100, ומזיזה הרבה בלוקים. ההצעה (ב) של S47: התוכנית הנקייה מנצחת רק כשהיא חוסכת מספיק דקות ליבה **ביחס למספר הבלוקים שהיא מזיזה**.

**קבצים:** `api/app/domain/planner/plan.py`; ‏`api/tests/planner/test_replan_properties.py` או קובץ חדש `api/tests/planner/test_fresh_cost.py`; ‏`api/eval/s48-<date>.md` (סעיף נוסף).

**מימוש:**
- קבוע חדש `FRESH_MIN_GAIN_PER_MOVE: Final = 0` (דקות ליבה שנחסכות לכל בלוק שזז). עם 0 ההתנהגות זהה להיום.
- `_fresh_wins(chosen_core, fresh_core, moved)` מקבל את מספר הבלוקים של `chosen` שהתוכנית הנקייה מסירה או מזיזה (`moved`), ומחזיר `True` רק אם גם `gain >= FRESH_MIN_GAIN_PER_MOVE * moved`. בקריאה המוקדמת בלי תוכנית נקייה (`_fresh_wins(chosen_core, 0)`) מעבירים `moved=0`.
- ניסוי: הרצות `--periods 240` עם הערכים 5, ‏10, ‏15, ואז הרצה מלאה עם הערך הטוב.

**בדיקות לכתיבה קודם:**
1. `test_fresh_cost_zero_is_today`: לפני השינוי מריצים `placement_dump` ל-`.superpowers/s48/a5-before.pickle`; אחרי השינוי, עם `FRESH_MIN_GAIN_PER_MOVE = 0`, ‏`--compare` מולו יוצא ב-0.
2. `test_fresh_plan_loses_when_it_moves_too_much`: לוח שבו התוכנית הנקייה חוסכת 90 דקות ומזיזה 20 בלוקים: עם 10 היא לא נבחרת; עם 0 היא נבחרת.
3. property של N4 (`replan` של התוצאה לא מזיז כלום) עובר עם הערך שנבחר.

**השער:** הערך נכנס רק אם `churn_per_replan` של `struggling` יורד ב-0.3 לפחות מתוצאת Task 4, ו-G1–G8 עדיין מתקיימים. אחרת `FRESH_MIN_GAIN_PER_MOVE` נשאר 0, הקוד נשאר (כבוי), והדוח מתעד את הניסוי.

**קריטריוני קבלה:** הדוח מעודכן עם טבלת הניסוי; הבדיקות עוברות; הערך בקוד הוא מה שהשער קבע.

---

### Task 6: המסד והשירות: הקצב בפרופיל, ו-`focused_minutes` בבלוק

**מודל למפתח: `sonnet`** — מיגרציה ושירות בתבניות קיימות (`ProfileRow`, ‏`load_board`, ‏`me`).

**תלות:** Tasks 4–5.

**מה ולמה:** הקצב נשמר בפרופיל, כדי שיתעדכן לכל היותר פעם בשבוע (החלטה 6), ונקרא לכל מקום שבונה `Profile`.

**קבצים:** `api/migrations/versions/0021_personal_pace.py` (חדש); ‏`api/app/services/profiles.py`; ‏`api/app/services/pace.py` (חדש); ‏`api/app/services/board.py`; ‏`api/app/schemas/me.py` (או הקובץ שמחזיר את `/me`; מוצאים עם `grep -rn "class MeOut" api/app`); ‏`api/app/services/account.py` (ייצוא הנתונים); בדיקות: `api/tests/db/test_personal_pace_schema.py` (חדש), ‏`api/tests/db/test_job_preview_schema.py` (ה-head), ‏`api/tests/api/test_me.py`, ‏`api/tests/api/test_board.py`, ‏`api/tests/api/test_pace_service.py` (חדש).

**המיגרציה `0021` (`down_revision = "0020"`):**
```sql
ALTER TABLE app.profiles
  ADD COLUMN pace_percent smallint NOT NULL DEFAULT 85
    CONSTRAINT profiles_pace_percent_check CHECK (pace_percent BETWEEN 50 AND 100),
  ADD COLUMN pace_measured_at timestamptz NULL,
  ADD COLUMN preferred_window text NULL
    CONSTRAINT profiles_preferred_window_check
    CHECK (preferred_window IN ('morning', 'afternoon', 'evening', 'night')),
  ADD COLUMN pace_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE app.blocks
  ADD COLUMN focused_minutes smallint NULL
    CONSTRAINT blocks_focused_minutes_check CHECK (focused_minutes BETWEEN 1 AND 600);
```
`pace_enabled` נכנס לפי ההמלצה בהחלטה 2 של אייל; אם אייל בוחר (ב), המשימה משמיטה אותו. ה-downgrade מוחק את חמש העמודות. אין הרשאות חדשות: העמודות יורשות את ה-GRANT של הטבלה, ו-`pace_percent`, ‏`pace_measured_at`, ‏`preferred_window` **לא** נכנסות ל-`UPDATABLE_COLUMNS` (רק השרת כותב אותן). ‏`pace_enabled` כן.

**השירות:**
- `ProfileRow`: ‏`pace_percent: int = 85`, ‏`pace_measured_at: dt.datetime | None = None`, ‏`preferred_window: str | None = None`, ‏`pace_enabled: bool = True`.
- `to_planner_profile`: ‏`pace_percent=row.pace_percent if row.pace_enabled else 100`, ‏`preferred_window=StudyWindow(row.preferred_window) if row.preferred_window and row.pace_enabled else None`.
- `services/pace.py`: ‏`refresh_pace(conn, user_id, row, now) -> ProfileRow`. שאילתה אחת: בלוקים של המשתמש עם `ends_at > now - 30 days` ו-`ends_at <= now`, של משימות עם `optional = false` ו-`deleted_at IS NULL`, ממבחנים עם `deleted_at IS NULL` (30 ימי לוח מכסים 14 ימי לימוד אצל כמעט כולם; זה מתועד בקוד). ‏`measure_pace` ← ‏`next_pace`; כשהוא מחזיר `True`, ‏`UPDATE app.profiles SET pace_percent, pace_measured_at = now, preferred_window` ומחזיר את השורה החדשה.
- `load_board(..., lock=True)`: אחרי `lock_user` קורא ל-`refresh_pace`, ובונה את ה-`Profile` מהשורה שחזרה. ‏`lock=False`: לא כותב.
- `/me` מחזיר `pace: {"percent": int, "measured": bool, "enabled": bool}` (`measured` = ‏`pace_measured_at is not None`), ו-PATCH של `/me` מקבל `pace_enabled`. שינוי של `pace_enabled` הוא `plan_affected` (נכנס ל-`PLAN_FIELDS`), כמו שינוי בדקות היומיות.
- ייצוא הנתונים (`account.py`) כולל את העמודות החדשות אם הוא מונה עמודות; אם הוא לוקח `*`, אין שינוי.

**בדיקות לכתיבה קודם:**
1. `test_personal_pace_schema.py`: העמודות קיימות עם ה-defaults; ‏`pace_percent = 40` נדחה; ‏`preferred_window = 'noon'` נדחה; ‏`focused_minutes = 0` נדחה; ‏`authenticated` לא יכול לעדכן את `pace_percent` של עצמו דרך ה-API (‏PATCH `/me` עם `pace_percent` → ‏422); downgrade ו-upgrade חוזרים.
2. `test_job_preview_schema.py`: ה-head הוא `0021`.
3. `test_pace_service.py`: (א) משתמש בלי היסטוריה: ‏`load_board(lock=True)` לא כותב, ‏`pace_percent` נשאר 85; (ב) 6 ימים עם 70% ביצוע → אחרי `load_board(lock=True)` ‏`pace_percent = 70` ו-`pace_measured_at = now`; (ג) יום אחרי, עם 75% → נשאר 70; (ד) ‏`load_board(lock=False)` לא כותב גם כשיש מה לעדכן; (ה) בלוקים של משימת רשות ושל מבחן שנמחק לא נספרים.
4. `test_me.py`: ‏`pace` בתשובה; PATCH ‏`pace_enabled=false` מחזיר `plan_affected` ו-`to_planner_profile` נותן `pace_percent=100`.

**קריטריוני קבלה:** כל הבדיקות של `api/` עוברות; ‏`uv run alembic upgrade head` על מסד הבדיקות עובר (ה-fixture עושה את זה); ‏`ruff`, ‏`mypy` נקיים.

---

### Task 7: ‏`POST /blocks/{id}/complete` עם `focused_minutes` ו-`completed_at`

**מודל למפתח: `sonnet`** — הרחבה של endpoint קיים, עם כללים מדויקים.

**תלות:** Task 6.

**מה ולמה:** מסמך התכנון הראשי (שורה 635) רושם ש-Done שנשלח מהתור בלי רשת נרשם ליום שבו התור נשלח, כי `complete` לא מקבל שעה. ‏`completion_day` (`app/services/gamification.py`) כבר לוקח `min(block.starts_at, now)`, ולכן הטעות קיימת רק כש-Done נלחץ **לפני** תחילת הבלוק ונשלח ביום אחר. עם `completed_at` היא נסגרת לגמרי. ‏`focused_minutes` נשמר לפי סעיף 5 פריט 10.

**קבצים:** `api/app/schemas/blocks.py` (‏`CompleteRequest`), ‏`api/app/routers/blocks.py`, ‏`api/app/services/blocks.py`, ‏`api/app/services/gamification.py`; בדיקות: `api/tests/api/test_blocks.py`, ‏`api/tests/api/test_gamification.py`.

**מימוש:**
- `CompleteRequest(BaseModel)`: ‏`focused_minutes: int | None = Field(default=None, ge=1, le=600)`, ‏`completed_at: AwareDatetime | None = None`. ‏`post_complete` מקבל `body: CompleteRequest | None = None` (כמו `post_defer`).
- `complete_block(..., focused_minutes=None, completed_at=None)`: הכללים של Global Constraints. ‏`at = min(completed_at, now)` כשניתן. ה-UPDATE ל-`done` כותב גם `focused_minutes`. ‏`record_completion` מקבל `at` במקום `now` לחישוב היום (`completion_day(profile, block, at)`); כל שאר השימושים ב-`now` (`live_planned`, ‏`renumber`) נשארים `now`.
- `uncomplete_block`: ‏`SET status = 'planned', focused_minutes = NULL`.
- `BlockOut` (או התשובה של `complete`) **לא** מחזיר את `focused_minutes` (אין לו שימוש בממשק עדיין).

**בדיקות לכתיבה קודם:**
1. בלי גוף: התשובה והשורה במסד זהות להיום (הבדיקות הקיימות עוברות בלי שינוי).
2. `focused_minutes=42` → נשמר; ‏`0` ו-`601` → ‏422.
3. `completed_at` עשר דקות קדימה → ‏422; שלוש דקות קדימה → מתקבל ונחשב `now`.
4. בלוק של מחר ב-10:00, ‏`completed_at` = היום ב-22:00, נשלח מחר ב-11:00: ה-XP נרשם ל-study date של היום (ב-`xp_events.study_date`).
5. Done על בלוק שכבר `done` עם `focused_minutes` אחר: לא משנה את הערך השמור (הקריאה לא מעבירה אותו ל-`done`).
6. `uncomplete` מאפס את `focused_minutes`.

**קריטריוני קבלה:** הבדיקות עוברות; ‏`ruff`, ‏`mypy` נקיים; ‏`web/` לא משתנה במשימה הזו.

---

### Task 8: ‏`over_pace`: מה בסיכון בקצב הריאלי

**מודל למפתח: `sonnet`** — פונקציה טהורה עם הגדרה מדויקת, ושדה חדש בשתי תשובות קיימות.

**תלות:** Task 6.

**מה ולמה:** לפי החלטה 3, ליבה שעוברת את הקצב נשארת ביומן. כדי שהחוסר הריאלי לא יוסתר (סעיף 5 פריט 2: "נכנס לדוח עכשיו, ולא שבוע לפני המבחן"), הוא מחושב מהלוח עצמו ומוצג במסך המבחן. החישוב מהלוח, ולא מתוך ריצה של המתכנן, כי הלוח משתנה גם בלי replan (Done, הזזה, דחייה), והתשובה צריכה להיות נכונה בכל קריאה.

**קבצים:** `api/app/domain/planner/pace_report.py` (חדש; מיוצא מ-`__init__.py`); ‏`api/app/services/plan_views.py` (‏`GET /plan`); ‏`api/app/services/exam_stats.py` או השירות של `GET /exams/{id}` (מוצאים עם `grep -rn "def get_exam\|exam_view" api/app/services`); הסכמות המתאימות; בדיקות: `api/tests/planner/test_pace_report.py` (חדש), ‏`api/tests/api/test_plan_views.py`, ‏`api/tests/api/test_exams.py`.

**הממשק:** `over_pace(profile: Profile, tasks: Sequence[Task], blocks: Sequence[ExistingBlock], now: dt.datetime) -> dict[UUID, int]` (מבחן → דקות), לפי ההגדרה ב-Global Constraints. יום = `study_date(profile, block.interval.start)`. ‏`profile.pace_percent == 100` → תמיד `{}`.

**API:** ‏`GET /plan` מקבל `over_pace: [{"exam_id": uuid, "minutes": int}]` (ממוין לפי `exam_id`); ‏`GET /exams/{id}` מקבל `over_pace_minutes: int` (0 כשאין).

**בדיקות לכתיבה קודם:**
1. `pace_percent=100` → ‏`{}`.
2. יום אחד, ‏`daily=240`, ‏`pace=75`, ליבה של 200 דקות ממבחן אחד → ‏`{exam: 20}`.
3. אותו יום עם שני מבחנים, 150 ו-50 דקות ליבה → העודף 20 מתחלק 15 ו-5.
4. בלוקים של משימות רשות, בלוקים `done`, ובלוקים שהתחילו לפני `now`, לא נספרים.
5. בלוק אחרי חצות של מי שישן ב-02:00 נספר ליום הקודם.
6. `GET /plan` ו-`GET /exams/{id}` מחזירים את השדות.

**קריטריוני קבלה:** הבדיקות עוברות; ‏`ruff`, ‏`mypy` נקיים.

---

### Task 9: מסך המיקוד ותור ה-Done שולחים את הזמן

**מודל למפתח: `sonnet`** — שינוי בשני מודולים קיימים בדפדפן, עם שדרוג של פורמט ב-`localStorage`.

**תלות:** Task 7.

**מה ולמה:** הזמן האמיתי נמדד רק במסך המיקוד (S42, ‏`localStorage['archi.focus.<userId>']`: ‏`startedAt`, ‏`endsAt`). Done מהמסך הזה שולח אותו; Done מכל מקום אחר לא שולח כלום ולא מנחשים (סעיף 5 פריט 10). תור ה-Done בלי רשת (S56) כבר שומר `at` (מתי נלחץ), ועכשיו הוא נשלח כ-`completed_at`.

**קבצים:** `web/src/session/FocusPage.tsx`, ‏`web/src/session/pendingDone.ts`, ‏`web/src/session/PendingDoneSync.tsx`, ‏`web/src/board/actions.ts`, ‏`web/src/board/types.ts`; בדיקות: הקבצים `*.test.ts(x)` הקיימים שלהם (`pendingDone.test.ts`, ‏`focusFlow.test.tsx` או המקבילים; מוצאים עם `grep -rln "pendingDone\|FocusPage" web/src --include=*.test.*`).

**מימוש:**
- `actions.complete(block, extra?: { focusedMinutes?: number; completedAt?: number })`: הגוף של ה-POST הוא `{ focused_minutes, completed_at }` רק עם השדות שקיימים; בלי `extra` אין גוף (כמו היום).
- `FocusPage`: ב-Done, כשהמפגש השמור הוא של אותו בלוק: ‏`focusedMinutes = clamp(Math.round((Date.now() - session.startedAt) / 60000), 1, 600)`.
- `pendingDone.ts`: הפורמט עולה ל-`v: 2`, פריט `{ blockId, at, focusedMinutes?: number }`. ‏`v: 1` שנקרא מהאחסון מומר ל-`v: 2` בלי `focusedMinutes` (לא נזרק). ‏`MAX_PENDING_DONE = 50` נשאר. ההערה בראש הקובץ ("Only the block's id goes to the server") מתעדכנת.
- `PendingDoneSync`: שולח `completed_at = new Date(item.at).toISOString()` ו-`focused_minutes` כשיש.

**בדיקות לכתיבה קודם:**
1. Done במסך המיקוד אחרי 42 דקות (שעון מזויף) שולח `{"focused_minutes": 42}`.
2. Done מגיליון הבלוק ביומן לא שולח גוף.
3. Done בלי רשת, ואז רשת חוזרת: הבקשה כוללת `completed_at` של רגע הלחיצה ו-`focused_minutes`.
4. אחסון עם `{"v":1,"items":[{"blockId":"b1","at":1700000000000}]}` נקרא כפריט אחד, ונשלח עם `completed_at` בלי `focused_minutes`.
5. JSON שבור עדיין נמחק (הבדיקה הקיימת).

**קריטריוני קבלה:** ‏`npm test`, ‏`npm run lint`, ‏`npm run typecheck` ירוקים; אין טקסט חדש בממשק.

---

### Task 10: השקיפות: המשפט בהגדרות, המתג, והשורה במסך המבחן

**מודל למפתח: `fable`** — ניסוח בקול של Archi ועיצוב של שורה חדשה בהגדרות ובמסך המבחן.

**תלות:** Tasks 6 ו-8. **לפי החלטות 1 ו-2 של אייל** (ברירת המחדל: (א) בשתיהן).

**מה ולמה:** הסטודנט צריך להבין למה ה-Extra הוא Extra, ושאפשר לכבות את הקצב (סעיף 5 פריט 7). השורה במסך המבחן היא הדיווח על ליבה שעוברת את הקצב (החלטה 3).

**קבצים:** `web/src/settings/PreferencesForm.tsx`, ‏`web/src/settings/api.ts`, ‏`web/src/exam/ExamPage.tsx` (או `ExamHeader.tsx` / ה-Timeline, איפה שה-"Until the exam" נמצא), ‏`web/src/exam/types.ts`, ‏`web/src/i18n/en.ts`; בדיקות: `web/src/settings/SettingsPage.test.tsx`, ‏`web/src/exam/ExamPage.test.tsx`, ‏`web/src/i18n/en.test.ts`.

**מה בונים:**
- **שורה חדשה ב-Study preferences**, אחרונה, בתבנית `row()` הקיימת (`CollapsibleSection variant="row"`, S62). הכותרת: שאלה או משפט של Archi (למשל `How much I plan for you`). הסיכום בשורה הסגורה: `About 70%` / `Full hours` / `Learning`. בפנים:
  - עם מדידה: המשפט של המסמך, עם המספר: "You usually finish about 70% of what I plan, so I keep the must-dos within that. The rest of your hours go to extras."
  - בלי מדידה: "Once I've seen a week of your blocks, I'll plan around how much you usually finish. Until then I keep the must-dos within about 85%."
  - מתג (רכיב המתג הקיים בהגדרות, כמו Reminders): `Plan with my full hours`. כבוי = הקצב פעיל. שינוי שומר דרך PATCH `/me` (`pace_enabled`), ואחריו ההצעה הרגילה לבנות מחדש (`useOfferReplan`), כמו שינוי בדקות היומיות.
- **במסך המבחן**, בכרטיס "Until the exam", כש-`over_pace_minutes > 0`: שורת `Note` אחת, למשל "At your usual pace, about 3 hours of this may not get done. I've kept it all on your calendar." (המשך בשעות לפי `archi-voice.md`: `1 hour`, ‏`1.5 hours`, ‏`45 min`).
- הנוסחים הסופיים נקבעים במשימה הזו, בקול של `archi-voice.md`, ונכתבים ב-`en.ts` תחת `en.settings.pace.*` ו-`en.exam.overPace(...)`.

**בדיקות לכתיבה קודם:**
1. `SettingsPage.test.tsx`: השורה מופיעה עם `About 70%` כש-`/me` מחזיר `{percent:70, measured:true, enabled:true}`; עם `measured:false` המשפט של "Once I've seen a week"; המתג שולח PATCH ‏`{pace_enabled:false}` ומציע replan; axe נקי (`expectNoAxeViolations`).
2. `ExamPage.test.tsx`: עם `over_pace_minutes: 180` מופיע הטקסט עם `3 hours`; עם 0 אין שורה.
3. `en.test.ts`: יחיד ורבים (`1 hour`, ‏`45 min`), ובלי "Archi will" (ה-guard הקיים).

**קריטריוני קבלה:** כל הבדיקות של `web/` ירוקות; אין טקסט ישיר ב-JSX; שתי הרשומות מתאימות ל-`archi-voice.md`.

---

### Task 11: צילומים ומסמכים של שלב א'

**מודל למפתח: `sonnet`** — scenes בתבנית הקיימת, ועדכון מסמכים במקומות ידועים.

**תלות:** Tasks 1–10.

**קבצים:** `web/shots/scenes.ts`, ‏`web/shots/app/server/*` (הנתונים המזויפים של `/me` ו-`/exams/{id}`); ‏`docs/spec/2026-10-19-studyflow-v2-design.md` (פרק המתכנן 7.x: הקצב, התקרה, החלון המועדף; שורה 635: ‏`complete` מקבל עכשיו `completed_at` ו-`focused_minutes`, והמשפט "תיקון אמיתי" מוחלף בתיאור); ‏`docs/design/design-language.md` (6ב: תור ה-Done שולח `completed_at`; ההגדרות: השורה החדשה); ‏`docs/design/voiceover-checklist.md` (המתג החדש); ‏`docs/spec/2026-11-26-plan-quality-implementation.md` (סעיף 5: מה נבנה, מה נדחה ולמה, עם הפניה ל-`api/eval/s48-<date>.md`); ‏`docs/ops/production.md` (מיגרציה `0021`: מה היא מוסיפה ושהיא בטוחה על נתונים); ‏`api/eval/README.md` (אם Task 4 לא עדכן).

**Scenes חדשים:** `settings-pace-measured`, ‏`settings-pace-learning`, ‏`settings-pace-full-hours` (המתג דולק), ‏`exam-over-pace`. ‏`scenes.test.ts` עובר.

**קריטריוני קבלה:** ‏`npm run shots -- --filter pace` ו-`npm run shots -- --filter over-pace` רצים בלי שגיאת קונסול; ‏`SHOTS_STRICT=1 npm run shots -- --filter pace --no-build` עובר; ‏`npm test` ירוק; המסמכים מתארים את מה שנבנה ולא את מה שתוכנן.

---

# שלב ב': שעת המבחן

### Task 12: ‏`exams.start_time` והסגירה

**מודל למפתח: `sonnet`** — מיגרציה, פרמטר חדש לפונקציה טהורה, וארבעה מקומות שקוראים לה.

**תלות:** שלב א' מוזג.

**מה ולמה:** ההחלטה של אייל מ-29.11.2026 (S56): השאלה של סגירת המבחן עולה שעתיים אחרי שעת המבחן, עד 23:00, ו-19:00 כשהשעה ריקה. עד היום זה היה רק במסמכים, כי לא היה שדה.

**קבצים:** `api/migrations/versions/0022_exam_start_time.py` (חדש); ‏`api/app/domain/closure.py`; ‏`api/app/services/closures.py`, ‏`api/app/services/exams.py`, ‏`api/app/services/moed_b.py`, ‏`api/app/jobs/closure_notifications.py`; בדיקות: `api/tests/test_closure_domain.py`, ‏`api/tests/db/test_exam_start_time_schema.py` (חדש), ‏`api/tests/api/test_closures.py`, ‏`api/tests/jobs/` (הבדיקה הקיימת של ה-Push של הסגירה).

**המיגרציה `0022` (`down_revision = "0021"`):**
```sql
ALTER TABLE app.exams
  ADD COLUMN start_time time NULL,
  ADD COLUMN exam_day_notified_at timestamptz NULL;
```
(`exam_day_notified_at` משמש את Task 14.) ‏`tests/db/test_personal_pace_schema.py` מתעדכן: ה-head הוא `0022`.

**מימוש:**
- `closure_opens_at(exam_date, tz, start_time: dt.time | None = None)`: ‏`None` → ‏19:00 כמו היום; אחרת `min(local(exam_date, start_time) + CLOSURE_AFTER_START, local(exam_date, CLOSURE_LATEST))`. ‏`exam_state(exam_date, closure, now, tz, start_time=None)` מעביר אותו.
- כל ארבעת הקוראים מעבירים את `row["start_time"]` (ה-SELECT שלהם מוסיף את העמודה; ‏`EXAM_COLUMNS` ב-`exams.py` מוסיף `start_time`).
- `closure_notifications.py`: ‏`_CANDIDATES` מוסיף `e.start_time`; התנאי `now >= closure_opens_at(exam_date, tz, row["start_time"])`. ה-docstring מתעדכן.
- פתיחת מועד ב' (`moed_b.py`) מאפסת `start_time` ל-NULL, כי השעה של מועד א' לא שייכת למועד ב'.

**בדיקות לכתיבה קודם:**
1. `test_closure_domain.py`: ‏`None` → ‏19:00; ‏09:00 → ‏11:00; ‏21:00 → ‏23:00; ‏22:30 → ‏23:00; ביום של מעבר שעון (`Asia/Jerusalem`, ‏27.3.2026) ‏09:00 → ‏11:00 מקומי.
2. `exam_state` עם `start_time=09:00` ו-`now` = ‏10:59 מקומי → `active`; ‏11:00 → `pending`.
3. ה-Push של הסגירה למבחן ב-09:00 נשלח ב-11:00 ולא מחכה ל-19:00; למבחן בלי שעה, כמו היום.
4. מועד ב' מאפס את השעה.
5. הסכמה: העמודות קיימות, NULL; downgrade ו-upgrade.

**קריטריוני קבלה:** כל הבדיקות של `api/` עוברות; ‏`ruff`, ‏`mypy` נקיים.

---

### Task 13: המתכנן מכיר את שעת המבחן

**מודל למפתח: `opus`** — שינוי ב-`exam_cutoff` (ימי הלימוד של כל מבחן) וב-`pack_day` (החלון של הסימולציה), מול החוזה של `capacity.py`.

**תלות:** Task 12 (הסדר בלבד).

**מה ולמה:** היום, בלי ימי מנוחה, הלילה שלפני המבחן נחתך בחצות "כי שעת המבחן לא ידועה" (`exam_cutoff`, ‏`availability.py`). עם שעה הוא נגמר בשעת השינה. והסימולציה מעדיפה את החלון של שעת המבחן (החלטה 10).

**לפני שנוגעים בקוד:** ‏`placement_dump` על ה-HEAD ל-`.superpowers/s48/b-before.pickle` (אותה פקודה כמו ב-Task 2).

**קבצים:** `api/app/domain/planner/model.py` (`Exam`), ‏`availability.py`, ‏`capacity.py`, ‏`pack.py`, ‏`plan.py` (`pack_assignment` מעביר את המבחנים); בדיקות: `api/tests/planner/test_exam_time.py` (חדש), ‏`api/tests/planner/test_capacity.py`, ‏`api/tests/planner/strategies.py`.

**מימוש:**
- `Exam.start_time: dt.time | None = None` (`_check_wall_time`).
- `exam_cutoff`: כש-`rest_days_before_exam == 0` ו-`start_time` קיים: ‏`min(awake_end(exam_date - 1), local(exam_date, start_time))`, כש-`awake_end` הוא סוף `local_span(exam_date - 1, wake_time, sleep_time)`. בלי שעה: כמו היום. עם ימי מנוחה: כמו היום.
- `capacity.py`: פונקציה חדשה `day_fits_at(windows, minutes, simulation, index) -> bool`: כמו `day_fits`, כשהסימולציה בחלון `index` ולא בחלון הקטן ביותר. ‏`day_fits` לא משתנה.
- `pack_day(..., simulation_hour: dt.time | None = None)`: כשיש סימולציה ו-`simulation_hour`, החלון שהשעה המקומית שלו (`window_of`) שווה לחלון של `simulation_hour` הוא המועמד; הוא נבחר רק אם הוא מחזיק את הסימולציה ו-`day_fits_at` מתקיים עם כל הפריטים של היום. אחרת `simulation_window` כמו היום. הסימולציה תמיד בתחילת החלון (החוזה).
- הדוקסטרינג בראש `capacity.py` מתעדכן: "The simulation sits at the start of the smallest window that holds it, or of the exam-hour window when `day_fits_at` holds for it".

**בדיקות לכתיבה קודם:**
1. `test_no_start_time_is_today`: ‏`placement_dump --compare` מול `b-before.pickle` יוצא ב-0 (המאגר לא מכיר שעות).
2. `test_night_before_ends_at_sleep`: ‏`rest_days_before_exam=0`, ‏`sleep_time=01:00`, מבחן ב-09:00: יש בלוק אפשרי ב-00:00–01:00 של ליל המבחן; בלי שעה אין.
3. `test_cutoff_never_after_exam_start`: ‏`sleep_time=05:00`, מבחן ב-04:00 (מקרה קצה): החיתוך ב-04:00.
4. `test_simulation_in_exam_hour_window`: יום עם בוקר וערב, מבחן ב-09:00, סימולציה של 180: בבוקר; כשהבוקר קטן מ-180: בערב (כמו היום).
5. `test_day_fits_at_matches_day_fits_on_smallest`: ‏property: ‏`day_fits_at` עם האינדקס של `simulation_window` שווה ל-`day_fits`.
6. **property** (בקובץ החדש, עם `start_time` אקראי או `None` לכל מבחן): כל יום שעבר `day_fits` נארז במלואו; אין בלוק אחרי החיתוך; N4.

**קריטריוני קבלה:** כל `tests/planner/` עובר; ה-compare יוצא ב-0; ‏`ruff`, ‏`mypy` נקיים.

---

### Task 14: ה-API של שעת המבחן, ותזכורת הבוקר

**מודל למפתח: `sonnet`** — שדה בשתי סכמות, `load_board`, ועבודת Push חדשה שמעתיקה את התבנית של `closure_notifications.py`.

**תלות:** Tasks 12–13.

**מה ולמה:** הסטודנט מזין את השעה כשהוא מוסיף או עורך מבחן; היא נכנסת למתכנן; ובבוקר המבחן Archi שולח תזכורת (סעיף 5 פריט 5).

**קבצים:** `api/app/schemas/exams.py`, ‏`api/app/services/exams.py`, ‏`api/app/services/board.py`, ‏`api/app/services/blocks.py` ו-`moed_b.py` (בונים `Exam`), ‏`api/app/jobs/exam_day_notifications.py` (חדש), ‏`api/app/jobs/notifications.py` (קריאה מה-ticker, כמו לסגירה), ‏`api/app/domain/closure_text.py` (או `exam_day_text.py` חדש); בדיקות: `api/tests/api/test_exams.py`, ‏`api/tests/api/test_board.py`, ‏`api/tests/jobs/test_exam_day_notifications.py` (חדש), ‏`api/tests/test_closure_text.py`.

**מימוש:**
- `ExamCreate` ו-`ExamPatch`: ‏`start_time: dt.time | None` (דקות שלמות; שניות → ‏422). ‏`ExamOut` מחזיר אותו (`"HH:MM"`).
- `start_time` נכנס ל-`_UPDATABLE` ול-`_PLAN_FIELDS` של `exams.py`. שינוי של `exam_date` או של `start_time` מאפס גם את `exam_day_notified_at` (כמו `closure_notified_at` היום).
- `load_board` ושאר המקומות שבונים `Exam` מעבירים `start_time`.
- **התזכורת:** עבודה בתבנית של `send_closure_notifications`: מועמדים = מבחנים עם `start_time IS NOT NULL`, ‏`closure IS NULL`, ‏`exam_day_notified_at IS NULL`, ‏`deleted_at IS NULL`, ‏`exam_date` ±1 מהתאריך ב-UTC, ויש להם מנוי Push. בודקים בפייתון את החלון של Global Constraints (לפי `wake_time` של הפרופיל), תופסים ב-UPDATE אחד, שולחים. ‏`url` ‏`/today`, ‏`tag` ‏`exam-day:<id>`, ‏TTL עד `start_at`.
- **הטקסט:** כותרת `<exam> starts at 09:00.` (שם עד 80 תווים, כמו בסגירה), וגוף אחד קצר בקול של Archi. הנוסח הסופי נקבע במשימה 15 (`fable`); כאן נכתב placeholder באותו מבנה: `I'll be here when you're back.`

**בדיקות לכתיבה קודם:**
1. יצירה ועריכה עם `start_time`; ‏`"09:00:30"` → ‏422; שינוי השעה מחזיר `plan_affected`.
2. `load_board` מעביר את השעה ל-`Exam`.
3. תזכורת: ‏`wake_time=07:00`, מבחן ב-09:00 → נשלחת מ-07:00; מבחן ב-14:00 → מ-12:00; מבחן ב-06:00 עם `wake_time=07:00` → מ-04:00; אחרי `start_at` לא נשלחת; פעמיים באותו חלון → פעם אחת; שינוי שעה מאפס.
4. מבחן בלי שעה: אין תזכורת.

**קריטריוני קבלה:** הבדיקות עוברות; ‏`ruff`, ‏`mypy` נקיים; ‏`NotificationTicker` קורא לעבודה החדשה אחרי הסגירה.

---

### Task 15: הממשק של שעת המבחן

**מודל למפתח: `fable`** — שדה חדש בטופס המבחן, בקול של Archi, ונוסח התזכורת.

**תלות:** Task 14.

**מה ולמה:** השעה נשאלת כשמוסיפים מבחן, והיא רשות (סעיף 5 פריט 5).

**קבצים:** `web/src/exam/ExamFields.tsx`, ‏`web/src/exam/examForm.ts`, ‏`web/src/exam/ExamHeader.tsx`, ‏`web/src/exam/types.ts`, וכל טופס אחר שיוצר מבחן (באונבורדינג: מוצאים עם `grep -rln "exam_date" web/src --include=*.tsx`); ‏`web/src/i18n/en.ts`; ‏`api/app/domain/closure_text.py` (או הקובץ של Task 14: הנוסח הסופי); בדיקות: הבדיקות של הטפסים והכותרת, ‏`en.test.ts`, ‏`test_closure_text.py`.

**מה בונים:**
- בטופס, אחרי התאריך: שדה שעה אופציונלי (רכיב השעה הקיים של הטפסים, כמו ב-`CommitmentSheet`), עם שאלה של Archi ("What time does it start?") ורמז שאפשר להשאיר ריק ("Leave it empty if you don't know yet. I'll ask about the exam at 19:00 that day.").
- בכותרת המבחן: ‏`16 December 2026, 09:00` כשיש שעה.
- נוסח התזכורת בבוקר המבחן, בקול של `archi-voice.md` (רגוע, בלי לחץ, בלי סימני קריאה).

**בדיקות לכתיבה קודם:** הטופס שולח `start_time: "09:00"` ו-`null` כשריק; הכותרת מציגה את השעה; ‏axe נקי; ‏`en.test.ts`.

**קריטריוני קבלה:** כל הבדיקות של `web/` ו-`api/` ירוקות.

---

### Task 16: צילומים ומסמכים של שלב ב'

**מודל למפתח: `sonnet`** — scenes ועדכון מסמכים במקומות שהתוכנית מונה.

**תלות:** Tasks 12–15.

**קבצים:** `web/shots/scenes.ts` (‏`exam-form-start-time`, ‏`exam-header-start-time`); ‏`docs/spec/2026-10-19-studyflow-v2-design.md` (שורות 776, 827, 837, 869: הכלל ממומש, בלי "עד S48"; פרק המתכנן: החיתוך עם שעה והסימולציה בחלון של השעה; תזכורת הבוקר בפרק ההתראות); ‏`docs/design/design-language.md` (שורה 732); ‏`docs/ops/production.md` (מיגרציה `0022`); ‏`docs/spec/2026-11-26-plan-quality-implementation.md` (סעיף 5 פריט 5).

**קריטריוני קבלה:** ‏`npm run shots -- --filter start-time` בלי שגיאה; ‏`npm test` ירוק; אין במסמכים "עד S48" שכבר לא נכון.

---

# שלב ג': בלוקים קצרים

### Task 17: ‏`max_block_minutes` בחוזה של הקיבולת

**מודל למפתח: `opus`** — המסמך אומר במפורש: זה משנה את החוזה בין `day_fits` לאריזה, ובדיקות ה-property חייבות לכסות את זה.

**תלות:** שלב ב' מוזג.

**מה ולמה:** סטודנט עם הפרעת קשב צריך בלוקים קצרים. כל פריט שאינו סימולציה מתחלק לחלקים של עד `max_block_minutes`, עם הפסקה של 10 דקות. יותר בלוקים = יותר הפסקות, ולכן הנוסחה ב-`capacity.py` צריכה לספור את החלקים, אחרת יום ש-`day_fits` קיבל לא ייארז.

**לפני שנוגעים בקוד:** ‏`placement_dump` ל-`.superpowers/s48/c-before.pickle`.

**קבצים:** `api/app/domain/planner/model.py` (`Profile.max_block_minutes: int | None = None`, ‏∈ {None, 25, 45}), ‏`capacity.py`, ‏`pack.py`, ‏`assign.py` (כל קריאה ל-`day_fits`, ‏`room`, ‏`planning_capacity`), ‏`stability.py`; בדיקות: `api/tests/planner/test_short_blocks.py` (חדש), ‏`api/tests/planner/test_capacity.py`, ‏`api/tests/planner/strategies.py`.

**מימוש (הכיוון; הפרטים למפתח, בתנאי שהבדיקות עוברות):**
- `capacity.py`: כל פונקציה מקבלת `max_block: int | None = None`. פריט של `m` דקות נספר כ-`ceil(m / max_block)` בלוקים: ההפסקות ב-`_slack` נספרות לכל בלוק. ‏`WINDOW_EDGE_RESERVE_MINUTES` נבדק מחדש: עם חלקים של עד 45 דקות, פריט לא מתחלק בסוף חלון, ולכן הזמן שלא מנוצל הוא עד `max_block - 1 + BREAK_MINUTES`; ה-docstring מסביר למה 70 עדיין מספיק (או משנה, עם הוכחה בבדיקה).
- `pack.py`: הפריט מתחלק לחלקים שווים ככל האפשר, כל אחד ≤ `max_block`; ההפסקה ביניהם `BREAK_MINUTES`; כלל ההפסקה הארוכה (`_Walk`) סופר את החלקים.
- `stability.valid_blocks`: בלוק מועמד ארוך מ-`max_block` (ולא סימולציה) אינו תקף, כדי שהפעלת ההגדרה תפרק אותו ב-replan הבא.
- בלי `max_block`: הכול כמו היום.

**בדיקות לכתיבה קודם:**
1. `test_no_max_block_is_today`: ‏compare מול `c-before.pickle` יוצא ב-0.
2. `test_ninety_minutes_become_two_45s`: פריט של 90 עם `max_block=45` → שני בלוקים של 45 והפסקה של 10.
3. `test_simulation_never_splits`: סימולציה של 180 עם `max_block=25` → בלוק אחד.
4. `test_day_fits_counts_parts`: חלון של 120, שני פריטים של 50 עם `max_block=25`: ‏`day_fits` מחזיר `False` (4 בלוקים ו-3 הפסקות), ובלי `max_block` `True`.
5. `test_turning_it_on_repacks`: לוח עם בלוקים של 60, ‏`replan` עם `max_block=25`: הבלוקים הארוכים מוחלפים, ושום משימה לא נעלמת.
6. **property** (חובה, המסמך סעיף 5 פריט 11): עם `max_block_minutes` ∈ {None, ‏25, ‏45}: כל יום ש-`day_fits` קיבל נארז במלואו (`pack_day` לא זורק); אין בלוק שאינו סימולציה ארוך מ-`max_block`; כל האינווריאנטים הקיימים; N4.

**קריטריוני קבלה:** כל `tests/planner/` עובר; ה-compare יוצא ב-0; ‏`ruff`, ‏`mypy` נקיים.

---

### Task 18: המסד, השירות והמאגר של בלוקים קצרים

**מודל למפתח: `sonnet`** — מיגרציה ושדה בפרופיל בתבנית של Task 6, והפעלה של שדה שכבר קיים במאגר.

**תלות:** Task 17. **לפי החלטה 3 של אייל.**

**קבצים:** `api/migrations/versions/0023_short_blocks.py` (חדש); ‏`api/app/services/profiles.py`; הסכמה של `/me`; ‏`api/eval/bank/boards.py` (הפרופיל `adhd`, ‏`gap: "max_block_minutes"`, ‏`gap_value: 25`, מקבל את השדה בפועל); ‏`api/eval/s48-<date>.md` (סעיף שלב ג'); בדיקות: `api/tests/db/test_short_blocks_schema.py` (חדש), ‏`api/tests/api/test_me.py`, ‏`api/tests/eval_bank/`.

**המיגרציה `0023` (`down_revision = "0022"`):**
```sql
ALTER TABLE app.profiles
  ADD COLUMN max_block_minutes smallint NULL
    CONSTRAINT profiles_max_block_minutes_check CHECK (max_block_minutes IN (25, 45));
```
ואם אייל בוחר (ב) בהחלטה 3, גם:
```sql
ALTER TABLE app.profiles
  ADD COLUMN exam_extra_time_percent smallint NOT NULL DEFAULT 0
    CONSTRAINT profiles_exam_extra_time_percent_check CHECK (exam_extra_time_percent IN (0, 25, 50));
```
שני השדות נכנסים ל-`UPDATABLE_COLUMNS`; ‏`max_block_minutes` גם ל-`PLAN_FIELDS`.

**המאגר:** ‏`uv run python eval/bank_eval.py planner --compare eval/s48-<date-of-stage-A>.json`; הסף של שלב ג' ("איך מודדים שהצלחנו"). השורה של `adhd` נכנסת לדוח.

**קריטריוני קבלה:** הבדיקות עוברות; הסף של שלב ג' מתקיים ומתועד.

---

### Task 19: ההגדרות, הצילומים והמסמכים של שלב ג'

**מודל למפתח: `fable`** — שורת הגדרה חדשה בקול של Archi.

**תלות:** Task 18.

**קבצים:** `web/src/settings/PreferencesForm.tsx`, ‏`web/src/settings/api.ts`, ‏`web/src/i18n/en.ts`, ‏`web/shots/scenes.ts` (‏`settings-short-blocks`); ‏`docs/spec/2026-10-19-studyflow-v2-design.md` (פרק המתכנן: החוזה עם החלקים), ‏`docs/ops/production.md` (‏`0023`), ‏`docs/spec/2026-11-26-plan-quality-implementation.md` (סעיף 5 פריט 9); בדיקות: `SettingsPage.test.tsx`, ‏`en.test.ts`.

**מה בונים:** שורה ב-Study preferences: שאלה של Archi (למשל "How long can you focus in one go?"), שלוש בחירות: `As long as it takes` / `45 min` / `25 min`, עם משפט קצר שמסביר שבלוק ארוך יתחלק עם הפסקה של 10 דקות. שמירה = PATCH ‏`/me` והצעת replan. ‏(תוספת זמן: רק לפי החלטה 3 (ב), באותה תבנית: `None` / `25%` / `50%`, עם משפט שאומר מה זה משנה בפועל.)

**קריטריוני קבלה:** הבדיקות של `web/` ירוקות; ‏axe נקי; ‏`npm run shots -- --filter short-blocks` בלי שגיאה.

---

# שלב ד': שבת, חגים ורמדאן

> כל השלב תלוי בהחלטה 4 של אייל. עם (ב), משימות 20–23 בונות רק את `shabbat_holidays`, בלי `RAMADAN` ובלי `day_caps` (משימה 21 יוצאת). עם (ג), השלב כולו יוצא ל-scope נפרד.

### Task 20: הדומיין: ערים, שקיעה, חגים ורמדאן

**מודל למפתח: `opus`** — חישוב אסטרונומי ולוחות שנה, שטעות בהם היא בלוק בשבת אצל מי שביקש שלא.

**תלות:** שלב ג' מוזג.

**קבצים:** `api/app/domain/observance.py` (חדש); ‏`api/tests/test_observance_domain.py` (חדש).

**מה בונים:**
- `class Observance(StrEnum)`: ‏`NONE`, ‏`SHABBAT_HOLIDAYS`, ‏`RAMADAN`. ‏`CITIES: Final[Mapping[str, City]]` עם `lat`, ‏`lon`, ‏`candle_minutes` (Global Constraints).
- `sun_times(day: dt.date, city: City, tz: ZoneInfo) -> tuple[dt.datetime, dt.datetime]`: השקיעה (zenith 90.833°) וצאת הכוכבים (zenith 98.5°), בנוסחה של NOAA, ב-UTC.
- `JEWISH_HOLY_DAYS: Final[Mapping[int, tuple[dt.date, ...]]]`: לכל שנה 2026–2030 הימים שאסור בהם בעבודה בארץ: ראש השנה (יומיים), יום כיפור, סוכות (יום א'), שמיני עצרת, פסח (יום א' ויום ז'), שבועות. מקור: לוח שנה מפורסם (למשל hebcal.com), שהמפתח רושם בהערה ליד הטבלה.
- `RAMADAN: Final[Mapping[int, tuple[dt.date, dt.date]]]`: היום הראשון והאחרון, 2027–2030, לפי לוח מפורסם (Umm al-Qura), עם הערה שהתאריך בפועל יכול לזוז ביום לפי ראיית הירח.
- `observance_busy(observance, city, first, last, tz) -> tuple[Interval, ...]`: לשבת ולחג: מ-`sunset - candle_minutes` בערב שלפני ועד צאת הכוכבים ביום עצמו (ערב שבת שהוא גם ערב חג מתאחד לרצף אחד). לרמדאן (לפי החלטה 4 (א)): ‏`sunset - 30 min` עד `sunset + 60 min` בכל יום של החודש.
- `day_caps(observance, daily, first, last) -> Mapping[dt.date, int]`: לרמדאן `daily * RAMADAN_DAY_PERCENT // 100` בכל יום בחודש; אחרת `{}`.

**בדיקות לכתיבה קודם:** השקיעה בירושלים ב-21.6.2026 ובחיפה ב-21.12.2026 בטווח של ±2 דקות מערך מפורסם שהמפתח רושם בבדיקה; ערב ראש השנה 2026 (11.9.2026) נותן אינטרוול אחד מכניסה עד צאת יום ב'; שבת רגילה בתל אביב מתחילה 20 דקות לפני השקיעה; ‏`RAMADAN[2027]` מתחיל ב-7 או ב-8 בפברואר 2027; ‏`none` מחזיר `()`; שנה מחוץ לטבלה זורקת `ValueError` עם הודעה ברורה (כדי שלא ייווצר לוח שקט בלי חגים ב-2031; בדיקה שמזכירה לעדכן את הטבלה עד 2030).

**קריטריוני קבלה:** הבדיקות עוברות בלי רשת; ‏`ruff`, ‏`mypy` נקיים.

---

### Task 21: המתכנן: תקרה יומית לפי תאריך (`day_caps`)

**מודל למפתח: `opus`** — מושג חדש בתקציב היומי, שנוגע ב-assign, בתקציב של הניתוח וביציבות.

**תלות:** Task 20.

**לפני שנוגעים בקוד:** ‏`placement_dump` ל-`.superpowers/s48/d-before.pickle`.

**קבצים:** `api/app/domain/planner/model.py` (`Profile.day_caps: Mapping[dt.date, int] = MappingProxyType({})`, כל ערך 0–960), ‏`assign.py` (`_new_days`: ‏`limit` לפי `day_caps.get(date, daily)`; ‏`core_limit` של שלב א' לפי אותה תקרה), ‏`budget.py` (`exam_budgets`), ‏`stability.py` (`valid_blocks`: התקרה של היום), ‏`capacity.py` אם `planning_capacity` מקבל limit; בדיקות: `api/tests/planner/test_day_caps.py` (חדש).

**בדיקות לכתיבה קודם:** בלי תקרות → compare יוצא ב-0; יום עם תקרה של 90 מתוך 120 לא מקבל יותר מ-90 דקות; ‏`exam_budgets` סופר את התקרה; בלוק קיים ביום שהתקרה שלו ירדה מתחת לסך הבלוקים מתבטל ב-replan ומשובץ מחדש; property: אף יום לא עובר את התקרה, וכל האינווריאנטים (כולל N4).

**קריטריוני קבלה:** כל `tests/planner/` עובר; ה-compare יוצא ב-0; ‏`ruff`, ‏`mypy` נקיים.

---

### Task 22: המסד והשירות של שמירת מצוות

**מודל למפתח: `sonnet`** — מיגרציה, וחיבור של הדומיין ל-`planner_profile` ולתצוגת הזמן התפוס.

**תלות:** Tasks 20–21.

**קבצים:** `api/migrations/versions/0024_observance.py` (חדש); ‏`api/app/services/profiles.py`, ‏`api/app/services/availability.py` (`planner_profile`), ‏`api/app/services/plan_views.py` (`_busy_in_days`), הסכמות של `/me` ושל הזמן התפוס ב-`GET /plan`; ‏`api/eval/profiles.json` ו-`api/eval/bank/boards.py` (פרופיל חדש `observant`); בדיקות: `api/tests/db/test_observance_schema.py` (חדש), ‏`api/tests/api/test_me.py`, ‏`api/tests/api/test_plan_views.py`, ‏`api/tests/api/test_board.py`.

**המיגרציה `0024` (`down_revision = "0023"`):**
```sql
ALTER TABLE app.profiles
  ADD COLUMN observance text NOT NULL DEFAULT 'none'
    CONSTRAINT profiles_observance_check
    CHECK (observance IN ('none', 'shabbat_holidays', 'ramadan')),
  ADD COLUMN observance_city text NULL
    CONSTRAINT profiles_observance_city_check
    CHECK (observance_city IN ('jerusalem', 'tel_aviv', 'haifa', 'beer_sheva', 'nazareth', 'eilat')),
  ADD CONSTRAINT profiles_observance_needs_city
    CHECK (observance = 'none' OR observance_city IS NOT NULL);
```
שני השדות ב-`UPDATABLE_COLUMNS` וב-`PLAN_FIELDS`.

**השירות:** ‏`planner_profile` מוסיף את `observance_busy(...)` ל-`busy` (מ-`now - EVENT_LOOKBACK` ועד היום האחרון של המבחן האחרון), ואת `day_caps(...)`. ‏`_busy_in_days` מחזיר אותם עם `kind` חדש (`"observance"`) ותווית קוד (`shabbat`, ‏`holiday`, ‏`iftar`), כדי שהיומן יצייר אותם כזמן תפוס.

**המאגר:** פרופיל `observant` (`shabbat_holidays`, ‏`jerusalem`); ‏`bank_eval.py planner --compare` מול הדוח של שלב ג'; האינווריאנט של שלב ד' נבדק בקוד על כל הלוחות שלו ונכנס לדוח.

**קריטריוני קבלה:** הבדיקות עוברות; ‏`GET /plan` של משתמש עם `shabbat_holidays` לא מכיל בלוק בתוך אינטרוול של שבת; הדוח מעודכן.

---

### Task 23: הממשק, הצילומים והמסמכים של שלב ד'

**מודל למפתח: `fable`** — שאלה רגישה (דת ומנהג) בקול של Archi, ותווית ביומן.

**תלות:** Task 22.

**קבצים:** `web/src/settings/PreferencesForm.tsx`, ‏`web/src/settings/api.ts`, ‏`web/src/calendar/BusyBlock.tsx` (התווית של `observance`), ‏`web/src/i18n/en.ts`, ‏`web/shots/scenes.ts` (‏`settings-observance`, ‏`calendar-shabbat`); ‏`docs/spec/2026-10-19-studyflow-v2-design.md`, ‏`docs/ops/production.md` (‏`0024`), ‏`docs/spec/2026-11-26-plan-quality-implementation.md` (סעיף 5 פריט 8); בדיקות: `SettingsPage.test.tsx`, הבדיקה של `BusyBlock`, ‏`en.test.ts`.

**מה בונים:** שורה ב-Study preferences עם שאלה ניטרלית ומכבדת (למשל "Are there days you don't study?"), שלוש בחירות (`No`, ‏`Shabbat and holidays`, ‏`Ramadan`), ובחירת עיר מתוך הרשימה כשהבחירה אינה `No` (עם הסבר קצר: "I use your city for sunset times."). ביומן: הזמן התפוס עם תווית `Shabbat`, ‏`Holiday` או `Iftar`.

**קריטריוני קבלה:** הבדיקות של `web/` ירוקות; ‏axe נקי; ‏`npm run shots -- --filter observance` ו-`--filter shabbat` בלי שגיאה; המסמכים מעודכנים.
