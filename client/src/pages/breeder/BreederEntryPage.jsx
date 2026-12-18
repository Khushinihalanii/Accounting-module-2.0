import React, { useState, useEffect, useCallback } from 'react';
import {
  Bird,
  Home,
  Egg,
  Percent,
  HeartPulse,
  Wheat,
  Layers,
  Calendar,
  RefreshCw,
  AlertCircle,
  BarChart3,
  TrendingUp,
  PieChart,
  Info,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { breederApi } from '../../api/breeder.js';
import { LoadingState } from '../../components/common/Feedback.jsx';
import {
  EggProductionTrendChart,
  HdpVsStandardChart,
  MortalityTrendChart,
  EggGradingDistributionChart,
} from '../../components/breeder/BreederDashboardCharts.jsx';
import './BreederDashboard.css';

function getTodayLocalDateKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatNumber(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '0';
  return Number(val).toLocaleString('en-IN');
}

export default function BreederEntryPage() {
  const { selectedCompany, loading: companyLoading } = useCompany();

  const [selectedDate, setSelectedDate] = useState(getTodayLocalDateKey);
  const [rangeDays, setRangeDays] = useState(14);
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const loadDashboard = useCallback(
    async (companyId, dateVal, rangeVal, isManualRefresh = false) => {
      if (!companyId) {
        setDashboard(null);
        setLoading(false);
        return;
      }

      if (isManualRefresh) {
        setRefreshing(true);
      }
      setError(null);

      try {
        const res = await breederApi.getDashboard(companyId, {
          date: dateVal,
          rangeDays: rangeVal,
        });
        setDashboard(res?.data || res || null);
      } catch (err) {
        setError(err?.message || 'Failed to load Breeder Home dashboard metrics.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    if (companyLoading) return;
    let cancelled = false;

    async function fetchInitial() {
      if (!selectedCompany?._id) {
        if (!cancelled) {
          setDashboard(null);
          setLoading(false);
        }
        return;
      }
      try {
        const res = await breederApi.getDashboard(selectedCompany._id, {
          date: selectedDate,
          rangeDays,
        });
        if (!cancelled) {
          setDashboard(res?.data || res || null);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || 'Failed to load Breeder Home dashboard metrics.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }

    fetchInitial();
    return () => {
      cancelled = true;
    };
  }, [companyLoading, selectedCompany?._id, selectedDate, rangeDays]);

  const handleDateChange = (e) => {
    const nextDate = e.target.value;
    if (!nextDate) return;
    setRefreshing(true);
    setSelectedDate(nextDate);
  };

  const handleRangeChange = (days) => {
    if (days === rangeDays) return;
    setRefreshing(true);
    setRangeDays(days);
  };

  if (companyLoading || (loading && !dashboard)) {
    return <LoadingState message="Loading Breeder Home dashboard..." />;
  }

  if (!selectedCompany) {
    return (
      <div className="card" style={{ padding: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.75rem', color: '#475569' }}>
        <Info size={20} style={{ color: '#2563eb', flexShrink: 0 }} aria-hidden="true" />
        <div>
          <strong style={{ color: '#0f172a' }}>No active company selected.</strong> Assign and select a company to view the Breeder Home dashboard.
        </div>
      </div>
    );
  }

  const kpi = dashboard?.kpi || {
    activeSheds: 0,
    totalSheds: 0,
    activeFlocks: 0,
    totalFlocks: 0,
    liveFemaleBirds: 0,
    liveMaleBirds: 0,
    totalLiveBirds: 0,
    dailyEggs: { total: 0, hatchingEggs: 0, commercialEggs: 0, crackedEggs: 0, wasteEggs: 0 },
    hdp: { hdpPct: null, averageLiveHens: null, status: 'unavailable', standardHdpPct: null },
    dailyMortality: { female: 0, male: 0, total: 0 },
    feedConsumptionKg: 0,
  };

  const charts = dashboard?.charts || {
    eggProductionTrend: [],
    mortalityTrend: [],
    hdpVsStandard: { flockComparison: [], trend: [], hasConfiguredStandards: false },
    eggGradingDistribution: [],
  };

  const availability = dashboard?.availability || {};
  const filterInfo = dashboard?.filter || {
    selectedDate,
    selectedDateLabel: selectedDate,
    rangeLabel: '',
  };
  const unitInfo = dashboard?.unit;

  return (
    <div className="breeder-dashboard">
      {/* Header & Operational Date Controls */}
      <div className="breeder-dashboard-header">
        <div className="breeder-dashboard-title-block">
          <h1 className="breeder-dashboard-title">
            <Bird size={23} style={{ color: '#059669', flexShrink: 0 }} aria-hidden="true" />
            <span>Breeder Home</span>
          </h1>
          <p className="breeder-dashboard-subtitle">
            <span>Breeder Operations Overview</span>
            <span aria-hidden="true">•</span>
            <span>{unitInfo ? `${unitInfo.unitName} (${unitInfo.unitCode})` : 'Global Breeder Unit (Not Configured)'}</span>
            <span aria-hidden="true">•</span>
            <strong style={{ color: '#334155', fontWeight: 600 }}>{selectedCompany.name}</strong>
          </p>
        </div>

        <div className="breeder-controls-bar">
          <label
            htmlFor="breeder-dashboard-date"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.78rem',
              fontWeight: 600,
              color: '#475569',
            }}
          >
            <Calendar size={14} aria-hidden="true" />
            Selected Date
          </label>
          <input
            id="breeder-dashboard-date"
            type="date"
            value={selectedDate}
            onChange={handleDateChange}
            style={{
              padding: '0.32rem 0.55rem',
              fontSize: '0.8rem',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              color: '#0f172a',
              backgroundColor: '#f8fafc',
            }}
          />

          <div
            role="group"
            aria-label="Trend date range"
            style={{
              display: 'inline-flex',
              gap: '0.2rem',
              backgroundColor: '#f1f5f9',
              padding: '0.2rem',
              borderRadius: '6px',
            }}
          >
            {[7, 14, 30].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleRangeChange(d)}
                style={{
                  border: 'none',
                  borderRadius: '4px',
                  padding: '0.26rem 0.6rem',
                  fontSize: '0.75rem',
                  fontWeight: rangeDays === d ? 700 : 500,
                  cursor: 'pointer',
                  backgroundColor: rangeDays === d ? '#059669' : 'transparent',
                  color: rangeDays === d ? '#ffffff' : '#475569',
                }}
              >
                {d}D
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => loadDashboard(selectedCompany._id, selectedDate, rangeDays, true)}
            className="btn btn-secondary"
            disabled={refreshing}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.34rem 0.7rem',
              fontSize: '0.78rem',
            }}
          >
            <RefreshCw size={13} className={refreshing ? 'spin' : ''} aria-hidden="true" />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* API Error Banner */}
      {error && (
        <div
          role="alert"
          className="card"
          style={{
            padding: '0.9rem 1.1rem',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            fontSize: '0.84rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertCircle size={18} aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadDashboard(selectedCompany._id, selectedDate, rangeDays, true)}
            className="btn btn-secondary"
            style={{ fontSize: '0.76rem', padding: '0.28rem 0.65rem' }}
          >
            Retry
          </button>
        </div>
      )}

      {/* 7 Operational KPI Cards (4-col desktop, 2-col tablet, 1-col mobile) */}
      <section aria-label="Key Performance Indicators" className="breeder-kpi-grid">
        {/* Card 1: Total Active Sheds */}
        <div className="card breeder-kpi-card" style={{ borderTop: '3px solid #059669' }}>
          <div className="breeder-kpi-top">
            <div className="breeder-kpi-label">Total Active Sheds</div>
            <div className="breeder-kpi-icon" style={{ backgroundColor: '#ecfdf5', color: '#059669' }}>
              <Home size={17} aria-hidden="true" />
            </div>
          </div>
          <div data-testid="kpi-active-sheds" className="breeder-kpi-value">
            {formatNumber(kpi.activeSheds)}
          </div>
          <div className="breeder-kpi-meta">
            {kpi.totalSheds > 0
              ? `${formatNumber(kpi.totalSheds)} total shed(s) in unit`
              : 'No active sheds configured'}
          </div>
        </div>

        {/* Card 2: Total Active Flocks */}
        <div className="card breeder-kpi-card" style={{ borderTop: '3px solid #2563eb' }}>
          <div className="breeder-kpi-top">
            <div className="breeder-kpi-label">Total Active Flocks</div>
            <div className="breeder-kpi-icon" style={{ backgroundColor: '#eff6ff', color: '#2563eb' }}>
              <Layers size={17} aria-hidden="true" />
            </div>
          </div>
          <div data-testid="kpi-active-flocks" className="breeder-kpi-value">
            {formatNumber(kpi.activeFlocks)}
          </div>
          <div className="breeder-kpi-meta">
            {kpi.activeFlocks > 0 ? 'Excludes closed & inactive batches' : 'No active flock batches'}
          </div>
        </div>

        {/* Card 3: Total Live Birds */}
        <div className="card breeder-kpi-card" style={{ borderTop: '3px solid #10b981' }}>
          <div className="breeder-kpi-top">
            <div className="breeder-kpi-label">Total Live Birds</div>
            <div className="breeder-kpi-icon" style={{ backgroundColor: '#ecfdf5', color: '#10b981' }}>
              <Bird size={17} aria-hidden="true" />
            </div>
          </div>
          <div data-testid="kpi-live-birds" className="breeder-kpi-value">
            {availability.hasLiveBirdRecords ? formatNumber(kpi.totalLiveBirds) : '0'}
          </div>
          <div className="breeder-kpi-meta">
            {availability.hasLiveBirdRecords ? (
              <span style={{ color: '#475569' }}>
                Female: <strong>{formatNumber(kpi.liveFemaleBirds)}</strong> • Male:{' '}
                <strong>{formatNumber(kpi.liveMaleBirds)}</strong>
              </span>
            ) : (
              'No live bird records available'
            )}
          </div>
        </div>

        {/* Card 4: Daily Egg Production */}
        <div className="card breeder-kpi-card" style={{ borderTop: '3px solid #0284c7' }}>
          <div className="breeder-kpi-top">
            <div className="breeder-kpi-label">Daily Egg Production</div>
            <div className="breeder-kpi-icon" style={{ backgroundColor: '#f0f9ff', color: '#0284c7' }}>
              <Egg size={17} aria-hidden="true" />
            </div>
          </div>
          <div data-testid="kpi-daily-eggs" className="breeder-kpi-value">
            {formatNumber(kpi.dailyEggs.total)}
          </div>
          <div className="breeder-kpi-meta">
            {availability.hasEggCollectionsForSelectedDate
              ? `Hatch: ${formatNumber(kpi.dailyEggs.hatchingEggs)} • Comm: ${formatNumber(kpi.dailyEggs.commercialEggs)} • Crack/Waste: ${formatNumber(kpi.dailyEggs.crackedEggs + kpi.dailyEggs.wasteEggs)}`
              : `No egg records for ${filterInfo.selectedDateLabel}`}
          </div>
        </div>

        {/* Card 5: Daily HDP % */}
        <div className="card breeder-kpi-card" style={{ borderTop: '3px solid #0d9488' }}>
          <div className="breeder-kpi-top">
            <div className="breeder-kpi-label">Daily HDP %</div>
            <div className="breeder-kpi-icon" style={{ backgroundColor: '#f0fdfa', color: '#0d9488' }}>
              <Percent size={17} aria-hidden="true" />
            </div>
          </div>
          <div data-testid="kpi-daily-hdp" className="breeder-kpi-value" style={{ margin: '0.5rem 0 0.35rem' }}>
            {kpi.hdp.hdpPct !== null ? (
              `${kpi.hdp.hdpPct}%`
            ) : (
              <span className="breeder-kpi-unavailable-pill">Unavailable</span>
            )}
          </div>
          <div className="breeder-kpi-meta">
            {kpi.hdp.hdpPct !== null ? (
              <span style={{ color: '#475569' }}>
                Avg Hens (Female): <strong>{formatNumber(kpi.hdp.averageLiveHens)}</strong>
                {kpi.hdp.standardHdpPct !== null ? ` • Std: ${kpi.hdp.standardHdpPct}%` : ''}
              </span>
            ) : (
              kpi.hdp.reason || 'Daily hen count unavailable'
            )}
          </div>
        </div>

        {/* Card 6: Daily Mortality */}
        <div className="card breeder-kpi-card" style={{ borderTop: '3px solid #dc2626' }}>
          <div className="breeder-kpi-top">
            <div className="breeder-kpi-label">Daily Mortality</div>
            <div className="breeder-kpi-icon" style={{ backgroundColor: '#fef2f2', color: '#dc2626' }}>
              <HeartPulse size={17} aria-hidden="true" />
            </div>
          </div>
          <div data-testid="kpi-daily-mortality" className="breeder-kpi-value">
            {formatNumber(kpi.dailyMortality.total)}
          </div>
          <div className="breeder-kpi-meta">
            {availability.hasDailyLogsForSelectedDate ? (
              <span style={{ color: '#475569' }}>
                Female: <strong>{formatNumber(kpi.dailyMortality.female)}</strong> • Male:{' '}
                <strong>{formatNumber(kpi.dailyMortality.male)}</strong>
              </span>
            ) : (
              `No shed logs for ${filterInfo.selectedDateLabel}`
            )}
          </div>
        </div>

        {/* Card 7: Feed Consumption */}
        <div className="card breeder-kpi-card" style={{ borderTop: '3px solid #d97706' }}>
          <div className="breeder-kpi-top">
            <div className="breeder-kpi-label">Feed Consumption</div>
            <div className="breeder-kpi-icon" style={{ backgroundColor: '#fffbeb', color: '#d97706' }}>
              <Wheat size={17} aria-hidden="true" />
            </div>
          </div>
          <div data-testid="kpi-feed-consumption" className="breeder-kpi-value">
            {Number(kpi.feedConsumptionKg || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })} kg
          </div>
          <div className="breeder-kpi-meta">
            {availability.hasActiveFlockFeedForSelectedDate
              ? 'Active flock daily production feed'
              : `No feed records for ${filterInfo.selectedDateLabel}`}
          </div>
        </div>
      </section>

      {/* Balanced 2x2 Charts Grid */}
      <section aria-label="Production and Performance Charts" className="breeder-charts-grid">
        {/* Row 1 Left: Egg Production Trend */}
        <div className="card breeder-chart-card">
          <div className="breeder-chart-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <TrendingUp size={18} style={{ color: '#059669' }} aria-hidden="true" />
              <h2 className="breeder-chart-title">Egg Production Trend</h2>
            </div>
            <span className="breeder-chart-date-pill">{filterInfo.rangeLabel}</span>
          </div>
          <div className="breeder-chart-body">
            <EggProductionTrendChart
              data={charts.eggProductionTrend}
              hasData={Boolean(availability.hasAnyEggTrendData)}
              rangeLabel={filterInfo.rangeLabel}
            />
          </div>
        </div>

        {/* Row 1 Right: HDP vs Breed Standard */}
        <div className="card breeder-chart-card">
          <div className="breeder-chart-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <BarChart3 size={18} style={{ color: '#2563eb' }} aria-hidden="true" />
              <h2 className="breeder-chart-title">HDP vs Breed Standard</h2>
            </div>
            <span className="breeder-chart-date-pill">As of {filterInfo.selectedDateLabel}</span>
          </div>
          <div className="breeder-chart-body">
            <HdpVsStandardChart
              hdpVsStandard={charts.hdpVsStandard}
              hasActiveFlocks={Boolean(availability.hasActiveFlocks)}
            />
          </div>
        </div>

        {/* Row 2 Left: Mortality Trend */}
        <div className="card breeder-chart-card">
          <div className="breeder-chart-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <HeartPulse size={18} style={{ color: '#dc2626' }} aria-hidden="true" />
              <h2 className="breeder-chart-title">Mortality Trend</h2>
            </div>
            <span className="breeder-chart-date-pill">{filterInfo.rangeLabel}</span>
          </div>
          <div className="breeder-chart-body">
            <MortalityTrendChart
              data={charts.mortalityTrend}
              hasData={Boolean(availability.hasAnyMortalityTrendData)}
              rangeLabel={filterInfo.rangeLabel}
            />
          </div>
        </div>

        {/* Row 2 Right: Egg Grading Distribution */}
        <div className="card breeder-chart-card">
          <div className="breeder-chart-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <PieChart size={18} style={{ color: '#0284c7' }} aria-hidden="true" />
              <h2 className="breeder-chart-title">Egg Grading Distribution</h2>
            </div>
            <span className="breeder-chart-date-pill">{filterInfo.selectedDateLabel}</span>
          </div>
          <div className="breeder-chart-body">
            <EggGradingDistributionChart
              items={charts.eggGradingDistribution}
              totalEggs={kpi.dailyEggs.total}
              selectedDateLabel={filterInfo.selectedDateLabel}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
