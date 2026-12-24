package com.athar.adhkar;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

/**
 * The way into «اسأل أثر» from outside the app: «مشاركة» in any app,
 * «تحقّق في أثر» on words selected anywhere, and the long press on the icon.
 *
 * It shows nothing. It hands the text or the picture over and opens its page,
 * where the person reads it, shortens it, and says what to do with it. It is
 * another app's, so it is never acted on, and never sent anywhere by itself.
 */
public class AskEntryActivity extends Activity {
    static final String ACTION_ASK = "com.athar.adhkar.ASK";
    /** «تكلّم مع أثر»: a second name of this screen, which no other app may open, for the page listens at once. */
    static final String TALK = "com.athar.adhkar.AskTalk";
    /** As long as a picture is waited for, in milliseconds: the app that shares it may have to fetch it from the internet first. */
    private static final long LONGEST_WAIT = 8_000;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        boolean reading = false;
        try {
            // Brought back by the system, the same text would come a second time.
            if (savedInstanceState == null) reading = receive(getIntent());
        } catch (RuntimeException e) {
            // What the other app sent cannot be read: nothing to hand over.
        }
        if (!reading) finish();
    }

    /** Whether a picture is still being read: until it is, this screen stays, with nothing on it. */
    private boolean receive(Intent intent) {
        String action = intent == null ? null : intent.getAction();
        CharSequence text = Intent.ACTION_PROCESS_TEXT.equals(action) ? intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)
            : Intent.ACTION_SEND.equals(action) ? intent.getCharSequenceExtra(Intent.EXTRA_TEXT) : null;
        boolean isPicture = Intent.ACTION_SEND.equals(action) && intent.getType() != null && intent.getType().startsWith("image/");
        if (getComponentName() != null && TALK.equals(getComponentName().getClassName())) AskInbox.put(AskInbox.TALK, "");
        else if (ACTION_ASK.equals(action)) AskInbox.put(AskInbox.ASK, "");
        else if (isPicture) {
            // It may only be opened while the app that shared it lets this screen in: it is read here, before the page opens.
            // One that cannot be opened goes on without its picture, and the page says so.
            Uri shared = picture(intent);
            CharSequence beside = text == null ? "" : text;
            if (shared != null) {
                read(shared, beside);
                return true;
            }
            AskInbox.put(AskInbox.PICTURE, beside, null);
        }
        else if (text != null && !text.toString().trim().isEmpty()) {
            AskInbox.put(Intent.ACTION_SEND.equals(action) ? AskInbox.SHARED : AskInbox.SELECTED, text);
        } else return false;
        openPage();
        return false;
    }

    /** Away from the screen's own thread: the phone must not stand still meanwhile. */
    private void read(Uri shared, CharSequence beside) {
        Handler screen = new Handler(Looper.getMainLooper());
        screen.postDelayed(() -> handOver(beside, null), LONGEST_WAIT);
        new Thread(() -> {
            String picture = AskPicture.read(getContentResolver(), shared);
            screen.post(() -> handOver(beside, picture));
        }, "athar-picture").start();
    }

    /** Once, whichever comes first: the picture, or the end of the wait. Never after the person has gone elsewhere. */
    private void handOver(CharSequence beside, String picture) {
        if (isFinishing() || isDestroyed()) return;
        AskInbox.put(AskInbox.PICTURE, beside, picture);
        openPage();
        finish();
    }

    private void openPage() {
        startActivity(new Intent(this, AtharActivity.class)
            .setAction(Intent.ACTION_VIEW)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(AtharWidgetProvider.EXTRA_ROUTE, "/ask"));
    }

    /** Only what another app lends: never a file of Athar's own, which only Athar may open. */
    private Uri picture(Intent intent) {
        Uri uri = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ? intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class) : (Uri) intent.getParcelableExtra(Intent.EXTRA_STREAM);
        if (uri == null || !"content".equals(uri.getScheme())) return null;
        String owner = uri.getAuthority();
        return owner == null || owner.startsWith(getPackageName()) ? null : uri;
    }
}
