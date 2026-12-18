// The voice plaque's recording, in the browser: any recording or audio file → trimmed mono 22.05 kHz 16-bit WAV
// (plays on every phone from the QR page) + the 128-value envelope that becomes the printed soundwave.
import { barCount } from "@/lib/maker/spec";

export const RATE = 22050;
export const MAX_SECONDS = 30;
export type Voice = { wav: Blob; seconds: number; bars: number[]; url: string };

type Ctx = typeof AudioContext;
const AudioCtx = (): Ctx => (window.AudioContext ?? (window as unknown as { webkitAudioContext: Ctx }).webkitAudioContext) as Ctx;

/** Decodes, mixes to mono, trims silence at both ends, caps at 30 s, resamples and normalises. */
export async function prepareVoice(input: Blob): Promise<Voice> {
  const ctx = new (AudioCtx())();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await input.arrayBuffer());
  } finally {
    void ctx.close();
  }
  const n = decoded.length;
  const mono = new Float32Array(n);
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const d = decoded.getChannelData(c);
    for (let i = 0; i < n; i++) mono[i] += d[i] / decoded.numberOfChannels;
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(mono[i]));
  if (peak < 0.003) throw Error("silent");
  // Trim quiet ends (below 4 % of the peak), keeping 0.15 s of air.
  const quiet = peak * 0.04,
    pad = Math.round(decoded.sampleRate * 0.15);
  let a = 0,
    z = n - 1;
  while (a < n && Math.abs(mono[a]) < quiet) a++;
  while (z > a && Math.abs(mono[z]) < quiet) z--;
  a = Math.max(0, a - pad);
  z = Math.min(n - 1, z + pad, a + MAX_SECONDS * decoded.sampleRate - 1);
  const clip = mono.subarray(a, z + 1);
  if (clip.length < decoded.sampleRate * 0.5) throw Error("short");
  // Resample with the browser's own resampler.
  const frames = Math.max(1, Math.round((clip.length * RATE) / decoded.sampleRate));
  const off = new OfflineAudioContext(1, frames, RATE);
  const source = off.createBuffer(1, clip.length, decoded.sampleRate);
  source.copyToChannel(clip, 0);
  const node = off.createBufferSource();
  node.buffer = source;
  node.connect(off.destination);
  node.start();
  const out = (await off.startRendering()).getChannelData(0);
  let top = 0;
  for (let i = 0; i < out.length; i++) top = Math.max(top, Math.abs(out[i]));
  const gain = top > 0 ? 0.95 / top : 1;
  const pcm = new Int16Array(out.length);
  for (let i = 0; i < out.length; i++) pcm[i] = Math.max(-32767, Math.min(32767, Math.round(out[i] * gain * 32767)));
  const wav = toWav(pcm);
  return { wav, seconds: pcm.length / RATE, bars: envelope(out), url: URL.createObjectURL(wav) };
}

/** Loudness in 128 slices (RMS), scaled 4…100 so quiet passages still print as short bars. */
export function envelope(samples: Float32Array) {
  const step = samples.length / barCount;
  const rms = Array.from({ length: barCount }, (_, i) => {
    const a = Math.floor(i * step),
      z = Math.max(a + 1, Math.floor((i + 1) * step));
    let s = 0;
    for (let k = a; k < z; k++) s += samples[k] * samples[k];
    return Math.sqrt(s / (z - a));
  });
  const max = Math.max(...rms) || 1;
  return rms.map((v) => Math.max(4, Math.min(100, Math.round(100 * Math.sqrt(v / max)))));
}

function toWav(pcm: Int16Array) {
  const b = new ArrayBuffer(44 + pcm.length * 2);
  const d = new DataView(b);
  const text = (o: number, s: string) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
  text(0, "RIFF");
  d.setUint32(4, 36 + pcm.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  d.setUint32(16, 16, true);
  d.setUint16(20, 1, true);
  d.setUint16(22, 1, true);
  d.setUint32(24, RATE, true);
  d.setUint32(28, RATE * 2, true);
  d.setUint16(32, 2, true);
  d.setUint16(34, 16, true);
  text(36, "data");
  d.setUint32(40, pcm.length * 2, true);
  new Int16Array(b, 44).set(pcm);
  return new Blob([b], { type: "audio/wav" });
}

/** Microphone recording; resolves when stopped (or after 30 s). Needs https or localhost. */
export async function record(onLevel: (v: number) => void) {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw Error("insecure");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const ctx = new (AudioCtx())();
  const meter = ctx.createAnalyser();
  meter.fftSize = 512;
  ctx.createMediaStreamSource(stream).connect(meter);
  const data = new Float32Array(meter.fftSize);
  let frame = 0;
  const tick = () => {
    meter.getFloatTimeDomainData(data);
    let s = 0;
    for (const x of data) s += x * x;
    onLevel(Math.min(1, Math.sqrt(s / data.length) * 4));
    frame = requestAnimationFrame(tick);
  };
  tick();
  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      cancelAnimationFrame(frame);
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
      resolve(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
    };
  });
  recorder.start(250);
  const limit = setTimeout(() => recorder.state !== "inactive" && recorder.stop(), MAX_SECONDS * 1000);
  return {
    stop() {
      clearTimeout(limit);
      if (recorder.state !== "inactive") recorder.stop();
    },
    done,
  };
}
