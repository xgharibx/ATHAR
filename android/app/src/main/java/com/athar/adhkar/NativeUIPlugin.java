package com.athar.adhkar;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.res.Configuration;
import android.os.Build;
import android.text.format.DateFormat;
import android.util.AtomicFile;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.webkit.WebView;
import androidx.fragment.app.FragmentActivity;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;
import com.google.android.material.datepicker.CalendarConstraints;
import com.google.android.material.datepicker.CompositeDateValidator;
import com.google.android.material.datepicker.DateValidatorPointBackward;
import com.google.android.material.datepicker.DateValidatorPointForward;
import com.google.android.material.datepicker.MaterialDatePicker;
import com.google.android.material.timepicker.MaterialTimePicker;
import com.google.android.material.timepicker.TimeFormat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONObject;

/**
 * The phone's own controls where the app used web ones:
 *
 *   setBackSwipe({ enabled })          nothing to do: Android's back gesture already works
 *   copyText({ text })                 the system clipboard → { systemConfirms } (Android 13+
 *                                      shows its own "copied" message, so the app skips its toast)
 *   pickDate({ value?, min?, max? })   the Material 3 calendar → { value: "yyyy-MM-dd" }
 *   pickTime({ value? })               the Material 3 clock    → { value: "HH:mm" }
 *   setPullToRefresh({ enabled })      the system refresh spinner; fires "pullToRefresh"
 *   endPullToRefresh()
 *   setCanvasColor({ color })          the colour behind the page ("#rrggbb")
 *   vaultWrite / vaultRemove / vaultClear
 *                                      a copy of the app's saved data in the app's own files,
 *                                      which Android does not clear the way it may clear a
 *                                      web view's storage (see NativeVault)
 *
 * A picker the person closes without choosing rejects with "cancelled".
 */
@CapacitorPlugin(name = "NativeUI")
public class NativeUIPlugin extends Plugin {

    private SwipeRefreshLayout refreshLayout;

    // Menus, lists and question boxes stay the app's own sheets on Android (the
    // iPhone uses its own: NativeUIPlugin.swift), so there are none here.

    @PluginMethod
    public void setBackSwipe(PluginCall call) {
        call.resolve();
    }

    /**
     * The colour behind the page. It is what shows for a moment wherever the
     * page is not drawn yet (a quick fling, a screen sliding in), so it follows
     * the theme: that moment is then the page's own colour, not the green
     * launch colour from capacitor.config. The same behind the phone's bars where
     * the page does not reach under them: with an Android System WebView before 140
     * Capacitor's SystemBars keeps it off them, and the window itself shows there.
     */
    @PluginMethod
    public void setCanvasColor(PluginCall call) {
        final int color;
        try {
            color = android.graphics.Color.parseColor(call.getString("color", ""));
        } catch (IllegalArgumentException e) {
            call.reject("bad colour");
            return;
        }
        getActivity().runOnUiThread(() -> {
            canvasColor = color;
            paintCanvas();
            call.resolve();
        });
    }

    /** What the app asked for last; none before the page has said it. */
    private Integer canvasColor;

    private void paintCanvas() {
        if (canvasColor == null || getActivity() == null) return;
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) webView.setBackgroundColor(canvasColor);
        if (refreshLayout != null) refreshLayout.setBackgroundColor(canvasColor);
        getActivity().getWindow().getDecorView().setBackgroundColor(canvasColor);
    }

    /** SystemBars gives the window the launch colour again whenever this happens (the phone's dark mode, a turn): after it. */
    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        super.handleOnConfigurationChanged(newConfig);
        if (getActivity() != null) getActivity().getWindow().getDecorView().post(this::paintCanvas);
    }

    @PluginMethod
    public void copyText(PluginCall call) {
        String text = call.getString("text", "");
        getActivity().runOnUiThread(() -> {
            ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null) {
                call.reject("clipboard unavailable");
                return;
            }
            cm.setPrimaryClip(ClipData.newPlainText("Athar", text));
            JSObject out = new JSObject();
            out.put("systemConfirms", Build.VERSION.SDK_INT >= 33);
            call.resolve(out);
        });
    }

    // ── Pickers ─────────────────────────────────────────────────────────────
    //
    // Material 3: the clock and calendar of current Android apps, in the phone's
    // own colours and light or dark as the phone is (the activity's Material 3
    // DayNight theme with dynamic colour), with Arabic titles and buttons.

    @PluginMethod
    public void pickDate(PluginCall call) {
        int[] initial = parseDay(call.getString("value"));
        int[] min = parseDay(call.getString("min"));
        int[] max = parseDay(call.getString("max"));
        getActivity().runOnUiThread(() -> {
            if (!(getActivity() instanceof FragmentActivity)) {
                call.reject("unavailable");
                return;
            }
            FragmentActivity activity = (FragmentActivity) getActivity();
            CalendarConstraints.Builder constraints = new CalendarConstraints.Builder();
            List<CalendarConstraints.DateValidator> validators = new ArrayList<>();
            if (min != null) {
                constraints.setStart(utcMillis(min));
                validators.add(DateValidatorPointForward.from(utcMillis(min)));
            }
            if (max != null) {
                constraints.setEnd(utcMillis(max));
                validators.add(DateValidatorPointBackward.before(utcMillis(max)));
            }
            if (!validators.isEmpty()) constraints.setValidator(CompositeDateValidator.allOf(validators));
            long selection = initial != null ? utcMillis(initial) : MaterialDatePicker.todayInUtcMilliseconds();
            MaterialDatePicker<Long> picker = MaterialDatePicker.Builder.datePicker()
                .setTitleText("اختر التاريخ")
                .setPositiveButtonText("تم")
                .setNegativeButtonText("إلغاء")
                .setSelection(selection)
                .setCalendarConstraints(constraints.build())
                .build();
            final boolean[] done = { false };
            picker.addOnPositiveButtonClickListener((picked) -> {
                if (done[0] || picked == null) return;
                done[0] = true;
                Calendar c = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
                c.setTimeInMillis(picked);
                JSObject out = new JSObject();
                out.put("value", String.format(Locale.US, "%04d-%02d-%02d",
                    c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH)));
                call.resolve(out);
            });
            picker.addOnDismissListener((di) -> {
                if (done[0]) return;
                done[0] = true;
                call.reject("cancelled");
            });
            picker.show(activity.getSupportFragmentManager(), "athar-date");
        });
    }

    @PluginMethod
    public void pickTime(PluginCall call) {
        String value = call.getString("value");
        getActivity().runOnUiThread(() -> {
            if (!(getActivity() instanceof FragmentActivity)) {
                call.reject("unavailable");
                return;
            }
            FragmentActivity activity = (FragmentActivity) getActivity();
            Calendar now = Calendar.getInstance();
            int h = now.get(Calendar.HOUR_OF_DAY);
            int min = now.get(Calendar.MINUTE);
            if (value != null && value.matches("\\d{1,2}:\\d{2}")) {
                String[] parts = value.split(":");
                h = Integer.parseInt(parts[0]);
                min = Integer.parseInt(parts[1]);
            }
            MaterialTimePicker picker = new MaterialTimePicker.Builder()
                .setTimeFormat(DateFormat.is24HourFormat(getContext()) ? TimeFormat.CLOCK_24H : TimeFormat.CLOCK_12H)
                .setInputMode(MaterialTimePicker.INPUT_MODE_CLOCK)
                .setHour(h)
                .setMinute(min)
                .setTitleText("اختر الوقت")
                .setPositiveButtonText("تم")
                .setNegativeButtonText("إلغاء")
                .build();
            final boolean[] done = { false };
            picker.addOnPositiveButtonClickListener((v) -> {
                if (done[0]) return;
                done[0] = true;
                JSObject out = new JSObject();
                out.put("value", String.format(Locale.US, "%02d:%02d", picker.getHour(), picker.getMinute()));
                call.resolve(out);
            });
            picker.addOnDismissListener((di) -> {
                if (done[0]) return;
                done[0] = true;
                call.reject("cancelled");
            });
            picker.show(activity.getSupportFragmentManager(), "athar-time");
        });
    }

    private static int[] parseDay(String v) {
        if (v == null || !v.matches("\\d{4}-\\d{2}-\\d{2}")) return null;
        String[] p = v.split("-");
        return new int[] { Integer.parseInt(p[0]), Integer.parseInt(p[1]), Integer.parseInt(p[2]) };
    }

    /** Midnight UTC of a day: how the Material calendar counts days. */
    private static long utcMillis(int[] day) {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
        c.clear();
        c.set(day[0], day[1] - 1, day[2]);
        return c.getTimeInMillis();
    }

    // ── Pull to refresh ─────────────────────────────────────────────────────

    @PluginMethod
    public void setPullToRefresh(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        getActivity().runOnUiThread(() -> {
            if (enabled && refreshLayout == null) wrapWebView();
            if (refreshLayout != null) {
                if (!enabled) refreshLayout.setRefreshing(false);
                refreshLayout.setEnabled(enabled);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void endPullToRefresh(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (refreshLayout != null) refreshLayout.setRefreshing(false);
            call.resolve();
        });
    }

    /** Puts the system refresh layout around the web view, once, keeping its place and size. */
    private void wrapWebView() {
        WebView webView = getBridge().getWebView();
        if (webView == null || !(webView.getParent() instanceof ViewGroup)) return;
        ViewGroup parent = (ViewGroup) webView.getParent();
        int index = parent.indexOfChild(webView);
        ViewGroup.LayoutParams params = webView.getLayoutParams();
        parent.removeView(webView);

        SwipeRefreshLayout layout = new SwipeRefreshLayout(getContext());
        layout.addView(webView, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        parent.addView(layout, index, params);
        // Only when the page is at its top; otherwise the pull scrolls the page.
        layout.setOnChildScrollUpCallback((p, child) -> webView.getScrollY() > 0);
        layout.setOnRefreshListener(() -> notifyListeners("pullToRefresh", new JSObject()));
        layout.setColorSchemeColors(0xFF2F4F37);
        layout.setEnabled(false);
        refreshLayout = layout;
        webView.requestFocus();
    }

    // ── Saved-data copy ─────────────────────────────────────────────────────

    @PluginMethod
    public void vaultWrite(PluginCall call) {
        String key = call.getString("key");
        String value = call.getString("value");
        if (key == null || value == null) {
            call.reject("key and value are required");
            return;
        }
        getBridge().execute(() -> {
            if (NativeVault.write(getContext(), key, value)) call.resolve();
            else call.reject("write failed");
        });
    }

    @PluginMethod
    public void vaultRemove(PluginCall call) {
        String key = call.getString("key", "");
        getBridge().execute(() -> {
            NativeVault.remove(getContext(), key);
            call.resolve();
        });
    }

    @PluginMethod
    public void vaultClear(PluginCall call) {
        getBridge().execute(() -> {
            NativeVault.clear(getContext());
            call.resolve();
        });
    }

    /** The copy of the web view's saved data: one file per key, written atomically. */
    static final class NativeVault {
        private NativeVault() {}

        private static File dir(Context ctx) {
            File d = new File(ctx.getFilesDir(), "athar-vault");
            if (!d.exists()) d.mkdirs();
            return d;
        }

        private static File file(Context ctx, String key) {
            String safe = Base64.encodeToString(key.getBytes(StandardCharsets.UTF_8), Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
            return new File(dir(ctx), safe + ".json");
        }

        static boolean write(Context ctx, String key, String value) {
            AtomicFile f = new AtomicFile(file(ctx, key));
            FileOutputStream out = null;
            try {
                JSONObject obj = new JSONObject();
                obj.put("k", key);
                obj.put("v", value);
                out = f.startWrite();
                out.write(obj.toString().getBytes(StandardCharsets.UTF_8));
                f.finishWrite(out);
                return true;
            } catch (Exception e) {
                if (out != null) f.failWrite(out);
                return false;
            }
        }

        static void remove(Context ctx, String key) {
            new AtomicFile(file(ctx, key)).delete();
        }

        static void clear(Context ctx) {
            File[] files = dir(ctx).listFiles();
            if (files == null) return;
            for (File f : files) f.delete();
        }

        /** Every saved key and value as one JSON object, for the page to restore what the web view lost. */
        static String readAll(Context ctx) {
            JSONObject all = new JSONObject();
            File[] files = dir(ctx).listFiles();
            if (files == null) return "{}";
            for (File f : files) {
                if (!f.getName().endsWith(".json")) continue;
                try (FileInputStream in = new FileInputStream(f)) {
                    byte[] bytes = new byte[(int) f.length()];
                    int read = 0;
                    while (read < bytes.length) {
                        int n = in.read(bytes, read, bytes.length - read);
                        if (n < 0) break;
                        read += n;
                    }
                    JSONObject obj = new JSONObject(new String(bytes, 0, read, StandardCharsets.UTF_8));
                    all.put(obj.getString("k"), obj.getString("v"));
                } catch (Exception ignored) {
                    // A damaged file is skipped; the rest still restore.
                }
            }
            return all.toString();
        }
    }
}
