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
import android.media.ToneGenerator;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Scanner;
import org.json.JSONObject;

/** Roda com a tela apagada: confere a chuva e a rota na API e, na hora decidida, toca até alguém parar. */
public class AlarmService extends Service {

    private static final int CHECK_ID = 1, RING_ID = 2, TRIES = 3;
    private static final long RETRY_MS = 15_000, RING_MAX_MS = 10 * 60_000;

    private final Handler main = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock wake;
    private MediaPlayer player;
    private ToneGenerator tone;
    private Vibrator vibrator;
    private boolean checking, ringing;

    @Override
    public void onCreate() {
        NotificationManager m = getSystemService(NotificationManager.class);
        m.createNotificationChannel(new NotificationChannel("check", "Conferência da chuva", NotificationManager.IMPORTANCE_LOW));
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
        // vale desde já: se o Android encerrar o app no meio da consulta, toca mais cedo em vez de não avisar
        Alarms.decide(this, true, "Não deu para conferir a chuva", "O PC com o Chuva SP não respondeu. Por segurança, toquei no horário mais cedo.");
        new Thread(() -> {
            JSONObject r = null;
            for (int i = 0; i < TRIES && r == null; i++) {
                try {
                    if (i > 0) Thread.sleep(RETRY_MS);
                    r = get(url);
                } catch (Exception e) {
                    android.util.Log.w("Chuva", "conferência falhou", e);
                }
            }
            JSONObject answer = r;
            main.post(() -> {
                checking = false;
                if (ringing) return;
                // isSet: a pessoa pode ter desligado o despertador durante a consulta
                if (answer != null && Alarms.isSet(this)) Alarms.decide(this, answer.optBoolean("early", true), answer.optString("title"), answer.optString("text"));
                stopSelf();
            });
        }).start();
    }

    private static JSONObject get(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(10_000);
        c.setReadTimeout(35_000);
        try {
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            try (InputStream in = c.getInputStream(); Scanner s = new Scanner(in, "UTF-8").useDelimiter("\\A")) {
                return new JSONObject(s.next());
            }
        } finally {
            c.disconnect();
        }
    }

    private void ring() {
        if (ringing) return;
        ringing = true;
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

    private void play() {
        player = new MediaPlayer();
        try {
            player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            player.setDataSource(this, Settings.System.DEFAULT_ALARM_ALERT_URI);
            player.setLooping(true);
            player.prepare();
            player.start();
        } catch (Exception e) {
            // toque do aparelho apagado ou ainda bloqueado depois de reiniciar: usa um bipe do próprio Android
            tone = new ToneGenerator(AudioManager.STREAM_ALARM, ToneGenerator.MAX_VOLUME);
            tone.startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD);
        }
    }

    @Override
    public void onDestroy() {
        main.removeCallbacksAndMessages(null);
        if (player != null) player.release();
        if (tone != null) tone.release();
        if (vibrator != null) vibrator.cancel();
        wake.release();
        AlarmActivity.close();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
