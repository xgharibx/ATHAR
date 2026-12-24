package com.athar.adhkar;

import android.content.ContentResolver;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ImageDecoder;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;
import androidx.annotation.WorkerThread;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

/**
 * A picture another app shared with «اسأل أثر», made small enough to be cut
 * and read. It is drawn anew, so the place and the hour that a photograph
 * carries inside it are left behind.
 */
final class AskPicture {
    /** The longest side, in pixels: enough for the letters of a long message. */
    static final int LONGEST = 1_600;

    private AskPicture() {}

    /** A JPEG in base 64, or null when it is no picture that this phone can open. */
    @WorkerThread
    static String read(ContentResolver resolver, Uri uri) {
        try {
            Bitmap picture = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? decode(resolver, uri) : decodeOld(resolver, uri);
            if (picture == null) return null;
            // Where a picture is clear, a JPEG would be black.
            Bitmap page = Bitmap.createBitmap(picture.getWidth(), picture.getHeight(), Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(page);
            canvas.drawColor(Color.WHITE);
            canvas.drawBitmap(picture, 0, 0, null);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            page.compress(Bitmap.CompressFormat.JPEG, 86, out);
            picture.recycle();
            page.recycle();
            return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (IOException | RuntimeException | OutOfMemoryError e) {
            return null;
        }
    }

    /** Turned the way it was taken, and never opened larger than it is needed. */
    @android.annotation.TargetApi(Build.VERSION_CODES.P)
    private static Bitmap decode(ContentResolver resolver, Uri uri) throws IOException {
        return ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, uri), (decoder, info, source) -> {
            int width = info.getSize().getWidth(), height = info.getSize().getHeight();
            int[] size = fit(width, height);
            decoder.setTargetSize(size[0], size[1]);
            decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
        });
    }

    private static Bitmap decodeOld(ContentResolver resolver, Uri uri) throws IOException {
        BitmapFactory.Options look = new BitmapFactory.Options();
        look.inJustDecodeBounds = true;
        try (InputStream in = resolver.openInputStream(uri)) {
            BitmapFactory.decodeStream(in, null, look);
        }
        if (look.outWidth <= 0 || look.outHeight <= 0) return null;
        int[] size = fit(look.outWidth, look.outHeight);
        BitmapFactory.Options open = new BitmapFactory.Options();
        open.inSampleSize = Math.max(1, Integer.highestOneBit(look.outWidth / size[0]));
        try (InputStream in = resolver.openInputStream(uri)) {
            Bitmap whole = BitmapFactory.decodeStream(in, null, open);
            return whole == null ? null : Bitmap.createScaledBitmap(whole, size[0], size[1], true);
        }
    }

    /** The same shape, with its long side no longer than LONGEST. */
    static int[] fit(int width, int height) {
        double scale = Math.min(1.0, (double) LONGEST / Math.max(width, height));
        return new int[] { Math.max(1, (int) Math.round(width * scale)), Math.max(1, (int) Math.round(height * scale)) };
    }
}
