package br.app.chuvasp;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/** O despertador marcado: o que fica gravado no aparelho e os dois horários entregues ao Android (conferir e tocar). */
final class Alarms {

    static final String CHECK = "check", RING = "ring", STOP = "stop";
    /** Celular desligado na hora: passado este tempo, tocar só assusta. */
    private static final long TOO_LATE_MS = 30 * 60_000;

    private Alarms() {}

    /** Área legível antes do primeiro desbloqueio: se o Android reiniciar de madrugada, o despertador continua valendo. */
    static SharedPreferences prefs(Context c) {
        return c.createDeviceProtectedStorageContext().getSharedPreferences("alarm", Context.MODE_PRIVATE);
    }

    static boolean isSet(Context c) {
        return prefs(c).contains("ringAt");
    }

    static void set(Context c, long wakeAt, long earlyAt, long checkAt, String url, String place, boolean test) {
        clear(c);
        prefs(c).edit().putLong("wakeAt", wakeAt).putLong("earlyAt", earlyAt).putLong("checkAt", checkAt).putLong("ringAt", wakeAt)
            .putString("url", url).putString("place", place).putBoolean("test", test)
            .putString("title", "Hora de acordar").putString("text", "A chuva no caminho não foi conferida.").apply();
        restore(c);
    }

    /** Entrega os horários gravados ao Android: ao marcar, e depois de reiniciar ou atualizar o app. */
    static void restore(Context c) {
        if (!isSet(c)) return;
        SharedPreferences p = prefs(c);
        if (System.currentTimeMillis() > p.getLong("ringAt", 0) + TOO_LATE_MS) {
            clear(c);
            return;
        }
        schedule(c, RING, p.getLong("ringAt", 0));
        if (p.contains("checkAt")) schedule(c, CHECK, p.getLong("checkAt", 0));
    }

    /** Muda a hora de tocar e o que a tela vai dizer. */
    static void decide(Context c, boolean early, String title, String text) {
        SharedPreferences p = prefs(c);
        long at = p.getLong(early ? "earlyAt" : "wakeAt", 0);
        p.edit().putLong("ringAt", at).putString("title", title).putString("text", text).remove("checkAt").apply();
        schedule(c, RING, at);
    }

    /** Começou a tocar: guarda o que aconteceu e libera para o próximo. */
    static void rang(Context c) {
        SharedPreferences p = prefs(c);
        String title = p.getString("title", ""), text = p.getString("text", ""), place = p.getString("place", "");
        clear(c);
        p.edit().putLong("lastAt", System.currentTimeMillis()).putString("lastTitle", title).putString("lastText", text).putString("lastPlace", place).apply();
    }

    static void clear(Context c) {
        AlarmManager m = c.getSystemService(AlarmManager.class);
        m.cancel(pending(c, CHECK));
        m.cancel(pending(c, RING));
        SharedPreferences.Editor e = prefs(c).edit();
        for (String k : new String[] { "wakeAt", "earlyAt", "checkAt", "ringAt", "url", "place", "test", "title", "text" }) e.remove(k);
        e.apply();
    }

    /** setAlarmClock é o único agendamento que o Android não atrasa com o celular em repouso, e devolve a rede antes de disparar. */
    private static void schedule(Context c, String action, long at) {
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        c.getSystemService(AlarmManager.class).setAlarmClock(new AlarmManager.AlarmClockInfo(at, open), pending(c, action));
    }

    static PendingIntent pending(Context c, String action) {
        Intent i = new Intent(c, AlarmService.class).setAction(action);
        return PendingIntent.getForegroundService(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
