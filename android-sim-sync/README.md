# Android SIM Auto-Sync Setup (Hands-Free Mobile SIM Recording)

For Parivar Saathi counsellors taking calls on regular Android SIM phones (Samsung, Xiaomi/Redmi, OnePlus, Oppo, Vivo, Realme):

## Step 1: Turn On Built-In Auto Call Recording (One-Time)
- **Samsung**: Phone app → ⋮ Settings → **Record calls** → Turn on **Auto record calls** (`All calls`). Saves to `/Recordings/Call/`.
- **Xiaomi / Redmi / Poco**: Phone app → Settings → **Call recording** → Turn on **Record calls automatically**. Saves to `/MIUI/sound_recorder/call_rec/`.
- **OnePlus / Oppo / Realme**: Dialer → Settings → **Call recording** → **Always record**. Saves to `/Music/Recordings/Call Recordings/`.

## Step 2: Run Automatic Background Upload (Choose Either Option)

### Option A — Instant Setup with Termux (No Compiling Needed, 2 Minutes)
1. Install **Termux** (from F-Droid) on the agent's Android phone and run:
   ```bash
   termux-setup-storage
   pkg install curl
   ```
2. Copy `sim-autosync.sh` to the phone and start it:
   ```bash
   SERVER_URL="https://your-parivar-saathi-server.com" \
   API_SECRET="parivar-saathi-secret" \
   AGENT_NAME="Ritu Sen" \
   bash sim-autosync.sh
   ```
3. Every time a SIM call finishes, it automatically uploads the audio, extracts the caller's phone number from the filename, auto-detects **Hindi / Bengali**, transcribes Counsellor vs. Caller, and shows up in the Parivar Saathi app!

### Option B — Native Android Companion App (Kotlin)
Drop `CallRecordingSyncWorker.kt` (`CallEndReceiver` + `CallRecordingSyncWorker`) into an Android Studio Kotlin project with permissions:
- `READ_PHONE_STATE`
- `READ_MEDIA_AUDIO` (Android 13+) / `READ_EXTERNAL_STORAGE` (Android 12 and below)
- `INTERNET`
