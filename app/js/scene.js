// ฉาก 3D/2D สำหรับแก้ไข: ลากของวาง, เลือก, ย้าย/หมุน/ย่อขยาย
import * as THREE from 'three';
import { OrbitControls } from '../lib/OrbitControls.js';
import { TransformControls } from '../lib/TransformControls.js';
import { buildVisual, applyTransform } from './objects.js';

const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const r3 = v => Math.round(v * 1000) / 1000;

export class SceneEditor {
  constructor(container, studio) {
    this.S = studio;
    this.el = container;
    this.mode = '3d';
    this.visuals = new Map();
    this.selectedId = null;
    this.playing = false;
    this.gizmoMode = 'translate';
    this.snap = true;

    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(r.domElement);
    this.canvas = r.domElement;

    this.scene = new THREE.Scene();
    this.editGroup = new THREE.Group();
    this.scene.add(this.editGroup);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x667755, 1.4);
    this.scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(40, 80, 30);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, far: 300 });
    this.scene.add(sun);
    this.grid = new THREE.GridHelper(200, 100, 0x000000, 0x000000);
    this.grid.material.opacity = 0.12;
    this.grid.material.transparent = true;
    this.grid.position.y = 0.01;
    this.scene.add(this.grid);
    // กรอบเวที 2D
    const fr = new THREE.EdgesGeometry(new THREE.PlaneGeometry(480, 360));
    this.frame = new THREE.LineSegments(fr, new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25 }));
    this.frame.position.z = -50;
    this.scene.add(this.frame);

    this.cam3 = new THREE.PerspectiveCamera(60, 1, 0.1, 2000);
    this.cam3.position.set(18, 16, 24);
    this.cam2 = new THREE.OrthographicCamera(-240, 240, 180, -180, -1000, 1000);
    this.cam2.position.set(0, 0, 100);
    this.camera = this.cam3;

    this.controls = new OrbitControls(this.cam3, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.target.set(0, 2, 0);

    this.gizmo = new TransformControls(this.cam3, this.canvas);
    this.gizmo.setSize(0.9);
    this.gizmoHelper = this.gizmo.getHelper ? this.gizmo.getHelper() : this.gizmo;
    this.scene.add(this.gizmoHelper);
    this.gizmo.addEventListener('dragging-changed', e => {
      this.controls.enabled = !e.value;
      if (!e.value) this.commitGizmo();
    });
    this.gizmo.addEventListener('objectChange', () => this.liveGizmo());

    this.ray = new THREE.Raycaster();
    this.setupPointer();
    this.setupDrop();

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    const loop = () => {
      requestAnimationFrame(loop);
      if (!this.playing || this.controls.enabled) this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  // ------------------------------------------------------------ mode / camera
  setMode(mode) {
    this.mode = mode;
    const is3 = mode !== '2d';
    this.camera = is3 ? this.cam3 : this.cam2;
    this.controls.object = this.camera;
    this.gizmo.camera = this.camera;
    this.grid.visible = is3;
    this.frame.visible = !is3;
    this.sun.castShadow = is3;
    this.hemi.intensity = is3 ? 1.4 : 2.8;
    this.sun.intensity = is3 ? 2.2 : 0.6;
    if (is3) {
      this.controls.enableRotate = true;
      this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
      this.gizmo.showZ = true;
      this.gizmo.showX = this.gizmo.showY = true;
    } else {
      this.controls.enableRotate = false;
      this.controls.screenSpacePanning = true;
      this.controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
      this.controls.target.set(0, 0, 0);
      this.cam2.position.set(0, 0, 100);
      this.cam2.zoom = 1;
      this.cam2.updateProjectionMatrix();
    }
    this.resetView();
    this.resize();
  }

  resetView() {
    if (this.mode === '2d') {
      this.cam2.position.set(0, 0, 100);
      this.cam2.zoom = 1;
      this.controls.target.set(0, 0, 0);
      this.cam2.updateProjectionMatrix();
    } else {
      this.cam3.position.set(18, 16, 24);
      this.controls.target.set(0, 2, 0);
    }
    this.controls.update();
  }

  resize() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.cam3.aspect = w / h;
    this.cam3.updateProjectionMatrix();
    // 2D: ให้เห็นเวที 480x360 ทั้งหมดเสมอ
    const sa = 480 / 360, a = w / h;
    let hw = 240, hh = 180;
    if (a > sa) hw = 180 * a; else hh = 240 / a;
    Object.assign(this.cam2, { left: -hw, right: hw, top: hh, bottom: -hh });
    this.cam2.updateProjectionMatrix();
  }

  setSky(color) {
    this.scene.background = new THREE.Color(color);
  }

  // ------------------------------------------------------------ visuals
  clear() {
    this.select(null);
    for (const v of this.visuals.values()) this.editGroup.remove(v);
    this.visuals.clear();
  }

  rebuild(o) {
    const old = this.visuals.get(o.id);
    if (old) this.editGroup.remove(old);
    const v = buildVisual(o, this.mode);
    this.visuals.set(o.id, v);
    this.editGroup.add(v);
    if (this.selectedId === o.id) this.gizmo.attach(v);
    return v;
  }

  remove(id) {
    const v = this.visuals.get(id);
    if (v) this.editGroup.remove(v);
    this.visuals.delete(id);
    if (this.selectedId === id) this.select(null);
  }

  refreshTransform(o) {
    const v = this.visuals.get(o.id);
    if (v) applyTransform(v, o, this.mode);
  }

  select(id) {
    this.selectedId = id;
    const v = id && this.visuals.get(id);
    if (v && !this.playing) {
      this.gizmo.attach(v);
      this.applyGizmoMode();
    } else {
      this.gizmo.detach();
    }
  }

  setGizmoMode(m) {
    this.gizmoMode = m;
    this.applyGizmoMode();
  }

  applyGizmoMode() {
    const g = this.gizmo;
    g.setMode(this.gizmoMode);
    const is2 = this.mode === '2d';
    g.setTranslationSnap(this.snap ? (is2 ? 10 : 0.5) : null);
    g.setRotationSnap(this.snap ? 15 * D2R : null);
    g.setScaleSnap(this.snap ? 0.25 : null);
    if (is2) {
      g.showX = this.gizmoMode !== 'rotate';
      g.showY = this.gizmoMode !== 'rotate';
      g.showZ = this.gizmoMode === 'rotate';
    } else {
      g.showX = g.showY = g.showZ = true;
    }
    g.setSpace(this.gizmoMode === 'scale' ? 'local' : 'world');
  }

  // ระหว่างลาก gizmo
  liveGizmo() {
    const o = this.S.getObj(this.selectedId);
    const v = this.visuals.get(this.selectedId);
    if (!o || !v) return;
    if (this.gizmoMode === 'scale' && o.type === 'ball') {
      const s = (v.scale.x + v.scale.y + v.scale.z) / 3;
      v.scale.set(s, s, s);
    }
    this.readTransform(o, v);
    this.S.onObjectEdited(o, true);
  }

  readTransform(o, v) {
    o.pos = [r3(v.position.x), r3(v.position.y), r3(v.position.z)];
    if (this.mode === '2d') {
      o.pos[2] = 0;
      o.rot = [0, 0, r3(v.rotation.z * R2D)];
    } else {
      const e = new THREE.Euler().setFromQuaternion(v.quaternion, 'YXZ');
      o.rot = [r3(e.x * R2D), r3(e.y * R2D), r3(e.z * R2D)];
    }
  }

  commitGizmo() {
    const o = this.S.getObj(this.selectedId);
    const v = this.visuals.get(this.selectedId);
    if (!o || !v) return;
    if (v.scale.x !== 1 || v.scale.y !== 1 || v.scale.z !== 1) {
      o.size = [r3(o.size[0] * v.scale.x), r3(o.size[1] * v.scale.y), r3(o.size[2] * v.scale.z)].map(x => Math.max(0.05, x));
      v.scale.set(1, 1, 1);
    }
    this.readTransform(o, v);
    applyTransform(v, o, this.mode);
    this.S.onObjectEdited(o, false);
  }

  // ------------------------------------------------------------ pointer: เลือก + ลากวัตถุโดยตรง
  ndc(e) {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  pick(e, group) {
    this.ray.setFromCamera(this.ndc(e), this.camera);
    const hits = this.ray.intersectObjects((group || this.editGroup).children, true);
    for (const h of hits) {
      let o = h.object;
      while (o && !o.userData.objId) o = o.parent;
      if (o && o.visible !== false) {
        let root = o;
        while (root.parent && root.parent !== (group || this.editGroup)) root = root.parent;
        return { id: o.userData.objId, root, point: h.point, normal: h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0) };
      }
    }
    return null;
  }

  planePoint(e, plane) {
    this.ray.setFromCamera(this.ndc(e), this.camera);
    const p = new THREE.Vector3();
    return this.ray.ray.intersectPlane(plane, p) ? p : null;
  }

  // แปลงตำแหน่งเมาส์เป็นพิกัดเวที 2D
  stagePoint(e) {
    return this.planePoint(e, new THREE.Plane(new THREE.Vector3(0, 0, 1), 0));
  }

  setupPointer() {
    let drag = null;
    let downAt = null;
    // ใช้ capture บนกล่องแม่ เพื่อให้ทำงานก่อน gizmo / OrbitControls
    this.el.addEventListener('pointerdown', e => {
      if (e.target !== this.canvas) return;
      this.S.lastFocus = 'scene';
      if (this.playing) {
        const hit = this.pick(e, this.S.runtimeGroup());
        const p = this.mode === '2d' ? this.stagePoint(e) : null;
        this.S.runtimePointer('down', hit ? hit.root.userData.ro : null, p);
        return;
      }
      if (e.button !== 0) return;
      if (this.gizmo.axis && this.gizmo.axis !== 'XYZ') return; // จับลูกศร/วงแหวนของ gizmo อยู่
      downAt = { x: e.clientX, y: e.clientY };
      const hit = this.pick(e);
      if (!hit) {
        drag = { empty: true };
        return;
      }
      this.S.selectObject(hit.id);
      const o = this.S.getObj(hit.id);
      if (o && o.locked) return;
      // เริ่มลากบนระนาบ (2D: ระนาบเวที / 3D: ระนาบแนวนอนที่ระดับวัตถุ)
      const v = this.visuals.get(hit.id);
      const plane = this.mode === '2d'
        ? new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
        : new THREE.Plane(new THREE.Vector3(0, 1, 0), -hit.point.y);
      const start = this.planePoint(e, plane);
      if (!start) return;
      drag = { id: hit.id, v, plane, offset: v.position.clone().sub(start), moved: false };
      e.stopPropagation();
      this.canvas.setPointerCapture(e.pointerId);
    }, true);
    this.canvas.addEventListener('pointermove', e => {
      if (this.playing) {
        if (this.mode === '2d') {
          const p = this.stagePoint(e);
          if (p) this.S.runtimePointer('move', undefined, p);
        }
        return;
      }
      if (!drag || drag.empty) return;
      if (!drag.moved && downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 4) return;
      const p = this.planePoint(e, drag.plane);
      if (!p) return;
      drag.moved = true;
      const np = p.add(drag.offset);
      const step = this.snap ? (this.mode === '2d' ? 5 : 0.5) : 0;
      if (step) {
        np.x = Math.round(np.x / step) * step;
        if (this.mode === '2d') np.y = Math.round(np.y / step) * step; else np.z = Math.round(np.z / step) * step;
      }
      drag.v.position.x = np.x;
      if (this.mode === '2d') drag.v.position.y = np.y; else drag.v.position.z = np.z;
      const o = this.S.getObj(drag.id);
      this.readTransform(o, drag.v);
      this.S.onObjectEdited(o, true);
    });
    const end = e => {
      if (this.playing) {
        this.S.runtimePointer('up');
        return;
      }
      if (drag && drag.empty && downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 4) {
        this.S.selectObject(null);
      }
      if (drag && !drag.empty) {
        const o = this.S.getObj(drag.id);
        if (drag.moved && o) this.S.onObjectEdited(o, false);
      }
      drag = null;
      downAt = null;
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
    this.canvas.addEventListener('contextmenu', e => e.preventDefault());
  }

  // ------------------------------------------------------------ ลากของจากคลังมาวาง
  setupDrop() {
    const el = this.el;
    el.addEventListener('dragover', e => {
      if (this.playing) return;
      const types = [...e.dataTransfer.types];
      if (types.includes('wt/type') || types.includes('wt/asset') || types.includes('Files')) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        el.classList.add('dropping');
      }
    });
    el.addEventListener('dragleave', () => el.classList.remove('dropping'));
    el.addEventListener('drop', e => {
      el.classList.remove('dropping');
      if (this.playing) return;
      const type = e.dataTransfer.getData('wt/type');
      const asset = e.dataTransfer.getData('wt/asset');
      const files = [...(e.dataTransfer.files || [])];
      if (!type && !asset && !files.length) return;
      e.preventDefault();
      e.stopPropagation();
      const at = this.dropPoint(e, type);
      if (type) this.S.addObject(type, at);
      else if (asset) this.S.addAssetObject(asset, at);
      else this.S.importFiles(files, at);
    });
  }

  // จุดวางวัตถุ: บนผิวของที่อยู่ใต้เมาส์ หรือบนพื้น
  dropPoint(e, type) {
    if (this.mode === '2d') {
      const p = this.stagePoint(e) || new THREE.Vector3();
      return { point: p, onTop: false };
    }
    const hit = this.pick(e);
    if (hit) return { point: hit.point, normal: hit.normal, onTop: true };
    const p = this.planePoint(e, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
    return { point: p || new THREE.Vector3(), onTop: true };
  }

  // จุดกึ่งกลางที่กล้องมองอยู่ (ใช้ตอนคลิกเพิ่มของ)
  viewCenter() {
    if (this.mode === '2d') return { point: new THREE.Vector3(this.controls.target.x, this.controls.target.y, 0), onTop: false };
    const r = this.canvas.getBoundingClientRect();
    const fake = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    return this.dropPoint(fake);
  }

  focusOn(id) {
    const v = this.visuals.get(id);
    if (!v) return;
    const c = v.position.clone();
    const off = this.camera.position.clone().sub(this.controls.target);
    this.controls.target.copy(c);
    if (this.mode !== '2d') {
      off.setLength(Math.max(10, off.length() * 0.6));
      this.camera.position.copy(c.clone().add(off));
    } else {
      this.camera.position.x = c.x;
      this.camera.position.y = c.y;
    }
  }

  // ------------------------------------------------------------ play mode
  setPlaying(p) {
    this.playing = p;
    this.editGroup.visible = !p;
    this.gizmoHelper.visible = !p;
    if (p) {
      this.gizmo.detach();
      this.savedCam = { pos: this.camera.position.clone(), target: this.controls.target.clone(), zoom: this.camera.zoom };
      this.grid.visible = false;
      this.frame.visible = false;
    } else {
      if (this.savedCam) {
        this.camera.position.copy(this.savedCam.pos);
        this.controls.target.copy(this.savedCam.target);
        this.camera.zoom = this.savedCam.zoom;
        this.camera.updateProjectionMatrix();
      }
      this.controls.enabled = true;
      this.grid.visible = this.mode !== '2d';
      this.frame.visible = this.mode === '2d';
      this.select(this.selectedId);
    }
  }
}
