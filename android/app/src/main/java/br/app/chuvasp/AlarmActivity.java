package br.app.chuvasp;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Bundle;
import android.text.format.DateFormat;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.Date;

/** Tela que aparece por cima do bloqueio enquanto o despertador toca. */
public class AlarmActivity extends Activity {

    private static AlarmActivity open;

    static void close() {
        if (open != null) open.finishAndRemoveTask();
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        open = this;
        SharedPreferences p = Alarms.prefs(this);
        int pad = Math.round(28 * getResources().getDisplayMetrics().density);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(pad, pad * 2, pad, pad * 2);
        box.addView(text(DateFormat.getTimeFormat(this).format(new Date(p.getLong("lastAt", 0))), 64));
        box.addView(text(p.getString("lastTitle", ""), 28));
        box.addView(text("Rota para " + p.getString("lastPlace", ""), 18));
        box.addView(text(p.getString("lastText", ""), 18));
        Button stop = new Button(this);
        stop.setText("Parar");
        stop.setAllCaps(false);
        stop.setTextSize(22);
        stop.setMinHeight(pad * 3);
        stop.setOnClickListener((v) -> {
            stopService(new Intent(this, AlarmService.class));
            finishAndRemoveTask();
        });
        box.addView(stop, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(Color.parseColor("#0B1D2A"));
        scroll.addView(box);
        setContentView(scroll);
    }

    private TextView text(String s, int size) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(size);
        t.setTextColor(Color.WHITE);
        t.setGravity(Gravity.CENTER);
        t.setPadding(0, 0, 0, Math.round(16 * getResources().getDisplayMetrics().density));
        return t;
    }

    @Override
    protected void onDestroy() {
        if (open == this) open = null;
        super.onDestroy();
    }
}
