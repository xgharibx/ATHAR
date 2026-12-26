package com.athar.adhkar;

import android.content.Context;
import android.content.res.AssetManager;
import android.util.Base64;

import org.athark.ear.Atlas;
import org.athark.ear.Evidence;
import org.athark.ear.Quran;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.zip.GZIPInputStream;

/**
 * What every sitting of «الحفظ والتسميع» shares: the Quran's words by their sounds,
 * the table of innocent confusions, the atlas and the model. Loaded once, and
 * let go of some minutes after the last sitting.
 */
final class EarParts {
    /** The model as the page makes it from the engine's own (src/hifz2/ear/model.ts). */
    private static final String MODEL_SHA256 = "fdfb4b30a40dd036f5cdfc671288c098285322986eca60d38b73b5384dea36fb";

    final Quran quran;
    final Evidence voices;
    final Atlas atlas;
    final EarModel model;

    private static EarParts loaded;
    /** So many sittings are going on, the page's and «في جيبي» (EarService): nothing is let go of meanwhile. */
    private static int held;

    private EarParts(Context context) throws Exception {
        AssetManager assets = context.getAssets();
        quran = new Quran(read(assets, "public/data/hifz2/words.bin"));
        try (InputStream in = assets.open("public/data/hifz2/voices.txt")) {
            voices = new Evidence(in, quran);
        }
        atlas = new Atlas(quran);
        model = new EarModel(modelFile(context).getPath());
    }

    static synchronized EarParts get(Context context) throws Exception {
        if (loaded == null) loaded = new EarParts(context.getApplicationContext());
        return loaded;
    }

    /** For a sitting: it needs them until {@link #release}. */
    static synchronized EarParts hold(Context context) throws Exception {
        final EarParts parts = get(context);
        held++;
        return parts;
    }
    static synchronized void release() {
        held--;
    }

    /** Give the memory back: about 100 MB. */
    static synchronized void letGo() {
        if (loaded == null || held > 0) return;
        try {
            loaded.model.close();
        } catch (Exception ignored) {
            // It is gone either way.
        }
        loaded = null;
    }

    /** A file of the app's web part. The build unpacks «.gz» files and drops the ending; if one kept it, it is unpacked here. */
    private static byte[] read(AssetManager assets, String path) throws IOException {
        InputStream found;
        try {
            found = assets.open(path);
        } catch (IOException e) {
            found = new GZIPInputStream(assets.open(path + ".gz"));
        }
        try (InputStream in = found) {
            ByteArrayOutputStream out = new ByteArrayOutputStream(1 << 21);
            byte[] piece = new byte[1 << 16];
            for (int n; (n = in.read(piece)) > 0;) out.write(piece, 0, n);
            return out.toByteArray();
        }
    }

    // ── The model's file ──

    /** Kept out of the phone's backup: it can be downloaded again. */
    private static File modelFile(Context context) {
        return new File(context.getNoBackupFilesDir(), "ear.onnx");
    }

    static boolean hasModel(Context context) {
        return modelFile(context).isFile();
    }

    static synchronized void removeModel(Context context) {
        letGo();
        //noinspection ResultOfMethodCallIgnored
        modelFile(context).delete();
    }

    /** A piece of the file, from the page. True when it is whole and the one expected. */
    static synchronized boolean putModel(Context context, String base64, long offset, long total) throws IOException {
        File file = modelFile(context);
        File part = new File(file.getPath() + ".part");
        byte[] piece = Base64.decode(base64, Base64.DEFAULT);
        if (offset != 0 && part.length() != offset) throw new IOException("a piece is missing");
        try (FileOutputStream out = new FileOutputStream(part, offset != 0)) {
            out.write(piece);
        }
        if (offset + piece.length < total) return false;
        if (!MODEL_SHA256.equals(sha256(part))) {
            //noinspection ResultOfMethodCallIgnored
            part.delete();
            throw new IOException("the file is not the expected one");
        }
        letGo();
        if (!part.renameTo(file)) throw new IOException("the file could not be kept");
        return true;
    }

    private static String sha256(File file) throws IOException {
        try (InputStream in = new FileInputStream(file)) {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] piece = new byte[1 << 16];
            for (int n; (n = in.read(piece)) > 0;) digest.update(piece, 0, n);
            StringBuilder hex = new StringBuilder();
            for (byte b : digest.digest()) hex.append(String.format("%02x", b));
            return hex.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IOException(e);
        }
    }
}
