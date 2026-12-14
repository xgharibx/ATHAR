package com.athar.adhkar;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.os.Build;
import android.text.format.DateFormat;
import android.util.AtomicFile;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import androidx.appcompat.app.AlertDialog;
import android.webkit.WebView;
import androidx.fragment.app.FragmentActivity;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;
import android.util.TypedValue;
import android.view.Gravity;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import com.getcapacitor.JSArray;
import com.google.android.material.bottomsheet.BottomSheetDialog;
import com.google.android.material.color.MaterialColors;
import com.google.android.material.datepicker.CalendarConstraints;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.google.android.material.textfield.TextInputEditText;
import com.google.android.material.textfield.TextInputLayout;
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
 *   confirm({ title, message?, confirmLabel?, cancelLabel?, danger? })
 *                                      the Material 3 alert → { ok }
 *   prompt({ title, value?, placeholder?, confirmLabel? })
 *                                      the Material 3 alert with a text field → { value } or { cancelled }
 *   actionSheet({ title?, actions: [{ label, destructive? }] })
 *                                      the Material 3 bottom sheet of choices → { index } (-1: none)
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

    // ── Questions ──────────────────────────────────────────────────────
    //
    // The phone's own alert (Material 3, the phone's colours, light or dark as
    // the phone is), read right to left. The page asks through askConfirm and
    // askText (src/lib/appDialogs.ts); a browser keeps the app's own sheet.

    @PluginMethod
    public void confirm(PluginCall call) {
        String title = call.getString("title", "");
        String message = call.getString("message", null);
        String ok = call.getString("confirmLabel", "تم");
        String cancel = call.getString("cancelLabel", "إلغاء");
        boolean danger = Boolean.TRUE.equals(call.getBoolean("danger", false));
        getActivity().runOnUiThread(() -> {
            final boolean[] done = { false };
            MaterialAlertDialogBuilder builder = new MaterialAlertDialogBuilder(getActivity()).setTitle(title);
            if (message != null && !message.isEmpty()) builder.setMessage(message);
            builder.setPositiveButton(ok, (d, w) -> answer(call, done, true));
            builder.setNegativeButton(cancel, (d, w) -> answer(call, done, false));
            builder.setOnDismissListener((d) -> answer(call, done, false));
            AlertDialog dialog = builder.show();
            rightToLeft(dialog);
            if (danger) {
                int error = MaterialColors.getColor(dialog.getContext(), androidx.appcompat.R.attr.colorError, 0xFFB3261E);
                dialog.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(error);
            }
        });
    }

    @PluginMethod
    public void prompt(PluginCall call) {
        String title = call.getString("title", "");
        String value = call.getString("value", "");
        String placeholder = call.getString("placeholder", null);
        String ok = call.getString("confirmLabel", "تم");
        getActivity().runOnUiThread(() -> {
            final boolean[] done = { false };
            TextInputLayout field = new TextInputLayout(getActivity());
            TextInputEditText input = new TextInputEditText(field.getContext());
            input.setText(value);
            input.setSingleLine(true);
            input.setTextDirection(View.TEXT_DIRECTION_RTL);
            if (placeholder != null) field.setHint(placeholder);
            field.addView(input);
            FrameLayout frame = new FrameLayout(getActivity());
            int pad = Math.round(24 * getActivity().getResources().getDisplayMetrics().density);
            frame.setPadding(pad, pad / 3, pad, 0);
            frame.addView(field);
            AlertDialog dialog = new MaterialAlertDialogBuilder(getActivity())
                .setTitle(title)
                .setView(frame)
                .setPositiveButton(ok, (d, w) -> {
                    if (done[0]) return;
                    done[0] = true;
                    JSObject out = new JSObject();
                    out.put("value", input.getText() == null ? "" : input.getText().toString());
                    call.resolve(out);
                })
                .setNegativeButton("إلغاء", (d, w) -> cancelled(call, done))
                .setOnDismissListener((d) -> cancelled(call, done))
                .show();
            rightToLeft(dialog);
            input.requestFocus();
            if (dialog.getWindow() != null) {
                dialog.getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
            }
        });
    }

    /**
     * A choice of actions (a track's ⋯): the phone's own Material 3 bottom sheet,
     * one row per action, read right to left; a destructive one in the error colour.
     */
    @PluginMethod
    public void actionSheet(PluginCall call) {
        String title = call.getString("title", null);
        JSArray actions = call.getArray("actions", new JSArray());
        getActivity().runOnUiThread(() -> {
            final boolean[] done = { false };
            BottomSheetDialog sheet = new BottomSheetDialog(getActivity());
            LinearLayout list = new LinearLayout(sheet.getContext());
            list.setOrientation(LinearLayout.VERTICAL);
            list.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
            float dp = getActivity().getResources().getDisplayMetrics().density;
            list.setPadding(0, Math.round(8 * dp), 0, Math.round(24 * dp));
            if (title != null && !title.isEmpty()) {
                TextView head = new TextView(sheet.getContext());
                head.setText(title);
                head.setTextAppearance(com.google.android.material.R.style.TextAppearance_Material3_TitleMedium);
                head.setGravity(Gravity.CENTER);
                head.setPadding(Math.round(24 * dp), Math.round(12 * dp), Math.round(24 * dp), Math.round(12 * dp));
                list.addView(head);
            }
            TypedValue ripple = new TypedValue();
            sheet.getContext().getTheme().resolveAttribute(android.R.attr.selectableItemBackground, ripple, true);
            int error = MaterialColors.getColor(sheet.getContext(), androidx.appcompat.R.attr.colorError, 0xFFB3261E);
            for (int i = 0; i < actions.length(); i++) {
                JSONObject action = actions.optJSONObject(i);
                if (action == null) continue;
                final int index = i;
                TextView row = new TextView(sheet.getContext());
                row.setText(action.optString("label", ""));
                row.setTextAppearance(com.google.android.material.R.style.TextAppearance_Material3_BodyLarge);
                if (action.optBoolean("destructive", false)) row.setTextColor(error);
                row.setGravity(Gravity.CENTER_VERTICAL | Gravity.START);
                row.setMinHeight(Math.round(56 * dp));
                row.setPadding(Math.round(24 * dp), 0, Math.round(24 * dp), 0);
                row.setBackgroundResource(ripple.resourceId);
                row.setOnClickListener((v) -> {
                    if (done[0]) return;
                    done[0] = true;
                    JSObject out = new JSObject();
                    out.put("index", index);
                    call.resolve(out);
                    sheet.dismiss();
                });
                list.addView(row);
            }
            // A long list scrolls inside the sheet.
            ScrollView scroll = new ScrollView(sheet.getContext());
            scroll.addView(list);
            sheet.setContentView(scroll);
            sheet.setOnDismissListener((d) -> {
                if (done[0]) return;
                done[0] = true;
                JSObject out = new JSObject();
                out.put("index", -1);
                call.resolve(out);
            });
            sheet.show();
        });
    }

    /**
     * A drop-down list as the phone's own: a Material 3 dialog with one choice,
     * right to left, scrolled to the current one. Resolves { index }, -1 when
     * dismissed.
     */
    @PluginMethod
    public void pickOne(PluginCall call) {
        String title = call.getString("title", null);
        JSArray options = call.getArray("options", new JSArray());
        int selected = call.getInt("selected", -1);
        String[] labels = new String[options.length()];
        for (int i = 0; i < labels.length; i++) labels[i] = options.optString(i, "");
        getActivity().runOnUiThread(() -> {
            final boolean[] done = { false };
            MaterialAlertDialogBuilder builder = new MaterialAlertDialogBuilder(getActivity());
            if (title != null && !title.isEmpty()) builder.setTitle(title);
            builder.setSingleChoiceItems(labels, selected, (dialog, which) -> {
                if (done[0]) return;
                done[0] = true;
                JSObject out = new JSObject();
                out.put("index", which);
                call.resolve(out);
                dialog.dismiss();
            });
            builder.setNegativeButton("إلغاء", null);
            AlertDialog dialog = builder.create();
            dialog.setOnDismissListener((d) -> {
                if (done[0]) return;
                done[0] = true;
                JSObject out = new JSObject();
                out.put("index", -1);
                call.resolve(out);
            });
            dialog.show();
            if (dialog.getWindow() != null) dialog.getWindow().getDecorView().setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        });
    }

    private static void answer(PluginCall call, boolean[] done, boolean ok) {
        if (done[0]) return;
        done[0] = true;
        JSObject out = new JSObject();
        out.put("ok", ok);
        call.resolve(out);
    }

    private static void cancelled(PluginCall call, boolean[] done) {
        if (done[0]) return;
        done[0] = true;
        JSObject out = new JSObject();
        out.put("cancelled", true);
        call.resolve(out);
    }

    /** The app is Arabic whatever the phone's language: title, text and buttons from the right. */
    private static void rightToLeft(AlertDialog dialog) {
        if (dialog.getWindow() != null) dialog.getWindow().getDecorView().setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
    }

    @PluginMethod
    public void setBackSwipe(PluginCall call) {
        call.resolve();
    }

    /**
     * The colour behind the page. It is what shows for a moment wherever the
     * page is not drawn yet (a quick fling, a screen sliding in), so it follows
     * the theme: that moment is then the page's own colour, not the green
     * launch colour from capacitor.config.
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
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView != null) webView.setBackgroundColor(color);
            if (refreshLayout != null) refreshLayout.setBackgroundColor(color);
            call.resolve();
        });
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
