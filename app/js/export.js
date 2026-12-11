// ส่งออกเกม: เว็บ (.html ไฟล์เดียว), Windows (.exe), Android (.apk), iPhone/iPad (ผ่านเว็บ)
const native = () => window.pywebview && window.pywebview.api;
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

const safeName = (s) => (s || 'เกมของฉัน').replace(/[\\/:*?"<>|]/g, '_').trim() || 'game';

// ---------------------------------------------------------------- ไอคอน
export async function makeIcon(project, assetId, size = 512) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const r = size * 0.22;
  g.beginPath();
  g.roundRect(0, 0, size, size, r);
  g.clip();
  const a = assetId && project.assets.find(x => x.id === assetId);
  if (a && a.kind === 'image') {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = a.data; });
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, size, size);
    const s = Math.max(size / img.width, size / img.height);
    g.drawImage(img, (size - img.width * s) / 2, (size - img.height * s) / 2, img.width * s, img.height * s);
  } else {
    const grd = g.createLinearGradient(0, 0, size, size);
    grd.addColorStop(0, '#9b7cff');
    grd.addColorStop(1, '#5a3ee0');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `${size * 0.5}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
    g.fillText(project.mode === '2d' ? '🎮' : '🕹️', size / 2, size * 0.46);
    g.fillStyle = '#fff';
    g.font = `800 ${size * 0.13}px "Leelawadee UI",Tahoma,sans-serif`;
    const name = (project.name || '').slice(0, 10);
    g.fillText(name, size / 2, size * 0.86);
  }
  return c.toDataURL('image/png');
}

// ---------------------------------------------------------------- เว็บไฟล์เดียว
async function fetchText(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error('โหลด ' + url + ' ไม่ได้');
  return r.text();
}

export async function buildWebHTML(studio, { iconData, nativeApp = false } = {}) {
  const game = studio.exportProject();
  const [tpl, css, js] = await Promise.all([fetchText('player.html'), fetchText('css/player.css'), fetchText('player.bundle.js')]);
  const esc = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
  const json = esc(JSON.stringify(game));
  const head = `<style>${css}</style>` + (iconData ? `\n<link rel="icon" href="${iconData}">\n<link rel="apple-touch-icon" href="${iconData}">` : '');
  const body = `<script>window.WT_GAME = ${json};${nativeApp ? 'window.WT_NATIVE_APP = true;' : ''}</script>\n<script>${esc(js)}</script>`;
  return tpl
    .replace(/<title>.*?<\/title>/, `<title>${(game.name || 'เกม').replace(/[<&]/g, '')}</title>`)
    .replace(/<!--WT:HEAD-->[\s\S]*?<!--\/WT:HEAD-->/, () => head)
    .replace(/<!--WT:BODY-->[\s\S]*?<!--\/WT:BODY-->/, () => body);
}

function download(name, text, type) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ชื่อแพ็กเกจ Android: ต้องเป็นภาษาอังกฤษ
export function packageName(project) {
  const ascii = (project.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  let hsh = 0;
  for (const ch of (project.name || 'game')) hsh = (hsh * 31 + ch.codePointAt(0)) >>> 0;
  const part = /^[a-z]/.test(ascii) ? ascii.slice(0, 20) : 'g' + hsh.toString(36);
  return 'com.justmake.' + part;
}

// ---------------------------------------------------------------- หน้าต่างส่งออก
export function showExport(studio) {
  const P = studio.project;
  if (!P) return;
  const nat = !!native();
  const name = safeName(P.name);
  const images = (P.assets || []).filter(a => a.kind === 'image');
  const iconSel = h('select', {}, h('option', { value: '' }, 'ไอคอนอัตโนมัติ'), ...images.map(a => h('option', { value: a.id }, '🖼️ ' + a.name)));
  const iconPrev = h('img', { class: 'ex-icon' });
  const refreshIcon = async () => { iconPrev.src = await makeIcon(P, iconSel.value, 128); };
  iconSel.onchange = refreshIcon;
  refreshIcon();
  const pkg = h('input', { type: 'text', value: P.exportPackage || packageName(P), spellcheck: 'false' });
  const orient = h('select', {},
    h('option', { value: 'sensorLandscape' }, 'แนวนอน'),
    h('option', { value: 'sensorPortrait' }, 'แนวตั้ง'),
    h('option', { value: 'unspecified' }, 'หมุนตามเครื่อง'));
  orient.value = P.exportOrientation || 'sensorLandscape';
  const status = h('div', { class: 'ex-status' });

  const busy = async (label, fn) => {
    status.textContent = '⏳ ' + label + '…';
    status.className = 'ex-status';
    content.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try {
      const msg = await fn();
      if (msg) { status.textContent = '✅ ' + msg; status.className = 'ex-status ok'; } else status.textContent = '';
    } catch (e) {
      console.error(e);
      status.textContent = '❌ ' + (e.message || e);
      status.className = 'ex-status err';
    } finally {
      content.querySelectorAll('button').forEach(b => { b.disabled = false; });
    }
  };
  const check = (res) => {
    if (!res) return null; // ผู้ใช้กดยกเลิก
    if (res.error) throw new Error(res.error);
    return res.path ? 'บันทึกแล้ว: ' + res.path : 'เสร็จแล้ว';
  };

  const exportWeb = () => busy('กำลังสร้างไฟล์เว็บ', async () => {
    const html = await buildWebHTML(studio, { iconData: await makeIcon(P, iconSel.value, 192) });
    if (nat) return check(await native().save_export(html, name + '.html', 'web'));
    download(name + '.html', html, 'text/html');
    return `ดาวน์โหลด ${name}.html แล้ว`;
  });
  const exportExe = () => busy('กำลังสร้าง .exe', async () => {
    const game = JSON.stringify(studio.exportProject());
    return check(await native().export_exe(game, name + '.exe'));
  });
  const exportApk = () => busy('กำลังสร้าง APK', async () => {
    const p = pkg.value.trim();
    if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(p)) throw new Error('ชื่อแพ็กเกจต้องเป็นภาษาอังกฤษตัวเล็ก เช่น com.justmake.mygame');
    P.exportPackage = p;
    P.exportOrientation = orient.value;
    const icon = await makeIcon(P, iconSel.value, 192);
    const html = await buildWebHTML(studio, { iconData: null, nativeApp: true });
    return check(await native().export_apk(html, { name: P.name || 'เกม', package: p, orientation: orient.value, icon }, name + '.apk'));
  });

  const card = (icon, title, desc, btn, onclick, enabled = true, extra = null) => h('div', { class: 'ex-card' + (enabled ? '' : ' off') },
    h('div', { class: 'ex-big' }, icon),
    h('div', { class: 'ex-body' }, h('div', { class: 'ex-title' }, title), h('div', { class: 'ex-desc' }, desc), extra),
    btn ? h('button', { class: 'btn primary', onclick, disabled: !enabled }, btn) : null);

  const needNative = () => nat ? null : h('div', { class: 'ex-note' }, 'ต้องใช้ ', h('a', { href: '../index.html#download', target: '_blank' }, 'แอป Justmake สำหรับ Windows'));
  const content = h('div', { class: 'export' },
    h('h2', {}, '📤 ส่งออกเกม'),
    h('p', { class: 'hint' }, `ส่งออก "${P.name || 'เกม'}" ให้คนอื่นเล่นได้ โดยไม่ต้องมี Justmake`),
    h('div', { class: 'ex-row' }, h('label', {}, 'ไอคอน'), iconPrev, iconSel),
    card('🌐', 'เว็บ (.html)', 'ไฟล์เดียว เปิดได้ทุกเบราว์เซอร์ ทั้งคอมและมือถือ อัปโหลดขึ้นเว็บอย่าง itch.io ได้ (มีปุ่มบนจอสำหรับมือถือให้)', 'ส่งออก', exportWeb),
    card('🪟', 'Windows (.exe)', 'ไฟล์เดียว ดับเบิลคลิกเล่นได้เลยบน Windows 10/11', 'ส่งออก', exportExe, nat, needNative()),
    card('🤖', 'Android (.apk)', 'ติดตั้งบนมือถือ Android 7 ขึ้นไป (ต้องเปิด "ติดตั้งแอปที่ไม่รู้จัก" ในเครื่อง)', 'ส่งออก', exportApk, nat,
      h('div', { class: 'ex-opts' },
        h('label', {}, 'แพ็กเกจ', pkg), h('label', {}, 'การหมุนจอ', orient), needNative())),
    card('🍎', 'iPhone / iPad', 'Apple ไม่ให้สร้างแอป iOS บน Windows — ให้ส่งออกเป็นเว็บ อัปโหลดขึ้นเว็บ (เช่น itch.io, Netlify Drop) แล้วเปิดใน Safari → ปุ่มแชร์ → "เพิ่มไปยังหน้าจอโฮม" จะได้ไอคอนเหมือนแอป', null, null),
    status,
    h('div', { class: 'modal-foot' }, h('button', { class: 'btn ghost', onclick: () => studio.closeModal() }, 'ปิด')));
  studio.modal(content, 'export-modal');
}
