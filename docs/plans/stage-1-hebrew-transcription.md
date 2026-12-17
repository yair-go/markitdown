# שלב 1: תמלול עברי בממיר ה-Web

תוכנית מאושרת (2026-12-17) להוספת תמלול של קובצי אודיו ווידאו לטקסט עברי בתוך ה-Markdown
של `apps/web-converter`.

## רקע
- ב-upstream (`packages/markitdown`) יש `AudioConverter` שמשתמש ב-`SpeechRecognition` ושולח
  את האודיו ל-Web Speech API החינמי של Google. ברירת המחדל `en-US`; פרמטר `language` עובר
  מ-`convert_stream(..., language=...)` עד `recognize_google`. אין חותמות זמן, וקטעים ארוכים
  מכדקה נכשלים. קטע בלי דיבור זורק שגיאה שלא נתפסת שם.
- המחשב הראשי: GPU קטן (2GB). מחשב נוסף עם RTX 3080 (10GB) ירוץ בנפרד, בלי חיבור ברשת.

## החלטות
- שירות תמלול בקונטיינר נפרד (`transcriber`), שהאתר מדבר איתו ברשת הפנימית של Compose.
- בחירה בממשק:
  - מודל מקומי CPU: רק `ivrit-ai/whisper-large-v3-turbo-ct2` (int8).
  - מודל מקומי GPU: טורבו, או המלא `ivrit-ai/whisper-large-v3-ct2` (מושבת בכרטיס עם פחות מכ-5GB).
  - Google החינמי: ffmpeg חותך לקטעי wav של 55 שניות, וכל קטע עובר דרך
    `md.convert_stream(..., language="he-IL")` של upstream.
- תיבת "חותמות זמן"; מוסתרת כשנבחר Google.
- הקלטות עד שעה ויותר: job ברקע עם התקדמות וביטול.
- פורמטים: אודיו נפוץ (mp3, wav, m4a, ogg/opus, flac, webm, aac) ווידאו (mp4, mkv, mov, webm, avi).
- faster-whisper בלי torch. GPU דרך extras של uv: `cpu` / `gpu` (ספריות cuBLAS ו-cuDNN 9).

## שלבים
1. שירות `transcriber/`: API של jobs (יצירה, התקדמות עם קטעים חלקיים, ביטול), ffmpeg לשליפת
   אודיו, מנוע ivrit-ai על CPU. המודלים נשמרים ב-volume משותף.
2. מנוע Google עם קטעים של 55 שניות.
3. GPU: extra בשם `gpu`, `docker-compose.gpu.yml` עם `gpus`, ונקודת `/health` שמדווחת GPU וזיכרון.
4. ממשק ו-proxy: Blueprint (`transcription.py`) שמעביר קבצים ל-transcriber כ-stream (עד 4GB),
   `static/transcribe.js`, אזור תמלול ב-`index.html`. קבצי אודיו/וידאו שנגררים עוברים לתמלול.
   שתי שורות ב-`app.py` לרישום ה-Blueprint.
5. הוספת `transcriber` לשני קובצי ה-compose.
6. README ו-commit.

## מה רץ איפה
- המחשב הראשי: כתיבת קבצים, `uv lock`, build ב-Docker, בדיקה עם הקלטה קצרה בשלושת המנועים.
- מחשב ה-3080: `docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d --build`, בנפרד.

## כללים
- commit אחרי שלב שעובד; push רק ל-`fork` ורק אחרי אישור.
- לא נוגעים בקבצי upstream.
