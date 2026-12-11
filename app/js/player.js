// ตัวเล่นเกมที่ส่งออก (Web / .exe / APK) — ไม่มีหน้าแก้ไข ไม่ต้องมี Blockly
import { SceneEditor } from './scene.js';
import { Runtime } from './runtime.js';
import { loadAsset } from './assets.js';
import { unlockAudio } from './audio.js';

const $ = (s) => document.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
};

const KEY_LABEL = {
  space: 'กระโดด', enter: 'Enter', shift: 'Shift', any: '●',
  arrowup: '▲', arrowdown: '▼', arrowleft: '◀', arrowright: '▶',
};
const KEY_CODE = {
  space: 'Space', enter: 'Enter', shift: 'ShiftLeft',
  arrowup: 'ArrowUp', arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight',
};
const codeOf = (k) => KEY_CODE[k] || (/^[0-9]$/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase());

class Player {
  constructor(project) {
    this.project = project;
    project.assets = project.assets || [];
    this.runtime = null;
    this.editor = new SceneEditor($('#viewport'), this);
    this.editor.setMode(project.mode);
    this.editor.setSky(project.stage?.sky || '#87ceeb');
    this.editor.setPlaying(true);
    document.title = project.name || 'เกม';
    $('#title').textContent = project.name || 'เกม';
    $('#replay').onclick = () => this.start();
    this.touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    if (this.touch) this.buildTouch();
  }

  async load() {
    const bad = [];
    await Promise.all(this.project.assets.map(a => loadAsset(a).catch(() => bad.push(a.name))));
    if (bad.length) this.toast('เปิดไฟล์เหล่านี้ไม่ได้: ' + bad.join(', '), true);
    $('#loading').hidden = true;
    $('#start').hidden = false;
    $('#start-btn').onclick = () => {
      unlockAudio();
      if (this.touch && document.documentElement.requestFullscreen && !window.WT_NATIVE_APP) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
      $('#start').hidden = true;
      this.start();
    };
  }

  start() {
    if (this.runtime) this.runtime.stop();
    $('#game-over').hidden = true;
    this.editor.setPlaying(true);
    this.runtime = new Runtime(this);
    try {
      this.runtime.start();
    } catch (e) {
      console.error(e);
      this.toast('เริ่มเกมไม่ได้: ' + e.message, true);
    }
    this.editor.canvas.focus?.();
  }

  // ------ ปุ่มบนจอสำหรับมือถือ/แท็บเล็ต
  buildTouch() {
    document.body.classList.add('touch');
    const press = (k, down) => {
      const rt = this.runtime;
      if (!rt) return;
      const ev = new KeyboardEvent(down ? 'keydown' : 'keyup', { code: codeOf(k), bubbles: true, cancelable: true });
      window.dispatchEvent(ev);
    };
    // จอยสติ๊ก: ส่งทั้งลูกศรและ WASD
    const DIRS = { up: ['arrowup', 'w'], down: ['arrowdown', 's'], left: ['arrowleft', 'a'], right: ['arrowright', 'd'] };
    const held = new Set();
    const setDir = (name, on) => {
      if (on === held.has(name)) return;
      if (on) held.add(name); else held.delete(name);
      for (const k of DIRS[name]) press(k, on);
    };
    const stick = h('div', { id: 'stick' }, h('div', { id: 'stick-knob' }));
    document.body.append(stick);
    const knob = stick.firstChild;
    let sid = null;
    const moveStick = (e) => {
      const r = stick.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = e.clientX - cx, dy = e.clientY - cy;
      const max = r.width / 2;
      const len = Math.hypot(dx, dy);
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
    stick.addEventListener('pointerdown', e => { sid = e.pointerId; try { stick.setPointerCapture(sid); } catch (err) { /* ไม่เป็นไร */ } moveStick(e); e.preventDefault(); });
    stick.addEventListener('pointermove', e => { if (e.pointerId === sid) moveStick(e); });
    stick.addEventListener('pointerup', endStick);
    stick.addEventListener('pointercancel', endStick);

    // ปุ่มอื่น ๆ ที่เกมใช้ (กระโดด, a-z, ตัวเลข ...)
    const skip = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd']);
    const keys = (this.project.touchKeys || []).filter(k => !skip.has(k));
    const pad = h('div', { id: 'buttons' });
    for (const k of keys) {
      const label = KEY_LABEL[k] || k.toUpperCase();
      const b = h('button', { class: 'tbtn' + (k === 'space' ? ' big' : '') }, label);
      const down = (e) => { e.preventDefault(); b.classList.add('on'); press(k === 'any' ? 'space' : k, true); };
      const up = () => { b.classList.remove('on'); press(k === 'any' ? 'space' : k, false); };
      b.addEventListener('pointerdown', down);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
      pad.append(b);
    }
    document.body.append(pad);
  }

  // ------ สิ่งที่ runtime / ฉากเรียกใช้
  get scene() { return this.editor.scene; }
  get camera() { return this.editor.camera; }
  get controls() { return this.editor.controls; }
  get canvas() { return this.editor.canvas; }
  get overlay() { return $('#overlay'); }
  get monitorsEl() { return $('#monitors'); }
  compile() { return []; }
  setSky(c) { this.editor.setSky(c); }
  onGameStopped() { $('#game-over').hidden = false; }
  runtimeGroup() { return this.runtime ? this.runtime.group : null; }
  runtimePointer(type, ro, p) {
    if (this.runtime) this.runtime.pointer(type, ro, p ? Math.round(p.x) : undefined, p ? Math.round(p.y) : undefined);
  }
  getObj() { return null; }
  selectObject() {}
  onObjectEdited() {}
  addObject() {}
  addAssetObject() {}
  importFiles() {}
  toast(msg, err = false) {
    const t = h('div', { class: 'toast' + (err ? ' err' : '') }, msg);
    $('#toasts').append(t);
    setTimeout(() => t.remove(), err ? 6000 : 3000);
  }
}

async function getGame() {
  if (window.WT_GAME) return window.WT_GAME;
  const q = new URLSearchParams(location.search).get('game');
  if (q) return (await fetch(q)).json();
  // โปรแกรม .exe: ขอข้อมูลเกมจาก Python
  for (let i = 0; i < 100; i++) {
    if (window.pywebview && window.pywebview.api && window.pywebview.api.game_data) {
      const t = await window.pywebview.api.game_data();
      if (t) return JSON.parse(t);
      break;
    }
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error('ไม่พบข้อมูลเกม');
}

getGame().then(async (g) => {
  const p = new Player(g);
  window.player = p;
  await p.load();
}).catch(e => {
  $('#loading').textContent = 'เปิดเกมไม่ได้: ' + e.message;
});
