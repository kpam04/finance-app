import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Link as RLink } from 'react-router-dom';
import { AnnIcon, IconMegaphone } from '../../components/Announcements.jsx';
import { IconUser, IconActivity, IconUserPlus, IconAt, IconShield, IconChevronRight, IconHome, IconChart, IconInbox } from '../../components/PlanIcons.jsx';
import { thDate, activityText, monthLabel, relTime } from '../../utils/adminFormat.js';
import { AdminHead } from './adminUi.jsx';

// ภาพรวมระบบ (แอดมิน): ตัวเลขรวมทั้งระบบ ไม่มีข้อมูลการเงินของผู้ใช้
//  การ์ด 4 ใบ + กราฟผู้สมัครรายเดือน (12 เดือน) + กิจกรรมล่าสุด
//  การ์ด "คำร้อง" และกล่อง "ประกาศ" จะเพิ่มในรอบ 2 และ 3
const css = `
.ao-cards { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 14px; margin-bottom: 16px; }
.ao-k { display: flex; flex-direction: column; gap: 12px; padding: 18px; background: var(--card); border: 1px solid var(--border); border-radius: 16px; box-shadow: var(--shadow); color: inherit; text-decoration: none; min-width: 0; }
.ao-kt { display: flex; align-items: center; gap: 10px; font-size: 13.5px; color: #6b6358; }
.ao-ki { display: flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 36px; height: 36px; border-radius: 11px; background: #F1EDE5; color: var(--primary-dark, #74896F); }
.ao-kv { font-size: 30px; font-weight: 700; line-height: 1; letter-spacing: -0.5px; font-variant-numeric: tabular-nums; }
.ao-kv small { margin-left: 5px; font-size: 14px; font-weight: 500; letter-spacing: 0; color: #9a9184; }
.ao-ks { font-size: 12.5px; color: #9a9184; }
.ao-mbar { height: 6px; border-radius: 6px; background: #EFE9DF; overflow: hidden; }
.ao-mbar i { display: block; height: 100%; border-radius: 6px; background: #9DB894; }
.ao-k.hl { background: #FBF6EE; border-color: #EBDCC8; }
.ao-k.hl .ao-ki { background: #F6E9DE; color: #A86A4F; }
a.ao-k.hl:hover { border-color: #DCC2AA; }
.ao-go { display: inline-flex; align-items: center; gap: 3px; font-size: 12.5px; font-weight: 600; color: #A86A4F; }
.ao-grid { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 16px; }
.ao-box { min-width: 0; padding: 18px 20px; background: var(--card); border: 1px solid var(--border); border-radius: 16px; box-shadow: var(--shadow); }
.ao-ct { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-bottom: 14px; font-size: 16px; font-weight: 700; }
.ao-ct svg { color: var(--primary-dark, #74896F); }
.ao-ct small { margin-left: auto; font-size: 12.5px; font-weight: 400; color: #9a9184; }
.ao-bars { position: relative; display: flex; align-items: flex-end; gap: 10px; height: 190px; border-bottom: 1px solid #EFE9DF; }
.ao-bars::before { content: ''; position: absolute; left: 0; right: 0; top: 50%; border-top: 1px dashed #EFE9DF; }
.ao-bc { position: relative; z-index: 1; flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; min-width: 0; }
.ao-b { width: 62%; max-width: 30px; border-radius: 7px 7px 2px 2px; background: linear-gradient(#CFDCC8, #DCE5D6); }
.ao-b.now { background: linear-gradient(#8FA486, #9DB894); }
.ao-bv { margin-bottom: 4px; font-size: 11.5px; font-weight: 600; color: #6b6358; }
.ao-bls { display: flex; gap: 10px; margin-top: 7px; }
.ao-bls span { flex: 1; min-width: 0; text-align: center; font-size: 11px; color: #9a9184; white-space: nowrap; }
.ao-bls span.now { font-weight: 700; color: #40563C; }
.ao-empty { padding: 28px 0; text-align: center; font-size: 13px; color: var(--muted); }
.ao-ar { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid #F3EEE5; }
.ao-ar:last-child { border-bottom: 0; }
.ao-col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.ao-col > .ao-anns { flex: 1; }
.ao-an { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px solid #F3EEE5; font-size: 13.5px; }
.ao-an:last-child { border-bottom: 0; }
.ao-an .i { flex: 0 0 auto; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: #EEF2EA; color: #74896F; }
.ao-an .i.important { background: #FBF5E6; color: #B08900; }
.ao-an b { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ao-an span { font-size: 12px; color: #9a9184; white-space: nowrap; }
.ao-an .sch { color: #5B7186; }
.ao-ai { display: flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 32px; height: 32px; border-radius: 50%; }
.ao-at { flex: 1; min-width: 0; }
.ao-at b { display: block; font-size: 13.5px; font-weight: 600; }
.ao-at span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: #9a9184; }
.ao-aw { flex: 0 0 auto; font-size: 12px; color: #9a9184; white-space: nowrap; }
.tone-green { background: #E8EDE4; color: #4F7A4A; }
.tone-red { background: #F6E4E0; color: #B0644F; }
.tone-gold { background: #F3EEDC; color: #8B6914; }
.tone-purple { background: #EEEAF2; color: #76658A; }
.tone-gray { background: #F1EDE5; color: #8A8177; }
@media (max-width: 1200px) { .ao-cards { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 1024px) { .ao-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); } .ao-grid { grid-template-columns: 1fr; } }
@media (max-width: 520px) { .ao-cards { grid-template-columns: 1fr; } .ao-bars, .ao-bls { gap: 4px; } .ao-bls span { font-size: 10px; } }
`;

const ICON = { signup: IconUserPlus, suspend: IconShield, unsuspend: IconShield, username_approve: IconAt, username_reject: IconAt, ticket_status: IconInbox, ticket_category: IconInbox, announcement_create: IconMegaphone, announcement_update: IconMegaphone, announcement_publish: IconMegaphone, announcement_unpublish: IconMegaphone, announcement_delete: IconMegaphone };

export default function AdminOverview() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.adminOverview().then((r) => setData(r.data)).catch((e) => setError(e.message));
  }, []);

  const head = (
    <AdminHead
      icon={IconHome}
      title="ภาพรวมระบบ"
      popId="ao-info"
      info="ตัวเลขรวมของทั้งระบบ: จำนวนผู้ใช้ การใช้งาน ผู้สมัครใหม่ และคำขอที่รอดำเนินการ ผู้ดูแลระบบไม่เห็นข้อมูลการเงินของผู้ใช้คนใด"
      note="ไม่มีข้อมูลการเงินของผู้ใช้ในหน้านี้"
    />
  );
  if (error) return <div data-admin-overview><style>{css}</style>{head}<div className="alert">{error}</div></div>;
  if (!data) return <div className="center-msg">กำลังโหลด...</div>;

  const months = data.signups_monthly || [];
  const max = Math.max(1, ...months.map((m) => m.count));
  const totalSignups = months.reduce((s, m) => s + m.count, 0);
  const activePct = data.total_users ? Math.round((data.active_7d / data.total_users) * 100) : 0;
  // ช่วงเดือนของกราฟ เช่น "ม.ค.–ธ.ค. 2569" หรือ "ก.พ. 2569 – ม.ค. 2570" (ถ้าข้ามปี)
  const first = months.length ? monthLabel(months[0].month) : null;
  const last = months.length ? monthLabel(months[months.length - 1].month) : null;
  const range = !first ? '' : first.year === last.year ? `${first.short}–${last.short} ${last.year}` : `${first.short} ${first.year} – ${last.short} ${last.year}`;
  const pend = data.pending_username_requests;

  return (
    <div data-admin-overview>
      <style>{css}</style>
      {head}

      <div className="ao-cards">
        <div className="ao-k" data-card="total">
          <div className="ao-kt"><span className="ao-ki"><IconUser size={18} /></span>ผู้ใช้ทั้งหมด</div>
          <div className="ao-kv">{data.total_users}<small>บัญชี</small></div>
          <div className="ao-ks">{data.suspended_users ? `ระงับอยู่ ${data.suspended_users} บัญชี` : 'ไม่มีบัญชีที่ถูกระงับ'}</div>
        </div>
        <div className="ao-k" data-card="active">
          <div className="ao-kt"><span className="ao-ki"><IconActivity size={18} /></span>ใช้งานภายใน 7 วัน</div>
          <div className="ao-kv">{data.active_7d}<small>คน</small></div>
          <div className="ao-mbar" aria-hidden="true"><i style={{ width: `${Math.min(100, activePct)}%` }} /></div>
          <div className="ao-ks">{activePct}% ของผู้ใช้ทั้งหมด</div>
        </div>
        <div className="ao-k" data-card="new">
          <div className="ao-kt"><span className="ao-ki"><IconUserPlus size={18} /></span>สมัครใหม่เดือนนี้</div>
          <div className="ao-kv">{data.new_this_month}<small>คน</small></div>
          <div className="ao-ks">เดือนก่อน {data.new_last_month} คน</div>
        </div>
        <Link to="/admin/users?tab=requests" className={`ao-k${pend ? ' hl' : ''}`} data-card="requests">
          <div className="ao-kt"><span className="ao-ki"><IconAt size={18} /></span>คำขอเปลี่ยนชื่อผู้ใช้</div>
          <div className="ao-kv">{pend}<small>{pend ? 'รออนุมัติ' : 'คำขอ'}</small></div>
          {pend ? <span className="ao-go">ดูคำขอ <IconChevronRight size={14} /></span> : <div className="ao-ks">ไม่มีคำขอที่รออยู่</div>}
        </Link>
        <Link to="/admin/tickets" className={`ao-k${data.open_tickets ? ' hl' : ''}`} data-card="tickets">
          <div className="ao-kt"><span className="ao-ki"><IconInbox size={18} /></span>คำร้องที่ยังไม่จัดการ</div>
          <div className="ao-kv">{data.open_tickets || 0}<small>เรื่อง</small></div>
          {data.open_tickets ? <span className="ao-go">ดูคำร้อง <IconChevronRight size={14} /></span> : <div className="ao-ks">ไม่มีเรื่องที่รออยู่</div>}
        </Link>
      </div>

      <div className="ao-grid">
        <div className="ao-col">
        <div className="ao-box" data-signup-chart>
          <div className="ao-ct"><IconChart size={18} />ผู้สมัครรายเดือน<small>{range} · รวม {totalSignups} คน</small></div>
          {totalSignups > 0 ? (
            <>
              <div className="ao-bars">
                {months.map((m, i) => {
                  const lb = monthLabel(m.month);
                  return (
                    <div className="ao-bc" key={m.month} title={`${lb.short} ${lb.year}: ${m.count} คน`}>
                      <div className="ao-bv">{m.count || ''}</div>
                      <div className={`ao-b${i === months.length - 1 ? ' now' : ''}`} style={{ height: m.count ? Math.max(8, (m.count / max) * 150) : 3 }} />
                    </div>
                  );
                })}
              </div>
              <div className="ao-bls">
                {months.map((m, i) => <span key={m.month} className={i === months.length - 1 ? 'now' : ''}>{monthLabel(m.month).short}</span>)}
              </div>
            </>
          ) : <div className="ao-empty">ยังไม่มีผู้สมัครในช่วง 12 เดือนนี้</div>}
        </div>

        {/* ประกาศที่เผยแพร่อยู่ (แสดงอยู่ + รอเริ่ม) */}
        <div className="ao-box ao-anns" data-ov-anns>
          <div className="ao-ct"><IconMegaphone size={18} />ประกาศที่เผยแพร่อยู่<small><RLink to="/admin/announcements" style={{ color: 'inherit' }}>จัดการประกาศ</RLink></small></div>
          {(data.announcements || []).length === 0 ? <div className="ao-empty">ไม่มีประกาศที่เผยแพร่อยู่</div> : data.announcements.map((a) => (
            <div className="ao-an" key={a.announcement_id}>
              <span className={`i ${a.level}`}><AnnIcon level={a.level} size={14} /></span>
              <b title={a.title}>{a.title}</b>
              <span className={a.state === 'scheduled' ? 'sch' : ''}>{a.state === 'scheduled' ? `เริ่ม ${thDate(`${a.start_date}T00:00:00+07:00`)}` : a.end_date ? `ถึง ${thDate(`${a.end_date}T00:00:00+07:00`)}` : 'ไม่กำหนดวันสิ้นสุด'}{a.show_on_login ? ' · หน้าเข้าสู่ระบบ' : ''}</span>
            </div>
          ))}
        </div>
        </div>

        <div className="ao-box ao-recent" data-recent>
          <div className="ao-ct"><IconActivity size={18} />กิจกรรมล่าสุด<small><RLink to="/admin/activity" style={{ color: 'inherit' }} data-ov-activity-all>ดูทั้งหมด</RLink></small></div>
          {(data.recent || []).length === 0 ? <div className="ao-empty">ยังไม่มีกิจกรรม</div> : data.recent.map((a, i) => {
            const t = activityText(a);
            const Ic = ICON[a.kind] || IconActivity;
            return (
              <div className="ao-ar" key={`${a.kind}-${a.at}-${i}`}>
                <span className={`ao-ai tone-${t.tone}`}><Ic size={16} /></span>
                <div className="ao-at"><b>{t.label}</b><span title={t.detail}>{t.detail}</span></div>
                <span className="ao-aw">{relTime(a.at)}</span>
              </div>
            );
          })}
        </div>
      </div>

    </div>
  );
}
