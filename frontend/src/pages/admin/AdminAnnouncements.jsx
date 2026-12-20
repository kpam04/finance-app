import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { AdminHead } from './adminUi.jsx';
import { annCss, AnnouncementCard, AnnIcon, IconMegaphone, LEVEL_TH } from '../../components/Announcements.jsx';
import { IconPlus, IconEdit, IconTrash } from '../../components/PlanIcons.jsx';
import { thDate } from '../../utils/adminFormat.js';

// ประกาศ (แอดมิน): สร้าง / แก้ / บันทึกร่าง / เผยแพร่ / ยกเลิกเผยแพร่ / ลบ + ดูตัวอย่างก่อนเผยแพร่
// ผู้ใช้เห็นเป็นป๊อปอัพตอนเปิดแอป (ครั้งเดียวต่อประกาศ) + ในกระดิ่ง / หน้าเข้าสู่ระบบถ้าเลือกไว้
const css = `
.aa-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 14px 16px; border-bottom: 1px solid #EFE9DF; }
.aa-chip { display: inline-flex; align-items: center; gap: 5px; padding: 7px 13px; border: 1px solid var(--border); border-radius: 999px; background: #fff; color: #6b6358; font: inherit; font-size: 13px; cursor: pointer; }
.aa-chip i { font-style: normal; font-size: 11.5px; color: #9a9184; }
.aa-chip.on { background: #E8EDE4; border-color: #D7E1D1; color: #40563C; font-weight: 700; }
.aa-new { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; }
.aa-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
.aa-table th { padding: 11px 16px; text-align: left; font-size: 12.5px; font-weight: 600; color: #9a9184; border-bottom: 1px solid #EFE9DF; white-space: nowrap; }
.aa-table td { padding: 12px 16px; border-bottom: 1px solid #F3EEE5; vertical-align: middle; }
.aa-table tr:last-child td { border-bottom: 0; }
.aa-t { display: flex; align-items: flex-start; gap: 10px; min-width: 0; }
.aa-t .ic { flex: 0 0 auto; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: #EEF2EA; color: #74896F; }
.aa-t .ic.important { background: #FBF5E6; color: #B08900; }
.aa-t b { display: block; font-weight: 600; word-break: break-word; }
.aa-t span { font-size: 12px; color: #9a9184; }
.aa-st { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; }
.aa-st.active { background: #E8EDE4; color: #40563C; }
.aa-st.scheduled { background: #ECF1F5; color: #5B7186; }
.aa-st.draft { background: #F3EEE5; color: #8A8177; }
.aa-st.expired, .aa-st.unpublished { background: #EEEDEA; color: #8A8177; }
.aa-m { color: #8A8177; white-space: nowrap; font-size: 13px; }
.aa-acts { display: flex; gap: 6px; justify-content: flex-end; flex-wrap: wrap; }
.aa-acts .btn { white-space: nowrap; }
.aa-acts .btn-line { background: #fff; color: #3F3A34; border: 1px solid #E9E1D6; }
.aa-empty { padding: 32px 16px; text-align: center; color: var(--muted); font-size: 13px; }
.aa-msg { margin: 0 0 12px; padding: 10px 14px; border-radius: 10px; background: #F3F6F1; border: 1px solid #DCE5D7; color: #4F6449; font-size: 13.5px; }
@media (max-width: 760px) {
  .aa-table thead { display: none; }
  .aa-table, .aa-table tbody, .aa-table tr, .aa-table td { display: block; width: 100%; box-sizing: border-box; }
  .aa-table tr { padding: 12px 16px; border-bottom: 1px solid #F3EEE5; }
  .aa-table td { padding: 3px 0; border: 0; }
  .aa-acts { justify-content: flex-start; margin-top: 6px; }
}
.af-ov { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(63, 58, 52, 0.38); }
.af-box { width: 100%; max-width: 920px; max-height: calc(100vh - 32px); overflow-y: auto; box-sizing: border-box; background: #FFFDFA; border-radius: 16px; box-shadow: 0 20px 50px rgba(0, 0, 0, 0.22); padding: 20px 22px; }
.af-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.af-head h3 { margin: 0; font-size: 18px; }
.af-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 22px; }
.af-f { display: block; margin-bottom: 12px; }
.af-f > span { display: block; font-size: 13px; color: #6b6358; margin-bottom: 5px; }
.af-f small { float: right; color: #A79E93; font-size: 12px; }
.af-box input[type=text], .af-box input[type=date], .af-box textarea { width: 100%; box-sizing: border-box; border: 1px solid #D9CFC2; border-radius: 10px; padding: 9px 12px; background: #fff; font: inherit; font-size: 14px; box-shadow: none; }
.af-box textarea { min-height: 110px; resize: vertical; line-height: 1.55; }
.af-box .bad { border-color: #E3B7AE !important; }
.af-err { color: #A65A4F; font-size: 12.5px; margin-top: 4px; }
.af-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.af-tog { display: inline-flex; border: 1px solid #E9E1D6; border-radius: 10px; overflow: hidden; }
.af-tog button { border: none; background: #fff; padding: 7px 14px; font: inherit; font-size: 13.5px; cursor: pointer; color: #3F3A34; display: inline-flex; gap: 6px; align-items: center; }
.af-tog button.on { background: #EEF2EA; color: #4F6449; font-weight: 600; }
.af-tog button.on.important { background: #FBF5E6; color: #866A2C; }
.af-chk { display: flex; align-items: flex-start; gap: 8px; font-size: 13.5px; margin: 4px 0 12px; cursor: pointer; }
.af-chk input { margin-top: 3px; accent-color: #74896F; }
.af-chk span small { display: block; color: #A79E93; font-size: 12px; }
.af-hint { font-size: 12px; color: #A79E93; margin-top: 4px; }
.af-prev { background: rgba(63, 58, 52, 0.1); border-radius: 14px; padding: 16px; }
.af-prev .an-mo { max-width: none; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12); }
.af-plbl { font-size: 12px; font-weight: 600; color: #8A8177; margin-bottom: 8px; }
.af-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; flex-wrap: wrap; }
.af-actions .btn-line { background: #fff; color: #3F3A34; border: 1px solid #E9E1D6; }
@media (max-width: 760px) { .af-grid, .af-row { grid-template-columns: 1fr; } }
`;

const STATE_TH = { active: 'แสดงอยู่', scheduled: 'รอเริ่ม', draft: 'ร่าง', expired: 'หมดอายุ', unpublished: 'ยกเลิกเผยแพร่' };
const TABS = [['all', 'ทั้งหมด'], ['active', 'แสดงอยู่'], ['scheduled', 'รอเริ่ม'], ['draft', 'ร่าง'], ['ended', 'จบแล้ว']];
const inTab = (a, tab) => tab === 'all' || (tab === 'ended' ? a.state === 'expired' || a.state === 'unpublished' : a.state === tab);
const todayIso = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const dateRange = (a) => `${thDate(`${a.start_date}T00:00:00+07:00`)} – ${a.end_date ? thDate(`${a.end_date}T00:00:00+07:00`) : 'ไม่กำหนด'}`;
const len = (s) => Array.from(s || '').length;

const EMPTY = { title: '', body: '', level: 'info', link_url: '', link_label: '', start_date: '', end_date: '', show_on_login: false };

function AnnouncementForm({ initial, onClose, onSaved }) {
  const editing = !!initial.announcement_id;
  const [f, setF] = useState({ ...EMPTY, start_date: todayIso(), ...initial });
  const [err, setErr] = useState({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e && e.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  // ตรวจในเบราว์เซอร์ก่อนส่ง (หลังบ้านตรวจซ้ำ)
  const check = () => {
    const e = {};
    if (!f.title.trim()) e.title = 'กรุณากรอกหัวข้อ';
    else if (len(f.title.trim()) > 80) e.title = 'หัวข้อต้องไม่เกิน 80 ตัวอักษร';
    if (!f.body.trim()) e.body = 'กรุณากรอกเนื้อหา';
    else if (len(f.body.trim()) > 500) e.body = 'เนื้อหาต้องไม่เกิน 500 ตัวอักษร';
    if (!f.start_date) e.start_date = 'กรุณาเลือกวันเริ่ม';
    if (f.end_date && f.start_date && f.end_date < f.start_date) e.end_date = 'วันสิ้นสุดต้องไม่ก่อนวันเริ่ม';
    const u = f.link_url.trim();
    if (u && !(/^\/(?!\/)\S*$/.test(u) || /^https:\/\/\S+$/i.test(u))) e.link_url = 'ลิงก์ต้องเป็นหน้าในแอป (ขึ้นต้นด้วย /) หรือขึ้นต้นด้วย https://';
    setErr(e);
    return !Object.keys(e).length;
  };

  const save = async (publish) => {
    if (busy || !check()) return;
    setBusy(true);
    setMsg('');
    try {
      const body = { ...f, title: f.title.trim(), body: f.body.trim(), link_url: f.link_url.trim(), link_label: f.link_label.trim() };
      let r;
      if (editing) {
        r = await api.adminUpdateAnnouncement(initial.announcement_id, body);
        if (publish && r.data.status !== 'published') r = await api.adminPublishAnnouncement(initial.announcement_id);
      } else {
        r = await api.adminCreateAnnouncement({ ...body, publish });
      }
      onSaved(r.message);
    } catch (e) {
      if (e.data && e.data.field) setErr({ [e.data.field]: e.message });
      else setMsg(e.message);
      setBusy(false);
    }
  };

  const published = editing && initial.status === 'published';
  const preview = { ...f, date: new Date().toISOString() };
  const field = (k) => (err[k] ? 'bad' : '');
  return (
    <div className="af-ov" onClick={() => !busy && onClose()}>
      <style>{annCss}</style>
      <div className="af-box" role="dialog" aria-modal="true" aria-labelledby="af-title" onClick={(e) => e.stopPropagation()} data-ann-form>
        <div className="af-head">
          <h3 id="af-title">{editing ? 'แก้ไขประกาศ' : 'สร้างประกาศ'}</h3>
          <button type="button" className="an-x" aria-label="ปิด" onClick={onClose} disabled={busy}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        {msg && <div className="alert">{msg}</div>}
        <div className="af-grid">
          <div>
            <div className="af-f">
              <span>ระดับ</span>
              <div className="af-tog">
                {['info', 'important'].map((lv) => (
                  <button key={lv} type="button" className={`${f.level === lv ? 'on' : ''} ${lv}`} onClick={() => set('level')(lv)} data-af-level={lv}><AnnIcon level={lv} size={15} />{LEVEL_TH[lv]}</button>
                ))}
              </div>
              <div className="af-hint">สำคัญ = เรื่องที่กระทบการใช้งาน เช่น ปิดปรับปรุง · ข้อมูล = เรื่องทั่วไป เช่น ฟีเจอร์ใหม่</div>
            </div>
            <label className="af-f">
              <span>หัวข้อ <small>{len(f.title)}/80</small></span>
              <input type="text" className={field('title')} value={f.title} onChange={set('title')} maxLength={80} data-af-title />
              {err.title && <div className="af-err">{err.title}</div>}
            </label>
            <label className="af-f">
              <span>เนื้อหา <small>{len(f.body)}/500</small></span>
              <textarea className={field('body')} value={f.body} onChange={set('body')} maxLength={500} data-af-body />
              {err.body && <div className="af-err">{err.body}</div>}
            </label>
            <div className="af-row">
              <label className="af-f">
                <span>แสดงตั้งแต่</span>
                <input type="date" className={field('start_date')} value={f.start_date} onChange={set('start_date')} data-af-start />
                {err.start_date && <div className="af-err">{err.start_date}</div>}
              </label>
              <label className="af-f">
                <span>ถึง (ไม่บังคับ)</span>
                <input type="date" className={field('end_date')} value={f.end_date} min={f.start_date || undefined} onChange={set('end_date')} data-af-end />
                {err.end_date ? <div className="af-err">{err.end_date}</div> : <div className="af-hint">ไม่เลือก = แสดงจนกว่าจะยกเลิกเผยแพร่</div>}
              </label>
            </div>
            <div className="af-row">
              <label className="af-f">
                <span>ลิงก์ (ไม่บังคับ)</span>
                <input type="text" className={field('link_url')} value={f.link_url} onChange={set('link_url')} placeholder="/transactions หรือ https://..." data-af-link />
                {err.link_url && <div className="af-err">{err.link_url}</div>}
              </label>
              <label className="af-f">
                <span>ข้อความปุ่มลิงก์</span>
                <input type="text" value={f.link_label} onChange={set('link_label')} maxLength={30} placeholder="ดูรายละเอียด" disabled={!f.link_url.trim()} />
              </label>
            </div>
            <label className="af-chk">
              <input type="checkbox" checked={f.show_on_login} onChange={set('show_on_login')} data-af-login />
              <span>แสดงที่หน้าเข้าสู่ระบบด้วย<small>สำหรับเรื่องที่คนที่ยังไม่เข้าสู่ระบบควรรู้ เช่น ปิดปรับปรุง</small></span>
            </label>
          </div>
          <div>
            <div className="af-plbl">ตัวอย่างที่ผู้ใช้เห็น (ป๊อปอัพตอนเปิดแอป)</div>
            <div className="af-prev" data-af-preview>
              <div className="an-mo">
                <div className={`an-bar ${f.level}`} />
                <AnnouncementCard a={preview} />
                <div className="an-ft"><span className="an-btns">{f.link_url.trim() ? <span className="btn btn-sm">{f.link_label.trim() || 'ดูรายละเอียด'}</span> : <span className="btn btn-sm">รับทราบ</span>}</span></div>
              </div>
            </div>
            <div className="af-hint" style={{ marginTop: 8 }}>
              ผู้ใช้เห็นป๊อปอัพครั้งเดียวต่อประกาศ และเปิดดูซ้ำได้จากกระดิ่งตลอดช่วงที่แสดง
              {published && ' · การแก้ไขประกาศที่เผยแพร่อยู่จะไม่ทำให้ป๊อปอัพขึ้นซ้ำกับคนที่เห็นแล้ว'}
            </div>
          </div>
        </div>
        <div className="af-actions">
          <button type="button" className="btn btn-line" onClick={onClose} disabled={busy}>ยกเลิก</button>
          {!published && <button type="button" className="btn btn-line" onClick={() => save(false)} disabled={busy} data-af-draft>บันทึกร่าง</button>}
          <button type="button" className="btn" onClick={() => save(true)} disabled={busy} data-af-publish>{busy ? 'กำลังบันทึก...' : published ? 'บันทึก' : 'เผยแพร่'}</button>
        </div>
      </div>
    </div>
  );
}

export default function AdminAnnouncements() {
  const [rows, setRows] = useState(null);
  const [tab, setTab] = useState('all');
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api.adminAnnouncements().then((r) => { setRows(r.data || []); setError(''); }).catch((e) => setError(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (fn, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    try {
      const r = await fn();
      setMsg(r.message || '');
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  const list = (rows || []).filter((a) => inTab(a, tab));
  const count = (k) => (rows || []).filter((a) => inTab(a, k)).length;

  return (
    <div data-admin-announcements>
      <style>{css}</style>
      <AdminHead
        icon={IconMegaphone}
        title="ประกาศ"
        popId="aa-info"
        info="ข้อความจากผู้ดูแลถึงผู้ใช้ทุกคน ผู้ใช้เห็นเป็นป๊อปอัพตอนเปิดแอป (ครั้งเดียวต่อประกาศ) และเปิดดูซ้ำได้จากกระดิ่ง เลือกแสดงที่หน้าเข้าสู่ระบบได้ ทุกการเปลี่ยนแปลงบันทึกลงบันทึกกิจกรรม"
      />
      {error && <div className="alert">{error}</div>}
      {msg && <div className="aa-msg" data-aa-msg>{msg}</div>}
      <div className="sp-card" style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 16, boxShadow: 'var(--shadow)' }}>
        <div className="aa-bar">
          {TABS.map(([k, label]) => (
            <button key={k} type="button" className={`aa-chip${tab === k ? ' on' : ''}`} onClick={() => setTab(k)} data-aa-tab={k}>{label} <i>{count(k)}</i></button>
          ))}
          <button type="button" className="btn btn-sm aa-new" onClick={() => setForm({})} data-aa-new><IconPlus size={15} />สร้างประกาศ</button>
        </div>
        {rows === null ? <div className="aa-empty">กำลังโหลด...</div> : list.length === 0 ? (
          <div className="aa-empty">{rows.length === 0 ? 'ยังไม่มีประกาศ กด "สร้างประกาศ" เพื่อเริ่ม' : 'ไม่มีประกาศในกลุ่มนี้'}</div>
        ) : (
          <table className="aa-table">
            <thead><tr><th>ประกาศ</th><th>สถานะ</th><th>ช่วงที่แสดง</th><th>เห็นแล้ว</th><th aria-hidden="true" /></tr></thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.announcement_id} data-aa-row={a.announcement_id}>
                  <td>
                    <div className="aa-t">
                      <span className={`ic ${a.level}`}><AnnIcon level={a.level} size={15} /></span>
                      <div style={{ minWidth: 0 }}>
                        <b>{a.title}</b>
                        <span>{LEVEL_TH[a.level]}{a.show_on_login ? ' · แสดงที่หน้าเข้าสู่ระบบ' : ''}{a.link_url ? ' · มีลิงก์' : ''}</span>
                      </div>
                    </div>
                  </td>
                  <td><span className={`aa-st ${a.state}`}>{STATE_TH[a.state] || a.state}</span></td>
                  <td className="aa-m">{dateRange(a)}</td>
                  <td className="aa-m">{a.status === 'draft' ? '–' : `${a.seen_count} คน`}</td>
                  <td>
                    <div className="aa-acts">
                      <button type="button" className="btn btn-sm btn-line" onClick={() => setForm(a)} data-aa-edit><IconEdit size={14} /> แก้ไข</button>
                      {a.status === 'published'
                        ? <button type="button" className="btn btn-sm btn-line" onClick={() => act(() => api.adminUnpublishAnnouncement(a.announcement_id), `ยกเลิกเผยแพร่ "${a.title}"?\nผู้ใช้จะไม่เห็นประกาศนี้อีก (เผยแพร่ใหม่ได้)`)} data-aa-unpublish>ยกเลิกเผยแพร่</button>
                        : <button type="button" className="btn btn-sm" onClick={() => act(() => api.adminPublishAnnouncement(a.announcement_id))} data-aa-publish>เผยแพร่</button>}
                      <button type="button" className="btn btn-sm btn-danger" aria-label="ลบ" title="ลบ" onClick={() => act(() => api.adminDeleteAnnouncement(a.announcement_id), `ลบประกาศ "${a.title}" ถาวร?`)} data-aa-delete><IconTrash size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {form && <AnnouncementForm initial={form} onClose={() => setForm(null)} onSaved={(m) => { setForm(null); setMsg(m || ''); load(); }} />}
    </div>
  );
}
