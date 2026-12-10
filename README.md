# Parivar Saathi Callers — Mobile Bengali & Hindi Transcription PWA

A mobile-first Progressive Web App (PWA) tailored for **Parivar Saathi** callers and counsellors, built with first-class **Bengali (`bn-IN` / বাংলা)** and **Hindi (`hi-IN` / हिन्दी)** support.

## Highlights
- **One-Tap Hindi & Bengali Live Transcription**: Switch instantly between **हिन्दी**, **বাংলা**, and **English** right on the Live Call screen — even mid-call — with simultaneous audio recording (`IndexedDB`) and one-tap **Counsellor ↔ Caller** speaker tagging.
- **Upload Call Recordings**: Upload `MP3`, `WAV`, `M4A`, `OGG`, or `WebM` recordings from Exotel, MyOperator, or mobile call recorders and transcribe/diarize mixed Bengali/Hindi/Hinglish/Banglish calls with **Google Gemini AI** (recommended), **OpenAI Whisper**, or **Deepgram Nova-2**.
- **Parivar Saathi Caller Intake & Outcomes**: Capture Caller Name, Phone/WhatsApp, **City / District**, Case/Lead ID, Queue (`Fertility Counselling`, `OPD Camp`, `Clinic Referral`, `IVF / IUI Inquiry`, `Follow-up Care`), and Dispositions (`Counselling Done`, `OPD Camp Booked`, `Clinic Referred`, `Follow-up Scheduled`, `WhatsApp Sent`, `Closed`).
- **Bilingual Counselling QA Scorecard**: Built-in offline analyzer understands Hindi, Bengali, Hinglish, Banglish, and English empathy, greetings, privacy/free-counselling assurance, ethical guidance checks (flags improper 100% guarantee claims), and cost/distress alerts (`kharch`, `taka`, `খরচ`, `खर्च`, `miscarriage`, etc.).
- **Excel-Ready Bilingual Exports**: UTF-8 BOM `.CSV` exports render Hindi and Bengali scripts cleanly in Microsoft Excel, alongside `.TXT`, CRM `.JSON`, and printable PDF QA reports.

## Run Locally
```bash
npm install
npm run dev
```
