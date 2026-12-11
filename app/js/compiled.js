// แปลงโค้ดที่คอมไพล์ไว้แล้ว (ข้อความ) เป็นฟังก์ชันที่รันได้ — ใช้ได้ทั้งในตัวแก้ไขและในเกมที่ส่งออก (ไม่ต้องมี Blockly)
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

// item = { kind, arg, cond, body, blockId }
export function materialize(items) {
  return (items || []).map(it => {
    let arg = it.arg ?? null;
    if (it.cond != null) arg = new Function('R', 'me', `return R.truthy(${it.cond});`);
    let fn;
    try {
      fn = new AsyncFunction('T', 'me', 'R', it.body || '');
    } catch (e) {
      console.error(it.body);
      throw e;
    }
    return { kind: it.kind, arg, fn, blockId: it.blockId };
  });
}
