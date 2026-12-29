package br.app.chuvasp;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Scanner;
import org.json.JSONObject;

/** Roda com a tela apagada: confere a chuva e a rota na API e, na hora decidida, toca até alguém parar. */
public class AlarmService extends Service {

    private static final int CHECK_ID = 1, RING_ID = 2, CHANGE_ID = 3, TRIES = 3;
    private static final long RETRY_MS = 15_000, RING_MAX_MS = 10 * 60_000;

    private final Handler main = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock wake;
    private MediaPlayer player;
    private int volumeBefore = -1;
    private Vibrator vibrator;
    private boolean checking, ringing;

    @Override
    public void onCreate() {
        NotificationManager m = getSystemService(NotificationManager.class);
        m.createNotificationChannel(new NotificationChannel("check", "Conferência da chuva", NotificationManager.IMPORTANCE_LOW));
        NotificationChannel change = new NotificationChannel("change", "Mudança no despertador", NotificationManager.IMPORTANCE_DEFAULT);
        change.setSound(null, null); // chega de madrugada: aparece, mas não acorda
        m.createNotificationChannel(change);
        NotificationChannel ring = new NotificationChannel("ring", "Despertador", NotificationManager.IMPORTANCE_HIGH);
        ring.setSound(null, null); // quem toca é o serviço, no volume de alarme
        m.createNotificationChannel(ring);
        wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "chuva:alarm");
        wake.setReferenceCounted(false);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? "" : String.valueOf(intent.getAction());
        wake.acquire(RING_MAX_MS + 60_000);
        if (action.equals(Alarms.RING)) ring();
        else if (action.equals(Alarms.CHECK)) check();
        else if (!checking || ringing) stopSelf();
        return START_REDELIVER_INTENT;
    }

    private Notification.Builder note(String channel, String title, String text) {
        return new Notification.Builder(this, channel).setSmallIcon(R.drawable.ic_alarm).setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text)).setOngoing(true);
    }

    private void check() {
        if (ringing) return;
        startForeground(CHECK_ID, note("check", "Conferindo a chuva no caminho", "Leva alguns segundos.").build());
        if (checking) return;
        if (!Alarms.isSet(this)) {
            stopSelf();
            return;
        }
        checking = true;
        String url = Alarms.prefs(this).getString("url", "");
        int planned = Alarms.prefs(this).getInt("minutes", 0);
        long before = Alarms.prefs(this).getLong("ringAt", 0);
        // vale desde já: se o Android encerrar o app no meio da consulta, fica a última conta feita
        String failed = "Não deu para conferir a chuva";
        Alarms.decide(this, planned, failed, "A previsão não respondeu. Vale a última conferência" + (planned > 0 ? ": " + planned + " min antes por causa da chuva." : "."));
        new Thread(() -> {
            JSONObject r = null;
            for (int i = 0; i < TRIES && r == null; i++) {
                try {
                    if (i > 0) Thread.sleep(RETRY_MS);
                    r = ask(url + "&in=" + Math.max(0, Math.min(1440, (Alarms.prefs(this).getLong("wakeAt", 0) - System.currentTimeMillis()) / 60_000)));
                } catch (Exception e) {
                    android.util.Log.w("Chuva", "conferência falhou", e);
                }
            }
            JSONObject answer = r;
            main.post(() -> {
                checking = false;
                if (ringing) return;
                // isSet: a pessoa pode ter desligado o despertador durante a consulta
                if (Alarms.isSet(this)) {
                    if (answer != null) Alarms.decide(this, answer.isNull("minutes") ? planned : answer.optInt("minutes"), answer.optString("title"), answer.optString("text"));
                    tell(before, answer == null ? failed : answer.optString("title"), answer == null ? "" : answer.optString("text"));
                }
                stopSelf();
            });
        }).start();
    }

    /** Guarda a conferência no histórico e, se o horário mudou, avisa. */
    private void tell(long before, String found, String why) {
        SharedPreferences p = Alarms.prefs(this);
        if (p.getBoolean("test", false)) return;
        long ringAt = p.getLong("ringAt", 0);
        if (ringAt == before) {
            Alarms.log(this, found, "Continua às " + Alarms.clock(ringAt) + ".", false);
            return;
        }
        String title = "Despertador " + (ringAt == p.getLong("wakeAt", 0) ? "voltou para " : "mudou para ") + Alarms.clock(ringAt);
        String text = "Era " + Alarms.clock(before) + ". " + Alarms.leave(this) + why;
        Alarms.log(this, title, text, true);
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        getSystemService(NotificationManager.class).notify(CHANGE_ID, note("change", title, text).setOngoing(false).setAutoCancel(true).setContentIntent(open).build());
    }

    /** Quando a fonte da previsão recusa o servidor, ele devolve em direct o endereço para o aparelho perguntar. */
    private static JSONObject ask(String url) throws Exception {
        JSONObject first = new JSONObject(call(url + "&direct=1", null));
        if (!first.has("direct")) return first;
        String body = null;
        try {
            body = "{\"grid\":" + call(first.getJSONObject("direct").getString("grid"), null) + "}";
        } catch (Exception e) {
            android.util.Log.w("Chuva", "previsão direta falhou", e);
        }
        return new JSONObject(call(url, body));
    }

    private static String call(String url, String body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15_000);
        c.setReadTimeout(75_000); // o servidor gratuito dorme e leva até 1 minuto para acordar
        try {
            if (body != null) {
                c.setDoOutput(true);
                c.setRequestProperty("content-type", "application/json");
                try (OutputStream out = c.getOutputStream()) {
                    out.write(body.getBytes(StandardCharsets.UTF_8));
                }
            }
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            try (InputStream in = c.getInputStream(); Scanner s = new Scanner(in, "UTF-8").useDelimiter("\\A")) {
                return s.next();
            }
        } finally {
            c.disconnect();
        }
    }

    private void ring() {
        if (ringing) return;
        ringing = true;
        // com dois avisos do app, o Android 16 junta os dois num grupo e não acende a tela
        getSystemService(NotificationManager.class).cancel(CHANGE_ID);
        if (Alarms.isSet(this)) Alarms.rang(this);
        SharedPreferences p = Alarms.prefs(this);
        PendingIntent screen = PendingIntent.getActivity(this, 0, new Intent(this, AlarmActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 0, new Intent(this, AlarmService.class).setAction(Alarms.STOP), PendingIntent.FLAG_IMMUTABLE);
        startForeground(RING_ID, note("ring", p.getString("lastTitle", ""), p.getString("lastText", ""))
            .setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(screen).setFullScreenIntent(screen, true)
            .addAction(new Notification.Action.Builder(null, "Parar", stop).build()).build());
        play();
        vibrator = getSystemService(Vibrator.class);
        vibrator.vibrate(VibrationEffect.createWaveform(new long[] { 0, 600, 600 }, 0), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
        main.postDelayed(this::stopSelf, RING_MAX_MS);
    }

    /** O toque do celular; se ele não abrir (apagado, sem permissão, aparelho ainda bloqueado), o som que vem no app. */
    private void play() {
        AudioManager audio = getSystemService(AudioManager.class);
        if (audio.getStreamVolume(AudioManager.STREAM_ALARM) == 0) {
            volumeBefore = 0;
            audio.setStreamVolume(AudioManager.STREAM_ALARM, audio.getStreamMaxVolume(AudioManager.STREAM_ALARM) / 2, 0);
        }
        if (!play(Settings.System.DEFAULT_ALARM_ALERT_URI)) play(Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.alarme));
    }

    private boolean play(Uri sound) {
        if (player != null) player.release();
        player = new MediaPlayer();
        try {
            player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            player.setDataSource(this, sound);
            player.setLooping(true);
            player.prepare();
            player.start();
            return true;
        } catch (Exception e) {
            android.util.Log.w("Chuva", "toque não abriu: " + sound, e);
            return false;
        }
    }

    @Override
    public void onDestroy() {
        main.removeCallbacksAndMessages(null);
        if (player != null) player.release();
        if (volumeBefore == 0) getSystemService(AudioManager.class).setStreamVolume(AudioManager.STREAM_ALARM, 0, 0);
        if (vibrator != null) vibrator.cancel();
        wake.release();
        AlarmActivity.close();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
