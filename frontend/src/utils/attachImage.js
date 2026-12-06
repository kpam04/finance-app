// ย่อรูปที่แนบในหน้าติดต่อเรา/คำร้อง ให้ด้านยาวไม่เกิน 1,600 พิกเซล แล้วแปลงเป็น JPEG (ราว 500KB ต่อรูป)
// การวาดลงผืนผ้าใบใหม่ทำให้ข้อมูลตำแหน่ง (EXIF/GPS) ที่ติดมากับรูปหายไป
export const ATTACH_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const ATTACH_MAX_INPUT = 15 * 1024 * 1024;
export const ATTACH_MAX_CHARS = 690000; // ต่ำกว่าเพดานหลังบ้าน (700,000)
const ATTEMPTS = [[1600, 0.82], [1400, 0.75], [1200, 0.7], [1000, 0.65], [800, 0.6]];

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('เปิดรูปนี้ไม่ได้ ลองเลือกรูปอื่น')); };
    img.src = url;
  });
}

export async function prepareAttachment(file) {
  if (!file || !ATTACH_TYPES.includes(file.type)) throw new Error('รองรับเฉพาะไฟล์ JPG, PNG หรือ WebP');
  if (file.size > ATTACH_MAX_INPUT) throw new Error('ไฟล์ใหญ่เกินไป (ไม่เกิน 15MB)');
  const { img, url } = await loadImage(file);
  try {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    for (const [side, q] of ATTEMPTS) {
      const scale = Math.min(1, side / Math.max(w, h));
      const cw = Math.max(1, Math.round(w * scale));
      const ch = Math.max(1, Math.round(h * scale));
      const c = document.createElement('canvas');
      c.width = cw; c.height = ch;
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('เบราว์เซอร์นี้ย่อรูปไม่ได้');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(img, 0, 0, cw, ch);
      const data = c.toDataURL('image/jpeg', q);
      if (data.length <= ATTACH_MAX_CHARS) return data;
    }
    throw new Error('รูปนี้ใหญ่เกินไปแม้หลังย่อ ลองเลือกรูปอื่น');
  } finally {
    URL.revokeObjectURL(url);
  }
}
