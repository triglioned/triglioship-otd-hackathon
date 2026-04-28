'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  DashboardData,
  FilterBar,
  HeroKPI,
  OutcomeDonut,
  RollupSection,
  SecondaryTiles,
  TrendChart,
} from './components/dashboard';

export default function OverviewPage() {
  return (
    <Suspense fallback={<div className="text-slate-500">Loading…</div>}>
      <OverviewInner />
    </Suspense>
  );
}

function OverviewInner() {
  const sp = useSearchParams();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const qs = sp.toString();

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/dashboard?${qs}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'unknown error');
      });
    return () => {
      cancelled = true;
    };
  }, [qs]);

  if (error) return <div className="text-red-600">Failed to load: {error}</div>;
  if (!data) return <div className="text-slate-500">Loading…</div>;

  return (
    <div className="space-y-5">
      <FilterBar data={data} />

      <div className="grid grid-cols-1 lg:grid-cols-[2fr_3fr] gap-4">
        <HeroKPI metric={data.metric} definition_label={data.definition_label} series={data.series} />
        <SecondaryTiles metric={data.metric} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-4">
        <TrendChart series={data.series} />
        <OutcomeDonut metric={data.metric} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <RollupSection title="By Region" rows={data.rollups.region} />
        <RollupSection title="By Carrier" rows={data.rollups.carrier} />
        <RollupSection title="By Segment" rows={data.rollups.segment} />
        <RollupSection title="Top 10 Customers" rows={data.rollups.customer} />
      </div>
    </div>
  );
}
