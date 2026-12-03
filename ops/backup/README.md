# גיבוי יומי מוצפן ובדיקת שחזור

`.github/workflows/backup.yml` רץ כל יום ב-01:30 UTC (03:30 או 04:30 בישראל) ואפשר להפעיל אותו ידנית. הוא מריץ `pg_dump` (גרסה 17, אותו image מוצמד כמו ב-`api.yml`) על ה-production עם `PROD_MIGRATION_DATABASE_URL`: סכמת `app` ב-`app.dump`, ו-`auth.users` עם `auth.identities` ב-`auth.dump`, וגם `counts.tsv` עם מספר השורות לכל טבלה. השלושה נארזים ב-`tar`, מוצפנים ב-`age` למפתח הציבורי `BACKUP_AGE_RECIPIENT` ונשמרים כ-artifact ל-14 ימים (`backup`). רק הקובץ המוצפן נשמר; הקבצים הלא מוצפנים נמחקים בסוף הריצה. בסוף נשלח heartbeat ל-`BACKUP_HEARTBEAT_URL`, והיעדרו מתריע ב-Better Stack.

הגיבוי הוא מסד הנתונים בלבד: קבצים שהועלו ל-Supabase Storage לא נכללים בו.

## בדיקת שחזור (על המחשב של אייל)

```sh
gh run download <run-id> -n backup -D /tmp/backup
age -d -i ~/path/to/private-key.txt /tmp/backup/backup-YYYY-MM-DD.tar.age | tar -xf - -C /tmp/backup
ops/backup/restore_check.sh /tmp/backup
rm -rf /tmp/backup   # הנתונים המפוענחים הם נתוני production
```

המפתח הפרטי נשאר אצל אייל ולא נכנס לריפו. הסקריפט משחזר למסד `studyflow_restore_check` ב-Postgres המקומי בלבד (`RESTORE_DATABASE_URL`, ברירת מחדל `postgresql://localhost:5432/postgres`, וכל כתובת שאינה localhost נדחית), ומשווה את מספר השורות לכל טבלה ל-`counts.tsv`. הצלחה: `restore check: OK (<n> tables, <rows> rows)`. פער: רשימת הטבלאות ו-exit 1. גם כשל בשחזור של `app.dump` יוצא ב-exit 1; ‏exit 2 הוא שימוש שגוי או כתובת שנדחתה.

למה הסקריפט לא מריץ `pg_restore` ישר למסד: שרתי Supabase מוסיפים לכל עמודה `ALTER TABLE ONLY <טבלה> ALTER COLUMN <עמודה> SET (pg_attver=<מספר>);` (גם ב-`auth.*` וגם ב-`app.*`). `pg_attver` הוא attribute option שקיים רק ב-Supabase, וב-Postgres 17 רגיל `CREATE TABLE` נכשל ב-`unrecognized parameter "pg_attver"` והטבלאות לא נוצרות (נמצא בתרגיל השחזור הראשון, 3.12.2026). לכן כל dump מומר ל-SQL (`pg_restore -f -`), `strip_pg_attver.sh` מוחק רק שורות שמתאימות בדיוק לצורה הזאת, ו-`psql` מריץ את השאר. `app.dump` רץ עם `ON_ERROR_STOP` (שגיאה אחת עוצרת, כמו `--exit-on-error` שהיה); `auth.dump` ממשיך אחרי שגיאות ומדפיס אותן, והספירות קובעות. הבדיקה של הסינון והשחזור המקומי: `ops/backup/test_restore_check.sh`.

הסקריפט מוחק את `studyflow_restore_check` בסיום מוצלח; בכישלון הוא נשאר לבדיקה, ויש למחוק אותו ידנית (`dropdb studyflow_restore_check`).

מגבלות:
- `app.dump` ו-`auth.dump` אינם snapshot אחד, וטבלאות `app` מצביעות ב-FK ל-`auth.users`: אם שחזור נכשל בגלל זה, מריצים שוב.
- `--no-privileges`: בשחזור אמיתי לפרויקט Supabase חדש צריך להחיל מחדש את ה-grants.
- sessions, refresh tokens ו-MFA לא מגובים: משתמשים יתחברו מחדש.

הסקריפט צריך `psql` ו-`pg_restore` בגרסה 17 ב-PATH (וגם `sed`, בכל גרסה) (`/opt/homebrew/opt/postgresql@17/bin`) ו-Postgres המקומי רץ. הוא יוצר ב-cluster את התפקידים `anon`, `authenticated` ו-`service_role`, כמו הבדיקות.
