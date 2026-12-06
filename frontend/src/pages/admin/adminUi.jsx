import InfoTitle from '../../components/InfoTitle.jsx';
import { IconShield } from '../../components/PlanIcons.jsx';

// ส่วนหัวหน้าในโหมดจัดการระบบ: ไอคอน + หัวข้อ + ปุ่ม (i) แบบหน้างบประมาณ/วางแผน และข้อความเล็กด้านขวา
export const adminHeadCss = `
.ad-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; margin-bottom: 16px; }
.ad-head h2 { display: inline-flex; align-items: center; gap: 10px; margin: 0; font-size: 24px; }
.ad-head h2 svg { color: var(--primary-dark, #74896F); }
.ad-note { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: #9a9184; }
`;

export function AdminHead({ icon: Icon, title, popId, info, note }) {
  return (
    <div className="ad-head">
      <style>{adminHeadCss}</style>
      <InfoTitle as="h2" title={<>{Icon && <Icon size={24} />}{title}</>} label="คำอธิบายหน้านี้" popId={popId}>
        <p>{info}</p>
      </InfoTitle>
      {note && <span className="ad-note"><IconShield size={14} />{note}</span>}
    </div>
  );
}
