// ชนิดของวัตถุที่ลากเข้าฉากได้ + ตัวสร้างโมเดล 3D + รูปทรงฟิสิกส์
import * as THREE from 'three';
import * as CANNON from '../lib/cannon-es.js';
import { getLoaded, cloneModel } from './assets.js';

// size3d / size2d = ขนาดเริ่มต้น   anchored = ยึดอยู่กับที่   collide = ชนได้
export const TYPES = {
  part:     { label: 'Part',     th: 'บล็อก',     icon: '🧱', color: '#a3a3a3', size3d: [4, 1, 2],   size2d: [80, 20, 20],  anchored: true,  collide: true },
  ball:     { label: 'Ball',     th: 'ลูกบอล',    icon: '⚽', color: '#ff5a5a', size3d: [2, 2, 2],   size2d: [30, 30, 30],  anchored: false, collide: true },
  cylinder: { label: 'Cylinder', th: 'ทรงกระบอก', icon: '🛢️', color: '#4c97ff', size3d: [2, 3, 2],   size2d: [30, 50, 30],  anchored: true,  collide: true },
  wedge:    { label: 'Wedge',    th: 'ทางลาด',    icon: '📐', color: '#a3a3a3', size3d: [4, 2, 4],   size2d: [60, 40, 20],  anchored: true,  collide: true },
  human:    { label: 'Human',    th: 'คน',        icon: '🧍', color: '#4c97ff', size3d: [1.4, 2.6, 0.8], size2d: [26, 48, 10], anchored: false, collide: true },
  tree:     { label: 'Tree',     th: 'ต้นไม้',    icon: '🌳', color: '#3fae5a', size3d: [3, 6, 3],   size2d: [50, 80, 10],  anchored: true,  collide: true },
  coin:     { label: 'Coin',     th: 'เหรียญ',    icon: '🪙', color: '#ffd23f', size3d: [1.4, 1.4, 0.3], size2d: [24, 24, 4], anchored: true,  collide: false },
  flag:     { label: 'Flag',     th: 'ธงเส้นชัย', icon: '🏁', color: '#ff4d6d', size3d: [2, 4, 0.3], size2d: [30, 50, 4],   anchored: true,  collide: false },
  emoji:    { label: 'Emoji',    th: 'อีโมจิ',    icon: '😀', color: '#ffffff', size3d: [2, 2, 2],   size2d: [40, 40, 1],   anchored: true,  collide: false },
  text:     { label: 'Text',     th: 'ข้อความ',   icon: '🔤', color: '#ffffff', size3d: [4, 1, 0.1], size2d: [120, 30, 1],  anchored: true,  collide: false },
  image:    { label: 'Image',    th: 'รูปภาพ',    icon: '🖼️', color: '#ffffff', size3d: [3, 3, 0.1], size2d: [60, 60, 1],   anchored: true,  collide: true,  imported: true },
  model:    { label: 'Model',    th: 'โมเดล 3D',  icon: '📦', color: '#b0b0b0', size3d: [3, 3, 3],   size2d: [60, 60, 60],  anchored: true,  collide: true,  imported: true },
  light:    { label: 'Light',    th: 'ไฟ',        icon: '💡', color: '#fff2b0', size3d: [1, 1, 1],   size2d: [20, 20, 20],  anchored: true,  collide: false },
};

export const LIB_ORDER = ['part', 'ball', 'cylinder', 'wedge', 'human', 'tree', 'coin', 'flag', 'emoji', 'text', 'light'];

let _uid = 1;
export function newId() {
  return 'o' + Date.now().toString(36) + (_uid++).toString(36);
}

export function makeObjectData(type, mode, name) {
  const t = TYPES[type];
  const size = (mode === '2d' ? t.size2d : t.size3d).slice();
  return {
    id: newId(), name: name || t.label, type,
    pos: [0, 0, 0], rot: [0, 0, 0], size,
    color: t.color, anchored: t.anchored, collide: t.collide,
    emoji: type === 'emoji' ? '😀' : '', text: type === 'text' ? 'สวัสดี' : '',
    transparency: 0, visible: true,
    asset: null, texture: null,
    blocks: null,
  };
}

// ขนาดเริ่มต้นของวัตถุที่มาจากไฟล์ที่นำเข้า (รักษาสัดส่วนเดิม)
export function assetSize(entry, mode) {
  const big = mode === '2d' ? 60 : 3;
  if (entry.tex) {
    const a = entry.aspect;
    const w = a >= 1 ? big : big * a, hh = a >= 1 ? big / a : big;
    return [round2(w), round2(hh), mode === '2d' ? 1 : 0.1];
  }
  return entry.dims.map(v => round2(v * big));
}
const round2 = v => Math.round(v * 100) / 100;

// ---------- เท็กซ์เจอร์จากอีโมจิ/ข้อความ
const texCache = new Map();
export function emojiTexture(ch) {
  const key = 'e:' + ch;
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '200px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
  g.fillText(ch || '❓', 128, 140);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

export function textTexture(text, color) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = 'bold 96px "Leelawadee UI","Tahoma",sans-serif';
  g.font = font;
  const w = Math.max(64, Math.ceil(g.measureText(text || ' ').width) + 40);
  c.width = w;
  c.height = 140;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 14;
  g.strokeStyle = 'rgba(0,0,0,0.55)';
  g.strokeText(text, w / 2, 74);
  g.fillStyle = color || '#ffffff';
  g.fillText(text, w / 2, 74);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.aspect = w / 140;
  return tex;
}

// ---------- รูปทรงพื้นฐานขนาด 1x1x1 (ขยายด้วย scale = size)
const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(0.5, 32, 20),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 32),
  coin: new THREE.CylinderGeometry(0.5, 0.5, 1, 32).rotateX(Math.PI / 2),
  plane: new THREE.PlaneGeometry(1, 1),
};
GEO.wedge = (() => {
  // สามเหลี่ยมลาด: สูงด้านหลัง (-z) ลาดลงมาด้านหน้า (+z)
  const s = new THREE.Shape();
  s.moveTo(-0.5, -0.5);
  s.lineTo(0.5, -0.5);
  s.lineTo(-0.5, 0.5);
  s.lineTo(-0.5, -0.5);
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  g.translate(0, 0, -0.5);
  g.rotateY(-Math.PI / 2); // แกนลาดให้หันไปทาง +z
  g.computeVertexNormals();
  return g;
})();

function stdMat(color, opacity = 1) {
  return new THREE.MeshStandardMaterial({
    color, roughness: 0.75, metalness: 0.05,
    transparent: opacity < 1, opacity,
  });
}

// โครงสร้าง: root (ตำแหน่ง/การหมุน) → body (scale = size) → mesh ต่าง ๆ
export function buildVisual(o, mode) {
  const root = new THREE.Group();
  root.userData.objId = o.id;
  const body = new THREE.Group();
  root.add(body);
  const op = 1 - (o.transparency || 0) / 100;
  const parts = [];
  const add = (geo, color, pos, scl) => {
    const m = new THREE.Mesh(geo, stdMat(color, op));
    if (pos) m.position.set(...pos);
    if (scl) m.scale.set(...scl);
    m.castShadow = m.receiveShadow = true;
    m.userData.objId = o.id;
    body.add(m);
    parts.push(m);
    return m;
  };
  switch (o.type) {
    case 'part': add(GEO.box, o.color); break;
    case 'ball': add(GEO.sphere, o.color); break;
    case 'cylinder': add(GEO.cyl, o.color); break;
    case 'wedge': add(GEO.wedge, o.color); break;
    case 'image':
    case 'model':
      fillAsset(root, body, parts, o, op);
      break;
    case 'coin': {
      const m = add(GEO.coin, o.color);
      m.material.metalness = 0.25;
      m.material.roughness = 0.35;
      m.material.emissive = new THREE.Color(o.color).multiplyScalar(0.25);
      break;
    }
    case 'tree': {
      add(GEO.cyl, '#8b5a2b', [0, -0.3, 0], [0.22, 0.4, 0.22]);
      add(GEO.sphere, o.color, [0, 0.2, 0], [1, 0.6, 1]);
      add(GEO.sphere, o.color, [0, 0.42, 0], [0.7, 0.4, 0.7]);
      break;
    }
    case 'flag': {
      add(GEO.cyl, '#e8e8e8', [-0.45, 0, 0], [0.08, 1, 0.8]);
      add(GEO.box, o.color, [0.05, 0.3, 0], [0.9, 0.4, 0.4]);
      break;
    }
    case 'human': {
      // ตัวละครแบบบล็อก (สูง 1 หน่วยก่อนขยาย) หน้าหันไปทาง +z
      const skin = '#f5c99b', pants = '#2d3a64';
      const legL = add(GEO.box, pants, [-0.17, -0.3, 0], [0.3, 0.4, 0.7]);
      const legR = add(GEO.box, pants, [0.17, -0.3, 0], [0.3, 0.4, 0.7]);
      add(GEO.box, o.color, [0, 0.1, 0], [0.66, 0.4, 0.8]);
      const armL = add(GEO.box, skin, [-0.43, 0.1, 0], [0.2, 0.4, 0.6]);
      const armR = add(GEO.box, skin, [0.43, 0.1, 0], [0.2, 0.4, 0.6]);
      add(GEO.box, skin, [0, 0.4, 0], [0.42, 0.2, 0.7]);
      // หน้า
      const eyeG = new THREE.BoxGeometry(0.06, 0.04, 0.02);
      for (const x of [-0.08, 0.08]) {
        const e = new THREE.Mesh(eyeG, new THREE.MeshBasicMaterial({ color: '#222' }));
        e.position.set(x, 0.42, 0.36);
        body.add(e);
      }
      const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.02), new THREE.MeshBasicMaterial({ color: '#7a3b2e' }));
      mouth.position.set(0, 0.36, 0.36);
      body.add(mouth);
      root.userData.limbs = { legL, legR, armL, armR };
      break;
    }
    case 'emoji': {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(o.emoji), transparent: true, opacity: op }));
      sp.userData.objId = o.id;
      body.add(sp);
      parts.push(sp);
      break;
    }
    case 'text': {
      const tex = textTexture(o.text, o.color);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: op }));
      sp.userData.objId = o.id;
      body.add(sp);
      parts.push(sp);
      break;
    }
    case 'light': {
      const bulb = new THREE.Mesh(GEO.sphere, new THREE.MeshBasicMaterial({ color: o.color }));
      bulb.userData.objId = o.id;
      bulb.scale.set(0.5, 0.5, 0.5);
      body.add(bulb);
      parts.push(bulb);
      const L = new THREE.PointLight(o.color, mode === '2d' ? 0 : 60, mode === '2d' ? 0 : 30);
      root.add(L);
      root.userData.light = L;
      break;
    }
  }
  root.userData.parts = parts;
  root.userData.body = body;
  if (o.texture && ['part', 'ball', 'cylinder', 'wedge'].includes(o.type)) applyTexture(root, o, mode);
  applyTransform(root, o, mode);
  root.visible = o.visible !== false;
  return root;
}

// ใส่ภาพ/โมเดลลงใน body (ถ้ายังโหลดไม่เสร็จ แสดงกล่องโปร่งไว้ก่อน)
function fillAsset(root, body, parts, o, op) {
  const e = o.asset ? getLoaded(o.asset) : null;
  const mark = m => { m.userData.objId = o.id; parts.push(m); };
  if (o.type === 'image' && e && e.tex) {
    const m = new THREE.Mesh(GEO.plane, new THREE.MeshStandardMaterial({
      map: e.tex, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, roughness: 0.9, opacity: op,
    }));
    m.castShadow = true;
    mark(m);
    body.add(m);
  } else if (o.type === 'model' && e && e.template) {
    const c = cloneModel(e);
    c.traverse(m => { if (m.isMesh) mark(m); });
    if (e.colorable) c.traverse(m => { if (m.isMesh) m.material.color.set(o.color); });
    body.add(c);
    root.userData.model = c;
    root.userData.clips = e.clips;
  } else {
    const m = new THREE.Mesh(GEO.box, new THREE.MeshBasicMaterial({ color: '#7c5cff', wireframe: true }));
    mark(m);
    body.add(m);
  }
  if (op < 1) parts.forEach(m => { m.material.transparent = true; m.material.opacity = op; });
}

// เปลี่ยนรูป/โมเดลของวัตถุ (ไม่สร้าง root ใหม่ ตำแหน่ง/ฟิสิกส์คงเดิม)
export function swapAsset(root, o) {
  const body = root.userData.body;
  body.clear();
  const parts = [];
  root.userData.model = null;
  root.userData.clips = null;
  fillAsset(root, body, parts, o, 1 - (o.transparency || 0) / 100);
  root.userData.parts = parts;
}

// ลายพื้นผิวปูซ้ำเป็นแผ่น ๆ (1 แผ่นต่อ 4 หน่วยใน 3D / 40 จุดใน 2D)
export function applyTexture(root, o, mode) {
  const e = o.texture ? getLoaded(o.texture) : null;
  let tex = null;
  if (e && e.tex) {
    tex = e.tex.clone();
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
  }
  root.userData.tex = tex;
  for (const m of root.userData.parts) {
    if (!m.material || m.isSprite) continue;
    m.material.map = tex;
    m.material.needsUpdate = true;
  }
  updateTexRepeat(root, o, mode);
}

function updateTexRepeat(root, o, mode, size = o.size) {
  const tex = root.userData.tex;
  if (!tex) return;
  const unit = mode === '2d' ? 40 : 4;
  const round = o.type === 'ball' || o.type === 'cylinder';
  const u = round ? size[0] * Math.PI : size[0];
  const v = mode === '2d' ? size[1] : Math.max(size[1], size[2]);
  tex.repeat.set(Math.max(1, Math.round(u / unit)), Math.max(1, Math.round(v / unit)));
}

export function applyTransform(root, o, mode) {
  root.position.set(o.pos[0], o.pos[1], mode === '2d' ? (o.pos[2] || 0) : o.pos[2]);
  const d = THREE.MathUtils.degToRad;
  if (mode === '2d') {
    const spin = (o.type === 'emoji' || o.type === 'text') ? 0 : o.rot[2];
    root.rotation.set(0, 0, d(spin));
  } else {
    root.rotation.set(d(o.rot[0]), d(o.rot[1]), d(o.rot[2]), 'YXZ');
  }
  const body = root.userData.body;
  if (o.type === 'text') {
    const sp = root.userData.parts[0];
    const a = sp.material.map.userData.aspect || 4;
    body.scale.set(o.size[1] * a, o.size[1], 1);
  } else if (o.type === 'emoji') {
    body.scale.set(o.size[0], o.size[1], 1);
  } else {
    body.scale.set(o.size[0], o.size[1], o.size[2]);
    updateTexRepeat(root, o, mode);
  }
}

export function setColor(root, o) {
  if (o.type === 'text') {
    const sp = root.userData.parts[0];
    sp.material.map = textTexture(o.text, o.color);
    sp.material.needsUpdate = true;
    return;
  }
  if (o.type === 'emoji') return;
  if (o.type === 'light') {
    root.userData.parts[0].material.color.set(o.color);
    if (root.userData.light) root.userData.light.color.set(o.color);
    return;
  }
  const parts = root.userData.parts;
  if (o.type === 'tree') { parts[1].material.color.set(o.color); parts[2].material.color.set(o.color); return; }
  if (o.type === 'flag') { parts[1].material.color.set(o.color); return; }
  if (o.type === 'human') { parts[2].material.color.set(o.color); return; }
  if (o.type === 'image') return;
  if (o.type === 'model') { const e = getLoaded(o.asset); if (!e || !e.colorable) return; }
  for (const p of parts) p.material.color.set(o.color);
}

export function setOpacity(root, o) {
  const op = 1 - (o.transparency || 0) / 100;
  root.traverse(m => {
    if (m.material && m.material.opacity !== undefined && !(m.material instanceof THREE.MeshBasicMaterial && m.parent === root.userData.body && o.type === 'human')) {
      m.material.transparent = op < 1 || m.isSprite;
      m.material.opacity = op;
    }
  });
}

// ---------- รูปทรงฟิสิกส์
export function physicsShape(o) {
  const [sx, sy, sz] = o.size;
  switch (o.type) {
    case 'ball': return new CANNON.Sphere(Math.max(sx, sy, sz) / 2);
    case 'cylinder': return new CANNON.Cylinder(sx / 2, sx / 2, sy, 16);
    case 'wedge': {
      // ปริซึมสามเหลี่ยม: ต่ำด้าน +z สูงด้าน -z
      const hx = sx / 2, hy = sy / 2, hz = sz / 2;
      const v = [
        new CANNON.Vec3(-hx, -hy, -hz), new CANNON.Vec3(hx, -hy, -hz), new CANNON.Vec3(hx, hy, -hz), new CANNON.Vec3(-hx, hy, -hz),
        new CANNON.Vec3(-hx, -hy, hz), new CANNON.Vec3(hx, -hy, hz),
      ];
      const faces = [
        [0, 1, 5, 4],    // ล่าง
        [0, 3, 2, 1],    // หลัง
        [3, 4, 5, 2],    // ลาด
        [0, 4, 3],       // ซ้าย
        [1, 2, 5],       // ขวา
      ];
      return new CANNON.ConvexPolyhedron({ vertices: v, faces });
    }
    case 'image': return new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, Math.max(0.05, sz / 2)));
    case 'tree': return new CANNON.Box(new CANNON.Vec3(sx * 0.12, sy / 2, sz * 0.12));
    default: return new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2));
  }
}
