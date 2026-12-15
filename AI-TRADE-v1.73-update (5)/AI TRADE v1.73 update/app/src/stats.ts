// Trade statistics from closed trades (History).
import { Trade } from './useBot';

export type Period = 'today' | '7d' | '30d' | 'all';
export const PERIODS: { key: Period; label: string }[] = [
  { key: 'today', label: 'Today' }, { key: '7d', label: '7 days' }, { key: '30d', label: '30 days' }, { key: 'all', label: 'All' },
];

export type Stats = {
  trades: number; wins: number; losses: number; breakeven: number; winRate: number;
  net: number; grossWin: number; grossLoss: number; avgWin: number; avgLoss: number;
  profitFactor: number | null; best: number; worst: number; streakWin: number; streakLoss: number;
};

export function since(p: Period): number {
  const now = new Date();
  if (p === 'today') return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (p === '7d') return now.getTime() - 7 * 86400000;
  if (p === '30d') return now.getTime() - 30 * 86400000;
  return 0;
}

export function inPeriod(items: Trade[], p: Period) {
  const t0 = since(p);
  return items.filter((t) => new Date(t.close_time).getTime() >= t0);
}

export function stats(items: Trade[]): Stats {
  let wins = 0, losses = 0, be = 0, gw = 0, gl = 0, best = 0, worst = 0, sw = 0, sl = 0, cw = 0, cl = 0;
  // oldest first for streaks
  const list = [...items].sort((a, b) => new Date(a.close_time).getTime() - new Date(b.close_time).getTime());
  for (const t of list) {
    const p = Number(t.profit) || 0;
    if (p > 0) { wins++; gw += p; cw++; cl = 0; } else if (p < 0) { losses++; gl += -p; cl++; cw = 0; } else { be++; }
    sw = Math.max(sw, cw); sl = Math.max(sl, cl);
    best = Math.max(best, p); worst = Math.min(worst, p);
  }
  const trades = items.length, decided = wins + losses;
  return {
    trades, wins, losses, breakeven: be, winRate: decided ? wins / decided : 0,
    net: gw - gl, grossWin: gw, grossLoss: gl, avgWin: wins ? gw / wins : 0, avgLoss: losses ? gl / losses : 0,
    profitFactor: gl > 0 ? gw / gl : gw > 0 ? null : 0, best, worst, streakWin: sw, streakLoss: sl,
  };
}

export function bySymbol(items: Trade[]) {
  const g: Record<string, Trade[]> = {};
  items.forEach((t) => { (g[t.symbol] = g[t.symbol] || []).push(t); });
  return Object.entries(g).map(([symbol, list]) => ({ symbol, ...stats(list) })).sort((a, b) => b.trades - a.trades);
}
