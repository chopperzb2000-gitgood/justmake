// แม่แบบโปรเจกต์ (+ ใหม่)
import { makeObjectData } from './objects.js';

let n = 0;
const bid = () => 'b' + (n++).toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- ตัวช่วยสร้างบล็อก
function B(type, fields, inputs) {
  const b = { type, id: bid() };
  if (fields) b.fields = fields;
  if (inputs) b.inputs = inputs;
  return b;
}
const N = v => ({ shadow: { type: 'math_number', id: bid(), fields: { NUM: v } } });
const T = v => ({ shadow: { type: 'text', id: bid(), fields: { TEXT: v } } });
const BL = b => ({ block: b });
function chain(...blocks) {
  blocks = blocks.flat().filter(Boolean);
  for (let i = 0; i < blocks.length - 1; i++) blocks[i].next = { block: blocks[i + 1] };
  return blocks[0];
}
const DO = (...b) => ({ block: chain(...b) });
function script(x, y, hat, ...body) {
  hat.x = x;
  hat.y = y;
  if (body.length) hat.next = { block: chain(...body) };
  return hat;
}
function ws(vars, ...scripts) {
  return { blocks: { languageVersion: 0, blocks: scripts }, variables: vars.map(v => ({ name: v.name, id: v.id })) };
}

// บล็อกที่ใช้บ่อย
const whenFlag = () => B('wt_when_flag');
const whenTouch = id => B('wt_when_touch', { OBJ: id });
const whenRecv = m => B('wt_when_receive', { MSG: m });
const forever = (...b) => B('wt_forever', null, { DO: DO(...b) });
const ifThen = (cond, ...b) => B('wt_if', null, { COND: BL(cond), DO: DO(...b) });
const cmp = (a, op, b) => B('wt_compare', { OP: op }, { A: a, B: b });
const say = (t, s) => B('wt_say_for', null, { TEXT: T(t), S: N(s) });
const varGet = v => B('variables_get', { VAR: { id: v.id } });
const setVar = (v, x) => B('variables_set', { VAR: { id: v.id } }, { VALUE: N(x) });
const changeVar = (v, x) => B('math_change', { VAR: { id: v.id } }, { DELTA: N(x) });
const showVar = v => B('wt_show_var', { VAR: { id: v.id } });
const posR = a => ({ shadow: { type: 'math_number', id: bid(), fields: { NUM: 0 } }, block: B('wt_pos', { AXIS: a }) });

function base(mode, name) {
  return {
    format: 'wt-studio', version: 2, name, mode,
    stage: { id: 'stage', name: 'ฉาก', sky: mode === '2d' ? '#ffffff' : '#87ceeb', gravity: -50, blocks: null },
    objects: [], variables: [],
  };
}

function obj(type, mode, name, props) {
  const o = makeObjectData(type, mode, name);
  return Object.assign(o, props || {});
}

// ================================================================ 3D ว่าง
function blank3d() {
  const p = base('3d', 'โปรเจกต์ 3D ใหม่');
  const plate = obj('part', '3d', 'พื้น', { pos: [0, -0.5, 0], size: [120, 1, 120], color: '#6cbf5b' });
  const player = obj('human', '3d', 'ผู้เล่น', { pos: [0, 1.3, 0] });
  player.blocks = ws([], script(20, 20, whenFlag(),
    B('wt_control', null, { SPEED: N(12), JUMP: N(22) }),
    B('wt_cam_follow')));
  p.objects.push(plate, player);
  return p;
}

// ================================================================ 3D Obby
function obby3d() {
  const p = base('3d', 'Obby กระโดดข้ามลาวา');
  const score = { name: 'เหรียญ', id: 'v_coins' };
  p.variables = [score];
  const start = obj('part', '3d', 'จุดเริ่ม', { pos: [0, -0.5, 0], size: [16, 1, 16], color: '#6cbf5b' });
  const lava = obj('part', '3d', 'ลาวา', { pos: [0, -6, 40], size: [60, 1, 90], color: '#ff4b1f', anchored: true });
  const player = obj('human', '3d', 'ผู้เล่น', { pos: [0, 1.3, 0] });
  const plats = [];
  const colors = ['#4c97ff', '#9966ff', '#ff77c8', '#ffd23f', '#3fae5a', '#ff9f1c'];
  const spots = [[0, 0, 12], [4, 1, 18], [-2, 2, 24], [3, 3, 30], [-3, 3.5, 37], [2, 4, 44], [0, 4.5, 51]];
  spots.forEach((s, i) => plats.push(obj('part', '3d', 'แท่น' + (i + 1), { pos: [s[0], s[1], s[2]], size: [4, 1, 4], color: colors[i % colors.length] })));
  const goal = obj('part', '3d', 'เส้นชัย', { pos: [0, 4.5, 60], size: [12, 1, 10], color: '#ffffff' });
  const flag = obj('flag', '3d', 'ธงเส้นชัย', { pos: [0, 7, 62] });
  const coins = [1, 3, 5].map((i, k) => obj('coin', '3d', 'เหรียญ' + (k + 1), { pos: [spots[i][0], spots[i][1] + 2, spots[i][2]] }));
  const sign = obj('text', '3d', 'ป้าย', { pos: [7, 4, 8], size: [4, 1.4, 0.1], text: 'ไปให้ถึงธง! 🏁', color: '#ffffff' });

  player.blocks = ws([score],
    script(20, 20, whenFlag(),
      setVar(score, 0), showVar(score),
      B('wt_control', null, { SPEED: N(12), JUMP: N(24) }),
      B('wt_cam_follow'),
      forever(ifThen(cmp(posR('y'), '<', N(-4)),
        B('wt_sfx', { SFX: 'lose' }),
        B('wt_goto_xyz', null, { X: N(0), Y: N(3), Z: N(0) })))),
    script(20, 330, whenTouch(flag.id),
      B('wt_sfx', { SFX: 'win' }),
      B('wt_say_for', null, { TEXT: T('ชนะแล้ว! 🎉'), S: N(3) })));
  lava.blocks = ws([], script(20, 20, whenFlag(),
    forever(B('wt_set_transparency', null, { N: N(0) }), B('wt_wait', null, { S: N(0.4) }),
      B('wt_set_transparency', null, { N: N(25) }), B('wt_wait', null, { S: N(0.4) }))));
  for (const c of coins) {
    c.blocks = ws([score],
      script(20, 20, whenFlag(), B('wt_show'), forever(B('wt_spin', { AXIS: 'y' }, { N: N(4) }))),
      script(20, 200, whenTouch(player.id), B('wt_sfx', { SFX: 'coin' }), changeVar(score, 1), B('wt_hide')));
  }
  // แท่นที่ 4 เลื่อนไปมา
  plats[3].blocks = ws([], script(20, 20, whenFlag(), forever(
    B('wt_glide_xyz', null, { X: N(-4), Y: N(3), Z: N(30), S: N(1.5) }),
    B('wt_glide_xyz', null, { X: N(6), Y: N(3), Z: N(30), S: N(1.5) }))));
  p.objects.push(start, lava, ...plats, goal, flag, ...coins, sign, player);
  return p;
}

// ================================================================ 2D ว่าง
function blank2d() {
  const p = base('2d', 'โปรเจกต์ 2D ใหม่');
  const cat = obj('emoji', '2d', 'ตัวละคร', { emoji: '🐱', pos: [0, 0, 0] });
  cat.blocks = ws([], script(20, 20, whenFlag(),
    say('สวัสดี! ใช้ลูกศรบังคับฉันได้นะ', 2),
    B('wt_control2d', null, { SPEED: N(6) })));
  p.objects.push(cat);
  return p;
}

// ================================================================ 2D เก็บเหรียญหนีผี
function ghost2d() {
  const p = base('2d', 'เก็บเหรียญหนีผี');
  p.stage.sky = '#1d1b38';
  const score = { name: 'คะแนน', id: 'v_score' };
  p.variables = [score];
  const player = obj('emoji', '2d', 'ผู้เล่น', { emoji: '🧍', pos: [0, 0, 0] });
  const ghost = obj('emoji', '2d', 'ผี', { emoji: '👻', pos: [190, 130, 0], size: [44, 44, 1] });
  const coin = obj('emoji', '2d', 'เหรียญ', { emoji: '🪙', pos: [-150, -100, 0], size: [28, 28, 1] });
  const over = obj('text', '2d', 'ป้ายจบเกม', { text: 'โดนผีจับแล้ว!', color: '#ff5c7a', pos: [0, 0, 0], size: [200, 40, 1], visible: false });

  player.blocks = ws([score],
    script(20, 20, whenFlag(),
      B('wt_goto_xy', null, { X: N(0), Y: N(0) }), setVar(score, 0), showVar(score),
      B('wt_control2d', null, { SPEED: N(6) }),
      say('เก็บเหรียญ แต่อย่าให้ผีจับ!', 2)),
    script(20, 300, whenTouch(ghost.id), B('wt_sfx', { SFX: 'lose' }), B('wt_broadcast', { MSG: 'จบเกม' })));
  const dist = B('wt_arith', { OP: '+' }, { A: N(2), B: { shadow: { type: 'math_number', id: bid(), fields: { NUM: 0 } },
    block: B('wt_arith', { OP: '/' }, { A: { shadow: { type: 'math_number', id: bid(), fields: { NUM: 0 } }, block: varGet(score) }, B: N(5) }) } });
  ghost.blocks = ws([score], script(20, 20, whenFlag(),
    B('wt_goto_xy', null, { X: N(190), Y: N(130) }),
    B('wt_set_transparency', null, { N: N(60) }), B('wt_wait', null, { S: N(2) }), B('wt_set_transparency', null, { N: N(0) }),
    forever(B('wt_point_towards', { OBJ: player.id }), B('wt_move', null, { N: { shadow: N(2).shadow, block: dist } }))));
  coin.blocks = ws([score],
    script(20, 20, whenFlag(), B('wt_goto_obj', { OBJ: '_random' })),
    script(20, 160, whenTouch(player.id), B('wt_sfx', { SFX: 'coin' }), changeVar(score, 1), B('wt_goto_obj', { OBJ: '_random' })));
  over.blocks = ws([], script(20, 20, whenFlag(), B('wt_hide')),
    script(20, 140, whenRecv('จบเกม'), B('wt_show'), B('wt_stop', { WHAT: 'all' })));
  p.objects.push(coin, ghost, player, over);
  return p;
}

export const TEMPLATES = [
  { id: 'blank3d', mode: '3d', icon: '🧊', title: '3D ว่างเปล่า', desc: 'พื้น + ตัวละครที่เดินได้ เริ่มสร้างโลกของคุณเอง', make: blank3d },
  { id: 'obby3d', mode: '3d', icon: '🌋', title: '3D Obby', desc: 'กระโดดข้ามแท่นเหนือลาวา เก็บเหรียญ ไปให้ถึงธง', make: obby3d },
  { id: 'blank2d', mode: '2d', icon: '🖼️', title: '2D ว่างเปล่า', desc: 'เวทีแบบ Scratch 480×360 กับตัวละครหนึ่งตัว', make: blank2d },
  { id: 'ghost2d', mode: '2d', icon: '👻', title: '2D หนีผี', desc: 'เก็บเหรียญ หนีผีที่ไล่ตาม', make: ghost2d },
];
