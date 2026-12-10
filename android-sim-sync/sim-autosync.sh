#!/data/data/com.termux/files/usr/bin/bash
# Parivar Saathi — Hands-Free Android SIM Call Recording Auto-Uploader
# Watches your Android phone's built-in Call Recordings folder and automatically
# uploads every finished SIM call to your Parivar Saathi server (with Auto Hindi/Bengali AI!).

SERVER_URL="${SERVER_URL:-http://192.168.1.100:8787}"
API_SECRET="${API_SECRET:-parivar-saathi-secret}"
AGENT_NAME="${AGENT_NAME:-Ritu Sen}"
STATE_FILE="$HOME/.parivar_saathi_uploaded.log"

touch "$STATE_FILE"

# Common Indian Android built-in call recording directories (Samsung, Xiaomi/MIUI, OnePlus, Vivo, Oppo, Realme)
WATCH_DIRS=(
  "/sdcard/Recordings/Call"
  "/sdcard/MIUI/sound_recorder/call_rec"
  "/sdcard/Music/Recordings/Call Recordings"
  "/sdcard/Record/Call"
  "/sdcard/Sounds/CallRecord"
  "/sdcard/Call"
)

echo "Parivar Saathi SIM Auto-Sync started..."
echo "Target Server: $SERVER_URL/api/sim-upload"
echo "Agent: $AGENT_NAME"

while true; do
  for dir in "${WATCH_DIRS[@]}"; do
    [ -d "$dir" ] || continue
    while IFS= read -r -d '' file; do
      # Skip files already uploaded
      if grep -Fxq "$file" "$STATE_FILE"; then
        continue
      fi

      # Ensure file finished writing (size unchanged over 2 seconds)
      size1=$(stat -c%s "$file" 2>/dev/null || echo 0)
      sleep 2
      size2=$(stat -c%s "$file" 2>/dev/null || echo 0)
      if [ "$size1" -eq 0 ] || [ "$size1" -ne "$size2" ]; then
        continue
      fi

      fname=$(basename "$file")
      echo "[$(date +%H:%M:%S)] Uploading SIM call: $fname"

      http_code=$(curl -sS -o /dev/null -w "%{http_code}" \
        -X POST "$SERVER_URL/api/sim-upload" \
        -H "Content-Type: audio/mp4" \
        -H "X-Api-Secret: $API_SECRET" \
        -H "X-Agent-Name: $AGENT_NAME" \
        -H "X-File-Name: $fname" \
        --data-binary "@$file")

      if [ "$http_code" = "200" ]; then
        echo "$file" >> "$STATE_FILE"
        echo "  -> Synced & auto-transcribed (HTTP 200)"
      else
        echo "  -> Upload failed (HTTP $http_code), will retry next cycle"
      fi
    done < <(find "$dir" -maxdepth 2 -type f \( -iname "*.m4a" -o -iname "*.mp3" -o -iname "*.wav" -o -iname "*.amr" -o -iname "*.aac" -o -iname "*.ogg" \) -mmin -60 -print0 2>/dev/null)
  done
  sleep 8
done
