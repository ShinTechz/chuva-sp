package br.app.chuvasp;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/** O plano marcado: o que fica gravado no aparelho e os horários entregues ao Android (conferir e tocar). */
final class Alarms {

    static final String CHECK = "check", RING = "ring", STOP = "stop";
    private static final long MIN = 60_000;
    /** O servidor adianta no máximo 60 minutos (server/lib/wake.js); 5 a mais para ele acordar e responder. */
    private static final long FIRST_CHECK_MS = 65 * MIN, EVERY_MS = 15 * MIN, LAST_CHECK_MS = 3 * MIN;
    /** Celular desligado na hora: passado este tempo, tocar só assusta. */
    private static final long TOO_LATE_MS = 30 * MIN;
    private static final String[] KEYS = { "wakeAt", "checkAt", "ringAt", "url", "place", "test", "minutes", "title", "text" };

    private Alarms() {}

    /** Área legível antes do primeiro desbloqueio: se o Android reiniciar de madrugada, o despertador continua valendo. */
    static SharedPreferences prefs(Context c) {
        return c.createDeviceProtectedStorageContext().getSharedPreferences("alarm", Context.MODE_PRIVATE);
    }

    static boolean isSet(Context c) {
        return prefs(c).contains("ringAt");
    }

    /** `minutes`: quanto a rota demora a mais se chover, calculado ao marcar. Vale se o servidor não responder de madrugada. */
    static void set(Context c, long wakeAt, int minutes, String url, String place, boolean test) {
        clear(c);
        long now = System.currentTimeMillis();
        prefs(c).edit().putLong("wakeAt", wakeAt).putInt("minutes", minutes)
            .putLong("ringAt", test ? wakeAt - minutes * MIN : wakeAt).putLong("checkAt", test ? now : Math.max(now, wakeAt - FIRST_CHECK_MS))
            .putString("url", url).putString("place", place).putBoolean("test", test).remove("missedAt")
            .putString("title", "Hora de acordar").putString("text", "A chuva no caminho não foi conferida.").apply();
        restore(c);
    }

    /** Entrega os horários gravados ao Android: ao marcar, e depois de reiniciar ou atualizar o app. */
    static void restore(Context c) {
        if (!isSet(c)) return;
        SharedPreferences p = prefs(c);
        long ringAt = p.getLong("ringAt", 0);
        if (System.currentTimeMillis() > ringAt + TOO_LATE_MS) {
            missed(c);
            return;
        }
        schedule(c, RING, ringAt);
        if (p.contains("checkAt")) schedule(c, CHECK, p.getLong("checkAt", 0));
    }

    /** Uma conferência começou ou terminou: novo horário de tocar, o que a tela vai dizer e quando conferir de novo. */
    static void decide(Context c, int minutes, String title, String text, boolean again) {
        SharedPreferences p = prefs(c);
        boolean test = p.getBoolean("test", false);
        long now = System.currentTimeMillis();
        // no teste a hora já está marcada: a consulta só muda o texto
        long ringAt = test ? p.getLong("ringAt", 0) : p.getLong("wakeAt", 0) - minutes * MIN;
        long next = Math.min(now + EVERY_MS, ringAt - LAST_CHECK_MS);
        SharedPreferences.Editor e = p.edit().putLong("ringAt", ringAt).putInt("minutes", minutes).putString("title", title).putString("text", text);
        boolean more = again && !test && next > now + MIN;
        if (more) e.putLong("checkAt", next);
        else e.remove("checkAt");
        e.apply();
        schedule(c, RING, ringAt);
        if (more) schedule(c, CHECK, next);
    }

    /** Começou a tocar: guarda o que aconteceu e libera para o próximo. */
    static void rang(Context c) {
        SharedPreferences p = prefs(c);
        String title = p.getString("title", ""), text = p.getString("text", ""), place = p.getString("place", "");
        clear(c);
        p.edit().putLong("lastAt", System.currentTimeMillis()).putString("lastTitle", title).putString("lastText", text).putString("lastPlace", place).apply();
    }

    /** A hora passou e o serviço nunca rodou: o Android ou o fabricante segurou o app. Guarda para a tela explicar. */
    static void missed(Context c) {
        long at = prefs(c).getLong("ringAt", 0);
        clear(c);
        prefs(c).edit().putLong("missedAt", at).apply();
    }

    static void clear(Context c) {
        AlarmManager m = c.getSystemService(AlarmManager.class);
        m.cancel(pending(c, CHECK));
        m.cancel(pending(c, RING));
        SharedPreferences.Editor e = prefs(c).edit();
        for (String k : KEYS) e.remove(k);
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
