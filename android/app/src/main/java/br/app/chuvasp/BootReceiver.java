package br.app.chuvasp;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** O Android esquece os alarmes ao reiniciar ou ao atualizar o app: remarca o que estava gravado. */
public class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String a = intent.getAction();
        if (Intent.ACTION_LOCKED_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) Alarms.restore(context);
    }
}
