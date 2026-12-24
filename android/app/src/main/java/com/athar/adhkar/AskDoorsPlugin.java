package com.athar.adhkar;

import android.app.StatusBarManager;
import android.appwidget.AppWidgetManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.view.inputmethod.InputMethodManager;
import android.webkit.WebView;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

/**
 * The doors of «اسأل أثر» on the phone (src/athar2/outside.ts): the share menu,
 * «تحقّق في أثر» on selected words, the Quick Settings tile, the long press on
 * the icon, and the widget where prayers are logged.
 *
 *   ready() → the icon's long press, set as the app opens
 *   take() → { kind?: "ask" | "talk" | "share" | "select" | "picture", text?, cut?, picture? }, once; event "arrived"
 *   paste() → { text? }: what the person last copied, when they press «الصق»
 *   keyboard() → brings the keyboard up for the box the page has focused
 *   addTile() → { result: "added" | "already" | "no" | "unavailable" } (Android 13 and later)
 *   addWidget() → { result: "asked" | "unavailable" }: «صلواتي اليوم», on the home screen
 */
@CapacitorPlugin(name = "AskDoors")
public class AskDoorsPlugin extends Plugin {
    static final String SHORTCUT_ID = "ask_athar";
    static final String TALK_ID = "talk_athar";

    @Override
    public void load() {
        super.load();
        AskInbox.listener = () -> notifyListeners("arrived", new JSObject());
    }

    @PluginMethod
    public void ready(PluginCall call) {
        Context context = getContext();
        try {
            ShortcutManagerCompat.pushDynamicShortcut(context, shortcut(context, SHORTCUT_ID, R.string.shortcut_ask_short, R.drawable.ic_shortcut_ask, 0,
                new Intent(context, AskEntryActivity.class).setAction(AskEntryActivity.ACTION_ASK)));
            ShortcutManagerCompat.pushDynamicShortcut(context, shortcut(context, TALK_ID, R.string.shortcut_talk_short, R.drawable.ic_shortcut_talk, 1,
                new Intent(AskEntryActivity.ACTION_ASK).setClassName(context, AskEntryActivity.TALK)));
        } catch (RuntimeException e) {
            // Launchers may refuse while rate limited; the next start tries again.
        }
        call.resolve();
    }

    private static ShortcutInfoCompat shortcut(Context context, String id, int name, int icon, int rank, Intent opens) {
        return new ShortcutInfoCompat.Builder(context, id)
            .setShortLabel(context.getString(name))
            .setLongLabel(context.getString(name))
            .setIcon(IconCompat.createWithResource(context, icon))
            .setIntent(opens)
            .setRank(rank)
            .build();
    }

    @PluginMethod
    public void take(PluginCall call) {
        JSONObject item = AskInbox.take();
        JSObject result = new JSObject();
        if (item != null) {
            result.put("kind", item.optString("kind"));
            result.put("text", item.optString("text"));
            result.put("cut", item.optBoolean("cut"));
            if (item.has("picture")) result.put("picture", item.optString("picture"));
        }
        call.resolve(result);
    }

    @PluginMethod
    public void paste(PluginCall call) {
        ClipboardManager board = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
        ClipData copied = board == null ? null : board.getPrimaryClip();
        CharSequence text = copied == null || copied.getItemCount() == 0 ? null : copied.getItemAt(0).coerceToText(getContext());
        JSObject said = new JSObject();
        if (text != null) said.put("text", text.length() > AskInbox.MOST * 2 ? text.subSequence(0, AskInbox.MOST * 2).toString() : text.toString());
        call.resolve(said);
    }

    @PluginMethod
    public void keyboard(PluginCall call) {
        getActivity().runOnUiThread(() -> bringKeyboard(getBridge().getWebView(), 20));
        call.resolve();
    }

    /** Coming from outside, the window has the focus only a moment after the page is shown: until then a keyboard is refused. */
    private void bringKeyboard(WebView view, int tries) {
        if (!view.hasWindowFocus()) {
            if (tries > 0) view.postDelayed(() -> bringKeyboard(view, tries - 1), 100);
            return;
        }
        view.requestFocus();
        InputMethodManager keys = (InputMethodManager) getContext().getSystemService(Context.INPUT_METHOD_SERVICE);
        if (keys != null) keys.showSoftInput(view, 0);
    }

    @PluginMethod
    public void addTile(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            answer(call, "unavailable");
            return;
        }
        StatusBarManager bar = getContext().getSystemService(StatusBarManager.class);
        if (bar == null) {
            answer(call, "unavailable");
            return;
        }
        try {
            bar.requestAddTileService(new ComponentName(getContext(), AskTileService.class), getContext().getString(R.string.tile_ask_label),
                Icon.createWithResource(getContext(), R.drawable.ic_tile_ask), getContext().getMainExecutor(),
                result -> answer(call, result == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ADDED ? "added"
                    : result == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED ? "already"
                    : result == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_NOT_ADDED ? "no" : "unavailable"));
        } catch (RuntimeException e) {
            answer(call, "unavailable");
        }
    }

    @PluginMethod
    public void addWidget(PluginCall call) {
        AppWidgetManager widgets = AppWidgetManager.getInstance(getContext());
        boolean asked = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && widgets != null && widgets.isRequestPinAppWidgetSupported()
            && widgets.requestPinAppWidget(new ComponentName(getContext(), NoorPrayerLogWidgetProvider.class), null, null);
        answer(call, asked ? "asked" : "unavailable");
    }

    private static void answer(PluginCall call, String result) {
        JSObject said = new JSObject();
        said.put("result", result);
        call.resolve(said);
    }

    @Override
    protected void handleOnDestroy() {
        AskInbox.listener = null;
        super.handleOnDestroy();
    }
}
