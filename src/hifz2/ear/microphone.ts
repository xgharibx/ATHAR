/**
 * The microphone on the website and in the web view, at 16 kHz, as it comes. The
 * voice is taken as it is: noise suppression wears down a long madd as if it were
 * noise, and gain control pumps; the listener copes with a room by itself.
 */
import { Resampler } from "./resample";

export type Microphone = {
  stop: () => void;
  /** A recorded reciter waits while the sheikh speaks, as a person does (the tests' cable only). */
  hold?: (on: boolean) => void;
};

/**
 * `onAway` tells when the microphone is taken for a while (a phone call: the track is
 * muted), when it is given back, and when it is gone for good (unplugged, or refused later).
 */
export async function openMicrophone(onSound: (pcm: Float32Array) => void, onAway: (what: "call" | "back" | "stopped") => void): Promise<Microphone> {
  if (import.meta.env.VITE_HIFZ2_CABLE === "on") {
    const cable = new URLSearchParams(window.location.search).get("cable") ?? sessionStorage.getItem("hifz2-cable");
    if (cable) return openCable(cable, onSound);
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  let ctx: AudioContext;
  try {
    ctx = new AudioContext({ sampleRate: 16000 });
  } catch {
    ctx = new AudioContext();
  }
  let source: MediaStreamAudioSourceNode;
  try {
    source = ctx.createMediaStreamSource(stream);
  } catch {
    // Some browsers cannot join a microphone to a context of another rate.
    void ctx.close();
    ctx = new AudioContext();
    source = ctx.createMediaStreamSource(stream);
  }
  const resampler = new Resampler(ctx.sampleRate);
  await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}worklets/ear-capture.js`);
  const node = new AudioWorkletNode(ctx, "ear-capture");
  node.port.onmessage = (e: MessageEvent<Float32Array>) => onSound(resampler.push(e.data));
  source.connect(node);
  // The node must reach the output to keep running; it writes silence.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  node.connect(mute).connect(ctx.destination);
  if (ctx.state === "suspended") await ctx.resume();
  const track = stream.getAudioTracks()[0];
  if (track) {
    track.onmute = () => onAway("call");
    track.onunmute = () => {
      // An iPhone also stops the page's sound during a call.
      if (ctx.state !== "running") void ctx.resume().catch(() => undefined);
      onAway("back");
    };
    track.onended = () => onAway("stopped");
  }
  return {
    stop: () => {
      if (track) track.onmute = track.onunmute = track.onended = null;
      node.port.onmessage = null;
      source.disconnect();
      node.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => undefined);
    },
  };
}

/**
 * For the tests and the films only (VITE_HIFZ2_CABLE): a recording in the microphone's place, at the
 * microphone's own pace. «push»: it is quiet until a test hands a recording over (window.atharSay), as a
 * lesson's learner speaks only when it is their turn.
 */
async function openCable(url: string, onSound: (pcm: Float32Array) => void): Promise<Microphone> {
  const read = async (from: string) => Float32Array.from(new Int16Array(await (await fetch(from)).arrayBuffer()), (v) => v / 32768);
  let pcm = url === "push" ? new Float32Array(0) : await read(url);
  let start = 0;
  if (url === "push") {
    (window as { atharSay?: (from: string) => Promise<number> }).atharSay = async (from) => {
      const next = await read(from);
      pcm = next;
      start = sent;
      return next.length / 16;
    };
  }
  const began = performance.now();
  (window as { atharCable?: number }).atharCable = Date.now();
  let sent = 0;
  let waited = 0;
  let since = -1;
  const id = window.setInterval(() => {
    if (since >= 0) return;
    const due = Math.floor((performance.now() - began - waited) / 100) * 1600;
    while (sent < due) {
      const block = new Float32Array(1600);
      if (sent - start < pcm.length) block.set(pcm.subarray(sent - start, sent - start + 1600));
      onSound(block);
      sent += 1600;
    }
  }, 50);
  return {
    stop: () => window.clearInterval(id),
    hold: (on) => {
      if (on === since >= 0) return;
      if (!on) waited += performance.now() - since;
      since = on ? performance.now() : -1;
    },
  };
}
