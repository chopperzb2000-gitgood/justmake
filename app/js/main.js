// Justmake — โปรแกรมสร้างเกมแบบลากบล็อก (2D/3D)
// © 2026 กฤษณ์กมล สงวนลิขสิทธิ์ ห้ามลอกเลียนแบบ
import { APP_NAME, VERSION, AUTHOR, COPYRIGHT } from './version.js';
import { isTouchDevice, gameKeys, createTouchControls } from './touch.js';
/* global Blockly */
import * as THREE from 'three';
import { TYPES, LIB_ORDER, makeObjectData, newId, setColor, setOpacity, applyTransform, assetSize } from './objects.js';
import { defineBlocks, buildToolbox, variablesFlyout, setObjectSource, setVarNames, setAssetSource, compileObject, compileObjectCode, COLORS } from './blocks.js';
import { showExport } from './export.js';
import { ACCEPT, loadAsset, getLoaded, forget, makeAssetFromFile, kindOf } from './assets.js';
import { SceneEditor } from './scene.js';
import { Runtime } from './runtime.js';
import { TEMPLATES } from './templates.js';

const $ = (s, el = document) => el.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
};
const native = () => window.pywebview && window.pywebview.api;

class Studio {
  constructor() {
    this.project = null;
    this.path = null;
    this.dirty = false;
    this.selectedId = 'stage';
    this.runtime = null;
    this.loadingWs = false;
    this.lastFocus = null;

    defineBlocks();
    setObjectSource(() => (this.project ? this.project.objects : []), () => (this.project ? this.project.mode : '3d'));
    setAssetSource(() => (this.project ? this.project.assets || [] : []), () => {
      const o = this.getObj(this.selectedId);
      const e = o && o.type === 'model' ? getLoaded(o.asset) : null;
      return e && e.clips ? e.clips.map(c => c.name).filter(Boolean) : [];
    });
    this.editor = new SceneEditor($('#viewport'), this);
    this.initBlockly();
    this.initUI();
  }

  // ---------------------------------------------------------------- Blockly
  initBlockly() {
    const theme = Blockly.Theme.defineTheme('wt', {
      base: Blockly.Themes.Classic,
      fontStyle: { family: '"Leelawadee UI","Segoe UI",Tahoma,sans-serif', weight: '600', size: 12 },
      componentStyles: {
        workspaceBackgroundColour: '#f9f9fc', toolboxBackgroundColour: '#ffffff', toolboxForegroundColour: '#575e75',
        flyoutBackgroundColour: '#f2f2f7', flyoutForegroundColour: '#575e75', flyoutOpacity: 1,
        scrollbarColour: '#cfcfdb', insertionMarkerColour: '#000', insertionMarkerOpacity: 0.2,
      },
    });
    this.ws = Blockly.inject($('#blockly'), {
      toolbox: buildToolbox('3d'),
      renderer: 'zelos',
      theme,
      media: 'lib/media/',
      trashcan: true,
      sounds: true,
      zoom: { controls: true, wheel: true, startScale: 0.75, maxScale: 2, minScale: 0.3, scaleSpeed: 1.15 },
      grid: { spacing: 40, length: 2, colour: '#e2e2ea', snap: false },
      move: { scrollbars: true, drag: true, wheel: false },
    });
    this.ws.registerToolboxCategoryCallback('WT_VARIABLES', (ws) => variablesFlyout(ws));
    this.ws.registerButtonCallback('WT_CREATE_VAR', () => this.createVariable());
    this.ws.addChangeListener(e => {
      if (this.loadingWs || e.isUiEvent) return;
      if (e.type === Blockly.Events.VAR_RENAME) {
        const v = this.project.variables.find(x => x.id === e.varId);
        if (v) v.name = e.newName;
        this.syncVarNames();
      }
      if (e.type === Blockly.Events.VAR_DELETE) {
        this.project.variables = this.project.variables.filter(x => x.id !== e.varId);
        this.syncVarNames();
      }
      this.markDirty();
    });
    // ปรับขนาด Blockly ตามพื้นที่
    new ResizeObserver(() => Blockly.svgResize(this.ws)).observe($('#blockly'));
  }

  async createVariable() {
    const name = await this.prompt('ตั้งชื่อตัวแปรใหม่', '');
    if (!name) return;
    const n = name.trim();
    if (!n) return;
    if (this.project.variables.some(v => v.name === n)) {
      this.toast(`มีตัวแปรชื่อ "${n}" แล้ว`, true);
      return;
    }
    const v = { name: n, id: 'v_' + newId() };
    this.project.variables.push(v);
    this.ensureVars();
    this.syncVarNames();
    this.ws.refreshToolboxSelection();
    this.markDirty();
  }

  ensureVars() {
    const map = this.ws.getVariableMap();
    for (const v of this.project.variables) {
      const ex = map.getVariableById(v.id);
      if (!ex) map.createVariable(v.name, '', v.id);
      else if (ex.getName() !== v.name) map.renameVariable(ex, v.name);
    }
  }

  syncVarNames() {
    const m = {};
    for (const v of this.project.variables) m[v.id] = v.name;
    setVarNames(m);
  }

  saveWorkspace() {
    if (!this.project) return;
    const o = this.getTarget(this.selectedId);
    if (!o) return;
    const json = Blockly.serialization.workspaces.save(this.ws);
    o.blocks = json;
    // ตัวแปรที่สร้างจากเมนูของ Blockly เอง
    for (const v of this.ws.getVariableMap().getAllVariables()) {
      if (!this.project.variables.some(x => x.id === v.getId())) this.project.variables.push({ name: v.getName(), id: v.getId() });
    }
    this.syncVarNames();
  }

  loadWorkspace(id) {
    const o = this.getTarget(id);
    this.loadingWs = true;
    Blockly.Events.disable();
    try {
      this.ws.clear();
      if (o && o.blocks) Blockly.serialization.workspaces.load(o.blocks, this.ws);
      this.ensureVars();
      if (this.scriptsOverlap()) { this.ws.cleanUp(); if (o) o.blocks = Blockly.serialization.workspaces.save(this.ws); }
    } catch (e) {
      console.error(e);
      this.toast('โหลดบล็อกไม่สำเร็จ: ' + e.message, true);
    } finally {
      Blockly.Events.enable();
      this.loadingWs = false;
    }
    this.ws.clearUndo();
    this.ws.scrollCenter();
    $('#code-owner').textContent = o ? `${o.id === 'stage' ? '🎬' : TYPES[o.type]?.icon || ''} ${o.name}` : '';
    $('#mtabs [data-tab="code"] span').textContent = o ? `โค้ดของ ${o.name}` : 'โค้ด';
  }

  // ---------------------------------------------------------------- project
  getObj(id) {
    return this.project?.objects.find(o => o.id === id) || null;
  }
  getTarget(id) {
    if (!this.project) return null;
    return id === 'stage' ? this.project.stage : this.getObj(id);
  }

  setProject(p, path = null) {
    if (this.runtime) this.stop();
    this.closeModal();
    this.project = p;
    p.variables = p.variables || [];
    p.assets = p.assets || [];
    p.stage = p.stage || { id: 'stage', name: 'ฉาก', sky: '#87ceeb', gravity: -50, blocks: null };
    p.stage.id = 'stage';
    this.path = path;
    this.dirty = false;
    this.syncVarNames();
    this.editor.clear();
    this.editor.setMode(p.mode);
    this.setSky(p.stage.sky);
    for (const o of p.objects) this.editor.rebuild(o);
    this.ws.updateToolbox(buildToolbox(p.mode));
    this.selectedId = 'stage';
    const first = p.objects.find(o => o.type === 'human' && o.blocks) || p.objects.find(o => o.blocks) || p.objects[0];
    this.selectObject(first ? first.id : 'stage', true);
    $('#project-name').value = p.name || 'ไม่มีชื่อ';
    $('#mode-badge').textContent = p.mode === '2d' ? '2D' : '3D';
    document.body.dataset.mode = p.mode;
    this.renderLibrary();
    this.renderObjects();
    this.updateTitle();
    if (p.assets.length) this.loadAssets(p);
  }

  // โหลดรูป/โมเดลทั้งหมดของโปรเจกต์ แล้ววาดวัตถุที่ใช้ใหม่
  async loadAssets(p) {
    this.assetsLoading = true;
    const bad = [];
    await Promise.all(p.assets.map(a => loadAsset(a).catch(e => { bad.push(a.name); console.warn(e); })));
    this.assetsLoading = false;
    if (this.project !== p) return;
    for (const o of p.objects) if (o.asset || o.texture) this.editor.rebuild(o);
    if (this.selectedId !== 'stage') this.editor.select(this.selectedId);
    this.renderLibrary();
    if (bad.length) this.toast('เปิดไฟล์เหล่านี้ไม่ได้: ' + bad.join(', '), true);
  }

  // ---------------------------------------------------------------- import
  pickFiles() {
    if (this.runtime) return;
    const inp = h('input', { type: 'file', accept: ACCEPT, multiple: true });
    inp.onchange = () => this.importFiles([...inp.files], this.editor.viewCenter());
    inp.click();
  }

  async importFiles(files, where) {
    if (!this.project || this.runtime) return;
    const added = [];
    for (const f of files) {
      try {
        if (f.size > 60 * 1024 * 1024) throw new Error(`"${f.name}" ใหญ่เกิน 60 MB`);
        const a = await makeAssetFromFile(f, () => 'a' + newId());
        const names = new Set(this.project.assets.map(x => x.name));
        let n = a.name, i = 1;
        while (names.has(n)) n = a.name + (++i);
        a.name = n;
        await loadAsset(a);
        this.project.assets.push(a);
        added.push(a);
      } catch (e) {
        console.warn(e);
        this.toast(e.message || String(e), true);
      }
    }
    if (!added.length) return;
    this.renderLibrary();
    // วางลงฉาก (หลายไฟล์ = เรียงต่อกันไปทางขวา)
    let off = 0;
    for (const a of added) {
      const w = where ? { ...where, point: where.point.clone() } : this.editor.viewCenter();
      w.point.x += off;
      const o = this.addAssetObject(a.id, w);
      off += (o ? o.size[0] : 0) + (this.project.mode === '2d' ? 10 : 1);
    }
    this.toast(`นำเข้าแล้ว ${added.length} ไฟล์: ${added.map(a => a.name).join(', ')}`);
  }

  addAssetObject(assetId, where) {
    const a = this.project.assets.find(x => x.id === assetId);
    const e = a && getLoaded(a.id);
    if (!e) return null;
    return this.addObject(a.kind, where, o => {
      o.asset = a.id;
      o.size = assetSize(e, this.project.mode);
      o.anchored = true;
      if (a.kind === 'model') { o.color = '#b0b0b0'; o.autoAnim = true; }
      return a.name;
    });
  }

  async deleteAsset(id) {
    const P = this.project;
    const a = P.assets.find(x => x.id === id);
    if (!a) return;
    const users = P.objects.filter(o => o.asset === id);
    const msg = users.length
      ? `วัตถุที่ใช้ไฟล์นี้ ${users.length} ชิ้น (${users.map(o => o.name).join(', ')}) จะถูกลบด้วย`
      : 'ลบไฟล์นี้ออกจากโปรเจกต์?';
    if (!(await this.confirm(`ลบ "${a.name}"`, msg, 'ลบ', 'ยกเลิก'))) return;
    for (const o of users) {
      P.objects = P.objects.filter(x => x !== o);
      this.editor.remove(o.id);
    }
    for (const o of P.objects) if (o.texture === id) { o.texture = null; this.editor.rebuild(o); }
    P.assets = P.assets.filter(x => x !== a);
    forget(id);
    if (users.some(o => o.id === this.selectedId)) this.selectObject('stage');
    this.renderLibrary();
    this.renderObjects();
    this.renderProps();
    this.markDirty();
  }

  markDirty() {
    if (!this.project || this.loadingWs) return;
    this.dirty = true;
    this.updateTitle();
    clearTimeout(this._auto);
    this._auto = setTimeout(() => this.autosave(), 1500);
  }

  updateTitle() {
    const n = (this.project?.name || APP_NAME) + (this.dirty ? ' *' : '');
    document.title = n + ' — ' + APP_NAME;
    $('#save-state').textContent = this.dirty ? 'ยังไม่ได้บันทึก' : (this.path ? 'บันทึกแล้ว' : '');
  }

  serialize() {
    this.saveWorkspace();
    return JSON.stringify(this.project, null, 1);
  }

  autosave() {
    const time = new Date().toLocaleString('th-TH');
    if (native() && native().autosave) {
      // ในโปรแกรม .exe เก็บเป็นไฟล์ (localStorage หายเมื่อเปิดโปรแกรมใหม่)
      native().autosave(this.serialize(), time).catch(() => {});
      return;
    }
    try {
      localStorage.setItem('wt_autosave', this.serialize());
      localStorage.setItem('wt_autosave_time', new Date().toLocaleString('th-TH'));
    } catch (e) { /* เต็ม */ }
  }

  async save(as = false) {
    const text = this.serialize();
    const fname = (this.project.name || 'เกมของฉัน').replace(/[\\/:*?"<>|]/g, '_') + '.wt';
    if (native()) {
      const res = await native().save_project(text, as ? null : this.path, fname);
      if (res && res.path) {
        this.path = res.path;
        this.dirty = false;
        this.updateTitle();
        this.toast('บันทึกแล้ว: ' + res.path.split(/[\\/]/).pop());
      } else if (res && res.error) {
        this.toast('บันทึกไม่สำเร็จ: ' + res.error, true);
      }
    } else {
      const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: fname });
      a.click();
      this.dirty = false;
      this.updateTitle();
      this.toast('ดาวน์โหลดไฟล์ ' + fname + ' แล้ว');
    }
  }

  async open() {
    if (!(await this.confirmDiscard())) return;
    if (native()) {
      const res = await native().open_project();
      if (res && res.text) this.loadText(res.text, res.path);
      else if (res && res.error) this.toast(res.error, true);
    } else {
      const inp = h('input', { type: 'file', accept: '.wt,.json' });
      inp.onchange = async () => {
        const f = inp.files[0];
        if (f) this.loadText(await f.text(), null);
      };
      inp.click();
    }
  }

  loadText(text, path) {
    let p;
    try {
      p = JSON.parse(text);
    } catch (e) {
      this.toast('ไฟล์นี้ไม่ใช่โปรเจกต์ของ Justmake (ไฟล์ .wt แบบตัวหนังสือให้เปิดด้วย WTEngine.exe)', true);
      return;
    }
    if (p.format !== 'wt-studio') {
      this.toast('ไฟล์นี้ไม่ใช่โปรเจกต์ของ Justmake', true);
      return;
    }
    this.closeModal();
    this.setProject(p, path);
    this.toast('เปิดโปรเจกต์ ' + (p.name || ''));
  }

  async confirmDiscard() {
    if (!this.dirty) return true;
    return this.confirm('งานยังไม่ได้บันทึก', 'ต้องการทิ้งการเปลี่ยนแปลงหรือไม่?', 'ทิ้งงาน', 'ยกเลิก');
  }

  // ---------------------------------------------------------------- objects
  addObject(type, where, init) {
    if (this.runtime) return;
    const mode = this.project.mode;
    const t = TYPES[type];
    const o = makeObjectData(type, mode, t.label);
    const base = (init && init(o)) || t.label;
    let i = 1;
    const names = new Set(this.project.objects.map(x => x.name));
    let name = base;
    while (names.has(name)) name = base + (++i);
    o.name = name;
    const p = where?.point || new THREE.Vector3();
    if (mode === '2d') {
      o.pos = [Math.round(p.x), Math.round(p.y), 0];
    } else {
      const half = o.size[1] / 2;
      o.pos = [Math.round(p.x * 2) / 2, Math.max(half, Math.round((p.y + half) * 100) / 100), Math.round(p.z * 2) / 2];
      if (where?.onTop && where.normal && where.normal.y < 0.5) {
        // วางชิดผนังด้านข้าง
        o.pos = [p.x + where.normal.x * o.size[0] / 2, p.y, p.z + where.normal.z * o.size[2] / 2].map(v => Math.round(v * 100) / 100);
      }
    }
    if (type === 'human') o.name = names.has('ผู้เล่น') ? name : 'ผู้เล่น';
    this.project.objects.push(o);
    this.editor.rebuild(o);
    this.selectObject(o.id);
    this.renderObjects();
    this.markDirty();
    return o;
  }

  duplicate(id) {
    const o = this.getObj(id);
    if (!o) return;
    this.saveWorkspace();
    const c = JSON.parse(JSON.stringify(o));
    c.id = newId();
    c.name = o.name + ' (สำเนา)';
    if (this.project.mode === '2d') { c.pos[0] += 20; c.pos[1] -= 20; } else { c.pos[0] += Math.max(1, o.size[0]); }
    // บล็อกที่อ้างถึงตัวเองยังอ้างวัตถุเดิม ซึ่งมักเป็นสิ่งที่ต้องการ
    if (c.blocks) c.blocks = JSON.parse(JSON.stringify(c.blocks).replace(/"id":"[^"]+"/g, m => m.startsWith('"id":"v_') ? m : `"id":"${newId()}"`));
    this.project.objects.push(c);
    this.editor.rebuild(c);
    this.selectObject(c.id);
    this.renderObjects();
    this.markDirty();
  }

  async deleteObj(id) {
    const o = this.getObj(id);
    if (!o) return;
    this.project.objects = this.project.objects.filter(x => x.id !== id);
    this.editor.remove(id);
    if (this.selectedId === id) this.selectObject('stage', true);
    this.renderObjects();
    this.markDirty();
    this.toast(`ลบ "${o.name}" แล้ว`);
  }

  selectObject(id, force = false) {
    if (!this.project) return;
    id = id || 'stage';
    if (id !== this.selectedId || force) {
      if (!force) this.saveWorkspace();
      this.selectedId = id;
      this.loadWorkspace(id);
    }
    this.editor.select(id === 'stage' ? null : id);
    this.renderObjects();
    this.renderProps();
  }

  onObjectEdited(o, live) {
    this.renderProps(live);
    if (!live) this.markDirty();
  }

  // สคริปต์ทับกันอยู่ไหม (ถ้าทับ จะจัดเรียงให้อ่านง่าย)
  scriptsOverlap() {
    const r = this.ws.getTopBlocks(false).map(b => b.getBoundingRectangle());
    for (let a = 0; a < r.length; a++) for (let b = a + 1; b < r.length; b++) {
      if (r[a].left < r[b].right && r[b].left < r[a].right && r[a].top < r[b].bottom && r[b].top < r[a].bottom) return true;
    }
    return false;
  }

  // แท็บบนจอแคบ (iPhone / iPad แนวตั้ง)
  setTab(tab) {
    document.body.dataset.tab = tab;
    for (const b of document.querySelectorAll('#mtabs button')) b.classList.toggle('on', b.dataset.tab === tab);
    if (tab === 'code') requestAnimationFrame(() => {
      Blockly.svgResize(this.ws);
      // เปิดโค้ดของวัตถุใหม่: บนจอแคบย่อลงนิด แล้วเลื่อนให้เห็นมุมซ้ายบนของโค้ด
      if (this.codeTabFor !== this.selectedId) {
        this.codeTabFor = this.selectedId;
        if (innerWidth < 600 && this.ws.scale > 0.75) this.ws.setScale(0.75);
        const c = this.ws.getMetricsManager().getContentMetrics();
        if (c.width) this.ws.scroll(-(c.left - 16), -(c.top - 16)); // มุมซ้ายบนของโค้ดอยู่ในจอ
      }
    });
  }

  // ---------------------------------------------------------------- play
  play() {
    if (!this.project) return;
    if (document.body.dataset.tab === 'code') this.setTab('stage');
    $('#right').scrollTop = 0;
    if (this.runtime) this.stop();
    this.saveWorkspace();
    document.activeElement?.blur?.();
    Blockly.getSelected()?.unselect?.();
    this.editor.setPlaying(true);
    document.body.classList.add('playing');
    $('#game-over').hidden = true;
    try {
      this.runtime = new Runtime(this);
      this.runtime.start();
      if (isTouchDevice()) this.removeTouch = createTouchControls($('#viewport'), gameKeys(this.project));
    } catch (e) {
      console.error(e);
      this.toast('เริ่มเกมไม่ได้: ' + e.message, true);
      this.stop();
    }
  }

  stop() {
    this.removeTouch?.();
    this.removeTouch = null;
    if (this.runtime) this.runtime.stop();
    this.runtime = null;
    this.editor.setPlaying(false);
    document.body.classList.remove('playing');
    $('#game-over').hidden = true;
    if (this.project) this.setSky(this.project.stage.sky);
  }

  onGameStopped() {
    $('#game-over').hidden = false;
  }

  runtimeGroup() {
    return this.runtime ? this.runtime.group : new THREE.Group();
  }

  runtimePointer(type, ro, p) {
    if (!this.runtime) return;
    this.runtime.pointer(type, ro, p ? Math.round(p.x) : undefined, p ? Math.round(p.y) : undefined);
  }

  // สิ่งที่ runtime ใช้
  compile(blocks) { return compileObject(blocks); }

  // โปรเจกต์สำหรับเกมที่ส่งออก: แปลงบล็อกเป็นโค้ดไว้ก่อน (ตัวเล่นเกมไม่ต้องมี Blockly)
  exportProject() {
    this.saveWorkspace();
    const P = JSON.parse(JSON.stringify(this.project));
    P.compiled = {};
    for (const o of [P.stage, ...P.objects]) {
      P.compiled[o.id] = compileObjectCode(o.blocks);
      o.blocks = null;
    }
    // ปุ่มบนจอมือถือ: ปุ่มที่เกมนี้ใช้
    P.touchKeys = gameKeys(this.project);
    return P;
  }

  get scene() { return this.editor.scene; }
  get camera() { return this.editor.camera; }
  get controls() { return this.editor.controls; }
  get canvas() { return this.editor.canvas; }
  get overlay() { return $('#overlay'); }
  get monitorsEl() { return $('#monitors'); }

  setSky(c) {
    this.editor.setSky(c);
  }

  // ---------------------------------------------------------------- UI
  initUI() {
    // ไฟล์ที่ลากมาวางนอกฉาก: นำเข้าไว้ในคลัง (ไม่ให้หน้าต่างเปิดไฟล์แทนโปรแกรม)
    window.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
    window.addEventListener('drop', e => {
      const files = [...(e.dataTransfer?.files || [])];
      if (!files.length) return;
      e.preventDefault();
      if (files.some(f => /\.wt$/i.test(f.name))) {
        const f = files.find(x => /\.wt$/i.test(x.name));
        this.confirmDiscard().then(ok => ok && f.text().then(t => this.loadText(t, null)));
        return;
      }
      if (files.some(f => kindOf(f.name))) this.importFiles(files, this.editor.viewCenter());
    });
    $('#btn-new').onclick = () => this.showNew();
    $('#btn-export').onclick = () => { if (this.runtime) this.stop(); showExport(this); };
    $('#btn-open').onclick = () => this.open();
    $('#btn-save').onclick = () => this.save(false);
    $('#btn-saveas').onclick = () => this.save(true);
    $('#btn-play').onclick = () => this.play();
    for (const b of document.querySelectorAll('#mtabs button')) b.onclick = () => this.setTab(b.dataset.tab);
    if (!$('#stage-panel').requestFullscreen) $('#btn-full').style.display = 'none'; // iPhone ไม่มีโหมดเต็มจอ
    $('#btn-stop').onclick = () => this.stop();
    $('#btn-full').onclick = () => {
      const st = $('#stage-panel');
      if (document.fullscreenElement) document.exitFullscreen(); else st.requestFullscreen?.();
    };
    $('#btn-layout').onclick = () => {
      document.body.classList.toggle('big-stage');
      setTimeout(() => Blockly.svgResize(this.ws), 50);
    };
    $('#btn-help').onclick = () => this.showHelp();
    $('#project-name').addEventListener('input', e => {
      if (this.project) { this.project.name = e.target.value; this.markDirty(); }
    });
    for (const m of ['translate', 'rotate', 'scale']) {
      $(`#tool-${m}`).onclick = () => this.setTool(m);
    }
    $('#tool-snap').onclick = () => {
      this.editor.snap = !this.editor.snap;
      $('#tool-snap').classList.toggle('on', this.editor.snap);
      this.editor.applyGizmoMode();
    };
    $('#tool-focus').onclick = () => this.selectedId !== 'stage' ? this.editor.focusOn(this.selectedId) : this.editor.resetView();
    $('#game-over-replay').onclick = () => this.play();

    window.addEventListener('keydown', e => {
      const tag = document.activeElement?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') { e.preventDefault(); this.save(e.shiftKey); return; }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyO') { e.preventDefault(); this.open(); return; }
      if (e.code === 'F5') { e.preventDefault(); this.play(); return; }
      if (e.code === 'Escape' && this.runtime) { this.stop(); return; }
      if (typing || this.runtime || this.lastFocus !== 'scene') return;
      if (e.code === 'Delete' && this.selectedId !== 'stage') this.deleteObj(this.selectedId);
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyD' && this.selectedId !== 'stage') { e.preventDefault(); this.duplicate(this.selectedId); }
      if (e.code === 'KeyW' && !e.ctrlKey) this.setTool('translate');
      if (e.code === 'KeyE' && !e.ctrlKey) this.setTool('rotate');
      if (e.code === 'KeyR' && !e.ctrlKey) this.setTool('scale');
      if (e.code === 'KeyF') $('#tool-focus').click();
    });
    $('#blockly').addEventListener('pointerdown', () => { this.lastFocus = 'blocks'; }, true);
    $('#objects').addEventListener('pointerdown', () => { this.lastFocus = 'scene'; }, true);
    window.addEventListener('beforeunload', e => {
      if (this.dirty) { this.autosave(); }
    });
  }

  setTool(m) {
    this.editor.setGizmoMode(m);
    for (const x of ['translate', 'rotate', 'scale']) $(`#tool-${x}`).classList.toggle('on', x === m);
  }

  renderLibrary() {
    const lib = $('#library');
    lib.innerHTML = '';
    const mode = this.project.mode;
    for (const type of LIB_ORDER) {
      if (mode === '2d' && ['light', 'tree', 'flag', 'wedge', 'cylinder'].includes(type)) continue;
      const t = TYPES[type];
      const tile = h('div', { class: 'lib-item', draggable: 'true', title: `ลากไปวางในฉาก หรือคลิกเพื่อเพิ่ม: ${t.th}` },
        h('div', { class: 'lib-icon' }, t.icon), h('div', { class: 'lib-name' }, t.label), h('div', { class: 'lib-th' }, t.th));
      tile.addEventListener('dragstart', e => {
        e.dataTransfer.setData('wt/type', type);
        e.dataTransfer.effectAllowed = 'copy';
      });
      tile.addEventListener('click', () => this.addObject(type, this.editor.viewCenter()));
      this.touchDrag(tile, t.icon, (at) => this.addObject(type, this.editor.dropPoint(at, type)));
      lib.append(tile);
    }
    // ของที่นำเข้าเอง
    lib.append(h('div', { class: 'lib-sep' }));
    lib.append(h('div', { class: 'lib-item lib-import', title: 'นำเข้ารูป (PNG JPG GIF WebP) หรือโมเดล 3D (GLB GLTF OBJ FBX STL)\nหรือลากไฟล์จากเครื่องมาวางในฉากก็ได้', onclick: () => this.pickFiles() },
      h('div', { class: 'lib-icon' }, '📥'), h('div', { class: 'lib-name' }, 'นำเข้า'), h('div', { class: 'lib-th' }, 'รูป / โมเดล')));
    for (const a of this.project.assets || []) {
      const e = getLoaded(a.id);
      const icon = a.kind === 'image'
        ? h('div', { class: 'lib-icon lib-thumb', style: `background-image:url("${a.data}")` })
        : h('div', { class: 'lib-icon' }, e ? '📦' : '⏳');
      const tile = h('div', { class: 'lib-item lib-asset', draggable: 'true',
        title: `${a.name}.${a.fmt} (${(a.bytes / 1024).toFixed(0)} KB)${e && e.clips && e.clips.length ? `\nแอนิเมชัน: ${e.clips.map(c => c.name).join(', ')}` : ''}\nลากไปวางในฉาก หรือคลิกเพื่อเพิ่ม` },
      icon, h('div', { class: 'lib-name' }, a.name), h('div', { class: 'lib-th' }, a.kind === 'image' ? 'รูปภาพ' : (e && e.clips?.length ? `โมเดล • ${e.clips.length} ท่า` : 'โมเดล 3D')),
      h('button', { class: 'lib-del', title: 'ลบไฟล์นี้ออกจากโปรเจกต์', onclick: (ev) => { ev.stopPropagation(); this.deleteAsset(a.id); } }, '✕'));
      tile.addEventListener('dragstart', ev => {
        ev.dataTransfer.setData('wt/asset', a.id);
        ev.dataTransfer.effectAllowed = 'copy';
      });
      tile.addEventListener('click', () => this.addAssetObject(a.id, this.editor.viewCenter()));
      this.touchDrag(tile, a.kind === 'image' ? '🖼️' : '📦', (at) => this.addAssetObject(a.id, this.editor.dropPoint(at)));
      lib.append(tile);
    }
  }

  // ลากของจากคลังด้วยนิ้ว (iPad / iPhone ไม่รองรับการลากแบบเมาส์)
  // ปัดซ้าย-ขวา = เลื่อนคลัง • ลากขึ้น = หยิบของไปวางในฉาก
  touchDrag(tile, icon, onDrop) {
    let start = null, ghost = null;
    const vp = $('#viewport');
    const inside = (e) => {
      const r = vp.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    };
    const end = () => {
      ghost?.remove();
      ghost = null; start = null;
      vp.classList.remove('dropping');
    };
    tile.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || this.runtime) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    tile.addEventListener('pointermove', e => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!ghost) {
        if (Math.hypot(dx, dy) < 10) return;
        if (Math.abs(dx) > Math.abs(dy)) { start = null; return; } // ปัดซ้าย-ขวา: ปล่อยให้เลื่อนคลัง
        ghost = h('div', { class: 'drag-ghost' }, icon);
        document.body.append(ghost);
        try { tile.setPointerCapture(e.pointerId); } catch (err) { /* ไม่เป็นไร */ }
      }
      e.preventDefault();
      ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      vp.classList.toggle('dropping', inside(e));
    });
    tile.addEventListener('pointerup', e => {
      if (!ghost) { start = null; return; }
      const ok = inside(e);
      end();
      this.suppressClick = true;
      setTimeout(() => { this.suppressClick = false; }, 300);
      if (ok) onDrop({ clientX: e.clientX, clientY: e.clientY });
    });
    tile.addEventListener('pointercancel', end);
    tile.addEventListener('click', e => { if (this.suppressClick) e.stopImmediatePropagation(); }, true);
  }

  renderObjects() {
    const list = $('#objects');
    list.innerHTML = '';
    if (!this.project) return;
    const stageTile = h('div', { class: 'obj-tile stage' + (this.selectedId === 'stage' ? ' sel' : ''), onclick: () => this.selectObject('stage') },
      h('div', { class: 'obj-icon' }, '🎬'), h('div', { class: 'obj-name' }, 'ฉาก'));
    list.append(stageTile);
    for (const o of this.project.objects) {
      const nBlocks = o.blocks?.blocks?.blocks?.length || 0;
      const tile = h('div', { class: 'obj-tile' + (this.selectedId === o.id ? ' sel' : ''), title: o.name,
        onclick: () => this.selectObject(o.id), ondblclick: () => this.editor.focusOn(o.id) },
      this.objIcon(o),
      h('div', { class: 'obj-name' }, o.name),
      nBlocks ? h('div', { class: 'obj-badge', title: 'มีสคริปต์' }, '🧩') : null);
      if (this.selectedId === o.id) {
        tile.append(h('div', { class: 'obj-actions' },
          h('button', { title: 'ทำซ้ำ (Ctrl+D)', onclick: (e) => { e.stopPropagation(); this.duplicate(o.id); } }, '⧉'),
          h('button', { title: 'ลบ (Delete)', onclick: (e) => { e.stopPropagation(); this.deleteObj(o.id); } }, '🗑')));
      }
      list.append(tile);
    }
  }

  objIcon(o) {
    const a = o.type === 'image' && this.project.assets.find(x => x.id === o.asset);
    if (a) return h('div', { class: 'obj-icon obj-thumb', style: `background-image:url("${a.data}")` });
    return h('div', { class: 'obj-icon', style: `--c:${o.color}` }, o.type === 'emoji' ? o.emoji : TYPES[o.type].icon);
  }

  selectInput(options, val, on) {
    const s = h('select', {}, ...options.map(([label, v]) => h('option', { value: v }, label)));
    s.value = val ?? '';
    s.addEventListener('change', () => on(s.value));
    return s;
  }

  renderProps(live = false) {
    const el = $('#props');
    const id = this.selectedId;
    const P = this.project;
    if (!P) return;
    if (live && this._propsFor === id) {
      // อัปเดตเฉพาะค่าตัวเลข ไม่สร้างฟอร์มใหม่ (กันเคอร์เซอร์หลุด)
      const o = this.getObj(id);
      if (!o) return;
      el.querySelectorAll('[data-k]').forEach(inp => {
        if (document.activeElement === inp) return;
        const [k, i] = inp.dataset.k.split('.');
        inp.value = i !== undefined ? o[k][+i] : o[k];
      });
      return;
    }
    this._propsFor = id;
    el.innerHTML = '';
    const is2 = P.mode === '2d';
    if (id === 'stage') {
      el.append(h('h3', {}, '🎬 ฉาก'),
        this.row(is2 ? 'สีพื้นหลัง' : 'สีท้องฟ้า', this.colorInput(P.stage.sky, v => { P.stage.sky = v; this.setSky(v); this.markDirty(); })));
      if (!is2) {
        el.append(this.row('แรงโน้มถ่วง', this.numInput(P.stage.gravity ?? -50, v => { P.stage.gravity = v; this.markDirty(); }, 1)));
      }
      el.append(h('p', { class: 'hint' }, is2
        ? 'เวทีขนาด 480×360 จุดกึ่งกลางคือ (0,0) — ลากของจากคลังด้านบนมาวางบนเวทีได้เลย'
        : 'ลากของจากคลังด้านบนมาวางในฉาก • ลากเมาส์ซ้ายเพื่อหมุนมุมมอง • คลิกขวาลากเพื่อเลื่อน • ล้อเมาส์ซูม'));
      return;
    }
    const o = this.getObj(id);
    if (!o) return;
    const t = TYPES[o.type];
    const upd = (full) => {
      if (full) this.editor.rebuild(o); else this.editor.refreshTransform(o);
      this.markDirty();
      this.renderObjects();
    };
    const vec = (k, labels, step) => h('div', { class: 'vec' }, ...labels.map((lab, i) =>
      h('label', {}, h('span', {}, lab), this.numInput(o[k][i], v => { o[k][i] = v; upd(false); }, step, `${k}.${i}`))));
    el.append(h('h3', {}, `${t.icon} ${t.th}`));
    el.append(this.row('ชื่อ', this.textInput(o.name, v => { o.name = v || t.label; this.markDirty(); this.renderObjects(); $('#code-owner').textContent = `${t.icon} ${o.name}`; })));
    if (o.type === 'emoji') el.append(this.row('อีโมจิ', this.textInput(o.emoji, v => { o.emoji = v || '😀'; upd(true); })));
    if (o.type === 'text') el.append(this.row('ข้อความ', this.textInput(o.text, v => { o.text = v; upd(true); })));
    const assets = P.assets || [];
    let colorable = o.type !== 'emoji' && o.type !== 'image';
    if (o.type === 'image' || o.type === 'model') {
      const list = assets.filter(a => a.kind === o.type);
      el.append(this.row(o.type === 'image' ? 'รูป' : 'โมเดล', this.selectInput(list.map(a => [a.name, a.id]), o.asset, v => {
        o.asset = v;
        upd(true);
      })));
      const e = getLoaded(o.asset);
      if (o.type === 'model') {
        colorable = !!(e && e.colorable);
        if (e && e.clips && e.clips.length) {
          el.append(h('p', { class: 'hint' }, `แอนิเมชันในไฟล์: ${e.clips.map(c => c.name || '(ไม่มีชื่อ)').join(', ')}`));
        }
      }
      if (e) {
        el.append(h('button', { class: 'btn small', title: 'คืนขนาดตามสัดส่วนเดิมของไฟล์', onclick: () => {
          o.size = assetSize(e, P.mode);
          upd(true);
          this.renderProps();
        } }, '↺ ขนาดตามไฟล์'));
      }
    }
    if (['part', 'ball', 'cylinder', 'wedge'].includes(o.type)) {
      const imgs = assets.filter(a => a.kind === 'image');
      el.append(this.row('ลายพื้นผิว', this.selectInput([['— ไม่มี —', ''], ...imgs.map(a => [a.name, a.id])], o.texture || '', v => {
        o.texture = v || null;
        if (v) o.color = '#ffffff'; // ให้เห็นสีจริงของรูป (สีอื่นจะผสมกับลาย)
        upd(true);
        this.renderProps();
      })));
      if (!imgs.length) el.append(h('p', { class: 'hint' }, 'นำเข้ารูป (📥 ในคลังของ) เพื่อใช้เป็นลายพื้นผิว เช่น ลายไม้ ลายอิฐ'));
    }
    if (colorable) el.append(this.row('สี', this.colorInput(o.color, v => { o.color = v; const vis = this.editor.visuals.get(o.id); if (vis) setColor(vis, o); this.markDirty(); this.renderObjects(); })));
    el.append(this.row('ตำแหน่ง', is2 ? vec('pos', ['x', 'y'], 5) : vec('pos', ['x', 'y', 'z'], 0.5)));
    if (is2) {
      if (o.type !== 'emoji' && o.type !== 'text') el.append(this.row('หมุน', h('div', { class: 'vec' }, h('label', {}, h('span', {}, '°'), this.numInput(o.rot[2], v => { o.rot[2] = v; upd(false); }, 15, 'rot.2')))));
    } else {
      el.append(this.row('หมุน (°)', vec('rot', ['x', 'y', 'z'], 15)));
    }
    el.append(this.row('ขนาด', is2 ? vec('size', ['กว้าง', 'สูง'], 5) : vec('size', ['x', 'y', 'z'], 0.5)));
    el.append(this.row('โปร่งใส %', this.numInput(o.transparency || 0, v => {
      o.transparency = Math.max(0, Math.min(100, v));
      const vis = this.editor.visuals.get(o.id);
      if (vis) setOpacity(vis, o);
      this.markDirty();
    }, 10)));
    const checks = h('div', { class: 'checks' });
    if (!is2) {
      checks.append(this.check('ยึดอยู่กับที่ (Anchored)', o.anchored, v => { o.anchored = v; this.markDirty(); }, 'ติ๊กไว้ = ลอยอยู่กับที่ ไม่ตก • ไม่ติ๊ก = ตกลงตามแรงโน้มถ่วงและกลิ้งได้'));
      checks.append(this.check('ชนได้ (CanCollide)', o.collide, v => { o.collide = v; this.markDirty(); }, 'ไม่ติ๊ก = ทะลุผ่านได้ (แต่ยังตรวจ "แตะ" ได้)'));
    }
    if (o.type === 'model' && getLoaded(o.asset)?.clips?.length) {
      checks.append(this.check('เล่นแอนิเมชันเองตอนเริ่ม', o.autoAnim !== false, v => { o.autoAnim = v; this.markDirty(); }, 'เล่นท่าแรกของโมเดลวนไปเรื่อย ๆ เมื่อกด 🏁'));
    }
    checks.append(this.check('แสดงตอนเริ่ม', o.visible !== false, v => { o.visible = v; upd(true); }));
    el.append(checks);
  }

  row(label, input) {
    return h('div', { class: 'prop-row' }, h('div', { class: 'prop-label' }, label), input);
  }
  textInput(val, on) {
    const i = h('input', { type: 'text', value: val ?? '' });
    i.addEventListener('change', () => on(i.value));
    return i;
  }
  numInput(val, on, step = 1, key) {
    const i = h('input', { type: 'number', value: val, step, 'data-k': key });
    i.addEventListener('input', () => { const v = parseFloat(i.value); if (!isNaN(v)) on(v); });
    return i;
  }
  colorInput(val, on) {
    const i = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(val) ? val : '#ffffff' });
    i.addEventListener('input', () => on(i.value));
    return i;
  }
  check(label, val, on, tip) {
    const c = h('input', { type: 'checkbox' });
    c.checked = !!val;
    c.addEventListener('change', () => on(c.checked));
    return h('label', { class: 'check', title: tip || '' }, c, ' ', label);
  }

  // ---------------------------------------------------------------- dialogs
  modal(content, cls = '') {
    this.closeModal();
    const m = h('div', { class: 'modal-back', onclick: (e) => { if (e.target === m && this.project) this.closeModal(); } },
      h('div', { class: 'modal ' + cls }, content));
    document.body.append(m);
    this._modal = m;
    return m;
  }
  closeModal() {
    if (this._modal) this._modal.remove();
    this._modal = null;
  }

  showNew() {
    const make = async (tpl) => {
      if (this.project && !(await this.confirmDiscard())) return;
      this.closeModal();
      this.setProject(tpl.make());
      this.toast(`สร้างโปรเจกต์ "${tpl.title}" แล้ว — กด 🏁 เพื่อเล่น`);
    };
    const card = (tpl) => h('button', { class: 'tpl m' + tpl.mode, onclick: () => make(tpl) },
      h('div', { class: 'tpl-icon' }, tpl.icon), h('div', { class: 'tpl-title' }, tpl.title),
      h('div', { class: 'tpl-mode' }, tpl.mode.toUpperCase()), h('div', { class: 'tpl-desc' }, tpl.desc));
    const auto = native() ? null : localStorage.getItem('wt_autosave');
    const content = h('div', {},
      h('div', { class: 'new-head' }, h('div', { class: 'logo big' }, 'Just', h('span', {}, 'make'), h('small', {}, VERSION)),
        h('p', {}, 'สร้างเกมด้วยการลากบล็อก — เลือกจุดเริ่มต้น'),
        h('p', { class: 'by' }, `โดย ${AUTHOR}`)),
      h('h4', {}, '＋ สร้างโปรเจกต์ใหม่'),
      h('div', { class: 'tpls' }, ...TEMPLATES.map(card)),
      h('div', { class: 'new-foot' },
        h('button', { class: 'btn', onclick: () => this.open() }, '📂 เปิดไฟล์ .wt'),
        auto ? h('button', { class: 'btn', onclick: () => this.loadText(auto, null) }, `♻️ กู้งานล่าสุด (${localStorage.getItem('wt_autosave_time') || ''})`) : null,
        this.project ? h('button', { class: 'btn ghost', onclick: () => this.closeModal() }, 'ปิด') : null));
    this.modal(content, 'new-modal');
    if (native() && native().load_autosave) {
      native().load_autosave().then(res => {
        if (!res || !res.text || !content.isConnected) return;
        const foot = $('.new-foot', content);
        foot.insertBefore(h('button', { class: 'btn', onclick: () => this.loadText(res.text, null) }, `♻️ กู้งานล่าสุด (${res.time || ''})`), foot.children[1] || null);
      }).catch(() => {});
    }
  }

  showHelp() {
    this.modal(h('div', { class: 'help' },
      h('h3', {}, `วิธีใช้ ${APP_NAME} ${VERSION}`),
      h('ul', {},
        h('li', {}, h('b', {}, 'เพิ่มของ: '), 'ลากไอคอนจากคลัง (Part, Ball, Human…) ไปวางในฉาก หรือคลิกไอคอน'),
        h('li', {}, h('b', {}, 'เลือก/ย้าย: '), 'คลิกของในฉากแล้วลาก • ใช้ปุ่ม ย้าย/หมุน/ขนาด (W/E/R) เพื่อปรับละเอียด'),
        h('li', {}, h('b', {}, 'มุมกล้อง (3D): '), 'ลากเมาส์ซ้ายที่พื้นที่ว่าง = หมุน • คลิกขวาลาก = เลื่อน • ล้อเมาส์ = ซูม • F = โฟกัสของที่เลือก'),
        h('li', {}, h('b', {}, 'เขียนโค้ด: '), 'เลือกวัตถุ แล้วลากบล็อกจากหมวดด้านซ้ายมาต่อกัน วัตถุแต่ละชิ้นมีสคริปต์ของตัวเอง'),
        h('li', {}, h('b', {}, 'เล่น: '), 'กด 🏁 (F5) • หยุด ⏹ (Esc) • ในเกม 3D ใช้ WASD/ลูกศรเดิน Space กระโดด ลากเมาส์หมุนกล้อง'),
        h('li', {}, h('b', {}, 'บันทึก: '), 'Ctrl+S • เปิด Ctrl+O • ทำซ้ำของ Ctrl+D • ลบของ Delete'),
      ),
      h('p', { class: 'copyright' }, COPYRIGHT),
      h('button', { class: 'btn primary', onclick: () => this.closeModal() }, 'เข้าใจแล้ว')));
  }

  prompt(title, value) {
    return new Promise(res => {
      const inp = h('input', { type: 'text', value, class: 'big-input' });
      const done = (v) => { this.closeModal(); res(v); };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') done(inp.value); if (e.key === 'Escape') done(null); });
      this.modal(h('div', { class: 'dialog' }, h('h3', {}, title), inp,
        h('div', { class: 'dialog-btns' }, h('button', { class: 'btn ghost', onclick: () => done(null) }, 'ยกเลิก'),
          h('button', { class: 'btn primary', onclick: () => done(inp.value) }, 'ตกลง'))));
      setTimeout(() => inp.focus(), 30);
    });
  }

  confirm(title, msg, yes, no) {
    return new Promise(res => {
      const done = (v) => { this.closeModal(); res(v); };
      this.modal(h('div', { class: 'dialog' }, h('h3', {}, title), h('p', {}, msg),
        h('div', { class: 'dialog-btns' }, h('button', { class: 'btn ghost', onclick: () => done(false) }, no),
          h('button', { class: 'btn danger', onclick: () => done(true) }, yes))));
    });
  }

  toast(msg, err = false) {
    const t = h('div', { class: 'toast' + (err ? ' err' : '') }, msg);
    $('#toasts').append(t);
    setTimeout(() => t.classList.add('out'), err ? 6000 : 2800);
    setTimeout(() => t.remove(), err ? 6600 : 3400);
  }
}

// ------------------------------------------------------------------ start
const studio = new Studio();
window.studio = studio;

async function boot() {
  // ถ้าเปิดไฟล์ผ่าน exe (ดับเบิลคลิกไฟล์ .wt)
  if (native()) {
    try {
      const res = await native().startup_file();
      if (res && res.text) {
        studio.loadText(res.text, res.path);
        if (studio.project) return;
      }
    } catch (e) { /* ignore */ }
  }
  studio.showNew();
}
if (window.pywebview) boot();
else {
  let started = false;
  window.addEventListener('pywebviewready', () => { if (!started) { started = true; boot(); } });
  setTimeout(() => { if (!started) { started = true; boot(); } }, navigator.userAgent.includes('Edg/') ? 1500 : 300);
}
