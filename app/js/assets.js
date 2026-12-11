// รูปและโมเดล 3D ที่ผู้ใช้นำเข้า (ฝังไว้ในไฟล์โปรเจกต์เป็น data URL)
import * as THREE from 'three';
import { GLTFLoader } from '../lib/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from '../lib/jsm/loaders/OBJLoader.js';
import { FBXLoader } from '../lib/jsm/loaders/FBXLoader.js';
import { STLLoader } from '../lib/jsm/loaders/STLLoader.js';
import { clone as skeletonClone } from '../lib/jsm/utils/SkeletonUtils.js';

export const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'];
export const MODEL_EXT = ['glb', 'gltf', 'obj', 'fbx', 'stl'];
export const ACCEPT = [...IMAGE_EXT, ...MODEL_EXT].map(e => '.' + e).join(',');

// id -> { asset, tex, aspect, template, clips, dims, colorable }
const store = new Map();

export function getLoaded(id) {
  return store.get(id) || null;
}

export function forget(id) {
  store.delete(id);
}

export function extOf(name) {
  const m = /\.([a-z0-9]+)$/i.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}

export function kindOf(name) {
  const e = extOf(name);
  if (IMAGE_EXT.includes(e)) return 'image';
  if (MODEL_EXT.includes(e)) return 'model';
  return null;
}

export function readFileAsDataURL(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
}

async function dataToBuffer(dataUrl) {
  const res = await fetch(dataUrl);
  return res.arrayBuffer();
}

function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('อ่านไฟล์รูปไม่ได้'));
    img.src = src;
  });
}

// โหลด asset หนึ่งชิ้น (เรียกซ้ำได้ ใช้ของในแคช)
export async function loadAsset(a) {
  if (store.has(a.id)) return store.get(a.id);
  let entry;
  if (a.kind === 'image') {
    const img = await loadImage(a.data);
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    tex.anisotropy = 4;
    entry = { asset: a, tex, aspect: img.width / Math.max(1, img.height), w: img.width, h: img.height };
  } else {
    entry = await loadModel(a);
  }
  store.set(a.id, entry);
  return entry;
}

async function loadModel(a) {
  const fmt = a.fmt;
  let obj, clips = [];
  const buf = await dataToBuffer(a.data);
  if (fmt === 'glb' || fmt === 'gltf') {
    const g = await new GLTFLoader().parseAsync(buf, '');
    obj = g.scene || g.scenes[0];
    clips = g.animations || [];
  } else if (fmt === 'obj') {
    obj = new OBJLoader().parse(new TextDecoder().decode(buf));
  } else if (fmt === 'fbx') {
    obj = new FBXLoader().parse(buf, '');
    clips = obj.animations || [];
  } else if (fmt === 'stl') {
    const geo = new STLLoader().parse(buf);
    geo.computeVertexNormals();
    obj = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#b0b0b0', roughness: 0.7 }));
  } else {
    throw new Error('ไม่รองรับไฟล์ .' + fmt);
  }
  const colorable = fmt === 'obj' || fmt === 'stl';
  obj.traverse(m => {
    if (m.isMesh) {
      m.castShadow = m.receiveShadow = true;
      if (colorable && (!m.material || m.material.type === 'MeshPhongMaterial')) {
        m.material = new THREE.MeshStandardMaterial({ color: '#b0b0b0', roughness: 0.7 });
      }
    }
  });
  // ย่อ/ขยายให้พอดีกล่อง 1x1x1 และให้จุดศูนย์กลางอยู่ที่ (0,0,0)
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) throw new Error('ไฟล์โมเดลนี้ไม่มีรูปทรงให้แสดง');
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const inner = new THREE.Group();
  inner.add(obj);
  obj.position.sub(center);
  const holder = new THREE.Group();
  holder.add(inner);
  const s = v => (v > 1e-6 ? 1 / v : 1);
  holder.scale.set(s(size.x), s(size.y), s(size.z));
  const max = Math.max(size.x, size.y, size.z);
  const dims = [size.x / max, size.y / max, size.z / max].map(v => Math.max(0.02, v));
  return { asset: a, template: holder, clips, dims, colorable };
}

// สำเนาโมเดลสำหรับวัตถุหนึ่งชิ้น (วัสดุแยกกัน เพื่อเปลี่ยนสี/ความใสได้ทีละชิ้น)
export function cloneModel(entry) {
  const c = skeletonClone(entry.template);
  c.traverse(m => {
    if (m.isMesh) {
      m.material = Array.isArray(m.material) ? m.material.map(x => x.clone()) : m.material.clone();
    }
  });
  return c;
}

export async function makeAssetFromFile(file, newId) {
  const kind = kindOf(file.name);
  if (!kind) throw new Error(`ไม่รองรับไฟล์ "${file.name}" (ใช้ได้: ${ACCEPT.replace(/,/g, ' ')})`);
  if (extOf(file.name) === 'gltf') {
    const text = await file.text();
    if (/"uri"\s*:\s*"(?!data:)/.test(text)) {
      throw new Error(`"${file.name}" อ้างถึงไฟล์อื่น (.bin/รูป) — กรุณาใช้ไฟล์ .glb แทน`);
    }
  }
  const data = await readFileAsDataURL(file);
  const name = file.name.replace(/\.[^.]+$/, '');
  return { id: newId(), name, kind, fmt: extOf(file.name), data, bytes: file.size };
}
