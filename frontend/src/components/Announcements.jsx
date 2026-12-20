import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';

// ประกาศจากผู้ดูแลระบบ
//  - AnnouncementPopup: ป๊อปอัพกลางจอ (มือถือเลื่อนขึ้นจากด้านล่าง) แสดงทีละอัน มี ถัดไป/ย้อนกลับ
//  - AnnouncementCenter: วางใน Layout โหลดประกาศที่ยังไม่เห็นแล้วเปิดป๊อปอัพเองตอนเปิดแอป
//    และเปิดอันที่เลือกจากกระดิ่ง (event 'announcements:open')
//  - LoginAnnouncements: กล่องประกาศที่หน้าเข้าสู่ระบบ
//  - AnnouncementCard: เนื้อหาประกาศ (ใช้ในหน้าแอดมินเพื่อดูตัวอย่างด้วย)

export const LEVEL_TH = { info: 'ข้อมูล', important: 'สำคัญ' };

const Svg = ({ size = 22, children }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const IconMegaphone = ({ size = 22 }) => <Svg size={size}><path d="M3 10v4h3l7 4V6L6 10z" /><path d="M17 9a4 4 0 0 1 0 6" /></Svg>;
const IconAlert = ({ size = 22 }) => <Svg size={size}><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17h.01" /></Svg>;
const IconX = ({ size = 18 }) => <Svg size={size}><path d="M6 6l12 12M18 6L6 18" /></Svg>;
export const AnnIcon = ({ level, size }) => (level === 'important' ? <IconAlert size={size} /> : <IconMegaphone size={size} />);

const thDay = (v) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' });
};
const isExternal = (url) => /^https:\/\//i.test(url || '');

export const annCss = `
.an-ov { position: fixed; inset: 0; z-index: 1100; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(63, 58, 52, 0.38); }
.an-mo { width: 100%; max-width: 440px; max-height: calc(100vh - 32px); display: flex; flex-direction: column; overflow: hidden; background: #FFFDFA; border-radius: 18px; box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25); }
.an-bar { height: 6px; flex: 0 0 6px; background: #9AAB91; }
.an-bar.important { background: #E8C66A; }
.an-in { padding: 20px 22px; overflow-y: auto; }
.an-hd { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 10px; }
.an-ic { width: 42px; height: 42px; flex: 0 0 42px; border-radius: 50%; display: grid; place-items: center; background: #EEF2EA; color: #74896F; }
.an-ic.important { background: #FBF5E6; color: #B08900; }
.an-tag { display: inline-block; font-size: 11.5px; font-weight: 600; border-radius: 999px; padding: 2px 9px; background: #EEF2EA; color: #5E7259; }
.an-tag.important { background: #FBF5E6; color: #866A2C; }
.an-ttl { margin: 3px 0 0; font-size: 18px; font-weight: 700; line-height: 1.35; color: #3F3A34; word-break: break-word; }
.an-x { margin-left: auto; border: none; background: none; padding: 4px; color: #A79E93; cursor: pointer; display: grid; place-items: center; }
.an-body { margin: 4px 0 14px; font-size: 14.5px; line-height: 1.65; color: #4A443D; white-space: pre-wrap; word-break: break-word; }
.an-meta { font-size: 12px; color: #A79E93; }
.an-ft { display: flex; align-items: center; gap: 10px; padding: 14px 22px; border-top: 1px solid #EFE8DE; background: #FBF8F2; }
.an-dots { display: flex; gap: 5px; }
.an-dots i { width: 7px; height: 7px; border-radius: 50%; background: #D9CFC2; }
.an-dots i.on { background: #74896F; }
.an-n { font-size: 12px; color: #A79E93; }
.an-btns { margin-left: auto; display: flex; gap: 8px; }
.an-btns .btn-line { background: #fff; color: #3F3A34; border: 1px solid #E9E1D6; }
@media (max-width: 600px) {
  .an-ov { align-items: flex-end; padding: 0; }
  .an-mo { max-width: none; border-radius: 18px 18px 0 0; max-height: 85vh; }
}
.an-box { display: flex; gap: 12px; align-items: flex-start; border: 1px solid #DCE5D7; background: #F3F6F1; color: #4F6449; border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; text-align: left; }
.an-box.important { background: #FBF5E6; border-color: #EEDFB8; color: #866A2C; }
.an-box .b { flex: 1; min-width: 0; }
.an-box b { display: block; color: #3F3A34; margin-bottom: 2px; }
.an-box .t { font-size: 13.5px; line-height: 1.5; white-space: pre-wrap; word-break: break-word; }
.an-box .x { border: none; background: none; padding: 2px; color: #A79E93; cursor: pointer; flex: 0 0 auto; }
.an-box a { color: #74896F; font-weight: 600; }
`;

// เนื้อหาประกาศ 1 อัน (ส่วนบนของป๊อปอัพ)
export function AnnouncementCard({ a, onClose }) {
  return (
    <div className="an-in">
      <div className="an-hd">
        <span className={`an-ic ${a.level}`}><AnnIcon level={a.level} /></span>
        <div style={{ minWidth: 0 }}>
          <span className={`an-tag ${a.level}`}>{LEVEL_TH[a.level] || LEVEL_TH.info}</span>
          <div className="an-ttl" id="an-title">{a.title || 'หัวข้อประกาศ'}</div>
        </div>
        {onClose && <button type="button" className="an-x" aria-label="ปิด" onClick={onClose} data-an-close><IconX /></button>}
      </div>
      <div className="an-body">{a.body || 'เนื้อหาประกาศ'}</div>
      <div className="an-meta">จากผู้ดูแลระบบ{a.date ? ` · ${thDay(a.date)}` : ''}</div>
    </div>
  );
}

// ป๊อปอัพประกาศ: items ทั้งหมดที่จะแสดง, onDone(ids ที่แสดงไปแล้ว)
export function AnnouncementPopup({ items, start = 0, onDone }) {
  const navigate = useNavigate();
  const [i, setI] = useState(start);
  const a = items[i];
  const last = i >= items.length - 1;
  const done = useCallback(() => onDone(items.map((x) => x.announcement_id)), [items, onDone]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') done(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [done]);
  if (!a) return null;
  const openLink = () => {
    done();
    if (isExternal(a.link_url)) window.open(a.link_url, '_blank', 'noopener,noreferrer');
    else navigate(a.link_url);
  };
  return (
    <div className="an-ov" data-an-popup>
      <style>{annCss}</style>
      <div className="an-mo" role="dialog" aria-modal="true" aria-labelledby="an-title">
        <div className={`an-bar ${a.level}`} />
        <AnnouncementCard a={a} onClose={done} />
        <div className="an-ft">
          {items.length > 1 && (
            <>
              <span className="an-dots" aria-hidden="true">{items.map((x, k) => <i key={x.announcement_id} className={k === i ? 'on' : ''} />)}</span>
              <span className="an-n">{i + 1} / {items.length}</span>
            </>
          )}
          <span className="an-btns">
            {i > 0 && <button type="button" className="btn btn-sm btn-line" onClick={() => setI(i - 1)} data-an-prev>ย้อนกลับ</button>}
            {a.link_url
              ? <button type="button" className="btn btn-sm" onClick={openLink} data-an-link>{a.link_label || 'ดูรายละเอียด'}</button>
              : null}
            {!last && <button type="button" className={`btn btn-sm${a.link_url ? ' btn-line' : ''}`} onClick={() => setI(i + 1)} data-an-next>ถัดไป</button>}
            {last && !a.link_url && <button type="button" className="btn btn-sm" onClick={done} data-an-ok>รับทราบ</button>}
          </span>
        </div>
      </div>
    </div>
  );
}

// หน้าที่ไม่เปิดป๊อปอัพเอง (กำลังกรอก/นำเข้าข้อมูล)
const QUIET_PATHS = [/^\/transactions\/import/, /^\/contact/];
const MAX_POPUP = 3;

export function AnnouncementCenter({ auto = true, ready = true }) {
  const location = useLocation();
  const [show, setShow] = useState(null); // { items, start }
  const checked = useRef(false); // เช็กครั้งเดียวต่อการเปิดแอป
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const markSeen = useCallback((ids) => {
    setShow(null);
    if (ids.length) api.markAnnouncementsSeen(ids).catch(() => {});
    window.dispatchEvent(new Event('announcements:refresh'));
  }, []);

  // เปิดแอป: แสดงประกาศที่ยังไม่เห็น (สูงสุด 3 อัน สำคัญก่อน) ครั้งเดียวต่อการเปิดหน้า
  useEffect(() => {
    if (!auto || !ready || checked.current) return undefined;
    if (QUIET_PATHS.some((re) => re.test(location.pathname))) return undefined;
    checked.current = true;
    api.getAnnouncements().then((r) => {
      if (!mounted.current) return;
      const unseen = (r.data || []).filter((a) => !a.seen).slice(0, MAX_POPUP);
      if (unseen.length) setShow({ items: unseen, start: 0 });
    }).catch(() => {});
    return undefined;
  }, [auto, ready, location.pathname]);

  // เปิดจากกระดิ่ง
  useEffect(() => {
    const onOpen = (e) => {
      const { items, id } = e.detail || {};
      if (!items || !items.length) return;
      const start = Math.max(0, items.findIndex((a) => String(a.announcement_id) === String(id)));
      setShow({ items, start });
    };
    window.addEventListener('announcements:open', onOpen);
    return () => window.removeEventListener('announcements:open', onOpen);
  }, []);

  if (!show) return null;
  return <AnnouncementPopup key={`${show.start}-${show.items.length}`} items={show.items} start={show.start} onDone={markSeen} />;
}

// กล่องประกาศที่หน้าเข้าสู่ระบบ (ปิดได้ จำไว้เฉพาะหน้านี้)
export function LoginAnnouncements() {
  const [items, setItems] = useState([]);
  const [hidden, setHidden] = useState([]);
  useEffect(() => {
    api.getLoginAnnouncements().then((r) => setItems(r.data || [])).catch(() => {});
  }, []);
  const list = items.filter((a) => !hidden.includes(a.announcement_id));
  if (!list.length) return null;
  return (
    <div data-login-ann>
      <style>{annCss}</style>
      {list.map((a) => (
        <div key={a.announcement_id} className={`an-box ${a.level}`}>
          <span style={{ flex: '0 0 auto', marginTop: 1 }}><AnnIcon level={a.level} size={18} /></span>
          <div className="b">
            <b>{a.title}</b>
            <div className="t">
              {a.body}
              {a.link_url && isExternal(a.link_url) && <>{' '}<a href={a.link_url} target="_blank" rel="noopener noreferrer">{a.link_label || 'ดูรายละเอียด'}</a></>}
            </div>
          </div>
          <button type="button" className="x" aria-label="ปิดประกาศ" onClick={() => setHidden((h) => [...h, a.announcement_id])}><IconX size={16} /></button>
        </div>
      ))}
    </div>
  );
}
