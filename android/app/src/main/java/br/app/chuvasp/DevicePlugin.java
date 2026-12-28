package br.app.chuvasp;

import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.speech.tts.TextToSpeech;
import android.view.WindowManager;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;

/** O que a tela não alcança pelo navegador: versão e atualização do app, voz e tela acesa durante a navegação. */
@CapacitorPlugin(name = "Device")
public class DevicePlugin extends Plugin {

    private TextToSpeech voice;
    private boolean ready, downloading;

    @PluginMethod
    public void info(PluginCall call) {
        call.resolve(new JSObject().put("version", BuildConfig.VERSION_CODE));
    }

    /** Baixa o APK e abre o instalador. O Android só aceita se a assinatura for a mesma do app instalado, e sempre pede a confirmação da pessoa. */
    @PluginMethod
    public void update(PluginCall call) {
        if (downloading) {
            call.reject("A atualização já está baixando.");
            return;
        }
        downloading = true;
        new Thread(() -> {
            try {
                File file = download(call.getString("url", ""));
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
                getActivity().startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                call.resolve();
            } catch (Exception e) {
                call.reject("Não deu para baixar a atualização. Confira a internet e tente de novo.", e);
            } finally {
                downloading = false;
            }
        }).start();
    }

    private File download(String url) throws IOException {
        File dir = new File(getContext().getCacheDir(), "update"), file = new File(dir, "chuva-sp.apk");
        dir.mkdirs();
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15_000);
        c.setReadTimeout(75_000);
        try {
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            long total = c.getContentLengthLong(), done = 0;
            int shown = -1;
            try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(file)) {
                byte[] b = new byte[64 * 1024];
                for (int n; (n = in.read(b)) > 0; ) {
                    out.write(b, 0, n);
                    done += n;
                    int percent = total > 0 ? (int) (done * 100 / total) : 0;
                    if (percent != shown) notifyListeners("progress", new JSObject().put("percent", shown = percent));
                }
            }
            if (total > 0 && done != total) throw new IOException("download cortado");
            return file;
        } finally {
            c.disconnect();
        }
    }

    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (voice == null) voice = new TextToSpeech(getContext(), (status) -> {
            if (status != TextToSpeech.SUCCESS) return;
            voice.setLanguage(new Locale("pt", "BR"));
            voice.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            ready = true;
            voice.speak(text, TextToSpeech.QUEUE_FLUSH, null, "nav");
        });
        else if (ready) voice.speak(text, TextToSpeech.QUEUE_FLUSH, null, "nav");
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        if (voice != null) voice.shutdown();
    }
}
