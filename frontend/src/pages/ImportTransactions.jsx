import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import * as P from '../utils/importParse.js';

// นำเข้ารายการจากไฟล์ CSV / Excel, ข้อมูลที่วางจาก Google Sheets/Excel หรือลิงก์ Google Sheets
// 4 ขั้น: เลือกไฟล์ → จับคู่คอลัมน์ (หรือตั้งค่าตารางสรุปรายเดือน) → ตรวจรายการ → เสร็จสิ้น (ยกเลิกทั้งชุดได้ภายใน 24 ชม.)

const STEPS = ['เลือกไฟล์', 'จับคู่คอลัมน์', 'ตรวจรายการ', 'เสร็จสิ้น'];
const PAGE = 100;
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmt = (n) => Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const thDate = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${Number(iso.slice(0, 4)) + 543}` : '');
const TH_MONTH = ['', 'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const TH_MON = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const shortDate = (iso) => (iso ? `${Number(iso.slice(8, 10))} ${TH_MON[Number(iso.slice(5, 7))]} ${String(Number(iso.slice(0, 4)) + 543).slice(2)}` : '');
const timeOf = (d) => new Date(d).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const Svg = ({ size = 16, children, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>{children}</svg>
);
const IconUp = (p) => <Svg {...p}><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></Svg>;
const IconFile = (p) => <Svg {...p}><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5" /></Svg>;
const IconCopy = (p) => <Svg {...p}><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></Svg>;
const IconLink = (p) => <Svg {...p}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></Svg>;
const IconSheet = (p) => <Svg {...p}><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 10h16M4 15h16M10 4v16" /></Svg>;
const IconCheck = (p) => <Svg {...p}><path d="M5 12l5 5 9-10" /></Svg>;
const IconWarn = (p) => <Svg {...p}><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17h.01" /></Svg>;
const IconInfo = (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></Svg>;
const IconLock = (p) => <Svg {...p}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></Svg>;
const IconUndo = (p) => <Svg {...p}><path d="M9 14L4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></Svg>;
const IconBack = (p) => <Svg {...p}><path d="M15 6l-6 6 6 6" /></Svg>;
const IconDl = (p) => <Svg {...p}><path d="M12 4v12M7 11l5 5 5-5" /><path d="M4 20h16" /></Svg>;
const IconOk = (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M8 12l3 3 5-6" /></Svg>;

const css = `
.im { max-width: 1040px; margin: 0 auto; }
.im-crumb { display: inline-flex; align-items: center; gap: 4px; color: var(--muted, #8A8177); font-size: 13px; text-decoration: none; margin-bottom: 4px; }
.im h1 { font-size: 22px; margin: 0 0 14px; }
.im-steps { display: flex; align-items: center; background: var(--card, #FFFDFA); border: 1px solid var(--border, #E9E1D6); border-radius: 14px; padding: 12px 18px; margin-bottom: 16px; }
.im-st { display: flex; align-items: center; gap: 9px; color: var(--muted, #8A8177); white-space: nowrap; }
.im-st .n { width: 26px; height: 26px; border-radius: 50%; border: 1.5px solid #D9CFC2; display: grid; place-items: center; font-size: 13px; font-weight: 600; flex: 0 0 26px; }
.im-st.done .n { background: var(--primary, #9AAB91); border-color: var(--primary, #9AAB91); color: #fff; }
.im-st.on { color: var(--text, #3F3A34); font-weight: 600; }
.im-st.on .n { border-color: var(--primary-dark, #74896F); color: var(--primary-dark, #74896F); background: #EEF2EA; }
.im-ln { flex: 1; height: 1.5px; background: var(--border, #E9E1D6); margin: 0 12px; min-width: 12px; }
.im-card { background: var(--card, #FFFDFA); border: 1px solid var(--border, #E9E1D6); border-radius: 16px; padding: 20px; }
.im-tabs { display: flex; gap: 6px; margin-bottom: 16px; border-bottom: 1px solid #EFE8DE; }
.im-tabs button { display: inline-flex; align-items: center; gap: 7px; padding: 9px 14px; border: none; background: none; color: var(--muted, #8A8177); font: inherit; cursor: pointer; border-bottom: 2px solid transparent; margin-bottom: -1px; }
.im-tabs button.on { color: var(--text, #3F3A34); font-weight: 600; border-bottom-color: var(--primary-dark, #74896F); }
.im-drop { border: 2px dashed #CFC5B6; border-radius: 14px; padding: 28px 20px; text-align: center; background: #FBF8F2; color: var(--muted, #8A8177); transition: 0.15s; }
.im-drop.over { border-color: var(--primary-dark, #74896F); background: #F3F6F1; }
.im-drop .ic { width: 60px; height: 60px; border-radius: 50%; background: #EEF2EA; color: var(--primary-dark, #74896F); display: grid; place-items: center; margin: 0 auto 10px; }
.im-drop b { color: var(--text, #3F3A34); font-size: 16px; display: block; }
.im-or { display: flex; align-items: center; gap: 12px; color: #A79E93; font-size: 13px; margin: 18px 0 12px; }
.im-or::before, .im-or::after { content: ""; flex: 1; height: 1px; background: var(--border, #E9E1D6); }
.im-row { display: flex; gap: 10px; align-items: center; }
.im input.im-in, .im textarea.im-in, .im select.im-sel { width: 100%; border: 1px solid #D9CFC2; border-radius: 10px; padding: 9px 12px; background: #fff; color: var(--text, #3F3A34); font-size: 14px; box-shadow: none; }
.im textarea.im-in { font-family: ui-monospace, Consolas, monospace; font-size: 12.5px; line-height: 1.6; min-height: 220px; resize: vertical; white-space: pre; }
.im select.im-sel { width: auto; min-width: 0; max-width: 100%; padding: 6px 28px 6px 10px; font-size: 13px; border-radius: 8px; }
.im select.im-sel.g { border-color: #B9C8B1; background-color: #F3F6F1; }
.im select.im-sel.skip { color: #A79E93; }
.im select.im-sel.warn { border-color: #EEDFB8; background-color: #FBF5E6; color: #866A2C; }
.im-hint { display: flex; gap: 6px; align-items: flex-start; color: var(--muted, #8A8177); font-size: 12.5px; margin-top: 8px; line-height: 1.5; }
.im-hint svg { flex: 0 0 auto; margin-top: 2px; }
.im-link { border: none; background: none; padding: 0; font: inherit; color: var(--primary-dark, #74896F); font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 5px; }
.im-link.u { text-decoration: underline; font-weight: 400; }
.im-link.red { color: #A65A4F; }
.im-tips { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 16px; }
.im-tip { border: 1px solid var(--border, #E9E1D6); border-radius: 12px; padding: 11px 13px; background: #fff; font-size: 12.5px; color: var(--muted, #8A8177); line-height: 1.5; }
.im-tip b { display: block; color: var(--text, #3F3A34); font-size: 14px; margin-bottom: 2px; }
.im-note { display: flex; gap: 8px; align-items: flex-start; background: #F3F6F1; border: 1px solid #DCE5D7; color: #5E7259; border-radius: 10px; padding: 10px 12px; font-size: 13px; line-height: 1.5; }
.im-note svg { flex: 0 0 auto; margin-top: 2px; }
.im-note.y { background: #FBF5E6; border-color: #EEDFB8; color: #866A2C; }
.im-note.r { background: #FDF6F4; border-color: #EBC9C1; color: #A65A4F; }
.im-file { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 10px 12px; border: 1px solid var(--border, #E9E1D6); border-radius: 10px; background: #FBF8F2; margin-bottom: 14px; font-size: 13px; }
.im-file b { font-size: 14px; }
.im-file .sp { margin-left: auto; color: var(--muted, #8A8177); }
.im-scroll { overflow-x: auto; }
.im table { width: 100%; border-collapse: collapse; }
.im th, .im td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #EFE8DE; font-size: 13.5px; white-space: nowrap; vertical-align: middle; }
.im th { font-size: 12.5px; color: var(--muted, #8A8177); font-weight: 600; background: #FBF8F2; }
.im .map th { background: #fff; vertical-align: top; }
.im .map .h0 { font-size: 12px; color: #A79E93; font-weight: 500; margin-top: 6px; max-width: 180px; overflow: hidden; text-overflow: ellipsis; }
.im .map td.dim { color: #B7AEA3; }
.im-set { display: flex; flex-wrap: wrap; gap: 12px 24px; align-items: center; margin-top: 16px; font-size: 13px; color: var(--muted, #8A8177); }
.im-set > div { display: flex; align-items: center; gap: 8px; }
.im-tog { display: inline-flex; border: 1px solid var(--border, #E9E1D6); border-radius: 10px; overflow: hidden; }
.im-tog button { border: none; background: #fff; padding: 6px 12px; font: inherit; font-size: 13px; color: var(--text, #3F3A34); cursor: pointer; }
.im-tog button.on { background: #EEF2EA; color: #4F6449; font-weight: 600; }
.im-actions { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-top: 18px; flex-wrap: wrap; }
.im-actions .r { display: flex; gap: 10px; margin-left: auto; }
.im .btn-line { background: #fff; color: var(--text, #3F3A34); border: 1px solid var(--border, #E9E1D6); }
.im .btn-line:hover:not(:disabled) { background: #F6F2EA; }
.im-chips { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
.im-chip { border: 1px solid var(--border, #E9E1D6); border-radius: 999px; padding: 6px 13px; font: inherit; font-size: 13px; background: #fff; display: inline-flex; gap: 6px; align-items: center; cursor: pointer; color: var(--text, #3F3A34); white-space: nowrap; }
.im-chip.on { background: #3F3A34; color: #fff; border-color: #3F3A34; }
.im-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: 0 0 8px; }
.im-cb { width: 17px; height: 17px; accent-color: var(--primary-dark, #74896F); cursor: pointer; }
.im-cb:disabled { cursor: not-allowed; }
.im .amt { font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
.im .amt.e { color: #B06A5F; }
.im .amt.i { color: #5E8A6A; }
.im-typ { font-size: 12px; border-radius: 6px; padding: 2px 8px; font-weight: 600; border: none; font-family: inherit; cursor: pointer; }
.im-typ.e { background: #F6EAE7; color: #A86A60; }
.im-typ.i { background: #E9F1EB; color: #5E8A6A; }
.im-tag { font-size: 11.5px; border-radius: 999px; padding: 2px 9px; font-weight: 600; display: inline-flex; gap: 4px; align-items: center; white-space: nowrap; }
.im-tag.dup { background: #FBF5E6; color: #93732C; }
.im-tag.err { background: #F8E9E6; color: #A65A4F; }
.im-sub { font-size: 12px; color: #A79E93; margin-top: 3px; }
.im tr.err td { background: #FDF6F4; }
.im tr.dup td { background: #FFFCF3; }
.im tr.future td { background: #F7F9FB; }
.im-tag.fut { background: #ECF1F5; color: #5B7186; }
.im-mc.future { background: #F7F9FB; border-color: #D9E2EA; }
.im td.desc { max-width: 260px; overflow: hidden; text-overflow: ellipsis; }
.im input.im-fix { width: 140px; padding: 4px 8px; font-size: 13px; border: 1px solid #E3B7AE; border-radius: 7px; background: #fff; box-shadow: none; }
.im-more { text-align: center; padding: 12px; }
.im-foot { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 14px; padding: 14px 18px; background: var(--card, #FFFDFA); border: 1px solid var(--border, #E9E1D6); border-radius: 14px; flex-wrap: wrap; }
.im-foot .sum { color: var(--muted, #8A8177); font-size: 14px; }
.im-foot .sum b { color: var(--text, #3F3A34); }
.im-mode { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 10px 12px; border: 1px solid #DCE5D7; background: #F3F6F1; border-radius: 10px; margin-bottom: 14px; color: #4F6449; font-size: 13.5px; }
.im-mode .im-link { margin-left: auto; }
.im-grid2 { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 20px; }
.im-lbl { font-size: 12.5px; color: var(--muted, #8A8177); margin: 0 0 6px; }
.im-side > div { margin-bottom: 14px; }
.im-stack { display: flex; flex-direction: column; gap: 6px; }
.im-side.wide { display: flex; flex-wrap: wrap; gap: 4px 28px; align-items: flex-start; }
.im-side.wide > div { margin-bottom: 10px; }
.im-side.wide > .im-note, .im-side.wide > .im-hint { flex: 1 1 100%; }
.im-okl { display: flex; gap: 8px; align-items: center; color: #5E7259; font-size: 13px; padding: 4px 0; }
.im-okl.bad { color: #A65A4F; }
.im-okl .b { width: 20px; height: 20px; border-radius: 50%; background: #EEF2EA; display: grid; place-items: center; flex: 0 0 20px; }
.im-okl.bad .b { background: #F8E9E6; }
.im tr.sec td { background: #FBF8F2; font-weight: 600; color: var(--muted, #8A8177); font-size: 12.5px; }
.im tr.skipr td { color: #B7AEA3; }
.im-done { text-align: center; padding: 30px 16px; }
.im-done .ic { width: 72px; height: 72px; border-radius: 50%; background: #EEF2EA; color: var(--primary-dark, #74896F); display: grid; place-items: center; margin: 0 auto 14px; }
.im-done h2 { font-size: 19px; margin: 0 0 4px; }
.im-nums { display: flex; justify-content: center; gap: 28px; margin: 22px 0; flex-wrap: wrap; }
.im-nums .v { font-size: 18px; font-weight: 700; }
.im-undo { margin-top: 22px; border-top: 1px solid #EFE8DE; padding-top: 16px; color: var(--muted, #8A8177); font-size: 13px; display: flex; justify-content: center; gap: 10px; align-items: center; flex-wrap: wrap; }
.im-recent { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 13px; color: var(--muted, #8A8177); padding: 10px 12px; border: 1px solid var(--border, #E9E1D6); border-radius: 10px; background: #fff; margin-bottom: 14px; }
.im-recent .im-link { margin-left: auto; }
.im-cards { display: flex; flex-direction: column; gap: 10px; }
.im-mc { background: #fff; border: 1px solid var(--border, #E9E1D6); border-radius: 14px; padding: 12px 14px; display: flex; gap: 12px; }
.im-mc.dup { background: #FFFCF3; border-color: #EEDFB8; }
.im-mc.err { background: #FDF6F4; border-color: #EBC9C1; }
.im-mc .body { flex: 1; min-width: 0; }
.im-mc .r1 { display: flex; justify-content: space-between; gap: 10px; font-weight: 600; }
.im-mc .r1 .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.im-mc .r2 { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 7px; font-size: 12.5px; color: var(--muted, #8A8177); }
.im-mc .r3 { margin-top: 8px; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.im-tabs-left { margin: 0 auto 20px; max-width: 540px; text-align: left; border: 1px solid var(--border, #E9E1D6); border-radius: 12px; padding: 12px 16px; background: #FBF8F2; }
.im-tabs-left .row { display: flex; align-items: center; gap: 10px; padding: 7px 0; border-top: 1px solid #EFE8DE; font-size: 13.5px; }
.im-tabs-left .n { flex: 1; min-width: 0; }
.im-tabs-left .n span { color: var(--muted, #8A8177); font-size: 12.5px; }
.im .btn-line.risk { border-color: #EEDFB8; background: #FBF5E6; color: #866A2C; }
.im-tag.ok { background: #EEF2EA; color: #5E7259; }
.im-err { color: #A65A4F; font-size: 13px; margin-top: 10px; }
.im-howto { margin-top: 10px; padding: 12px 14px; border: 1px solid var(--border, #E9E1D6); border-radius: 10px; background: #fff; font-size: 13px; line-height: 1.7; color: var(--text, #3F3A34); }
.im-howto ol { margin: 0; padding-left: 20px; }
@media (max-width: 760px) {
  .im-tips, .im-grid2 { grid-template-columns: minmax(0, 1fr); }
  .im-st .t { display: none; }
  .im-st.on .t { display: inline; }
}
@media (max-width: 640px) {
  .im-card { padding: 14px; }
  .im-steps { padding: 10px 12px; }
  .im-ln { margin: 0 6px; }
  .im-foot { position: sticky; bottom: 0; z-index: 5; border-radius: 14px 14px 0 0; margin: 14px -4px 0; box-shadow: 0 -4px 14px rgba(0,0,0,0.06); }
  .im-foot .sum { order: -1; width: 100%; }
  .im-foot .sum .x { display: none; }
  .im-foot .btn[data-im-import] { flex: 1; }
  .im-mc .r2 > span { white-space: nowrap; }
  .im-mc select.im-sel { max-width: 60%; }
  .im-chips { flex-wrap: nowrap; overflow-x: auto; padding-bottom: 2px; }
  .im h1 { font-size: 19px; }
}
`;

// หน้าจอแคบ (มือถือ): แสดงรายการเป็นการ์ดแทนตาราง
function useNarrow() {
  const q = '(max-width: 640px)';
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q).matches : false);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const m = window.matchMedia(q);
    const on = () => setNarrow(m.matches);
    m.addEventListener ? m.addEventListener('change', on) : m.addListener(on);
    return () => (m.removeEventListener ? m.removeEventListener('change', on) : m.removeListener(on));
  }, []);
  return narrow;
}

function Steps({ step }) {
  return (
    <div className="im-steps">
      {STEPS.map((t, i) => (
        <div key={t} style={{ display: 'contents' }}>
          <div className={`im-st ${i < step ? 'done' : i === step ? 'on' : ''}`}>
            <span className="n">{i < step ? <IconCheck size={14} /> : i + 1}</span>
            <span className="t">{t}</span>
          </div>
          {i < STEPS.length - 1 && <span className="im-ln" />}
        </div>
      ))}
    </div>
  );
}

function downloadSample() {
  const blob = new Blob([`﻿${P.SAMPLE_CSV}\r\n`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'ตัวอย่างไฟล์นำเข้า.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// อ่านไฟล์ Excel (จากไฟล์ที่อัปโหลด หรือไฟล์ที่ดึงจาก Google Sheets) คืนเฉพาะแท็บที่ไม่ได้ซ่อน
async function readWorkbook(buf) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(buf, { type: 'array' });
  const meta = (wb.Workbook && wb.Workbook.Sheets) || [];
  const sheets = wb.SheetNames.filter((n, i) => !(meta[i] && meta[i].Hidden));
  const gridOf = (name) => P.trimGrid(XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' }));
  return { sheets: sheets.length ? sheets : wb.SheetNames, gridOf };
}
const fromBase64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// ---------- ขั้นที่ 1 ----------
function StepPick({ onGrid, recent, onUndoRecent }) {
  const [tab, setTab] = useState('file');
  const [over, setOver] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState('');
  const [howto, setHowto] = useState(false);
  const [paste, setPaste] = useState('');
  const fileRef = useRef(null);

  const pickFile = async (file) => {
    setErr('');
    if (!file) return;
    if (file.size > P.MAX_FILE_BYTES) { setErr('ไฟล์ใหญ่เกิน 2 MB'); return; }
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    setBusy(true);
    try {
      if (ext === 'xlsx' || ext === 'xls') {
        const wb = await readWorkbook(await file.arrayBuffer());
        onGrid({ source: 'file', name: file.name, sheets: wb.sheets, gridOf: wb.gridOf });
      } else if (['csv', 'tsv', 'txt'].includes(ext)) {
        const text = P.decodeText(new Uint8Array(await file.arrayBuffer()));
        onGrid({ source: 'file', name: file.name, grid: P.parseDelimited(text) });
      } else setErr('รองรับเฉพาะไฟล์ .csv .xlsx .xls');
    } catch {
      setErr('อ่านไฟล์นี้ไม่ได้ ลองบันทึกเป็น .xlsx หรือ .csv แล้วเลือกใหม่');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const fetchLink = async () => {
    setErr('');
    if (!P.isSheetUrl(link)) { setErr('ลิงก์นี้ไม่ใช่ Google Sheets (ลิงก์ต้องขึ้นต้นด้วย docs.google.com/spreadsheets)'); return; }
    setBusy(true);
    try {
      const r = await api.importSheet(link.trim());
      if (r.data.xlsx) {
        const wb = await readWorkbook(fromBase64(r.data.xlsx));
        onGrid({ source: 'sheet', name: 'Google Sheets', sheets: wb.sheets, gridOf: wb.gridOf, linkGrid: r.data.text ? P.parseDelimited(r.data.text) : null });
      } else onGrid({ source: 'sheet', name: 'Google Sheets', grid: P.parseDelimited(r.data.text) });
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const usePaste = () => {
    setErr('');
    const grid = P.parseDelimited(paste);
    if (!grid.length) { setErr('ยังไม่มีข้อมูล วางข้อมูลที่คัดลอกมาในช่องด้านบนก่อน'); return; }
    onGrid({ source: 'paste', name: 'ข้อมูลที่วาง', grid });
  };
  const pasteGrid = useMemo(() => (paste.trim() ? P.parseDelimited(paste) : []), [paste]);

  return (
    <div className="im-card">
      {recent && (
        <div className="im-recent">
          <IconInfo size={14} />
          <span>นำเข้าล่าสุด {recent.count} รายการ เมื่อ {timeOf(recent.created_at)} · ยกเลิกได้ถึง {timeOf(recent.undo_until)}</span>
          <button type="button" className="im-link red" onClick={onUndoRecent}><IconUndo size={14} /> ยกเลิกการนำเข้าครั้งนั้น</button>
        </div>
      )}
      <div className="im-tabs" role="tablist">
        <button type="button" role="tab" className={tab === 'file' ? 'on' : ''} onClick={() => { setTab('file'); setErr(''); }}><IconFile size={16} /> อัปโหลดไฟล์ / ลิงก์</button>
        <button type="button" role="tab" className={tab === 'paste' ? 'on' : ''} onClick={() => { setTab('paste'); setErr(''); }}><IconCopy size={16} /> วางข้อมูล</button>
      </div>

      {tab === 'file' ? (
        <>
          <div
            className={`im-drop${over ? ' over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); pickFile(e.dataTransfer.files && e.dataTransfer.files[0]); }}
          >
            <div className="ic"><IconUp size={28} /></div>
            <b>ลากไฟล์มาวางที่นี่</b>
            <div style={{ margin: '6px 0 12px' }}>หรือ</div>
            <button type="button" className="btn" disabled={busy} onClick={() => fileRef.current && fileRef.current.click()}>{busy ? 'กำลังอ่านไฟล์…' : 'เลือกไฟล์'}</button>
            <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,.xlsx,.xls" hidden data-im-file onChange={(e) => pickFile(e.target.files && e.target.files[0])} />
            <div style={{ fontSize: 12.5, marginTop: 12 }}>รองรับ .csv .xlsx .xls · ไม่เกิน 2 MB · ครั้งละไม่เกิน {P.MAX_ROWS} รายการ</div>
          </div>
          <div className="im-or">หรือใช้ลิงก์ Google Sheets</div>
          <div className="im-row">
            <input className="im-in" type="url" placeholder="วางลิงก์ เช่น https://docs.google.com/spreadsheets/d/…" value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') fetchLink(); }} data-im-link />
            <button type="button" className="btn btn-line" disabled={busy || !link.trim()} onClick={fetchLink} style={{ whiteSpace: 'nowrap' }}><IconLink size={15} />&nbsp;ดึงข้อมูล</button>
          </div>
          <div className="im-hint">
            <IconLock size={13} />
            <span>
              ชีตต้องแชร์แบบ “ทุกคนที่มีลิงก์ดูได้” ระหว่างนั้นใครที่ได้ลิงก์ก็เปิดดูได้ แนะนำให้ปิดแชร์หลังนำเข้า · เลือกแท็บได้ในขั้นถัดไป ·
              ไม่อยากเปิดแชร์ ใช้แท็บ <button type="button" className="im-link u" onClick={() => setTab('paste')}>วางข้อมูล</button>{' '}
              · <button type="button" className="im-link" onClick={() => setHowto((v) => !v)}>วิธีตั้งแชร์</button>
            </span>
          </div>
          {howto && (
            <div className="im-howto">
              <ol>
                <li>เปิดชีตใน Google Sheets แล้วกดปุ่ม “แชร์” มุมขวาบน</li>
                <li>ตรง “การเข้าถึงทั่วไป” เลือก “ทุกคนที่มีลิงก์” สิทธิ์ “ผู้มีสิทธิ์อ่าน”</li>
                <li>กด “คัดลอกลิงก์” แล้ววางในช่องด้านบน (เลือกแท็บที่จะนำเข้าได้ในขั้นถัดไป)</li>
              </ol>
            </div>
          )}
          {err && <div className="im-note r" style={{ marginTop: 12 }} data-im-err><IconWarn size={14} /><span>{err}</span></div>}
          <div className="im-tips">
            <div className="im-tip"><b>ใช้ไฟล์แบบไหนก็ได้</b>ไฟล์จากแอปธนาคาร Excel/Sheets ที่จดเอง หรือไฟล์ที่ส่งออกจากแอปนี้ ระบบหาคอลัมน์ให้เอง</div>
            <div className="im-tip"><b>ตรวจได้ก่อนบันทึก</b>ยังไม่มีอะไรถูกบันทึกจนกว่าคุณจะกดนำเข้าในขั้นสุดท้าย</div>
            <div className="im-tip"><b>ไฟล์อยู่ในเครื่องคุณ</b>ไฟล์ที่อัปโหลดอ่านในเบราว์เซอร์ ไม่ส่งขึ้นเซิร์ฟเวอร์</div>
          </div>
          <div className="im-actions"><button type="button" className="im-link" onClick={downloadSample}><IconDl size={14} /> ดาวน์โหลดไฟล์ตัวอย่าง</button></div>
        </>
      ) : (
        <>
          <div className="im-grid2">
            <div>
              <p className="im-lbl">วางข้อมูลที่คัดลอกจาก Google Sheets หรือ Excel</p>
              <textarea className="im-in" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="คลิกที่นี่แล้วกด Ctrl + V" data-im-paste />
              <div className="im-hint">{pasteGrid.length ? `วางแล้ว ${pasteGrid.length} แถว · ${pasteGrid[0].length} คอลัมน์` : 'ยังไม่มีข้อมูล'}</div>
            </div>
            <div>
              <p className="im-lbl">วิธีคัดลอก</p>
              <div className="im-tip" style={{ marginBottom: 10 }}><b>1. เลือกช่วงเซลล์</b>ลากเลือกตั้งแต่หัวตารางจนถึงแถวสุดท้ายใน Google Sheets หรือ Excel</div>
              <div className="im-tip" style={{ marginBottom: 10 }}><b>2. คัดลอก</b>กด Ctrl + C (Mac: ⌘ + C)</div>
              <div className="im-tip"><b>3. วางในช่องด้านซ้าย</b>กด Ctrl + V แล้วกดถัดไป ไม่ต้องเปิดแชร์ชีต</div>
            </div>
          </div>
          {err && <div className="im-note r" style={{ marginTop: 12 }} data-im-err><IconWarn size={14} /><span>{err}</span></div>}
          <div className="im-actions">
            <span className="im-hint" style={{ marginTop: 0 }}>ข้อมูลที่วางอ่านในเบราว์เซอร์ ยังไม่บันทึกจนกว่าจะกดนำเข้า</span>
            <div className="r"><button type="button" className="btn" disabled={!pasteGrid.length} onClick={usePaste} data-im-paste-next>ถัดไป</button></div>
          </div>
        </>
      )}
    </div>
  );
}

// ---------- ขั้นที่ 2: รายการรายวัน ----------
function MapRows({ grid, headerIdx, roles, guessed, setRole, dateOrder, setDateOrder, defaultType, setDefaultType }) {
  const width = grid[0] ? grid[0].length : 0;
  const preview = grid.slice(headerIdx + 1).filter((r) => r.some((v) => String(v).trim() !== '')).slice(0, 5);
  const show = (v) => (v instanceof Date ? v.toLocaleDateString('th-TH') : String(v));
  return (
    <>
      <div className="im-note" style={{ marginBottom: 14 }}><IconInfo size={14} /><span>ระบบเดาคอลัมน์ให้แล้ว ตรวจว่าตรงไหม ถ้าไม่ตรงเลือกใหม่จากช่องด้านบนแต่ละคอลัมน์</span></div>
      <div className="im-scroll">
        <table className="map">
          <thead>
            <tr>
              {Array.from({ length: width }, (_, i) => (
                <th key={i}>
                  <select
                    className={`im-sel ${roles[i] === 'skip' ? 'skip' : roles[i] === guessed[i] ? 'g' : ''}`}
                    value={roles[i]}
                    onChange={(e) => setRole(i, e.target.value)}
                    aria-label={`คอลัมน์ที่ ${i + 1}`}
                    data-im-role={i}
                  >
                    {P.ROLES.map((r) => <option key={r} value={r}>{P.ROLE_LABEL[r]}</option>)}
                  </select>
                  <div className="h0">{headerIdx >= 0 ? `หัวคอลัมน์: ${show(grid[headerIdx][i]) || '-'}` : `คอลัมน์ที่ ${i + 1}`}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {preview.map((r, k) => (
              <tr key={k}>{r.map((v, i) => <td key={i} className={roles[i] === 'skip' ? 'dim' : ''}>{show(v) || <span style={{ color: '#C9C0B4' }}>–</span>}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="im-set">
        {roles.includes('date') && (
          <div>
            <span>รูปแบบวันที่</span>
            <select className="im-sel" value={dateOrder} onChange={(e) => setDateOrder(e.target.value)} data-im-order>
              <option value="dmy">วัน/เดือน/ปี (01/11/69 = 1 พ.ย.)</option>
              <option value="mdy">เดือน/วัน/ปี (11/01/69 = 1 พ.ย.)</option>
              <option value="ymd">ปี-เดือน-วัน (2026-11-01)</option>
            </select>
          </div>
        )}
        <div>
          <span>รายการที่ไม่รู้ว่ารับหรือจ่าย ให้เป็น</span>
          <span className="im-tog">
            <button type="button" className={defaultType === 'expense' ? 'on' : ''} onClick={() => setDefaultType('expense')}>รายจ่าย</button>
            <button type="button" className={defaultType === 'income' ? 'on' : ''} onClick={() => setDefaultType('income')}>รายรับ</button>
          </span>
        </div>
      </div>
    </>
  );
}

// ---------- ขั้นที่ 2: ตารางสรุปรายเดือน ----------
function MapMonthly({ detect, built, cats, setRowOverride, year, setYear, day, setDay, conflicts }) {
  const keyOf = (m) => `${m.year || year}-${String(m.month).padStart(2, '0')}`;
  const hot = (m) => !!conflicts[keyOf(m)];
  const needYear = detect.months.some((m) => !m.year);
  const nowY = new Date().getFullYear();
  const years = [nowY - 3, nowY - 2, nowY - 1, nowY];
  const many = detect.months.length > 3; // หลายเดือน: ตารางเต็มความกว้าง ตั้งค่าอยู่ด้านบน
  const bad = built.checks.filter((c) => !c.ok);
  const checkText = (c) => `${c.label}${detect.months.length > 1 ? ` (${TH_MON[c.month]})` : ''}`;
  return (
    <div className={many ? 'im-stack' : 'im-grid2'}>
      <div className="im-scroll" style={many ? { order: 2 } : undefined}>
        <table>
          <thead>
            <tr><th>รายการ</th><th>ประเภท</th><th>หมวด</th>{detect.months.map((m) => <th key={m.col} style={{ textAlign: 'right', background: hot(m) ? '#FBF5E6' : undefined }}>{detect.months.length > 4 ? TH_MON[m.month] : TH_MONTH[m.month]}</th>)}</tr>
          </thead>
          <tbody>
            {built.rows.map((r) => {
              if (r.kind === 'section') return <tr key={r.line} className="sec"><td colSpan={detect.months.length + 3}>{r.label}</td></tr>;
              const nums = detect.months.map((m, k) => {
                const v = r.vals[k];
                const bg = hot(m) ? { background: '#FFFCF3' } : {};
                return <td key={m.col} className={r.kind === 'item' ? `amt ${r.type === 'income' ? 'i' : 'e'}` : 'amt'} style={r.kind === 'item' ? bg : { ...bg, color: '#B7AEA3', fontWeight: 400 }}>{v && !v.error ? fmt(v.value) : ''}</td>;
              });
              if (r.kind !== 'item') {
                const why = r.kind === 'total' ? 'แถวสรุป ใช้ตรวจยอด' : r.kind === 'net' ? 'แถวคงเหลือ' : 'ไม่มีตัวเลข';
                return <tr key={r.line} className="skipr"><td>{r.label}</td><td /><td className="im-sub">ข้าม · {why}</td>{nums}</tr>;
              }
              const own = cats.filter((c) => c.type === r.type && !c.hidden);
              return (
                <tr key={r.line}>
                  <td style={r.unnamed ? { color: '#A79E93' } : undefined}>{r.label}</td>
                  <td>
                    <button type="button" className={`im-typ ${r.type === 'income' ? 'i' : 'e'}`} title="แตะเพื่อสลับรับ/จ่าย" onClick={() => setRowOverride(r.line, { type: r.type === 'income' ? 'expense' : 'income' })} data-im-rowtype={r.line}>
                      {r.type === 'income' ? 'รับ' : 'จ่าย'}
                    </button>
                  </td>
                  <td>
                    <select className={`im-sel${r.catSource === 'fallback' ? ' warn' : ''}`} value={r.category_id || ''} onChange={(e) => setRowOverride(r.line, { category_id: e.target.value })} aria-label={`หมวดของ ${r.label}`} data-im-rowcat={r.line}>
                      {!own.some((c) => c.category_id === r.category_id) && <option value="">เลือกหมวด</option>}
                      {own.map((c) => <option key={c.category_id} value={c.category_id}>{c.name}</option>)}
                    </select>
                  </td>
                  {nums}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className={many ? 'im-side wide' : 'im-side'}>
        <div>
          <p className="im-lbl">คอลัมน์เดือนที่พบ</p>
          <div className="im-chips" style={{ marginBottom: 0 }}>
            {many
              ? <span className="im-chip on" style={{ cursor: 'default' }}>{TH_MON[detect.months[0].month]} – {TH_MON[detect.months[detect.months.length - 1].month]} ({detect.months.length} เดือน)</span>
              : detect.months.map((m) => <span key={m.col} className="im-chip on" style={{ cursor: 'default' }}>{TH_MONTH[m.month]}{m.year ? ` ${m.year + 543}` : ''}</span>)}
          </div>
        </div>
        {needYear && (
          <div>
            <p className="im-lbl">ปี</p>
            <select className="im-sel" value={year} onChange={(e) => setYear(Number(e.target.value))} data-im-year>
              {years.map((y) => <option key={y} value={y}>{y + 543}</option>)}
            </select>
          </div>
        )}
        <div>
          <p className="im-lbl">ลงวันที่ของรายการ</p>
          <span className="im-tog">
            <button type="button" className={day === 'first' ? 'on' : ''} onClick={() => setDay('first')}>วันที่ 1 ของเดือน</button>
            <button type="button" className={day === 'last' ? 'on' : ''} onClick={() => setDay('last')}>วันสุดท้ายของเดือน</button>
          </span>
        </div>
        {built.checks.length > 0 && (
          <div>
            <p className="im-lbl">ตรวจกับแถวรวมในไฟล์</p>
            {built.checks.length > 2 && (
              <div className={`im-okl${bad.length ? ' bad' : ''}`} data-im-checksum>
                <span className="b">{bad.length ? <IconWarn size={12} /> : <IconCheck size={12} />}</span>
                {bad.length ? `ไม่ตรง ${bad.length} จาก ${built.checks.length} จุด` : `ยอดรวมตรงกับไฟล์ครบทั้ง ${built.checks.length} จุด`}
              </div>
            )}
            {(built.checks.length > 2 ? bad : built.checks).map((c, i) => (
              <div key={i} className={`im-okl${c.ok ? '' : ' bad'}`} data-im-check>
                <span className="b">{c.ok ? <IconCheck size={12} /> : <IconWarn size={12} />}</span>
                {c.ok ? `${checkText(c)} ${fmt(c.expected)} ตรงกับไฟล์` : `${checkText(c)} ในไฟล์ ${fmt(c.expected)} แต่รวมได้ ${fmt(c.got)}`}
              </div>
            ))}
          </div>
        )}
        {built.rows.some((r) => r.kind === 'item' && r.catSource === 'fallback') && (
          <div className="im-hint" style={{ marginTop: 0, marginBottom: 10 }} data-im-nocat>
            <IconInfo size={13} />
            <span>ยังไม่ได้เลือกหมวด {built.rows.filter((r) => r.kind === 'item' && r.catSource === 'fallback').length} แถว (ช่องสีเหลือง) เลือกในตารางนี้ หรือเลือกทีละรายการในขั้นถัดไปก็ได้ ไม่บังคับ</span>
          </div>
        )}
        {built.items.some((i) => i.date.slice(0, 7) > todayIso().slice(0, 7)) && (
          <div className="im-note y" style={{ marginBottom: 10 }}><IconInfo size={14} /><span>มีเดือนที่ยังมาไม่ถึง (อาจเป็นแผนล่วงหน้า) ระบบจะไม่ติ๊กเดือนเหล่านี้ไว้ให้</span></div>
        )}
        <div className="im-note y"><IconInfo size={14} /><span>รายการทั้งเดือนจะลงวันเดียวกัน กราฟรายเดือนและงบประมาณยังถูกต้อง แต่การวิเคราะห์ตามวันจะไม่นับรายการกลุ่มนี้</span></div>
      </div>
    </div>
  );
}

// ---------- ขั้นที่ 3 ----------
function CatSelect({ it, cats, onChange }) {
  const own = cats.filter((c) => c.type === it.type && !c.hidden);
  const cur = own.find((c) => c.category_id === it.category_id);
  return (
    <select className={`im-sel${it.catSource === 'fallback' && !it.catEdited ? ' warn' : ''}`} value={it.category_id || ''} onChange={(e) => onChange(e.target.value)} aria-label="หมวด" data-im-cat={it.id}>
      {!cur && <option value="">เลือกหมวด</option>}
      {own.map((c) => <option key={c.category_id} value={c.category_id}>{c.name}</option>)}
    </select>
  );
}

const monthNote = (c) => (c && c.kind === 'rows' ? `เดือนนี้มีรายการอยู่แล้ว ${c.count} รายการ` : 'เดือนนี้มียอดรวมทั้งเดือนที่นำเข้าไว้แล้ว');
const monthLabel = (k) => `${TH_MON[Number(k.slice(5, 7))]} ${Number(k.slice(0, 4)) + 543}`;

// เตือนเดือนที่อาจนับซ้ำ (แท็บรายวัน vs แท็บสรุปรายเดือน)
function MonthWarn({ conflicts, mode }) {
  const keys = Object.keys(conflicts).sort();
  if (!keys.length) return null;
  const list = keys.map(monthLabel).join(', ');
  return (
    <div className="im-note y" style={{ marginBottom: 14 }} data-im-monthwarn>
      <IconWarn size={14} />
      <span>
        {mode === 'monthly'
          ? <><b>{list} มีรายการอยู่แล้ว</b> (อาจนำเข้าจากแท็บรายวันไปแล้ว) ถ้านำเข้ายอดรวมของเดือนนี้อีกอาจนับซ้ำ </>
          : <><b>{list} มียอดรวมทั้งเดือนที่นำเข้าไว้แล้ว</b> (จากตารางสรุปรายเดือน) ถ้านำเข้ารายการรายวันของเดือนนี้อีกอาจนับซ้ำ </>}
        ระบบจะไม่ติ๊กเดือนนี้ไว้ให้ในขั้นถัดไป
      </span>
    </div>
  );
}

function Note({ it }) {
  if (it.status === 'error') return <span className="im-tag err"><IconWarn size={12} /> {it.errors[0]}</span>;
  if (it.status === 'future') return <span className="im-tag fut">อยู่ในอนาคต</span>;
  if (it.status === 'dup') {
    return (
      <div>
        <span className="im-tag dup"><IconCopy size={12} /> อาจซ้ำ</span>
        <div className="im-sub">{it.dupOf ? `มีแล้ว: ${shortDate(it.dupOf.date)} · ${fmt(it.dupOf.amount)}${it.dupOf.category_name ? ` · ${it.dupOf.category_name}` : ''}` : it.dupInFile ? 'ซ้ำกับแถวอื่นในไฟล์' : monthNote(it.dupMonth)}</div>
      </div>
    );
  }
  if (it.catSource === 'fallback' && !it.catEdited) return <span className="im-tag dup">ยังไม่มีหมวด</span>;
  return null;
}

function Fixers({ it, onDate, onAmount }) {
  const needDate = !it.date;
  const needAmt = it.amount === null;
  return (
    <>
      {needDate && <input className="im-fix" type="date" defaultValue="" onChange={(e) => onDate(e.target.value)} aria-label="แก้วันที่" data-im-fixdate={it.id} />}
      {needAmt && <input className="im-fix" type="number" min="0.01" step="0.01" placeholder="จำนวนเงิน" onChange={(e) => onAmount(e.target.value)} aria-label="แก้จำนวนเงิน" data-im-fixamt={it.id} />}
    </>
  );
}

function Review({ items, cats, filter, setFilter, update, narrow }) {
  const [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [filter]);
  const counts = useMemo(() => ({
    all: items.length,
    ok: items.filter((i) => i.status === 'ok').length,
    dup: items.filter((i) => i.status === 'dup').length,
    future: items.filter((i) => i.status === 'future').length,
    error: items.filter((i) => i.status === 'error').length,
    nocat: items.filter((i) => i.status !== 'error' && i.catSource === 'fallback' && !i.catEdited).length,
  }), [items]);
  const list = items.filter((i) => filter === 'all' || (filter === 'nocat' ? i.status !== 'error' && i.catSource === 'fallback' && !i.catEdited : i.status === filter));
  const allOn = list.length > 0 && list.filter((i) => i.status !== 'error').every((i) => i.checked);
  const chip = (k, label, color) => (
    <button type="button" key={k} className={`im-chip${filter === k ? ' on' : ''}`} onClick={() => setFilter(k)} data-im-filter={k}>
      {color && <span className="im-dot" style={{ background: color }} />}{label} <b>{counts[k]}</b>
    </button>
  );
  const typeBtn = (it) => (
    <button type="button" className={`im-typ ${it.type === 'income' ? 'i' : 'e'}`} title="แตะเพื่อสลับรับ/จ่าย" onClick={() => update(it.id, { type: it.type === 'income' ? 'expense' : 'income' })} data-im-type={it.id}>
      {it.type === 'income' ? 'รับ' : 'จ่าย'}
    </button>
  );
  const fix = (it) => <Fixers it={it} onDate={(v) => update(it.id, { date: v || null, fixDate: true })} onAmount={(v) => update(it.id, { amountText: v })} />;
  const cb = (it) => (
    <input type="checkbox" className="im-cb" checked={!!it.checked} disabled={it.status === 'error'} onChange={(e) => update(it.id, { checked: e.target.checked })} aria-label="เลือกรายการ" data-im-cb={it.id} />
  );
  return (
    <div className="im-card">
      <div className="im-chips">
        {chip('all', 'ทั้งหมด')}
        {chip('ok', 'พร้อมนำเข้า', '#9AAB91')}
        {counts.dup > 0 && chip('dup', 'อาจซ้ำ', '#D9B55E')}
        {counts.future > 0 && chip('future', 'เดือนในอนาคต', '#B9C8D6')}
        {counts.error > 0 && chip('error', 'มีปัญหา', '#C98278')}
        {counts.nocat > 0 && chip('nocat', 'ยังไม่มีหมวด', '#EEDFB8')}
      </div>
      {list.length === 0 ? (
        <div className="im-hint" style={{ justifyContent: 'center', padding: 20 }}>ไม่มีรายการในกลุ่มนี้</div>
      ) : narrow ? (
        <div className="im-cards">
          {list.slice(0, shown).map((it) => (
            <div key={it.id} className={`im-mc ${it.status === 'ok' ? '' : it.status}`} data-im-item={it.id}>
              <div style={{ paddingTop: 2 }}>{cb(it)}</div>
              <div className="body">
                <div className="r1"><span className="t">{it.note || <span style={{ color: '#A79E93', fontWeight: 400 }}>(ไม่มีรายละเอียด)</span>}</span><span className={`amt ${it.type === 'income' ? 'i' : 'e'}`}>{it.amount === null ? '' : `${it.type === 'income' ? '+' : '-'}${fmt(it.amount)}`}</span></div>
                <div className="r2"><span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>{typeBtn(it)}{it.date ? shortDate(it.date) : ''}</span><CatSelect it={it} cats={cats} onChange={(v) => update(it.id, { category_id: v })} /></div>
                {(it.status !== 'ok' || (it.catSource === 'fallback' && !it.catEdited)) && <div className="r3"><Note it={it} />{fix(it)}</div>}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="im-scroll">
          <table>
            <thead>
              <tr>
                <th style={{ width: 34 }}><input type="checkbox" className="im-cb" checked={allOn} onChange={(e) => list.forEach((i) => i.status !== 'error' && update(i.id, { checked: e.target.checked }))} aria-label="เลือกทั้งหมด" data-im-all /></th>
                <th>วันที่</th><th>ประเภท</th><th style={{ textAlign: 'right' }}>จำนวนเงิน</th><th>รายละเอียด</th><th>หมวด</th><th>หมายเหตุ</th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, shown).map((it) => (
                <tr key={it.id} className={it.status === 'ok' ? '' : it.status} data-im-item={it.id}>
                  <td>{cb(it)}</td>
                  <td>{it.date ? thDate(it.date) : <span style={{ color: '#A65A4F' }}>{it.dateRaw || '-'}</span>}</td>
                  <td>{typeBtn(it)}</td>
                  <td className={`amt ${it.type === 'income' ? 'i' : 'e'}`}>{it.amount === null ? '' : fmt(it.amount)}</td>
                  <td className="desc" title={it.note}>{it.note}</td>
                  <td><CatSelect it={it} cats={cats} onChange={(v) => update(it.id, { category_id: v })} /></td>
                  <td><div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Note it={it} />{fix(it)}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.length > shown && <div className="im-more"><button type="button" className="btn btn-sm btn-line" onClick={() => setShown((n) => n + PAGE)}>แสดงเพิ่ม (เหลืออีก {list.length - shown} รายการ)</button></div>}
      {(counts.dup > 0 || counts.error > 0 || counts.future > 0) && (
        <div className="im-note y" style={{ marginTop: 14 }}><IconInfo size={14} /><span>รายการ “อาจซ้ำ” และ “เดือนในอนาคต” ไม่ได้ติ๊กไว้ให้ ถ้าต้องการให้ติ๊กเพิ่มเอง · รายการที่มีปัญหาต้องแก้ก่อนจึงจะเลือกได้</span></div>
      )}
    </div>
  );
}

// แก้ค่าของรายการ 1 รายการ แล้วคำนวณข้อผิดพลาด/สถานะใหม่
function applyEdit(it, patch, cats, history) {
  const n = { ...it };
  if ('checked' in patch) n.checked = patch.checked;
  if ('category_id' in patch) { n.category_id = patch.category_id; n.catEdited = patch.category_id !== it.cat0; }
  if ('type' in patch) {
    n.type = patch.type;
    const c = P.pickCategory({ type: n.type, note: n.note }, cats, history);
    n.category_id = c.category_id; n.catSource = c.source; n.catEdited = false; n.cat0 = c.category_id;
  }
  if (patch.fixDate) n.date = patch.date;
  if ('amountText' in patch) {
    const a = P.parseAmountCell(patch.amountText);
    n.amount = a && !a.error && a.value <= 100000000 ? a.value : null;
  }
  n.errors = [];
  if (n.amount === null) n.errors.push('จำนวนเงินไม่ถูกต้อง');
  if (!n.date) n.errors.push(it.dateRaw ? 'วันที่ไม่ถูกต้อง' : 'ไม่มีวันที่');
  if (n.errors.length) n.checked = false;
  else if (it.errors.length && !('checked' in patch)) n.checked = true; // เพิ่งแก้ครบ: ติ๊กให้
  return n;
}

export default function ImportTransactions() {
  const navigate = useNavigate();
  const narrow = useNarrow();
  const [step, setStep] = useState(0);
  const [cats, setCats] = useState([]);
  const [history, setHistory] = useState(new Map());
  const [recent, setRecent] = useState(null);
  const [pageErr, setPageErr] = useState('');
  const [src, setSrc] = useState(null); // { source, name, sheets?, gridOf? }
  const [sheet, setSheet] = useState('');
  const [sheetInfo, setSheetInfo] = useState([]); // [{ name, summary }] ของไฟล์ที่มีหลายแท็บ
  const [sheetWhy, setSheetWhy] = useState(''); // ที่มาของแท็บที่เลือกไว้ก่อน: link | name | first | user
  const [monthStats, setMonthStats] = useState({});
  const [overrides, setOverrides] = useState({}); // ตารางสรุปรายเดือน: ประเภท/หมวดที่ผู้ใช้เลือกต่อแถว { line: { type, category_id } }
  const [imported, setImported] = useState({}); // แท็บที่นำเข้าแล้วในรอบนี้ { name: { count, mode, months } }
  const [grid, setGrid] = useState([]);
  const [mode, setMode] = useState('rows');
  const [detect, setDetect] = useState(null);
  const [headerIdx, setHeaderIdx] = useState(-1);
  const [roles, setRoles] = useState([]);
  const [guessed, setGuessed] = useState([]);
  const [dateOrder, setDateOrder] = useState('dmy');
  const [defaultType, setDefaultType] = useState('expense');
  const [year, setYear] = useState(new Date().getFullYear());
  const [day, setDay] = useState('first');
  const [items, setItems] = useState([]);
  const [existing, setExisting] = useState([]);
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  const [stepErr, setStepErr] = useState('');
  const [result, setResult] = useState(null);
  const [undone, setUndone] = useState(null);

  useEffect(() => {
    api.getCategories().then((r) => setCats(r.data || [])).catch((e) => setPageErr(e.message));
    api.importContext({ history: 1 }).then((r) => { setHistory(P.historyMap(r.data.history)); setRecent(r.data.recent); }).catch(() => {});
  }, []);
  useEffect(() => { try { window.scrollTo(0, 0); } catch { /* ignore */ } }, [step]);


  // ตั้งค่าเริ่มต้นจากตาราง: ตารางสรุปรายเดือน หรือรายการรายวัน (หาแถวหัวตาราง + เดาคอลัมน์ + รูปแบบวันที่)
  const analyze = (g, name = '') => {
    setGrid(g);
    setStepErr('');
    setOverrides({});
    const h = P.findHeaderRow(g);
    const r = P.guessColumns(g, h);
    setHeaderIdx(h); setRoles(r); setGuessed(r);
    const dc = r.indexOf('date');
    setDateOrder(dc >= 0 ? P.guessDateOrder(g.slice(h + 1).map((row) => row[dc])) : 'dmy');
    const d = P.detectMonthly(g);
    setDetect(d);
    setMode(d ? 'monthly' : 'rows');
    // ปีของตารางสรุปรายเดือน: จากชื่อแท็บ/ไฟล์ (เช่น "ปี2025") ถ้าไม่มีใช้ปีที่ใกล้ที่สุดที่ไม่เป็นอนาคต
    if (d) { const m = d.months.find((x) => !x.year); setYear(P.yearFromName(name) || (m ? P.defaultYearFor(m.month) : new Date().getFullYear())); }
  };

  const onGrid = (s) => {
    setSrc(s);
    setImported({});
    let g = s.grid;
    let sheetName = '';
    if (s.sheets) {
      const all = s.sheets.map((name) => { const grid = s.gridOf(name); return { name, grid, summary: P.sheetSummary(grid, undefined, name) }; });
      setSheetInfo(all.map(({ name, summary }) => ({ name, summary })));
      const pick = P.pickDefaultSheet(all, { linkGrid: s.linkGrid });
      setSheet(pick.name); setSheetWhy(pick.reason);
      sheetName = pick.name;
      g = all.find((x) => x.name === pick.name).grid;
    } else setSheetInfo([]);
    if (!g || !g.length) { setPageErr('ไม่พบข้อมูลในไฟล์นี้'); return; }
    setPageErr('');
    analyze(g, s.sheets ? sheetName : s.name);
    setStep(1);
  };
  const changeSheet = (name) => { setSheet(name); setSheetWhy('user'); analyze(src.gridOf(name), name); };

  const monthlyBuilt = useMemo(() => (mode === 'monthly' && detect ? P.buildMonthlyItems(grid, { detect, year, day, defaultType, categories: cats, history, overrides }) : null), [mode, detect, grid, year, day, defaultType, cats, history, overrides]);
  const setRowOverride = (line, patch) => setOverrides((o) => {
    const cur = o[line] || {};
    const next = { ...cur, ...patch };
    if ('type' in patch && patch.type !== cur.type) delete next.category_id; // เปลี่ยนประเภท: ให้ระบบเดาหมวดใหม่
    return { ...o, [line]: next };
  });
  const mapProblem = mode === 'rows' ? P.mappingProblem(roles) : '';
  // เดือนของรายการที่จะได้ (ใช้ตรวจนับซ้ำระหว่างแท็บรายวันกับแท็บสรุปรายเดือน)
  const previewMonths = useMemo(() => {
    if (step !== 1) return [];
    if (mode === 'monthly') return monthlyBuilt ? P.monthKeysOf(monthlyBuilt.items) : [];
    if (mapProblem) return [];
    return P.monthKeysOf(P.buildRowItems(grid, { headerIdx, roles, dateOrder, defaultType }).items);
  }, [step, mode, monthlyBuilt, mapProblem, grid, headerIdx, roles, dateOrder, defaultType]);
  const monthsKey = previewMonths.slice(0, 60).join(',');
  useEffect(() => {
    if (!monthsKey) { setMonthStats({}); return undefined; }
    let alive = true;
    api.importContext({ months: monthsKey }).then((r) => { if (alive) setMonthStats(r.data.months || {}); }).catch(() => {});
    return () => { alive = false; };
  }, [monthsKey]);
  const conflicts = useMemo(() => P.conflictMonths(mode, previewMonths, monthStats), [mode, previewMonths, monthStats]);
  const conflictCount = mode === 'monthly' && monthlyBuilt ? monthlyBuilt.items.filter((i) => conflicts[i.date.slice(0, 7)]).length : 0;
  const setRole = (i, role) => setRoles((rs) => rs.map((r, k) => (k === i ? role : r !== 'skip' && r === role ? 'skip' : r)));

  // ขั้นที่ 2 → 3: สร้างรายการ แล้วตรวจซ้ำกับรายการเดิมในช่วงวันที่เดียวกัน
  const toReview = async () => {
    setStepErr('');
    const built = mode === 'monthly' ? monthlyBuilt.items : P.buildRowItems(grid, { headerIdx, roles, dateOrder, defaultType, categories: cats, history }).items;
    if (!built.length) { setStepErr('ไม่พบรายการที่มีจำนวนเงิน ตรวจการเลือกคอลัมน์อีกครั้ง'); return; }
    if (built.length > P.MAX_ROWS) { setStepErr(`มี ${built.length} รายการ เกินครั้งละ ${P.MAX_ROWS} รายการ แบ่งไฟล์เป็นช่วงเดือนแล้วนำเข้าทีละส่วน`); return; }
    setBusy(true);
    let ex = [];
    try {
      const range = P.dateRange(built);
      if (range) ex = (await api.importContext(range)).data.existing;
    } catch (e) {
      setStepErr(`ตรวจรายการซ้ำไม่สำเร็จ: ${e.message}`);
      setBusy(false);
      return;
    }
    setBusy(false);
    setExisting(ex);
    const marked = P.markFuture(P.markMonthConflicts(P.markDuplicates(built, ex), conflicts), todayIso()).map((it) => {
      const status = P.statusOf(it);
      return { ...it, status, checked: status === 'ok', cat0: it.category_id, catEdited: false };
    });
    setItems(marked);
    setFilter('all');
    setStep(2);
  };

  const update = (id, patch) => {
    setItems((list) => {
      const next = list.map((it) => (it.id === id ? applyEdit(it, patch, cats, history) : it));
      if (!('date' in patch) && !('amountText' in patch) && !('type' in patch)) {
        return next.map((it) => (it.id === id ? { ...it, status: P.statusOf(it) } : it));
      }
      // วันที่/ยอด/ประเภทเปลี่ยน: ตรวจซ้ำใหม่ทั้งชุด (คงการติ๊กเดิมไว้)
      const keep = new Map(next.map((it) => [it.id, it.checked]));
      return P.markFuture(P.markMonthConflicts(P.markDuplicates(next, existing), conflicts), todayIso()).map((it) => {
        const status = P.statusOf(it);
        const was = list.find((x) => x.id === it.id);
        let checked = keep.get(it.id);
        if (it.id === id && (status === 'dup' || status === 'future') && was.status !== status) checked = false;
        return { ...it, status, checked: status === 'error' ? false : checked };
      });
    });
  };

  const chosen = items.filter((i) => i.checked && i.status !== 'error');
  const missingCat = chosen.some((i) => !i.category_id);
  const totals = chosen.reduce((t, i) => { t[i.type] += i.amount; return t; }, { income: 0, expense: 0 });

  const doImport = async () => {
    setStepErr('');
    setBusy(true);
    try {
      const r = await api.importTransactions({
        source: src.source,
        mode,
        items: chosen.map((i) => ({ type: i.type, transaction_date: i.date, amount: i.amount, note: i.note, category_id: i.category_id })),
        stats: {
          rows_total: items.length,
          mapping_changed: mode === 'rows' && roles.some((r, k) => r !== guessed[k]),
          auto_categorized: chosen.filter((i) => i.catSource !== 'fallback' && i.catSource !== 'user').length,
          category_edited: chosen.filter((i) => i.catEdited || (i.catSource === 'user' && i.category_id !== i.catGuess)).length,
          dup_skipped: items.filter((i) => (i.status === 'dup' || i.status === 'future') && !i.checked).length,
          error_skipped: items.filter((i) => i.status === 'error').length,
        },
      });
      const ds = chosen.map((i) => i.date).sort();
      setResult({
        ...r.data,
        first: ds[0], last: ds[ds.length - 1],
        dupSkipped: items.filter((i) => i.status === 'dup' && !i.checked).length,
        errSkipped: items.filter((i) => i.status === 'error').length,
        otherSkipped: items.filter((i) => i.status === 'ok' && !i.checked).length,
        auto: chosen.filter((i) => i.catSource !== 'fallback' && i.catSource !== 'user').length,
      });
      setUndone(null);
      if (sheet && src.sheets) setImported((m) => ({ ...m, [sheet]: { count: r.data.count, mode, months: P.monthKeysOf(chosen) } }));
      setStep(3);
    } catch (e) {
      setStepErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const undo = async (batchId) => {
    if (!window.confirm('ยกเลิกการนำเข้าครั้งนี้? รายการที่นำเข้าในครั้งนั้นจะถูกลบทั้งหมด (รวมรายการที่แก้ไขไปแล้ว)')) return;
    setBusy(true);
    try {
      const r = await api.undoImport(batchId);
      setUndone(r.message);
      setRecent(null);
    } catch (e) {
      setPageErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  // นำเข้าแท็บอื่นจากไฟล์เดิม (ไม่ต้องเลือกไฟล์/วางลิงก์ใหม่)
  const openSheet = (name) => { setSheet(name); setSheetWhy('user'); analyze(src.gridOf(name), name); setResult(null); setUndone(null); setItems([]); setStep(1); };
  // แท็บนี้อาจนับซ้ำกับแท็บที่นำเข้าไปแล้วในรอบนี้ไหม (รายวัน vs สรุปรายเดือน เดือนเดียวกัน)
  const sheetRisk = (info) => {
    const want = info.summary.kind === 'monthly' ? 'rows' : info.summary.kind === 'rows' ? 'monthly' : null;
    if (!want) return false;
    return Object.values(imported).some((x) => x.mode === want && x.months.some((k) => info.summary.months.includes(k)));
  };
  const restart = () => { setStep(0); setSrc(null); setItems([]); setResult(null); setUndone(null); setPageErr(''); setStepErr(''); setSheetInfo([]); setImported({}); };

  return (
    <div className="im">
      <style>{css}</style>
      <Link to="/transactions" className="im-crumb"><IconBack size={14} /> รายการ</Link>
      <h1>นำเข้ารายการจากไฟล์</h1>
      <Steps step={step} />
      {pageErr && <div className="im-note r" style={{ marginBottom: 14 }}><IconWarn size={14} /><span>{pageErr}</span></div>}
      {undone && step === 0 && <div className="im-note" style={{ marginBottom: 14 }}><IconCheck size={14} /><span>{undone}</span></div>}

      {step === 0 && <StepPick onGrid={onGrid} recent={recent} onUndoRecent={() => undo(recent.batch_id)} />}

      {step === 1 && (
        <div className="im-card">
          <div className="im-file">
            <IconSheet size={18} style={{ color: '#74896F' }} />
            <b>{src.name}</b>
            {sheetInfo.length > 1 && (
              <>
                <span style={{ color: '#8A8177' }}>· {src.source === 'sheet' ? 'แท็บ' : 'ชีต'}</span>
                <select className="im-sel g" value={sheet} onChange={(e) => changeSheet(e.target.value)} aria-label="เลือกแท็บ" data-im-sheet>
                  {sheetInfo.map((x) => <option key={x.name} value={x.name} disabled={x.summary.kind === 'empty'}>{`${x.name} · ${x.summary.label}${imported[x.name] ? ' · นำเข้าแล้ว' : ''}`}</option>)}
                </select>
              </>
            )}
            <span className="sp">
              {sheetInfo.length > 1 && sheetWhy === 'link' ? 'เลือกไว้ตามลิงก์ · ' : sheetInfo.length > 1 && sheetWhy === 'name' ? 'เลือกตามเดือน/ปีปัจจุบัน · ' : ''}
              {mode === 'monthly' ? `ตารางสรุปรายเดือน ${detect.months.length} เดือน` : `พบ ${Math.max(0, grid.length - headerIdx - 1)} แถว${headerIdx >= 0 ? ` · หัวตารางอยู่แถวที่ ${headerIdx + 1}` : ' · ไม่พบแถวหัวตาราง'}`}
            </span>
            <button type="button" className="im-link" onClick={restart}>เปลี่ยนไฟล์</button>
          </div>
          {detect && (
            <div className="im-mode">
              <IconSheet size={16} />
              {mode === 'monthly'
                ? <span><b>พบตารางสรุปรายเดือน</b> · แต่ละช่องเป็นยอดรวมของเดือน ระบบจะสร้าง 1 รายการต่อ 1 ช่องที่มีตัวเลข</span>
                : <span>ไฟล์นี้อาจเป็นตารางสรุปรายเดือน</span>}
              <button type="button" className="im-link" onClick={() => setMode(mode === 'monthly' ? 'rows' : 'monthly')} data-im-mode>
                {mode === 'monthly' ? 'ไม่ใช่ ใช้แบบรายการรายวัน' : 'ใช้แบบสรุปรายเดือน'}
              </button>
            </div>
          )}
          <MonthWarn conflicts={conflicts} mode={mode} />
          {mode === 'monthly'
            ? <MapMonthly detect={detect} built={monthlyBuilt} cats={cats} setRowOverride={setRowOverride} year={year} setYear={setYear} day={day} setDay={setDay} conflicts={conflicts} />
            : <MapRows grid={grid} headerIdx={headerIdx} roles={roles} guessed={guessed} setRole={setRole} dateOrder={dateOrder} setDateOrder={setDateOrder} defaultType={defaultType} setDefaultType={setDefaultType} />}
          {(mapProblem || stepErr) && <div className="im-note r" style={{ marginTop: 14 }} data-im-err><IconWarn size={14} /><span>{mapProblem || stepErr}</span></div>}
          <div className="im-actions">
            {mode === 'monthly' && monthlyBuilt && (
              <span style={{ color: '#8A8177' }}>จะได้ <b style={{ color: '#3F3A34' }}>{monthlyBuilt.items.length} รายการ</b> · รายรับ {monthlyBuilt.items.filter((i) => i.type === 'income').length} · รายจ่าย {monthlyBuilt.items.filter((i) => i.type === 'expense').length}{conflictCount > 0 && ` · ไม่ติ๊กไว้ ${conflictCount} รายการ`}</span>
            )}
            <div className="r">
              <button type="button" className="btn btn-line" onClick={restart}>ย้อนกลับ</button>
              <button type="button" className="btn" disabled={!!mapProblem || busy} onClick={toReview} data-im-next>{busy ? 'กำลังตรวจ…' : 'ถัดไป: ตรวจรายการ'}</button>
            </div>
          </div>
        </div>
      )}

      {step === 2 && (
        <>
          <Review items={items} cats={cats} filter={filter} setFilter={setFilter} update={update} narrow={narrow} />
          {stepErr && <div className="im-note r" style={{ marginTop: 14 }} data-im-err><IconWarn size={14} /><span>{stepErr}</span></div>}
          {missingCat && <div className="im-err">มีรายการที่ยังไม่ได้เลือกหมวด</div>}
          <div className="im-foot">
            <button type="button" className="btn btn-line" onClick={() => { setStep(1); setStepErr(''); }}>ย้อนกลับ</button>
            <span className="sum">
              เลือกไว้ <b>{chosen.length} รายการ</b>
              <span className="x"> · รายจ่าย <b className="amt e">{fmt(totals.expense)}</b> · รายรับ <b className="amt i">{fmt(totals.income)}</b></span>
            </span>
            <button type="button" className="btn" disabled={!chosen.length || missingCat || busy} onClick={doImport} data-im-import>{busy ? 'กำลังนำเข้า…' : `นำเข้า ${chosen.length} รายการ`}</button>
          </div>
        </>
      )}

      {step === 3 && result && (
        <div className="im-card im-done">
          <div className="ic"><IconOk size={40} /></div>
          {undone ? (
            <>
              <h2>{undone}</h2>
              <div style={{ color: '#8A8177' }}>รายการของการนำเข้าครั้งนี้ถูกลบแล้ว</div>
              <div className="im-nums" style={{ margin: '18px 0 0' }}><button type="button" className="btn" onClick={restart}>นำเข้าไฟล์ใหม่</button></div>
            </>
          ) : (
            <>
              <h2>นำเข้า {result.count} รายการแล้ว</h2>
              <div style={{ color: '#8A8177' }}>
                {sheetInfo.length > 1 && `แท็บ “${sheet}” · `}
                {result.first === result.last ? shortDate(result.first) : `${shortDate(result.first)} – ${shortDate(result.last)}`}
                {result.dupSkipped > 0 && ` · ข้ามรายการอาจซ้ำ ${result.dupSkipped} รายการ`}
                {result.errSkipped > 0 && ` · ข้ามรายการที่มีปัญหา ${result.errSkipped} รายการ`}
                {result.otherSkipped > 0 && ` · ไม่ได้เลือก ${result.otherSkipped} รายการ`}
              </div>
              <div className="im-nums" style={sheetInfo.length > 1 ? { margin: '18px 0' } : undefined}>
                <div><div style={{ color: '#8A8177', fontSize: 13 }}>รายจ่าย</div><div className="v amt e">{fmt(result.expense_total)}</div></div>
                <div><div style={{ color: '#8A8177', fontSize: 13 }}>รายรับ</div><div className="v amt i">{fmt(result.income_total)}</div></div>
                <div><div style={{ color: '#8A8177', fontSize: 13 }}>จัดหมวดอัตโนมัติ</div><div className="v">{result.auto} / {result.count}</div></div>
              </div>
              {sheetInfo.length > 1 && (
                <div className="im-tabs-left" data-im-tabs-left>
                  <div style={{ fontWeight: 600, marginBottom: 6 }}>แท็บอื่นในไฟล์เดียวกัน</div>
                  {sheetInfo.filter((x) => x.summary.kind !== 'empty').map((x) => {
                    const done = imported[x.name];
                    const risk = !done && sheetRisk(x);
                    return (
                      <div key={x.name} className="row">
                        <span className="n">{x.name} <span>· {done ? `นำเข้าแล้ว ${done.count} รายการ` : `${x.summary.label}${risk ? ' · มีเดือนที่อาจนับซ้ำ' : ''}`}</span></span>
                        {done
                          ? <span className="im-tag ok"><IconCheck size={12} /> นำเข้าแล้ว</span>
                          : <button type="button" className={`btn btn-sm btn-line${risk ? ' risk' : ''}`} onClick={() => openSheet(x.name)} data-im-opensheet={x.name}>นำเข้าแท็บนี้</button>}
                      </div>
                    );
                  })}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-line" onClick={restart}>นำเข้าไฟล์อื่น</button>
                <button type="button" className="btn" onClick={() => navigate('/transactions')}>ดูรายการที่นำเข้า</button>
              </div>
              <div className="im-undo">
                <span>{sheetInfo.length > 1 ? 'นำเข้าผิดแท็บ?' : 'นำเข้าผิดไฟล์?'}</span>
                <button type="button" className="im-link red" disabled={busy} onClick={() => undo(result.batch_id)} data-im-undo><IconUndo size={14} /> ยกเลิกการนำเข้าครั้งนี้</button>
                <span>ทำได้ภายใน 24 ชั่วโมง</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
