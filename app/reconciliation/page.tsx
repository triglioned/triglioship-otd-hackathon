'use client';
import { useEffect, useState } from 'react';

interface ReconRow {
  order_id: string;
  region: string;
  carrier: string;
  segment: string;
  committed: string;
  canonical: string;
  canonical_reason?: string;
  A: string;
  B: string;
  C: string;
  D: string;
  reschedule_count: number;
  actual_delivery_date: string | null;
}

interface ReconData {
  definition_version: string;
  total: number;
  divergent_count: number;
  rows: ReconRow[];
}

const OUTCOME_STYLES: Record<string, string> = {
  on_time: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  late: 'bg-red-50 text-red-700 border-red-200',
  excluded: 'bg-slate-100 text-slate-600 border-slate-300',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  na: 'bg-slate-50 text-slate-400 border-slate-200',
};

function Cell({ value }: { value: string }) {
  return (
    <span
      className={`inline-block px-1.5 py-0.5 rounded border text-[10px] uppercase tracking-wide font-medium ${
        OUTCOME_STYLES[value] ?? 'bg-slate-50 text-slate-500 border-slate-200'
      }`}
    >
      {value.replace('_', ' ')}
    </span>
  );
}

export default function ReconciliationPage() {
  const [data, setData] = useState<ReconData | null>(null);
  const [onlyDivergent, setOnlyDivergent] = useState(true);

  useEffect(() => {
    fetch('/api/reconciliation')
      .then((r) => r.json())
      .then(setData);
  }, []);

  if (!data) return <div className="text-slate-500">Loading…</div>;

  const rows = onlyDivergent
    ? data.rows.filter((r) => {
        const vals = new Set([r.canonical, r.A, r.B, r.C, r.D].filter((v) => v !== 'na'));
        return vals.size > 1;
      })
    : data.rows;

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-lg border border-slate-200 p-5">
        <div className="flex items-baseline justify-between flex-wrap gap-2">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">The Reconciliation</h1>
            <p className="text-sm text-slate-500 mt-1">
              Same orders, five definitions, side by side. The cells that disagree are the conversation
              you need to have with the room.
            </p>
          </div>
          <div className="text-sm text-slate-500">
            <span className="font-semibold text-slate-700">{data.divergent_count}</span> of{' '}
            {data.total} orders disagree across definitions
          </div>
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={onlyDivergent}
            onChange={(e) => setOnlyDivergent(e.target.checked)}
            className="rounded border-slate-300"
          />
          Only show orders where definitions disagree
        </label>
      </div>

      <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr className="text-left">
              <th className="px-3 py-2 font-medium text-slate-600">Order</th>
              <th className="px-3 py-2 font-medium text-slate-600">Region</th>
              <th className="px-3 py-2 font-medium text-slate-600">Carrier</th>
              <th className="px-3 py-2 font-medium text-slate-600">Seg</th>
              <th className="px-3 py-2 font-medium text-slate-600">Commit</th>
              <th className="px-3 py-2 font-medium text-slate-600">Delivered</th>
              <th className="px-3 py-2 font-medium text-brand-700 bg-brand-50">Canonical</th>
              <th className="px-3 py-2 font-medium text-slate-600">A</th>
              <th className="px-3 py-2 font-medium text-slate-600">B</th>
              <th className="px-3 py-2 font-medium text-slate-600">C</th>
              <th className="px-3 py-2 font-medium text-slate-600">D</th>
              <th className="px-3 py-2 font-medium text-slate-600">CC Resched</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.order_id} className="hover:bg-slate-50">
                <td className="px-3 py-2 font-mono text-xs text-slate-700">{r.order_id}</td>
                <td className="px-3 py-2 text-slate-600 text-xs">{r.region}</td>
                <td className="px-3 py-2 text-slate-600 text-xs">{r.carrier}</td>
                <td className="px-3 py-2 text-slate-600 text-xs">{r.segment}</td>
                <td className="px-3 py-2 text-slate-600 text-xs tabular-nums">{r.committed}</td>
                <td className="px-3 py-2 text-slate-600 text-xs tabular-nums">
                  {r.actual_delivery_date ?? '—'}
                </td>
                <td className="px-3 py-2 bg-brand-50/30">
                  <Cell value={r.canonical} />
                </td>
                <td className="px-3 py-2"><Cell value={r.A} /></td>
                <td className="px-3 py-2"><Cell value={r.B} /></td>
                <td className="px-3 py-2"><Cell value={r.C} /></td>
                <td className="px-3 py-2"><Cell value={r.D} /></td>
                <td className="px-3 py-2 text-xs tabular-nums text-slate-600 text-center">
                  {r.reschedule_count}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="px-3 py-6 text-center text-slate-400 italic text-sm">
            No rows match. Try unchecking "only divergent" above.
          </div>
        )}
      </div>
    </div>
  );
}
