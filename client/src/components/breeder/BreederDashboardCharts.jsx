import React, { useState } from 'react';
import { BarChart3, Egg, HeartPulse, ShieldAlert } from 'lucide-react';

function ChartEmptyState({ icon: Icon, title, subtitle }) {
  return (
    <div
      style={{
        flex: 1,
        height: '100%',
        minHeight: '228px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        padding: '1.5rem 1rem',
        backgroundColor: '#f8fafc',
        borderRadius: '8px',
        border: '1px dashed #cbd5e1',
        color: '#64748b',
      }}
    >
      <Icon size={28} style={{ color: '#94a3b8', marginBottom: '0.5rem' }} aria-hidden="true" />
      <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#334155' }}>{title}</div>
      {subtitle && <div style={{ fontSize: '0.78rem', marginTop: '0.25rem', maxWidth: '340px' }}>{subtitle}</div>}
    </div>
  );
}

/**
 * Chart 1: Egg Production Trend (Pure SVG Bar Chart matching ERP Dashboard conventions)
 */
export function EggProductionTrendChart({ data = [], hasData = false, rangeLabel = '' }) {
  const [hoveredIndex, setHoveredIndex] = useState(null);

  if (!hasData || data.length === 0) {
    return (
      <ChartEmptyState
        icon={Egg}
        title="No egg production records found"
        subtitle={`No saved egg grading records exist for ${rangeLabel || 'the selected range'}.`}
      />
    );
  }

  const width = 540;
  const height = 220;
  const padLeft = 48;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 34;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const maxVal = Math.max(10, ...data.map((d) => Number(d.totalEggs || 0)));
  const ticks = [0, maxVal * 0.33, maxVal * 0.66, maxVal];
  const stepW = chartW / data.length;
  const barW = Math.max(6, Math.min(24, stepW - 6));
  const labelStride = data.length > 16 ? 3 : data.length > 10 ? 2 : 1;

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
      >
        {ticks.map((t, idx) => {
          const y = padTop + chartH - (t / maxVal) * chartH;
          const label = t >= 1000 ? `${(t / 1000).toFixed(1)}k` : `${Math.round(t)}`;
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#e2e8f0"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <text x={padLeft - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8" fontWeight="500">
                {label}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const centerX = padLeft + i * stepW + stepW / 2;
          const val = Number(d.totalEggs || 0);
          const barH = (val / maxVal) * chartH;
          const barX = centerX - barW / 2;
          const barY = padTop + chartH - barH;
          const isHovered = hoveredIndex === i;

          return (
            <g
              key={d.date || i}
              onMouseEnter={() => setHoveredIndex(i)}
              onMouseLeave={() => setHoveredIndex(null)}
              style={{ cursor: 'pointer' }}
            >
              {isHovered && (
                <rect
                  x={padLeft + i * stepW}
                  y={padTop}
                  width={stepW}
                  height={chartH}
                  fill="#f1f5f9"
                  opacity="0.7"
                  rx="3"
                />
              )}
              <rect
                x={barX}
                y={val > 0 ? barY : padTop + chartH - 1}
                width={barW}
                height={val > 0 ? Math.max(barH, 2) : 1}
                fill={val > 0 ? (isHovered ? '#047857' : '#10b981') : '#e2e8f0'}
                rx="2"
              />
              {(i % labelStride === 0 || i === data.length - 1) && (
                <text
                  x={centerX}
                  y={height - padBottom + 15}
                  textAnchor="middle"
                  fontSize="8.5"
                  fill={isHovered ? '#0f172a' : '#64748b'}
                  fontWeight={isHovered ? 700 : 500}
                >
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hoveredIndex !== null && data[hoveredIndex] && (
        <div
          style={{
            position: 'absolute',
            top: '8px',
            right: '10px',
            background: 'rgba(15, 23, 42, 0.92)',
            color: '#ffffff',
            padding: '0.45rem 0.7rem',
            borderRadius: '6px',
            fontSize: '0.74rem',
            pointerEvents: 'none',
            zIndex: 10,
            boxShadow: '0 4px 6px -1px rgba(0,0,0,0.2)',
          }}
        >
          <div style={{ fontWeight: 700, borderBottom: '1px solid #334155', paddingBottom: '0.2rem', marginBottom: '0.25rem' }}>
            {data[hoveredIndex].fullLabel}
          </div>
          <div style={{ color: '#34d399', fontWeight: 600 }}>
            Total Eggs: {Number(data[hoveredIndex].totalEggs || 0).toLocaleString('en-IN')}
          </div>
          <div style={{ color: '#cbd5e1', fontSize: '0.7rem', marginTop: '0.15rem' }}>
            Hatching: {Number(data[hoveredIndex].hatchingEggs || 0).toLocaleString('en-IN')} • Commercial:{' '}
            {Number(data[hoveredIndex].commercialEggs || 0).toLocaleString('en-IN')}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Chart 2: HDP vs Breed Standard (Flock-wise / Aggregate Comparison + Optional Trend)
 */
export function HdpVsStandardChart({ hdpVsStandard, hasActiveFlocks = false }) {
  const [mode, setMode] = useState('flock'); // 'flock' | 'trend'
  const flockComparison = hdpVsStandard?.flockComparison || [];
  const trend = hdpVsStandard?.trend || [];
  const hasTrendData = trend.some((t) => t.hasActualData || t.hasStandardData);

  if (!hasActiveFlocks || flockComparison.length === 0) {
    return (
      <ChartEmptyState
        icon={BarChart3}
        title="No active flocks available"
        subtitle="Add or activate a breeder flock batch with breed mapping to track HDP vs Breed Standard."
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', fontSize: '0.76rem', color: '#475569' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ width: '10px', height: '10px', borderRadius: '2px', backgroundColor: '#2563eb', display: 'inline-block' }} />
            Actual HDP %
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ width: '10px', height: '10px', borderRadius: '2px', backgroundColor: '#059669', display: 'inline-block' }} />
            Breed Standard %
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.25rem', backgroundColor: '#f1f5f9', padding: '0.18rem', borderRadius: '6px' }}>
          {[
            { id: 'flock', label: 'Flock Comparison' },
            { id: 'trend', label: 'Daily Curve' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              style={{
                border: 'none',
                borderRadius: '4px',
                padding: '0.22rem 0.55rem',
                fontSize: '0.72rem',
                fontWeight: mode === tab.id ? 600 : 500,
                cursor: 'pointer',
                backgroundColor: mode === tab.id ? '#ffffff' : 'transparent',
                color: mode === tab.id ? '#0f172a' : '#64748b',
                boxShadow: mode === tab.id ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {!hdpVsStandard?.hasConfiguredStandards && (
        <div
          style={{
            padding: '0.5rem 0.75rem',
            borderRadius: '6px',
            backgroundColor: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#92400e',
            fontSize: '0.78rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
          }}
        >
          <ShieldAlert size={15} aria-hidden="true" />
          <span>Standard data not configured for the active flocks&apos; breed/age week.</span>
        </div>
      )}

      {mode === 'flock' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          {flockComparison.map((f) => {
            const actualW = f.actualHdpPct !== null ? Math.min(100, Math.max(0, f.actualHdpPct)) : 0;
            const stdW = f.standardHdpPct !== null ? Math.min(100, Math.max(0, f.standardHdpPct)) : 0;

            return (
              <div
                key={f.flockId}
                style={{
                  padding: '0.6rem 0.75rem',
                  borderRadius: '6px',
                  border: '1px solid #e2e8f0',
                  backgroundColor: '#f8fafc',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.35rem' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a' }}>
                    {f.flockCode} — {f.flockName}
                    <span style={{ fontWeight: 500, color: '#64748b', marginLeft: '0.4rem', fontSize: '0.74rem' }}>
                      ({f.breedName} • {f.ageWeeks !== null ? `Wk ${f.ageWeeks}` : 'Age N/A'})
                    </span>
                  </div>
                  <div style={{ fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <span>
                      Actual:{' '}
                      <strong style={{ color: f.actualHdpPct !== null ? '#1d4ed8' : '#64748b' }}>
                        {f.actualHdpPct !== null ? `${f.actualHdpPct}%` : 'No data'}
                      </strong>
                    </span>
                    <span>
                      Std:{' '}
                      {f.standardConfigured && f.standardHdpPct !== null ? (
                        <strong style={{ color: '#047857' }}>{f.standardHdpPct}%</strong>
                      ) : (
                        <span style={{ color: '#b45309', fontWeight: 600 }}>Standard data not configured</span>
                      )}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <div style={{ height: '7px', backgroundColor: '#e2e8f0', borderRadius: '999px', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${actualW}%`,
                        backgroundColor: '#2563eb',
                        borderRadius: '999px',
                      }}
                    />
                  </div>
                  <div style={{ height: '7px', backgroundColor: '#e2e8f0', borderRadius: '999px', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${stdW}%`,
                        backgroundColor: f.standardConfigured ? '#059669' : '#cbd5e1',
                        borderRadius: '999px',
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : !hasTrendData ? (
        <ChartEmptyState
          icon={BarChart3}
          title="No daily HDP or Breed Standard points"
          subtitle="Daily HDP trend requires saved daily hen counts and egg collections."
        />
      ) : (
        <HdpTrendSvg trend={trend} />
      )}
    </div>
  );
}

function HdpTrendSvg({ trend }) {
  const [hovered, setHovered] = useState(null);
  const width = 540;
  const height = 200;
  const padLeft = 42;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 32;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const stepW = chartW / Math.max(1, trend.length);
  const labelStride = trend.length > 16 ? 3 : trend.length > 10 ? 2 : 1;

  const actualPoints = trend
    .map((d, i) => ({
      i,
      label: d.label,
      fullLabel: d.fullLabel,
      val: d.actualHdpPct,
      cx: padLeft + i * stepW + stepW / 2,
      cy: d.actualHdpPct !== null ? padTop + chartH - (Math.min(100, d.actualHdpPct) / 100) * chartH : null,
    }))
    .filter((p) => p.cy !== null);

  const stdPoints = trend
    .map((d, i) => ({
      i,
      val: d.standardHdpPct,
      cx: padLeft + i * stepW + stepW / 2,
      cy: d.standardHdpPct !== null ? padTop + chartH - (Math.min(100, d.standardHdpPct) / 100) * chartH : null,
    }))
    .filter((p) => p.cy !== null);

  const buildPath = (pts) =>
    pts.reduce((acc, pt, idx) => (idx === 0 ? `M ${pt.cx} ${pt.cy}` : `${acc} L ${pt.cx} ${pt.cy}`), '');

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}>
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = padTop + chartH - (tick / 100) * chartH;
          return (
            <g key={tick}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" strokeWidth="1" />
              <text x={padLeft - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8">
                {tick}%
              </text>
            </g>
          );
        })}

        {stdPoints.length > 1 && (
          <path d={buildPath(stdPoints)} fill="none" stroke="#059669" strokeWidth="2" strokeDasharray="5 3" />
        )}
        {actualPoints.length > 1 && (
          <path d={buildPath(actualPoints)} fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round" />
        )}

        {trend.map((d, i) => {
          const cx = padLeft + i * stepW + stepW / 2;
          const isHovered = hovered === i;
          return (
            <g
              key={d.date || i}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              style={{ cursor: 'pointer' }}
            >
              {isHovered && (
                <line x1={cx} y1={padTop} x2={cx} y2={padTop + chartH} stroke="#cbd5e1" strokeDasharray="2 2" />
              )}
              {d.standardHdpPct !== null && (
                <circle
                  cx={cx}
                  cy={padTop + chartH - (Math.min(100, d.standardHdpPct) / 100) * chartH}
                  r={isHovered ? 5 : 3}
                  fill="#059669"
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
              )}
              {d.actualHdpPct !== null && (
                <circle
                  cx={cx}
                  cy={padTop + chartH - (Math.min(100, d.actualHdpPct) / 100) * chartH}
                  r={isHovered ? 6 : 3.5}
                  fill="#2563eb"
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
              )}
              {(i % labelStride === 0 || i === trend.length - 1) && (
                <text x={cx} y={height - padBottom + 15} textAnchor="middle" fontSize="8.5" fill="#64748b">
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hovered !== null && trend[hovered] && (
        <div
          style={{
            position: 'absolute',
            top: '6px',
            right: '10px',
            background: 'rgba(15, 23, 42, 0.92)',
            color: '#ffffff',
            padding: '0.4rem 0.65rem',
            borderRadius: '6px',
            fontSize: '0.73rem',
            pointerEvents: 'none',
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: '0.2rem' }}>{trend[hovered].fullLabel}</div>
          <div style={{ color: '#93c5fd' }}>
            Actual HDP: {trend[hovered].actualHdpPct !== null ? `${trend[hovered].actualHdpPct}%` : 'Unavailable'}
          </div>
          <div style={{ color: '#6ee7b7' }}>
            Breed Std: {trend[hovered].standardHdpPct !== null ? `${trend[hovered].standardHdpPct}%` : 'Not configured'}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Chart 3: Daily Female & Male Mortality Trend (Pure SVG Dual-Line Chart)
 */
export function MortalityTrendChart({ data = [], hasData = false, rangeLabel = '' }) {
  const [hoveredIndex, setHoveredIndex] = useState(null);

  if (!hasData || data.length === 0) {
    return (
      <ChartEmptyState
        icon={HeartPulse}
        title="No mortality records found"
        subtitle={`No saved Daily Shed Performance records exist for ${rangeLabel || 'the selected range'}.`}
      />
    );
  }

  const width = 540;
  const height = 220;
  const padLeft = 42;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 34;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const maxVal = Math.max(5, ...data.map((d) => Math.max(Number(d.femaleMortality || 0), Number(d.maleMortality || 0))));
  const ticks = [0, Math.ceil(maxVal * 0.5), maxVal];
  const stepW = chartW / data.length;
  const labelStride = data.length > 16 ? 3 : data.length > 10 ? 2 : 1;

  const femalePts = data.map((d, i) => ({
    cx: padLeft + i * stepW + stepW / 2,
    cy: padTop + chartH - (Number(d.femaleMortality || 0) / maxVal) * chartH,
  }));
  const malePts = data.map((d, i) => ({
    cx: padLeft + i * stepW + stepW / 2,
    cy: padTop + chartH - (Number(d.maleMortality || 0) / maxVal) * chartH,
  }));

  const buildPath = (pts) =>
    pts.reduce((acc, pt, idx) => (idx === 0 ? `M ${pt.cx} ${pt.cy}` : `${acc} L ${pt.cx} ${pt.cy}`), '');

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', fontSize: '0.75rem', color: '#475569', marginBottom: '0.45rem' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
          <span style={{ width: '10px', height: '3px', backgroundColor: '#e11d48', display: 'inline-block' }} />
          Female Mortality
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
          <span style={{ width: '10px', height: '3px', backgroundColor: '#2563eb', display: 'inline-block' }} />
          Male Mortality
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}>
        {ticks.map((t, idx) => {
          const y = padTop + chartH - (t / maxVal) * chartH;
          return (
            <g key={idx}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" strokeWidth="1" />
              <text x={padLeft - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8">
                {t}
              </text>
            </g>
          );
        })}

        <path d={buildPath(femalePts)} fill="none" stroke="#e11d48" strokeWidth="2.4" strokeLinecap="round" />
        <path d={buildPath(malePts)} fill="none" stroke="#2563eb" strokeWidth="2.2" strokeLinecap="round" />

        {data.map((d, i) => {
          const isHovered = hoveredIndex === i;
          return (
            <g
              key={d.date || i}
              onMouseEnter={() => setHoveredIndex(i)}
              onMouseLeave={() => setHoveredIndex(null)}
              style={{ cursor: 'pointer' }}
            >
              {isHovered && (
                <line
                  x1={femalePts[i].cx}
                  y1={padTop}
                  x2={femalePts[i].cx}
                  y2={padTop + chartH}
                  stroke="#cbd5e1"
                  strokeDasharray="2 2"
                />
              )}
              <circle
                cx={femalePts[i].cx}
                cy={femalePts[i].cy}
                r={isHovered ? 6 : 3.5}
                fill="#e11d48"
                stroke="#ffffff"
                strokeWidth="1.5"
              />
              <circle
                cx={malePts[i].cx}
                cy={malePts[i].cy}
                r={isHovered ? 6 : 3.5}
                fill="#2563eb"
                stroke="#ffffff"
                strokeWidth="1.5"
              />
              {(i % labelStride === 0 || i === data.length - 1) && (
                <text
                  x={femalePts[i].cx}
                  y={height - padBottom + 15}
                  textAnchor="middle"
                  fontSize="8.5"
                  fill={isHovered ? '#0f172a' : '#64748b'}
                  fontWeight={isHovered ? 700 : 500}
                >
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hoveredIndex !== null && data[hoveredIndex] && (
        <div
          style={{
            position: 'absolute',
            top: '26px',
            right: '10px',
            background: 'rgba(15, 23, 42, 0.92)',
            color: '#ffffff',
            padding: '0.45rem 0.7rem',
            borderRadius: '6px',
            fontSize: '0.74rem',
            pointerEvents: 'none',
            zIndex: 10,
          }}
        >
          <div style={{ fontWeight: 700, borderBottom: '1px solid #334155', paddingBottom: '0.2rem', marginBottom: '0.2rem' }}>
            {data[hoveredIndex].fullLabel}
          </div>
          <div style={{ color: '#fda4af' }}>Female Mortality: {data[hoveredIndex].femaleMortality}</div>
          <div style={{ color: '#93c5fd' }}>Male Mortality: {data[hoveredIndex].maleMortality}</div>
          <div style={{ color: '#cbd5e1', fontWeight: 600, marginTop: '0.15rem' }}>
            Total: {data[hoveredIndex].totalMortality}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Chart 4: Selected-Date Egg Grading Distribution (Donut + Breakdown List)
 */
export function EggGradingDistributionChart({ items = [], totalEggs = 0, selectedDateLabel = '' }) {
  if (!totalEggs || totalEggs <= 0) {
    return (
      <ChartEmptyState
        icon={Egg}
        title="No egg grading recorded for selected date"
        subtitle={`0 eggs recorded on ${selectedDateLabel || 'the selected date'}.`}
      />
    );
  }

  const radius = 56;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;
  const segments = items.reduce((acc, item) => {
    const prevCumulative = acc.length > 0 ? acc[acc.length - 1].nextCumulative : 0;
    const fraction = totalEggs > 0 ? item.count / totalEggs : 0;
    const dash = fraction * circumference;
    const offset = -(prevCumulative * circumference);
    acc.push({
      key: item.key,
      color: item.color,
      dash,
      offset,
      nextCumulative: prevCumulative + fraction,
    });
    return acc;
  }, []);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', flexWrap: 'wrap' }}>
      <div style={{ position: 'relative', width: '152px', height: '152px', flexShrink: 0, margin: '0 auto' }}>
        <svg viewBox="0 0 152 152" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
          <circle cx="76" cy="76" r={radius} fill="transparent" stroke="#e2e8f0" strokeWidth={strokeWidth} />
          {segments.map((seg) =>
            seg.dash > 0 ? (
              <circle
                key={seg.key}
                cx="76"
                cy="76"
                r={radius}
                fill="transparent"
                stroke={seg.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${seg.dash} ${circumference}`}
                strokeDashoffset={seg.offset}
              />
            ) : null
          )}
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            pointerEvents: 'none',
          }}
        >
          <span style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
            {totalEggs.toLocaleString('en-IN')}
          </span>
          <span style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 600 }}>TOTAL EGGS</span>
        </div>
      </div>

      <div style={{ flex: 1, minWidth: '220px', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
        {items.map((item) => (
          <div key={item.key} style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', color: '#334155', fontWeight: 600 }}>
                <span style={{ width: '10px', height: '10px', borderRadius: '2px', backgroundColor: item.color }} />
                {item.label}
              </span>
              <span style={{ fontWeight: 700, color: '#0f172a' }}>
                {Number(item.count || 0).toLocaleString('en-IN')}{' '}
                <span style={{ fontWeight: 500, color: '#64748b', fontSize: '0.74rem' }}>({item.percentage}%)</span>
              </span>
            </div>
            <div style={{ height: '6px', backgroundColor: '#f1f5f9', borderRadius: '999px', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, item.percentage)}%`,
                  backgroundColor: item.color,
                  borderRadius: '999px',
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
