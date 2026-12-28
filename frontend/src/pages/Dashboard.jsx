import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import BalanceAdjustModal from '../components/BalanceAdjustModal.jsx';
import InsightTiles from '../components/InsightTiles.jsx';
import MonthYearPicker from '../components/MonthYearPicker.jsx';
import { catLevel, ratioLabel, LEVEL_COLORS } from '../utils/planFormat.js';

// ตัวเลขแบบไม่มีทศนิยม (ใช้ในแถบ "ใช้ได้อีก") ถ้ามีสตางค์จริงยังแสดงทศนิยม
const baht0 = (n) => (n || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 });

const fmt = (n) =>
  (n || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// จำนวนเงินในการ์ดสรุป: ตัวเลขหลัก + สตางค์ (มือถือแสดงสตางค์ตัวเล็ก)
const Money = ({ n, sign = '' }) => { const [i, d] = fmt(n).split('.'); return <>{sign}฿{i}<span className="sum-dec">.{d}</span></>; };
// ตัวเลขรองใต้ตัวเลขหลัก: จอคอมแสดงสตางค์ / มือถือปัดเป็นบาท
const Money2 = ({ n, sign = '' }) => <><span className="m-full">{sign}฿{fmt(n)}</span><span className="m-short">{sign}฿{Math.round(n || 0).toLocaleString('th-TH')}</span></>;

const monthShort = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('th-TH', { month: 'short' });
};

// ยอดคงเหลือสิ้นเดือนของทั้ง 6 เดือนในกราฟ: เริ่มจากยอดของเดือนที่เลือก แล้วย้อนกลับด้วยรายรับ-รายจ่ายของแต่ละเดือน
function closingSeries(trend, closing) {
  const out = new Array(trend.length);
  out[trend.length - 1] = closing;
  for (let i = trend.length - 2; i >= 0; i -= 1) {
    out[i] = Math.round((out[i + 1] - (trend[i + 1].income - trend[i + 1].expense - (trend[i + 1].saving || 0) + (trend[i + 1].adjust || 0))) * 100) / 100;
  }
  return out;
}

// ---------- กราฟแนวโน้ม 6 เดือน (แท่งคู่ รายรับ/รายจ่าย + เส้นยอดคงเหลือ) ----------
function TrendChart({ data, balances }) {
  // เก็บข้อมูลของเดือนที่กำลังถูกเมาส์ชี้ (ชี้ที่แท่งหรือที่ว่างของคอลัมน์เดือนนั้นก็ได้)
  const [hovered, setHovered] = React.useState(null);
  // ตำแหน่งจริงบนหน้าจอ (px) ของกึ่งกลางแต่ละเดือนและพื้นที่แท่ง ใช้วาดเส้นให้ตรงกับแท่งโดยไม่เปลี่ยนเลย์เอาต์เดิม
  const [geo, setGeo] = React.useState(null);
  const plotRef = React.useRef(null);

  const n = data.length;
  const max = Math.max(1, ...data.flatMap((d) => [d.income, d.expense]));
  const hasLine = !!balances && balances.length === n; // มียอดคงเหลือรายเดือน (แสดงในกล่องตอนชี้/แตะ)
  // เส้นยอดคงเหลือทับแท่งเอาออกแล้ว (28 ธ.ค.): ใช้สเกลแยกจากแท่ง ผู้ทดลองสับสนว่าจุดสูงกว่าแท่ง — ตัวเลขยังอยู่ในกล่องตอนชี้/แตะ
  const drawLine = false;
  const balancesKey = hasLine ? balances.join(',') : '';

  React.useLayoutEffect(() => {
    const el = plotRef.current;
    if (!drawLine || !hasLine || !el) {
      setGeo(null);
      return undefined;
    }
    const measure = () => {
      const cols = el.querySelectorAll('[data-month]');
      const bars = el.querySelector('[data-bars]');
      if (!el.clientWidth || cols.length !== n || !bars) {
        setGeo(null);
        return;
      }
      setGeo({
        w: el.clientWidth,
        h: el.clientHeight,
        top: cols[0].offsetTop + bars.offsetTop,
        height: bars.offsetHeight,
        // จุดของเส้นอยู่กึ่งกลางแท่งรายรับ (สีเขียว) ของแต่ละเดือน — เดือนที่ยอดเป็น 0 ใช้ตำแหน่งของแท่งรายรับที่เว้นไว้
        x: Array.from(cols).map((c) => {
          const inc = c.querySelector('[data-bar="income"]');
          return inc ? c.offsetLeft + inc.offsetLeft + inc.offsetWidth / 2 : c.offsetLeft + c.offsetWidth / 2;
        }),
      });
    };
    measure();
    window.addEventListener('resize', measure);
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(el);
    }
    return () => {
      window.removeEventListener('resize', measure);
      if (ro) ro.disconnect();
    };
  }, [n, hasLine, balancesKey]);

  // เส้นยอดคงเหลือใช้สเกลของตัวเอง (ต่ำสุด-สูงสุดของ 6 เดือน เว้นขอบบน/ล่าง) เพราะยอดคงเหลืออาจใหญ่หรือติดลบเทียบกับแท่ง
  let line = null;
  if (drawLine && hasLine && geo) {
    const lo = Math.min(...balances);
    const hi = Math.max(...balances);
    const yPct = (v) => (hi === lo ? 50 : 10 + ((v - lo) / (hi - lo)) * 80);
    const r2 = (v) => Math.round(v * 100) / 100; // ปัดเศษทศนิยม 2 ตำแหน่ง ให้พิกัด SVG อ่านง่าย
    line = balances.map((v, i) => ({ x: r2(geo.x[i]), y: r2(geo.top + geo.height * (1 - yPct(v) / 100)) }));
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
      {/* พื้นที่กราฟ (ยืดให้การ์ดสูงเท่าการ์ดสัดส่วนรายจ่ายข้างๆ อย่างน้อย 180px) */}
      <div
        ref={plotRef}
        data-trend-plot
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'flex-end',
          gap: 12,
          flex: '1 1 auto',
          minHeight: 180,
          padding: '0 4px'
        }}
      >
        {data.map((d, i) => (
          <div
            key={d.month}
            data-month={d.month}
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered(null)}
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              height: '100%',
              justifyContent: 'flex-end',
              position: 'relative'
            }}
          >
            {/* กล่อง Tooltip แสดงข้อมูลของเดือนที่กำลังชี้ */}
            {hovered === i && (
              <div data-trend-tip style={{
                position: 'absolute',
                bottom: '100%',
                marginBottom: 8,
                background: '#3F3A34',
                color: '#fff',
                padding: '10px 12px',
                borderRadius: 8,
                fontSize: 12,
                width: 150,
                zIndex: 10,
                boxShadow: '0 3px 10px rgba(0,0,0,0.2)',
                pointerEvents: 'none'
              }}>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>
                  {monthShort(d.month)}
                </div>
                <div style={{ color: '#86efac', marginBottom: 3 }}>
                  รายรับ: ฿{fmt(d.income)}
                </div>
                <div style={{ color: '#fca5a5', marginBottom: hasLine ? 3 : 0 }}>
                  รายจ่าย: ฿{fmt(d.expense)}
                </div>
                {hasLine && (
                  <div data-trend-tip-balance style={{ color: '#c7d2fe' }}>
                    ยอดคงเหลือ: ฿{fmt(balances[i])}
                  </div>
                )}
              </div>
            )}

            {/* แท่งกราฟรายรับและรายจ่าย */}
            <div data-bars style={{
              display: 'flex',
              alignItems: 'flex-end',
              gap: 3,
              width: '100%',
              height: '100%',
              justifyContent: 'center'
            }}>
              <div
                data-bar="income"
                style={{
                  width: '40%',
                  height: `${(d.income / max) * 100}%`,
                  background: '#16a34a',
                  borderRadius: '4px 4px 0 0',
                  minHeight: d.income > 0 ? 2 : 0,
                  cursor: 'pointer'
                }}
              />

              <div
                data-bar="expense"
                style={{
                  width: '40%',
                  height: `${(d.expense / max) * 100}%`,
                  background: '#dc2626',
                  borderRadius: '4px 4px 0 0',
                  minHeight: d.expense > 0 ? 2 : 0,
                  cursor: 'pointer'
                }}
              />
            </div>

            {/* ชื่อเดือน */}
            <div style={{
              fontSize: 12,
              marginTop: 6,
              color: '#6b7280'
            }}>
              {monthShort(d.month)}
            </div>
          </div>
        ))}

        {/* เส้นยอดคงเหลือ (วาดทับแท่ง ไม่รับเมาส์) */}
        {line && (
          <svg
            data-balance-line
            width={geo.w}
            height={geo.h}
            style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', overflow: 'visible' }}
          >
            <polyline
              points={line.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke="#4f46e5"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {line.map((p, i) => (
              <circle
                key={data[i].month}
                data-balance-dot
                cx={p.x}
                cy={p.y}
                r={hovered === i ? 6 : 4}
                fill="#4f46e5"
                stroke="#fff"
                strokeWidth="2"
              />
            ))}
          </svg>
        )}
      </div>

      {/* คำอธิบายสีของกราฟ */}
      <div style={{
        display: 'flex',
        gap: 16,
        justifyContent: 'center',
        flexWrap: 'wrap',
        marginTop: 10,
        fontSize: 12
      }}>
        <span>
          <span style={{
            display: 'inline-block',
            width: 10,
            height: 10,
            background: '#16a34a',
            borderRadius: 2,
            marginRight: 4
          }} />
          รายรับ
        </span>

        <span>
          <span style={{
            display: 'inline-block',
            width: 10,
            height: 10,
            background: '#dc2626',
            borderRadius: 2,
            marginRight: 4
          }} />
          รายจ่าย
        </span>

        {drawLine && hasLine && (
          <span data-balance-legend>
            <span style={{
              display: 'inline-block',
              width: 16,
              height: 3,
              background: '#4f46e5',
              borderRadius: 2,
              marginRight: 4,
              verticalAlign: 'middle'
            }} />
            ยอดคงเหลือ <span style={{ color: '#9ca3af' }}>(เส้น ใช้สเกลแยกจากแท่ง)</span>
          </span>
        )}
      </div>
    </div>
  );
}


 // ---------- กราฟวงกลมสัดส่วนรายจ่าย พร้อม Tooltip ----------
// ไอคอนหัวการ์ด (SVG แทนอิโมจิ) สีตามธีม
const ICON_PATHS = {
  dashboard: ['M4 4h7v7H4z', 'M13 4h7v4h-7z', 'M13 10h7v10h-7z', 'M4 13h7v7H4z'],
  trend: ['M3 20h18', 'M5 15l4-5 4 3 6-7', 'M15 6h4v4'],
  pie: ['M12 3a9 9 0 1 0 9 9h-9z', 'M15 3.5A9 9 0 0 1 20.5 9H15z'],
  rank: ['M5 20V12', 'M12 20V5', 'M19 20v-5', 'M3 20h18'],
};
function CardIcon({ name, size = 18 }) {
  return (
    <svg className="card-ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON_PATHS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}
function CardTitle({ icon, children, right }) {
  return <h3 className="card-title"><CardIcon name={icon} />{children}{right && <span className="card-title-r">{right}</span>}</h3>;
}

// การ์ดสัดส่วนรายจ่าย: กราฟโดนัทซ้าย (ยอดรวมตรงกลาง) รายการขวา / ชี้หรือแตะหมวดเพื่อดูยอดหมวดนั้นตรงกลาง
const pieCss = `
  .pie-wrap { display: flex; align-items: center; justify-content: center; gap: 32px; flex-wrap: wrap; padding-left: 8px; flex: 1 1 auto; align-content: center; } /* การ์ดถูกยืดให้สูงเท่ากราฟข้าง ๆ: วงกลม + รายการหมวดอยู่กลางการ์ดแนวตั้ง */
  .pie-chart { position: relative; flex-shrink: 0; }
  .pie-chart svg { display: block; overflow: visible; }
  .pie-slice { cursor: pointer; transition: opacity 0.2s ease, transform 0.2s ease; }
  .pie-slice.dim { opacity: 0.35; }
  .pie-slice.on { transform: scale(1.04); }
  .pie-center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; text-align: center; padding: 0 48px; }
  .pie-c-label { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: #8A8177; }
  .pie-c-amt { margin: 2px 0; font-size: 18px; font-weight: 700; color: #3F3A34; font-variant-numeric: tabular-nums; }
  .pie-c-sub { font-size: 12px; color: #8A8177; }
  .pie-legend { flex: 1; min-width: 160px; display: flex; flex-direction: column; gap: 4px; font-size: 14px; }
  .pie-row { display: flex; align-items: center; gap: 8px; padding: 4px 8px; border-radius: 6px; cursor: pointer; transition: opacity 0.2s ease, background 0.2s ease; -webkit-tap-highlight-color: transparent; }
  .pie-row.dim { opacity: 0.45; }
  .pie-row.on { background: #F6F3EC; }
  .pie-dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
  .pie-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #3F3A34; }
  .pie-pct { margin-left: auto; padding-left: 8px; color: #8A8177; font-variant-numeric: tabular-nums; }
  @media (prefers-reduced-motion: reduce) { .pie-slice, .pie-row { transition: none; } }
  @media (max-width: 560px) {
    .pie-wrap { flex-wrap: nowrap; gap: 14px; padding-left: 0; }
    .pie-chart { width: 130px !important; height: 130px !important; }
    .pie-center { padding: 0 24px; }
    .pie-c-label { font-size: 10px; }
    .pie-c-amt { font-size: 13px; margin: 0; }
    .pie-c-sub { display: none; }
    .pie-legend { min-width: 0; gap: 2px; font-size: 13px; }
    .pie-row { padding: 4px 6px; }
    .pie-dot { width: 8px; height: 8px; }
    .pie-pct { font-size: 12px; }
  }
`;

function ExpensePieChart({ data }) {
  const [hovered, setHovered] = React.useState(null);

  const total = data.reduce((sum, item) => sum + item.total, 0);

  if (total <= 0) {
    return (
      <p style={{ color: '#9ca3af', fontSize: 14 }}>
        ยังไม่มีข้อมูลรายจ่ายในเดือนนี้
      </p>
    );
  }

  // กราฟโดนัท: วงนอก/วงใน ตรงกลางแสดงยอดรวม (ชี้/แตะหมวด → แสดงยอดของหมวดนั้นแทน)
  const size = 220;
  const c = size / 2;
  const R = 100;
  const r = 68;
  const GAP = data.length > 1 ? 0.8 : 0; // ช่องว่างระหว่างชิ้น (องศา)

  const pt = (rad, deg) => {
    const a = (deg * Math.PI) / 180;
    return [c + rad * Math.cos(a), c + rad * Math.sin(a)];
  };

  let current = -90;
  const slices = data.map((item, index) => {
    const percentage = (item.total / total) * 100;
    const angle = (percentage / 100) * 360;
    const start = current + GAP / 2;
    const end = current + Math.max(angle - GAP / 2, GAP / 2 + 0.01);
    current += angle;
    let path;
    if (angle >= 359.99) {
      // หมวดเดียว 100%: วาดเป็นวงแหวนเต็ม
      path = `M ${c - R} ${c} A ${R} ${R} 0 1 1 ${c + R} ${c} A ${R} ${R} 0 1 1 ${c - R} ${c} M ${c - r} ${c} A ${r} ${r} 0 1 0 ${c + r} ${c} A ${r} ${r} 0 1 0 ${c - r} ${c} Z`;
    } else {
      const large = end - start > 180 ? 1 : 0;
      const [x1, y1] = pt(R, start);
      const [x2, y2] = pt(R, end);
      const [x3, y3] = pt(r, end);
      const [x4, y4] = pt(r, start);
      path = `M ${x1} ${y1} A ${R} ${R} 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A ${r} ${r} 0 ${large} 0 ${x4} ${y4} Z`;
    }
    return { ...item, index, percentage, path };
  });

  const selected = hovered !== null ? slices[hovered] : null;
  // มือถือไม่มี hover: แตะเพื่อเลือก/แตะซ้ำเพื่อยกเลิก
  const toggle = (index) => setHovered((h) => (h === index ? null : index));
  const hoverOn = (index) => (e) => { if (e.pointerType === 'mouse') setHovered(index); };
  const hoverOff = (e) => { if (e.pointerType === 'mouse') setHovered(null); };

  return (
    <div className="pie-wrap">
      <style>{pieCss}</style>

      <div className="pie-chart" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} width="100%" height="100%" role="img" aria-label="สัดส่วนรายจ่ายตามหมวดหมู่">
          {slices.map((item, index) => (
            <path
              key={index}
              d={item.path}
              fill={item.color || '#9AAB91'}
              fillRule="evenodd"
              className={`pie-slice${hovered !== null && hovered !== index ? ' dim' : ''}${hovered === index ? ' on' : ''}`}
              style={{ transformOrigin: `${c}px ${c}px` }}
              onPointerEnter={hoverOn(index)}
              onPointerLeave={hoverOff}
              onClick={() => toggle(index)}
            />
          ))}
        </svg>

        {/* ตรงกลางโดนัท */}
        <div className="pie-center" aria-live="polite">
          {selected ? (
            <>
              <div className="pie-c-label">{selected.category_name}</div>
              <div className="pie-c-amt">฿{baht0(selected.total)}</div>
              <div className="pie-c-sub">{selected.percentage.toFixed(1)}%</div>
            </>
          ) : (
            <>
              <div className="pie-c-label">รายจ่ายรวม</div>
              <div className="pie-c-amt">฿{baht0(total)}</div>
              <div className="pie-c-sub">{slices.length} หมวด</div>
            </>
          )}
        </div>
      </div>

      {/* รายการหมวดหมู่ข้างกราฟ */}
      <div className="pie-legend">
        {slices.map((item, index) => (
          <div
            key={index}
            className={`pie-row${hovered !== null && hovered !== index ? ' dim' : ''}${hovered === index ? ' on' : ''}`}
            onPointerEnter={hoverOn(index)}
            onPointerLeave={hoverOff}
            onClick={() => toggle(index)}
          >
            <span className="pie-dot" style={{ background: item.color || '#9AAB91' }} />
            <span className="pie-name">{item.category_name}</span>
            <span className="pie-pct">{item.percentage.toFixed(1)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}


// แถบ "ใช้ได้อีก" + รายการยอดเหลือแยกหมวด (เลื่อนขยายด้วย grid-template-rows 0fr ↔ 1fr)
const spendCss = `
.dash-adj { display: inline-flex; align-self: flex-end; width: auto !important; align-items: center; gap: 4px; margin-top: 2px; padding: 3px 10px; border: 1px solid #DCE5D7; border-radius: 999px; background: #F3F6F1; color: #74896F; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; }
.dash-adj:hover { background: #EAF0E6; }
  .sp-strip { margin: -4px 0 16px; padding: 14px 18px; border-radius: var(--radius, 14px); font-size: 14px; background: var(--card, #FFFDFA); color: #4F6B47; border: 1px solid var(--border, #E9E1D6); border-left: 4px solid var(--primary, #9AAB91); box-shadow: var(--shadow, 0 2px 8px rgba(100,82,60,0.05)); transition: border-color 0.2s, box-shadow 0.2s; }
  .sp-strip:hover { border-color: #DCD3C5; border-left-color: var(--primary-dark, #74896F); box-shadow: 0 4px 14px rgba(100,82,60,0.09); }
  .sp-title { margin-right: 8px; font-weight: 700; color: #40563C; }
  .sp-pct { color: #8A8177; font-size: 13px; }
  .sp-over { color: #A2522A; font-weight: 600; }
  .sp-meter { position: relative; display: flex; height: 8px; margin: 10px 0 2px; border-radius: 4px; background: #EFEBE3; overflow: hidden; }
  .sp-meter i { display: block; height: 100%; }
  .sp-meter .u { background: #9AAB91; }
  .sp-meter.full .u { background: #E2A27E; }
  .sp-strip .sp-text { color: #4B4740; }
  .sp-meter .r { background: repeating-linear-gradient(135deg, #C9D4C2 0 4px, #E3E8DE 4px 8px); }
  .sp-reserved { margin: 8px 0 0; font-size: 12.5px; color: #8A8177; }
  .sp-strip.neg { color: #A2522A; border-color: #F3E1D5; border-left-color: #E2A27E; }
  .sp-strip.neg:hover { border-color: #F1CDB7; border-left-color: #D08A60; box-shadow: 0 2px 8px rgba(162,82,42,0.10); }
  .sp-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  .sp-muted { color: #8A8177; font-size: 13px; }
  .sp-actions { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; }
  .sp-link { display: inline-flex; align-items: center; gap: 5px; padding: 4px 12px; border-radius: 999px; background: #fff; border: 1px solid #C9D4C2; color: #5E7558; font-size: 13px; font-weight: 500; text-decoration: none; transition: border-color 0.2s, color 0.2s, box-shadow 0.2s; }
  .sp-link svg { transition: transform 0.2s ease; }
  .sp-link:hover { border-color: #9AAB91; color: #4F6B47; box-shadow: 0 1px 3px rgba(79,107,71,0.12); }
  .sp-link:hover svg { transform: translateX(2px); }
  .sp-strip.neg .sp-link { border-color: #EDC7AE; color: #A2522A; }
  .sp-strip.neg .sp-link:hover { border-color: #E2A27E; }
  .sp-toggle { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 999px; border: none; background: transparent; color: #74896F; cursor: pointer; transition: background 0.2s, color 0.2s; }
  .sp-toggle:hover { background: rgba(116,137,111,0.12); color: #4F6B47; }
  .sp-strip.neg .sp-toggle { color: #B9764F; }
  .sp-chev { transition: transform 0.25s ease; }
  .sp-chev.open { transform: rotate(180deg); }
  .sp-details { display: grid; grid-template-rows: 0fr; opacity: 0; transition: grid-template-rows 0.25s ease, opacity 0.2s ease; }
  .sp-details.open { grid-template-rows: 1fr; opacity: 1; }
  .sp-details-inner { overflow: hidden; min-height: 0; }
  .sp-list { margin-top: 10px; padding-top: 10px; border-top: 1px dashed #E6EAE2; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 28px; row-gap: 12px; }
  .sp-strip.neg .sp-list { border-top-color: #F3E1D5; }
  .sp-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; column-gap: 10px; row-gap: 5px; font-size: 13px; color: #4B4740; }
  .sp-name { display: inline-flex; align-items: center; gap: 7px; min-width: 0; }
  .sp-dot { width: 8px; height: 8px; border-radius: 999px; flex: none; }
  .sp-ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sp-bar { grid-column: 1 / -1; grid-row: 2; height: 6px; border-radius: 999px; background: #F0F2EE; overflow: hidden; }
  .sp-bar > span { display: block; height: 100%; border-radius: 999px; opacity: 0.85; }
  .sp-amt { white-space: nowrap; text-align: right; color: #4F6B47; font-weight: 500; }
  .sp-amt.over { color: #B9622F; }
  .sp-amt .sp-muted { font-weight: 400; font-size: 12px; }
  .sp-more { grid-column: 1 / -1; font-size: 12px; color: #74896F; text-decoration: none; justify-self: start; }
  .sp-more:hover { text-decoration: underline; }
  @media (max-width: 620px) {
    .sp-list { grid-template-columns: 1fr; row-gap: 10px; }
  }
  .sum-c { display: flex; flex-direction: column; justify-content: flex-start; gap: 12px; box-sizing: border-box; padding: 20px 22px !important; }
  .sum-l { min-width: 0; }
  .sum-t { margin-bottom: 4px; font-size: 15px; font-weight: 500; color: #6b7280; }
  .sum-v { font-size: 30px; font-weight: 700; line-height: 1.25; white-space: nowrap; }
  .sum-r { flex: 1; display: flex; flex-direction: column; gap: 6px; box-sizing: border-box; padding-top: 10px; border-top: 1px dashed #E9E3D8; font-size: 13.5px; color: #6b7280; white-space: nowrap; }
  .sum-r > span { display: flex; justify-content: space-between; gap: 12px; }
  .sum-r > b { align-self: flex-start; }
  .sum-r b { font-weight: 600; color: #4B4740; }
  @media (max-width: 480px) { .sum-c { padding: 16px 18px !important; gap: 10px; } .sum-t { font-size: 14px; } .sum-v { font-size: 26px; } .sum-r { font-size: 13px; } }
  .sum-h { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .sum-h .sum-t { margin-bottom: 0; }
  .sum-h + .sum-v { margin-top: 4px; }
  .sum-act, .sum-m, .m-short { display: none !important; }
  .sum-bar { display: block !important; height: 6px; border-radius: 9px; background: #EFE9DF; overflow: hidden; }
  .sum-bar i { display: block; height: 100%; border-radius: 9px; }
  .sum-more { align-self: flex-start; padding: 0; border: 0; background: none; font: inherit; font-size: 12px; color: #5E7558; cursor: pointer; }
  /* มือถือ: การ์ดสรุป 2×2 + การ์ดงบ / ปุ่มปรับยอด-ดูงบขึ้นไปข้างหัวข้อ / แถบงบยาวด้านล่างแสดงเฉพาะตอนเปิดดูแยกหมวด */
  /* แท็บเล็ต: การ์ดเล็กใน Insight เคยถูกบีบ 2 ช่องในครึ่งจอจนข้อความถูกตัด */
  @media (min-width: 641px) and (max-width: 1024px) {
    .db-rank-row { grid-template-columns: 1fr !important; }
    /* จำนวนช่องตามจำนวนการ์ด ไม่ให้มีใบเดี่ยวค้างแถวล่าง: 3 ใบ = แถวเดียว 3 ช่อง / 2 หรือ 4 ใบ = 2 ช่อง (4 ใบ = 2×2) */
    .db-rank-row .it-tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .db-rank-row .it-tiles:has(> .it-t:nth-child(4)),
    .db-rank-row .it-tiles:not(:has(> .it-t:nth-child(3))) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .db-rank-row .it-tiles:not(:has(> .it-t:nth-child(4))) > .it-t:nth-child(3) .it-pop { left: auto; right: 0; }
  }
  @media (max-width: 640px) {
    .sum-grid { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 10px !important; margin-bottom: 12px !important; }
    .sum-m { display: flex !important; }
    .sum-c { padding: 12px 12px 11px !important; gap: 8px; }
    .sum-t { font-size: 12.5px; }
    .sum-v { font-size: 21px; }
    .sum-v-s { font-size: 15px; color: #8A8177; white-space: normal; }
    .sum-dec { font-size: 13px; font-weight: 600; }
    .sum-r { gap: 3px; padding-top: 7px; font-size: 11.5px; white-space: normal; line-height: 1.5; }
    .sum-r > span { display: block; }
    .sum-r-b { border-top: 0; padding-top: 0; }
    .sum-act { display: inline-flex !important; padding: 2px 8px !important; font-size: 11.5px !important; flex: none; text-decoration: none !important; }
    .sum-act-d { display: none !important; }
    .m-full { display: none !important; }
    .m-short { display: inline !important; }
    .sp-pair > .sp-strip { display: none !important; }
    .sp-pair.open > .sp-strip { display: block !important; }
    .sp-pair.open > .sp-strip .sp-head, .sp-pair.open > .sp-strip .sp-meter { display: none; }
    .sp-pair.open > .sp-strip .sp-list { margin-top: 0; padding-top: 0; border-top: 0; }
  }
  @media (max-width: 340px) { .sum-v { font-size: 18px; } .sum-dec { font-size: 11px; } }
  .sp-pair { display: grid; gap: 16px; margin: -4px 0 16px; }
  .sp-pair.two { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: stretch; }
  .sp-pair.two.open { align-items: start; }
  .sp-pair > .sp-strip, .sp-pair > .sp-nextbill { margin: 0; }
  .sp-pair.two > .sp-strip { display: flex; flex-direction: column; justify-content: center; }
  @media (min-width: 761px) { .sp-pair.two .sp-head { flex-wrap: nowrap; align-items: flex-start; } .sp-pair.two .sp-text { flex: 1 1 auto; min-width: 0; line-height: 1.6; } .sp-pair.two .sp-actions { flex: none; } .sp-pair.two .sp-over { white-space: nowrap; } }
  @media (max-width: 760px) { .sp-pair.two { grid-template-columns: minmax(0, 1fr); } }
  .sp-nextbill { display: flex; align-items: center; gap: 14px; width: 100%; box-sizing: border-box; margin: -4px 0 18px; padding: 14px 18px; border-radius: var(--radius, 14px); background: var(--card, #FFFDFA); border: 1px solid var(--border, #E9E1D6); border-left: 4px solid var(--primary, #9AAB91); box-shadow: var(--shadow, 0 2px 8px rgba(100,82,60,0.05)); font-size: 13px; color: var(--muted, #8A8177); text-decoration: none; transition: border-color 0.2s, box-shadow 0.2s, transform 0.2s; }
  .sp-nextbill:hover { border-color: #DCD3C5; border-left-color: var(--primary-dark, #74896F); box-shadow: 0 4px 14px rgba(100,82,60,0.09); }
  .sp-nextbill.soon { border-left-color: #D9B26A; }
  .sp-nextbill.over { border-left-color: #E2A27E; }
  .sp-nb-ic { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 42px; height: 42px; border-radius: 12px; background: #EEF1EA; color: var(--primary-dark, #74896F); }
  .sp-nextbill.soon .sp-nb-ic { background: #F7EFDC; color: #8A6A1F; }
  .sp-nextbill.over .sp-nb-ic { background: #FBEBDD; color: #A2522A; }
  .sp-nb-txt { display: flex; flex-direction: column; min-width: 0; line-height: 1.45; }
  .sp-nb-txt small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--muted, #8A8177); }
  .sp-nb-txt b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; font-weight: 700; color: var(--text, #3F3A34); }
  .sp-nb-amt { margin-left: auto; font-size: 18px; font-weight: 700; color: var(--text, #3F3A34); white-space: nowrap; }
  .sp-nb-right { display: flex; flex-direction: column; align-items: flex-end; margin-left: auto; line-height: 1.3; }
  .sp-nb-right .sp-nb-amt { margin-left: 0; font-size: 19px; }
  .sp-nb-due { font-size: 12px; font-weight: 600; color: var(--primary-dark, #74896F); white-space: nowrap; }
  .sp-nb-due.soon { color: #8A6A1F; }
  .sp-nb-due.over { color: #A2522A; }
  .card-title-r { margin-left: auto; }
  .tc-legend { display: inline-flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px 12px; font-size: 11.5px; font-weight: 400; color: #8A8177; }
  .tc-legend > span { display: inline-flex; align-items: center; white-space: nowrap; }
  .tc-legend > span::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 5px; border-radius: 50%; background: var(--c); }
  .tc-dot { display: inline-block; width: 9px; height: 9px; margin-right: 7px; border-radius: 50%; vertical-align: 1px; }
  .sp-nextbill-go { flex: none; display: inline-flex; color: #C2B9AB; transition: transform 0.2s, color 0.2s; }
  .sp-nextbill:hover .sp-nextbill-go { color: var(--primary-dark, #74896F); transform: translateX(3px); }
  @media (max-width: 480px) { .sp-nextbill { gap: 10px; padding: 12px 14px; } .sp-nb-right .sp-nb-amt { font-size: 16px; } .sp-nb-ic { width: 36px; height: 36px; } }
.page-title { display: inline-flex; align-items: center; gap: 10px; margin: 0; }
.page-title .card-ic { color: var(--primary-dark, #74896F); }
.card-title { display: flex; align-items: center; gap: 6px 8px; flex-wrap: wrap; margin: 0 0 12px; font-size: 16px; }
.card-ic { flex: 0 0 auto; color: var(--primary-dark, #74896F); }
.ins-head { display: flex; align-items: center; justify-content: space-between; gap: 8px 12px; flex-wrap: wrap; margin-bottom: 12px; }
.ins-head h3 { display: inline-flex; align-items: center; gap: 8px; margin: 0; font-size: 16px; }
.ins-head .ins-ic { flex: 0 0 auto; color: var(--primary-dark, #74896F); }
.ps-btn { display: inline-flex; align-items: center; gap: 6px; padding: 7px 16px; border: 1px solid var(--primary, #9AAB91); border-radius: 999px; background: #F3F6F0; color: var(--primary-dark, #74896F); font-size: 13px; font-weight: 600; text-decoration: none; transition: background .15s, color .15s; }
.ps-btn:hover { background: var(--primary-dark, #74896F); border-color: var(--primary-dark, #74896F); color: #fff; }
.ps-btn:focus-visible { outline: 2px solid var(--primary, #9AAB91); outline-offset: 2px; }
.ps-btn svg { flex: 0 0 auto; }
  @media (prefers-reduced-motion: reduce) { .sp-chev, .sp-details, .sp-link svg { transition: none; } }
`;

export default function Dashboard() {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [summary, setSummary] = useState(null);
  const [insightStats, setInsightStats] = useState(null); // ตัวเลขสำหรับการ์ด Insight แบบไทล์
  const [insightText, setInsightText] = useState([]); // ข้อความเดิม (ใช้เมื่อเซิร์ฟเวอร์ยังไม่ส่งตัวเลขแยกมา)
  const [planSummary, setPlanSummary] = useState(null); // สรุปการวางแผน (เฉพาะเดือนปัจจุบัน) โหลดแยก ถ้าโหลดไม่ได้ก็ไม่กระทบแดชบอร์ด
  const [spendOpen, setSpendOpen] = useState(false); // แถบ "ใช้ได้อีก": เปิดดูยอดเหลือแยกหมวด (เปิดหน้ามาหุบไว้ก่อน)
  const [nextBill, setNextBill] = useState(null); // บิลผ่อนถัดไป (เฉพาะเดือนปัจจุบัน)
  const [spendable, setSpendable] = useState(null);
  const [spendReady, setSpendReady] = useState(false); // โหลดงบเสร็จแล้ว (การ์ดงบบนมือถือ: มีงบ / ชวนตั้งงบ) // "ใช้ได้อีก" ตามงบ (เฉพาะเดือนปัจจุบัน) โหลดแยก ไม่กระทบแดชบอร์ดถ้าล้มเหลว
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0); // เพิ่มเมื่อปรับยอดคงเหลือ → โหลดสรุปใหม่
  const [adjustOpen, setAdjustOpen] = useState(false); // หน้าต่างปรับยอดคงเหลือ
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const params = { month, year };
        const [s, i] = await Promise.all([
          api.get('/dashboard/summary', { params }),
          api.get('/dashboard/insights', { params }),
        ]);
        setSummary(s.data.data);
        setInsightStats(i.data.data.stats || null);
        setInsightText(i.data.data.insights || []);
      } catch (err) {
        console.error('Error loading dashboard data:', err);
        // api.js โยนข้อผิดพลาดพร้อมข้อความภาษาไทย (เช่น เชื่อมต่อเซิร์ฟเวอร์ไม่ได้) ให้แสดงข้อความนั้น
        setError(err.message || 'โหลดข้อมูลแดชบอร์ดไม่สำเร็จ');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [month, year, reloadKey]);

  const curMonth = now.getMonth() + 1;
  const curYear = now.getFullYear();
  useEffect(() => {
    if (month !== curMonth || year !== curYear) {
      setPlanSummary(null);
      return undefined;
    }
    let live = true;
    api.getPlanSummary().then((r) => { if (live) setPlanSummary(r.data); }).catch(() => { if (live) setPlanSummary(null); });
    return () => { live = false; };
  }, [month, year, curMonth, curYear]);

  useEffect(() => {
    if (month !== curMonth || year !== curYear) {
      setSpendable(null);
      return undefined;
    }
    let live = true;
    setSpendReady(false);
    api.get('/dashboard/spendable')
      .then((r) => { if (live) setSpendable(r.data.data); })
      .catch(() => { if (live) setSpendable(null); })
      .finally(() => { if (live) setSpendReady(true); });
    // บิลผ่อนถัดไป (บรรทัดเล็กใต้แถบ "ใช้ได้อีก")
    api.getInstallments()
      .then((r) => { if (live) setNextBill((r && r.data && r.data.summary && r.data.summary.next_bill) || null); })
      .catch(() => { if (live) setNextBill(null); });
    return () => { live = false; };
  }, [month, year, curMonth, curYear]);

  // มาจากลิงก์ "ปรับยอด" ในหน้าอื่น (navigate('/dashboard', { state: { openAdjust: true } })): เปิดหน้าต่างปรับยอดเมื่อโหลดสรุปเสร็จ
  const wantAdjust = !!(location.state && location.state.openAdjust);
  useEffect(() => {
    if (!wantAdjust || loading || !summary) return;
    setMonth(curMonth); setYear(curYear);
    if (month === curMonth && year === curYear) {
      setAdjustOpen(true);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [wantAdjust, loading, summary, month, year, curMonth, curYear, navigate, location.pathname]);

  const cardStyle = { background: '#fff', borderRadius: 12, padding: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.08)' };
  const grid = (cols, align) => ({
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fit, minmax(min(${cols === 3 ? 220 : 340}px, 100%), 1fr))`,
    gap: 16,
    marginBottom: 16,
    // การ์ดสรุป 3 ใบ / แถวกราฟ: สูงเท่ากัน — แถวอันดับหมวด + Insight: สูงตามเนื้อหาของตัวเอง
    alignItems: align || (cols === 3 ? 'stretch' : 'start'),
  });

  const header = (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
      <h2 className="page-title"><CardIcon name="dashboard" size={22} />แดชบอร์ดสรุปภาพรวม</h2>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <MonthYearPicker
          month={month}
          year={year}
          years={[now.getFullYear() - 2, now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1]}
          onChange={(m, y) => { setMonth(m); setYear(y); }}
        />
      </div>
    </div>
  );

  if (error) {
    return (
      <div>
        {header}
        <p style={{ color: '#dc2626' }}>{error}</p>
      </div>
    );
  }
  if (loading || !summary) {
    return (
      <div>
        {header}
        <p>กำลังโหลดข้อมูลแดชบอร์ด...</p>
      </div>
    );
  }

  const prevExpense = summary.previous_month.expense;
  const changePct =
    prevExpense > 0 ? ((summary.total_expense - prevExpense) / prevExpense) * 100 : null;
  const topCategories = summary.expense_by_category || [];
  const levelMap = new Map(((planSummary && planSummary.cat_levels) || []).map((c) => [String(c.category_id), c]));
  // ชื่อเดือนบนการ์ดสรุป: เดือนปัจจุบัน = "เดือนนี้" / เดือนอื่น = "เดือน ต.ค."
  const isCurView = month === curMonth && year === curYear;
  const monthWord = isCurView ? 'เดือนนี้' : `เดือน ${new Date(year, month - 1, 1).toLocaleDateString('th-TH', { month: 'short' })}`;
  let changeLabel = null;
  if (changePct !== null) {
    const pctText = Math.abs(changePct).toFixed(1);
    if (pctText === '0.0') changeLabel = { text: 'เท่ากับเดือนก่อน', color: '#6b7280' };
    else if (changePct > 0) changeLabel = { text: `▲ มากกว่าเดือนก่อน ${pctText}%`, color: '#D0661A' };
    else changeLabel = { text: `▼ น้อยกว่าเดือนก่อน ${pctText}%`, color: '#16a34a' };
  }

  // ยอดยกมา / ยอดคงเหลือ (มาจาก backend รอบ 1) ถ้า backend ยังเป็นรุ่นเก่า ให้แสดงการ์ดแบบเดิม
  const hasCarry =
    typeof summary.opening_balance === 'number' && typeof summary.closing_balance === 'number';
  const opening = hasCarry ? summary.opening_balance : 0;
  const closing = hasCarry ? summary.closing_balance : summary.balance;
  const monthNet = Math.round((summary.balance - (summary.saving_month || 0)) * 100) / 100; // เงินที่ออมเข้าเป้าหมายหักออกแล้ว
  const round2 = (n) => Math.round(n * 100) / 100;
  const balances = hasCarry ? closingSeries(summary.monthly_trend, summary.closing_balance) : null;

  return (
    <div>
      <style>{spendCss}</style>
      {header}

      {/* การ์ดสรุปยอด 3 ใบ: รายรับ (+ ยอดยกมา) / รายจ่าย / ยอดคงเหลือ */}
      <div className="sum-grid" style={grid(3)}>
        <div className="sum-c" style={cardStyle}>
          <div className="sum-l">
            <div className="sum-t">รายรับ{monthWord}</div>
            <div className="sum-v" style={{ color: '#16a34a' }}><Money n={summary.total_income} /></div>
          </div>
          {/* ตัวเลขใหญ่คือรายรับของเดือนนี้ล้วน ๆ ยอดยกมากับยอดรวมแสดงด้านขวา (ซ่อนเมื่อยอดยกมาเป็นศูนย์) */}
          {hasCarry && opening !== 0 && (
            <div className="sum-r" data-carry-line>
              <span data-carry-opening>ยอดยกมา <b style={{ color: opening < 0 ? '#D0661A' : '#0369a1' }}><Money2 n={opening} /></b></span>
              <span data-carry-total><span className="m-full">รวมทั้งหมด</span><span className="m-short">รวม</span> <b><Money2 n={round2(opening + summary.total_income)} /></b></span>
            </div>
          )}
        </div>
        <div className="sum-c" style={cardStyle}>
          <div className="sum-l">
            <div className="sum-t">รายจ่าย{monthWord}</div>
            <div className="sum-v" style={{ color: '#D0661A' }}><Money n={summary.total_expense} /></div>
          </div>
          {/* เทียบกับเดือนก่อน: ลดลง = เขียว, เพิ่มขึ้น = ส้ม */}
          {(changeLabel || prevExpense > 0) && (
            <div className="sum-r">
              {changeLabel && <b data-expense-change style={{ color: changeLabel.color }}>{changeLabel.text}</b>}
              {prevExpense > 0 && <span data-expense-prev>เดือนก่อนใช้ <b><Money2 n={prevExpense} /></b></span>}
            </div>
          )}
        </div>
        <div className="sum-c" style={cardStyle}>
          <div className="sum-l">
            <div className="sum-h">
              <div className="sum-t">เงินคงเหลือ</div>
              {/* มือถือ: ปุ่มปรับยอดอยู่ข้างหัวข้อ (จอคอมอยู่ด้านล่าง) */}
              {isCurView && hasCarry && <button type="button" className="dash-adj sum-act" onClick={() => setAdjustOpen(true)} title="ปรับยอดให้ตรงกับเงินที่มีจริง">ปรับยอด</button>}
            </div>
            <div className="sum-v" style={{ color: closing < 0 ? '#D0661A' : '#4f46e5' }}><Money n={closing} /></div>
          </div>
          {hasCarry && (
            <div className="sum-r">
              <span>{monthNet < 0 ? `${isCurView ? 'เดือนนี้' : 'เดือนนั้น'}เงินลดลง` : `${isCurView ? 'เดือนนี้' : 'เดือนนั้น'}เงินเพิ่มขึ้น`} <b style={{ color: monthNet < 0 ? '#D0661A' : '#16a34a' }}><Money2 n={Math.abs(monthNet)} sign={monthNet >= 0 ? '+' : '−'} /></b></span>
              {/* ปรับยอดคงเหลือของเดือนนี้ (ไม่ใช่รายรับ-รายจ่าย แสดงแยกให้เห็นว่าทำไมยอดเปลี่ยน) */}
              {Math.abs(summary.adjust_month || 0) >= 0.01 && (
                <span data-adjust-month>ปรับยอด <b style={{ color: '#6F6860' }}>{summary.adjust_month > 0 ? '+' : '−'}฿{fmt(Math.abs(summary.adjust_month))}</b></span>
              )}
              {isCurView && (
                <button type="button" className="dash-adj sum-act-d" onClick={() => setAdjustOpen(true)} title="ปรับยอดให้ตรงกับเงินที่มีจริง" data-adjust-open>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13 7l4 4" /></svg>
                  ปรับยอด
                </button>
              )}
            </div>
          )}
        </div>
        {/* การ์ดที่ 4 เฉพาะมือถือ (เดือนปัจจุบัน): งบเดือนนี้ / ชวนตั้งงบ — จอคอมใช้แถบงบด้านล่างเหมือนเดิม */}
        {isCurView && spendReady && (spendable && spendable.has_budget ? (() => {
          const over = spendable.available < 0;
          const pct = spendable.limit > 0 ? Math.min(100, (spendable.spent / spendable.limit) * 100) : 0;
          const cats = spendable.categories || [];
          return (
            <div className="sum-c sum-m" style={cardStyle} data-sum-budget>
              <div className="sum-l">
                <div className="sum-h">
                  <div className="sum-t">งบเดือนนี้</div>
                  <Link to="/budgets" className="dash-adj sum-act">ดูงบ</Link>
                </div>
                <div className="sum-v" style={{ color: over ? '#D0661A' : '#3F3A34' }}>฿{Math.round(Math.abs(spendable.available)).toLocaleString('th-TH')}<span className="sum-dec"> {over ? 'เกินงบ' : 'เหลือ'}</span></div>
              </div>
              <div className="sum-r sum-r-b">
                <span className="sum-bar" aria-hidden="true"><i style={{ width: `${pct}%`, background: over ? '#E2A27E' : '#9AAB91' }} /></span>
                <span>ใช้ไป <b>฿{Math.round(spendable.spent).toLocaleString('th-TH')}</b> จาก ฿{Math.round(spendable.limit).toLocaleString('th-TH')}</span>
                {cats.length > 0 && <button type="button" className="sum-more" aria-expanded={spendOpen} onClick={() => setSpendOpen((v) => !v)} data-sum-budget-toggle>{spendOpen ? 'ซ่อนแยกหมวด ▴' : 'ดูแยกหมวด ▾'}</button>}
              </div>
            </div>
          );
        })() : (
          <div className="sum-c sum-m" style={cardStyle} data-sum-budget-empty>
            <div className="sum-l">
              <div className="sum-h">
                <div className="sum-t">งบเดือนนี้</div>
                <Link to="/budgets" className="dash-adj sum-act">ตั้งงบ</Link>
              </div>
              <div className="sum-v sum-v-s">ยังไม่ได้ตั้งงบ</div>
            </div>
            <div className="sum-r"><span>ตั้งงบไว้ ระบบจะบอกว่าเหลือใช้ได้เท่าไหร่</span></div>
          </div>
        ))}
      </div>

      {/* แถบ "ใช้ได้อีก" ตามงบ (เฉพาะเดือนปัจจุบัน และมีงบอย่างน้อย 1 หมวด) กดลูกศรเพื่อดูยอดเหลือแยกหมวด */}
      {/* งบเดือนนี้ + บิลผ่อนถัดไป: มีทั้งคู่ = แบ่งครึ่งบรรทัดเดียวกัน (มือถือเรียงลงมา) / มีอย่างเดียว = เต็มความกว้าง */}
      {((spendable && spendable.has_budget) || nextBill) && (
      <div className={`sp-pair${spendable && spendable.has_budget && nextBill ? ' two' : ''}${spendOpen ? ' open' : ''}`} data-sp-pair>
      {spendable && spendable.has_budget && (() => {
        // งบเดือนนี้: ใช้ไปเท่าไรจากงบรวม (ไม่ใช่เงินคงเหลือในบัญชี) / สีส้มเฉพาะเมื่อมีหมวดที่ใช้เกินงบจริง
        const cats = spendable.categories || [];
        const overCats = cats.filter((c) => c.spent > c.limit);
        const neg = overCats.length > 0;
        const pct = spendable.limit > 0 ? Math.round((spendable.spent / spendable.limit) * 100) : 0;
        const spentW = spendable.limit > 0 ? Math.min(100, (spendable.spent / spendable.limit) * 100) : 0;
        const resW = spendable.limit > 0 ? Math.min(100 - spentW, (spendable.reserved / spendable.limit) * 100) : 0;
        const shown = cats.slice(0, 5);
        const more = cats.length - shown.length;
        return (
          <div data-spendable className={`sp-strip${neg ? ' neg' : ''}`}>
            <div className="sp-head">
              <span className="sp-text">
                <span className="sp-title">งบเดือนนี้</span>
                ใช้ไป <strong>฿{baht0(spendable.spent)}</strong> จาก ฿{baht0(spendable.limit)} <span className="sp-pct">({pct}%)</span>
                {neg && (
                  <span className="sp-over" data-spendable-over> · เกินงบ {overCats.length} หมวด <span className="sp-muted">({overCats.slice(0, 2).map((c) => c.name).join(', ')}{overCats.length > 2 ? ' ฯลฯ' : ''})</span></span>
                )}
              </span>
              <span className="sp-actions">
                <Link to="/budgets" className="sp-link" data-spendable-link>
                  ดูงบ
                  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M2.5 6h7M6.5 3l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </Link>
                {cats.length > 0 && (
                  <button
                    type="button"
                    className="sp-toggle"
                    data-spendable-toggle
                    aria-expanded={spendOpen}
                    aria-label={spendOpen ? 'ซ่อนยอดแยกหมวด' : 'ดูยอดเหลือแยกหมวด'}
                    title={spendOpen ? 'ซ่อนยอดแยกหมวด' : 'ดูยอดเหลือแยกหมวด'}
                    onClick={() => setSpendOpen((v) => !v)}
                  >
                    <svg className={`sp-chev${spendOpen ? ' open' : ''}`} width="14" height="14" viewBox="0 0 12 12" aria-hidden="true">
                      <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                )}
              </span>
            </div>
            <div className={`sp-meter${pct > 100 ? ' full' : ''}`} aria-hidden="true" title={spendable.reserved > 0 ? `ส่วนลายคือเงินที่กันไว้สำหรับค่าประจำและงวดผ่อน ฿${baht0(spendable.reserved)}` : ''}>
              <i className="u" style={{ width: `${spentW}%` }} />
              {resW > 0 && <i className="r" style={{ width: `${resW}%` }} />}
            </div>
            {cats.length > 0 && (
              <div className={`sp-details${spendOpen ? ' open' : ''}`} data-spendable-details data-open={spendOpen ? 'true' : 'false'} aria-hidden={!spendOpen} inert={spendOpen ? undefined : ''}>
                <div className="sp-details-inner">
                  {spendable.reserved > 0 && <p className="sp-reserved" data-spendable-reserved>กันไว้สำหรับค่าประจำและงวดผ่อนที่ยังไม่จ่าย ฿{baht0(spendable.reserved)} (ส่วนลายในแถบ)</p>}
                  <div className="sp-list">
                    {shown.map((c) => {
                      const used = c.limit > 0 ? Math.min(100, ((c.spent + c.reserved) / c.limit) * 100) : 100;
                      const over = c.remaining < 0;
                      return (
                        <div key={c.category_id} className="sp-row" data-spendable-row>
                          <span className="sp-name">
                            <span className="sp-dot" style={{ background: c.color }} />
                            <span className="sp-ellipsis">{c.name}</span>
                          </span>
                          <span className="sp-bar"><span style={{ width: `${used}%`, background: over ? '#E2A27E' : c.color }} /></span>
                          <span className={`sp-amt${over ? ' over' : ''}`}>
                            {over ? `เกิน ฿${baht0(-c.remaining)}` : `เหลือ ฿${baht0(c.remaining)}`}
                            {c.reserved > 0 && <span className="sp-muted"> (กันไว้ ฿{baht0(c.reserved)})</span>}
                          </span>
                        </div>
                      );
                    })}
                    {more > 0 && (
                      <Link to="/budgets" className="sp-more">อีก {more} หมวด · ดูที่หน้างบ</Link>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* บิลผ่อนถัดไป กดแล้วไปแท็บรายการผ่อน */}
      {nextBill && (
        <Link to="/plan?tab=installments" className={`sp-nextbill${nextBill.overdue ? ' over' : nextBill.days <= 3 ? ' soon' : ''}`} data-next-bill>
          <span className="sp-nb-ic" aria-hidden="true">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="2.5" /><path d="M2.5 10h19" /><path d="M6.5 15h4" /></svg>
          </span>
          <span className="sp-nb-txt">
            <small>บิลผ่อนถัดไป · {new Date(`${nextBill.due_date}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })}</small>
            <b>{nextBill.channel_label}</b>
          </span>
          <span className="sp-nb-right">
            <span className="sp-nb-amt">฿{baht0(nextBill.total)}</span>
            <span className={`sp-nb-due${nextBill.overdue ? ' over' : nextBill.days <= 3 ? ' soon' : ''}`}>{nextBill.overdue ? `ค้างชำระ ${-nextBill.days} วัน` : nextBill.days === 0 ? 'ครบกำหนดวันนี้' : `อีก ${nextBill.days} วัน`}</span>
          </span>
          <span className="sp-nextbill-go" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></svg></span>
        </Link>
      )}
      </div>
      )}

      {hasCarry && (
        <p data-carry-note style={{ fontSize: 12, color: '#9ca3af', margin: '-4px 0 16px' }}>
          ยอดยกมาและยอดคงเหลือคำนวณจากรายการที่บันทึกในแอพเท่านั้น ไม่รวมเงินที่มีอยู่ก่อนเริ่มบันทึก และหักเงินที่ออมเข้าเป้าหมายแล้ว
        </p>
      )}

      {/* กราฟ */}
      <div style={grid(2, 'stretch')}>
        <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column' }}>
          <CardTitle icon="trend">แนวโน้มรายรับ-รายจ่าย 6 เดือนล่าสุด</CardTitle>
          <TrendChart data={summary.monthly_trend} balances={balances} />
        </div>
        <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column' }}>
          <CardTitle icon="pie">สัดส่วนรายจ่ายตามหมวดหมู่</CardTitle>
          <ExpensePieChart data={summary.expense_by_category} />
        </div>
      </div>

      {/* อันดับหมวด + Insight (แท็บเล็ต: เรียงลง กล่อง Insight เต็มความกว้าง) */}
      <div className="db-rank-row" style={grid(2)}>
        <div style={cardStyle}>
          <CardTitle
            icon="rank"
            right={topCategories.slice(0, 5).some((c) => catLevel(levelMap.get(String(c.category_id)))) && (
              <span className="tc-legend" data-top-legend title="เทียบยอดที่ใช้กับยอดปกติของคุณถึงวันนี้">
                {Object.entries(LEVEL_COLORS).map(([k, v]) => <span key={k} style={{ '--c': v.text }}>{v.short}</span>)}
              </span>
            )}
          >
            หมวดหมู่ที่ใช้จ่ายสูงสุด
          </CardTitle>
          {topCategories.length === 0 ? (
            <p style={{ color: '#9ca3af', fontSize: 14 }}>ยังไม่มีข้อมูลการใช้จ่ายในเดือนนี้</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {topCategories.slice(0, 5).map((cat, idx) => {
                const pct = summary.total_expense > 0 ? (cat.total / summary.total_expense) * 100 : 0;
                const color = cat.color || '#4f46e5';
                // สีตัวเลข = ระดับเทียบยอดปกติถึงวันนี้ (เฉพาะเดือนปัจจุบันที่มีประวัติ) ไม่มีข้อมูลเทียบ = สีปกติ
                const lv = levelMap.get(String(cat.category_id));
                const level = catLevel(lv);
                const tip = level ? `${LEVEL_COLORS[level].label} · ใช้ไป ${ratioLabel(lv.amount / lv.expected_to_date)} ของยอดปกติถึงวันนี้ (฿${fmt(lv.expected_to_date)})` : undefined;
                return (
                  <div key={idx} style={{ background: '#f9fafb', padding: '10px 12px', borderRadius: 8, borderLeft: `4px solid ${color}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ fontWeight: 600, fontSize: 14 }}>
                        อันดับ {idx + 1}. {cat.category_name}
                      </span>
                      <span style={{ fontWeight: 700, fontSize: 14, color: level ? LEVEL_COLORS[level].text : '#3F3A34' }} title={tip} data-top-level={level || 'none'}>
                        {level && <span className="tc-dot" style={{ background: LEVEL_COLORS[level].text }} aria-hidden="true" />}
                        ฿{fmt(cat.total)} ({pct.toFixed(1)}%)
                      </span>
                    </div>
                    <div style={{ height: 6, background: '#e5e7eb', borderRadius: 3 }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 3 }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div style={cardStyle}>
          <div className="ins-head">
            <h3>
              <svg className="ins-ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 18h6M10 21h4" />
                <path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1.1 2V16h5v-.2c.1-.8.5-1.5 1.1-2A6 6 0 0 0 12 3z" />
              </svg>
              บทวิเคราะห์อัตโนมัติ (Insight)
            </h3>
            <Link to="/plan" className="ps-btn" data-ps-link>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 19h16" /><path d="M7 15l4-4 3 3 5-6" />
              </svg>
              ดูการวิเคราะห์ทั้งหมด
            </Link>
          </div>
          {insightStats ? (
            <InsightTiles stats={insightStats} plan={planSummary} isCurrent={month === curMonth && year === curYear} />
          ) : (
            <ul style={{ paddingLeft: 20, margin: 0, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
              {insightText.map((text, i) => <li key={i}>{text}</li>)}
            </ul>
          )}
        </div>
      </div>
      {adjustOpen && (
        <BalanceAdjustModal
          balance={closing}
          onClose={() => setAdjustOpen(false)}
          onSaved={() => { setAdjustOpen(false); setReloadKey((k) => k + 1); }}
        />
      )}
    </div>
  );
}
