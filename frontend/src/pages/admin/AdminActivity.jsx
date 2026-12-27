import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { AdminHead } from './adminUi.jsx';
import { IconMegaphone } from '../../components/Announcements.jsx';
import { IconActivity, IconShield, IconAt, IconInbox, IconLogout, IconTrash, IconUser, IconSearch, IconDownload, IconClose, IconChevronRight } from '../../components/PlanIcons.jsx';
import { ACTIVITY, ACTIVITY_GROUPS, ROLE_TH, activityText, thDate, thDayKey, thTime } from '../../utils/adminFormat.js';

// บันทึกกิจกรรม: การกระทำของผู้ดูแลทั้งหมด (ดูได้อย่างเดียว) กรองตามหมวด ผู้ทำ ช่วงเวลา ค้นหา และดาวน์โหลด CSV
// ไม่มีข้อมูลการเงินของผู้ใช้ อีเมลปิดบางส่วนทั้งหมด เก็บย้อนหลัง 1 ปี
const css = `
.al-card { background: var(--card); border: 1px solid var(--border); border-radius: 16px; box-shadow: var(--shadow); overflow: hidden; }
.al-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 14px 16px; border-bottom: 1px solid #EFE9DF; }
.al-chip { display: inline-flex; align-items: center; gap: 5px; padding: 7px 13px; border: 1px solid var(--border); border-radius: 999px; background: #fff; color: #6b6358; font: inherit; font-size: 13px; cursor: pointer; }
.al-chip i { font-style: normal; font-size: 11.5px; color: #9a9184; }
.al-chip.on { background: #E8EDE4; border-color: #D7E1D1; color: #40563C; font-weight: 700; }
.al-bar .al-sel { width: auto; flex: 0 0 auto; margin: 0; }
.al-sel { border: 1px solid #E4DDD1; border-radius: 10px; padding: 8px 10px; background: #fff; font: inherit; font-size: 13px; color: #4a443d; max-width: 100%; }
.al-search { position: relative; flex: 1; min-width: 200px; }
.al-search svg { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: #A79E93; }
.al-search input { width: 100%; box-sizing: border-box; border: 1px solid #E4DDD1; border-radius: 10px; padding: 8px 12px 8px 32px; background: #fff; font: inherit; font-size: 13px; box-shadow: none; }
.al-csv { display: inline-flex; align-items: center; gap: 6px; background: #fff; color: #3F3A34; border: 1px solid #E9E1D6; white-space: nowrap; }
.al-day { padding: 9px 20px; font-size: 12.5px; font-weight: 700; color: #8a8275; background: #F8F5EF; border-bottom: 1px solid #F0EAE0; }
.al-r { display: grid; grid-template-columns: 52px 32px minmax(150px, 210px) minmax(0, 1fr) minmax(0, 230px) 16px; gap: 12px; align-items: center; width: 100%; padding: 11px 20px; border: 0; border-bottom: 1px solid #F3EEE5; background: none; font: inherit; font-size: 13.5px; color: inherit; text-align: left; cursor: pointer; }
.al-r:hover, .al-r:focus-visible { background: #FAF7F2; outline: none; }
.al-t { color: #9a9184; font-size: 12.5px; font-variant-numeric: tabular-nums; }
.al-i { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; }
.al-l { font-weight: 600; }
.al-d, .al-w { min-width: 0; color: #8a8275; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.al-w em, .al-dl em { font-style: normal; display: inline-block; margin-left: 6px; padding: 1px 8px; border-radius: 999px; background: #F1EDE5; color: #7a7266; font-size: 11px; }
.al-w em.owner, .al-dl em.owner { background: #EEEAF2; color: #76658A; }
.al-go { color: #C2B9AC; display: grid; place-items: center; }
.tone-green { background: #E8EDE4; color: #4F7A4A; }
.tone-red { background: #F6E4E0; color: #B0644F; }
.tone-gold { background: #F3EEDC; color: #8B6914; }
.tone-purple { background: #EEEAF2; color: #76658A; }
.tone-gray { background: #F1EDE5; color: #8A8177; }
.al-empty { padding: 36px 16px; text-align: center; color: var(--muted); font-size: 13px; }
.al-pg { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; padding: 12px 20px; font-size: 13px; color: #8a8275; }
.al-pg .btn-line { background: #fff; color: #3F3A34; border: 1px solid #E9E1D6; margin-left: 6px; }
.al-note { margin-top: 10px; font-size: 12px; color: #A79E93; }
.al-ov { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(63, 58, 52, 0.38); }
.al-mo { width: 100%; max-width: 480px; box-sizing: border-box; background: #FFFDFA; border-radius: 16px; box-shadow: 0 20px 50px rgba(0, 0, 0, 0.22); padding: 20px 22px; }
.al-mh { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
.al-mh h3 { flex: 1; margin: 0; font-size: 17px; }
.al-x { border: 0; background: none; color: #9a9184; cursor: pointer; padding: 4px; display: grid; place-items: center; }
.al-dl { display: grid; grid-template-columns: 112px 1fr; gap: 10px 12px; margin: 0; font-size: 13.5px; }
.al-dl dt { color: #9a9184; }
.al-dl dd { margin: 0; word-break: break-word; }
.al-ma { display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px; }
.al-ma .btn-line { background: #fff; color: #3F3A34; border: 1px solid #E9E1D6; }
@media (max-width: 900px) {
  .al-r { grid-template-columns: 44px 30px minmax(0, 1fr) 16px; row-gap: 2px; }
  .al-r .al-d { grid-column: 3 / 4; grid-row: 2; }
  .al-r .al-w { grid-column: 3 / 4; grid-row: 3; }
  .al-r .al-go { grid-column: 4; grid-row: 1 / 4; }
  .al-search { flex-basis: 100%; order: 9; }
}
@media (max-width: 520px) { .al-bar .al-sel { flex: 1 1 100%; }}
@media (max-width: 520px) { .al-bar { padding: 12px; } .al-r, .al-day, .al-pg { padding-left: 14px; padding-right: 14px; } }
`;

const ICON = {
  suspend: IconShield, unsuspend: IconShield, force_logout: IconLogout, delete_user: IconTrash, temp_password: IconShield,
  promote_admin: IconShield, demote_admin: IconShield,
  username_approve: IconAt, username_reject: IconAt,
  ticket_status: IconInbox, ticket_category: IconInbox,
  announcement_create: IconMegaphone, announcement_update: IconMegaphone, announcement_publish: IconMegaphone, announcement_unpublish: IconMegaphone, announcement_delete: IconMegaphone,
  owner_created: IconUser, owner_password_reset: IconUser, owner_email_change: IconAt,
  login_ok: IconUser, login_fail: IconShield,
};
const DAYS = [['7', '7 วันล่าสุด'], ['30', '30 วันล่าสุด'], ['90', '90 วันล่าสุด'], ['all', 'ทั้งหมด (1 ปี)']];

const labelOf = (a) => (ACTIVITY[a.action] || { label: a.action }).label;
const toneOf = (a) => (ACTIVITY[a.action] || { tone: 'gray' }).tone;
// รายละเอียดไม่รวมผู้ทำ (ผู้ทำแสดงอีกคอลัมน์)
const detailOf = (a) => activityText({ kind: a.action, target_email: a.target_email, reason: a.reason }).detail;

function Who({ a }) {
  if (a.actor_role === 'script') return <>สคริปต์ในเครื่อง</>;
  return <>{a.actor_email || '-'}{a.actor_role && <em className={a.actor_role}>{ROLE_TH[a.actor_role] || a.actor_role}</em>}</>;
}

function dayTitle(key) {
  const today = thDayKey(Date.now());
  const yest = thDayKey(Date.now() - 86400000);
  const full = thDate(`${key}T12:00:00+07:00`);
  if (key === today) return `วันนี้ · ${full}`;
  if (key === yest) return `เมื่อวาน · ${full}`;
  return full;
}

function Detail({ a, onClose }) {
  const navigate = useNavigate();
  const Ic = ICON[a.action] || IconActivity;
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const reason = String(a.reason || '').replace('->', '→');
  return (
    <div className="al-ov" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="al-mo" role="dialog" aria-modal="true" aria-label={labelOf(a)} data-al-detail>
        <div className="al-mh">
          <span className={`al-i tone-${toneOf(a)}`}><Ic size={16} /></span>
          <h3>{labelOf(a)}</h3>
          <button type="button" className="al-x" aria-label="ปิด" onClick={onClose}><IconClose size={18} /></button>
        </div>
        <dl className="al-dl">
          <dt>เวลา</dt><dd>{thDate(a.created_at)} · {thTime(a.created_at)} น.</dd>
          <dt>ผู้ทำ</dt><dd><Who a={a} /></dd>
          <dt>เกี่ยวกับ</dt><dd>{a.target_email || '-'}</dd>
          <dt>{a.action.startsWith('announcement_') ? 'ประกาศ' : a.action.startsWith('login_') ? 'ผล' : /→/.test(reason) ? 'การเปลี่ยนแปลง' : 'เหตุผล'}</dt><dd data-al-reason>{reason || '-'}</dd>
        </dl>
        <div className="al-ma">
          {a.link && <button type="button" className="btn btn-sm btn-line" onClick={() => navigate(a.link.to)} data-al-link>{a.link.label} <IconChevronRight size={14} /></button>}
          <button type="button" className="btn btn-sm" onClick={onClose}>ปิด</button>
        </div>
      </div>
    </div>
  );
}

export default function AdminActivity() {
  const [params] = useSearchParams();
  // เปิดจากลิงก์ "ดูทั้งหมด" ของหน้าอื่นได้ เช่น /admin/activity?group=staff
  const [group, setGroup] = useState(() => (ACTIVITY_GROUPS.some(([k]) => k && k === params.get('group')) ? params.get('group') : ''));
  const [actor, setActor] = useState('');
  const [days, setDays] = useState('30');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [res, setRes] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  // พิมพ์ค้นหาแล้วรอ 350ms ค่อยโหลด
  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const filters = useMemo(() => ({ group, actor, days, q }), [group, actor, days, q]);

  useEffect(() => {
    const n = ++seq.current;
    api.adminAudit({ ...filters, page })
      .then((r) => { if (n === seq.current) { setRes(r); setError(''); } })
      .catch((e) => { if (n === seq.current) setError(e.message); });
  }, [filters, page]);

  const pick = (setter) => (v) => { setter(v); setPage(1); };

  const download = async () => {
    setBusy(true);
    setError('');
    try {
      const blob = await api.exportAuditCsv(filters);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `บันทึกกิจกรรม_${thDayKey(Date.now())}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  const rows = res ? res.data || [] : null;
  const counts = (res && res.counts) || {};
  const actors = (res && res.actors) || [];
  const pg = (res && res.pagination) || { page: 1, limit: 20, total: 0 };
  const from = pg.total ? (pg.page - 1) * pg.limit + 1 : 0;
  const to = Math.min(pg.total, pg.page * pg.limit);
  const filtered = group || actor || q || days !== 'all';

  // จัดกลุ่มตามวัน (เวลาไทย)
  const days_ = [];
  (rows || []).forEach((a) => {
    const k = thDayKey(a.created_at);
    const last = days_[days_.length - 1];
    if (last && last.key === k) last.items.push(a); else days_.push({ key: k, items: [a] });
  });

  return (
    <div data-admin-activity>
      <style>{css}</style>
      <AdminHead
        icon={IconActivity}
        title="บันทึกกิจกรรม"
        popId="al-info"
        info="การกระทำของผู้ดูแลระบบทั้งหมด เช่น ระงับบัญชี อนุมัติชื่อผู้ใช้ เปลี่ยนสถานะคำร้อง จัดการประกาศ และการเข้าสู่ระบบของบัญชีผู้ดูแล ดูได้อย่างเดียว แก้ไขหรือลบไม่ได้ ระบบเก็บย้อนหลัง 1 ปี กดที่รายการเพื่อดูรายละเอียดเต็ม"
        note="ไม่มีข้อมูลการเงินของผู้ใช้ในหน้านี้"
      />
      {error && <div className="alert">{error}</div>}
      <div className="al-card">
        <div className="al-bar">
          {/* หมวดที่ไม่มีในตัวเลข = ไม่มีสิทธิ์เห็น (แอดมินไม่เห็นสิทธิ์ผู้ดูแล/เจ้าของระบบ) */}
          {ACTIVITY_GROUPS.filter(([k, , ck]) => !res || (ck || k) in counts).map(([k, label, ck]) => (
            <button key={k || 'all'} type="button" className={`al-chip${group === k ? ' on' : ''}`} onClick={() => pick(setGroup)(k)} data-al-group={k || 'all'}>
              {label} <i>{counts[ck || k] ?? ''}</i>
            </button>
          ))}
        </div>
        <div className="al-bar">
          <select className="al-sel" value={actor} onChange={(e) => pick(setActor)(e.target.value)} aria-label="ผู้ทำ" data-al-actor>
            <option value="">ผู้ทำ: ทุกคน</option>
            {actors.map((a) => (
              <option key={a.id} value={a.id}>{a.id === 'script' ? 'สคริปต์ในเครื่อง' : `${a.email} (${ROLE_TH[a.role] || a.role || '-'})`}</option>
            ))}
          </select>
          <select className="al-sel" value={days} onChange={(e) => pick(setDays)(e.target.value)} aria-label="ช่วงเวลา" data-al-days>
            {DAYS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <label className="al-search">
            <IconSearch size={15} />
            <input type="search" value={search} maxLength={50} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาอีเมล หรือข้อความในรายละเอียด" aria-label="ค้นหา" data-al-search />
          </label>
          <button type="button" className="btn btn-sm al-csv" onClick={download} disabled={busy || !pg.total} data-al-csv>
            <IconDownload size={15} />{busy ? 'กำลังเตรียมไฟล์...' : 'ดาวน์โหลด CSV'}
          </button>
        </div>

        {rows === null ? <div className="al-empty">กำลังโหลด...</div> : rows.length === 0 ? (
          <div className="al-empty" data-al-empty>{filtered ? 'ไม่พบกิจกรรมตามตัวกรองนี้' : 'ยังไม่มีกิจกรรม'}</div>
        ) : days_.map((d) => (
          <div key={d.key}>
            <div className="al-day">{dayTitle(d.key)}</div>
            {d.items.map((a) => {
              const Ic = ICON[a.action] || IconActivity;
              const detail = detailOf(a);
              return (
                <button type="button" className="al-r" key={a.audit_id} onClick={() => setOpen(a)} data-al-row={a.action}>
                  <span className="al-t">{thTime(a.created_at)}</span>
                  <span className={`al-i tone-${toneOf(a)}`}><Ic size={15} /></span>
                  <span className="al-l">{labelOf(a)}</span>
                  <span className="al-d" title={detail}>{detail || '-'}</span>
                  <span className="al-w"><Who a={a} /></span>
                  <span className="al-go"><IconChevronRight size={14} /></span>
                </button>
              );
            })}
          </div>
        ))}

        {pg.total > 0 && (
          <div className="al-pg">
            <span>แสดง {from}–{to} จาก {pg.total} รายการ</span>
            {pg.total > pg.limit && (
              <span>
                <button type="button" className="btn btn-sm btn-line" disabled={pg.page <= 1} onClick={() => setPage(pg.page - 1)} data-al-prev>ก่อนหน้า</button>
                <button type="button" className="btn btn-sm btn-line" disabled={to >= pg.total} onClick={() => setPage(pg.page + 1)} data-al-next>ถัดไป</button>
              </span>
            )}
          </div>
        )}
      </div>
      <div className="al-note">การสมัครสมาชิกใหม่ไม่อยู่ในหน้านี้ (ไม่ใช่การกระทำของผู้ดูแล) ดูได้ที่หน้าภาพรวม</div>
      {open && <Detail a={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
