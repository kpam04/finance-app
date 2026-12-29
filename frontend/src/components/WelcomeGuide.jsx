import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconSprout, IconEdit, IconRepeat, IconCard, IconWallet, IconTarget, IconBot, IconCheckCircle } from './PlanIcons.jsx';

// หน้าต่างแนะนำการใช้งาน 7 หน้า: ขึ้นเองครั้งแรกหลังสมัคร (Layout ตัดสินจาก user.guide_seen) และเปิดใหม่ได้จากเมนูโปรไฟล์ › วิธีใช้งาน
//  onClose(): ปิด (ข้าม / จบ / กดพื้นหลัง) — Layout บันทึกว่าดูแล้ว
const css = `
.wg-ov { position: fixed; inset: 0; z-index: 1200; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(63, 58, 52, 0.38); }
.wg { position: relative; width: min(460px, 100%); padding: 20px 24px 18px; border-radius: 20px; background: #FFFDF9; box-shadow: 0 18px 40px rgba(63, 58, 52, 0.18); }
.wg-top { display: flex; align-items: center; justify-content: space-between; min-height: 20px; font-size: 12.5px; color: #9a9184; }
.wg-skip { padding: 0; border: 0; background: none; font: inherit; color: #7A7268; text-decoration: underline; cursor: pointer; }
.wg-ill { display: flex; align-items: center; justify-content: center; width: 92px; height: 92px; margin: 12px auto 8px; border-radius: 28px; }
.wg h2 { margin: 6px 0 8px; text-align: center; font-size: 21px; }
.wg p { max-width: 370px; margin: 0 auto; text-align: center; font-size: 14.5px; line-height: 1.65; color: #5B544B; }
.wg-ex { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin: 14px 0 0; }
.wg-chip { padding: 4px 10px; border-radius: 999px; background: #F3EFE6; color: #6b6358; font-size: 12.5px; }
.wg-where { margin-top: 8px; }
.wg-dots { display: flex; justify-content: center; gap: 6px; margin: 18px 0 14px; }
.wg-dots button { width: 7px; height: 7px; padding: 0; border: 0; border-radius: 9px; background: #DED6C8; cursor: pointer; transition: width 0.2s, background 0.2s; }
.wg-dots button.on { width: 20px; background: #74896F; }
.wg-btns { display: flex; justify-content: space-between; gap: 10px; }
.wg-b { padding: 10px 18px; border: 1px solid #E2DACB; border-radius: 12px; background: #fff; font: inherit; font-size: 14px; font-weight: 600; color: #5B544B; cursor: pointer; }
.wg-b.p { border-color: #74896F; background: #74896F; color: #fff; }
.wg-b.hide { visibility: hidden; }
.wg-grab { display: none; }
@media (max-width: 560px) {
  .wg-ov { align-items: flex-end; padding: 0; }
  .wg { width: 100%; padding: 14px 18px 18px; border-radius: 22px 22px 0 0; }
  .wg-grab { display: block; width: 40px; height: 4px; margin: 0 auto 8px; border-radius: 9px; background: #DED6C8; }
  .wg-ill { width: 78px; height: 78px; border-radius: 24px; }
  .wg h2 { font-size: 19px; }
  .wg p { font-size: 13.5px; }
}
`;

const pages = (name) => [
  { icon: IconSprout, bg: '#EEF2EA', fg: '#5E7558', title: name ? `ยินดีต้อนรับค่ะคุณ${name}` : 'ยินดีต้อนรับค่ะ', text: 'ระบบช่วยจดรายรับรายจ่าย ดูว่าเงินไปไหน และวางแผนออมจากข้อมูลของคุณเอง ใช้เวลาอ่านไม่ถึง 1 นาที' },
  { icon: IconEdit, bg: '#F6EFE3', fg: '#A87A3E', title: 'บันทึกรายการ', text: 'กรอกเองก็ได้ หรือพิมพ์ประโยคสั้น ๆ ให้ระบบแยกจำนวนเงินและหมวดให้ สแกนรูปใบเสร็จ หรือนำเข้าไฟล์ที่เคยจดไว้', ex: ['“ข้าวมันไก่ 50”', 'สแกนใบเสร็จ', 'Excel / CSV / Google Sheets'] },
  // แยกรายการประจำกับผ่อน (ทำงานต่างกัน: ประจำบันทึกให้เอง / ผ่อนกด "จ่ายแล้ว" ทุกงวด) + บอกตำแหน่งเมนู (where)
  { icon: IconRepeat, bg: '#EEF1F6', fg: '#5F7590', title: 'รายการประจำ', text: 'ค่าที่จ่ายเท่าเดิมทุกรอบ เช่น ค่าหอ ค่าเน็ต ค่าแอปรายเดือน ตั้งครั้งเดียว ระบบบันทึกเป็นรายจ่ายให้เองทุกรอบ', ex: ['ค่าหอ ทุกวันที่ 1', 'ค่าเน็ต ทุกวันที่ 5'], where: 'อยู่ที่: เมนู › รายการประจำ' },
  { icon: IconCard, bg: '#F3EEF7', fg: '#6B5E8A', title: 'รายการผ่อน', text: 'ของที่ผ่อนจ่ายเป็นงวด ระบบบอกว่าเหลือกี่งวด ยอดคงเหลือเท่าไหร่ และเตือนก่อนครบกำหนด จ่ายงวดแล้วกด “จ่ายแล้ว” หรือพิมพ์ “ผ่อนมือถือ 2,500” ระบบจะถามให้ผูกกับรายการผ่อน', ex: ['ผ่อนมือถือ 10 งวด', 'SPayLater / บัตรเครดิต'], where: 'อยู่ที่: เมนู › วางแผน › รายการผ่อน' },
  { icon: IconWallet, bg: '#F6EFE3', fg: '#A87A3E', title: 'งบประมาณ', text: 'ตั้งวงเงินแต่ละหมวด ระบบบอกว่าเหลือใช้ได้เท่าไหร่ และเตือนที่กระดิ่งก่อนใช้เกิน', ex: ['อาหาร เดือนละ ฿4,000'] },
  { icon: IconTarget, bg: '#EEF2EA', fg: '#5E7558', title: 'วางแผนและเป้าหมายออม', text: 'ดูพฤติกรรมการใช้จ่าย รายการที่ต่างจากปกติ และคำแนะนำประจำเดือน พร้อมตั้งเป้าออม ระบบบอกว่าต้องเก็บเดือนละเท่าไหร่', ex: ['กองทุนฉุกเฉิน', 'ซื้อโน้ตบุ๊ก'] },
  { icon: IconBot, bg: '#EEF1F6', fg: '#5F7590', title: 'ผู้ช่วยการเงิน', text: 'กดปุ่มแชตมุมขวาล่าง ถามเรื่องเงินของคุณได้เลย ระบบตอบจากข้อมูลที่คุณบันทึกไว้', ex: ['เดือนนี้ใช้ค่าอาหารไปเท่าไหร่', 'ซื้อมือถือ 15,000 ได้ไหม'] },
  { icon: IconCheckCircle, bg: '#EEF2EA', fg: '#5E7558', title: 'เริ่มกันเลย', text: 'บันทึกต่อเนื่องสัก 2–3 สัปดาห์ ระบบจะเริ่มเทียบกับค่าปกติของคุณและแนะนำได้แม่นขึ้น ติดปัญหาแจ้งได้ที่หน้า “ติดต่อเรา”', ex: ['ดูวิธีใช้อีกครั้ง: เมนูโปรไฟล์ › วิธีใช้งาน'] },
];

export default function WelcomeGuide({ name, onClose }) {
  const navigate = useNavigate();
  const list = pages(name);
  const [i, setI] = useState(0);
  const last = i === list.length - 1;
  const pg = list[i];
  const Icon = pg.icon;
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') setI((n) => Math.min(n + 1, list.length - 1));
      else if (e.key === 'ArrowLeft') setI((n) => Math.max(n - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, list.length]);
  const finish = () => { onClose(); navigate('/transactions', { state: { openAdd: true } }); };

  return (
    <div className="wg-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} data-welcome-guide>
      <style>{css}</style>
      <div className="wg" role="dialog" aria-modal="true" aria-labelledby="wg-title">
        <div className="wg-grab" />
        <div className="wg-top"><span>วิธีใช้งาน · {i + 1}/{list.length}</span>{!last && <button type="button" className="wg-skip" onClick={onClose} data-guide-skip>ข้าม</button>}</div>
        <div className="wg-ill" style={{ background: pg.bg, color: pg.fg }}><Icon size={44} /></div>
        <h2 id="wg-title">{pg.title}</h2>
        <p>{pg.text}</p>
        {pg.ex && <div className="wg-ex">{pg.ex.map((t) => <span className="wg-chip" key={t}>{t}</span>)}</div>}
        {pg.where && <div className="wg-ex wg-where" data-guide-where><span className="wg-chip">{pg.where}</span></div>}
        <div className="wg-dots">{list.map((p, n) => <button type="button" key={p.title} className={n === i ? 'on' : ''} onClick={() => setI(n)} aria-label={`หน้า ${n + 1}`} />)}</div>
        <div className="wg-btns">
          <button type="button" className={`wg-b${i === 0 ? ' hide' : ''}`} onClick={() => setI(i - 1)} data-guide-back>ย้อนกลับ</button>
          {last
            ? <button type="button" className="wg-b p" onClick={finish} data-guide-finish>เริ่มบันทึกรายการแรก</button>
            : <button type="button" className="wg-b p" onClick={() => setI(i + 1)} data-guide-next>ถัดไป</button>}
        </div>
      </div>
    </div>
  );
}
