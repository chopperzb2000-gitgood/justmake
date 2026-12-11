// ปุ่มบนจอสำหรับ iPad / iPhone / มือถือ: จอยสติ๊ก + ปุ่มที่เกมใช้
// ใช้ทั้งในตัวเล่นเกมที่ส่งออก (player.js) และตอนกดเล่นในโปรแกรม (main.js)

export const KEY_LABEL = {
  space: 'กระโดด', enter: 'Enter', shift: 'Shift', any: '●',
  arrowup: '▲', arrowdown: '▼', arrowleft: '◀', arrowright: '▶',
};
const KEY_CODE = {
  space: 'Space', enter: 'Enter', shift: 'ShiftLeft',
  arrowup: 'ArrowUp', arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight',
};
export const codeOf = (k) => KEY_CODE[k] || (/^[0-9]$/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase());

// เครื่องที่ใช้นิ้วเป็นหลัก (iPad, iPhone, มือถือ, แท็บเล็ต)
export function isTouchDevice() {
  return matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
}

// ปุ่มที่เกมนี้ใช้ ดูจากบล็อก "เมื่อกดปุ่ม" / "ปุ่ม … ถูกกด" และบล็อกควบคุมตัวละคร
export function gameKeys(project) {
  const keys = new Set();
  const scan = JSON.stringify(project);
  for (const m of scan.matchAll(/"KEY":"([^"]+)"/g)) keys.add(m[1]);
  if (scan.includes('"type":"wt_control"')) keys.add('space');
  return [...keys];
}

const make = (tag, attrs = {}, text) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
};

// สร้างปุ่มบนจอใน host แล้วคืนฟังก์ชันสำหรับเอาออก
export function createTouchControls(host, keys) {
  const press = (k, down) => {
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code: codeOf(k), bubbles: true, cancelable: true }));
  };
  // จอยสติ๊ก: ส่งทั้งลูกศรและ WASD
  const DIRS = { up: ['arrowup', 'w'], down: ['arrowdown', 's'], left: ['arrowleft', 'a'], right: ['arrowright', 'd'] };
  const held = new Set();
  const setDir = (name, on) => {
    if (on === held.has(name)) return;
    if (on) held.add(name); else held.delete(name);
    for (const k of DIRS[name]) press(k, on);
  };
  const stick = make('div', { id: 'stick' });
  const knob = make('div', { id: 'stick-knob' });
  stick.append(knob);
  let sid = null;
  const moveStick = (e) => {
    const r = stick.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const max = r.width / 2, len = Math.hypot(dx, dy);
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const dead = max * 0.3;
    setDir('right', dx > dead);
    setDir('left', dx < -dead);
    setDir('down', dy > dead);
    setDir('up', dy < -dead);
  };
  const endStick = () => {
    sid = null;
    knob.style.transform = '';
    for (const n of Object.keys(DIRS)) setDir(n, false);
  };
  stick.addEventListener('pointerdown', e => { sid = e.pointerId; try { stick.setPointerCapture(sid); } catch (err) { /* ไม่เป็นไร */ } moveStick(e); e.preventDefault(); e.stopPropagation(); });
  stick.addEventListener('pointermove', e => { if (e.pointerId === sid) moveStick(e); });
  stick.addEventListener('pointerup', endStick);
  stick.addEventListener('pointercancel', endStick);

  // ปุ่มอื่น ๆ ที่เกมใช้ (กระโดด, a-z, ตัวเลข ...)
  const skip = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd']);
  const pad = make('div', { id: 'buttons' });
  const pressed = new Set();
  for (const k of keys.filter(k => !skip.has(k))) {
    const key = k === 'any' ? 'space' : k;
    const b = make('button', { class: 'tbtn' + (k === 'space' ? ' big' : ''), type: 'button' }, KEY_LABEL[k] || k.toUpperCase());
    const down = (e) => { e.preventDefault(); e.stopPropagation(); b.classList.add('on'); pressed.add(key); press(key, true); };
    const up = () => { if (!b.classList.contains('on')) return; b.classList.remove('on'); pressed.delete(key); press(key, false); };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('pointerleave', up);
    pad.append(b);
  }
  host.append(stick, pad);
  return () => {
    endStick();
    for (const k of pressed) press(k, false);
    stick.remove();
    pad.remove();
  };
}
