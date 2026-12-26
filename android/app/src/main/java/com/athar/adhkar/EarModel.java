package com.athar.adhkar;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;

import org.athark.ear.Hearing;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.LongBuffer;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

/**
 * The listener's model on the phone: HisnLabs Tajweed v2 (Apache-2.0) in
 * ONNX Runtime (MIT). Nothing leaves the phone, and the library's own usage
 * reports are turned off here and taken out of the manifest.
 */
final class EarModel implements Hearing.Model, AutoCloseable {
    private final OrtEnvironment env = OrtEnvironment.getEnvironment();
    private final OrtSession session;
    /** Which reading of the Quran the model listens for: Hafs. */
    private final OnnxTensor hafs;
    private ByteBuffer input = ByteBuffer.allocateDirect(0);

    EarModel(String path) throws OrtException {
        env.setTelemetry(false);
        try (OrtSession.SessionOptions options = new OrtSession.SessionOptions()) {
            options.setIntraOpNumThreads(Math.max(2, Math.min(4, Runtime.getRuntime().availableProcessors() / 2)));
            options.setInterOpNumThreads(1);
            options.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
            // Between two steps the processor may sleep; the library would otherwise keep it awake, waiting.
            options.addConfigEntry("session.intra_op.allow_spinning", "0");
            session = env.createSession(path, options);
        }
        hafs = OnnxTensor.createTensor(env, LongBuffer.wrap(new long[] { 0 }), new long[] { 1 });
    }

    @Override
    public synchronized float[] hear(float[] mel, int moments) {
        if (input.capacity() < mel.length * 4) {
            input = ByteBuffer.allocateDirect(mel.length * 4 + 4096).order(ByteOrder.nativeOrder());
        }
        input.clear();
        FloatBuffer sound = input.asFloatBuffer();
        sound.put(mel);
        sound.flip();
        try (OnnxTensor tensor = OnnxTensor.createTensor(env, sound, new long[] { 1, 80, moments })) {
            Map<String, OnnxTensor> inputs = new HashMap<>();
            inputs.put("mel", tensor);
            inputs.put("riwaya", hafs);
            try (OrtSession.Result result = session.run(inputs, Collections.singleton("logprobs"))) {
                FloatBuffer b = ((OnnxTensor) result.get(0)).getFloatBuffer();
                float[] out = new float[b.remaining()];
                b.get(out);
                return out;
            }
        } catch (OrtException e) {
            throw new IllegalStateException(e);
        }
    }

    @Override
    public synchronized void close() throws OrtException {
        hafs.close();
        session.close();
    }
}
