import { useState } from 'react';
import { IconWarning, IconTrendUp, IconActivity } from './PlanIcons.jsx';

// การ์ด "รายการที่ต่างจากปกติ" ในหน้าวางแผน แท็บภาพรวม (ใต้การ์ดสรุป 4 ใบ)
//  ก) รายการเดียวแพงกว่าปกติ (unusual.expensive) / ข) ยอดทั้งหมวดสูงกว่าปกติ (analysis.anomalies) / ค) ซื้อถี่กว่าปกติ (unusual.frequent)
//  onOpen(url): ไปหน้ารายการพร้อมตัวกรอง / onDismiss(alertId): กด "ปกติดี" ของซื้อถี่ (ไม่เตือนหมวดนั้น 30 วัน)
const css = `
.uc { margin-bottom: 14px; padding: 16px 18px; }
.uc.compact .uc-grid { grid-template-columns: minmax(0, 1fr); }
.uc.compact .uc-grp + .uc-grp { margin-top: 8px; }
.uc-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.uc-title { margin: 0; font-size: 16px; font-weight: 700; color: #3F3A34; }
.uc-pills { display: flex; gap: 6px; flex-wrap: wrap; }
.uc-pill { padding: 2px 10px; border-radius: 999px; background: #F3EFE6; color: #7A7268; font-size: 12px; }
.uc-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 22px; margin-top: 10px; }
.uc-grp { min-width: 0; }
.uc-gh { display: flex; align-items: center; gap: 6px; padding: 6px 0; font-size: 12.5px; font-weight: 700; color: #7A7268; border-bottom: 1px solid #F0EBE0; }
.uc-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 9px 0; border-bottom: 1px solid #F5F1EA; }
.uc-row:last-child { border-bottom: none; }
.uc-l { min-width: 0; line-height: 1.45; font-size: 14px; }
.uc-l b { font-weight: 600; color: #3F3A34; }
.uc-s { font-size: 12px; color: #9a9184; overflow: hidden; text-overflow: ellipsis; }
.uc-dot { display: inline-block; width: 8px; height: 8px; margin-right: 6px; border-radius: 50%; vertical-align: 0.05em; }
.uc-r { display: flex; gap: 6px; flex-shrink: 0; }
.uc-btn { padding: 3px 9px; border: 1px solid #E5DDD0; border-radius: 8px; background: #fff; font: inherit; font-size: 12px; color: #5E7558; cursor: pointer; white-space: nowrap; }
.uc-btn:hover { background: #F6F8F3; }
.uc-btn.q { color: #7A7268; }
.uc-btn:disabled { opacity: 0.6; cursor: default; }
.uc-ok { font-size: 12px; color: #5E7558; white-space: nowrap; }
.uc-none { padding: 9px 0; font-size: 12.5px; color: #A39A8C; }
.uc-foot { margin: 10px 0 0; font-size: 12px; color: #9a9184; }
.uc-calm { margin: 6px 0 0; font-size: 14px; color: #6b7280; }
.uc-new { padding: 0 7px; border-radius: 999px; background: #F1EBF6; color: #8B6FA8; font-size: 11px; font-weight: 600; line-height: 18px; }
@media (max-width: 900px) { .uc-grid { grid-template-columns: 1fr; } .uc-grp + .uc-grp { margin-top: 8px; } }
`;

const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const dShort = (iso) => { const [, m, d] = String(iso).split('-').map(Number); return `${d} ${TH_M[m - 1]}`; };
const dRange = (a, b) => (String(a).slice(0, 7) === String(b).slice(0, 7) ? `${Number(String(a).slice(8))}–${dShort(b)}` : `${dShort(a)} – ${dShort(b)}`);
const baht = (n) => `฿${Math.round(Number(n) || 0).toLocaleString('th-TH')}`;
const times = (pct) => `${(Math.round((1 + pct / 100) * 10) / 10).toLocaleString('th-TH')} เท่า`;

// compact = วางครึ่งแถวคู่กับการ์ดพฤติกรรม: กลุ่มเรียงลง + ป้ายนับรวมป้ายเดียว
export default function UnusualCard({ unusual, anomalies = [], month, isCur, compact = false, onOpen, onDismiss }) {
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState(() => new Set());
  if (!unusual) return null;
  const exp = unusual.expensive || [];
  const freq = (unusual.frequent || []).map((f) => (done.has(f.alert_id) ? { ...f, dismissed: true } : f));
  const spikes = anomalies || [];
  const total = exp.length + spikes.length + freq.length;
  const dismiss = async (id) => {
    setBusy(id);
    try { await onDismiss(id); setDone((s) => new Set(s).add(id)); } catch { /* ข้อความผิดพลาดแสดงจากหน้าหลัก */ } finally { setBusy(''); }
  };
  const none = (t) => <div className="uc-none">{t}</div>;

  return (
    <div className={`card uc${compact ? ' compact' : ''}`} data-unusual-card>
      <style>{css}</style>
      <div className="uc-head">
        <h3 className="uc-title">รายการที่ต่างจากปกติ{isCur ? '' : 'ของเดือนนั้น'}</h3>
        {total > 0 && compact && <div className="uc-pills"><span className="uc-pill">{total} รายการ</span></div>}
        {total > 0 && !compact && (
          <div className="uc-pills">
            <span className="uc-pill">แพงกว่าปกติ {exp.length}</span>
            <span className="uc-pill">ยอดหมวดสูง {spikes.length}</span>
            <span className="uc-pill">ซื้อถี่ {freq.length}</span>
          </div>
        )}
      </div>
      {total === 0 ? (
        <p className="uc-calm" data-unusual-calm>{isCur ? 'เดือนนี้ใช้จ่ายใกล้เคียงปกติ ไม่มีรายการที่ต้องสังเกต' : 'เดือนนั้นใช้จ่ายใกล้เคียงปกติ ไม่มีรายการที่ต้องสังเกต'}</p>
      ) : (
        <div className="uc-grid">
          <div className="uc-grp" data-unusual-group="expensive">
            <div className="uc-gh"><IconWarning size={14} style={{ color: '#B45309' }} />รายการเดียวแพงกว่าปกติ</div>
            {exp.length === 0 ? none('ไม่พบ') : exp.map((t) => (
              <div className="uc-row" key={t.transaction_id}>
                <div className="uc-l">
                  <span className="uc-dot" style={{ background: t.color }} /><b>{t.name} {baht(t.amount)}</b> · {dShort(t.date)}
                  <div className="uc-s">ปกติต่อรายการราว {baht(t.median)}{t.note ? ` · “${t.note}”` : ''}</div>
                </div>
                <div className="uc-r">
                  {t.confirmed ? <span className="uc-ok">ยืนยันแล้วว่าถูกต้อง</span> : <button type="button" className="uc-btn" onClick={() => onOpen(`/transactions?month=${month}&category=${t.category_id}`)}>ดูรายการ</button>}
                </div>
              </div>
            ))}
          </div>
          <div className="uc-grp" data-unusual-group="spike">
            <div className="uc-gh"><IconTrendUp size={14} style={{ color: '#C2410C' }} />ยอดทั้งหมวดสูงกว่าปกติ</div>
            {spikes.length === 0 ? none('ไม่พบ') : spikes.map((c) => (
              <div className="uc-row" key={c.category_id}>
                <div className="uc-l">
                  <span className="uc-dot" style={{ background: c.color }} /><b>{c.name} {baht(c.amount)}</b>{c.pct_vs_expected >= 50 ? ` · ${times(c.pct_vs_expected)}` : ` · +${Math.round(c.pct_vs_expected)}%`}
                  <div className="uc-s">ปกติถึง{isCur ? 'วันนี้' : 'สิ้นเดือน'}ราว {baht(c.expected_to_date)}</div>
                </div>
                <div className="uc-r"><button type="button" className="uc-btn" onClick={() => onOpen(`/transactions?month=${month}&category=${c.category_id}`)}>ดูรายการ</button></div>
              </div>
            ))}
          </div>
          <div className="uc-grp" data-unusual-group="freq">
            <div className="uc-gh"><IconActivity size={14} style={{ color: '#8B6FA8' }} />ซื้อถี่กว่าปกติ <span className="uc-new">ใหม่</span></div>
            {freq.length === 0 ? none('ไม่พบ') : freq.map((f) => (
              <div className="uc-row" key={f.alert_id} data-freq-row={f.dismissed ? 'dismissed' : 'open'}>
                <div className="uc-l">
                  <span className="uc-dot" style={{ background: f.color }} /><b>{f.name} {f.count} ครั้ง</b> ใน 7 วัน
                  <div className="uc-s">{f.base_text} · รวม {baht(f.total)} · {dRange(f.from, f.to)}</div>
                </div>
                <div className="uc-r">
                  <button type="button" className="uc-btn" onClick={() => onOpen(`/transactions?category=${f.category_id}&from=${f.from}&to=${f.to}`)}>ดูรายการ</button>
                  {f.dismissed ? <span className="uc-ok">ไม่เตือน 30 วัน</span> : <button type="button" className="uc-btn q" disabled={busy === f.alert_id} onClick={() => dismiss(f.alert_id)} title="หมวดนี้จะไม่เตือนเรื่องซื้อถี่อีก 30 วัน">ปกติดี</button>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <p className="uc-foot">เทียบกับข้อมูลของคุณเองย้อนหลัง · ไม่นับค่าประจำ งวดผ่อน และหมวดที่ข้อมูลยังน้อย</p>
    </div>
  );
}
