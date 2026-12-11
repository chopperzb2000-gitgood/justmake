// เสียงสังเคราะห์ด้วย WebAudio (ไม่ต้องมีไฟล์เสียง)
let ctx = null;
function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, start, dur, type = 'square', vol = 0.15, endFreq = null) {
  const a = ac();
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, a.currentTime + start);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, a.currentTime + start + dur);
  g.gain.setValueAtTime(0, a.currentTime + start);
  g.gain.linearRampToValueAtTime(vol, a.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + start + dur);
  o.connect(g).connect(a.destination);
  o.start(a.currentTime + start);
  o.stop(a.currentTime + start + dur + 0.02);
}

function noise(dur, vol = 0.3) {
  const a = ac();
  const n = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, n, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
  const s = a.createBufferSource();
  const g = a.createGain();
  g.gain.value = vol;
  s.buffer = buf;
  s.connect(g).connect(a.destination);
  s.start();
}

export function sfx(name) {
  try {
    switch (name) {
      case 'pop': tone(600, 0, 0.08, 'sine', 0.25, 1200); break;
      case 'coin': tone(988, 0, 0.08, 'square', 0.12); tone(1319, 0.08, 0.25, 'square', 0.12); break;
      case 'jump': tone(300, 0, 0.18, 'square', 0.12, 700); break;
      case 'boom': noise(0.5, 0.4); tone(120, 0, 0.4, 'sine', 0.3, 40); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.2, 'triangle', 0.18)); break;
      case 'lose': [392, 330, 262].forEach((f, i) => tone(f, i * 0.18, 0.25, 'triangle', 0.18)); break;
      case 'laser': tone(1400, 0, 0.15, 'sawtooth', 0.08, 200); break;
    }
  } catch (e) { /* ไม่มีอุปกรณ์เสียง */ }
}

export function note(midi, dur) {
  try {
    tone(440 * Math.pow(2, (midi - 69) / 12), 0, Math.max(0.05, dur), 'triangle', 0.2);
  } catch (e) { /* ignore */ }
}

// เรียกตอนผู้เล่นแตะ/คลิกครั้งแรก (มือถือต้องให้ผู้ใช้กดก่อนจึงจะมีเสียง)
export function unlockAudio() {
  try { ac(); } catch (e) { /* ไม่มีเสียง */ }
}
