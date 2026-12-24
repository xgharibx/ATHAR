package com.athar.adhkar;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * What came to «اسأل أثر» from outside its page, until the page takes it:
 * a text or a picture another app shared, words that were selected, or only the
 * wish to ask or to speak (the tile, the long press on the icon). The newest replaces what was not taken. It is
 * kept in memory alone: nothing of it is written on the phone.
 */
final class AskInbox {
    /** More than any message that can be checked at once. The page shortens it further with the person. */
    static final int MOST = 6_000;
    static final String ASK = "ask";
    static final String TALK = "talk";
    static final String SHARED = "share";
    static final String SELECTED = "select";
    static final String PICTURE = "picture";

    interface Listener {
        void arrived();
    }

    /** Set while the app is running (AskDoorsPlugin). */
    static volatile Listener listener;

    private static JSONObject waiting;

    private AskInbox() {}

    static void put(String kind, CharSequence text) {
        put(kind, text, null);
    }

    /** `picture`: a JPEG in base 64 (AskPicture), with the words that came beside it. */
    static void put(String kind, CharSequence text, String picture) {
        String said = text == null ? "" : text.toString().replace('\u0000', ' ').trim();
        JSONObject item = new JSONObject();
        try {
            item.put("kind", kind);
            item.put("text", said.length() > MOST ? cut(said) : said);
            item.put("cut", said.length() > MOST);
            if (picture != null) item.put("picture", picture);
        } catch (JSONException e) {
            return;
        }
        synchronized (AskInbox.class) {
            waiting = item;
        }
        Listener current = listener;
        if (current != null) current.arrived();
    }

    /** Hands it over once. */
    static synchronized JSONObject take() {
        JSONObject item = waiting;
        waiting = null;
        return item;
    }

    /** Never in the middle of a letter that takes two places. */
    private static String cut(String said) {
        int end = Character.isHighSurrogate(said.charAt(MOST - 1)) ? MOST - 1 : MOST;
        return said.substring(0, end);
    }
}
