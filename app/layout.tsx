import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';
import { TriglioLogo } from './components/logo';

export const metadata: Metadata = {
  title: 'TriglioShip — On-Time Delivery',
  description: 'One number, one definition, defended.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans min-h-screen bg-slate-50 text-slate-900">
        <header className="bg-white border-b border-slate-200">
          <div className="mx-auto max-w-7xl px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <TriglioLogo className="h-10 w-12" />
              <div>
                <div className="font-semibold tracking-tight">TriglioShip</div>
                <div className="text-xs text-slate-500">On-Time Delivery · One Number</div>
              </div>
            </div>
            <nav className="flex items-center gap-1 text-sm">
              <Link className="px-3 py-1.5 rounded hover:bg-slate-100" href="/">Overview</Link>
              <Link className="px-3 py-1.5 rounded hover:bg-slate-100" href="/reconciliation">Reconciliation</Link>
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-6 py-8">{children}</main>
        <footer className="mx-auto max-w-7xl px-6 py-6 text-xs text-slate-400">
          Methodology: latest committed date with reschedule cap · See ADR-0001 for the full rationale
        </footer>
      </body>
    </html>
  );
}
