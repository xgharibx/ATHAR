package com.athar.adhkar;

import android.os.Build;
import android.service.quicksettings.Tile;

/** «اسأل أثر», one swipe away. */
public class AskTileService extends AtharTileService {
    @Override
    protected String route() {
        return "/ask";
    }

    @Override
    protected void describe(Tile tile) {
        tile.setLabel(getString(R.string.tile_ask_label));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) tile.setSubtitle(getString(R.string.tile_ask_subtitle));
        tile.setState(Tile.STATE_INACTIVE);
    }

    @Override
    public void onClick() {
        // The page opens with the writing box ready.
        AskInbox.put(AskInbox.ASK, "");
        super.onClick();
    }
}
