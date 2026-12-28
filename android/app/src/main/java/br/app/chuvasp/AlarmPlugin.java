package br.app.chuvasp;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Ponte entre a tela (src/lib/useAlarm.js) e o despertador do Android. */
@CapacitorPlugin(name = "Alarm", permissions = @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }))
public class AlarmPlugin extends Plugin {

    @PluginMethod
    public void set(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) requestPermissionForAlias("notifications", call, "afterPermission");
        else save(call);
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        if (getPermissionState("notifications") == PermissionState.GRANTED) save(call);
        else call.reject("Sem a permissão de notificações o despertador não aparece na tela. Libere nas configurações do Android, em Apps, Chuva SP.");
    }

    private void save(PluginCall call) {
        String url = call.getString("url", "");
        long wakeAt = call.getData().optLong("wakeAt"), earlyAt = call.getData().optLong("earlyAt"), checkAt = call.getData().optLong("checkAt");
        if (!url.startsWith("http") || wakeAt < System.currentTimeMillis()) {
            call.reject("Horário ou endereço do PC inválido.");
            return;
        }
        try {
            Alarms.set(getContext(), wakeAt, earlyAt, checkAt, url, call.getString("place", ""), call.getBoolean("test", false));
            call.resolve();
        } catch (SecurityException e) {
            call.reject("O Android bloqueou alarmes deste app. Libere em Apps, Chuva SP, Alarmes e lembretes.");
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        Alarms.clear(getContext());
        call.resolve();
    }

    @PluginMethod
    public void state(PluginCall call) {
        SharedPreferences p = Alarms.prefs(getContext());
        JSObject r = new JSObject();
        if (Alarms.isSet(getContext())) {
            for (String k : new String[] { "wakeAt", "earlyAt", "ringAt" }) r.put(k, p.getLong(k, 0));
            r.put("place", p.getString("place", ""));
            r.put("test", p.getBoolean("test", false));
        }
        if (p.contains("lastAt")) r.put("last", new JSObject().put("at", p.getLong("lastAt", 0)).put("title", p.getString("lastTitle", "")));
        r.put("muted", getContext().getSystemService(AudioManager.class).getStreamVolume(AudioManager.STREAM_ALARM) == 0);
        r.put("fullScreen", Build.VERSION.SDK_INT < 34 || getContext().getSystemService(NotificationManager.class).canUseFullScreenIntent());
        call.resolve(r);
    }

    @PluginMethod
    public void fullScreenSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 34) getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + getContext().getPackageName())));
        call.resolve();
    }
}
