package com.dawaidost.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.speech.tts.TextToSpeech;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;

/**
 * Helps people get the reading-aloud voice for their language.
 * status():  is the voice ready, known but not downloaded, or not offered by this phone's speech engine?
 * install(): opens the speech engine's "download voice data" screen (Google: pick the language, tap download),
 *            falling back to the phone's Text-to-speech settings, then to the Play Store page of Google's engine.
 */
@CapacitorPlugin(name = "VoiceSetup")
public class VoiceSetupPlugin extends Plugin {

    private static final String GOOGLE_TTS = "com.google.android.tts";

    @PluginMethod
    public void status(PluginCall call) {
        final String lang = call.getString("lang", "en-IN");
        final TextToSpeech[] holder = new TextToSpeech[1];
        holder[0] = new TextToSpeech(getContext(), (st) -> {
            JSObject r = new JSObject();
            TextToSpeech tts = holder[0];
            try {
                if (st != TextToSpeech.SUCCESS) {
                    r.put("state", "no_engine");
                } else {
                    int a = tts.isLanguageAvailable(Locale.forLanguageTag(lang));
                    r.put("state", a >= TextToSpeech.LANG_AVAILABLE ? "ready" : a == TextToSpeech.LANG_MISSING_DATA ? "missing_data" : "not_supported");
                    r.put("engine", tts.getDefaultEngine());
                    r.put("google", GOOGLE_TTS.equals(tts.getDefaultEngine()));
                }
            } catch (Exception e) {
                r.put("state", "no_engine");
            }
            try { tts.shutdown(); } catch (Exception e) { /* ignore */ }
            call.resolve(r);
        });
    }

    @PluginMethod
    public void install(PluginCall call) {
        if (start(new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA).setPackage(GOOGLE_TTS))
            || start(new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA))
            || start(new Intent("com.android.settings.TTS_SETTINGS"))
            || start(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + GOOGLE_TTS)))) {
            call.resolve();
        } else {
            call.reject("No speech settings on this phone");
        }
    }

    @PluginMethod
    public void settings(PluginCall call) {
        if (start(new Intent("com.android.settings.TTS_SETTINGS"))) call.resolve();
        else call.reject("No speech settings on this phone");
    }

    private boolean start(Intent i) {
        try {
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            return true;
        } catch (ActivityNotFoundException | SecurityException e) {
            return false;
        }
    }
}
