// ตัวเล่นเกมที่ส่งออก (Web / .exe / APK) — ไม่มีหน้าแก้ไข ไม่ต้องมี Blockly
import { SceneEditor } from './scene.js';
import { Runtime } from './runtime.js';
import { loadAsset } from './assets.js';
import { unlockAudio } from './audio.js';
import { createTouchControls } from './touch.js';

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
    createTouchControls(document.body, this.project.touchKeys || []);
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
