package br.app.chuvasp;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.regex.Pattern;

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
        long wakeAt = call.getData().optLong("wakeAt");
        if (!url.startsWith("http") || wakeAt < System.currentTimeMillis()) {
            call.reject("Horário inválido.");
            return;
        }
        try {
            Alarms.set(getContext(), wakeAt, call.getInt("minutes", 0), call.getData().optLong("by"), call.getInt("prep", 0), url, call.getString("place", ""), call.getString("title", ""), call.getString("text", ""), call.getBoolean("test", false));
            call.resolve();
        } catch (SecurityException e) {
            call.reject("O Android bloqueou alarmes deste app. Libere em Apps, Chuva SP, Alarmes e lembretes.");
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        Alarms.clear(getContext());
        Alarms.log(getContext(), "Despertador desligado", "", false);
        call.resolve();
    }

    @PluginMethod
    public void state(PluginCall call) {
        SharedPreferences p = Alarms.prefs(getContext());
        if (Alarms.isSet(getContext()) && System.currentTimeMillis() > p.getLong("ringAt", 0) + 90_000) Alarms.missed(getContext());
        JSObject r = new JSObject();
        if (Alarms.isSet(getContext())) {
            for (String k : new String[] { "wakeAt", "ringAt", "by" }) r.put(k, p.getLong(k, 0));
            r.put("minutes", p.getInt("minutes", 0));
            r.put("prep", p.getInt("prep", 0));
            r.put("place", p.getString("place", ""));
            r.put("test", p.getBoolean("test", false));
        }
        r.put("log", Alarms.log(getContext()));
        if (p.contains("lastAt")) r.put("last", new JSObject().put("at", p.getLong("lastAt", 0)).put("title", p.getString("lastTitle", "")));
        if (p.contains("missedAt")) r.put("missedAt", p.getLong("missedAt", 0));
        r.put("battery", getContext().getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getContext().getPackageName()));
        r.put("autostart", autostart() != null);
        r.put("xiaomi", XIAOMI.matcher(Build.MANUFACTURER).matches());
        r.put("fullScreen", Build.VERSION.SDK_INT < 34 || getContext().getSystemService(NotificationManager.class).canUseFullScreenIntent());
        call.resolve(r);
    }

    private static final Pattern XIAOMI = Pattern.compile("(?i)xiaomi|redmi|poco");
    /** Telas de "início automático" dos fabricantes que encerram apps por conta própria. Não são API do Android: podem mudar de nome. */
    private static final String[][] AUTOSTART = {
        { "com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity" },
        { "com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity" },
        { "com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity" },
        { "com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity" },
    };

    private Intent autostart() {
        for (String[] a : AUTOSTART) {
            Intent i = new Intent().setClassName(a[0], a[1]);
            if (getContext().getPackageManager().resolveActivity(i, 0) != null) return i;
        }
        return null;
    }

    /** Abre a tela do Android em que a pessoa libera o que segura o despertador. */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Uri app = Uri.parse("package:" + getContext().getPackageName());
        String what = call.getString("what", "");
        Intent i = switch (what) {
            case "battery" -> new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, app);
            case "fullScreen" -> new Intent("android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT", app);
            case "autostart" -> autostart();
            case "lockScreen" -> new Intent("miui.intent.action.APP_PERM_EDITOR").putExtra("extra_pkgname", getContext().getPackageName());
            default -> null;
        };
        try {
            getActivity().startActivity(i);
        } catch (RuntimeException e) { // o fabricante tirou ou fechou essa tela: a do app sempre existe
            getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app));
        }
        call.resolve();
    }
}
