// Rebuild the original contact and finish cues with node scripts/assets/contact-sounds.mjs.
// Mono 16-bit PCM. Pitch sweeps supply the body, filtered noise supplies the attack.
import { writeFileSync } from 'node:fs';

const rate = 44100;
const wave = cycles => Math.sin(2 * Math.PI * cycles);
const ring = (t, hz, decay) => t < 0 ? 0 : wave(t * hz) * Math.exp(-t * decay);
function render(name, seconds, voice) {
  let seed = 1234;
  let low = 0;
  let mid = 0;
  const count = Math.round(rate * seconds);
  const wav = Buffer.alloc(44 + count * 2);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    low += (noise - low) * 0.06;
    mid += (noise - mid) * 0.45;
    const sample = voice(t, low, mid - low);
    const ramp = Math.min(1, t * 1800, (seconds - t) * 80);
    wav.writeInt16LE(Math.round(28000 * ramp * Math.tanh(sample)), 44 + i * 2);
  }
  writeFileSync(new URL('../../apps/client/public/audio/sfx/' + name + '.wav', import.meta.url), wav);
}

// A snapping attack with a low, descending drum and a short second impact.
render('heavy', 0.265, (t, low, grit) =>
  1.25 * wave(t * 65 + 4 * (1 - Math.exp(-t * 83))) * Math.exp(-t * 20) +
  2.6 * grit * Math.exp(-t * 63) + 3 * low * Math.exp(-t * 20) +
  0.53 * ring(t - 0.027, 141, 30));
// A short, hollow, damped knock.
render('block', 0.155, (t, low, grit) =>
  0.86 * ring(t, 384, 37) + 0.57 * ring(t, 625, 49) +
  0.34 * ring(t, 1240, 58) + (low + 1.2 * grit) * Math.exp(-t * 110));
// Two ascending notes with a high metallic overtone.
render('parry', 0.33, (t, _low, grit) =>
  0.51 * ring(t, 988, 23) + 0.38 * ring(t, 2964, 30) +
  0.49 * ring(t - 0.034, 1482, 16) + 0.23 * ring(t - 0.034, 2223, 22) +
  0.85 * grit * Math.exp(-t * 120));

// Three rising brass notes and a ringing sixth over a low drum. End before
// the result track reaches full volume and taper the tail to silence.
render('finish', 0.88, (t, low, grit) => {
  const brass = (delay, hz, decay) => {
    const age = t - delay;
    return Math.min(1, Math.max(0, age * 120)) * (ring(age, hz, decay) +
      0.46 * ring(age, hz * 2, decay + 2) + 0.23 * ring(age, hz * 3, decay + 3));
  };
  return 0.38 * (brass(0, 293.66, 9) + brass(0.1, 369.99, 9) + brass(0.2, 440, 6) +
    brass(0.3, 587.33, 5) + 0.65 * brass(0.3, 739.99, 6) + 0.9 * brass(0.3, 146.83, 6)) +
    0.45 * ring(t - 0.3, 82, 14) + (grit + low) * Math.exp(-Math.abs(t - 0.3) * 27);
});
