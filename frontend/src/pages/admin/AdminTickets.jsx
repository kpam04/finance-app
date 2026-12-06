import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import SoftSelect from '../../components/SoftSelect.jsx';
import { supportCss, StatusPill, CategoryTag } from '../../components/SupportUi.jsx';
import { IconInbox, IconChevronRight, IconSpark } from '../../components/PlanIcons.jsx';
import { TYPE_TH, CATEGORY_TH } from '../../utils/supportFormat.js';
import { relTime } from '../../utils/adminFormat.js';
import { AdminHead } from './adminUi.jsx';

// คำร้อง (แอดมิน): รายการเรื่องจากหน้า "ติดต่อเรา" กรองตามสถานะ/หมวดปัญหา เปิดหน้าแรกที่ "ยังไม่จบ"
const css = `
.at-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 14px 16px; border-bottom: 1px solid #EFE9DF; }
.at-chip { display: inline-flex; align-items: center; gap: 5px; padding: 7px 13px; border: 1px solid var(--border); border-radius: 999px; background: #fff; color: #6b6358; font: inherit; font-size: 13px; cursor: pointer; }
.at-chip i { font-style: normal; font-size: 11.5px; color: #9a9184; }
.at-chip.on { background: #E8EDE4; border-color: #D7E1D1; color: #40563C; font-weight: 700; }
.at-cat { margin-left: auto; flex: 0 1 220px; min-width: 180px; }
.at-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
.at-table th { padding: 11px 16px; text-align: left; font-size: 12.5px; font-weight: 600; color: #9a9184; border-bottom: 1px solid #EFE9DF; white-space: nowrap; }
.at-table td { padding: 12px 16px; border-bottom: 1px solid #F3EEE5; vertical-align: middle; }
.at-table tr:last-child td { border-bottom: 0; }
.at-table tbody tr { cursor: pointer; }
.at-table tbody tr:hover td { background: #FBF8F2; }
.at-s b { display: flex; align-items: center; gap: 6px; font-weight: 600; }
.at-s span { font-size: 12px; color: #9a9184; }
.at-m { color: #8A8177; white-space: nowrap; }
.at-by { display: inline-flex; align-items: center; gap: 2px; margin-left: 5px; font-size: 10.5px; color: #9a9184; white-space: nowrap; }
.at-chev { width: 26px; color: #C2B9AB; }
.at-empty { padding: 32px 16px; text-align: center; color: var(--muted); font-size: 13px; }
.at-foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 11px 16px; border-top: 1px solid #EFE9DF; font-size: 12.5px; color: #9a9184; }
.at-foot button { padding: 6px 12px; border: 1px solid var(--border); border-radius: 8px; background: #fff; font: inherit; font-size: 13px; cursor: pointer; }
.at-foot button:disabled { opacity: .45; cursor: default; }
@media (max-width: 760px) {
  .at-cat { margin-left: 0; flex: 1 1 100%; }
  .at-table thead, .at-chev { display: none; }
  .at-table, .at-table tbody, .at-table tr, .at-table td { display: block; width: 100%; box-sizing: border-box; }
  .at-table tr { padding: 12px 16px; border-bottom: 1px solid #F3EEE5; }
  .at-table td { padding: 3px 0; border: 0; }
}
`;
const STATUS_TABS = [['open', 'ยังไม่จบ'], ['pending', 'รอตรวจสอบ'], ['in_progress', 'กำลังดำเนินการ'], ['resolved', 'แก้แล้ว'], ['closed', 'ปิดแล้ว']];
const CAT_OPTIONS = [{ value: '', label: 'หมวด: ทั้งหมด' }, ...Object.entries(CATEGORY_TH).map(([k, v]) => ({ value: k, label: `หมวด: ${v}` })), { value: 'none', label: 'หมวด: ยังไม่ติดป้าย' }];
export const BY_TH = { ai: 'AI จำแนก', rules: 'ระบบจำแนก', admin: 'แอดมินแก้' };

export default function AdminTickets() {
  const navigate = useNavigate();
  const ctx = useOutletContext() || {};
  const [params, setParams] = useSearchParams();
  const status = STATUS_TABS.some(([k]) => k === params.get('status')) ? params.get('status') : 'open';
  const category = params.get('category') || '';
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState(null);
  const [counts, setCounts] = useState({});
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(20);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api.adminTickets({ status, category, page })
      .then((r) => { setRows(r.data || []); setCounts(r.counts || {}); setTotal((r.pagination && r.pagination.total) || 0); setLimit((r.pagination && r.pagination.limit) || 20); setError(''); })
      .catch((e) => setError(e.message));
    if (ctx.refreshBadge) ctx.refreshBadge();
  }, [status, category, page]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const setFilter = (next) => { setPage(1); setParams(Object.fromEntries(Object.entries({ status, category, ...next }).filter(([, v]) => v && v !== 'open'))); };
  const pages = Math.max(1, Math.ceil(total / limit));

  return (
    <div data-admin-tickets>
      <style>{supportCss}</style>
      <style>{css}</style>
      <AdminHead
        icon={IconInbox}
        title="คำร้อง"
        popId="at-info"
        info="เรื่องที่ผู้ใช้ส่งจากหน้า &quot;ติดต่อเรา&quot; ระบบจัดหมวดปัญหาให้อัตโนมัติด้วย AI แก้ป้ายได้ในหน้าเรื่อง ตอบกลับแล้วผู้ใช้จะได้รับแจ้งเตือนที่กระดิ่ง"
        note="แอดมินเห็นเฉพาะข้อความในเรื่อง ไม่มีข้อมูลการเงิน"
      />
      {error && <div className="alert">{error}</div>}
      <div className="sp-card">
        <div className="at-bar">
          {STATUS_TABS.map(([k, label]) => (
            <button key={k} type="button" className={`at-chip${status === k ? ' on' : ''}`} onClick={() => setFilter({ status: k })} data-status-tab={k}>{label} <i>{counts[k] || 0}</i></button>
          ))}
          <div className="at-cat"><SoftSelect options={CAT_OPTIONS} value={category} onChange={(v) => setFilter({ category: v })} ariaLabel="กรองตามหมวดปัญหา" /></div>
        </div>
        {rows === null ? <div className="at-empty">กำลังโหลด...</div> : rows.length === 0 ? <div className="at-empty">ไม่มีคำร้องตามเงื่อนไขนี้</div> : (
          <table className="at-table">
            <thead><tr><th>เรื่อง</th><th>ประเภท</th><th>หมวดปัญหา</th><th>สถานะ</th><th>อัปเดตล่าสุด</th><th aria-hidden="true" /></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.ticket_id} onClick={() => navigate(`/admin/tickets/${t.ticket_id}`)} data-ticket-row={t.ticket_id}>
                  <td className="at-s"><b>{t.subject}{t.unread && <span className="sp-new">ใหม่</span>}</b><span>{t.user_name} · {t.user_email}</span></td>
                  <td className="at-m">{TYPE_TH[t.type]}</td>
                  <td><CategoryTag category={t.category} />{t.category_by && <span className="at-by">{t.category_by === 'ai' && <IconSpark size={11} />}{BY_TH[t.category_by]}</span>}</td>
                  <td><StatusPill status={t.status} /></td>
                  <td className="at-m">{relTime(t.updated_at)}</td>
                  <td className="at-chev"><IconChevronRight size={16} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {total > limit && (
          <div className="at-foot">
            <span>หน้า {page} / {pages} · {total} เรื่อง</span>
            <span style={{ display: 'flex', gap: 8 }}>
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>ก่อนหน้า</button>
              <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>ถัดไป</button>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
