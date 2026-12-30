import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { IconBot, IconChat, IconClose, IconMore, IconSend, IconThumb } from './PlanIcons.jsx';

// ผู้ช่วยการเงิน: ปุ่มลอยมุมขวาล่าง + หน้าต่างแชต (มือถือเปิดเต็มจอ)
// ตัวเลขทุกตัวคำนวณที่ระบบจากข้อมูลของผู้ใช้ AI ช่วยแค่ทำความเข้าใจคำถามที่กฎจับไม่ได้
const QUIET_PATHS = ['/transactions/import', '/contact']; // หน้าที่มีปุ่มของตัวเองด้านล่าง ไม่แสดงปุ่มลอย
const CLIENT_TIMEOUT_MS = 25000;

const css = `
.ca-fab { position: fixed; right: 24px; bottom: 24px; z-index: 900; width: 56px; height: 56px; border: 0; border-radius: 50%; background: var(--primary, #8FA58A); color: #fff; display: grid; place-items: center; box-shadow: 0 6px 18px rgba(60, 80, 55, .3); cursor: pointer; }
.ca-fab:hover { background: var(--primary-dark, #74896F); }
.ca-fab { transition: transform .2s ease, opacity .2s ease; }
.ca-fab.away { transform: translateY(90px); opacity: 0; pointer-events: none; }
.ca-win { position: fixed; right: 24px; bottom: 92px; z-index: 950; width: 400px; height: min(620px, calc(100vh - 120px)); display: flex; flex-direction: column; overflow: hidden; background: #FFFDFA; border: 1px solid #E6DFD3; border-radius: 18px; box-shadow: 0 18px 48px rgba(0, 0, 0, .18); }
.ca-hd { display: flex; align-items: center; gap: 10px; padding: 12px 12px 12px 16px; border-bottom: 1px solid #F0EAE0; }
.ca-av { flex: 0 0 auto; width: 32px; height: 32px; border-radius: 50%; background: #E5ECE1; color: #5f7a58; display: grid; place-items: center; }
.ca-hd b { flex: 1; font-size: 15px; }
.ca-ib { border: 0; background: none; color: #9a9184; padding: 6px; border-radius: 8px; display: grid; place-items: center; cursor: pointer; }
.ca-ib:hover { background: #F3EEE6; color: #5f574d; }
.ca-menu { position: absolute; top: 52px; right: 12px; z-index: 2; min-width: 170px; padding: 6px; background: #fff; border: 1px solid #E9E1D6; border-radius: 12px; box-shadow: 0 8px 24px rgba(0, 0, 0, .12); }
.ca-menu button { display: block; width: 100%; padding: 9px 12px; border: 0; background: none; border-radius: 8px; font: inherit; font-size: 13.5px; text-align: left; color: #A65A4F; cursor: pointer; }
.ca-menu button:hover { background: #FBF1EE; }
.ca-body { flex: 1; overflow-y: auto; padding: 14px 14px 8px; display: flex; flex-direction: column; gap: 10px; font-size: 13.5px; }
.ca-me { align-self: flex-end; max-width: 82%; padding: 8px 12px; border-radius: 14px 14px 4px 14px; background: #E8EEE3; color: #33452f; white-space: pre-wrap; word-break: break-word; }
.ca-bot { align-self: flex-start; max-width: 90%; padding: 10px 12px; border-radius: 14px 14px 14px 4px; background: #fff; border: 1px solid #EEE7DC; line-height: 1.55; word-break: break-word; }
.ca-bot.notice { background: #FBF7EE; border-color: #F0E6CF; }
.ca-t { font-size: 13.5px; }
.ca-big { margin: 2px 0; font-size: 22px; font-weight: 700; }
.ca-big.over { color: #B0644F; }
.ca-sub { font-size: 12.5px; color: #6b6358; }
.ca-bar { height: 7px; margin: 4px 0 6px; overflow: hidden; border-radius: 4px; background: #F1ECE3; }
.ca-bar i { display: block; height: 100%; border-radius: 4px; background: #A9C0A2; }
.ca-bar i.warn { background: #D8B65E; }
.ca-bar i.over { background: #D9A48C; }
.ca-row { display: flex; justify-content: space-between; gap: 10px; font-size: 12.5px; }
.ca-row b { font-weight: 600; white-space: nowrap; }
.ca-row.muted { color: #9a9184; }
.ca-row span small { display: block; font-size: 11px; color: #A79E93; }
.ca-list { margin-top: 6px; display: flex; flex-direction: column; gap: 4px; }
.ca-verdict { margin-top: 6px; font-weight: 600; }
.ca-verdict.up { color: #A86A4F; }
.ca-note { margin-top: 6px; font-size: 11px; color: #A79E93; }
.ca-act { display: inline-flex; margin-top: 8px; padding: 5px 10px; border: 1px solid #E4DDD1; border-radius: 8px; background: #fff; font: inherit; font-size: 12px; color: #3F3A34; cursor: pointer; }
.ca-act:hover { background: #F7F3ED; }
.ca-rate { display: flex; gap: 2px; margin-top: 6px; }
.ca-rate button { border: 0; background: none; padding: 3px 5px; border-radius: 6px; color: #C2B9AC; cursor: pointer; display: grid; place-items: center; }
.ca-rate button:hover { color: #8a8275; background: #F5F1EA; }
.ca-rate button.on { color: #5f7a58; }
.ca-rate button.on.down { color: #B0644F; }
.ca-wait { display: flex; align-items: center; gap: 8px; color: #8a8275; font-size: 12.5px; }
.ca-dots { display: inline-flex; gap: 3px; }
.ca-dots i { width: 6px; height: 6px; border-radius: 50%; background: #B9CCB3; animation: ca-b 1.2s infinite ease-in-out; }
.ca-dots i:nth-child(2) { animation-delay: .15s; }
.ca-dots i:nth-child(3) { animation-delay: .3s; }
@keyframes ca-b { 0%, 80%, 100% { opacity: .35; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-2px); } }
.ca-cancel { border: 0; background: none; padding: 0; font: inherit; font-size: 12.5px; color: #A86A4F; text-decoration: underline; cursor: pointer; }
.ca-chips { display: flex; gap: 6px; overflow-x: auto; padding: 8px 14px 0; scrollbar-width: none; }
.ca-chips::-webkit-scrollbar { display: none; }
.ca-chips button { flex: 0 0 auto; padding: 6px 11px; border: 1px solid #DCE5D7; border-radius: 999px; background: #F4F7F1; color: #4F6449; font: inherit; font-size: 12px; white-space: nowrap; cursor: pointer; }
.ca-chips button:hover:not(:disabled) { background: #E8EEE3; }
.ca-chips button:disabled { opacity: .5; cursor: default; }
.ca-quota { padding: 6px 14px 0; font-size: 11.5px; color: #A79E93; }
.ca-in { display: flex; gap: 8px; padding: 10px 14px 14px; }
.ca-in input { flex: 1; min-width: 0; box-sizing: border-box; padding: 9px 12px; border: 1px solid #DDD4C8; border-radius: 12px; background: #fff; font: inherit; font-size: 13.5px; box-shadow: none; }
.ca-send { flex: 0 0 auto; width: 40px; height: 40px; border: 0; border-radius: 10px; background: var(--primary, #8FA58A); color: #fff; display: grid; place-items: center; cursor: pointer; }
.ca-send:disabled { opacity: .5; cursor: default; }
.ca-err { padding: 4px 14px 0; font-size: 12px; color: #A65A4F; }
.ca-bot.lv { position: relative; padding-left: 16px; }
.ca-bot.lv::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--lv, #9DB894); }
.ca-lv { display: inline-block; margin-bottom: 4px; padding: 2px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; }
.ca-lv.ok { background: #E6EFE2; color: #4F7A4A; } .ca-lv.near { background: #F7EDCB; color: #B08900; } .ca-lv.hit { background: #FBE3CF; color: #D0661A; } .ca-lv.over { background: #F8DDE4; color: #B8304F; }
.ca-h { margin: 2px 0 4px; font-size: 15px; font-weight: 700; }
.ca-hi { display: flex; gap: 8px; align-items: flex-start; padding: 6px 0; border-top: 1px dashed #EEE7DC; font-size: 13px; }
.ca-hi > i { flex: 0 0 9px; height: 9px; margin-top: 5px; border-radius: 50%; background: #D6CFC4; }
.ca-hi b { font-weight: 600; } .ca-hi small { display: block; font-size: 11.5px; color: #8A8177; }
.ca-choices { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.ca-choices button { padding: 5px 11px; border: 1px solid #DCE5D7; border-radius: 999px; background: #F4F7F1; color: #4F6449; font: inherit; font-size: 12px; cursor: pointer; }
.ca-choices button:hover:not(:disabled) { background: #E8EEE3; }
.ca-choices button.none { background: #fff; color: #8A8177; border-color: #E6DFD4; }
.ca-choices button.on { background: #8FA58A; border-color: #8FA58A; color: #fff; }
.ca-choices button:disabled:not(.on) { opacity: .45; cursor: default; }
.ca-learn { margin-top: 8px; padding: 6px 9px; border-radius: 9px; background: #F6F2FA; font-size: 11.5px; color: #6B5E8A; line-height: 1.5; }
.ca-learn.ml { background: #EEF4F8; color: #4E6A80; } .ca-learn.ml button { color: #5F87A6; }
.ca-learn button { margin-left: 4px; padding: 0; border: 0; background: none; font: inherit; color: #8B6FA8; text-decoration: underline; cursor: pointer; }
.ca-tip { margin-top: 8px; padding: 8px 10px; border-radius: 10px; background: #FBF4E8; font-size: 12.5px; color: #6B5200; }
.ca-freq { margin-top: 8px; padding: 8px 10px; border-radius: 10px; background: #F6F2FA; font-size: 12.5px; line-height: 1.5; }
.ca-freq b { display: block; font-size: 11px; color: #8B6FA8; }
.ca-alt { margin-top: 8px; padding: 8px 10px; border-radius: 10px; background: #FAF7F2; font-size: 12.5px; }
.ca-tb { width: 100%; margin-top: 6px; border-collapse: collapse; font-size: 12.5px; }
.ca-tb th { padding: 4px; font-size: 11.5px; font-weight: 600; color: #9a9184; text-align: right; }
.ca-tb td { padding: 6px 4px; border-top: 1px solid #F1ECE3; text-align: right; white-space: nowrap; }
.ca-tb th:first-child, .ca-tb td:first-child { text-align: left; white-space: normal; }
.ca-tb td small { display: block; font-size: 11px; color: #9a9184; }
.ca-tb td small.due { color: #B08900; }
.ca-dot { display: inline-block; width: 8px; height: 8px; margin-right: 5px; border-radius: 50%; }
.ca-bar2 { position: relative; height: 7px; margin: 6px 0 3px; overflow: hidden; border-radius: 4px; background: #F1ECE3; }
.ca-bar2 i { position: absolute; top: 0; bottom: 0; border-radius: 4px; }
.ca-rt { margin-top: 8px; font-size: 12.5px; font-weight: 600; }
.ca-row b.up { color: #B8304F; } .ca-row b.down { color: #4F7A4A; }
@media (max-width: 600px) {
  .ca-fab { right: 16px; bottom: 16px; width: 52px; height: 52px; }
  body.ca-has-fab .content { padding-bottom: 76px; } /* เลื่อนถึงท้ายหน้าแล้วปุ่มลอยไม่บังปุ่มสุดท้าย */
  .ca-win { inset: 0; width: auto; height: auto; border: 0; border-radius: 0; }
  .ca-in { padding-bottom: max(14px, env(safe-area-inset-bottom)); }
}
`;

const baht = (n) => {
  const v = Math.round((Number(n) + (Number(n) < 0 ? -Number.EPSILON : Number.EPSILON)) * 100) / 100;
  return `${v < 0 ? '-' : ''}฿${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};
const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const shortDate = (iso) => { const [, m, d] = String(iso).split('-').map(Number); return m ? `${d} ${TH_M[m - 1]}` : ''; };
const barTone = (pct) => (pct > 100 ? 'over' : pct >= 80 ? 'warn' : '');
const LV = { ok: '#9DB894', near: '#EBC345', hit: '#EE8A3C', over: '#D45C78' };
let seq = 0;
const localId = () => `local-${++seq}`;

function Answer({ m, onAction }) {
  const a = m.answer || { kind: 'text' };
  const acts = [...(a.action ? [a.action] : []), ...(a.actions || [])];
  const action = acts.length > 0 && <div>{acts.map((x) => <button type="button" key={x.label} className="ca-act" style={{ marginRight: 6 }} onClick={() => onAction(x)} data-ca-action>{x.label}</button>)}</div>;
  const note = a.note && <div className="ca-note">{a.note}</div>;
  if (a.kind === 'budget') {
    return (
      <>
        <div className="ca-t">{a.title}</div>
        <div className={`ca-big${a.over ? ' over' : ''}`} data-ca-value>{baht(a.value)}</div>
        <div className="ca-sub">{a.sub}</div>
        <div className="ca-bar"><i className={barTone(a.pct)} style={{ width: `${Math.min(100, a.pct)}%` }} /></div>
        {(a.items || []).map((it) => (
          <div key={it.name}>
            <div className="ca-row"><span>{it.name}</span><span>{it.left < 0 ? `เกิน ${baht(-it.left)}` : `เหลือ ${baht(it.left)}`}</span></div>
            <div className="ca-bar"><i className={barTone(it.pct)} style={{ width: `${Math.min(100, it.pct)}%` }} /></div>
          </div>
        ))}
        {a.more > 0 && <div className="ca-sub">และอีก {a.more} หมวด</div>}
        {note}{action}
      </>
    );
  }
  if (a.kind === 'amount') {
    return <><div className="ca-t">{a.title}</div><div className="ca-big" data-ca-value>{baht(a.value)}</div><div className="ca-sub">{a.sub}</div>{note}{action}</>;
  }
  if (a.kind === 'compare') {
    return (
      <>
        <div className="ca-t">{a.title}</div>
        <div className="ca-list">{a.rows.map((r) => <div key={r.label} className={`ca-row${r.muted ? ' muted' : ''}`}><span>{r.label}</span><b>{baht(r.value)}</b></div>)}</div>
        <div className={`ca-verdict${a.up ? ' up' : ''}`} data-ca-verdict>{a.verdict}</div>
        {note}{action}
      </>
    );
  }
  if (a.kind === 'rank') {
    return (
      <>
        <div className="ca-t">{a.title}</div>
        {a.items.map((it, i) => (
          <div key={it.name} style={{ marginTop: 4 }}>
            <div className="ca-row"><span>{i + 1}. {it.name}</span><b>{baht(it.value)} · {it.pct}%</b></div>
            <div className="ca-bar"><i style={{ width: `${it.pct}%` }} /></div>
          </div>
        ))}
        {note}{action}
      </>
    );
  }
  if (a.kind === 'items') {
    return (
      <>
        <div className="ca-t">{a.title}</div>
        <div className="ca-list">{a.items.map((it, i) => <div className="ca-row" key={i}><span>{it.name}<small>{[it.category, shortDate(it.date)].filter(Boolean).join(' · ')}</small></span><b>{baht(it.value)}</b></div>)}</div>
        {note}{action}
      </>
    );
  }
  if (a.kind === 'health') {
    return (
      <>
        {a.level_label && <span className={`ca-lv ${a.level}`} data-ca-level={a.level}>{a.level_label}</span>}
        <div className="ca-h">{a.title}</div>
        {a.sub && <div className="ca-sub" style={{ marginBottom: 4 }}>{a.sub}</div>}
        {(a.items || []).map((it) => (
          <div className="ca-hi" key={it.title} data-ca-health-item={it.level || 'none'}>
            <i style={it.level ? { background: LV[it.level] } : undefined} />
            <div><b>{it.title}</b>{it.sub && <small>{it.sub}</small>}</div>
          </div>
        ))}
        {a.tip && <div className="ca-tip"><b>{a.level === 'ok' ? 'แนะนำ:' : 'ควรทำก่อน:'}</b> {a.tip}</div>}
        {note}{action}
      </>
    );
  }
  if (a.kind === 'afford') {
    const b = a.bar;
    return (
      <>
        {a.level_label && <span className={`ca-lv ${a.level}`} data-ca-level={a.level}>{a.level_label}</span>}
        <div className="ca-h">{a.title}</div>
        {a.sub && <div className="ca-sub">{a.sub}</div>}
        {(a.rows || []).map((r) => <div className="ca-row" key={r.label}><span>{r.label}</span><b>{baht(r.value)}{r.extra ? ` (${r.extra})` : ''}</b></div>)}
        {b && b.limit > 0 && (
          <div className="ca-bar2" title="ส่วนสีอ่อน = ราคาที่จะซื้อ">
            <i style={{ left: 0, width: `${Math.min(100, (b.used / b.limit) * 100)}%`, background: '#9DB894' }} />
            <i style={{ left: `${Math.min(100, (b.used / b.limit) * 100)}%`, width: `${Math.max(0, Math.min(100 - (b.used / b.limit) * 100, (b.add / b.limit) * 100))}%`, background: '#C7D8C1' }} />
          </div>
        )}
        {a.alt && <div className="ca-alt">{a.alt}</div>}
        {note}{action}
      </>
    );
  }
  if (a.kind === 'installment_options') {
    return (
      <>
        <div className="ca-h">{a.title}</div>
        <div className="ca-sub">{a.sub}</div>
        <table className="ca-tb">
          <thead><tr><th>จำนวนงวด</th><th>งวดละ</th>{a.options.some((o) => o.load_pct !== null) && <th>ภาระผ่อนรวม</th>}</tr></thead>
          <tbody>{a.options.map((o) => (
            <tr key={o.months} data-ca-option={o.months}><td>{o.months} งวด</td><td>{baht(o.per)}</td>{o.load_pct !== null && <td><span className="ca-dot" style={{ background: LV[o.level] }} />{o.load_pct}%</td>}</tr>
          ))}</tbody>
        </table>
        {a.alt && <div className="ca-alt">{a.alt}</div>}
        {note}{action}
      </>
    );
  }
  if (a.kind === 'installments') {
    return (
      <>
        <div className="ca-sub">{a.title}</div>
        <div className="ca-big" data-ca-value>{baht(a.value)}</div>
        <div className="ca-sub">{a.sub}</div>
        {a.rows.length > 0 && (
          <table className="ca-tb">
            <thead><tr><th>รายการ</th><th>งวดละ</th><th>เหลือ</th></tr></thead>
            <tbody>{a.rows.map((r) => (
              <tr key={r.name}><td>{r.name}<small className={r.due ? 'due' : ''}>{r.due ? (r.due.overdue ? 'เลยกำหนดแล้ว' : `ครบกำหนด ${shortDate(r.due.date)}`) : [r.channel, r.last_month && `หมด ${r.last_month}`].filter(Boolean).join(' · ')}</small></td><td>{baht(r.per)}</td><td>{r.left_count} งวด</td></tr>
            ))}</tbody>
          </table>
        )}
        {a.more > 0 && <div className="ca-sub">และอีก {a.more} รายการ</div>}
        {note}{action}
      </>
    );
  }
  if (a.kind === 'insight') {
    return (
      <>
        <div className="ca-h">{a.title}</div>
        {a.sub && <div className="ca-sub">{a.sub}</div>}
        {a.alt && (a.rows || []).some((r) => r.text) && <div className="ca-alt">{a.alt}</div>}
        {a.rows_title && a.rows && a.rows.length > 0 && <div className="ca-rt">{a.rows_title}</div>}
        {(a.rows || []).map((r) => (
          <div className="ca-row" key={r.label}>
            <span>{r.label}</span>
            {r.text ? <b>{r.text}</b> : <b className={r.diff > 0 ? 'up' : 'down'}>{r.diff > 0 ? '+' : '−'}{baht(Math.abs(r.diff))}{r.pct !== null && r.pct !== undefined ? ` (${r.diff > 0 ? '+' : '−'}${Math.abs(r.pct)}%)` : ''}</b>}
          </div>
        ))}
        {a.alt && !(a.rows || []).some((r) => r.text) && <div className="ca-alt">{a.alt}</div>}
        {Array.isArray(a.freq) && a.freq.length > 0 && <div className="ca-freq" data-chat-freq><b>ซื้อถี่ขึ้น</b>{a.freq.map((t) => <div key={t}>{t}</div>)}</div>}
        {note}{action}
      </>
    );
  }
  if (a.kind === 'text_title') return <><div className="ca-h">{a.title}</div>{a.sub && <div className="ca-sub">{a.sub}</div>}{note}{action}</>;
  return <><div className="ca-t">{m.text}</div>{note}{action}</>;
}

export default function ChatAssistant({ user }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [messages, setMessages] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [quota, setQuota] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [menu, setMenu] = useState(false);
  const bodyRef = useRef(null);
  const inputRef = useRef(null);
  const abortRef = useRef(null);
  const [away, setAway] = useState(false); // มือถือ: เลื่อนลงแล้วซ่อนปุ่มลอยชั่วคราว (ไม่บังปุ่มในหน้า) เลื่อนขึ้นแล้วกลับมา

  const quiet = QUIET_PATHS.some((p) => location.pathname === p || location.pathname.startsWith(`${p}/`));
  const name = user && (user.nickname || user.display_name || user.first_name || '');
  const greeting = `สวัสดีค่ะ${name ? `คุณ${name}` : ''} วันนี้มีอะไรให้ช่วยไหมคะ`;

  const load = useCallback(() => {
    api.getChat().then((r) => {
      const d = r.data || {};
      setMessages(d.messages || []);
      setSuggestions(d.suggestions || []);
      setQuota({ left: d.quota_left, limit: d.quota_limit });
      setLoaded(true);
    }).catch((e) => { setErr(e.message); setLoaded(true); });
  }, []);

  useEffect(() => { if (open && !loaded) load(); }, [open, loaded, load]);
  // คลิกนอกหน้าต่างแชต (คอม/แท็บเล็ต) = ปิด — ประวัติยังอยู่ คำตอบที่รออยู่ยังมาถึงตามปกติ
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!e.target.closest('[data-chat-window], [data-chat-fab]')) setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);
  useEffect(() => { if (open && inputRef.current) inputRef.current.focus(); }, [open]);
  useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight; }, [messages, open]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { if (menu) setMenu(false); else setOpen(false); } };
    window.addEventListener('keydown', onKey);
    const small = window.matchMedia && window.matchMedia('(max-width: 600px)').matches;
    const prev = document.body.style.overflow;
    if (small) document.body.style.overflow = 'hidden'; // มือถือเปิดเต็มจอ: กันหน้าข้างหลังเลื่อน
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, menu]);
  useEffect(() => { setOpen(false); }, [quiet]);
  useEffect(() => {
    if (quiet) return undefined;
    document.body.classList.add('ca-has-fab');
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const small = window.matchMedia && window.matchMedia('(max-width: 600px)').matches;
      if (!small) { setAway(false); last = y; return; }
      if (y > last + 8 && y > 80) setAway(true);
      else if (y < last - 8) setAway(false);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); document.body.classList.remove('ca-has-fab'); };
  }, [quiet]);

  const send = async (raw) => {
    const q = String(raw || '').trim();
    if (!q || busy) return;
    setErr('');
    setText('');
    const tmpUser = { message_id: localId(), role: 'user', text: q };
    const tmpWait = { message_id: localId(), role: 'bot', waiting: true };
    setMessages((ms) => [...ms, tmpUser, tmpWait]);
    setBusy(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const timer = setTimeout(() => ctrl.abort(), CLIENT_TIMEOUT_MS);
    try {
      const r = await api.sendChat(q, ctrl.signal);
      const d = r.data;
      setMessages((ms) => ms.map((m) => (m.message_id === tmpUser.message_id ? d.user_message : m.message_id === tmpWait.message_id ? d.message : m)));
      if (d.suggestions) setSuggestions(d.suggestions);
      setQuota({ left: d.quota_left, limit: d.quota_limit });
    } catch (e) {
      const canceled = e && e.name === 'AbortError';
      setMessages((ms) => ms.map((m) => (m.message_id === tmpWait.message_id ? { message_id: tmpWait.message_id, role: 'bot', text: canceled ? 'ยกเลิกแล้วค่ะ ลองถามใหม่ได้เลยนะคะ' : e.message, answer: { kind: 'text', notice: 'busy' }, local: true } : m)));
    } finally {
      clearTimeout(timer);
      abortRef.current = null;
      setBusy(false);
    }
  };

  // รอบ 3: ผู้ใช้เลือกความหมายของคำถามที่ระบบไม่เข้าใจ → ระบบตอบ + จำไว้ใช้ครั้งหน้า
  const teach = async (m, intent) => {
    if (busy) return;
    setErr('');
    setBusy(true);
    const tmpWait = { message_id: localId(), role: 'bot', waiting: true };
    setMessages((ms) => [...ms.map((x) => (x.message_id === m.message_id ? { ...x, answer: { ...x.answer, chosen: intent } } : x)), tmpWait]);
    try {
      const r = await api.teachChat(m.message_id, intent);
      setMessages((ms) => ms.map((x) => (x.message_id === tmpWait.message_id ? r.data.message : x)));
      if (r.data.quota_limit !== undefined) setQuota({ left: r.data.quota_left, limit: r.data.quota_limit });
    } catch (e) {
      setMessages((ms) => ms.filter((x) => x.message_id !== tmpWait.message_id).map((x) => (x.message_id === m.message_id ? { ...x, answer: { ...x.answer, chosen: null } } : x)));
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  // "ไม่ใช่" ใต้คำตอบที่มาจากที่เคยสอน: เลิกจำ แล้วให้เลือกความหมายใหม่
  const unteach = async (m) => {
    if (busy) return;
    setErr('');
    try {
      const r = await api.unteachChat(m.message_id);
      setMessages((ms) => [...ms.map((x) => (x.message_id === m.message_id ? { ...x, answer: { ...x.answer, taught: { ...x.answer.taught, undo: false, undone: true } } } : x)), r.data.message]);
    } catch (e) {
      setErr(e.message);
    }
  };

  const rate = async (m, value) => {
    const next = m.rating === value ? 0 : value;
    setMessages((ms) => ms.map((x) => (x.message_id === m.message_id ? { ...x, rating: next } : x)));
    try { await api.rateChat(m.message_id, next); } catch { /* ไม่สำคัญพอจะแจ้ง */ }
  };

  const clear = async () => {
    setMenu(false);
    if (!window.confirm('ล้างประวัติแชตทั้งหมด?\nข้อความที่ลบแล้วกู้คืนไม่ได้')) return;
    try {
      await api.clearChat();
      setMessages([]);
    } catch (e) {
      setErr(e.message);
    }
  };

  // ปุ่มต่อยอด: ask = ถามต่อในแชต (เช่น "ดูแบบผ่อน") / ไม่งั้นเปิดหน้านั้น (state = เติมค่าในฟอร์มให้ ระบบไม่บันทึกเอง)
  const onAction = (x) => {
    if (x.ask) { send(x.ask); return; }
    // มือถือ หรือปุ่ม "ไปเพิ่มรายการ" (ต้องเห็นช่องเพิ่มรายการ): ปิดหน้าต่างแชต
    if ((x.state && x.state.quickText) || (window.matchMedia && window.matchMedia('(max-width: 600px)').matches)) setOpen(false);
    navigate(x.to, x.state ? { state: x.state } : undefined);
  };

  if (!user || user.policy_ok === false || quiet) return null;

  return (
    <>
      <style>{css}</style>
      {open && (
        <div className="ca-win" role="dialog" aria-label="ผู้ช่วยการเงิน" data-chat-window>
          <div className="ca-hd">
            <span className="ca-av"><IconBot size={18} /></span>
            <b>ผู้ช่วยการเงิน</b>
            <button type="button" className="ca-ib" aria-label="ตัวเลือก" onClick={() => setMenu((v) => !v)} data-chat-menu><IconMore size={18} /></button>
            <button type="button" className="ca-ib" aria-label="ปิด" onClick={() => setOpen(false)} data-chat-close><IconClose size={18} /></button>
            {menu && <div className="ca-menu"><button type="button" onClick={clear} data-chat-clear>ล้างประวัติแชต</button></div>}
          </div>
          <div className="ca-body" ref={bodyRef} onClick={() => menu && setMenu(false)}>
            <div className="ca-bot" data-chat-greeting>{greeting}</div>
            {messages.map((m) => (m.role === 'user' ? (
              <div className="ca-me" key={m.message_id} data-chat-me>{m.text}</div>
            ) : m.waiting ? (
              <div className="ca-bot" key={m.message_id} data-chat-wait>
                <div className="ca-wait"><span className="ca-dots"><i /><i /><i /></span>กำลังดูข้อมูลของคุณ… <button type="button" className="ca-cancel" onClick={() => abortRef.current && abortRef.current.abort()} data-chat-cancel>ยกเลิก</button></div>
              </div>
            ) : (
              <div className={`ca-bot${m.answer && m.answer.notice ? ' notice' : ''}${m.answer && m.answer.level ? ' lv' : ''}`} style={m.answer && m.answer.level ? { '--lv': LV[m.answer.level] } : undefined} key={m.message_id} data-chat-bot={(m.answer && m.answer.kind) || 'text'}>
                <Answer m={m} onAction={onAction} />
                {m.answer && Array.isArray(m.answer.choices) && (
                  <div className="ca-choices" data-chat-choices>
                    {m.answer.choices.map((c) => <button type="button" key={c.intent} className={`${c.intent === 'none' ? 'none' : ''}${m.answer.chosen === c.intent ? ' on' : ''}`} disabled={busy || !!m.answer.chosen || m.local} onClick={() => teach(m, c.intent)} data-chat-choice={c.intent}>{c.label}</button>)}
                  </div>
                )}
                {m.answer && m.answer.taught && (
                  <div className={`ca-learn${m.answer.taught.kind === 'ml' ? ' ml' : ''}`} data-chat-learn={m.answer.taught.kind || 'taught'}>{m.answer.taught.undone ? (m.answer.taught.kind === 'ml' ? 'รับทราบค่ะ ระบบเดาผิด' : 'เลิกจำแบบนี้แล้ว') : m.answer.taught.text}{m.answer.taught.undo && !m.answer.taught.undone && <button type="button" onClick={() => unteach(m)} data-chat-unteach>ไม่ใช่</button>}</div>
                )}
                {!m.local && !(m.answer && (m.answer.notice || m.answer.choices)) && (
                  <div className="ca-rate">
                    <button type="button" className={m.rating === 1 ? 'on' : ''} aria-label="คำตอบนี้มีประโยชน์" aria-pressed={m.rating === 1} onClick={() => rate(m, 1)} data-chat-up><IconThumb size={14} /></button>
                    <button type="button" className={`down${m.rating === -1 ? ' on' : ''}`} aria-label="คำตอบนี้ไม่ตรง" aria-pressed={m.rating === -1} onClick={() => rate(m, -1)} data-chat-down><IconThumb down size={14} /></button>
                  </div>
                )}
              </div>
            )))}
          </div>
          {suggestions.length > 0 && (
            <div className="ca-chips" data-chat-chips>
              {suggestions.map((s) => <button type="button" key={s} onClick={() => send(s)} disabled={busy}>{s}</button>)}
            </div>
          )}
          {quota && quota.left > 0 && quota.left <= 3 && <div className="ca-quota" data-chat-quota>วันนี้ใช้ AI ได้อีก {quota.left} ครั้ง · คำถามพื้นฐานถามได้ไม่จำกัด</div>}
          {err && <div className="ca-err" role="alert">{err}</div>}
          <form className="ca-in" onSubmit={(e) => { e.preventDefault(); send(text); }}>
            <input ref={inputRef} type="text" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="พิมพ์คำถาม เช่น เดือนนี้ใช้ค่ากาแฟไปเท่าไหร่" aria-label="คำถาม" data-chat-input />
            <button type="submit" className="ca-send" disabled={busy || !text.trim()} aria-label="ส่ง" data-chat-send><IconSend size={17} /></button>
          </form>
        </div>
      )}
      {!(open && window.matchMedia && window.matchMedia('(max-width: 600px)').matches) && (
        <button type="button" className={`ca-fab${away && !open ? ' away' : ''}`} aria-label={open ? 'ปิดผู้ช่วยการเงิน' : 'เปิดผู้ช่วยการเงิน'} aria-expanded={open} onClick={() => setOpen((v) => !v)} data-chat-fab>
          {open ? <IconClose size={22} /> : <IconChat size={24} />}
        </button>
      )}
    </>
  );
}
