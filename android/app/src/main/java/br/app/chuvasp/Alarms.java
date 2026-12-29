package br.app.chuvasp;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** O plano marcado: o que fica gravado no aparelho e os horários entregues ao Android (conferir e tocar). */
final class Alarms {

    static final String CHECK = "check", RING = "ring", STOP = "stop";
    private static final long MIN = 60_000;
    /** Confere desde 4 horas antes, de 30 em 30 minutos, e de 15 em 15 perto da hora. O servidor adianta no máximo 60 minutos (server/lib/wake.js). */
    private static final long FIRST_CHECK_MS = 240 * MIN, FAR_MS = 75 * MIN, LAST_CHECK_MS = 3 * MIN;
    private static final int LOG_MAX = 40;
    /** Celular desligado na hora: passado este tempo, tocar só assusta. */
    private static final long TOO_LATE_MS = 30 * MIN;
    private static final String[] KEYS = { "wakeAt", "checkAt", "ringAt", "url", "place", "test", "minutes", "title", "text", "by", "prep" };

    private Alarms() {}

    /** Área legível antes do primeiro desbloqueio: se o Android reiniciar de madrugada, o despertador continua valendo. */
    static SharedPreferences prefs(Context c) {
        return c.createDeviceProtectedStorageContext().getSharedPreferences("alarm", Context.MODE_PRIVATE);
    }

    static boolean isSet(Context c) {
        return prefs(c).contains("ringAt");
    }

    /** `minutes`: quanto adiantar pela previsão de quando marcou. Vale se o servidor não responder de madrugada. `by` 0 = a pessoa escolheu a hora de acordar. */
    static void set(Context c, long wakeAt, int minutes, long by, int prep, String url, String place, String title, String text, boolean test) {
        clear(c);
        long now = System.currentTimeMillis(), ringAt = wakeAt - minutes * MIN, checkAt = test ? now : nextCheck(now, wakeAt, ringAt);
        SharedPreferences.Editor e = prefs(c).edit().putLong("wakeAt", wakeAt).putInt("minutes", minutes).putLong("ringAt", ringAt).putLong("by", by).putInt("prep", prep)
            .putString("url", url).putString("place", place).putBoolean("test", test).remove("missedAt").putString("title", title);
        if (checkAt > 0) e.putLong("checkAt", checkAt);
        e.apply();
        prefs(c).edit().putString("text", leave(c) + text).apply();
        if (!test) log(c, "Viagem agendada: " + place, "Toca às " + clock(ringAt) + ". " + leave(c) + title + ".", false);
        restore(c);
    }

    /** Hora da próxima conferência, ou 0 se não cabe mais nenhuma. */
    private static long nextCheck(long now, long wakeAt, long ringAt) {
        long next = Math.min(Math.max(now + (ringAt - now > FAR_MS ? 30 : 15) * MIN, wakeAt - FIRST_CHECK_MS), ringAt - LAST_CHECK_MS);
        return next > now + MIN ? next : 0;
    }

    static String clock(long at) {
        return new SimpleDateFormat("HH:mm", Locale.ROOT).format(new Date(at));
    }

    /** "Saia até 07:10 para chegar às 08:00. ", ou vazio se a pessoa só marcou a hora de acordar. */
    static String leave(Context c) {
        SharedPreferences p = prefs(c);
        long by = p.getLong("by", 0);
        return by == 0 ? "" : "Saia até " + clock(p.getLong("ringAt", 0) + p.getInt("prep", 0) * MIN) + " para chegar às " + clock(by) + ". ";
    }

    /** O histórico que a pessoa lê no app, do mais novo ao mais antigo. */
    static JSONArray log(Context c) {
        try {
            return new JSONArray(prefs(c).getString("log", "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    static void log(Context c, String title, String text, boolean changed) {
        try {
            JSONArray old = log(c), log = new JSONArray().put(new JSONObject().put("at", System.currentTimeMillis()).put("title", title).put("text", text.trim()).put("changed", changed));
            for (int i = 0; i < Math.min(old.length(), LOG_MAX - 1); i++) log.put(old.get(i));
            prefs(c).edit().putString("log", log.toString()).apply();
        } catch (JSONException e) {
            android.util.Log.w("Chuva", "histórico falhou", e);
        }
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
    static void decide(Context c, int minutes, String title, String text) {
        SharedPreferences p = prefs(c);
        boolean test = p.getBoolean("test", false);
        long now = System.currentTimeMillis();
        // no teste a hora já está marcada: a consulta só muda o texto
        long ringAt = test ? p.getLong("ringAt", 0) : p.getLong("wakeAt", 0) - minutes * MIN;
        long next = nextCheck(now, p.getLong("wakeAt", 0), ringAt);
        p.edit().putLong("ringAt", ringAt).apply(); // antes do texto, que diz a hora de sair
        SharedPreferences.Editor e = p.edit().putInt("minutes", minutes).putString("title", title).putString("text", leave(c) + text);
        boolean more = !test && next > 0;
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
        log(c, "O despertador tocou", title + ". " + text, false);
    }

    /** A hora passou e o serviço nunca rodou: o Android ou o fabricante segurou o app. Guarda para a tela explicar. */
    static void missed(Context c) {
        long at = prefs(c).getLong("ringAt", 0);
        clear(c);
        prefs(c).edit().putLong("missedAt", at).apply();
        log(c, "O despertador das " + clock(at) + " não tocou", "O celular impediu o app de rodar fechado.", true);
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
