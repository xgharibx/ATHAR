package com.athar.adhkar;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextClock;
import android.widget.TextView;

import androidx.core.content.ContextCompat;
import java.util.Locale;

/**
 * The full-screen Stop screen over the lock screen while the Adhan alarm rings,
 * or a reminder that wakes (WakeAlarms): the hour, what it is for, the dhikr of
 * waking, and two buttons, «استيقظتُ» and five more minutes.
 */
public class AdhanAlarmActivity extends Activity {
    static final String ACTION_FINISH = "com.athar.adhkar.ADHAN_ALARM_FINISH";

    private final BroadcastReceiver finish = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            finish();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        boolean wake = getIntent().getBooleanExtra(WakeAlarms.EXTRA_WAKE, false);
        String title = getIntent().getStringExtra(AdhanAlarm.EXTRA_TITLE);
        if (title == null || title.isEmpty()) title = "حان وقت الصلاة";
        float density = getResources().getDisplayMetrics().density;

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#0F1F15"));
        root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        int pad = (int) (32 * density);
        root.setPadding(pad, pad, pad, pad);

        TextView brand = new TextView(this);
        brand.setText("أثر");
        brand.setTextColor(Color.parseColor("#D8B46A"));
        brand.setTextSize(22);
        brand.setGravity(Gravity.CENTER);
        root.addView(brand);

        if (wake) {
            TextClock clock = new TextClock(this);
            clock.setFormat12Hour("h:mm");
            clock.setFormat24Hour("H:mm");
            clock.setTextLocale(new Locale("ar", "EG"));
            clock.setTextColor(Color.WHITE);
            clock.setTextSize(64);
            clock.setGravity(Gravity.CENTER);
            clock.setPadding(0, (int) (20 * density), 0, 0);
            root.addView(clock);
        }

        TextView heading = new TextView(this);
        heading.setText(title);
        heading.setTextColor(Color.WHITE);
        heading.setTextSize(30);
        heading.setTypeface(Typeface.DEFAULT_BOLD);
        heading.setGravity(Gravity.CENTER);
        heading.setPadding(0, (int) (24 * density), 0, (int) (12 * density));
        root.addView(heading);

        TextView verse = new TextView(this);
        // On waking: the dhikr of public/data/adhkar.json, from Sahih al-Bukhari 6312.
        verse.setText(wake ? "الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ"
            : "﴿ إِنَّ الصَّلَاةَ كَانَتْ عَلَى الْمُؤْمِنِينَ كِتَابًا مَّوْقُوتًا ﴾");
        verse.setTextColor(Color.parseColor("#CCFFFFFF"));
        verse.setTextSize(16);
        verse.setGravity(Gravity.CENTER);
        root.addView(verse);

        Button stop = new Button(this);
        stop.setText(wake ? R.string.wake_alarm_awake : R.string.adhan_alarm_stop);
        stop.setTextSize(20);
        stop.setTextColor(Color.parseColor("#0F1F15"));
        stop.setAllCaps(false);
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(Color.parseColor("#D8B46A"));
        shape.setCornerRadius(32 * density);
        stop.setBackground(shape);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, (int) (64 * density));
        params.topMargin = (int) (48 * density);
        stop.setLayoutParams(params);
        stop.setOnClickListener(view -> {
            startService(new Intent(this, AdhanAlarmService.class).setAction(AdhanAlarmService.ACTION_STOP));
            finish();
        });
        root.addView(stop);

        if (wake) {
            Button later = new Button(this);
            later.setText(R.string.wake_alarm_snooze);
            later.setTextSize(18);
            later.setTextColor(Color.WHITE);
            later.setAllCaps(false);
            GradientDrawable line = new GradientDrawable();
            line.setColor(Color.TRANSPARENT);
            line.setStroke(Math.max(1, (int) density), Color.parseColor("#99FFFFFF"));
            line.setCornerRadius(32 * density);
            later.setBackground(line);
            LinearLayout.LayoutParams under = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (int) (60 * density));
            under.topMargin = (int) (14 * density);
            later.setLayoutParams(under);
            later.setOnClickListener(view -> {
                startService(new Intent(this, AdhanAlarmService.class).setAction(AdhanAlarmService.ACTION_SNOOZE));
                finish();
            });
            root.addView(later);
        }

        setContentView(root);
        ContextCompat.registerReceiver(this, finish, new IntentFilter(ACTION_FINISH), ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    /** Another alarm while this one is still on the screen: the screen is drawn again for it. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        recreate();
    }

    @Override
    protected void onDestroy() {
        unregisterReceiver(finish);
        super.onDestroy();
    }
}
