package com.athar.adhkar;

import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

import org.json.JSONObject;

/** «سمّع لي», one swipe away, also with the phone locked. While it listens, a touch stops it, and another goes on. */
public class SammiTileService extends TileService {
    @Override
    public void onStartListening() {
        super.onStartListening();
        final Tile tile = getQsTile();
        if (tile == null) return;
        final JSONObject s = EarService.state();
        final boolean there = EarService.running(), paused = s != null && "paused".equals(s.optString("phase"));
        tile.setLabel(getString(R.string.sammi_label));
        if (Build.VERSION.SDK_INT >= 29) tile.setSubtitle(getString(!there ? R.string.sammi_subtitle : paused ? R.string.pocket_paused_short : R.string.pocket_hears));
        tile.setState(there && !paused ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
        tile.updateTile();
    }

    @Override
    @SuppressLint("StartActivityAndCollapseDeprecated")
    @SuppressWarnings("deprecation")
    public void onClick() {
        super.onClick();
        if (EarService.running() && !EarService.ending()) {
            EarService.ask(EarService.TOGGLE);
            return;
        }
        // Through a screen of its own: a phone lets the microphone be opened only by what the person sees.
        final Intent intent = new Intent(this, SammiActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (Build.VERSION.SDK_INT >= 34) startActivityAndCollapse(PendingIntent.getActivity(this, 7343, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        else startActivityAndCollapse(intent);
    }
}
