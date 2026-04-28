'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface RollupRow {
  key: string;
  total: number;
  on_time: number;
  late: number;
  excluded: number;
  pending: number;
  na: number;
  otd_pct: number | null;
}

export interface SeriesPoint {
  week: string;
  label: string;
  total: number;
  on_time: number;
  late: number;
  otd_pct: number | null;
}

export interface DashboardData {
  definition: string;
  definition_label: string;
  metric: RollupRow;
  series: SeriesPoint[];
  rollups: {
    region: RollupRow[];
    carrier: RollupRow[];
    segment: RollupRow[];
    customer: RollupRow[];
  };
  filters: {
    region: string;
    carrier: string;
    segment: string;
    definition: string;
    dateFrom: string;
    dateTo: string;
  };
  options: {
    regions: string[];
    carriers: string[];
    segments: string[];
    definitions: string[];
    dataset_min_date: string;
    dataset_max_date: string;
  };
  counts: { total_in_dataset: number; total_after_filters: number };
}

const DEF_SHORT: Record<string, string> = {
  canonical: 'Canonical',
  A: 'A · Sales',
  B: 'B · Ops',
  C: 'C · Customer Success',
  D: 'D · Logistics',
};

const OUTCOME_COLOR: Record<string, string> = {
  on_time: '#10b981',
  late: '#ef4444',
  excluded: '#94a3b8',
  pending: '#f59e0b',
};

function colorBgForPct(pct: number | null): string {
  if (pct === null) return 'bg-slate-300';
  if (pct >= 85) return 'bg-emerald-500';
  if (pct >= 75) return 'bg-amber-500';
  return 'bg-red-500';
}

function colorTextForPct(pct: number | null): string {
  if (pct === null) return 'text-slate-500';
  if (pct >= 85) return 'text-emerald-700';
  if (pct >= 75) return 'text-amber-700';
  return 'text-red-700';
}

function colorStrokeForPct(pct: number | null): string {
  if (pct === null) return '#94a3b8';
  if (pct >= 85) return '#10b981';
  if (pct >= 75) return '#f59e0b';
  return '#ef4444';
}

function fmtPct(pct: number | null): string {
  return pct === null ? '—' : `${pct.toFixed(1)}%`;
}

export function FilterBar({ data }: { data: DashboardData }) {
  const router = useRouter();
  const sp = useSearchParams();

  const update = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(sp.toString());
      if (value === 'all' || value === '') params.delete(key);
      else params.set(key, value);
      router.push(`?${params.toString()}`);
    },
    [router, sp],
  );

  return (
    <div className="bg-white rounded-lg border border-slate-200 p-4 flex flex-wrap items-end gap-4">
      <Field label="Definition">
        <select
          value={data.filters.definition}
          onChange={(e) => update('definition', e.target.value)}
          className={selectCls}
        >
          {data.options.definitions.map((d) => (
            <option key={d} value={d}>
              {DEF_SHORT[d] ?? d}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Region">
        <select value={data.filters.region} onChange={(e) => update('region', e.target.value)} className={selectCls}>
          <option value="all">All regions</option>
          {data.options.regions.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Carrier">
        <select value={data.filters.carrier} onChange={(e) => update('carrier', e.target.value)} className={selectCls}>
          <option value="all">All carriers</option>
          {data.options.carriers.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Segment">
        <select value={data.filters.segment} onChange={(e) => update('segment', e.target.value)} className={selectCls}>
          <option value="all">All segments</option>
          {data.options.segments.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </Field>
      <Field label="From">
        <input
          type="date"
          value={data.filters.dateFrom}
          min={data.options.dataset_min_date}
          max={data.options.dataset_max_date}
          onChange={(e) => update('dateFrom', e.target.value)}
          className={selectCls}
        />
      </Field>
      <Field label="To">
        <input
          type="date"
          value={data.filters.dateTo}
          min={data.options.dataset_min_date}
          max={data.options.dataset_max_date}
          onChange={(e) => update('dateTo', e.target.value)}
          className={selectCls}
        />
      </Field>
      <div className="ml-auto text-xs text-slate-500 self-center">
        <span className="font-medium text-slate-700">{data.counts.total_after_filters.toLocaleString()}</span> of{' '}
        {data.counts.total_in_dataset.toLocaleString()} orders
      </div>
    </div>
  );
}

const selectCls =
  'bg-white border border-slate-200 rounded px-2 py-1.5 text-sm text-slate-900 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs">
      <span className="text-slate-500 font-medium uppercase tracking-wide">{label}</span>
      {children}
    </label>
  );
}

export function HeroKPI({
  metric,
  definition_label,
  series,
}: {
  metric: RollupRow;
  definition_label: string;
  series: SeriesPoint[];
}) {
  const pct = metric.otd_pct;
  const sparklineData = series.filter((p) => p.otd_pct !== null);
  const stroke = colorStrokeForPct(pct);

  return (
    <div className="bg-white rounded-lg border border-slate-200 p-6 flex flex-col">
      <div className="text-xs uppercase tracking-wider text-slate-500 font-medium">On-Time Delivery</div>
      <div className="flex items-baseline gap-3 mt-1">
        <div className={`text-6xl font-bold tabular-nums ${colorTextForPct(pct)}`}>{fmtPct(pct)}</div>
        <div className="text-sm text-slate-500">
          {metric.on_time.toLocaleString()} on time of {(metric.on_time + metric.late).toLocaleString()} measured
        </div>
      </div>
      <div className="mt-2 text-sm text-slate-600">{definition_label}</div>
      {sparklineData.length > 1 ? (
        <div className="-mx-2 mt-3 h-16">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={sparklineData} margin={{ top: 4, right: 8, bottom: 0, left: 8 }}>
              <defs>
                <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={stroke} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={stroke} stopOpacity={0} />
                </linearGradient>
              </defs>
              <Area
                type="monotone"
                dataKey="otd_pct"
                stroke={stroke}
                strokeWidth={2}
                fill="url(#sparkFill)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : null}
    </div>
  );
}

export function SecondaryTiles({ metric }: { metric: RollupRow }) {
  const denom = metric.on_time + metric.late;
  const latePct = denom === 0 ? null : (metric.late / denom) * 100;
  const excludedPct = metric.total === 0 ? null : (metric.excluded / metric.total) * 100;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 h-full">
      <Tile label="Late" value={fmtPct(latePct)} sub={`${metric.late.toLocaleString()} orders`} accent="text-red-700" />
      <Tile
        label="Excluded"
        value={fmtPct(excludedPct)}
        sub={`${metric.excluded.toLocaleString()} cap exceeded · scope`}
        accent="text-slate-700"
      />
      <Tile
        label="Pending"
        value={metric.pending.toLocaleString()}
        sub="Not yet fully delivered"
        accent="text-amber-700"
      />
    </div>
  );
}

function Tile({ label, value, sub, accent }: { label: string; value: string; sub: string; accent: string }) {
  return (
    <div className="bg-white rounded-lg border border-slate-200 p-5 flex flex-col justify-center">
      <div className="text-xs uppercase tracking-wider text-slate-500 font-medium">{label}</div>
      <div className={`text-3xl font-semibold tabular-nums mt-1 ${accent}`}>{value}</div>
      <div className="text-xs text-slate-500 mt-1">{sub}</div>
    </div>
  );
}

export function TrendChart({ series }: { series: SeriesPoint[] }) {
  const data = series.filter((p) => p.otd_pct !== null);
  return (
    <div className="bg-white rounded-lg border border-slate-200 p-5">
      <div className="text-sm font-semibold text-slate-700">OTD Trend</div>
      <div className="text-xs text-slate-500 mb-3">Weekly on-time percentage</div>
      <div className="h-64">
        {data.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-slate-400 italic">No data</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: -16 }}>
              <defs>
                <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2563eb" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="#2563eb" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} stroke="#cbd5e1" />
              <YAxis
                domain={[0, 100]}
                tick={{ fontSize: 11, fill: '#64748b' }}
                stroke="#cbd5e1"
                tickFormatter={(v) => `${v}%`}
              />
              <Tooltip
                contentStyle={{ fontSize: 12, borderRadius: 6, border: '1px solid #e2e8f0' }}
                formatter={(v: number) => [`${v.toFixed(1)}%`, 'OTD']}
              />
              <Area
                type="monotone"
                dataKey="otd_pct"
                stroke="#2563eb"
                strokeWidth={2}
                fill="url(#trendFill)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

export function OutcomeDonut({ metric }: { metric: RollupRow }) {
  const data = [
    { name: 'On time', value: metric.on_time, key: 'on_time' },
    { name: 'Late', value: metric.late, key: 'late' },
    { name: 'Excluded', value: metric.excluded, key: 'excluded' },
    { name: 'Pending', value: metric.pending, key: 'pending' },
  ].filter((d) => d.value > 0);
  const total = metric.total;
  return (
    <div className="bg-white rounded-lg border border-slate-200 p-5">
      <div className="text-sm font-semibold text-slate-700">Outcome breakdown</div>
      <div className="text-xs text-slate-500 mb-3">{total.toLocaleString()} orders in scope</div>
      <div className="h-56 relative">
        {total === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-slate-400 italic">No data</div>
        ) : (
          <>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={2}
                  dataKey="value"
                  isAnimationActive={false}
                >
                  {data.map((d) => (
                    <Cell key={d.key} fill={OUTCOME_COLOR[d.key] ?? '#cbd5e1'} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ fontSize: 12, borderRadius: 6, border: '1px solid #e2e8f0' }}
                  formatter={(v: number, name: string) => [`${v.toLocaleString()} orders`, name]}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="text-center">
                <div className={`text-2xl font-bold tabular-nums ${colorTextForPct(metric.otd_pct)}`}>
                  {fmtPct(metric.otd_pct)}
                </div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500">OTD</div>
              </div>
            </div>
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-3 mt-2 text-xs">
        {data.map((d) => (
          <div key={d.key} className="flex items-center gap-1.5">
            <span
              className="inline-block w-2.5 h-2.5 rounded-sm"
              style={{ background: OUTCOME_COLOR[d.key] }}
            />
            <span className="text-slate-600">
              {d.name} <span className="tabular-nums text-slate-400">({d.value.toLocaleString()})</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RollupSection({ title, rows }: { title: string; rows: RollupRow[] }) {
  return (
    <div className="bg-white rounded-lg border border-slate-200 p-5">
      <div className="text-sm font-semibold text-slate-700 mb-3">{title}</div>
      {rows.length === 0 ? (
        <div className="text-sm text-slate-400 italic">No data after filters.</div>
      ) : (
        <div className="space-y-2.5">
          {rows.map((row) => {
            const pct = row.otd_pct;
            const widthPct = pct === null ? 0 : Math.max(2, Math.min(100, pct));
            return (
              <div key={row.key} className="grid grid-cols-[1fr_auto] gap-3 items-center">
                <div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-700 font-medium truncate">{row.key}</span>
                    <span className={`text-xs tabular-nums ${colorTextForPct(pct)}`}>{fmtPct(pct)}</span>
                  </div>
                  <div className="mt-1 h-1.5 bg-slate-100 rounded overflow-hidden">
                    <div className={`h-full ${colorBgForPct(pct)}`} style={{ width: `${widthPct}%` }} />
                  </div>
                  <div className="mt-1 text-[10px] text-slate-400 tabular-nums">
                    {row.on_time} OT · {row.late} late · {row.excluded} excl · {row.pending} pend
                    {row.na > 0 ? ` · ${row.na} n/a` : ''}
                  </div>
                </div>
                <div className="text-xs tabular-nums text-slate-500 w-12 text-right">{row.total}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
