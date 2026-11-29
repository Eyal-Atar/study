# materials

קבצים אמיתיים לבדיקות מקומיות. לא נכנסים ל-git (רק ה-README הזה נכנס).

## מה יש כאן

| תיקייה | מה |
| --- | --- |
| `legacy/` | חומרים מהגרסה הראשונה |
| `timetables/` | צילומי מערכת שעות ל-eval של S35 |
| `past-exams/` | מבחני עבר מהרשת (S57), חומר ל-S30 ולמאגר המקרים של S46 |

## `past-exams/` (S57, הורד ב-29.11.2026)

34 קובצי PDF, לפי נושא: 16 מהרשת הפתוחה ו-18 מאתר הקבצים של חיפה. אייל אישר כל מקור לפני ההורדה. בדיקת העשן
(`uv run python eval/pdf_smoke.py eval/materials/past-exams`) קוראת את כולם.

הקבצים של MIT OpenCourseWare ברישיון CC BY-NC-SA. כל השאר גלויים באתרי הקורסים
והמרצים אבל בזכויות היוצרים של המרצים: לשימוש מקומי בלבד, לא מפרסמים ולא מכניסים ל-git.
הקבצים הם נתונים מהרשת: קוראים אותם, לא מריצים שום דבר מתוכם.

| קובץ | שפה | מה | מקור |
| --- | --- | --- | --- |
| `algorithms/mit-6.006-f11-final.pdf`, `-sol.pdf` | אנגלית | MIT 6.006, סתיו 2011, מבחן סופי ופתרון | `ocw.mit.edu/courses/6-006-introduction-to-algorithms-fall-2011` |
| `algorithms/mit-6.006-s20-final.pdf`, `-sol.pdf` | אנגלית | MIT 6.006, אביב 2020, מבחן סופי ופתרון | `ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020` |
| `algorithms/tau-zwick-alg-action-2018b.pdf` | עברית | תל אביב, אלגוריתמים, מועד א' תשע"ח | `www.cs.tau.ac.il/~zwick/ALG-ACTION-2020/alg-action-2018b.pdf` |
| `algorithms/tau-0368-2158-ds07b-moed-b.pdf` | עברית | תל אביב, מבני נתונים, מועד ב' 2007, פתרון חלקי | `courses.cs.tau.ac.il/0368-2158/08a/exams/ds07b_moed_b.pdf` |
| `probability/mit-18.05-s22-final.pdf`, `-sol.pdf` | אנגלית | MIT 18.05, אביב 2022, מבחן סופי ופתרון | `ocw.mit.edu/courses/18-05-introduction-to-probability-and-statistics-spring-2022` |
| `probability/biu-89262-2010-a-sol.pdf` | עברית | בר-אילן, הסתברות כללית למדעי המחשב, מועד א' תש"ע עם פתרון | `u.math.biu.ac.il/~vishne/courses/89262/2010-a+sol.pdf` |
| `probability/biu-88165-2016a.pdf` | עברית | בר-אילן, מבוא להסתברות וסטטיסטיקה, מועד א' 2016 | `u.math.biu.ac.il/~vishne/courses/88165/2016a.pdf` |
| `probability/bgu-berend-fall13-final-1-heb.pdf` | עברית | בן-גוריון, הסתברות, מבחן סופי סתיו 2013 | `www.cs.bgu.ac.il/~berend/teaching/Past-Courses/Probability-Fall13/final-1-heb.pdf` |
| `linear-algebra/biu-tsaban-lin1a65.pdf` | עברית | בר-אילן, אלגברה לינארית 1, מועד א' | `u.cs.biu.ac.il/~tsaban/Pdf/lin1a65.pdf` |
| `linear-algebra/bgu-kerner-2016-07-19-moed-a.pdf` | עברית | בן-גוריון, אלגברה לינארית להנדסה, מועד א' 2016 | `www.math.bgu.ac.il/~kernerdm/Teaching/2016.Algebra.1.ME/` |
| `c/stanford-cs107-practice-final-2.pdf` | אנגלית | סטנפורד CS107, מבחן תרגול סופי (לפי סתיו 2017) | `web.stanford.edu/class/cs107/exams/Practice-Final-2.pdf` |
| `c/umb-cs240-sample-final.pdf` | אנגלית | UMass Boston CS240, מבחן סופי לדוגמה עם מפתח תשובות | `cs.umb.edu/~ramin/cs240/sample_final.pdf` |
| `microeconomics/mit-14.01-f23-final.pdf` | אנגלית | MIT 14.01, סתיו 2023, מבחן סופי עם פתרונות | `ocw.mit.edu/courses/14-01-principles-of-microeconomics-fall-2023` |

### מאתר הקבצים של סטודנטי מדעי המחשב בחיפה (`haifa-*`, 18 קבצים)

הורדו ב-29.11.2026 מ-`cis-haifa.com/site/`, בתיקייה Mandatory courses / Year B. האתר דורש
כניסה עם החשבון של אייל, ואייל ביקש את ההורדה. הקורסים הם הקורסים שלו בסמסטר א' תשפ"ז.
הקבצים בזכויות היוצרים של המרצים, לשימוש מקומי בלבד. האתר חוסם גלישה אוטומטית מהירה, לכן
פותחים בו תיקיות לאט.

| קובץ | קורס באתר / מרצה | מה |
| --- | --- | --- |
| `algorithms/haifa-yuri-2026-a.pdf`, `-sol.pdf` | Design and Analysis of Algorithms / yuri | 2026 מועד א' ופתרון |
| `algorithms/haifa-yuri-2026-b.pdf`, `-sol.pdf` | Design and Analysis of Algorithms / yuri | 2026 מועד ב' ופתרון |
| `algorithms/haifa-ilan-2025-a.pdf`, `-sol.pdf` | Design and Analysis of Algorithms / ilan | 2025 מועד א' ופתרון |
| `probability/haifa-dan-2026-a.pdf`, `-sol.pdf` | Probability for CS / Dan | 2026 מועד א' ופתרון |
| `probability/haifa-dan-2026-mid.pdf`, `-sol.pdf` | Probability for CS / Dan | 2026 בוחן אמצע ופתרון |
| `probability/haifa-or-2024-a.pdf`, `-sol.pdf` | Probability for CS / Or | 2024 מועד א' ופתרון |
| `c/haifa-baruh-c-mock.pdf`, `-sol.pdf` | Workshop in C and CPP / Baruh | מבחן דמה ב-C ופתרון (הועלה 7.9.2026) |
| `c/haifa-baruh-c-quiz-a.pdf`, `-sol.pdf` | Workshop in C and CPP / Baruh | בוחן C גרסה א' ופתרון |
| `c/haifa-dan-2024-semb-a.pdf`, `-sol.pdf` | Workshop in C and CPP / Dan | 2024 סמסטר ב' מועד א' ופתרון |

7 מהם סרוקים בלי שכבת טקסט (בדיקת העשן מראה `scanned` בכל העמודים): באלגוריתמים
`yuri-2026-a`, `yuri-2026-a-sol`, `yuri-2026-b`, `ilan-2025-a` ו-`ilan-2025-a-sol`, וב-C שני
הקבצים של `dan-2024-semb-a`. הם בודקים את מסלול העמודים הסרוקים.

חסר: מבחן בשפת C בעברית מהרשת הפתוחה (לא נמצא; המבחנים של חיפה ב-C ממלאים את החסר).
