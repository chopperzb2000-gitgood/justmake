// บล็อกแบบ Scratch (ภาษาไทย) + ตัวแปลงบล็อกเป็นโค้ด JS
/* global Blockly, javascript */
import { materialize } from './compiled.js';
const JS = javascript.javascriptGenerator;
const Order = javascript.Order;

export const COLORS = {
  motion: '#4C97FF', looks: '#9966FF', sound: '#CF63CF', events: '#FFBF00',
  control: '#FFAB19', sensing: '#5CB1D6', operators: '#59C059', variables: '#FF8C1A',
  physics: '#0FBD8C', camera: '#FF6680',
};

// ---------- dropdown รายชื่อวัตถุ (อัปเดตตามโปรเจกต์)
let objectSource = () => [];
let currentMode = () => '3d';
export function setObjectSource(fn, modeFn) {
  objectSource = fn;
  currentMode = modeFn;
}

// รูป/โมเดลที่นำเข้า และชื่อแอนิเมชันของโมเดลของวัตถุที่กำลังแก้ไข
let assetSource = () => [];
let clipSource = () => [];
export function setAssetSource(assetsFn, clipsFn) {
  assetSource = assetsFn;
  clipSource = clipsFn;
}

function objOptions(kind, current) {
  const opts = [];
  if (kind === 'asset') {
    for (const a of assetSource()) opts.push([(a.kind === 'image' ? '🖼️ ' : '📦 ') + a.name, a.id]);
    if (current && current !== '_none' && !opts.some(o => o[1] === current)) opts.push(['(ไม่พบไฟล์)', current]);
    if (!opts.length) opts.push(['(ยังไม่ได้นำเข้า)', '_none']);
    return opts;
  }
  if (kind === 'clip') {
    for (const n of clipSource()) opts.push([n, n]);
    if (current && current !== '_first' && !opts.some(o => o[1] === current)) opts.push([current, current]);
    opts.unshift(['แอนิเมชันแรก', '_first']);
    return opts;
  }
  if (kind === 'clone') opts.push(['ตัวฉัน', '_me']);
  if (kind === 'goto') opts.push(['ตำแหน่งสุ่ม', '_random']);
  if (kind === 'goto' || kind === 'touch' || kind === 'point') {
    if (currentMode() === '2d') opts.push(['เมาส์', '_mouse']);
  }
  if (kind === 'touch' && currentMode() === '2d') opts.push(['ขอบ', '_edge']);
  if (kind === 'prop') opts.push(['ตัวฉัน', '_me']);
  for (const o of objectSource()) opts.push([o.name, o.id]);
  if (current && !opts.some(o => o[1] === current)) opts.push(['(ไม่พบวัตถุ)', current]);
  if (!opts.length) opts.push(['(ยังไม่มีวัตถุ)', '_none']);
  return opts;
}

class FieldObject extends Blockly.FieldDropdown {
  constructor(kind) {
    super(function () { return objOptions(kind, this && this.value_); });
    this.kind = kind;
  }
  static fromJson(o) {
    return new FieldObject(o.kind);
  }
  // ยอมรับค่าที่ยังไม่อยู่ในรายการ (เช่นตอนโหลดโปรเจกต์)
  doClassValidation_(v) {
    return typeof v === 'string' ? v : null;
  }
}
Blockly.fieldRegistry.register('field_obj', FieldObject);

const KEYS = [['เว้นวรรค', 'space'], ['ลูกศรขึ้น', 'arrowup'], ['ลูกศรลง', 'arrowdown'], ['ลูกศรซ้าย', 'arrowleft'],
  ['ลูกศรขวา', 'arrowright'], ['ปุ่มใดก็ได้', 'any'], ['Enter', 'enter'], ['Shift', 'shift'],
  ...'abcdefghijklmnopqrstuvwxyz0123456789'.split('').map(c => [c, c])];
const COLOR_OPTS = [['🔴 แดง', '#ff4d4d'], ['🟠 ส้ม', '#ff9f1c'], ['🟡 เหลือง', '#ffd23f'], ['🟢 เขียว', '#3fae5a'],
  ['🔵 ฟ้า', '#4c97ff'], ['🟣 ม่วง', '#9966ff'], ['🩷 ชมพู', '#ff77c8'], ['⚪ ขาว', '#ffffff'], ['⚫ ดำ', '#222222'],
  ['🟤 น้ำตาล', '#8b5a2b'], ['🩶 เทา', '#a3a3a3'], ['🎲 สุ่มสี', 'random']];
const SFX = [['ป๊อป', 'pop'], ['เหรียญ', 'coin'], ['กระโดด', 'jump'], ['ระเบิด', 'boom'], ['ชนะ', 'win'], ['แพ้', 'lose'], ['เลเซอร์', 'laser']];

const num = (name) => ({ type: 'input_value', name, check: null });
const obj = (name, kind) => ({ type: 'field_obj', name, kind });
const dd = (name, options) => ({ type: 'field_dropdown', name, options });
const txt = (name, text) => ({ type: 'field_input', name, text });

function hat(type, message, args, colour, tooltip) {
  return { type, message0: message, args0: args || [], nextStatement: null, colour, tooltip: tooltip || '', style: undefined };
}
function stmt(type, message, args, colour, extra = {}) {
  return { type, message0: message, args0: args || [], previousStatement: null, nextStatement: null, colour, inputsInline: true, ...extra };
}
function rep(type, message, args, colour, output = null) {
  return { type, message0: message, args0: args || [], output, colour, inputsInline: true };
}
function cblock(type, message, args, colour, end = false) {
  const b = { type, message0: message, args0: args || [], message1: '%1', args1: [{ type: 'input_statement', name: 'DO' }],
    previousStatement: null, colour, inputsInline: true };
  if (!end) b.nextStatement = null;
  return b;
}

const C = COLORS;
const DEFS = [
  // ===== อีเวนต์
  { ...hat('wt_when_flag', 'เมื่อคลิก 🏁 เล่น', [], C.events), hat: 'cap' },
  hat('wt_when_key', 'เมื่อกดปุ่ม %1', [dd('KEY', KEYS)], C.events),
  hat('wt_when_clicked', 'เมื่อคลิกวัตถุนี้', [], C.events),
  hat('wt_when_touch', 'เมื่อแตะ %1', [obj('OBJ', 'touch')], C.events),
  hat('wt_when_receive', 'เมื่อได้รับข้อความ %1', [txt('MSG', 'ข้อความ1')], C.events),
  hat('wt_when_cond', 'เมื่อ %1', [{ type: 'input_value', name: 'COND', check: 'Boolean' }], C.events),
  stmt('wt_broadcast', 'กระจายข้อความ %1', [txt('MSG', 'ข้อความ1')], C.events),
  stmt('wt_broadcast_wait', 'กระจายข้อความ %1 และรอ', [txt('MSG', 'ข้อความ1')], C.events),

  // ===== การเคลื่อนที่
  stmt('wt_move', 'เดินหน้า %1 ก้าว', [num('N')], C.motion),
  stmt('wt_turn_right', 'หมุน ↻ %1 องศา', [num('N')], C.motion),
  stmt('wt_turn_left', 'หมุน ↺ %1 องศา', [num('N')], C.motion),
  stmt('wt_goto_xyz', 'ไปที่ x: %1 y: %2 z: %3', [num('X'), num('Y'), num('Z')], C.motion),
  stmt('wt_goto_xy', 'ไปที่ x: %1 y: %2', [num('X'), num('Y')], C.motion),
  stmt('wt_goto_obj', 'ไปที่ %1', [obj('OBJ', 'goto')], C.motion),
  stmt('wt_glide_xyz', 'เลื่อนไป x: %1 y: %2 z: %3 ใน %4 วินาที', [num('X'), num('Y'), num('Z'), num('S')], C.motion),
  stmt('wt_glide_xy', 'เลื่อนไป x: %1 y: %2 ใน %3 วินาที', [num('X'), num('Y'), num('S')], C.motion),
  stmt('wt_change_axis', 'เปลี่ยน %1 ทีละ %2', [dd('AXIS', [['x', 'x'], ['y', 'y'], ['z', 'z']]), num('N')], C.motion),
  stmt('wt_set_axis', 'ตั้ง %1 เป็น %2', [dd('AXIS', [['x', 'x'], ['y', 'y'], ['z', 'z']]), num('N')], C.motion),
  stmt('wt_point_dir', 'หันไปทิศ %1', [num('N')], C.motion),
  stmt('wt_point_towards', 'หันไปทาง %1', [obj('OBJ', 'point')], C.motion),
  stmt('wt_spin', 'หมุนรอบแกน %1 %2 องศา', [dd('AXIS', [['y (ซ้าย-ขวา)', 'y'], ['x (ก้ม-เงย)', 'x'], ['z (เอียง)', 'z']]), num('N')], C.motion),
  stmt('wt_bounce', 'ถ้าชนขอบ ให้เด้งกลับ', [], C.motion),
  rep('wt_pos', 'ตำแหน่ง %1', [dd('AXIS', [['x', 'x'], ['y', 'y'], ['z', 'z']])], C.motion, 'Number'),
  rep('wt_direction', 'ทิศทาง', [], C.motion, 'Number'),

  // ===== รูปลักษณ์
  stmt('wt_say', 'พูด %1', [num('TEXT')], C.looks),
  stmt('wt_say_for', 'พูด %1 เป็นเวลา %2 วินาที', [num('TEXT'), num('S')], C.looks),
  stmt('wt_show', 'แสดง', [], C.looks),
  stmt('wt_hide', 'ซ่อน', [], C.looks),
  stmt('wt_set_color', 'ตั้งสีเป็น %1', [dd('COLOR', COLOR_OPTS)], C.looks),
  stmt('wt_set_color_hex', 'ตั้งสีเป็นรหัส %1', [num('C')], C.looks),
  stmt('wt_set_size', 'ตั้งขนาดเป็น %1 %%', [num('N')], C.looks),
  stmt('wt_change_size', 'เปลี่ยนขนาดทีละ %1', [num('N')], C.looks),
  stmt('wt_set_transparency', 'ตั้งความโปร่งใสเป็น %1 %%', [num('N')], C.looks),
  stmt('wt_set_emoji', 'เปลี่ยนอีโมจิเป็น %1', [num('E')], C.looks),
  stmt('wt_set_text', 'ตั้งข้อความเป็น %1', [num('T')], C.looks),
  stmt('wt_sky', 'ตั้งสีท้องฟ้า/พื้นหลังเป็น %1', [dd('COLOR', [['ฟ้าใส', '#87ceeb'], ['กลางคืน', '#0b1026'], ['ส้มเย็น', '#ffb07a'], ['ขาว', '#ffffff'], ['ดำ', '#000000'], ['เขียวอ่อน', '#d8f5c8'], ['ม่วงเข้ม', '#1d1b38']])], C.looks),
  rep('wt_size_r', 'ขนาด', [], C.looks, 'Number'),
  stmt('wt_set_asset', 'เปลี่ยนรูป/โมเดลเป็น %1', [obj('A', 'asset')], C.looks),
  stmt('wt_next_asset', 'รูป/โมเดลถัดไป', [], C.looks),
  stmt('wt_anim_play', 'เล่นแอนิเมชัน %1 %2', [obj('CLIP', 'clip'), dd('LOOP', [['วนซ้ำ', 'loop'], ['ครั้งเดียว', 'once']])], C.looks),
  stmt('wt_anim_stop', 'หยุดแอนิเมชัน', [], C.looks),
  rep('wt_asset_name', 'ชื่อรูป/โมเดล', [], C.looks, 'String'),

  // ===== เสียง
  stmt('wt_sfx', 'เล่นเสียง %1', [dd('SFX', SFX)], C.sound),
  stmt('wt_note', 'เล่นโน้ต %1 เป็นเวลา %2 วินาที', [num('N'), num('S')], C.sound),

  // ===== ควบคุม
  stmt('wt_wait', 'รอ %1 วินาที', [num('S')], C.control),
  cblock('wt_repeat', 'ทำซ้ำ %1 ครั้ง', [num('N')], C.control),
  cblock('wt_forever', 'ทำซ้ำตลอดไป', [], C.control, true),
  cblock('wt_if', 'ถ้า %1 แล้ว', [{ type: 'input_value', name: 'COND', check: 'Boolean' }], C.control),
  { type: 'wt_if_else', message0: 'ถ้า %1 แล้ว', args0: [{ type: 'input_value', name: 'COND', check: 'Boolean' }],
    message1: '%1', args1: [{ type: 'input_statement', name: 'DO' }], message2: 'มิฉะนั้น', message3: '%1',
    args3: [{ type: 'input_statement', name: 'ELSE' }], previousStatement: null, nextStatement: null, colour: C.control, inputsInline: true },
  stmt('wt_wait_until', 'รอจนกว่า %1', [{ type: 'input_value', name: 'COND', check: 'Boolean' }], C.control),
  cblock('wt_repeat_until', 'ทำซ้ำจนกว่า %1', [{ type: 'input_value', name: 'COND', check: 'Boolean' }], C.control),
  { ...stmt('wt_stop', 'หยุด %1', [dd('WHAT', [['ทั้งหมด', 'all'], ['สคริปต์นี้', 'this'], ['สคริปต์อื่นของวัตถุนี้', 'other']])], C.control) },
  stmt('wt_clone', 'สร้างโคลนของ %1', [obj('OBJ', 'clone')], C.control),
  { ...stmt('wt_delete_clone', 'ลบโคลนนี้', [], C.control), nextStatement: undefined },
  hat('wt_when_clone', 'เมื่อฉันเริ่มเป็นโคลน', [], C.control),

  // ===== ตรวจจับ
  rep('wt_touching', 'แตะ %1 ?', [obj('OBJ', 'touch')], C.sensing, 'Boolean'),
  rep('wt_key', 'กดปุ่ม %1 อยู่?', [dd('KEY', KEYS)], C.sensing, 'Boolean'),
  rep('wt_mouse_down', 'เมาส์ถูกกด?', [], C.sensing, 'Boolean'),
  rep('wt_mouse_xy', 'เมาส์ %1', [dd('AXIS', [['x', 'x'], ['y', 'y']])], C.sensing, 'Number'),
  rep('wt_distance', 'ระยะห่างถึง %1', [obj('OBJ', 'point')], C.sensing, 'Number'),
  rep('wt_prop_of', '%1 ของ %2', [dd('PROP', [['ตำแหน่ง x', 'x'], ['ตำแหน่ง y', 'y'], ['ตำแหน่ง z', 'z'], ['ทิศทาง', 'dir'], ['ขนาด', 'size'], ['ชื่อ', 'name']]), obj('OBJ', 'prop')], C.sensing, null),
  rep('wt_timer', 'ตัวจับเวลา', [], C.sensing, 'Number'),
  stmt('wt_reset_timer', 'รีเซ็ตตัวจับเวลา', [], C.sensing),
  rep('wt_on_ground', 'ยืนอยู่บนพื้น?', [], C.sensing, 'Boolean'),
  rep('wt_is_clone', 'เป็นโคลน?', [], C.sensing, 'Boolean'),

  // ===== ตัวดำเนินการ
  rep('wt_arith', '%1 %2 %3', [num('A'), dd('OP', [['+', '+'], ['-', '-'], ['×', '*'], ['÷', '/'], ['เศษ', '%']]), num('B')], C.operators, 'Number'),
  rep('wt_random', 'สุ่มจาก %1 ถึง %2', [num('A'), num('B')], C.operators, 'Number'),
  rep('wt_compare', '%1 %2 %3', [num('A'), dd('OP', [['>', '>'], ['<', '<'], ['=', '=='], ['≠', '!='], ['≥', '>='], ['≤', '<=']]), num('B')], C.operators, 'Boolean'),
  rep('wt_and', '%1 และ %2', [{ type: 'input_value', name: 'A', check: 'Boolean' }, { type: 'input_value', name: 'B', check: 'Boolean' }], C.operators, 'Boolean'),
  rep('wt_or', '%1 หรือ %2', [{ type: 'input_value', name: 'A', check: 'Boolean' }, { type: 'input_value', name: 'B', check: 'Boolean' }], C.operators, 'Boolean'),
  rep('wt_not', 'ไม่ %1', [{ type: 'input_value', name: 'A', check: 'Boolean' }], C.operators, 'Boolean'),
  rep('wt_join', 'ต่อ %1 กับ %2', [num('A'), num('B')], C.operators, 'String'),
  rep('wt_mathop', '%1 ของ %2', [dd('OP', [['ค่าสัมบูรณ์', 'abs'], ['ปัดเศษ', 'round'], ['ปัดลง', 'floor'], ['ปัดขึ้น', 'ceil'], ['รากที่สอง', 'sqrt'], ['sin', 'sin'], ['cos', 'cos']]), num('A')], C.operators, 'Number'),

  // ===== ตัวแปร (เพิ่มจากของ Blockly)
  stmt('wt_show_var', 'แสดงตัวแปร %1 บนจอ', [{ type: 'field_variable', name: 'VAR', variable: 'คะแนน' }], C.variables),
  stmt('wt_hide_var', 'ซ่อนตัวแปร %1', [{ type: 'field_variable', name: 'VAR', variable: 'คะแนน' }], C.variables),

  // ===== ฟิสิกส์ (3D)
  stmt('wt_control', 'ควบคุมด้วยคีย์บอร์ด ความเร็ว %1 กระโดดแรง %2', [num('SPEED'), num('JUMP')], C.physics),
  stmt('wt_control2d', 'ควบคุมด้วยลูกศร ความเร็ว %1', [num('SPEED')], C.physics),
  stmt('wt_jump', 'กระโดด แรง %1', [num('N')], C.physics),
  stmt('wt_velocity', 'ตั้งความเร็ว x: %1 y: %2 z: %3', [num('X'), num('Y'), num('Z')], C.physics),
  stmt('wt_push', 'ผลักไปข้างหน้า แรง %1', [num('N')], C.physics),
  stmt('wt_anchored', 'ตั้งให้ %1', [dd('V', [['ยึดอยู่กับที่', 'true'], ['ตกได้ (มีแรงโน้มถ่วง)', 'false']])], C.physics),
  stmt('wt_gravity', 'ตั้งแรงโน้มถ่วงเป็น %1', [num('N')], C.physics),

  // ===== กล้อง (3D)
  stmt('wt_cam_follow', 'ให้กล้องติดตามฉัน', [], C.camera),
  stmt('wt_cam_first', 'กล้องมุมมองบุคคลที่หนึ่ง', [], C.camera),
  stmt('wt_cam_free', 'ปล่อยกล้องอิสระ', [], C.camera),
  stmt('wt_cam_at', 'ตั้งกล้องที่ x: %1 y: %2 z: %3', [num('X'), num('Y'), num('Z')], C.camera),
];

export function defineBlocks() {
  for (const d of DEFS) {
    if (d.hat === 'cap') {
      delete d.hat;
    }
  }
  Blockly.common.defineBlocksWithJsonArray(DEFS);
  // หมวกบล็อกให้โค้งแบบ Scratch
  for (const t of ['wt_when_flag', 'wt_when_key', 'wt_when_clicked', 'wt_when_touch', 'wt_when_receive', 'wt_when_cond', 'wt_when_clone']) {
    const b = Blockly.Blocks[t];
    const oldInit = b.init;
    b.init = function () {
      oldInit.call(this);
      this.hat = 'cap';
    };
  }
  defineGenerators();
}

// ================================================================ generators
export const HAT_TYPES = ['wt_when_flag', 'wt_when_key', 'wt_when_clicked', 'wt_when_touch', 'wt_when_receive', 'wt_when_cond', 'wt_when_clone'];

let loopId = 0;
let varNames = {};
export function setVarNames(m) {
  varNames = m || {};
}
function v(b, name, def = '0') {
  return JS.valueToCode(b, name, Order.NONE) || def;
}
function q(s) {
  return JSON.stringify(s);
}

function defineGenerators() {
  const G = JS.forBlock;
  const S = (type, fn) => { G[type] = fn; };
  const V = (type, fn) => { G[type] = (b) => [fn(b), Order.ATOMIC]; };

  // shadow พื้นฐาน
  S('math_number', b => [String(Number(b.getFieldValue('NUM')) || 0), Order.ATOMIC]);
  S('text', b => [q(b.getFieldValue('TEXT')), Order.ATOMIC]);

  for (const h of HAT_TYPES) S(h, () => '');

  S('wt_broadcast', b => `R.broadcast(${q(b.getFieldValue('MSG'))});\n`);
  S('wt_broadcast_wait', b => `await R.broadcastWait(T, ${q(b.getFieldValue('MSG'))});\n`);

  S('wt_move', b => `R.move(me, ${v(b, 'N')});\n`);
  S('wt_turn_right', b => `R.turn(me, -(${v(b, 'N')}));\n`);
  S('wt_turn_left', b => `R.turn(me, ${v(b, 'N')});\n`);
  S('wt_goto_xyz', b => `R.setPos(me, ${v(b, 'X')}, ${v(b, 'Y')}, ${v(b, 'Z')});\n`);
  S('wt_goto_xy', b => `R.setPos(me, ${v(b, 'X')}, ${v(b, 'Y')}, null);\n`);
  S('wt_goto_obj', b => `R.gotoObj(me, ${q(b.getFieldValue('OBJ'))});\n`);
  S('wt_glide_xyz', b => `await R.glide(T, me, ${v(b, 'X')}, ${v(b, 'Y')}, ${v(b, 'Z')}, ${v(b, 'S')});\n`);
  S('wt_glide_xy', b => `await R.glide(T, me, ${v(b, 'X')}, ${v(b, 'Y')}, null, ${v(b, 'S')});\n`);
  S('wt_change_axis', b => `R.changeAxis(me, ${q(b.getFieldValue('AXIS'))}, ${v(b, 'N')});\n`);
  S('wt_set_axis', b => `R.setAxis(me, ${q(b.getFieldValue('AXIS'))}, ${v(b, 'N')});\n`);
  S('wt_point_dir', b => `R.setDir(me, ${v(b, 'N')});\n`);
  S('wt_point_towards', b => `R.pointTowards(me, ${q(b.getFieldValue('OBJ'))});\n`);
  S('wt_spin', b => `R.spin(me, ${q(b.getFieldValue('AXIS'))}, ${v(b, 'N')});\n`);
  S('wt_bounce', () => `R.bounce(me);\n`);
  V('wt_pos', b => `R.getAxis(me, ${q(b.getFieldValue('AXIS'))})`);
  V('wt_direction', () => `R.getDir(me)`);

  S('wt_say', b => `R.say(me, ${v(b, 'TEXT', '""')});\n`);
  S('wt_say_for', b => `await R.sayFor(T, me, ${v(b, 'TEXT', '""')}, ${v(b, 'S')});\n`);
  S('wt_show', () => `R.setVisible(me, true);\n`);
  S('wt_hide', () => `R.setVisible(me, false);\n`);
  S('wt_set_color', b => `R.setColor(me, ${q(b.getFieldValue('COLOR'))});\n`);
  S('wt_set_color_hex', b => `R.setColor(me, ${v(b, 'C', '"#ffffff"')});\n`);
  S('wt_set_size', b => `R.setSize(me, ${v(b, 'N')});\n`);
  S('wt_change_size', b => `R.setSize(me, me.scalePct + (${v(b, 'N')}));\n`);
  S('wt_set_transparency', b => `R.setTransparency(me, ${v(b, 'N')});\n`);
  S('wt_set_emoji', b => `R.setEmoji(me, ${v(b, 'E', '"😀"')});\n`);
  S('wt_set_text', b => `R.setText(me, ${v(b, 'T', '""')});\n`);
  S('wt_sky', b => `R.setSky(${q(b.getFieldValue('COLOR'))});\n`);
  V('wt_size_r', () => `me.scalePct`);
  S('wt_set_asset', b => `R.setAsset(me, ${q(b.getFieldValue('A'))});\n`);
  S('wt_next_asset', () => `R.nextAsset(me);\n`);
  S('wt_anim_play', b => `R.playAnim(me, ${q(b.getFieldValue('CLIP'))}, ${q(b.getFieldValue('LOOP'))});\n`);
  S('wt_anim_stop', () => `R.stopAnim(me);\n`);
  V('wt_asset_name', () => `R.assetName(me)`);

  S('wt_sfx', b => `R.sfx(${q(b.getFieldValue('SFX'))});\n`);
  S('wt_note', b => `await R.note(T, ${v(b, 'N')}, ${v(b, 'S')});\n`);

  S('wt_wait', b => `await T.wait(${v(b, 'S')});\n`);
  S('wt_repeat', b => {
    const i = '_i' + (loopId++), n = '_n' + (loopId++);
    return `for (let ${i} = 0, ${n} = Math.round(R.num(${v(b, 'N')})); ${i} < ${n}; ${i}++) {\n${JS.statementToCode(b, 'DO')}  await T.tick();\n}\n`;
  });
  S('wt_forever', b => `while (true) {\n${JS.statementToCode(b, 'DO')}  await T.tick();\n}\n`);
  S('wt_if', b => `if (R.truthy(${v(b, 'COND', 'false')})) {\n${JS.statementToCode(b, 'DO')}}\n`);
  S('wt_if_else', b => `if (R.truthy(${v(b, 'COND', 'false')})) {\n${JS.statementToCode(b, 'DO')}} else {\n${JS.statementToCode(b, 'ELSE')}}\n`);
  S('wt_wait_until', b => `while (!R.truthy(${v(b, 'COND', 'false')})) await T.tick();\n`);
  S('wt_repeat_until', b => `while (!R.truthy(${v(b, 'COND', 'false')})) {\n${JS.statementToCode(b, 'DO')}  await T.tick();\n}\n`);
  S('wt_stop', b => {
    const w = b.getFieldValue('WHAT');
    if (w === 'all') return `R.stopAll(); throw R.STOP;\n`;
    if (w === 'this') return `throw R.STOP;\n`;
    return `R.stopOthers(me, T);\n`;
  });
  S('wt_clone', b => `R.clone(me, ${q(b.getFieldValue('OBJ'))});\n`);
  S('wt_delete_clone', () => `R.deleteClone(me);\n`);

  V('wt_touching', b => `R.touching(me, ${q(b.getFieldValue('OBJ'))})`);
  V('wt_key', b => `R.key(${q(b.getFieldValue('KEY'))})`);
  V('wt_mouse_down', () => `R.mouse.down`);
  V('wt_mouse_xy', b => `R.mouse.${b.getFieldValue('AXIS')}`);
  V('wt_distance', b => `R.distance(me, ${q(b.getFieldValue('OBJ'))})`);
  V('wt_prop_of', b => `R.propOf(me, ${q(b.getFieldValue('PROP'))}, ${q(b.getFieldValue('OBJ'))})`);
  V('wt_timer', () => `R.timer()`);
  S('wt_reset_timer', () => `R.resetTimer();\n`);
  V('wt_on_ground', () => `R.onGround(me)`);
  V('wt_is_clone', () => `me.isClone`);

  V('wt_arith', b => {
    const op = b.getFieldValue('OP');
    const A = v(b, 'A'), B = v(b, 'B');
    if (op === '+') return `R.add(${A}, ${B})`;
    if (op === '%') return `R.mod(${A}, ${B})`;
    return `(R.num(${A}) ${op} R.num(${B}))`;
  });
  V('wt_random', b => `R.random(${v(b, 'A')}, ${v(b, 'B')})`);
  V('wt_compare', b => `R.cmp(${v(b, 'A')}, ${q(b.getFieldValue('OP'))}, ${v(b, 'B')})`);
  V('wt_and', b => `(R.truthy(${v(b, 'A', 'false')}) && R.truthy(${v(b, 'B', 'false')}))`);
  V('wt_or', b => `(R.truthy(${v(b, 'A', 'false')}) || R.truthy(${v(b, 'B', 'false')}))`);
  V('wt_not', b => `(!R.truthy(${v(b, 'A', 'false')}))`);
  V('wt_join', b => `(R.str(${v(b, 'A', '""')}) + R.str(${v(b, 'B', '""')}))`);
  V('wt_mathop', b => `R.mathop(${q(b.getFieldValue('OP'))}, ${v(b, 'A')})`);

  const varName = (b) => {
    const id = b.getFieldValue('VAR');
    if (varNames[id]) return varNames[id];
    const vm = b.workspace.getVariableMap().getVariableById(id);
    return vm ? vm.getName() : b.getField('VAR').getText();
  };
  S('variables_set', b => `R.setVar(${q(varName(b))}, ${v(b, 'VALUE')});\n`);
  V('variables_get', b => `R.getVar(${q(varName(b))})`);
  S('math_change', b => `R.changeVar(${q(varName(b))}, ${v(b, 'DELTA')});\n`);
  S('wt_show_var', b => `R.showVar(${q(varName(b))}, true);\n`);
  S('wt_hide_var', b => `R.showVar(${q(varName(b))}, false);\n`);

  S('wt_control', b => `R.control(me, ${v(b, 'SPEED')}, ${v(b, 'JUMP')});\n`);
  S('wt_control2d', b => `R.control(me, ${v(b, 'SPEED')}, 0);\n`);
  S('wt_jump', b => `R.jump(me, ${v(b, 'N')});\n`);
  S('wt_velocity', b => `R.setVelocity(me, ${v(b, 'X')}, ${v(b, 'Y')}, ${v(b, 'Z')});\n`);
  S('wt_push', b => `R.push(me, ${v(b, 'N')});\n`);
  S('wt_anchored', b => `R.setAnchored(me, ${b.getFieldValue('V')});\n`);
  S('wt_gravity', b => `R.setGravity(${v(b, 'N')});\n`);

  S('wt_cam_follow', () => `R.camFollow(me, 'third');\n`);
  S('wt_cam_first', () => `R.camFollow(me, 'first');\n`);
  S('wt_cam_free', () => `R.camFollow(null);\n`);
  S('wt_cam_at', b => `R.camAt(${v(b, 'X')}, ${v(b, 'Y')}, ${v(b, 'Z')});\n`);
}

// แปลงบล็อกของวัตถุหนึ่งเป็นรายการสคริปต์ [{kind, arg, fn}]
// บล็อก → โค้ด JS (เป็นข้อความ) ต่อหนึ่งสคริปต์
export function compileObjectCode(blocksJson) {
  const out = [];
  if (!blocksJson) return out;
  const ws = new Blockly.Workspace();
  try {
    Blockly.serialization.workspaces.load(blocksJson, ws);
    JS.init(ws);
    for (const top of ws.getTopBlocks(true)) {
      if (!HAT_TYPES.includes(top.type)) continue;
      const next = top.getNextBlock();
      let body = next ? JS.blockToCode(next) : '';
      if (Array.isArray(body)) body = body[0];
      const it = { kind: top.type, arg: null, cond: null, body, blockId: top.id };
      if (top.type === 'wt_when_key') it.arg = top.getFieldValue('KEY');
      if (top.type === 'wt_when_touch') it.arg = top.getFieldValue('OBJ');
      if (top.type === 'wt_when_receive') it.arg = (top.getFieldValue('MSG') || '').trim().toLowerCase();
      if (top.type === 'wt_when_cond') it.cond = JS.valueToCode(top, 'COND', Order.NONE) || 'false';
      out.push(it);
    }
  } finally {
    ws.dispose();
  }
  return out;
}

export function compileObject(blocksJson) {
  return materialize(compileObjectCode(blocksJson));
}

// ================================================================ toolbox
const sh = (v) => ({ shadow: { type: 'math_number', fields: { NUM: v } } });
const st = (v) => ({ shadow: { type: 'text', fields: { TEXT: v } } });
const blk = (type, inputs) => ({ kind: 'block', type, ...(inputs ? { inputs } : {}) });

export function buildToolbox(mode) {
  const is3 = mode !== '2d';
  const step = is3 ? 0.5 : 10;
  const cats = [
    { kind: 'category', name: 'เหตุการณ์', colour: C.events, contents: [
      blk('wt_when_flag'), blk('wt_when_key'), blk('wt_when_clicked'), blk('wt_when_touch'),
      blk('wt_when_receive'), blk('wt_when_cond'), blk('wt_broadcast'), blk('wt_broadcast_wait'),
    ] },
    { kind: 'category', name: 'เคลื่อนที่', colour: C.motion, contents: [
      blk('wt_move', { N: sh(step) }), blk('wt_turn_right', { N: sh(15) }), blk('wt_turn_left', { N: sh(15) }),
      is3 ? blk('wt_goto_xyz', { X: sh(0), Y: sh(5), Z: sh(0) }) : blk('wt_goto_xy', { X: sh(0), Y: sh(0) }),
      blk('wt_goto_obj'),
      is3 ? blk('wt_glide_xyz', { X: sh(0), Y: sh(5), Z: sh(0), S: sh(1) }) : blk('wt_glide_xy', { X: sh(0), Y: sh(0), S: sh(1) }),
      blk('wt_change_axis', { N: sh(step) }), blk('wt_set_axis', { N: sh(0) }),
      blk('wt_point_dir', { N: sh(90) }), blk('wt_point_towards'),
      ...(is3 ? [blk('wt_spin', { N: sh(5) })] : [blk('wt_bounce')]),
      blk('wt_pos'), blk('wt_direction'),
    ] },
    { kind: 'category', name: 'รูปลักษณ์', colour: C.looks, contents: [
      blk('wt_say_for', { TEXT: st('สวัสดี!'), S: sh(2) }), blk('wt_say', { TEXT: st('สวัสดี!') }),
      blk('wt_show'), blk('wt_hide'), blk('wt_set_color'), blk('wt_set_color_hex', { C: st('#ff8800') }),
      blk('wt_set_size', { N: sh(100) }), blk('wt_change_size', { N: sh(10) }),
      blk('wt_set_transparency', { N: sh(50) }), blk('wt_set_emoji', { E: st('😎') }), blk('wt_set_text', { T: st('คะแนน') }),
      blk('wt_sky'), blk('wt_size_r'),
      { kind: 'label', text: '🖼️ รูป / 📦 โมเดลที่นำเข้า' },
      blk('wt_set_asset'), blk('wt_next_asset'), blk('wt_asset_name'),
      ...(is3 ? [blk('wt_anim_play'), blk('wt_anim_stop')] : []),
    ] },
    { kind: 'category', name: 'เสียง', colour: C.sound, contents: [
      blk('wt_sfx'), blk('wt_note', { N: sh(60), S: sh(0.25) }),
    ] },
    { kind: 'category', name: 'ควบคุม', colour: C.control, contents: [
      blk('wt_wait', { S: sh(1) }), blk('wt_repeat', { N: sh(10) }), blk('wt_forever'),
      blk('wt_if'), blk('wt_if_else'), blk('wt_wait_until'), blk('wt_repeat_until'), blk('wt_stop'),
      { kind: 'sep', gap: 30 },
      blk('wt_when_clone'), blk('wt_clone'), blk('wt_delete_clone'),
    ] },
    { kind: 'category', name: 'ตรวจจับ', colour: C.sensing, contents: [
      blk('wt_touching'), blk('wt_key'), blk('wt_distance'), blk('wt_prop_of'),
      ...(is3 ? [blk('wt_on_ground')] : [blk('wt_mouse_down'), blk('wt_mouse_xy')]),
      blk('wt_timer'), blk('wt_reset_timer'), blk('wt_is_clone'),
    ] },
    { kind: 'category', name: 'ตัวดำเนินการ', colour: C.operators, contents: [
      blk('wt_arith', { A: sh(''), B: sh('') }), blk('wt_random', { A: sh(1), B: sh(10) }),
      blk('wt_compare', { A: sh(''), B: sh(50) }), blk('wt_and'), blk('wt_or'), blk('wt_not'),
      blk('wt_join', { A: st('คะแนน '), B: st('10') }), blk('wt_mathop', { A: sh(9) }),
    ] },
    { kind: 'category', name: 'ตัวแปร', colour: C.variables, custom: 'WT_VARIABLES' },
  ];
  if (is3) {
    cats.push({ kind: 'category', name: 'ฟิสิกส์', colour: C.physics, contents: [
      blk('wt_control', { SPEED: sh(12), JUMP: sh(22) }), blk('wt_jump', { N: sh(20) }),
      blk('wt_velocity', { X: sh(0), Y: sh(10), Z: sh(0) }), blk('wt_push', { N: sh(15) }),
      blk('wt_anchored'), blk('wt_gravity', { N: sh(-50) }),
    ] });
    cats.push({ kind: 'category', name: 'กล้อง', colour: C.camera, contents: [
      blk('wt_cam_follow'), blk('wt_cam_first'), blk('wt_cam_free'), blk('wt_cam_at', { X: sh(0), Y: sh(15), Z: sh(25) }),
    ] });
  } else {
    cats.push({ kind: 'category', name: 'ควบคุมตัวละคร', colour: C.physics, contents: [
      blk('wt_control2d', { SPEED: sh(6) }),
    ] });
  }
  return { kind: 'categoryToolbox', contents: cats };
}

// หมวดตัวแปรแบบ Scratch: ปุ่มสร้างตัวแปร + บล็อก
export function variablesFlyout(ws) {
  const out = [{ kind: 'button', text: '➕ สร้างตัวแปร', callbackKey: 'WT_CREATE_VAR' }];
  const vars = ws.getVariableMap().getAllVariables();
  if (vars.length) {
    for (const vv of vars) out.push({ kind: 'block', type: 'variables_get', fields: { VAR: { id: vv.getId() } } });
    const first = { id: vars[0].getId() };
    out.push({ kind: 'block', type: 'variables_set', fields: { VAR: first }, inputs: { VALUE: sh(0) } });
    out.push({ kind: 'block', type: 'math_change', fields: { VAR: first }, inputs: { DELTA: sh(1) } });
    out.push({ kind: 'block', type: 'wt_show_var', fields: { VAR: first } });
    out.push({ kind: 'block', type: 'wt_hide_var', fields: { VAR: first } });
  }
  return out;
}
