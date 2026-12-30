# תכנון שבת משפחתית

אפליקציית אינטרנט (HTML/JS) לתכנון שבת למשפחה המורחבת, עם סנכרון בזמן אמת בין המשתתפים.

## הרצה מקומית
פותחים את `index.html`. בלי הגדרת Firebase האפליקציה עובדת במצב מקומי (שמירה בדפדפן בלבד).

## הפעלת שיתוף (חינם)
1. ב-https://console.firebase.google.com יוצרים פרויקט (אפשר בלי Analytics).
2. **Build ← Firestore Database ← Create database** (Production mode, אזור `europe-west1` או קרוב).
3. **Build ← Authentication ← Get started ← Sign-in method ← Anonymous ← Enable**.
4. **Firestore ← Rules**: מדביקים את תוכן `firestore.rules` ולוחצים Publish.
5. **Project settings ← Your apps ← Web (`</>`)**: רושמים אפליקציה ומעתיקים את `firebaseConfig` אל `firebase-config.js`.
6. **Authentication ← Settings ← Authorized domains**: מוסיפים את `USERNAME.github.io`.

## פרסום ב-GitHub Pages
1. דוחפים את התיקייה לריפו ב-GitHub.
2. **Settings ← Pages ← Deploy from branch ← main / root**.
3. הקישור יהיה `https://USERNAME.github.io/REPO/`.

## שימוש
בפתיחה הראשונה נוצר חדר חדש עם קוד אקראי בכתובת (`#r=...`). לוחצים "🔗 שיתוף עם המשפחה" ושולחים את הקישור. כל מי שפותח אותו רואה ועורך את אותה תוכנית בזמן אמת.
לשבת חדשה: פותחים את האתר בלי `#r=...` בחלון פרטי, ונוצר חדר חדש.

## אבטחה
- הגישה רק למי שמחזיק בקישור (קוד של 20 תווים אקראיים).
- ה-`apiKey` של Firebase אינו סוד, והכללים ב-`firestore.rules` הם ההגנה.
- אל תשמרו מידע רגיש באמת באפליקציה.
