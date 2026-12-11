// ตัวรันเกม: สคริปต์แบบ Scratch (หลายสคริปต์พร้อมกัน) + ฟิสิกส์ + กล้อง
import * as THREE from 'three';
import * as CANNON from '../lib/cannon-es.js';
import { buildVisual, applyTransform, setColor, setOpacity, physicsShape, textTexture, emojiTexture, swapAsset, applyTexture } from './objects.js';
import { getLoaded } from './assets.js';
import { materialize } from './compiled.js';
import { sfx, note } from './audio.js';

const STOP = { wtStop: true };
const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const MAX_CLONES = 300;

const isNumLike = v => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)));

class Thread {
  constructor(rt, ro, script) {
    this.rt = rt; this.ro = ro; this.script = script;
    this.killed = false; this.done = false;
  }
  tick() {
    if (this.killed || this.rt.halted) return Promise.reject(STOP);
    return new Promise((res, rej) => this.rt.waiters.push({ t: this, res, rej }));
  }
  async wait(s) {
    const end = this.rt.time + Math.max(0, Number(s) || 0);
    do { await this.tick(); } while (this.rt.time < end);
  }
}

const KEYMAP = { Space: 'space', ArrowUp: 'arrowup', ArrowDown: 'arrowdown', ArrowLeft: 'arrowleft', ArrowRight: 'arrowright',
  Enter: 'enter', NumpadEnter: 'enter', ShiftLeft: 'shift', ShiftRight: 'shift' };
export function codeToKey(code) {
  if (KEYMAP[code]) return KEYMAP[code];
  if (code.startsWith('Key')) return code.slice(3).toLowerCase();
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad') && code.length === 7) return code.slice(6);
  return code.toLowerCase();
}

export class Runtime {
  constructor(studio) {
    this.S = studio;
    this.STOP = STOP;
    this.mode = studio.project.mode;
    this.is3 = this.mode !== '2d';
  }

  // ------------------------------------------------------------ start / stop
  start() {
    const S = this.S, P = S.project;
    this.time = 0;
    this.timerStart = 0;
    this.waiters = [];
    this.threads = new Set();
    this.running = new Map();
    this.halted = false;
    this.frozen = false;
    this.robjs = [];
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, down: false };
    this.vars = {};
    this.shownVars = new Set();
    this.cam = { mode: null, target: null, last: null };
    this.uid = 1;
    for (const v of P.variables || []) this.vars[typeof v === 'string' ? v : v.name] = 0;
    this.group = new THREE.Group();
    S.scene.add(this.group);

    // ฟิสิกส์ (เฉพาะ 3D)
    if (this.is3) {
      const w = new CANNON.World({ gravity: new CANNON.Vec3(0, P.stage.gravity ?? -50, 0) });
      w.defaultContactMaterial.friction = 0.3;
      w.defaultContactMaterial.restitution = 0.15;
      this.humanMat = new CANNON.Material('human');
      w.addContactMaterial(new CANNON.ContactMaterial(this.humanMat, w.defaultMaterial, { friction: 0, restitution: 0 }));
      this.world = w;
    }

    // คอมไพล์บล็อก
    this.scripts = new Map();
    const compileErr = [];
    for (const o of [P.stage, ...P.objects]) {
      try {
        this.scripts.set(o.id, P.compiled ? materialize(P.compiled[o.id]) : S.compile(o.blocks));
      } catch (e) {
        compileErr.push(`${o.name}: ${e.message}`);
        this.scripts.set(o.id, []);
      }
    }
    if (compileErr.length) S.toast('บล็อกบางส่วนมีปัญหา: ' + compileErr.join(', '), true);

    this.stageObj = { id: P.stage.id, data: P.stage, isStage: true, isClone: false, uid: this.uid++, root: new THREE.Group(), scalePct: 100, dir: 90 };
    this.robjs.push(this.stageObj);
    for (const o of P.objects) this.createRObj(JSON.parse(JSON.stringify({ ...o, blocks: null })), false);

    this.onKeyDown = (e) => this.keyDown(e);
    this.onKeyUp = (e) => this.keys.delete(codeToKey(e.code));
    this.onBlur = () => this.keys.clear();
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.onBlur);

    for (const ro of [...this.robjs]) this.fire(ro, 'wt_when_flag');
    this.last = performance.now();
    this.loopFn = (t) => this.loop(t);
    this.raf = requestAnimationFrame(this.loopFn);
  }

  stop() {
    this.halted = true;
    cancelAnimationFrame(this.raf);
    for (const w of this.waiters) w.rej(STOP);
    this.waiters = [];
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onBlur);
    for (const ro of this.robjs) if (ro.bubble) ro.bubble.remove();
    this.S.scene.remove(this.group);
    this.group.traverse(m => { if (m.geometry && !m.geometry.userData?.shared) { /* geometries are shared */ } });
    this.S.monitorsEl.innerHTML = '';
    this.world = null;
  }

  // ------------------------------------------------------------ objects
  createRObj(data, isClone, src) {
    const root = buildVisual(data, this.mode);
    this.group.add(root);
    const ro = {
      id: isClone ? src.id : data.id, uid: this.uid++, data, isClone, root,
      scalePct: isClone ? src.scalePct : 100, baseSize: isClone ? src.baseSize.slice() : data.size.slice(),
      dir: isClone ? src.dir : (90 - (data.rot[2] || 0)), body: null, ctrl: isClone && src.ctrl ? { ...src.ctrl } : null,
      say: '', bubble: null, touchPrev: new Map(), deleted: false, grounded: false, walkT: 0,
    };
    root.userData.ro = ro;
    if (this.is3) this.makeBody(ro);
    if (data.type === 'model' && data.autoAnim !== false) this.playAnim(ro, '_first', 'loop');
    // ใส่ไว้ใต้ต้นแบบ (ลำดับไม่สำคัญใน 3D)
    this.robjs.push(ro);
    return ro;
  }

  makeBody(ro) {
    const d = ro.data;
    if (this.world == null) return;
    if (ro.body) { this.world.removeBody(ro.body); ro.body = null; }
    if (d.anchored && !d.collide) return;
    const scaled = { ...d, size: ro.baseSize.map(v => v * ro.scalePct / 100) };
    const b = new CANNON.Body({
      mass: d.anchored ? 0 : (d.type === 'human' ? 2 : 1),
      type: d.anchored ? CANNON.Body.KINEMATIC : CANNON.Body.DYNAMIC,
      material: d.type === 'human' ? this.humanMat : this.world.defaultMaterial,
      fixedRotation: d.type === 'human',
      linearDamping: d.type === 'ball' ? 0.1 : 0.01,
      angularDamping: 0.3,
    });
    b.addShape(physicsShape(scaled));
    if (!d.collide) b.collisionResponse = false;
    b.position.copy(ro.root.position);
    b.quaternion.copy(ro.root.quaternion);
    b.allowSleep = false;
    b.ro = ro;
    this.world.addBody(b);
    ro.body = b;
  }

  syncBody(ro) {
    if (!ro.body) return;
    ro.body.position.copy(ro.root.position);
    ro.body.quaternion.copy(ro.root.quaternion);
    ro.body.aabbNeedsUpdate = true;
  }

  removeRObj(ro) {
    ro.deleted = true;
    this.group.remove(ro.root);
    if (ro.body && this.world) this.world.removeBody(ro.body);
    if (ro.bubble) ro.bubble.remove();
    if (this.cam.target === ro) this.cam.target = null;
    this.robjs = this.robjs.filter(r => r !== ro);
    for (const t of this.threads) if (t.ro === ro) t.killed = true;
  }

  find(id, me) {
    if (id === '_me') return me;
    return this.robjs.find(r => r.id === id && !r.isClone && !r.isStage) || null;
  }

  // ------------------------------------------------------------ threads / events
  startScript(ro, sc, restart = false) {
    const key = ro.uid + ':' + sc.blockId;
    const old = this.running.get(key);
    if (old && !old.done) {
      if (!restart) return old;
      old.killed = true;
    }
    const t = new Thread(this, ro, sc);
    this.running.set(key, t);
    this.threads.add(t);
    let p;
    try {
      p = sc.fn(t, ro, this);
    } catch (e) {
      p = Promise.reject(e);
    }
    p.then(() => { t.done = true; this.threads.delete(t); },
      (e) => {
        t.done = true;
        this.threads.delete(t);
        if (e !== STOP && !this.halted) this.error(e, ro);
      });
    return t;
  }

  scriptsOf(ro) {
    return this.scripts.get(ro.isStage ? ro.id : ro.id) || [];
  }

  fire(ro, kind, arg, restart = false) {
    const out = [];
    if (ro.deleted) return out;
    for (const sc of this.scriptsOf(ro)) {
      if (sc.kind !== kind) continue;
      if (arg !== undefined && sc.arg !== arg && !(kind === 'wt_when_key' && sc.arg === 'any')) continue;
      out.push(this.startScript(ro, sc, restart));
    }
    return out;
  }

  error(e, ro) {
    console.error(e);
    this.S.toast(`เกิดข้อผิดพลาดในสคริปต์ของ "${ro.data?.name || 'ฉาก'}": ${e.message || e}`, true);
  }

  keyDown(e) {
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const k = codeToKey(e.code);
    if (['space', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    this.keys.add(k);
    if (this.halted || this.frozen) return;
    for (const ro of [...this.robjs]) this.fire(ro, 'wt_when_key', k);
  }

  pointer(type, ro, x, y) {
    if (x !== undefined) { this.mouse.x = x; this.mouse.y = y; }
    if (type === 'down') {
      this.mouse.down = true;
      if (!this.frozen && ro) this.fire(ro, 'wt_when_clicked');
      else if (!this.frozen && !ro) this.fire(this.stageObj, 'wt_when_clicked');
    } else if (type === 'up') {
      this.mouse.down = false;
    }
  }

  // ------------------------------------------------------------ main loop
  loop(now) {
    if (this.halted) return;
    this.raf = requestAnimationFrame(this.loopFn);
    const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
    this.last = now;
    if (!this.frozen) {
      this.time += dt;
      this.controllers(dt);
      if (this.world) {
        for (const ro of this.robjs) {
          if (!ro.body) continue;
          if (ro.body.type !== CANNON.Body.DYNAMIC) this.syncBody(ro);
          ro.body.collisionResponse = !!ro.data.collide && !(ro.followUntil > this.time);
        }
        this.world.step(1 / 60, dt, 4);
        for (const ro of this.robjs) {
          const b = ro.body;
          if (b && b.type === CANNON.Body.DYNAMIC) {
            ro.root.position.copy(b.position);
            ro.root.quaternion.copy(b.quaternion);
          }
        }
        this.computeGrounded();
        for (const ro of this.robjs) {
          if (ro.body && ro.body.type === CANNON.Body.DYNAMIC && ro.root.position.y < -200) {
            ro.body.velocity.set(0, 0, 0);
          }
        }
      }
      this.animate(dt);
      this.edgeHats();
      // ปลุกสคริปต์ที่รอเฟรมถัดไป
      const w = this.waiters;
      this.waiters = [];
      for (const x of w) {
        if (x.t.killed || this.halted) x.rej(STOP); else x.res();
      }
    }
    this.updateCamera(dt);
    this.drawOverlay();
  }

  computeGrounded() {
    for (const ro of this.robjs) ro.grounded = false;
    for (const c of this.world.contacts) {
      const bi = c.bi, bj = c.bj;
      if (bi.ro && c.ni.y < -0.5 && bj.collisionResponse) bi.ro.grounded = true;
      if (bj.ro && c.ni.y > 0.5 && bi.collisionResponse) bj.ro.grounded = true;
    }
  }

  controllers(dt) {
    const k = this.keys;
    for (const ro of this.robjs) {
      const c = ro.ctrl;
      if (!c || ro.deleted) continue;
      let f = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
      let r = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
      if (!this.is3) {
        ro.root.position.x += r * c.speed * dt * 30;
        ro.root.position.y += f * c.speed * dt * 30;
        if (r || f) ro.dir = Math.atan2(r, f) * R2D;
        continue;
      }
      let vx = 0, vz = 0;
      if (this.cam.mode === 'first' && this.cam.target === ro) {
        // มุมมองบุคคลที่หนึ่ง: A/D หันซ้ายขวา  W/S เดินหน้าถอยหลัง
        ro.root.rotation.y -= r * 2.6 * dt;
        const y = ro.root.rotation.y;
        vx = Math.sin(y) * f * c.speed;
        vz = Math.cos(y) * f * c.speed;
      } else {
        // เดินตามมุมกล้อง
        const cam = this.S.camera;
        const fwd = new THREE.Vector3();
        cam.getWorldDirection(fwd);
        fwd.y = 0;
        if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
        fwd.normalize();
        const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
        const mv = fwd.multiplyScalar(f).add(right.multiplyScalar(r));
        if (mv.lengthSq() > 0) {
          mv.normalize();
          vx = mv.x * c.speed;
          vz = mv.z * c.speed;
          const target = Math.atan2(mv.x, mv.z);
          let cur = ro.root.rotation.y;
          let diff = ((target - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          ro.root.rotation.y = cur + diff * Math.min(1, dt * 14);
        }
      }
      const b = ro.body;
      if (b && b.type === CANNON.Body.DYNAMIC) {
        b.velocity.x = vx;
        b.velocity.z = vz;
        b.quaternion.setFromEuler(0, ro.root.rotation.y, 0, 'YXZ');
        if (c.jump > 0 && k.has('space') && ro.grounded && b.velocity.y < 1) {
          b.velocity.y = c.jump;
          ro.grounded = false;
        }
      } else {
        ro.root.position.x += vx * dt;
        ro.root.position.z += vz * dt;
        this.syncBody(ro);
      }
    }
  }

  animate(dt) {
    for (const ro of this.robjs) {
      if (ro.mixer) ro.mixer.update(dt);
      const limbs = ro.root.userData?.limbs;
      if (!limbs) continue;
      let speed = 0;
      if (ro.body) speed = Math.hypot(ro.body.velocity.x, ro.body.velocity.z);
      if (ro.lastPos) speed = Math.max(speed, ro.root.position.distanceTo(ro.lastPos) / Math.max(dt, 1e-3) * (ro.body ? 0 : 1));
      ro.lastPos = ro.root.position.clone();
      const moving = speed > 0.5;
      ro.walkT += moving ? dt * 10 : 0;
      const a = moving ? Math.sin(ro.walkT) * 0.7 : 0;
      const air = this.is3 && ro.body && !ro.grounded ? 0.5 : 0;
      limbs.legL.rotation.x = a;
      limbs.legR.rotation.x = -a;
      limbs.armL.rotation.x = -a - air;
      limbs.armR.rotation.x = a - air;
    }
  }

  edgeHats() {
    for (const ro of [...this.robjs]) {
      if (ro.deleted) continue;
      for (const sc of this.scriptsOf(ro)) {
        if (sc.kind === 'wt_when_touch') {
          const now = this.touching(ro, sc.arg);
          const prev = ro.touchPrev.get(sc.blockId) || false;
          if (now && !prev) this.startScript(ro, sc);
          ro.touchPrev.set(sc.blockId, now);
        } else if (sc.kind === 'wt_when_cond') {
          let now = false;
          try { now = sc.arg(this, ro); } catch (e) { now = false; }
          const prev = ro.touchPrev.get(sc.blockId) || false;
          if (now && !prev) this.startScript(ro, sc);
          ro.touchPrev.set(sc.blockId, now);
        }
      }
    }
  }

  updateCamera() {
    const S = this.S, cam = this.cam;
    const t = cam.target;
    if (!t || t.deleted) return;
    const p = t.root.position;
    if (!this.is3) {
      S.camera.position.x = p.x;
      S.camera.position.y = p.y;
      return;
    }
    if (cam.mode === 'first') {
      const h = t.baseSize[1] * t.scalePct / 100;
      const y = t.root.rotation.y;
      S.camera.position.set(p.x, p.y + h * 0.35, p.z);
      S.camera.lookAt(p.x + Math.sin(y) * 10, p.y + h * 0.3, p.z + Math.cos(y) * 10);
      S.controls.enabled = false;
      return;
    }
    S.controls.enabled = true;
    if (!cam.last) {
      const y = t.root.rotation.y;
      S.camera.position.set(p.x - Math.sin(y) * 14, p.y + 7, p.z - Math.cos(y) * 14);
      cam.last = p.clone();
    }
    const delta = p.clone().sub(cam.last);
    S.camera.position.add(delta);
    S.controls.target.set(p.x, p.y + 1.5, p.z);
    cam.last.copy(p);
    S.controls.update();
  }

  // ------------------------------------------------------------ overlay (คำพูด / ตัวแปร)
  drawOverlay() {
    const S = this.S;
    const rect = S.canvas.getBoundingClientRect();
    for (const ro of this.robjs) {
      if (!ro.say || ro.deleted || !ro.root.visible) {
        if (ro.bubble) ro.bubble.style.display = 'none';
        continue;
      }
      if (!ro.bubble) {
        ro.bubble = document.createElement('div');
        ro.bubble.className = 'bubble';
        S.overlay.appendChild(ro.bubble);
      }
      if (ro.bubble.textContent !== ro.say) ro.bubble.textContent = ro.say;
      const box = this.box(ro);
      const v = new THREE.Vector3(ro.root.position.x, box.max.y, ro.root.position.z).project(S.camera);
      if (v.z > 1) { ro.bubble.style.display = 'none'; continue; }
      ro.bubble.style.display = 'block';
      ro.bubble.style.left = ((v.x + 1) / 2 * rect.width) + 'px';
      ro.bubble.style.top = ((1 - v.y) / 2 * rect.height) + 'px';
    }
    const html = [...this.shownVars].map(n => `<div class="mon"><span>${esc(n)}</span><b>${esc(fmt(this.vars[n]))}</b></div>`).join('');
    if (S.monitorsEl._html !== html) {
      S.monitorsEl.innerHTML = html;
      S.monitorsEl._html = html;
    }
  }

  // ------------------------------------------------------------ geometry helpers
  box(ro) {
    if (ro._boxT === this.time && ro._box) return ro._box;
    const b = new THREE.Box3();
    const t = ro.data.type;
    if (t === 'emoji' || t === 'text') {
      const s = ro.root.userData.body.scale;
      const p = ro.root.position;
      b.min.set(p.x - s.x / 2, p.y - s.y / 2, p.z - Math.max(s.x, 0.2) / 4);
      b.max.set(p.x + s.x / 2, p.y + s.y / 2, p.z + Math.max(s.x, 0.2) / 4);
    } else {
      ro.root.updateMatrixWorld(true);
      b.setFromObject(ro.root.userData.body);
    }
    if (this.is3) b.expandByScalar(0.06);
    ro._box = b;
    ro._boxT = this.time;
    return b;
  }

  targetPos(id, me) {
    if (id === '_random') {
      if (this.is3) return new THREE.Vector3((Math.random() - 0.5) * 60, me.root.position.y, (Math.random() - 0.5) * 60);
      return new THREE.Vector3((Math.random() - 0.5) * 480, (Math.random() - 0.5) * 360, 0);
    }
    if (id === '_mouse') return new THREE.Vector3(this.mouse.x, this.mouse.y, 0);
    const o = this.find(id, me);
    return o ? o.root.position.clone() : null;
  }

  // ================================================================ API สำหรับบล็อก
  num(v) { if (typeof v === 'boolean') return v ? 1 : 0; const n = Number(v); return isNaN(n) ? 0 : n; }
  str(v) { return fmt(v); }
  truthy(v) {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    const s = String(v).trim().toLowerCase();
    return !(s === '' || s === '0' || s === 'false');
  }
  add(a, b) { return this.num(a) + this.num(b); }
  mod(a, b) { a = this.num(a); b = this.num(b); if (!b) return 0; const r = a % b; return r < 0 ? r + Math.abs(b) : r; }
  random(a, b) {
    a = this.num(a); b = this.num(b);
    if (a > b) [a, b] = [b, a];
    if (Number.isInteger(a) && Number.isInteger(b)) return a + Math.floor(Math.random() * (b - a + 1));
    return a + Math.random() * (b - a);
  }
  cmp(a, op, b) {
    let x = a, y = b;
    if (isNumLike(a) && isNumLike(b)) { x = Number(a); y = Number(b); } else { x = fmt(a).toLowerCase(); y = fmt(b).toLowerCase(); }
    switch (op) {
      case '>': return x > y; case '<': return x < y; case '==': return x === y; case '!=': return x !== y;
      case '>=': return x >= y; case '<=': return x <= y;
    }
    return false;
  }
  mathop(op, a) {
    a = this.num(a);
    switch (op) {
      case 'abs': return Math.abs(a); case 'round': return Math.round(a); case 'floor': return Math.floor(a);
      case 'ceil': return Math.ceil(a); case 'sqrt': return Math.sqrt(Math.max(0, a));
      case 'sin': return Math.round(Math.sin(a * D2R) * 1e10) / 1e10; case 'cos': return Math.round(Math.cos(a * D2R) * 1e10) / 1e10;
    }
    return a;
  }

  // ----- motion
  move(me, n) {
    n = this.num(n);
    const p = me.root.position;
    if (this.is3) {
      const y = me.root.rotation.y;
      p.x += Math.sin(y) * n;
      p.z += Math.cos(y) * n;
    } else {
      p.x += Math.sin(me.dir * D2R) * n;
      p.y += Math.cos(me.dir * D2R) * n;
    }
    this.syncBody(me);
  }
  turn(me, deg) {
    deg = this.num(deg);
    if (this.is3) me.root.rotation.y += deg * D2R;
    else this.setDir(me, me.dir - deg);
    this.syncBody(me);
  }
  getDir(me) {
    if (!this.is3) return me.dir;
    let d = me.root.rotation.y * R2D;
    d = ((d + 180) % 360 + 360) % 360 - 180;
    return Math.round(d * 1000) / 1000;
  }
  setDir(me, d) {
    d = this.num(d);
    if (this.is3) {
      me.root.rotation.y = d * D2R;
    } else {
      d = ((d + 180) % 360 + 360) % 360 - 180;
      me.dir = d === -180 ? 180 : d;
      const t = me.data.type;
      if (t !== 'emoji' && t !== 'text') me.root.rotation.z = (90 - me.dir) * D2R;
    }
    this.syncBody(me);
  }
  pointTowards(me, id) {
    const t = this.targetPos(id, me);
    if (!t) return;
    const p = me.root.position;
    if (this.is3) {
      const dx = t.x - p.x, dz = t.z - p.z;
      if (dx || dz) this.setDir(me, Math.atan2(dx, dz) * R2D);
    } else {
      const dx = t.x - p.x, dy = t.y - p.y;
      if (dx || dy) this.setDir(me, Math.atan2(dx, dy) * R2D);
    }
  }
  spin(me, axis, n) {
    me.root.rotation[axis] += this.num(n) * D2R;
    this.syncBody(me);
  }
  setPos(me, x, y, z) {
    const p = me.root.position;
    p.x = this.num(x);
    p.y = this.num(y);
    if (z !== null && z !== undefined) p.z = this.num(z);
    if (me.body) me.body.velocity.set(0, 0, 0);
    this.syncBody(me);
  }
  gotoObj(me, id) {
    const t = this.targetPos(id, me);
    if (!t) return;
    this.setPos(me, t.x, t.y, this.is3 ? t.z : null);
    // ไปที่วัตถุอื่นซ้ำ ๆ ทุกเฟรม = ติดตัวไปด้วย (เช่นปืนในมือ) จึงไม่ดันวัตถุอื่น
    if (!String(id).startsWith('_')) me.followUntil = this.time + 0.25;
  }
  async glide(T, me, x, y, z, s) {
    const p0 = me.root.position.clone();
    const p1 = new THREE.Vector3(this.num(x), this.num(y), z === null ? p0.z : this.num(z));
    const dur = Math.max(0, this.num(s));
    const t0 = this.time;
    while (true) {
      const f = dur === 0 ? 1 : Math.min(1, (this.time - t0) / dur);
      me.root.position.lerpVectors(p0, p1, f);
      if (me.body) me.body.velocity.set(0, 0, 0);
      this.syncBody(me);
      if (f >= 1) break;
      await T.tick();
    }
  }
  changeAxis(me, axis, n) {
    me.root.position[axis] += this.num(n);
    this.syncBody(me);
  }
  setAxis(me, axis, n) {
    me.root.position[axis] = this.num(n);
    if (me.body && axis === 'y') me.body.velocity.y = 0;
    this.syncBody(me);
  }
  getAxis(me, axis) {
    return Math.round(me.root.position[axis] * 1000) / 1000;
  }
  bounce(me) {
    if (this.is3) return;
    const b = this.box(me), p = me.root.position;
    let dx = Math.sin(me.dir * D2R), dy = Math.cos(me.dir * D2R), hit = false;
    if (b.min.x < -240) { dx = Math.abs(dx); p.x += -240 - b.min.x; hit = true; }
    else if (b.max.x > 240) { dx = -Math.abs(dx); p.x -= b.max.x - 240; hit = true; }
    if (b.min.y < -180) { dy = Math.abs(dy); p.y += -180 - b.min.y; hit = true; }
    else if (b.max.y > 180) { dy = -Math.abs(dy); p.y -= b.max.y - 180; hit = true; }
    if (hit) { me._boxT = -1; this.setDir(me, Math.atan2(dx, dy) * R2D); }
  }

  // ----- looks
  say(me, text) { me.say = fmt(text); }
  async sayFor(T, me, text, s) {
    const t = fmt(text);
    me.say = t;
    await T.wait(s);
    if (me.say === t) me.say = '';
  }
  setVisible(me, v) { me.root.visible = v; }
  setColor(me, c) {
    let col = fmt(c).trim();
    if (col === 'random') col = '#' + new THREE.Color().setHSL(Math.random(), 0.75, 0.55).getHexString();
    try { new THREE.Color(col); } catch (e) { return; }
    me.data.color = col;
    setColor(me.root, me.data);
  }
  setSize(me, pct) {
    me.scalePct = Math.max(1, this.num(pct));
    const size = me.baseSize.map(v => v * me.scalePct / 100);
    const d = { ...me.data, size };
    applyTransform(me.root, { ...d, pos: me.root.position.toArray(), rot: [me.root.rotation.x * R2D, me.root.rotation.y * R2D, me.root.rotation.z * R2D] }, this.mode);
    if (!this.is3) me.root.rotation.z = (me.data.type === 'emoji' || me.data.type === 'text') ? 0 : (90 - me.dir) * D2R;
    if (me.body) this.makeBody(me);
    me._boxT = -1;
  }
  setTransparency(me, n) {
    me.data.transparency = Math.max(0, Math.min(100, this.num(n)));
    setOpacity(me.root, me.data);
  }
  setEmoji(me, e) {
    if (me.data.type !== 'emoji') return;
    me.data.emoji = fmt(e);
    const sp = me.root.userData.parts[0];
    sp.material.map = emojiTexture(me.data.emoji);
    sp.material.needsUpdate = true;
  }
  setText(me, t) {
    if (me.data.type !== 'text') return;
    me.data.text = fmt(t);
    const sp = me.root.userData.parts[0];
    sp.material.map = textTexture(me.data.text, me.data.color);
    sp.material.needsUpdate = true;
    this.setSize(me, me.scalePct);
  }
  setSky(c) { this.S.setSky(c); }

  // ----- รูป/โมเดลที่นำเข้า
  assetsFor(me) {
    const kind = me.data.type === 'model' ? 'model' : 'image';
    return (this.S.project.assets || []).filter(a => a.kind === kind);
  }
  setAsset(me, id) {
    const t = me.data.type;
    const all = this.S.project.assets || [];
    if (t !== 'image' && t !== 'model') {
      // บล็อก/ลูกบอล ฯลฯ: ใช้รูปเป็นลายพื้นผิว
      const a = all.find(x => x.id === id) || all.find(x => x.name === fmt(id));
      if (!a || a.kind !== 'image') return;
      if (!getLoaded(a.id)) return;
      me.data.texture = a.id;
      applyTexture(me.root, { ...me.data, size: me.baseSize.map(v => v * me.scalePct / 100) }, this.mode);
      return;
    }
    const list = this.assetsFor(me);
    const a = list.find(x => x.id === id) || list.find(x => x.name === fmt(id));
    if (!a || a.id === me.data.asset) return;
    this.stopAnim(me);
    me.data.asset = a.id;
    swapAsset(me.root, me.data);
    setOpacity(me.root, me.data);
    me._boxT = -1;
  }
  nextAsset(me) {
    const list = this.assetsFor(me);
    if (!list.length) return;
    const i = list.findIndex(a => a.id === me.data.asset);
    this.setAsset(me, list[(i + 1) % list.length].id);
  }
  assetName(me) {
    const a = (this.S.project.assets || []).find(x => x.id === (me.data.asset || me.data.texture));
    return a ? a.name : '';
  }
  playAnim(me, name, loop) {
    const clips = me.root.userData.clips;
    const model = me.root.userData.model;
    if (!clips || !clips.length || !model) return;
    const clip = name === '_first' ? clips[0] : clips.find(c => c.name === fmt(name));
    if (!clip) return;
    if (!me.mixer || me.mixerRoot !== model) {
      me.mixer = new THREE.AnimationMixer(model);
      me.mixerRoot = model;
      me.action = null;
    }
    const act = me.mixer.clipAction(clip);
    const prev = me.action;
    act.reset();
    act.setLoop(loop === 'once' ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    act.clampWhenFinished = true;
    act.play();
    if (prev && prev !== act) prev.crossFadeTo(act, 0.2, false);
    me.action = act;
  }
  stopAnim(me) {
    if (me.mixer) me.mixer.stopAllAction();
    me.action = null;
  }

  // ----- sound
  sfx(name) { sfx(name); }
  async note(T, n, s) {
    note(this.num(n), this.num(s));
    await T.wait(s);
  }

  // ----- events / control
  broadcast(msg) {
    const m = fmt(msg).trim().toLowerCase();
    const ts = [];
    for (const ro of [...this.robjs]) ts.push(...this.fire(ro, 'wt_when_receive', m, true));
    return ts;
  }
  async broadcastWait(T, msg) {
    const ts = this.broadcast(msg);
    await T.tick();
    while (ts.some(t => !t.done)) await T.tick();
  }
  stopAll() {
    this.frozen = true;
    for (const t of this.threads) t.killed = true;
    for (const w of this.waiters) w.rej(STOP);
    this.waiters = [];
    this.S.onGameStopped();
  }
  stopOthers(me, T) {
    for (const t of this.threads) if (t.ro === me && t !== T) t.killed = true;
  }
  clone(me, id) {
    const src = id === '_me' ? me : this.find(id, me);
    if (!src || src.isStage) return;
    if (this.robjs.filter(r => r.isClone).length >= MAX_CLONES) return;
    const R = src.root;
    const data = JSON.parse(JSON.stringify(src.data));
    data.pos = R.position.toArray();
    data.rot = [R.rotation.x * R2D, R.rotation.y * R2D, R.rotation.z * R2D];
    data.size = src.baseSize.map(v => v * src.scalePct / 100);
    data.visible = R.visible;
    const k = this.createRObj(data, true, src);
    k.baseSize = src.baseSize.slice();
    k.dir = src.dir;
    if (!this.is3) this.setDir(k, k.dir);
    if (src.body && k.body) k.body.velocity.copy(src.body.velocity);
    this.fire(k, 'wt_when_clone');
  }
  deleteClone(me) {
    if (!me.isClone) return;
    this.removeRObj(me);
    throw STOP;
  }

  // ----- sensing
  touching(me, id) {
    if (!me.root.visible || me.isStage) return false;
    const a = this.box(me);
    if (id === '_edge') return a.min.x <= -240 || a.max.x >= 240 || a.min.y <= -180 || a.max.y >= 180;
    if (id === '_mouse') return a.containsPoint(new THREE.Vector3(this.mouse.x, this.mouse.y, a.min.z));
    for (const o of this.robjs) {
      if (o === me || o.id !== id || o.deleted || !o.root.visible || o.isStage) continue;
      if (a.intersectsBox(this.box(o))) return true;
    }
    return false;
  }
  key(k) { return k === 'any' ? this.keys.size > 0 : this.keys.has(k); }
  distance(me, id) {
    const t = this.targetPos(id, me);
    if (!t) return 0;
    const p = me.root.position;
    return Math.round((this.is3 ? p.distanceTo(t) : Math.hypot(p.x - t.x, p.y - t.y)) * 100) / 100;
  }
  propOf(me, prop, id) {
    const o = id === '_me' ? me : this.find(id, me);
    if (!o) return 0;
    switch (prop) {
      case 'x': case 'y': case 'z': return this.getAxis(o, prop);
      case 'dir': return this.getDir(o);
      case 'size': return o.scalePct;
      case 'name': return o.data.name;
    }
    return 0;
  }
  timer() { return Math.round((this.time - this.timerStart) * 100) / 100; }
  resetTimer() { this.timerStart = this.time; }
  onGround(me) { return !!me.grounded; }

  // ----- variables
  getVar(n) { return n in this.vars ? this.vars[n] : 0; }
  setVar(n, v) { this.vars[n] = v; }
  changeVar(n, d) { this.vars[n] = this.num(this.vars[n]) + this.num(d); }
  showVar(n, show) { if (show) this.shownVars.add(n); else this.shownVars.delete(n); }

  // ----- physics
  control(me, speed, jump) {
    me.ctrl = { speed: this.num(speed), jump: this.num(jump) };
  }
  jump(me, n) {
    if (me.body && me.body.type === CANNON.Body.DYNAMIC) me.body.velocity.y = this.num(n);
  }
  setVelocity(me, x, y, z) {
    if (me.body && me.body.type === CANNON.Body.DYNAMIC) me.body.velocity.set(this.num(x), this.num(y), this.num(z));
  }
  push(me, n) {
    if (!me.body || me.body.type !== CANNON.Body.DYNAMIC) return;
    const y = me.root.rotation.y;
    me.body.velocity.x += Math.sin(y) * this.num(n);
    me.body.velocity.z += Math.cos(y) * this.num(n);
  }
  setAnchored(me, v) {
    if (!this.is3) return;
    me.data.anchored = v;
    this.makeBody(me);
  }
  setGravity(n) {
    if (this.world) this.world.gravity.set(0, this.num(n), 0);
  }

  // ----- camera
  camFollow(me, mode) {
    if (!me) {
      this.cam = { mode: null, target: null, last: null };
      this.S.controls.enabled = true;
      return;
    }
    this.cam = { mode, target: me, last: null };
  }
  camAt(x, y, z) {
    this.cam = { mode: null, target: null, last: null };
    this.S.controls.enabled = true;
    this.S.camera.position.set(this.num(x), this.num(y), this.num(z));
    this.S.camera.lookAt(this.S.controls.target);
  }
}

export function fmt(v) {
  if (typeof v === 'boolean') return v ? 'จริง' : 'เท็จ';
  if (typeof v === 'number') {
    if (!isFinite(v)) return v > 0 ? '∞' : '-∞';
    if (Number.isInteger(v)) return String(v);
    return String(Math.round(v * 1e6) / 1e6);
  }
  return v == null ? '' : String(v);
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
