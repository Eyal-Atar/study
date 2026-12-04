# רשימת הבדיקה עם VoiceOver (ל-S17)

נכתב ב-S29, ‏2.12.2026. המסמך הזה הוא מה ש-S29 לא יכול היה לעשות לבד: לשמוע את המוצר במכשיר אמיתי. S29 בדק את מה שמכונה יכולה למדוד (axe על כל מסך, מעבר Tab, טקסט ב-200%; סעיפים 9 ו-12 של `design-language.md`), וכל המדידות האלה יוצאות ב-0. הן לא אומרות איך המסך *נשמע*, ולא מה קורה באייפון עם המקלדת, פס הבית והמגע. את זה בודקים כאן.

## איך עובדים עם הרשימה

**המכשיר:** iPhone עם Safari, ואחר כך אותה בדיקה באפליקציה המותקנת במסך הבית (חלק מהפריטים בסוף המסמך קיימים רק שם). VoiceOver: הגדרות ← נגישות ← VoiceOver, או שלוש לחיצות על כפתור הצד אם הוגדר קיצור.

**המחוות שבטבלאות:**

| בטבלה | המחווה |
| --- | --- |
| החלקה | החלקה ימינה באצבע אחת: הפריט הבא. שמאלה: הקודם |
| הקשה כפולה | הפעלה של הפריט שנבחר |
| rotor לכותרות | סיבוב שתי אצבעות עד "Headings", ואז החלקה למטה: הכותרת הבאה |
| שפשוף | שתי אצבעות בתנועת Z: סגירה של גיליון או תפריט (Escape) |
| קריאה מההתחלה | החלקה למעלה בשתי אצבעות |

**מה נחשב עובר:** השם שבעמודה "מה אמור להישמע" נשמע כמו שהוא, פעם אחת, ואחריו התפקיד (VoiceOver אומר "button", ‏"link", ‏"heading level 1" במילים שלו). השמות כאן נלקחו מ-`web/src/i18n/en.ts` ומהדוח `keys.md` של `npm run shots -- --keys` (ריצה של 2.12.2026, ‏181 מעברים), ולכן הם מה שהקוד נותן, לא מה שנשמע בפועל: כל הבדל הוא ממצא. שמות המבחנים והמשימות בטבלאות הם של נתוני הדמה; במכשיר יהיו השמות של החשבון.

**מה רושמים:** לכל שורה עובר או נכשל, ומה נשמע בפועל כשנכשל. ממצא נרשם בטבלת "באגים שנרשמו" במפת הדרכים, עם שם המסך ומספר הצעד.

**סדר הקריאה בכל מסך שבתוך השלד (טלפון).** VoiceOver עובר לפי סדר ה-DOM, וזה הסדר שהמעבר ב-Tab מדד: "Skip to content", שלושת יעדי הניווט ("Calendar", ‏"Exams", ‏"Progress"; היעד הנוכחי נשמע כ-current page), הצ'יפ של ההתקדמות (קישור בשם אחד, למשל "4-day streak, level 2"), ‏"Profile", ‏"Ask Archi", ורק אז התוכן. הניווט מצויר בתחתית המסך אבל נקרא ראשון. ביומן הסדר שונה מעט: אחרי הניווט בא "Ask Archi", אחריו "Previous week" ו-"Next week", ואז הצ'יפ ו-"Profile". בטבלאות למטה הצעדים מתחילים מהתוכן, אחרי החלק הזה, חוץ מהמקום שבו כתוב אחרת.

---

## 1. כניסה (`/login`)

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | rotor לכותרות | "Archi", heading level 1. כותרת אחת במסך |
| 2 | קריאה מההתחלה | התמונה של Archi (שם התמונה מ-`en.archie.alt.joy`), "Archi", המשפט "Tell me your exams and share your materials. I’ll build your study plan, day by day." |
| 3 | החלקה | "Continue with Google", button. האות "G" שבעיגול לא נשמעת בנפרד לפני השם ולא משבשת אותו |
| 4 | החלקה | "By continuing you agree to the", ואז "terms of use", link, ואז "privacy policy", link |
| 5 | הקשה כפולה על "terms of use" | מסך חדש; הכותרת "Terms of use", heading level 1; ‏"Back to sign-in", link |

## 2. אונבורדינג, שלב 1: מבחנים (`/onboarding/exams`)

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | rotor לכותרות | "Hi, I’m Archi. What exams are we preparing for?", heading level 1 |
| 2 | החלקה מתחילת המסך | פס השלבים: "Setup steps", navigation, ואחריו "Step 1 of 4" |
| 3 | החלקה | "Exam name", text field |
| 4 | החלקה | "Exam date": שלושה מקטעים, "day", ‏"month", ‏"year", ואחריהם "Calendar", button. בכל מקטע החלקה למעלה ולמטה משנה את הערך, והערך החדש נשמע |
| 5 | החלקה | "How hard does this exam feel to you?" ואחריה הדרגות ("Very easy" עד "Very hard"), עם הדרגה שנבחרה |
| 6 | הקשה כפולה על "Add exam" בלי שם | השגיאה "Give the exam a name." נשמעת, והפוקוס על השדה |
| 7 | מוסיפים מבחן | "Your exams", רשימה; המבחן החדש, ו-"Delete: ‹שם המבחן›", button. שם עברי נקרא בעברית בתוך המשפט האנגלי |
| 8 | הקשה כפולה על "Delete: …" | "Deleted ‹שם›", ו-"Undo", button, שאפשר להגיע אליו בהחלקה |
| 9 | החלקה עד הסוף | "Continue", button. הכפתור דבוק לתחתית המסך: לוודא שהוא לא מכסה פריט שנבחר |

## 3. אונבורדינג, שלב 2: חומרים (`/onboarding/materials`)

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | rotor לכותרות | "Do you have materials from your courses?", heading level 1 |
| 2 | החלקה | "Back", button, לפני פס השלבים |
| 3 | החלקה | התשובה הקודמת כשורה אחת: "1 exam:" או "N exams:", ואחריה שמות המבחנים |
| 4 | החלקה | לכל מבחן: "Add files for ‹שם המבחן›", button |
| 5 | אחרי העלאה של קובץ | הסטטוס נשמע בלי לגעת: "Uploading…", ‏"Reading the file…", ‏"Ready, N pages" |
| 6 | החלקה על קובץ | שם הקובץ במלואו, פעם אחת (גם כשהוא חתוך על המסך ב-"…"), ו-"Delete: ‹שם הקובץ›", button |
| 7 | החלקה עד הסוף | "Continue", או "Continue without materials" כשאין אף קובץ |

## 4. אונבורדינג, שלב 3: שאלות (`/onboarding/schedule`)

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | rotor לכותרות | "How many hours a day feels realistic for you?", heading level 1; "When do you like to study?", heading level 2 |
| 2 | החלקה | "Less", button; הערך (למשל "4 hours"); "More", button. הקשה כפולה על "More": הערך החדש נשמע |
| 3 | החלקה | ארבע תיבות סימון: "Morning", ‏"Afternoon", ‏"Evening", ‏"Night", כל אחת עם הטווח שלה ועם checked או unchecked |
| 4 | משנים שעות או זמן יום | המשוב החי נשמע בלי לגעת: "That gives you about N study hours before ‹מבחן›…" (או "It’s tight…") |
| 5 | מבטלים את כל זמני היום ולוחצים "Continue" | "Pick at least one time of day." |

## 5. אונבורדינג, שלב 4: שעות קבועות (`/onboarding/fixed-hours`)

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | rotor לכותרות | "Do you have work, classes or other fixed hours?", heading level 1 |
| 2 | החלקה | "No, I’m flexible", button; "Yes, I do", button; עם המצב של הנבחר |
| 3 | הקשה כפולה על "Yes, I do" | "Add exact hours", button, ואחריו השבוע: רשת (grid) שבה כל תא נשמע עם היום והשעה ועם המצב שלו. הקשה כפולה על תא מסמנת אותו, והמצב החדש נשמע |
| 4 | הקשה כפולה על "Add exact hours" | "What should I keep free every week?", heading level 2; "What is it?", text field; "What kind?" עם "Work", ‏"Class", ‏"Other" והנבחר; "Which days?" עם שבעה ימים ("Sunday" עד "Saturday") כתיבות סימון; "From" ו-"To" במקטעי "hour" ו-"minute"; "Valid until (optional)"; "Save". בלי שם: "Give it a name so I can tell it apart."; בלי יום: "Pick at least one day." |
| 5 | החלקה עד הסוף | "Build my plan", button |

## 6. בנייה ו-"Your plan is ready" (`/onboarding/building`)

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | בלי לגעת, כשהמסך נפתח | "I’m building your plan", heading level 1, ואחריו "This usually takes N–M minutes. You can close the page…" |
| 2 | מחכים | כל מעבר שלב נשמע פעם אחת: "Now: Reading your materials", ‏"Now: Studying the material and building tasks" וכן הלאה. לא נשמע אותו שלב שוב ושוב |
| 3 | החלקה | "Plan building progress", פס התקדמות עם ערך |
| 4 | החלקה | "While you wait, I can remind you before each study block, even when the app is closed.", ו-"Turn on reminders", button (רק כשהמכשיר תומך; ב-Safari בלי התקנה הכרטיס לא קיים בכלל) |
| 5 | כשהבנייה מסתיימת | "Your plan is ready", heading level 1, נשמעת בלי לחפש אותה (S29 לא בדק לאן הפוקוס עובר כשהבנייה מסתיימת; אם צריך לחפש את הכותרת, זה ממצא); "I placed N study blocks on your calendar. Your first exam is in N days." |
| 6 | החלקה | "I gave you 50 XP for your first plan" (ולא "+50 XP" בלבד), "The first seed in your garden" |
| 7 | החלקה | "Go to my calendar", button |

## 7. יומן (`/calendar`)

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | rotor לכותרות | "Today" (או שם היום), heading level 1; "Your plan", heading level 2 |
| 2 | החלקה מתחילת המסך | הסדר שבראש המסמך: הניווט, "Ask Archi", ‏"Previous week", ‏"Next week", הצ'יפ, "Profile" |
| 3 | החלקה | פס הימים: כפתור אחד נשמע ("Tue 24, 4 blocks"), והיום מסומן כ-current date. מעבר בין ימים: לבדוק שאפשר להגיע לכל יום (ב-Tab זו עצירה אחת עם חצים; ב-VoiceOver כל יום צריך להיות פריט) |
| 4 | החלקה | הבר "Today’s blocks", button, עם הספירה ("3 left, 3 hours 15 min"). הוא נקרא לפני הבלוקים, אף שהוא מצויר בתחתית |
| 5 | החלקה | זמן תפוס: "Busy time: ‹שם›, 14:00–17:00", button |
| 6 | החלקה | בלוק: "‹שם המשימה›, 12:00–13:00, ‹מבחן›, Learning", ואחריו מיד "Done: ‹שם המשימה›", button. בלוק שבוצע: המצב בשם, והכפתור "Mark as not done: ‹שם›". בלוק נעול: ", locked" |
| 7 | על בלוק | הרמז נשמע פעם אחת, אחרי השם: "Press Enter for actions. To move the block…" (ראו "ההכרזה החוזרת" בסוף המסמך) |
| 8 | הקשה כפולה על "Done: …" | toast: "Marked as done. +20 XP", ו-"Undo", button, שאפשר להגיע אליו בהחלקה תוך 10 שניות |
| 9 | כשיש סקירה (בבוקר: "Morning review"; מ-12:00: "Earlier blocks") | הכותרת והמשפט "1 block went by without a mark. What happened with it?", ו-"Review", button. אחרי פתיחה, לכל שורה: "Done: ‹שם›", ‏"Move to today: ‹שם›", ‏"Skip: ‹שם›", ובסוף "Hide" |
| 10 | הקשה כפולה על מקום ריק ברשת | הגיליון "What should I keep free?": ‏"What is it? (optional)", ‏"Day", ‏"From", ‏"To" במקטעים, "Mark as busy" |
| 11 | בלי רשת | ההודעה שאין רשת נשמעת פעם אחת; "Done" ושאר הפעולות נשמעים כ-dimmed ולא נעלמים |
| 12 | **S59: יומן בזמן שהתוכנית עוד נבנית** (עבודה שיש לה טיוטה; scenes ‏`onboarding-building-draft`, ‏`-draft-sheet`, ‏`-plan-ready`) | סדר הקריאה: השורה של Archi ("I’m still writing your plan. I’ve started with …") ראשונה בבאנר, ואחריה פס הימים, ואז הבלוקים. השורה היא ה-live region היחיד: כשהלוח הסופי נטען נשמע פעם אחת "Your plan is ready." (ואם בלוקים של הטיוטה השתנו, גם "I changed N blocks in your first days after my last check."), והבלוקים עצמם לא מוכרזים. בלוק טיוטה: "Draft: ‹שם›, 12:00–13:00, ‹מבחן›, Learning", button, בלי "Done" ובלי רמז של גרירה; Enter פותח "Draft block" עם "I’m still checking this block…". הימים שעוד נכתבים (`pendingDay`, "I’m still writing this day.") **לא נשמעים בכלל** (`aria-hidden`): השורה כבר אמרה איזה ימים התחילו. אחרי "Your plan is ready.": "See what I built", button, שפותח את הסיכום, ו-"Back to my calendar" סוגר אותו |

## 8. גיליון הפעולות של בלוק

נפתח בהקשה כפולה על בלוק.

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | כשהגיליון נפתח | "What would you like to do with this block?", heading level 2, והפוקוס בתוך הגיליון. מה שמאחוריו לא נקרא בהחלקה |
| 2 | החלקה | "Close", button; שם המשימה והפרטים שלה |
| 3 | החלקה | קבוצה "Now": ‏"Start now: ‹שם›", ‏"Just 5 minutes: ‹שם›" |
| 4 | החלקה | קבוצה "How it went": ‏"Done: ‹שם›" |
| 5 | החלקה | קבוצה "Change this block": ‏"Defer: ‹שם›", ‏"Move: ‹שם›", ‏"Lock: ‹שם›" (או "Unlock"), "Skip: ‹שם›" עם התיאור "The task leaves your plan." |
| 6 | שפשוף | הגיליון נסגר, והפוקוס חוזר לבלוק שפתח אותו |

## 9. דחייה

נפתח מ-"Defer: ‹שם›".

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | כשהגיליון נפתח | "Where should I move this block?", heading level 2 |
| 2 | החלקה | שלושה כפתורים, כל אחד בשם ובתיאור: "Next free spot", ‏"I’ll find the nearest free time."; "Tomorrow", ‏"I’ll find a spot for this tomorrow."; "Pick a time", ‏"From your free hours" |
| 3 | החלקה | "Skip", button, עם התיאור "The task leaves your plan." |
| 4 | הקשה כפולה על "Pick a time" | "Back", button; "Day"; "Free times": השעות כאפשרויות, עם הנבחרת. בזמן הטעינה: "Looking for free times…". בלי שעות: "There’s no free time that day." |
| 5 | בוחרים שעה | המשפט נשמע בלי לגעת: "It’s at 12:00 now. I’ll move it to 15:00."; הכפתור "Defer to 15:00" |
| 6 | הקשה כפולה על "Defer to …" | הגיליון נסגר, toast עם היעד ו-"Undo"; הפוקוס חוזר ליומן, לא לראש הדף |

## 10. זמן פנוי ("I have free time now")

נפתח מהגיליון של Archi, או מהסרגל במחשב.

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | כשהגיליון נפתח | "Good, some free time. How much do you have?", heading level 2. Archi שעומד על הגיליון לא נקרא (הוא קישוט) |
| 2 | החלקה | "How much time": ‏"30 min", ‏"1 hour", ‏"1.5 hours", ‏"Other", עם הנבחרת |
| 3 | בוחרים משך | בלי לגעת: "I’ll bring this one forward to now" (או "these"), ואחריו "‹טווח›, instead of ‹השעה הקודמת›" לכל בלוק |
| 4 | הקשה כפולה על "Other" | "How long?", עם ערך שאפשר לשנות |
| 5 | הקשה כפולה על "Start now" | "Starting…", ואז toast: "I brought 1 block forward to ‹טווח›." ו-"Undo" |
| 6 | שפשוף (בלי להתחיל) | הפוקוס חוזר ל-"Ask Archi" כשהגיליון נפתח ממנו, גם אם זה היה במסך אחר והיומן נפתח בדרך |

## 11. הגיליון של Archi

נפתח מ-"Ask Archi".

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | הקשה כפולה על "Ask Archi" | "How can I help?", heading level 2. כשמחכה סקירה או משהו שלא נכנס, הכותרת היא המשפט של Archi על זה, והכרטיס הראשון פותח אותו ביומן ("I’ll open it on your calendar.") |
| 2 | החלקה | "Close"; ואז הכרטיסים, כל אחד בשם ובתיאור: "What’s on this screen", ‏"I’ll walk you through it."; "I have free time now", ‏"I’ll see what I can bring forward to now."; "A study tip", ‏"One small thing to try today." |
| 3 | החלקה | "Talk with me", ‏"Coming with Pro. Soon you’ll be able to ask me anything here." נשמע כלא זמין, ולא כפעולה שנכשלת |
| 4 | הקשה כפולה על "What’s on this screen" | כותרת חדשה ("This is your calendar") נשמעת כשהמבט מתחלף; ארבע נקודות כרשימה |
| 5 | חזרה | הפוקוס חוזר לכרטיס שממנו יצאנו, לא ל-"Close" |
| 6 | הקשה כפולה על "A study tip" | "Here’s something to try", הטיפ, ו-"Another tip", button. אחרי "Another tip" הטיפ החדש נשמע |
| 7 | שפשוף | הפוקוס חוזר ל-"Ask Archi" |
| 8 | בלי רשת | "I have free time now" נשמע כ-dimmed עם "I can do this once you’re back online." |

## 12. מיקוד (`/focus/…`)

נפתח מ-"Start now" או "Just 5 minutes".

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | כשהמסך נפתח | שם המשימה, heading level 1, והפוקוס עליה. אין ניווט ואין "Ask Archi" במסך הזה |
| 2 | החלקה | "Back to the calendar", button |
| 3 | החלקה | "Time left": "N minutes left, until 13:00". הטיימר לא מכריז כל שנייה ולא כל דקה בלי שנוגעים בו |
| 4 | החלקה | המשפט של Archi ("I’m right here, studying with you."), פעם אחת |
| 5 | החלקה | "Done: ‹שם›", button; "Stop for now", button |
| 6 | ב-"Just 5 minutes", אחרי חמש דקות | נשמע בלי לגעת: "That’s five minutes. I’ll keep going with you until 13:00." |
| 7 | כשהזמן נגמר | "That’s the end of the block. If you studied, mark it done." נשמע פעם אחת, ו-"Done" נשאר במקומו |
| 8 | "Done", כשמגיעה הפסקה | הפוקוס עובר לכותרת של ההפסקה, והיא נשמעת |

## 13. מבחנים (`/exams`)

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | rotor לכותרות | "Exams", heading level 1; "Archive", heading level 2, כשיש מבחנים שנסגרו |
| 2 | החלקה | "New exam", button |
| 3 | החלקה | "Your exams", רשימה; כל מבחן הוא קישור אחד: השם, התאריך ו-"in N days", הצ'יפ ("What next?", ‏"Waiting for a retake") ואחוז התוכנית. שם ארוך נקרא במלואו, פעם אחת |
| 4 | מבחן בלי משימות | "No tasks yet", ולא "0% of the plan done" |
| 5 | בלי מבחנים | "No exams yet", ‏"Add your nearest exam, and I’ll build a plan for it." |
| 6 | הקשה כפולה על "New exam" | "New exam", heading level 2; אותם שדות כמו בשלב 1; "Add exam" |

## 14. מסך מבחן (`/exams/…`)

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | rotor לכותרות | שם המבחן, heading level 1; "Until the exam", ‏"Topics and tasks", ‏"Materials", ‏"Materials analysis", heading level 2 |
| 2 | החלקה | "All exams", link; "Edit exam details", button |
| 3 | החלקה | "Days until the exam, scrollable", ואחריו הימים, אחד אחד. לוודא שאפשר להגיע לימים שמעבר לקצה (גלילה בשלוש אצבעות), ושהאזור לא נשמע פעמיים |
| 3א | החלקה אחרי הימים (רק כשהלוח מלא ממה שהסטודנט בדרך כלל מסיים) | משפט אחד, בלי role ובלי "alert": "At your usual pace, about 3 hours of what I’ve planned for this exam may not get done. I’ve kept it all on your calendar." נשמע פעם אחת, במקום שלו בסדר הקריאה, ולא מוכרז לבד בטעינה. בלי עודף: אין שורה |
| 4 | החלקה על נושא | "Edit: ‹נושא›", button; "Collapse: ‹נושא›" או "Expand: ‹נושא›", button, עם expanded או collapsed |
| 5 | החלקה על משימה | שם המשימה והפרטים ("Simulation, 150 min."); "Done: ‹משימה›", button; "Actions: ‹משימה›", button. משימה שדולגה מתחילה ב-"Skipped." |
| 6 | הקשה כפולה על "Actions: …" | תפריט: "Edit", ‏"Why this task?", ‏"Undo skip" (או "Skip"), "Delete". שפשוף סוגר, והפוקוס חוזר ל-"Actions: …" |
| 7 | החלקה | "Add task", button |
| 8 | החלקה | "Materials", עם הספירה ("3 files"), button שנפתח; בפנים, לכל קובץ: השם, הסטטוס, "File type: ‹קובץ›" עם הערך ("Summary"), "Delete: ‹קובץ›" |
| 9 | בזמן טעינה | "Loading…" פעם אחת, לא פעמיים |
| 10 | פותחים "Edit exam details" (אותו שדה גם ב-"New exam" ב-`/exams` ובאונבורדינג) והחלקה אל שדה השעה | "What time does it start?", group, עם מקטעי "hour" ו-"minute", ואחריהם "Remove the start time", button. ההחלקה והקלדה בכל מקטע אומרות את הערך החדש |
| 11 | הקשה כפולה על "Remove the start time" | השדה מתרוקן, והפוקוס עובר למקטע הראשון של השעה (לא נשאר על כפתור שנעלם ולא קופץ לראש הדף) |
| 12 | מקלידים רק את השעה ("09") ושומרים | "Finish the time, or leave it empty." נשמעת, מקושרת לשדה (aria-invalid ו-aria-describedby), והפוקוס עובר לשדה השעה, אבל רק כשאין שגיאה קודמת בשם או בתאריך; שם שגיאה כזו הפוקוס נשאר עליה. לא נשלח כלום |

## 15. סגירה ומועד ב'

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | ביומן, אחרי יום המבחן | הגיליון נפתח: "You made it through ‹מבחן›. What should I do with it now?", heading level 2; "You studied N hours and finished N% of the plan." |
| 2 | החלקה | "Keep it as a memory", עם "It moves to your archive." כחלק מהשם; "Keep it open for a retake"; "Delete it" |
| 3 | הקשה כפולה על "Keep it as a memory" | "‹מבחן› is in full bloom. I’ve moved it to your archive.", ו-"Undo". הפרח שנפתח הוא קישוט ולא נקרא |
| 4 | הקשה כפולה על "Keep it open for a retake" | "I’ll keep everything for ‹מבחן› safe and quiet…"; "I have the date", button |
| 5 | במסך מבחן שמחכה (`pending`) | "You made it through ‹מבחן›…", ו-"Choose", button |
| 6 | במסך מבחן שמחכה למועד ב' | "‹מבחן› is waiting for its retake."; "I’m keeping its 3 files and 17 tasks for the retake."; "Plan the retake", ‏"Keep it as a memory" (עם "It moves to your archive."), "Delete it" |
| 7 | הקשה כפולה על "Plan the retake" | "When is the retake?", heading level 2; "Retake date" במקטעים; "How did the first sitting go? (optional)" עם "Your grade, from 0 to 100."; "What felt hard?" והנושאים כתיבות סימון; "Anything else that felt hard? (optional)", שדה של כמה שורות; "Plan my retake" |
| 8 | ציון לא תקין | "Enter a whole number from 0 to 100." נשמע, ומקושר לשדה |
| 9 | אחרי "Plan my retake" | "Planning…", ואז "I’ve put the practice exams first, then ‹נושאים›." |
| 10 | מבחן סגור (`done`) | "‹מבחן› is in full bloom."; "You closed it on ‹תאריך›."; אין פקדי עריכה |

## 16. התקדמות (`/progress`)

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | rotor לכותרות | "Progress", heading level 1; הכותרות של הקטעים ("Level", ‏"Study streak", ‏"Badges", ‏"Archive") כ-heading level 2 |
| 2 | החלקה על הגן | כל פריט בשם שלו: הצמח שבמרכז ("A seed"), צמח לכל מבחן (שם המבחן), אבן לכל תג ("First step", ‏"10 blocks"), הרצף ("4-day streak") |
| 3 | הקשה כפולה על פריט בגן | הסיפור שלו נשמע בלי להזיז את הפוקוס (הכיתוב שמתחת לגן) |
| 4 | החלקה | הרמה: "Level 2", ‏"N of M XP", ‏"N blocks done". הטבעת נשמעת עם ערך במילים, לא כאחוז בלבד |
| 5 | החלקה | הרצף: "Current streak", ‏"Longest streak", והמשפט ("You studied today.") |
| 6 | החלקה | 14 הימים: המשפט המסכם ("N study days in the last 14 days."), בלי 14 פריטים של אות אחת |
| 7 | החלקה | התגים: "N of M earned"; "Earned" ו-"Next up", heading level 3 (לכל תג הבא: "N of M", כמדד ולא כפס טעינה); "See all 18 badges", button, עם expanded או collapsed |
| 8 | החלקה | "Archive": לכל מבחן השם, "Closed on ‹תאריך›", ‏"N hours studied, N% of the plan" |

## 17. הגדרות (`/settings`)

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | rotor לכותרות | "Settings", heading level 1; "Study preferences", ‏"Busy time", ‏"Reminders", ‏"Appearance", ‏"Account", heading level 2 |
| 2 | החלקה | שבע שורות שנפתחות, כל אחת עם הערך שלה: "Hours a day, 4 hours"; "When you study, Morning, Afternoon"; "Me time every day, Off"; "Rest days before an exam, 1 day"; "Your day, 07:30–23:30"; "Time before you start studying", עם collapsed; ואחרונה "How much you finish, About 70%" (או "Too early to say" לפני מדידה), עם collapsed |
| 2א | פותחים "How much you finish" | טקסט בלבד, פסקה לכל משפט: "You usually finish about 70% of what I plan, going by the blocks you mark done.", ‏"I still plan your full hours. When that’s more than your usual pace covers for an exam, I’ll say so on its page." ועם חלון מועדף גם "You get the most done in the evening.". אין מתג, שדה או כפתור בתוך השורה: ההחלקה הבאה מגיעה ל-"Busy time". לפני מדידה: רק "Once I’ve seen a few recent study days, …", בלי אף מספר |
| 3 | פותחים "Your day" | "Wake-up time" ו-"Bedtime", כל אחד במקטעי "hour" ו-"minute" |
| 4 | "Save" | "Saved", ואחריו ההצעה: "Your preferences changed. Should I update your plan to match?" |
| 5 | החלקה | "Busy time, 3 busy times", button עם expanded; "Add", button; כל זמן תפוס ככפתור בשם, בימים ובשעות; "Update from a photo of my timetable", button |
| 6 | מוחקים זמן תפוס | "Busy time removed", ו-"Undo" |
| 7 | החלקה | "Reminders, Not on this device" (או "On", ‏"Off"), button עם collapsed. בפנים: "Reminders on this device" והמתג; ב-Safari בלי התקנה: ההסבר "On iPhone and iPad, reminders work only when you open the app from your Home Screen." והצעדים כרשימה |
| 8 | החלקה | "Appearance, Day", button. בפנים: "Theme", עם "Auto", ‏"Day", ‏"Dusk" והנבחרת. אחרי בחירה, המשפט שמתחת נשמע בלי לגעת ("I’ll keep Dusk on, even when your device is in light mode.") |
| 9 | החלקה | "Export your data", button עם collapsed; בפנים ההסבר ו-"Download the file" |
| 10 | החלקה | "Delete my account", link |

## 18. מחיקת חשבון (`/settings/delete-account`)

| # | מה עושים | מה אמור להישמע |
| --- | --- | --- |
| 1 | rotor לכותרות | "Delete your account", heading level 1; "What I’ll delete", heading level 2 |
| 2 | קריאה מההתחלה | "I delete everything the moment you confirm. There’s no way to undo it and no grace period."; שש השורות כרשימה |
| 3 | בסדר הקריאה שבראש המסמך | אין "Ask Archi" במסך הזה (בכוונה: אין עוגן ליד טופס מחיקה) |
| 4 | החלקה | "Want to keep a copy? I can give you your data first."; "Export your data", link |
| 5 | החלקה | "To confirm, type the word “delete”", text field |
| 6 | החלקה | "Delete my account for good", button, dimmed עד שהמילה הוקלדה. אחרי ההקלדה הוא נשמע כזמין |
| 7 | החלקה | "Back to settings", link |
| 8 | אחרי המחיקה | "Your account is deleted", heading level 1; "I’ve deleted all your data."; "Back to sign-in" |

---

## מה S29 לא יכול היה לבדוק, ו-S17 חייב

כל אלה דורשים מכשיר אמיתי. לכל פריט: מה בודקים, ומה נחשב עובר.

| # | מה | איך בודקים | עובר כש- |
| --- | --- | --- | --- |
| 1 | **הסרגל התחתון מעל פס הבית** | באייפון עם פס בית, ב-Safari ובאפליקציה המותקנת: שלושת היעדים, והבר "Today’s blocks" ו-"Ask Archi" שמעליהם | שום יעד לא מתחת לפס הבית, והחלקה מהקצה התחתון לא מפעילה יעד בטעות |
| 2 | **גיליון מול המקלדת** | בגיליון עם שדה ("What should I keep free?", ‏"When is the retake?", "New exam"): מקישים על שדה, והמקלדת עולה | השדה שבפוקוס, הכותרת של הגיליון והכפתור הראשי נשארים בהישג (הגיליון מתכווץ ל-85% מהחלון הנראה ונגלל בתוכו); המקלדת לא מכסה את השדה |
| 3 | **העוגן של Archi מול המקלדת** | מסך עם שדה ועם עוגן (הגדרות, "New exam") | העוגן לא עולה על השדה שמקלידים בו ולא על הכפתור הראשי |
| 4 | **מקטעי השעה ב-`TimeField` וב-`DatePicker`** | במגע בלי VoiceOver: הקשה על השדה, מעבר בין "hour" ל-"minute", הקלדה. עם VoiceOver: החלקה למעלה ולמטה על מקטע | הקשה בכל מקום בשדה מעבירה פוקוס למקטע; אפשר לעבור בין המקטעים ולהקליד בשניהם; VoiceOver אומר את שם המקטע ואת הערך אחרי כל שינוי |
| 5 | **הכפתור הדבוק "Plan the retake"** (ו-"Continue" באונבורדינג) | במסך מבחן שמחכה למועד ב', באייפון עם פס בית | הכפתור כולו מעל פס הבית, לא מכסה את השורה האחרונה כשגוללים עד הסוף, ו-VoiceOver מגיע אליו בסדר שבו הוא נראה |
| 6 | **פס המצב בערב באפליקציה מותקנת** | אפליקציה מותקנת, ערכת Dusk (ידנית, ואחר כך Auto עם המכשיר במצב כהה) | השעון והסוללה קריאים על הרקע הכהה, ואין פס בהיר מעל המסך. גם מסך הפתיחה: הוא בהיר לרגע (המניפסט לא משתנה לפי המכשיר; מגבלה ידועה, 2.10) |
| 7 | **ה-callout של לחיצה ארוכה** | ביומן, לחיצה ארוכה על בלוק (תחילת גרירה), על קישור ועל Archi | לא נפתח התפריט של iOS (העתקה, תצוגה מקדימה) ולא נבחר טקסט; הגרירה מתחילה |
| 8 | **ההכרזה החוזרת של הבלוקים** | ביומן עם VoiceOver: עוברים על חמישה בלוקים ברצף, ומזיזים בלוק במקלדת של VoiceOver | הרמז "Press Enter for actions…" נשמע פעם אחת לכל בלוק ולא חוזר בכל תזוזה; בזמן הזזה נשמעים רק הטווח החדש והמצב ("12:15–13:15, free") |
| 9 | **ה-toast עם "Undo" כשגיליון פתוח** | מסמנים בלוק כ-Done כך שגיליון החגיגה נפתח (או פותחים גיליון מיד אחרי פעולה שיש לה Undo). ה-toast עולה לראש המסך. מנסים להגיע ל-"Undo" בהחלקה, ובמקלדת חיצונית ב-Tab וב-F6 | אפשר להגיע ל-"Undo" ול-"Close" של ה-toast בלי לסגור את הגיליון, לפני שעוברות 10 השניות. **ידוע מ-S29:** במעבר Tab אי אפשר; הגיליון מחזיק את הפוקוס, וה-toast מחוץ לו (שישה פריטי `unreached` ב-`keys.md`, כולם ב-scene ‏`calendar-sheet-toast`). לא נבדק אם VoiceOver או F6 מגיעים אליו. אם לא, זה באג: פעולה שיש לה ביטול, ואין דרך לבטל אותה בלי מגע |
| 10 | **נעילת הגלילה, שומר הקליק והחלקה** | ביומן במגע: גרירה של בלוק, החלקה שמאלה על בלוק, הקשה מיד אחרי גרירה | הדף לא נגלל בזמן גרירה; הקשה אחרי גרירה לא פותחת גיליון בטעות; להחלקה יש חלופה בגיליון הפעולות, ו-VoiceOver מגיע אליה |
| 11 | **סדר הקריאה מול מה שרואים** | בכל מסך שבשלד: הניווט נקרא ראשון אף שהוא בתחתית, והבר "Today’s blocks" לפני הבלוקים | מי שמשתמש ב-VoiceOver מבין איפה הוא; אם הסדר מבלבל במכשיר, זה ממצא (S29 מדד רק שהסדר קבוע ושאין עצירה מוסתרת) |
| 12 | **אייקון האפליקציה** | מתקינים למסך הבית (iOS), ובאנדרואיד עם מסכה עגולה | הפנים של Archi במרכז ולא נחתכות. **ידוע מ-S29:** ב-`maskable-512` הכדור והיד בקצה הימני, מחוץ לעיגול הבטוח; הפנים בפנים |
| 13 | **כותרות ה-Push של בוקר המבחן ושל הסגירה עם שם מבחן בעברית** | מבחן עם שם בעברית וב-`start_time`; מחכים לתזכורת של בוקר המבחן ("‹שם› starts at 09:00.") ולהתראת הסגירה, ב-iOS (אפליקציה מותקנת), ב-Android וב-macOS (Safari או Chrome) | הכותרת מוצגת משמאל לימין, השם העברי במקומו בתוך המשפט האנגלי והשעה בסוף, ותווי הבידוד (U+2068 ו-U+2069) לא נראים כתווים גלויים (ריבועים או סימני שאלה) בשום פלטפורמה |
