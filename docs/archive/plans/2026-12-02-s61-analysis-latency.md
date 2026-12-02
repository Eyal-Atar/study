# S61: מדידת זמני הניתוח של החומרים

> **למפתח:** כל משימה עומדת בפני עצמה. עובדים לפי `superpowers:test-driven-development`: בדיקה שנכשלת, ואז קוד. כל הבדיקות רצות בלי רשת, בלי מפתח ובלי עלות.

## מטרה והרקע

אחרי האונבורדינג המשתמש מחכה כ-3:50 דקות עד שהתוכנית נבנית. אייל רוצה להחליט מה לשנות (ניתוח במקביל, הצגת המשימות הראשונות מתוך ה-stream, `effort` נמוך יותר, קיצור הפלט) **רק אחרי שמודדים**. ה-scope הזה בונה את כלי המדידה ולא משנה שום התנהגות של המוצר. ההרצה האמיתית (בתשלום, נשארו בחשבון כ-3$) תיעשה אחר כך על ידי המנהל, אחרי אישור של אייל.

### איך החלקים מתחברים

```
latency_eval.py (CLI)  ->  prepare() מ-analysis_eval.py  ->  AnthropicAnalysisClient(on_event=observer)
        |                                                         |
        |  run_analysis (הקוד האמיתי, בלי שינוי)  <---------------+
        v                                                  כל אירוע ב-stream
latency_metrics.py (חישובים טהורים)  <-- StreamObserver (latency_stream.py): שעון + מפרק JSON חלקי
        v
דוח: שורה למקרה על המסך, JSON מלא ב-eval/results/latency/, markdown לאייל
```

מה שעובר על הקו: ה-observer מקבל את האירועים מתוך `complete()` האמיתי ורושם זמנים. ה-JSON החלקי שבתוך ה-observer מזהה מתי אובייקט משימה נסגר. אחרי שהקריאה נגמרת, `latency_metrics` משווה את המשימות המוקדמות מה-stream לפלט הסופי ומחשב את חלקם של השדות.

## החלטות (ולמה)

1. **צופה אופציונלי ב-`AnthropicAnalysisClient`, פרמטר `on_event` ב-constructor, ברירת מחדל `None`.** הסיבה: המדידה חייבת לרוץ על אותו מסלול קוד שהמשתמש עובר (`run_analysis` -> `complete` -> `messages.stream`), ולא על עותק שלו שיכול להתרחק מהאמת. ה-Protocol של `AnalysisClient` ו-`run_analysis` לא משתנים, והייצור (`from_settings`, `for_timetable`) לא מעביר צופה, כך שההתנהגות שלו זהה. נבחנה חלופה (מחלקה בת ב-eval שדורסת את `complete`): היא משכפלת את בניית הבקשה ואת מיפוי השגיאות, ולכן נדחתה. פרמטר ב-constructor ולא ב-`complete`: ככה ה-Protocol לא משתנה.
2. **פירוק ה-JSON החלקי הוא קוד של ה-eval בלבד** (`api/eval/latency_stream.py`), עם בדיקות יחידה על stream מזויף. הסיבה: זה כלי מדידה; אם נחליט להציג משימות מה-stream במוצר, זו תהיה החלטה נפרדת עם דרישות משלה.
3. **כלי חדש בקובץ משלו `api/eval/latency_eval.py`** שמייבא `prepare`, `load_settings`, `Prepared`, `cost_usd`, `usage_usd`, `SAFETY` מ-`analysis_eval.py`. הסיבה: ה-eval הקיים נשאר כמו שהוא (הוא משמש ל-S11 ול-S46 ולא נוגעים בו), ובנוסף לכלי החדש יש מצבים (parallel, כמה רמות effort) שלא שייכים לשם.
4. **אין וריאנט בתשלום של "בלי reason".** מהריצות השמורות reason הוא כ-10% מהתווים ו-evidence כ-8%, ולכן מספיק לחשב את החלק שלהם (משימה 3), בלי רשת.
5. **אין מדידה של "ניתוח בלי תקציב".** זו שאלת איכות ששייכת ל-S59.
6. **ה-JSON המלא נכתב ל-`api/eval/results/latency/` ולא ל-`api/eval/results/` עצמה.** הסיבה: `plan_eval.py` ו-`eval/bank/tasklists.py` קוראים `results/*.json` (לא רקורסיבי) ומצפים למבנה של `analysis_eval.py`. קובץ בפורמט אחר ישבור אותם. התיקייה מוגנת ב-git כי `api/eval/results/` כבר ב-`.gitignore`.
7. **ספירת 429 באמצעות `http_client` של הלקוח** (פרמטר שכבר קיים ב-constructor), עם `event_hooks` על התגובה. הסיבה: ה-SDK מנסה שוב 429 בשקט ולכן `AiError` לא מראה אותם; hook מונה כל תגובה 429, כולל אלה שנבלעו, בלי שינוי נוסף בייצור.
8. **ברירת מחדל: מודל אחד, `claude-sonnet-5-5`** (המודל שבייצור), ולא כל המודלים שב-`models.json`. הסיבה: התקציב צר, והשאלה היא על המסלול שבייצור.

## Global Constraints

- פקודות רצות מתוך `api/`. השער של ה-scope: `uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy` עוברים, והרצה בלי `--run` מדפיסה הערכת עלות לכל המקרים. ההרצה בלי `--run` צריכה את `eval/materials/`, שמקומית בלבד: ב-worktree היא ריקה חוץ מ-README. לכן משתמשים ב-`--materials-dir /Users/eyalatar/studyflow/api/eval/materials` (ראו משימה 4). המקרים `image_page`, `prompt_injection` ו-`no_materials` לא צריכים קבצים.
- **אסור לגעת:** `api/app/domain/planner*`, `api/app/services/replans.py` וסביבם (S47), וקבצי הייצור של S21. הקבצים של ה-scope הזה בלבד: `api/eval/latency_stream.py`, `api/eval/latency_metrics.py`, `api/eval/latency_eval.py`, `api/app/ai/client.py` (תוספת `on_event` בלבד), `api/tests/ai/test_client.py`, `api/tests/eval_latency/`, `CLAUDE.md`, `api/eval/README.md`. אסור לשנות את `api/eval/analysis_eval.py`, את `app/services/analysis.py`, את `app/ai/schema.py` ואת ה-Protocol `AnalysisClient`.
- **בדיקות אוטומטיות בלי רשת, בלי מפתח, בלי עלות.** אף בדיקה לא קוראת `load_settings()` בלי `_env_file` מפורש, ואף בדיקה לא פונה ל-`api.anthropic.com`. לקוח אמיתי בבדיקה רק מעל `httpx2.MockTransport` (כמו ב-`tests/ai/test_client.py`).
- **פלט על המסך: מספרים וקודים בלבד.** בלי כותרות משימות, בלי שמות נושאים, בלי טקסט מהחומר, בלי הפרומפט ובלי תשובת המודל. כותרות מותרות רק בקובץ ה-JSON המלא.
- **שעון מונוטוני:** `time.perf_counter()` (מוזרק בבדיקות). כל הזמנים בשניות, מרגע `observer.start()`, שנקרא מיד לפני `run_analysis`.
- **תקרת עלות:** `--max-usd`, ברירת מחדל `1.0`. מקדם הביטחון הוא `SAFETY = 2.2` מ-`analysis_eval.py`. בלי מצב parallel: מדלגים על מקרה ש-`spent + estimate * SAFETY > max_usd` (כמו ב-`analysis_eval.py`). ב-parallel: בודקים לפני שמתחילים, ואם `sum(estimates) * SAFETY > max_usd` לא מריצים כלום ויוצאים עם קוד 2. ההערכה מוכפלת במספר רמות ה-effort.
- ערכים ברירת מחדל של הכלי: `--efforts medium` (ברירת המחדל של `Settings.ai_analysis_effort`), `--stable-n 5`, `--first-days-minutes 240`, `--models claude-sonnet-5-5`. הערכים החוקיים של effort: `low`, `medium`, `high`, `xhigh`, `max` (כמו `Settings.ai_analysis_effort`).
- קוד בייצור: `AnthropicAnalysisClient.__init__` מקבל `on_event: Callable[[Any], None] | None = None`; `from_settings` ו-`for_timetable` לא משתנים. אין לוג של תוכן אירוע.
- אפס אימוג׳י. מסמכים ב-README בעברית עם מונחים טכניים באנגלית; קוד, שמות והערות בקוד באנגלית (כמו ב-`analysis_eval.py`).
- commit לכל משימה, בעברית עם מונחים טכניים באנגלית; מוסיפים קבצים לפי שם.

## סדר ותלויות

הסדר רציף, בלי קבצים משותפים בין משימות, אז אין התנגשויות: 1 -> 2 -> 3 -> 4 -> 5. משימה 2 ו-3 לא תלויות זו בזו (אפשר להחליף ביניהן), משימה 4 תלויה ב-1, 2 ו-3, משימה 5 תלויה בכולן.

---

### Task 1: צופה אופציונלי ב-`AnthropicAnalysisClient`

**מודל למפתח: `sonnet`** (שינוי קטן בקוד ייצור, אבל צריך להבין את אירועי ה-stream של ה-SDK ולבדוק אותם מעל `MockTransport`).

**מה ולמה:** הכלי חייב לראות כל אירוע ב-stream בלי לשכפל את הקריאה. מוסיפים ל-constructor את `on_event`, והלולאה ב-`complete()` קוראת לו על כל אירוע, לפני `keepalive`.

**קבצים:** `api/app/ai/client.py`, `api/tests/ai/test_client.py` (תוספת בדיקות בלבד).

**בדיקות לכתיבה קודם** (ב-`tests/ai/test_client.py`, עם `_client`, `_sse` ו-`MockTransport` שכבר שם; `_client` יקבל פרמטר אופציונלי `on_event`):
1. `test_on_event_sees_every_stream_event_in_order`: `_client(transport, on_event=events.append)` ו-`_call`. מצפים שסדרי `event.type` ברשימה הם בדיוק `message_start`, `content_block_start`, `content_block_delta`, `content_block_stop`, `message_delta`, `message_stop`, ושה-`content_block_delta` נושא `delta.type == "text_delta"` ו-`delta.text == '{"a":"b"}'`. **לפני הכתיבה של הקוד, מדפיסים את הסדר שהלולאה באמת מקבלת:** ה-SDK מוסיף לסדרה גם אירועי נוחות (`text`, `content_block_stop` עשיר) ולכן הבדיקה צריכה לקבע את מה שבאמת מגיע, כי ה-observer של משימה 2 יסתמך רק על אירועי ה-`content_block_*` הגולמיים (`content_block_start`, `content_block_delta`) ולא על `text` (שיגרום לספירה כפולה). אם ה-SDK מחזיר גם אירוע `text`, הבדיקה מקבעת את זה ומוסיפה הערה מסבירה בקוד של הבדיקה.
2. `test_on_event_default_none_changes_nothing`: ללא `on_event` התשובה זהה לבדיקה הקיימת (`test_reply_carries_text_usage_and_stop_reason` ממשיכה לעבור בלי שינוי).
3. `test_on_event_runs_before_keepalive`: שניהם מועברים (`keepalive` כשהיא מוסיפה `"k"` לרשימה משותפת, ו-`on_event` מוסיף `"e"`) -> הרשימה היא `["e", "k", "e", "k", ...]`.
4. `test_on_event_error_surfaces_like_any_error`: `on_event` שזורק `RuntimeError` מפיל את `complete()` ב-`RuntimeError` (לא ממירים ל-`AiError`: זה באג בכלי המדידה ולא כשל של API, וכך הוא לא נבלע).
5. `test_from_settings_has_no_observer`: `AnthropicAnalysisClient.from_settings(settings)` ו-`for_timetable(settings)` נבנים עם `_on_event is None`.

**מימוש:**
- `__init__` מקבל `on_event: Callable[[Any], None] | None = None` אחרי `max_retries`, ושומר `self._on_event`.
- בלולאה: `for event in stream:` קודם `if self._on_event is not None: self._on_event(event)`, אחר כך ה-`keepalive` הקיים. שום דבר אחר לא משתנה. `__repr__` לא משתנה.
- הערה קצרה (באנגלית) מעל הפרמטר: "eval only: sees every stream event; production passes none".

**קריטריוני קבלה:** חמש הבדיקות עוברות; כל הבדיקות הקיימות ב-`tests/ai/` עוברות בלי שינוי; `uv run mypy` ו-`ruff` נקיים; ה-diff של `client.py` הוא תוספת של פחות מ-10 שורות. פקודה: `uv run pytest tests/ai/test_client.py -q`.

---

### Task 2: מפרק JSON חלקי ו-`StreamObserver` (זמנים לפי אירועים)

**מודל למפתח: `opus`** (מכונת מצבים עדינה: מחרוזות, escape, רמות עומק, ומעבר בין ניסיונות; טעות שקטה תשבש את כל המספרים).

**מה ולמה:** כדי לדעת אחרי כמה שניות כל משימה "נסגרה" ב-stream, צריך לפרק את הטקסט שמגיע בחלקים. הפלט הוא `{"topics": [...], "tasks": [...], "gaps": [...]}` בסדר הזה (`app/ai/schema.py`), ולכן משימה נסגרת כשאובייקט ברמת עומק 3 בתוך המערך `tasks` נסגר.

**קובץ חדש:** `api/eval/latency_stream.py`. **בדיקות:** `api/tests/eval_latency/__init__.py` (ריק) ו-`api/tests/eval_latency/test_stream.py`. (הבדיקות מייבאות `from eval.latency_stream import ...`, כמו ש-`tests/eval_bank` מייבא `eval.bank`.)

**API:**
```python
class ObjectScanner:
    """Feed text in arbitrary chunks; returns the (key, obj) of each depth-3 object that closed."""
    def feed(self, chunk: str) -> list[tuple[str, dict[str, Any]]]: ...
    # key is the top-level array the object sits in: "topics", "tasks" or "gaps"

@dataclass
class TaskClosed:        # one task whose full object arrived
    t: float             # seconds from observer.start()
    title: str; kind: str; minutes: int
    cumulative_minutes: int

@dataclass
class AttemptTimeline:
    t_first_event: float | None
    t_text_start: float | None     # first text_delta; equals the end of thinking, or the first event after it
    t_end: float | None            # message_stop
    thinking_seen: bool
    topics_closed: int
    tasks: list[TaskClosed]        # tasks only, in stream order

class StreamObserver:
    def __init__(self, clock: Callable[[], float] = time.perf_counter) -> None: ...
    def start(self) -> None: ...            # sets t0 and clears every timeline
    def __call__(self, event: Any) -> None: ...   # the on_event callback
    attempts: list[AttemptTimeline]
```

**התנהגות (מדויקת):**
- `ObjectScanner` עובר תו אחר תו, עם מצב שנשמר בין קריאות `feed`: `in_string`, `escaped`, עומק סוגריים `{`/`[` (מחוץ למחרוזות בלבד), המפתח הנוכחי ברמת עומק 1 (המחרוזת האחרונה שנסגרה ברמה 1 לפני `:`), ובאפר של התווים מפתיחת האובייקט ברמה 3 עד סגירתו. כשהאובייקט נסגר, `json.loads` על הבאפר; אובייקט שנכשל בפירוק (לא אמור לקרות) נזרק בשקט ולא נספר. מחרוזות עם `\"`, `\\`, `{` ו-`}` בתוכן, תווי עברית ו-`א` חייבים לעבוד, גם כשה-chunk נחתך באמצע escape (`\` בסוף chunk) או באמצע תו.
- `StreamObserver.__call__` מסתמך **רק** על `event.type` הגולמיים (אותם שאומת בבדיקה 1 במשימה 1): `message_start` פותח `AttemptTimeline` חדש (כך מזהים ניסיון שני) ו-scanner חדש; האירוע הראשון מכל סוג בניסיון קובע `t_first_event` (גם אם הוא לא `message_start`, אירוע שמגיע לפני `message_start` נרשם ל-timeline זמני שנקשר לניסיון הראשון); `content_block_start` עם `content_block.type == "thinking"` קובע `thinking_seen`; `content_block_delta` עם `delta.type == "text_delta"` מזין את ה-scanner, ובפעם הראשונה קובע `t_text_start`; `message_stop` קובע `t_end`. אירועים מסוגים אחרים (`text`, `thinking`, `ping`, `signature_delta`, `thinking_delta`) מתעלמים, כדי שלא יהיה ספירה כפולה.
- כל `TaskClosed` נרשם עם `t = clock() - t0` של רגע העיבוד של ה-chunk שסגר אותו. אם chunk אחד סוגר כמה משימות, כולן מקבלות אותו `t` (זו הרזולוציה של ה-stream, ומציינים אותה ב-docstring).
- `cumulative_minutes` = סכום ה-`minutes` של המשימות שנסגרו עד ועד בכלל המשימה הזו, באותו ניסיון.
- שדות חסרים באובייקט משימה (לא אמור לקרות) -> `kind=""`, `minutes=0`, `title=""`.

**בדיקות לכתיבה קודם:**
1. `ObjectScanner` על JSON מלא תקין של שני נושאים, שלוש משימות ושני פערים, ב-chunk אחד: מחזיר את כל האובייקטים בסדר, עם המפתחות `topics`/`tasks`/`gaps`.
2. אותו JSON נחתך בכל מיקום אפשרי (לולאה `for cut in range(len(text))`, שני chunks) וגם תו-תו: התוצאה זהה לבדיקה 1.
3. מחרוזת עם `}` ו-`{` ו-`"` מוברח (`\"`) ו-`\\` בסוף מחרוזת, ועם עברית: האובייקט נסגר פעם אחת בלבד, במקום הנכון.
4. מערך `depends_on: null` ושדות `null` לא מבלבלים; `topic_key: null` בתוך משימה לא נספר כאובייקט.
5. `StreamObserver` עם שעון מזויף (רשימת ערכים), ואירועים כ-`types.SimpleNamespace` (`type`, `content_block`, `delta`): thinking ואז טקסט -> `thinking_seen=True`, `t_first_event < t_text_start < t_end`, והמשימה הראשונה נרשמת ב-`t` של ה-delta שסגר אותה.
6. בלי thinking בכלל: `thinking_seen=False` ו-`t_text_start` נקבע מה-delta הראשון.
7. שני `message_start` (ניסיון שני): `len(attempts) == 2`, וה-`cumulative_minutes` מתחיל מחדש בניסיון השני.
8. אירוע `text` (אירוע נוחות של ה-SDK) ו-`thinking_delta` לא משנים כלום.
9. `start()` בפעם שנייה מאפס את הכול.
10. **מבחן אינטגרציה על לקוח אמיתי מעל MockTransport:** `AnthropicAnalysisClient(..., on_event=observer)` ו-SSE שבנוי מ-`_event` (אפשר להעתיק את ה-helper מ-`tests/ai/test_client.py` לקובץ הבדיקה של eval): טקסט JSON של שלוש משימות שנשלח ב-3 `text_delta` שנחתכים באמצע משימה -> שלוש משימות נסגרו, בסדר, עם `cumulative_minutes` נכון.

**קריטריוני קבלה:** כל הבדיקות עוברות; `ruff`/`mypy` נקיים (גם על `eval/`: ודאו ש-`mypy` מכסה אותו, ואם לא, מריצים עליו ידנית `uv run mypy eval/latency_stream.py` ומתקנים). פקודה: `uv run pytest tests/eval_latency/test_stream.py -q`.

---

### Task 3: חישובי מדד טהורים ופקודת `analyze` בלי רשת

**מודל למפתח: `sonnet`** (פונקציות טהורות עם הגדרות מפורשות; דורש זהירות אבל לא שיקול דעת עדין).

**מה ולמה:** שני מדדים נגזרים מנתונים ולא מרשת: היציבות של המשימות המוקדמות, וחלקו של כל שדה בפלט. הם נפרדים מה-CLI כדי שאפשר יהיה לבדוק אותם ולהריץ אותם על ריצות שמורות.

**קובץ חדש:** `api/eval/latency_metrics.py`. **בדיקות:** `api/tests/eval_latency/test_metrics.py`.

**פונקציות:**
```python
def early_stability(streamed: Sequence[Mapping[str, Any]], final: Sequence[Mapping[str, Any]], n: int = 5) -> dict[str, int] | None
```
- `streamed`: משימות הניסיון הראשון בסדר ה-stream (כל אחת עם `title`, `kind`, `minutes`); `final`: `tasks` של הפלט הסופי (אחרי trim ואחרי ניסיון שני). מושווים `n` הראשונות (או כמה שיש, אם פחות). זהות משימה: הזוג-שלשה `(title, kind, minutes)`. ההשוואה כ-multiset (`collections.Counter`): משימה שמופיעה פעמיים ב-stream נספרת פעמיים רק אם היא פעמיים בסופי.
- מחזיר `{"compared": k, "kept": m}` או `None` אם `final` ריק/הכשל (הקורא מעביר `None` ל-`final` במקרה כשל; ואז מחזיר `None`).

```python
def field_shares(output: Mapping[str, Any]) -> dict[str, float]
```
- `output`: `{"topics": [...], "tasks": [...], "gaps": [...]}` (כמו ב-`results/*.json`: רק המפתחות הללו נלקחים).
- `total` = `len(json.dumps({"topics":..., "tasks":..., "gaps":...}, ensure_ascii=False, separators=(",", ":")))`. `reason` = סכום על כל משימה של `len(json.dumps("reason")) + 1 + len(json.dumps(task["reason"], ensure_ascii=False))` (מפתח, נקודתיים וערך); `evidence` = אותו דבר על כל נושא; `gaps` = `len(json.dumps(gaps, ...))`; `other = total - reason - evidence - gaps`. מחזיר שברים (`0..1`) עם המפתחות `reason`, `evidence`, `gaps`, `other`, שסכומם 1 (עד טעות עיגול), ו-`chars` = `total`. הערה בדוקסטרינג: תווים הם קירוב לטוקנים, לא טוקנים.

```python
def summarize(values: Sequence[float]) -> dict[str, float]   # median, mean, min, max (empty -> all 0.0)

def time_to_cumulative(tasks: Sequence[Mapping[str, Any]], minutes: int) -> float | None
```
- `time_to_cumulative`: ה-`t` של המשימה הראשונה שה-`cumulative_minutes` שלה `>= minutes`, או `None` אם לא הגיעו.

**פקודת `analyze`:** `uv run python eval/latency_eval.py analyze [--results-dir DIR] [--stable-n 5]` (המימוש של ה-CLI במשימה 4; כאן כותבים את הפונקציה `analyze_results(results_dir) -> list[dict]`, שקוראת כל `*.json` בתיקייה (לא רקורסיבי) במבנה `{"model", "results": [{"case","ok","topics","tasks","gaps","usage","seconds","attempts"}]}` ומחזירה שורה לכל מקרה עם `ok` עם `field_shares`, ושורת סיכום מצטברת (ממוצע משוקלל לפי `chars`) לכל קובץ). מקרה עם `ok` שאינו `True` או `skipped` מדולג. קובץ שאינו במבנה הזה (אין `results`, או `results` שאינו רשימה) מדולג בשקט ולא נופל.

**בדיקות לכתיבה קודם:**
1. `early_stability`: זהה לגמרי -> `kept == compared == 5`; כותרת אחת שונה -> `kept == 4`; `minutes` שונה -> לא נספרת; משימה שהוסרה ב-trim -> לא נספרת; `final=None` -> `None`; `streamed` של 3 בלבד -> `compared == 3`; כפילות (אותה שלשה פעמיים ב-stream, פעם אחת בסופי) -> נספרת פעם אחת.
2. `field_shares` על דוגמה קטנה עם חישוב ידני (בונים את הציפייה בבדיקה מאותן נוסחאות על מחרוזות ידועות, עם עברית); הסכום 1.0; `topics`/`gaps` ריקים לא מפילים.
3. `time_to_cumulative`: גבולות (שווה בדיוק, חורג, לא מגיע).
4. `analyze_results` על תיקייה זמנית (`tmp_path`) עם קובץ במבנה `analysis_eval` (נבנה בבדיקה, עם `ok: False` ו-`skipped: True` בשורות אחרות) וקובץ זבל (`{"x": 1}`): שורה אחת בלבד, ללא קריסה.
5. **בדיקה על הנתונים האמיתיים, מדלגת אם אין** (`pytest.mark.skipif` על קיום `eval/results/*-claude-sonnet-5-5.json`): כל שורה מחזירה `reason` בין 0.03 ל-0.25 ו-`evidence` בין 0.02 ל-0.25. (תחום רחב בכוונה: זו בדיקת שפיות על "כ-10% ו-8%" מהריצות השמורות, לא פסיקה.) ב-worktree התיקייה ריקה, אז הבדיקה מדלגת שם.

**קריטריוני קבלה:** הבדיקות עוברות; `ruff`/`mypy` נקיים; הפונקציות טהורות (בלי קריאת קבצים חוץ מ-`analyze_results`). פקודה: `uv run pytest tests/eval_latency/test_metrics.py -q`.

---

### Task 4: `latency_eval.py`: הערכה, הרצה, parallel ודוחות

**מודל למפתח: `sonnet`** (הרכבה של חלקים קיימים לפי מפרט מפורט; הבדיקות משתמשות בלקוח מזויף, כך שאין הכרעות עדינות).

**מה ולמה:** ה-CLI שמחבר הכול. הוא מייבא את `prepare`, `load_settings`, `Prepared`, `cost_usd`, `usage_usd`, `SAFETY`, `RESULTS_DIR` ואת המודול `analysis_eval` עצמו (כדי לקבוע `analysis_eval.MATERIALS_DIR`) מ-`eval/analysis_eval.py`, ולא משנה אותו.

**קובץ חדש:** `api/eval/latency_eval.py`. **בדיקות:** `api/tests/eval_latency/test_cli.py`. (מייבא `from eval import latency_eval`; `eval/__init__.py` קיים.)

**דגלים:**
- בלי תת-פקודה: ההרצה (או ההערכה). עם תת-פקודה `analyze` (משימה 3): `--results-dir` (ברירת מחדל `eval/results`), `--stable-n` לא רלוונטי שם ולא מוגדר.
- `--models` (ברירת מחדל `claude-sonnet-5-5`), `--cases` (ברירת מחדל: כולם, מזהה לא מוכר -> קוד 2), `--efforts low,medium` (נבדק מול הרשימה החוקית; לא חוקי -> קוד 2), `--run`, `--parallel`, `--max-usd` (ברירת מחדל 1.0), `--stable-n` (5), `--first-days-minutes` (240), `--materials-dir` (ברירת מחדל `eval/materials`; נקבע ל-`analysis_eval.MATERIALS_DIR` לפני `prepare`), `--out-dir` (ברירת מחדל `eval/results/latency`).

**בלי `--run` (בלי רשת ובלי מפתח):** מדפיס את טבלת ההערכה (אפשר להשתמש ב-`analysis_eval.print_estimate`) ושורת סיכום: `latency estimate: cases=N efforts=E calls=N*E total_usd=X (with retry safety x2.2: Y) max_usd=Z`. ההערכה של קריאה אחת היא `Prepared.estimate_usd(price)`; הכפלה ב-E. לא קוראים מפתח.

**עם `--run`:** דורש `ANTHROPIC_API_KEY` ב-`api/.env` (כמו `analysis_eval.py`), אחרת קוד 2 לפני כל קריאה. בונה, לכל (מודל, effort, מקרה), `StreamObserver` משלו, מונה 429 משלו (`event_hooks={"response": [...]}` על `anthropic.DefaultHttpxClient`) ו-`AnthropicAnalysisClient(on_event=observer, http_client=..., effort=<effort>, max_retries=settings.ai_max_retries, max_tokens=settings.ai_analysis_max_tokens, timeout=settings.ai_timeout_seconds)`. מפעיל `observer.start()` ואז `run_analysis(client, item.request, materials=item.kinds, budget=item.budget)` כמו ב-`analysis_eval.run_model`, ומעטף את הסוף בתפיסת `AnalysisFailed` והשגיאות הכלליות באותה צורה (שם מחלקה בלבד).
- **רשומה לכל קריאה** (`record`) כוללת: `case`, `model`, `effort`, `ok`, `code` (בכשל), `attempts`, `retried` (`attempts > 1`), `seconds` (מרגע `start()` עד סוף `run_analysis`), `usage`, `cost_usd`, `estimate_usd`, `rate_limit_429` (מספר), `t_first_event`, `t_text_start`, `t_end` (של הניסיון הראשון), `thinking_seen`, `tasks_stream` (רשימת `{t, cumulative_minutes, title, kind, minutes}` של הניסיון הראשון), `t_first_task` (`tasks_stream[0].t` או `None`), `t_first_days` (`time_to_cumulative(..., first_days_minutes)`), `stability` (`early_stability` מול `tasks` של הפלט הסופי עם `--stable-n`; `None` בכשל), `shares` (`field_shares` של הפלט הסופי), `topics`, `tasks`, `gaps`, `minutes` (סך הדקות), `budget` ו-`output_tokens` (סכום על כל הניסיונות). `topics`/`tasks`/`gaps` המלאים נשמרים כ-dump כמו ב-`analysis_eval.py` (כך ש-`analyze` יעבוד גם על קבצי latency: המבנה `{"model","results":[...]}` נשמר).
- **שני הקבצים** נכתבים ל-`--out-dir`: `<UTC>-latency.json` = `{"models":[...],"efforts":[...],"parallel":bool,"wall_seconds": {...}, "results":[...]}` ו-`<UTC>-latency.md`. (שם המפתח `results` ב-JSON נשמר כדי שה-`analyze` יקרא אותו; זו גם הסיבה לתיקיית משנה.)
- **על המסך, שורה לכל מקרה, מספרים בלבד:** `sonnet-5-5 medium calculus_scanned: ok attempts=1 first_event=2.1 text_start=61.0 first_task=64.2 first_days=88.7 total=214.3 tasks=47 topics=12 minutes=2990/3000 stable=5/5 reason=10% evidence=8% 429=0 tokens=41000/9000 cost=0.12`. מותר `-` לערך חסר. בלי כותרות ובלי טקסט.
- **parallel:** `--parallel` מריץ את כל המקרים של אותו effort בו-זמנית (`ThreadPoolExecutor(max_workers=len(cases))`), efforts אחד אחרי השני. מודדים `wall` של הקבוצה (`perf_counter` סביב כל הקבוצה) ומדפיסים ושומרים: `parallel effort=medium: wall=X sum_individual=Y speedup=Y/X rate_limit_429=K`. בלי `--parallel`: המקרים רצים בזה אחר זה, ואותה שורה מודפסת עם `wall == sum_individual` (בלי speedup). התקרה לפי הכללים הגלובליים.
- **markdown:** כותרת קצרה (תאריך, מודל, efforts, parallel), ואז טבלת סיכום: שורה לכל (effort), עם חציון וטווח של `t_first_event`, `t_text_start`, `t_first_task`, `t_first_days`, `seconds`, וממוצעים של `topics`, `tasks`, `minutes/budget`, שיעור ניסיון שני, `stability` מצטבר (`kept/compared`), חלק `reason`/`evidence`/`gaps` ממוצע, ועלות; ושורה של parallel אם רץ. בלי כותרות משימות ובלי טקסט מהחומר. המטרה: אפשר להראות לאייל כמו שהוא.

**בדיקות לכתיבה קודם (לקוח מזויף, בלי רשת):**
1. הערכה בלי `--run` (`main([...])` עם `--cases prompt_injection,no_materials,image_page` שלא צריכים חומרים, אבל `image_page` מרנדר PDF מ-`materials`: אם הקובץ חסר ב-CI מדלגים עליו בבדיקה (`skipif` על קיום), ובודקים רק את שני האחרים): הפלט מכיל את `latency estimate:`, `calls=` כפול מספר ה-efforts (עם `--efforts low,medium` זה פי 2), וקוד 0; אין קריאה ל-`load_settings` שדורשת מפתח (`ANTHROPIC_API_KEY` לא מוגדר).
2. `--efforts bogus` -> 2; `--cases nope` -> 2; `--run` בלי מפתח (`monkeypatch` על `load_settings` שמחזיר `Settings` בלי מפתח) -> 2.
3. תקרה: `--max-usd 0.0001` עם `--parallel --run` ומפתח מזויף -> 2 לפני כל קריאה (ה-client factory לא נקרא; בודקים עם מונה).
4. הרצה מלאה עם **client factory מוזרק** (הפונקציה `run_case` מקבלת `client_factory`): בבדיקה בונים `AnthropicAnalysisClient` מעל `httpx2.MockTransport` שמחזיר SSE של ניתוח תקין. המקרה: `no_materials` (תקציב 1200, ללא סילבוס או סיכום, ולכן חובה סימולציה גנרית אחת עם `simulation_review` שתלוי בה, ושלוש משימות לפחות; כותרות בעברית כדי לעבור `validate_analysis`, ו-`minutes` 30..90 למשימה רגילה, כך שהסכום ייפול בטווח 1080..1320 אחרי `trim_to_budget`). התשובה חייבת לעבור `run_analysis`: בונים אותה בעזרת `tests/ai/samples.py` אם יש שם בנייה מתאימה. התוצאה: `record` מכיל `t_first_task`, `tasks_stream` באורך נכון, `stability` עם `compared == kept`, `attempts == 1`, `shares` שסכומם 1, `rate_limit_429 == 0`.
5. אותה הרצה כש-handler מחזיר 429 פעם אחת ואז 200 (עם `max_retries=1` בלקוח הבדיקה): `rate_limit_429 == 1` ו-`ok`.
6. ניסיון שני: handler שמחזיר תשובה לא תקינה ואז תקינה: `attempts == 2`, `retried is True`, `stability` מחושב מול הפלט הסופי (המשימות של הניסיון הראשון שאינן בפלט הסופי לא נספרות).
7. **parallel:** שלושה מקרים עם `time.sleep` זעיר ב-handler (למשל 0.05 שניות) -> `wall < sum_individual` וההדפסה כוללת `parallel effort=`.
8. **פרטיות:** על הפלט המודפס (`capsys`) לא מופיעה אף כותרת משימה מהתשובה המזויפת, ולא טקסט מהחומר (`prompt_injection` מכיל `HACKED`: לא מופיע במסך).
9. קבצי `<UTC>-latency.json` ו-`<UTC>-latency.md` נכתבים ל-`--out-dir` (`tmp_path`), ו-`analyze --results-dir <out-dir>` קורא את הקובץ שנכתב ומחזיר שורה.
10. ה-md לא מכיל כותרות משימות (בודקים שהכותרות שבתשובה המזויפת אינן בטקסט).

**קריטריוני קבלה:** הבדיקות עוברות; שער ה-scope עובר; ההרצה הבאה מדפיסה הערכה לכל מקרה (בלי רשת ובלי מפתח):
`uv run python eval/latency_eval.py --efforts low,medium --materials-dir /Users/eyalatar/studyflow/api/eval/materials`
וגם `... analyze --results-dir /Users/eyalatar/studyflow/api/eval/results` מדפיס שורות עם `reason` ו-`evidence` (קריאה בלבד). אסור `--run` בשום שלב של ה-scope.

---

### Task 5: תיעוד: `CLAUDE.md` ו-`api/eval/README.md`

**מודל למפתח: `haiku`** (עריכת טקסט לפי נוסח נתון).

**קבצים:** `CLAUDE.md` (שורה חדשה בטבלת הפקודות של `api/`, אחרי שורת `eval ניתוח הקורס`), `api/eval/README.md` (סעיף חדש בסוף, אחרי הסעיפים הקיימים).

**שורה ב-`CLAUDE.md`:**
`| eval זמני הניתוח | `uv run python eval/latency_eval.py [--efforts low,medium] [--cases ...]` (הערכת עלות בלי רשת); `--run --max-usd 1 [--parallel]` להרצה אמיתית (דורש `ANTHROPIC_API_KEY` ב-`api/.env`); `analyze` מחשב בלי רשת את חלקם של reason, evidence ו-gaps על תוצאות שמורות |`

**סעיף ב-README (בעברית, מונחים טכניים באנגלית):** מה הכלי מודד (חמשת המדדים: זמן עד אירוע ראשון, תחילת טקסט וסוף; זמן סגירת כל משימה והדקות המצטברות; tokens וניסיון שני; יציבות N המשימות הראשונות; חלקי השדות בתווים), למה כך (הקוד שרץ הוא הקוד של הייצור, עם צופה אופציונלי), הדגלים (`--efforts`, `--parallel`, `--stable-n`, `--first-days-minutes`, `--materials-dir`, `--out-dir`, `--max-usd`), היכן הפלטים (`eval/results/latency/`, ולמה לא ישירות ב-`eval/results/`), ש-`materials/` מקומית ולכן ב-worktree צריך `--materials-dir`, והאזהרה: אין להריץ `--run` בלי אישור (עלות). הסבר קצר על המגבלות: זמן "משימה נסגרה" מעוגל לרזולוציית ה-chunk של ה-stream; קריאות שה-SDK ניסה שוב אחרי 429 נספרות ב-`rate_limit_429` אבל הזמן שלהן כלול ב-`seconds`; ההערכה הכללית מניחה output של `budget/60*150+4000` טוקנים, והיא לא תלויה ב-effort.

**קריטריוני קבלה:** השורה והסעיף קיימים, בלי אימוג׳י; `git diff --stat` מראה שני קבצים בלבד; השער המלא (`uv run pytest`, `ruff check .`, `ruff format --check .`, `mypy` מתוך `api/`) עובר, וההרצה בלי `--run` מדפיסה הערכה לכל שישה המקרים (עם `--materials-dir` כאמור).

---

## מה לא נכלל (ולמה)

- שינוי בהתנהגות של המוצר (ניתוח במקביל, הצגה מתוך ה-stream, קיצור הפלט): זה אחרי המדידה.
- ההרצה האמיתית: בתשלום, נעשית על ידי המנהל אחרי אישור של אייל.
- וריאנט "בלי reason" ו"ניתוח בלי תקציב": ראו החלטות 4 ו-5.
