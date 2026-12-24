package com.athar.adhkar;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import org.json.JSONException;

/**
 * The ear of «اسأل أثر» on Android (src/athar2/ear.ts). It hears one
 * question with the phone's own recogniser, with its other guesses beside the
 * first. It only hears: the answer is written on the page, and no voice of the
 * phone reads it. What is heard of it is its ayahs, which the page plays from a
 * reciter's recording.
 *
 *   can() → { hears }
 *   listen({ locale, hints?, silenceMs? }) → when it listens
 *     events: "heard" { text, others, final }, "level" { level 0–1 }, "ear" { state, code? }
 *     state: "listening" | "ended" | "silence" | "denied" | "language" | "network" | "error" | "interrupted"
 *   hush() → finishes what it is hearing; drop() → forgets it
 */
@CapacitorPlugin(name = "AskVoice", permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone") })
public class AskVoicePlugin extends Plugin {
    private static final int GUESSES = 5;
    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer ear;
    /** Told apart from an earlier one, whose last words may still arrive. */
    private int hearing = 0;
    private long levelAt = 0L;
    /** The phone's own question about the microphone covers the page: that is no interruption. */
    private boolean asking = false;
    /** The words so far: some recognisers end with none, after having sent them all. */
    private ArrayList<String> soFar = new ArrayList<>();
    private AudioFocusRequest focus;

    // ---- what this phone can do

    @PluginMethod
    public void can(PluginCall call) {
        JSObject said = new JSObject();
        said.put("hears", SpeechRecognizer.isRecognitionAvailable(getContext()));
        call.resolve(said);
    }

    // ---- the ear

    @PluginMethod
    public void listen(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            asking = true;
            requestPermissionForAlias("microphone", call, "microphoneAnswered");
        } else begin(call);
    }

    @PermissionCallback
    private void microphoneAnswered(PluginCall call) {
        asking = false;
        if (getPermissionState("microphone") == PermissionState.GRANTED) begin(call);
        else {
            state("denied", null);
            call.reject("denied");
        }
    }

    private void begin(PluginCall call) {
        main.post(() -> {
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                call.reject("unavailable");
                return;
            }
            letGo();
            takeFocus();
            int mine = ++hearing;
            soFar = new ArrayList<>();
            ear = SpeechRecognizer.createSpeechRecognizer(getContext());
            ear.setRecognitionListener(new Heard(mine));
            try {
                ear.startListening(wish(call));
                call.resolve();
            } catch (RuntimeException e) {
                letGo();
                call.reject("unavailable");
            }
        });
    }

    private Intent wish(PluginCall call) {
        Intent wish = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, call.getString("locale", "ar-EG"))
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, GUESSES)
            .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
        Integer silence = call.getInt("silenceMs");
        if (silence != null) {
            wish.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, silence.longValue());
            wish.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, silence.longValue());
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            // The names a question here is likely to have: surahs, reciters, prayers.
            ArrayList<String> hints = strings(call.getArray("hints"));
            if (!hints.isEmpty()) wish.putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, hints);
            recorded(call, wish);
        }
        return wish;
    }

    private final class Heard implements RecognitionListener {
        private final int mine;

        Heard(int mine) {
            this.mine = mine;
        }

        private boolean gone() {
            return mine != hearing;
        }

        @Override
        public void onReadyForSpeech(Bundle params) {
            if (!gone()) state("listening", null);
        }

        @Override
        public void onBeginningOfSpeech() {}

        @Override
        public void onRmsChanged(float loud) {
            long now = System.currentTimeMillis();
            if (gone() || now - levelAt < 80L) return;
            levelAt = now;
            // About −2 dB for a quiet room, 10 dB for a clear voice.
            JSObject said = new JSObject();
            said.put("level", Math.max(0.0, Math.min(1.0, (loud + 2.0) / 12.0)));
            notifyListeners("level", said);
        }

        @Override
        public void onBufferReceived(byte[] buffer) {}

        @Override
        public void onEndOfSpeech() {}

        @Override
        public void onPartialResults(Bundle partial) {
            if (!gone()) words(partial, false);
        }

        @Override
        public void onResults(Bundle results) {
            if (gone()) return;
            words(results, true);
            letGo();
            state("ended", null);
        }

        @Override
        public void onError(int error) {
            if (gone()) return;
            letGo();
            // It lost its way after hearing something: what it heard is not thrown away.
            if (!soFar.isEmpty() && !"denied".equals(why(error))) {
                words(null, true);
                state("ended", null);
            } else state(why(error), error);
        }

        @Override
        public void onEvent(int type, Bundle params) {}
    }

    /** What went wrong, as the page tells it: nothing was said, the language is not there, or there is no way to the recogniser. */
    static String why(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                return "silence";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "denied";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
            case SpeechRecognizer.ERROR_SERVER:
                return "network";
            case 12: // ERROR_LANGUAGE_NOT_SUPPORTED, from Android 12
            case 13: // ERROR_LANGUAGE_UNAVAILABLE
                return "language";
            default:
                return "error";
        }
    }

    private void words(Bundle heard, boolean last) {
        ArrayList<String> list = heard == null ? null : heard.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        boolean none = list == null || list.isEmpty() || list.get(0) == null || list.get(0).trim().isEmpty();
        if (none && !last) return;
        if (none) list = soFar;
        else soFar = list;
        if (list.isEmpty()) return;
        JSArray others = new JSArray();
        for (int i = 1; i < list.size(); i++) if (list.get(i) != null && !list.get(i).equals(list.get(0))) others.put(list.get(i));
        JSObject said = new JSObject();
        said.put("text", list.get(0));
        said.put("others", others);
        said.put("final", last);
        notifyListeners("heard", said);
    }

    private void state(String state, Integer code) {
        JSObject said = new JSObject();
        said.put("state", state);
        if (code != null) said.put("code", code);
        notifyListeners("ear", said);
    }

    @PluginMethod
    public void hush(PluginCall call) {
        main.post(() -> {
            try {
                if (ear != null) ear.stopListening();
            } catch (RuntimeException e) {
                letGo();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void drop(PluginCall call) {
        main.post(() -> {
            letGo();
            call.resolve();
        });
    }

    /** Hears no more, and what was playing goes on. */
    private void letGo() {
        hearing++;
        giveFocus();
        SpeechRecognizer old = ear;
        ear = null;
        if (old == null) return;
        try {
            old.cancel();
            old.destroy();
        } catch (RuntimeException e) {
            // Let go of already.
        }
    }

    // ---- the sound of the phone: what plays elsewhere waits while they speak, and goes on after

    private AudioManager sound() {
        return (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    }

    private void takeFocus() {
        AudioManager sound = sound();
        if (sound == null || focus != null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        AudioAttributes speech = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
        AudioFocusRequest wish = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(speech).setOnAudioFocusChangeListener(change -> {
            if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) focus = null;
        }, main).build();
        if (sound.requestAudioFocus(wish) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) focus = wish;
    }

    private void giveFocus() {
        AudioManager sound = sound();
        if (sound != null && focus != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) sound.abandonAudioFocusRequest(focus);
        focus = null;
    }

    // ---- small things

    private static ArrayList<String> strings(JSArray list) {
        ArrayList<String> out = new ArrayList<>();
        if (list == null) return out;
        for (int i = 0; i < list.length(); i++) {
            try {
                out.add(list.getString(i));
            } catch (JSONException e) {
                // Not a word.
            }
        }
        return out;
    }

    /** In a test build only: a recording instead of the microphone (WAV, 16 kHz, one channel), so that the ear can be measured. */
    @android.annotation.TargetApi(Build.VERSION_CODES.TIRAMISU)
    private void recorded(PluginCall call, Intent wish) {
        String name = call.getString("file");
        if (name == null || (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) == 0) return;
        File file = new File(getContext().getExternalFilesDir(null), new File(name).getName());
        try {
            ParcelFileDescriptor[] pipe = ParcelFileDescriptor.createPipe();
            new Thread(() -> {
                try (InputStream in = new FileInputStream(file); OutputStream out = new ParcelFileDescriptor.AutoCloseOutputStream(pipe[1])) {
                    if (in.skip(44) != 44) return;
                    byte[] some = new byte[3_200];
                    for (int n = in.read(some); n > 0; n = in.read(some)) {
                        out.write(some, 0, n);
                        Thread.sleep(n * 1000L / 32_000L);
                    }
                    // The quiet after it, by which the recogniser knows that the person has finished.
                    byte[] silence = new byte[3_200];
                    for (int i = 0; i < 25; i++) {
                        out.write(silence);
                        Thread.sleep(100);
                    }
                } catch (IOException | InterruptedException e) {
                    // The recogniser has stopped reading.
                }
            }).start();
            wish.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, pipe[0])
                .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
                .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
                .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, 16_000);
        } catch (IOException e) {
            // Then the microphone hears.
        }
    }

    @Override
    protected void handleOnPause() {
        if (asking) {
            super.handleOnPause();
            return;
        }
        // Nothing listens for a page that is not seen.
        letGo();
        state("interrupted", null);
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        letGo();
        super.handleOnDestroy();
    }
}
