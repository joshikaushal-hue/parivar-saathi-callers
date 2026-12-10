package com.parivarsaathi.callers;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.telephony.TelephonyManager;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@CapacitorPlugin(
    name = "SimCallSync",
    permissions = {
        @Permission(
            alias = "audioStorage",
            strings = {
                Manifest.permission.READ_MEDIA_AUDIO,
                Manifest.permission.READ_EXTERNAL_STORAGE
            }
        ),
        @Permission(
            alias = "phoneState",
            strings = { Manifest.permission.READ_PHONE_STATE }
        )
    }
)
public class SimCallSyncPlugin extends Plugin {

    private static final Set<String> AUDIO_EXTS = new HashSet<>(
        Arrays.asList("m4a", "mp3", "wav", "amr", "aac", "ogg", "3gp", "opus", "webm", "awb")
    );

    private static final String[] CANDIDATE_DIRS = new String[] {
        "Recordings/Call",
        "Recordings/Call Recordings",
        "MIUI/sound_recorder/call_rec",
        "Music/Recordings/Call Recordings",
        "Music/Recordings/Standard Recordings",
        "Record/Call",
        "Sounds/CallRecord",
        "Sounds/Call",
        "Call",
        "CallRecordings",
        "ACRCalls",
        "CubeCallRecorder/All"
    };

    private static final Pattern PHONE_PATTERN = Pattern.compile("(?:\\+?91[\\s-]?)?[6-9]\\d{9}");
    private static final Pattern MIUI_NAME_PATTERN = Pattern.compile("^([^(_@]+)\\(\\+?[\\d\\s-]+\\)");

    private BroadcastReceiver phoneStateReceiver;
    private String lastPhoneState = TelephonyManager.EXTRA_STATE_IDLE;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    public void load() {
        super.load();
        registerCallStateReceiver();
    }

    @Override
    protected void handleOnDestroy() {
        unregisterCallStateReceiver();
        super.handleOnDestroy();
    }

    private void registerCallStateReceiver() {
        if (phoneStateReceiver != null) return;
        phoneStateReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (intent == null || !TelephonyManager.ACTION_PHONE_STATE_CHANGED.equals(intent.getAction())) {
                    return;
                }
                String state = intent.getStringExtra(TelephonyManager.EXTRA_STATE);
                if (state == null) return;

                boolean wasInCall =
                    TelephonyManager.EXTRA_STATE_OFFHOOK.equals(lastPhoneState) ||
                    TelephonyManager.EXTRA_STATE_RINGING.equals(lastPhoneState);
                lastPhoneState = state;

                if (wasInCall && TelephonyManager.EXTRA_STATE_IDLE.equals(state)) {
                    // Wait 4 seconds for the phone dialer to finalize and flush the recording file
                    mainHandler.postDelayed(() -> {
                        JSObject payload = new JSObject();
                        payload.put("timestamp", System.currentTimeMillis());
                        notifyListeners("callEnded", payload, true);
                    }, 4000);
                }
            }
        };

        try {
            IntentFilter filter = new IntentFilter(TelephonyManager.ACTION_PHONE_STATE_CHANGED);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                getContext().registerReceiver(phoneStateReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                getContext().registerReceiver(phoneStateReceiver, filter);
            }
        } catch (Exception ignored) {
            // Receiver registration may fail if permission not yet granted
        }
    }

    private void unregisterCallStateReceiver() {
        if (phoneStateReceiver != null) {
            try {
                getContext().unregisterReceiver(phoneStateReceiver);
            } catch (Exception ignored) {}
            phoneStateReceiver = null;
        }
    }

    private boolean hasAudioStoragePermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return getContext().checkSelfPermission(Manifest.permission.READ_MEDIA_AUDIO)
                == android.content.pm.PackageManager.PERMISSION_GRANTED;
        }
        return getContext().checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE)
            == android.content.pm.PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasPhoneStatePermission() {
        return getContext().checkSelfPermission(Manifest.permission.READ_PHONE_STATE)
            == android.content.pm.PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject res = new JSObject();
        res.put("available", true);
        res.put("audioStorageGranted", hasAudioStoragePermission());
        res.put("phoneStateGranted", hasPhoneStatePermission());
        res.put("sdkInt", Build.VERSION.SDK_INT);
        res.put("manufacturer", Build.MANUFACTURER);
        res.put("model", Build.MODEL);
        call.resolve(res);
    }

    @PluginMethod
    public void requestAllPermissions(PluginCall call) {
        if (hasAudioStoragePermission() && hasPhoneStatePermission()) {
            getStatus(call);
            return;
        }
        requestPermissionForAliases(
            new String[] { "audioStorage", "phoneState" },
            call,
            "onPermissionsResult"
        );
    }

    @PermissionCallback
    private void onPermissionsResult(PluginCall call) {
        unregisterCallStateReceiver();
        registerCallStateReceiver();
        getStatus(call);
    }

    @PluginMethod
    public void scanRecordings(PluginCall call) {
        if (!hasAudioStoragePermission()) {
            call.reject("Audio storage permission not granted. Tap 'Grant Permissions' first.");
            return;
        }

        long lookbackHours = call.getInt("lookbackHours", 48);
        int limit = call.getInt("limit", 15);
        long cutoffMs = System.currentTimeMillis() - (lookbackHours * 3600_000L);

        Map<String, JSObject> foundMap = new HashMap<>();

        // 1. Query Android MediaStore.Audio (works reliably on Android 13/14/15 Scoped Storage)
        scanViaMediaStore(cutoffMs, foundMap);

        // 2. Also scan well-known Indian OEM call recording folders directly
        scanKnownDirectories(cutoffMs, foundMap);

        List<JSObject> items = new ArrayList<>(foundMap.values());
        Collections.sort(items, new Comparator<JSObject>() {
            @Override
            public int compare(JSObject a, JSObject b) {
                long ta = a.optLong("lastModified", 0L);
                long tb = b.optLong("lastModified", 0L);
                return Long.compare(tb, ta);
            }
        });

        JSArray resultArr = new JSArray();
        int count = Math.min(items.size(), limit);
        for (int i = 0; i < count; i++) {
            resultArr.put(items.get(i));
        }

        JSObject out = new JSObject();
        out.put("recordings", resultArr);
        out.put("totalFound", items.size());
        out.put("scannedAt", System.currentTimeMillis());
        call.resolve(out);
    }

    private void scanViaMediaStore(long cutoffMs, Map<String, JSObject> foundMap) {
        ContentResolver resolver = getContext().getContentResolver();
        Uri collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;

        List<String> cols = new ArrayList<>(Arrays.asList(
            MediaStore.Audio.Media._ID,
            MediaStore.Audio.Media.DISPLAY_NAME,
            MediaStore.Audio.Media.SIZE,
            MediaStore.Audio.Media.DATE_MODIFIED,
            MediaStore.Audio.Media.MIME_TYPE,
            MediaStore.Audio.Media.DURATION
        ));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            cols.add(MediaStore.Audio.Media.RELATIVE_PATH);
        } else {
            cols.add(MediaStore.Audio.Media.DATA);
        }

        String selection = MediaStore.Audio.Media.DATE_MODIFIED + " >= ?";
        String[] selectionArgs = new String[] { String.valueOf(cutoffMs / 1000L) };
        String sortOrder = MediaStore.Audio.Media.DATE_MODIFIED + " DESC";

        try (Cursor cursor = resolver.query(
            collection,
            cols.toArray(new String[0]),
            selection,
            selectionArgs,
            sortOrder
        )) {
            if (cursor == null) return;
            int idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
            int nameCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DISPLAY_NAME);
            int sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.SIZE);
            int modCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DATE_MODIFIED);
            int mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.MIME_TYPE);
            int durCol = cursor.getColumnIndex(MediaStore.Audio.Media.DURATION);
            int pathCol = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? cursor.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH)
                : cursor.getColumnIndex(MediaStore.Audio.Media.DATA);

            while (cursor.moveToNext()) {
                long id = cursor.getLong(idCol);
                String name = cursor.getString(nameCol);
                long size = cursor.getLong(sizeCol);
                long modMs = cursor.getLong(modCol) * 1000L;
                String mime = cursor.getString(mimeCol);
                long durMs = durCol >= 0 ? cursor.getLong(durCol) : 0L;
                String relPath = pathCol >= 0 ? cursor.getString(pathCol) : "";

                if (name == null || size < 1024) continue;
                String pathLower = (relPath != null ? relPath : "").toLowerCase(Locale.ROOT);
                String nameLower = name.toLowerCase(Locale.ROOT);

                boolean looksLikeCallRec =
                    pathLower.contains("call") ||
                    pathLower.contains("record") ||
                    pathLower.contains("sound_recorder") ||
                    pathLower.contains("acr") ||
                    nameLower.contains("call") ||
                    PHONE_PATTERN.matcher(name).find();

                if (!looksLikeCallRec) continue;

                Uri contentUri = ContentUris.withAppendedId(collection, id);
                String key = nameLower + "_" + size;
                JSObject obj = buildRecordingObj(
                    "ms-" + id,
                    name,
                    "",
                    contentUri.toString(),
                    size,
                    modMs,
                    mime != null ? mime : guessMime(name),
                    (int) Math.round(durMs / 1000.0)
                );
                foundMap.put(key, obj);
            }
        } catch (Exception ignored) {
            // Fall through to filesystem scan
        }
    }

    private void scanKnownDirectories(long cutoffMs, Map<String, JSObject> foundMap) {
        File root = Environment.getExternalStorageDirectory();
        if (root == null || !root.exists()) return;

        for (String rel : CANDIDATE_DIRS) {
            File dir = new File(root, rel);
            if (!dir.exists() || !dir.isDirectory()) continue;
            File[] files = dir.listFiles();
            if (files == null) continue;
            for (File f : files) {
                if (!f.isFile() || f.length() < 1024) continue;
                if (f.lastModified() < cutoffMs) continue;
                String ext = getExt(f.getName());
                if (!AUDIO_EXTS.contains(ext)) continue;

                String key = f.getName().toLowerCase(Locale.ROOT) + "_" + f.length();
                if (!foundMap.containsKey(key)) {
                    JSObject obj = buildRecordingObj(
                        "fs-" + Math.abs(f.getAbsolutePath().hashCode()),
                        f.getName(),
                        f.getAbsolutePath(),
                        "",
                        f.length(),
                        f.lastModified(),
                        guessMime(f.getName()),
                        0
                    );
                    foundMap.put(key, obj);
                }
            }
        }
    }

    private JSObject buildRecordingObj(
        String id,
        String name,
        String filePath,
        String contentUri,
        long size,
        long lastModified,
        String mimeType,
        int durationSec
    ) {
        String base = name.contains(".") ? name.substring(0, name.lastIndexOf('.')) : name;
        String phone = "";
        Matcher pm = PHONE_PATTERN.matcher(base);
        if (pm.find()) {
            phone = pm.group().replaceAll("\\s+", "");
        }

        String callerName = "";
        Matcher mm = MIUI_NAME_PATTERN.matcher(base);
        if (mm.find()) {
            callerName = mm.group(1).replaceAll("(?i)^Call\\s*recording\\s*", "").trim();
        } else {
            String cleaned = base
                .replaceAll("(?i)^Call\\s*recording\\s*", "")
                .replaceAll("(?:\\+?91[\\s-]?)?[6-9]\\d{9}", "")
                .replaceAll("[_-]?\\d{6,14}", "")
                .replaceAll("[_-]+", " ")
                .trim();
            if (cleaned.length() >= 2) {
                callerName = cleaned;
            }
        }

        JSObject obj = new JSObject();
        obj.put("id", id);
        obj.put("fingerprint", name.toLowerCase(Locale.ROOT) + "_" + size);
        obj.put("name", name);
        obj.put("filePath", filePath);
        obj.put("contentUri", contentUri);
        obj.put("size", size);
        obj.put("lastModified", lastModified);
        obj.put("mimeType", mimeType);
        obj.put("durationSec", durationSec);
        obj.put("parsedPhone", phone);
        obj.put("parsedCallerName", callerName);
        return obj;
    }

    @PluginMethod
    public void readRecordingBase64(PluginCall call) {
        String contentUriStr = call.getString("contentUri", "");
        String filePath = call.getString("filePath", "");

        if ((contentUriStr == null || contentUriStr.isEmpty()) && (filePath == null || filePath.isEmpty())) {
            call.reject("Missing contentUri or filePath");
            return;
        }

        try {
            InputStream input = null;
            if (contentUriStr != null && !contentUriStr.isEmpty()) {
                input = getContext().getContentResolver().openInputStream(Uri.parse(contentUriStr));
            } else if (filePath != null && !filePath.isEmpty()) {
                input = new FileInputStream(new File(filePath));
            }
            if (input == null) {
                call.reject("Unable to open recording stream");
                return;
            }

            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            int total = 0;
            int maxBytes = 18 * 1024 * 1024;
            int read;
            while ((read = input.read(buffer)) != -1) {
                total += read;
                if (total > maxBytes) {
                    input.close();
                    call.reject("Recording exceeds 18 MB limit.");
                    return;
                }
                baos.write(buffer, 0, read);
            }
            input.close();

            String b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
            JSObject out = new JSObject();
            out.put("base64", b64);
            out.put("size", total);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Failed to read recording: " + e.getMessage());
        }
    }

    private static String getExt(String name) {
        int idx = name.lastIndexOf('.');
        if (idx < 0 || idx == name.length() - 1) return "";
        return name.substring(idx + 1).toLowerCase(Locale.ROOT);
    }

    private static String guessMime(String name) {
        String ext = getExt(name);
        switch (ext) {
            case "mp3":
                return "audio/mpeg";
            case "wav":
                return "audio/wav";
            case "m4a":
            case "mp4":
            case "aac":
                return "audio/mp4";
            case "ogg":
            case "opus":
                return "audio/ogg";
            case "webm":
                return "audio/webm";
            case "amr":
            case "awb":
                return "audio/amr";
            case "3gp":
                return "audio/3gpp";
            default:
                return "audio/mp4";
        }
    }
}
