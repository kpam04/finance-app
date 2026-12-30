import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { AdminHead } from './adminUi.jsx';
import { IconChart, IconDownload } from '../../components/PlanIcons.jsx';
import { thDate, thDayKey } from '../../utils/adminFormat.js';

// สถิติ (เจ้าของ + แอดมิน): แท็บ AI / คำร้อง, ช่วง 7 วัน / 30 วัน / ทั้งหมด, ดาวน์โหลด CSV
// ตัวเลขรวมทั้งระบบ ไม่มีข้อมูลการเงิน ข้อความ หรือตัวตนของผู้ใช้
const css = `
.st-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 14px; }
.st-tabs { display: inline-flex; gap: 4px; padding: 3px; border: 1px solid var(--border); border-radius: 12px; background: #F6F2EC; }
.st-tab { border: 0; background: none; padding: 7px 16px; border-radius: 9px; font: inherit; font-size: 14px; color: #6b6358; cursor: pointer; }
.st-tab.on { background: #fff; color: #3d3a35; font-weight: 700; box-shadow: 0 1px 2px rgba(0,0,0,.06); }
.st-rg { margin-left: auto; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.st-chip { padding: 6px 12px; border: 1px solid var(--border); border-radius: 999px; background: #fff; font: inherit; font-size: 12.5px; color: #6b6358; cursor: pointer; }
.st-chip.on { background: #E8EDE4; border-color: #D7E1D1; color: #40563C; font-weight: 700; }
.st-csv { display: inline-flex; align-items: center; gap: 6px; background: #fff; color: #3F3A34; border: 1px solid #E9E1D6; white-space: nowrap; }
.st-cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-bottom: 14px; }
.st-k { min-width: 0; padding: 14px 16px; background: var(--card); border: 1px solid var(--border); border-radius: 16px; box-shadow: var(--shadow); }
.st-k .t { font-size: 13px; color: #6b6358; }
.st-k .v { margin: 6px 0 2px; font-size: 26px; font-weight: 700; }
.st-k .v small { margin-left: 4px; font-size: 13px; font-weight: 400; color: #8a8275; }
.st-k .s { font-size: 12px; color: #9a9184; }
.st-g { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 14px; align-items: start; }
.st-g.st-eq { align-items: stretch; } /* แท็บ AI: การ์ดในแถวเดียวกันสูงเท่ากัน ไม่เหลือช่องว่างใต้การ์ด */
.st-g2 { margin-top: 14px; }
.st-col { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.st-box { min-width: 0; padding: 16px 18px; background: var(--card); border: 1px solid var(--border); border-radius: 16px; box-shadow: var(--shadow); }
.st-box + .st-box.full { margin-top: 14px; }
.st-ct { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; margin-bottom: 10px; font-size: 15px; font-weight: 700; }
.st-ct small { margin-left: auto; font-size: 12px; font-weight: 400; color: #9a9184; }
.st-sub { margin-top: 18px; }
.st-t { width: 100%; border-collapse: collapse; font-size: 13px; }
.st-t th { padding: 6px 8px; font-size: 12px; font-weight: 600; color: #9a9184; text-align: right; white-space: nowrap; }
.st-t td { padding: 9px 8px; border-top: 1px solid #F1ECE3; text-align: right; white-space: nowrap; }
.st-t th:first-child, .st-t td:first-child { text-align: left; white-space: normal; }
.st-t td b { font-weight: 600; }
.st-t td span { display: block; font-size: 11.5px; color: #9a9184; }
.st-t tr.st-rowtip { outline: none; cursor: default; }
.st-t tr.st-rowtip td:first-child { position: relative; }
.st-t tr.st-rowtip:hover td, .st-t tr.st-rowtip:focus td { background: #FAF6EF; }
.st-rtbox { display: none; position: absolute; bottom: calc(100% - 4px); left: 8px; z-index: 5; min-width: 200px; padding: 7px 11px; border-radius: 10px; background: #3F3A34; color: #fff; font-size: 12px; font-weight: 400; white-space: nowrap; box-shadow: 0 6px 16px rgba(0,0,0,.18); pointer-events: none; }
.st-t tr.st-rowtip:hover .st-rtbox, .st-t tr.st-rowtip:focus .st-rtbox { display: block; }
.st-rtbox div { display: flex; gap: 12px; padding: 2px 0; } .st-rtbox small { min-width: 82px; color: #CFC6B9; font-size: 11.5px; }
.st-split { display: flex; height: 14px; margin: 8px 0; overflow: hidden; border-radius: 7px; background: #F1ECE3; }
.st-split i { display: block; height: 100%; }
.st-rt { display: grid; grid-template-columns: 110px minmax(0, 1fr); gap: 12px; align-items: center; padding: 6px 0 8px; border-bottom: 1px dashed #EEE7DC; font-size: 13px; }
.st-rt .st-split { margin: 4px 0 6px; }
.st-split.tip { position: relative; overflow: visible; height: 16px; cursor: default; outline: none; }
.st-split.tip > i:first-child { border-radius: 8px 0 0 8px; } .st-split.tip > i:last-of-type { border-radius: 0 8px 8px 0; } .st-split.tip > i:only-of-type { border-radius: 8px; }
.st-split.tip:hover > i, .st-split.tip:focus > i { filter: brightness(0.96); }
.st-tipbox { display: none; position: absolute; bottom: calc(100% + 8px); left: 50%; transform: translateX(-50%); z-index: 5; min-width: 220px; padding: 8px 11px; border-radius: 10px; background: #3F3A34; color: #fff; font-size: 12px; box-shadow: 0 6px 16px rgba(0,0,0,.18); pointer-events: none; }
.st-split.tip:hover .st-tipbox, .st-split.tip:focus .st-tipbox { display: block; }
.st-tipbox div { display: flex; align-items: center; gap: 6px; padding: 2px 0; white-space: nowrap; }
.st-tipbox div i { flex: 0 0 9px; height: 9px; border-radius: 2px; }
.st-tipbox div b { margin-left: auto; padding-left: 14px; font-weight: 600; }
@media (max-width: 560px) { .st-rt { grid-template-columns: 1fr; gap: 0; } }
.st-lg { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; color: #6b6358; }
.st-lg i { display: inline-block; width: 10px; height: 10px; margin-right: 5px; border-radius: 2px; vertical-align: -1px; }
.st-hb { display: grid; grid-template-columns: 104px minmax(0, 1fr) 72px; gap: 10px; align-items: center; margin: 7px 0; font-size: 13px; }
.st-hb .tr { height: 12px; overflow: hidden; border-radius: 6px; background: #F1ECE3; }
.st-hb .tr i { display: block; height: 100%; border-radius: 6px; background: #A9C0A2; }
.st-hb .tr i.gold { background: #D8B65E; }
.st-hb .tr i.gray { background: #D6CFC4; }
.st-hb .n { text-align: right; font-size: 12.5px; color: #6b6358; white-space: nowrap; }
.st-hb .muted { color: #9a9184; }
.st-bars { display: flex; align-items: flex-end; gap: 3px; height: 130px; border-bottom: 1px solid #EFE9DF; }
.st-bars > div { flex: 1; min-width: 0; height: 100%; display: flex; flex-direction: column-reverse; }
.st-bars i { display: block; flex: 0 0 auto; }
.st-bl { display: flex; gap: 3px; margin-top: 4px; font-size: 10.5px; color: #9a9184; }
.st-bl span { flex: 1; min-width: 0; text-align: center; white-space: nowrap; overflow: visible; }
.st-empty { padding: 22px 0; text-align: center; font-size: 13px; color: var(--muted); }
.st-pages td:last-child { color: #6b6358; }
.st-note { margin-top: 10px; font-size: 12px; color: #A79E93; }
@media (max-width: 1100px) { .st-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); } .st-g { grid-template-columns: 1fr; } }
@media (max-width: 560px) { .st-cards { grid-template-columns: 1fr; } .st-rg { margin-left: 0; } .st-t th:nth-child(5), .st-t td:nth-child(5) { display: none; } }
`;

const C = { green: '#A9C0A2', greenLight: '#B9CCB3', blue: '#9DB4C8', blueLight: '#C9D6E2', gray: '#D6CFC4', red: '#E4BFB4', sand: '#D9B77E' };
const RANGES = [['7', '7 วัน'], ['30', '30 วัน'], ['all', 'ทั้งหมด']];
const TASK_TH = { 'parse-text': ['แปลงข้อความ', 'พิมพ์ / พูด'], 'parse-receipt': ['อ่านใบเสร็จ', 'OCR'], 'plan-advice': ['คำแนะนำหน้าวางแผน', ''], 'ticket-classify': ['จำแนกคำร้อง', ''], chat: ['ผู้ช่วยแชต', 'เฉพาะคำถามที่ส่งให้ AI'] };
const FAIL_TH = { 'parse-receipt': 'อ่านไม่สำเร็จ', 'plan-advice': 'AI ไม่สำเร็จ (ใช้คำแนะนำของระบบ)', 'ticket-classify': 'AI ไม่สำเร็จ', chat: 'AI ไม่สำเร็จ' };
const BASIS_LONG = { unedited: 'ยืนยันโดยไม่ต้องแก้', liked: 'ผู้ใช้กดถูกใจ', match: 'ตรงกับที่แอดมินเลือก' };
const BASIS_UNIT = { unedited: 'รายการ', liked: 'คะแนน', match: 'คำร้อง' };
const BASIS_TH = { unedited: 'ไม่ต้องแก้', liked: 'ชอบ', match: 'ตรงกับแอดมิน' };
const FIELD_TH = { category: 'หมวด', note: 'บันทึกช่วยจำ', amount: 'ยอดเงิน', date: 'วันที่' };
const CAT_TH = { ai_misread: 'AI อ่านผิด', bug: 'บั๊ก', ux: 'ใช้งานยาก', feature: 'ฟีเจอร์ใหม่', other: 'อื่น ๆ' };
const TYPE_TH = { problem: 'แจ้งปัญหา', suggestion: 'ข้อเสนอแนะ', other: 'อื่น ๆ' };
const PAGE_TH = {
  '/dashboard': 'แดชบอร์ด', '/transactions': 'รายการ', '/transactions/import': 'นำเข้ารายการ', '/budgets': 'งบประมาณ',
  '/plan': 'วางแผน', '/recurring': 'รายการประจำ', '/categories': 'หมวดหมู่', '/profile': 'โปรไฟล์', '/contact': 'ติดต่อเรา',
};
const pageName = (p) => PAGE_TH[p] || (p.startsWith('/contact/') ? 'ติดต่อเรา' : p);

const num = (n) => (n == null ? '–' : Number(n).toLocaleString('en-US'));
const pctTxt = (p) => (p == null ? '–' : `${Number.isInteger(p) ? p : p.toFixed(1)}%`);
const sec = (ms) => (ms == null ? null : ms / 1000);
const secTxt = (ms) => (ms == null ? '–' : `${(ms / 1000).toFixed(1)} วิ`);
// ระยะเวลาจากชั่วโมง: < 1 ชม. เป็นนาที, < 48 ชม. เป็นชั่วโมง, มากกว่านั้นเป็นวัน
function dur(h) {
  if (h == null) return { v: '–', u: '' };
  if (h < 1) return { v: String(Math.max(1, Math.round(h * 60))), u: 'นาที' };
  if (h < 48) return { v: h.toFixed(1), u: 'ชม.' };
  return { v: (h / 24).toFixed(1), u: 'วัน' };
}
const dayLabel = (k) => { const d = Number(k.slice(8, 10)); return String(d); };
const rangeLabel = (series) => (series.length ? `${thDate(`${series[0].date}T12:00:00+07:00`)} – ${thDate(`${thDayKey(Date.now())}T12:00:00+07:00`)}` : '');

function Card({ t, v, u, s }) {
  return <div className="st-k"><div className="t">{t}</div><div className="v">{v}{u && <small>{u}</small>}</div>{s && <div className="s">{s}</div>}</div>;
}

// ข้อความรองของแถวในตาราง: ไม่แสดงใต้ตัวหนังสือ ชี้เมาส์ที่แถว (หรือแตะบนมือถือ) จึงขึ้นกล่องรวมข้อมูลรองของแถวนั้น
const rowTip = (rows) => (rows.some(([, v]) => v) ? { className: 'st-rowtip', tabIndex: 0 } : {});
const rowInfo = (t) => [
  t.kind === 'parse-text' ? ['ช่องทาง', `พิมพ์ ${t.typed} · พูด ${t.voice}`] : t.kind === 'parse-receipt' ? ['วิธีอ่าน', 'OCR'] : t.kind === 'chat' ? ['นับเฉพาะ', 'คำถามที่ส่งให้ AI'] : ['', ''],
  ['ความแม่นวัดจาก', t.accuracy && t.accuracy.n ? `${BASIS_LONG[t.accuracy.basis]} (จาก ${num(t.accuracy.n)} ${BASIS_UNIT[t.accuracy.basis]})` : ''],
];
// เดิมหัวตารางเขียน "ความแม่น = ไม่ต้องแก้ / ชอบ / ตรงกับแอดมิน" — ย้ายคำอธิบายมาไว้ในกล่องของแต่ละแถว
function rowTipBox(rows) {
  const list = rows.filter(([, v]) => v);
  if (!list.length) return null;
  return <div className="st-rtbox" role="tooltip">{list.map(([k, v]) => <div key={k}><small>{k}</small>{v}</div>)}</div>;
}

function Split({ parts, tip = false }) {
  const total = parts.reduce((a, p) => a + p.n, 0);
  if (!total) return <div className="st-empty">ยังไม่มีข้อมูล</div>;
  return (
    <>
      {/* tip: ไม่มีคำอธิบายใต้แถบ ชี้เมาส์ (หรือแตะบนมือถือ) ที่แถบ จะเห็นข้อมูลทุกส่วนของแถบนั้น */}
      <div className={`st-split${tip ? ' tip' : ''}`} {...(tip ? { tabIndex: 0 } : {})}>
        {parts.filter((p) => p.n).map((p) => <i key={p.label} style={{ width: `${(p.n / total) * 100}%`, background: p.color }} title={tip ? undefined : `${p.label} ${p.n}`} />)}
        {tip && (
          <div className="st-tipbox" role="tooltip">
            {parts.filter((p) => p.n).map((p) => <div key={p.label}><i style={{ background: p.color }} />{p.label}<b>{p.n.toLocaleString('en-US')} ครั้ง ({Math.round((p.n / total) * 100)}%)</b></div>)}
          </div>
        )}
      </div>
      {!tip && <div className="st-lg">{parts.map((p) => <span key={p.label}><i style={{ background: p.color }} />{p.label} {p.suffix ? `${Math.round((p.n / total) * 100)}%` : p.n}</span>)}</div>}
    </>
  );
}

// กราฟแท่งซ้อน (ค่า = [{ n, color, label }] ต่อช่อง)
function Bars({ series, stacks, height = 130 }) {
  const max = Math.max(1, ...series.map((b) => stacks.reduce((a, s) => a + (b[s.key] || 0), 0)));
  const every = Math.max(1, Math.ceil(series.length / 8));
  const weekly = series[0] && series[0].unit === 'week';
  return (
    <>
      <div className="st-bars" style={{ height }}>
        {series.map((b) => {
          const tip = `${weekly ? 'สัปดาห์ของ ' : ''}${thDate(`${b.date}T12:00:00+07:00`)}: ${stacks.map((s) => `${s.label} ${b[s.key] || 0}`).join(' · ')}`;
          const topKey = [...stacks].reverse().find((s) => b[s.key]);
          return (
            <div key={b.date} title={tip}>
              {stacks.map((s) => (b[s.key] ? <i key={s.key} style={{ height: `${(b[s.key] / max) * 100}%`, background: s.color, borderRadius: topKey === s ? '3px 3px 0 0' : 0 }} /> : null))}
            </div>
          );
        })}
      </div>
      <div className="st-bl">{series.map((b, i) => <span key={b.date}>{i % every === 0 ? (weekly ? thDate(`${b.date}T12:00:00+07:00`).replace(/ \d{4}$/, '') : dayLabel(b.date)) : ''}</span>)}</div>
      <div className="st-lg" style={{ marginTop: 8 }}>{stacks.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}</div>
    </>
  );
}

function AiTab({ d }) {
  const c = d.cards;
  const maxEdit = Math.max(...d.edits.map((e) => e.pct || 0), 1);
  // ตัวสำรอง (Gemini) ปิดใช้แล้ว: แสดงคอลัมน์ "ใช้ตัวสำรอง" เฉพาะเมื่อช่วงที่เลือกมีข้อมูลเก่าที่เคยใช้
  const hasFallback = d.tasks.some((t) => t.fallback > 0);
  return (
    <>
      <div className="st-cards">
        <Card t="เรียกใช้ AI ทั้งหมด" v={num(c.total)} u="ครั้ง" s={`จากผู้ใช้ ${c.users} คน${c.rejected ? ` · ไม่นับที่ติดโควตา ${c.rejected} ครั้ง` : ''}`} />
        <Card t="สำเร็จ" v={c.ok_pct == null ? '–' : pctTxt(c.ok_pct).replace('%', '')} u={c.ok_pct == null ? '' : '%'} s={c.fallback_ok ? `รวมที่ใช้ตัวสำรองแล้วสำเร็จ ${c.fallback_ok} ครั้ง` : ''} />
        <Card t="เวลาตอบเฉลี่ย" v={c.avg_ms == null ? '–' : sec(c.avg_ms).toFixed(1)} u={c.avg_ms == null ? '' : 'วินาที'} s={c.p90_ms ? `9 ใน 10 ครั้งเร็วกว่า ${sec(c.p90_ms).toFixed(1)} วินาที` : ''} />
        <Card t="ยืนยันโดยไม่ต้องแก้" v={c.unedited_pct == null ? '–' : pctTxt(c.unedited_pct).replace('%', '')} u={c.unedited_pct == null ? '' : '%'} s={c.confirmed ? `จาก ${num(c.confirmed)} รายการที่ AI อ่านให้` : 'ยังไม่มีรายการที่ยืนยัน'} />
      </div>
      <div className="st-g st-eq">
        <div className="st-box" data-st-tasks>
          <div className="st-ct">แยกตามงาน</div>
          {d.tasks.length === 0 && !(d.terms && (d.terms.used || d.terms.learned)) ? <div className="st-empty">ยังไม่มีการเรียกใช้ AI ในช่วงนี้</div> : (
            <table className="st-t">
              <thead><tr><th>งาน</th><th>ใช้ AI</th><th>ครั้ง</th><th>สำเร็จ</th>{hasFallback && <th>ใช้ตัวสำรอง</th>}<th>เวลาเฉลี่ย</th><th>ความแม่น</th></tr></thead>
              <tbody>
                {d.tasks.map((t) => (
                  <tr key={t.kind} data-st-task={t.kind} {...rowTip(rowInfo(t))}>
                    <td><b>{TASK_TH[t.kind][0]}</b>{rowTipBox(rowInfo(t))}</td>
                    <td data-st-use-ai>{t.use_ai && t.use_ai.all ? pctTxt(Math.round((t.use_ai.sent / t.use_ai.all) * 1000) / 10) : '–'}</td>
                    <td>{num(t.total)}</td>
                    <td>{t.total ? pctTxt(t.ok_pct) : '–'}</td>
                    {hasFallback && <td>{t.fallback || '–'}</td>}
                    <td>{secTxt(t.avg_ms)}</td>
                    <td>{t.accuracy && t.accuracy.n ? pctTxt(t.accuracy.pct) : <span>ยังไม่มีข้อมูล</span>}</td>
                  </tr>
                ))}
                {d.terms && (d.terms.used > 0 || d.terms.learned > 0) && (
                  <tr data-st-task="terms" {...rowTip([['คำที่จำได้', '1']])}>
                    <td><b>คำที่ระบบเรียนรู้</b>{rowTipBox([
                      ['คำที่จำได้', `${num(d.terms.learned)} คำ จากผู้ใช้ ${num(d.terms.users)} คน${d.terms.learned_new ? ` · ใหม่ในช่วงนี้ ${num(d.terms.learned_new)}` : ''}`],
                      ['ความแม่นวัดจาก', d.terms.used ? `ใช้หมวดที่ระบบเลือก (จาก ${num(d.terms.used)} ครั้ง)` : ''],
                    ])}</td>
                    <td>–</td>
                    <td>{num(d.terms.used)}</td>
                    <td>–</td>
                    {hasFallback && <td>–</td>}
                    <td>–</td>
                    <td>{d.terms.used ? pctTxt(d.terms.kept_pct) : <span>ยังไม่มีข้อมูล</span>}</td>
                  </tr>
                )}
                {/* คำถามที่ผู้ใช้สอนแชต (รอบ 3): นับจำนวนอย่างเดียว ไม่มีตัวข้อความ */}
                {d.terms && d.terms.phrases && d.terms.phrases.count > 0 && (
                  <tr data-st-task="phrases" {...rowTip([['x', '1']])}>
                    <td><b>คำถามที่ผู้ใช้สอนแชต</b>{rowTipBox([['สอนไว้', `${num(d.terms.phrases.count)} แบบ จากผู้ใช้ ${num(d.terms.phrases.users)} คน`], ['ครั้ง', 'จำนวนครั้งที่ใช้ตอบ (ทั้งหมด ไม่ขึ้นกับช่วงที่เลือก)']])}</td>
                    <td>0%</td>
                    <td>{num(d.terms.phrases.uses)}</td>
                    <td>–</td>
                    {hasFallback && <td>–</td>}
                    <td>–</td>
                    <td><span>ไม่วัด</span></td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
          {d.terms && d.terms.used > 0 && <div className="st-note" style={{ marginTop: 8, fontSize: 12, color: '#9a9184' }}>คำที่ระบบเรียนรู้: “ครั้ง” = ระบบเลือกหมวดจากคำที่จำได้ ไม่ได้เรียก AI</div>}
        </div>
        <div className="st-box">
          <div className="st-ct">ใครเป็นผู้ตอบ<small>แยกตามงาน</small></div>
          {/* แยกแถบละงาน (เดิมรวมทุกงานเป็นแถบเดียว ไม่รู้ว่ากฎทำงานไหน) — สีทราย = กฎ */}
          {d.tasks.length === 0 ? <div className="st-empty">ยังไม่มีข้อมูล</div> : d.tasks.map((t) => {
            const b = t.by || { typhoon: 0, gemini: 0, rules: 0, failed: 0 };
            const parts = [
              ...(t.kind === 'chat' ? [{ label: 'กฎตอบเอง', n: b.rules, color: C.sand, suffix: true }, { label: 'ML ในระบบทาย', n: b.ml || 0, color: C.blue, suffix: true }] : []),
              { label: t.kind === 'chat' ? 'AI ช่วยอ่านคำถาม' : 'Typhoon', n: b.typhoon, color: C.green, suffix: true },
              ...(b.gemini ? [{ label: 'Gemini (สำรอง)', n: b.gemini, color: C.blue, suffix: true }] : []),
              ...(t.kind === 'parse-text' ? [{ label: 'กฎ (ใช้แทนเมื่อ AI ช้า/ไม่ว่าง)', n: b.rules, color: C.sand, suffix: true }] : []),
              { label: FAIL_TH[t.kind] || 'AI ไม่สำเร็จ', n: b.failed, color: C.red, suffix: true },
            ].filter((p) => p.n > 0);
            return <div className="st-rt" key={t.kind} data-st-resp={t.kind}><span>{TASK_TH[t.kind][0]}</span><div><Split parts={parts} tip /></div></div>;
          })}
          <div className="st-lg" style={{ marginTop: 8 }}><span><i style={{ background: C.green }} />AI (Typhoon)</span><span><i style={{ background: C.sand }} />กฎ / แม่แบบ</span><span><i style={{ background: C.blue }} />ML ในระบบ</span><span><i style={{ background: C.red }} />AI ไม่สำเร็จ</span></div>
        </div>
      </div>
      <div className="st-g st-eq st-g2">
        <div className="st-box">
          <div className="st-ct">เรียกใช้{d.series[0] && d.series[0].unit === 'week' ? 'รายสัปดาห์' : 'รายวัน'}<small>{rangeLabel(d.series)}</small></div>
          {c.total === 0 ? <div className="st-empty">ยังไม่มีข้อมูล</div> : <Bars series={d.series} stacks={[{ key: 'ok', label: 'สำเร็จ', color: C.greenLight }, { key: 'failed', label: 'ไม่สำเร็จ', color: C.red }]} />}
        </div>
        <div className="st-box" data-st-edits>
          <div className="st-ct">ช่องที่ผู้ใช้แก้บ่อย<small>จากการ์ดยืนยัน</small></div>
          {!c.confirmed ? <div className="st-empty">ยังไม่มีรายการที่ยืนยัน</div> : d.edits.map((e) => (
            <div className="st-hb" key={e.field}><span>{FIELD_TH[e.field]}</span><span className="tr"><i style={{ width: `${((e.pct || 0) / maxEdit) * 100}%` }} /></span><span className="n">{pctTxt(e.pct)}</span></div>
          ))}
        </div>
      </div>
    </>
  );
}

function TicketTab({ d }) {
  const c = d.cards;
  const fr = dur(c.first_reply_hours);
  const rs = dur(c.resolve_hours);
  const cats = d.categories.filter((x) => x.category).sort((a, b) => b.count - a.count); // มากไปน้อย
  const none = d.categories.find((x) => !x.category);
  const top = Math.max(0, ...cats.map((x) => x.count));
  const maxCat = Math.max(1, top, none ? none.count : 0);
  const labelled = cats.reduce((a, x) => a + x.count, 0);
  return (
    <>
      <div className="st-cards">
        <Card t="คำร้องทั้งหมด" v={num(c.total)} u="เรื่อง" s={`จากผู้ใช้ ${c.users} คน`} />
        <Card t="ยังเปิดอยู่" v={num(c.open)} u="เรื่อง" s={`รอตรวจสอบ ${c.pending} · กำลังทำ ${c.in_progress}`} />
        <Card t="ตอบครั้งแรกเฉลี่ย" v={fr.v} u={fr.u} s={c.replied ? `จาก ${c.replied} เรื่องที่ตอบแล้ว` : 'ยังไม่มีเรื่องที่ตอบ'} />
        <Card t="แก้เสร็จเฉลี่ย" v={rs.v} u={rs.u} s={c.closed ? `เฉพาะเรื่องที่ปิดแล้ว ${c.closed} เรื่อง` : 'ยังไม่มีเรื่องที่ปิด'} />
      </div>
      <div className="st-g">
        <div className="st-box" data-st-cats>
          <div className="st-ct">ตามหมวดปัญหา</div>
          {c.total === 0 ? <div className="st-empty">ยังไม่มีคำร้องในช่วงนี้</div> : (
            <>
              {cats.map((x) => (
                <div className="st-hb" key={x.category}>
                  <span>{CAT_TH[x.category]}</span>
                  <span className="tr"><i className={x.count && x.count === top ? 'gold' : ''} style={{ width: `${(x.count / maxCat) * 100}%` }} /></span>
                  <span className="n">{x.count}{labelled ? ` · ${Math.round((x.count / labelled) * 100)}%` : ''}</span>
                </div>
              ))}
              {none && none.count > 0 && <div className="st-hb"><span className="muted">ยังไม่ติดป้าย</span><span className="tr"><i className="gray" style={{ width: `${(none.count / maxCat) * 100}%` }} /></span><span className="n">{none.count}</span></div>}
            </>
          )}
          <div className="st-ct st-sub">คำร้อง{d.series[0] && d.series[0].unit === 'day' ? 'รายวัน' : 'รายสัปดาห์'}<small>ดูว่าแก้แล้วปัญหาลดลงไหม</small></div>
          {c.total === 0 ? <div className="st-empty">ยังไม่มีข้อมูล</div> : <Bars height={100} series={d.series} stacks={[{ key: 'problem', label: 'แจ้งปัญหา', color: C.greenLight }, { key: 'suggestion', label: 'ข้อเสนอแนะ', color: C.blueLight }, { key: 'other', label: 'อื่น ๆ', color: C.gray }]} />}
        </div>
        <div className="st-col">
          <div className="st-box">
            <div className="st-ct">ประเภทที่ผู้ใช้เลือก</div>
            <Split parts={d.types.map((t, i) => ({ label: TYPE_TH[t.type], n: t.count, color: [C.green, C.blue, C.gray][i] }))} />
            <div className="st-ct st-sub">อุปกรณ์<small>เฉพาะแจ้งปัญหา</small></div>
            <Split parts={[...d.devices.map((x, i) => ({ label: x.device, n: x.count, color: [C.green, C.blue, '#C9B98E'][i] })), ...(d.devices_unknown ? [{ label: 'ไม่ทราบ', n: d.devices_unknown, color: C.gray }] : [])]} />
          </div>
          <div className="st-box">
            <div className="st-ct">หน้าที่ถูกแจ้งบ่อย<small>เฉพาะแจ้งปัญหา</small></div>
            {d.pages.length === 0 ? <div className="st-empty">ยังไม่มีข้อมูล</div> : (
              <table className="st-t st-pages"><tbody>{d.pages.map((p) => <tr key={p.page}><td title={p.page}>{pageName(p.page)}</td><td>{p.count}</td></tr>)}</tbody></table>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export default function AdminStats() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'tickets' ? 'tickets' : 'ai';
  const [range, setRange] = useState('30');
  const [res, setRes] = useState(null); // { tab, data } — ผูกกับแท็บ กันแสดงข้อมูลของอีกแท็บตอนสลับ
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const n = ++seq.current;
    setRes(null);
    (tab === 'ai' ? api.adminStatsAi(range) : api.adminStatsTickets(range))
      .then((r) => { if (n === seq.current) { setRes({ tab, data: r.data }); setError(''); } })
      .catch((e) => { if (n === seq.current) setError(e.message); });
  }, [tab, range]);

  const data = res && res.tab === tab ? res.data : null;

  const download = async () => {
    setBusy(true);
    setError('');
    try {
      const blob = await (tab === 'ai' ? api.exportStatsAiCsv(range) : api.exportStatsTicketsCsv(range));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${tab === 'ai' ? 'สถิติAI' : 'สถิติคำร้อง'}_${thDayKey(Date.now())}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  return (
    <div data-admin-stats>
      <style>{css}</style>
      <AdminHead
        icon={IconChart}
        title="สถิติ"
        popId="st-info"
        info="ตัวเลขรวมทั้งระบบสำหรับดูผลการทำงานของ AI และคำร้องจากผู้ใช้ ไม่มีข้อมูลการเงิน ข้อความ หรือตัวตนของผู้ใช้ ข้อมูลเก็บย้อนหลัง 1 ปี ดาวน์โหลด CSV ได้ตามช่วงที่เลือก"
        note="ไม่มีข้อมูลการเงินของผู้ใช้ในหน้านี้"
      />
      <div className="st-bar">
        <div className="st-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'ai'} className={`st-tab${tab === 'ai' ? ' on' : ''}`} onClick={() => setParams({})} data-st-tab="ai">AI</button>
          <button type="button" role="tab" aria-selected={tab === 'tickets'} className={`st-tab${tab === 'tickets' ? ' on' : ''}`} onClick={() => setParams({ tab: 'tickets' })} data-st-tab="tickets">คำร้อง</button>
        </div>
        <div className="st-rg">
          {RANGES.map(([v, l]) => <button key={v} type="button" className={`st-chip${range === v ? ' on' : ''}`} onClick={() => setRange(v)} data-st-range={v}>{l}</button>)}
          <button type="button" className="btn btn-sm st-csv" onClick={download} disabled={busy || !data} data-st-csv><IconDownload size={15} />{busy ? 'กำลังเตรียมไฟล์...' : 'ดาวน์โหลด CSV'}</button>
        </div>
      </div>
      {error && <div className="alert">{error}</div>}
      {!data ? (!error && <div className="st-box"><div className="st-empty">กำลังโหลด...</div></div>) : tab === 'ai' ? <AiTab d={data} /> : <TicketTab d={data} />}
    </div>
  );
}
