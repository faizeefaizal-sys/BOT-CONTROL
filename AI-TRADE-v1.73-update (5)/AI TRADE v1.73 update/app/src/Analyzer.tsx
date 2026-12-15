// AI market analyzer: ranks your broker's markets and contract types for this strategy.
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Alert } from './alert';
import { BotData, ScanRow } from './useBot';
import { useTheme } from './theme';
import { Grad } from './ui';

const ago = (iso?: string | null) => {
  if (!iso) return '–';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString();
};
const f = (v: number | null | undefined, d = 1) => (v == null || !isFinite(Number(v)) ? '–' : Number(v).toFixed(d));

export default function Analyzer({ d, requestScan, getInsights, setMarkets }: {
  d: BotData; requestScan: () => Promise<void>; getInsights: () => Promise<void>; setMarkets: (m: string[]) => Promise<void> }) {
  const { c, s } = useTheme();
  const [type, setType] = useState('All');
  const [busy, setBusy] = useState<'' | 'scan' | 'ai'>('');
  const traded = Array.isArray(d.settings.markets) ? d.settings.markets : [];
  const rows = d.scan;
  const scannedAt = rows[0]?.scanned_at ?? null;

  const types = useMemo(() => {
    const g: Record<string, ScanRow[]> = {};
    rows.forEach((r) => { const k = r.category ?? 'Other'; (g[k] = g[k] || []).push(r); });
    return Object.entries(g).map(([k, list]) => {
      const scored = list.filter((r) => r.score != null);
      const avg = scored.length ? scored.reduce((a, r) => a + Number(r.score), 0) / scored.length : null;
      const best = [...scored].sort((a, b) => Number(b.score) - Number(a.score))[0];
      return { type: k, count: list.length, avg, best: best?.symbol };
    }).sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));
  }, [rows]);
  const shown = rows.filter((r) => type === 'All' || (r.category ?? 'Other') === type);
  const scoreColor = (x: number | null) => (x == null ? c.dim : x >= 70 ? c.green : x >= 50 ? c.amber : c.red);

  const act = async (k: 'scan' | 'ai') => {
    setBusy(k);
    try {
      if (k === 'scan') { await requestScan(); Alert.alert('Scan requested', 'The EA scans your Market Watch on its next sync. Results appear here in about a minute.'); }
      else await getInsights();
    } catch (e: any) { Alert.alert(k === 'scan' ? 'Could not request a scan' : 'AI insights failed', e?.message ?? String(e)); }
    setBusy('');
  };
  const toggle = (sym: string) => {
    const next = traded.includes(sym) ? traded.filter((x) => x !== sym) : [...traded, sym];
    setMarkets(next).catch((e: any) => Alert.alert('Could not update markets', e?.message ?? String(e)));
  };
  const ins = d.insight?.content;

  return (
    <ScrollView contentContainerStyle={s.pad}>
      <View style={s.hero}>
        <Text style={[s.h1, { fontSize: 20 }]}>AI market analyzer</Text>
        <Text style={[s.dim, { marginTop: 4 }]}>Find the best markets and contract types for your strategy with AI-powered insights.</Text>
        <Text style={[s.dim, { marginTop: 8 }]}>
          {rows.length ? `${rows.length} markets scanned ${ago(scannedAt)} with your TP ${d.settings.tp_pips} / SL ${d.settings.sl_pips} pips` : 'No scan yet'}
          {d.scanPending ? ' · scan requested, waiting for the EA…' : ''}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <TouchableOpacity style={[s.btn, { flex: 1, backgroundColor: c.card2, borderWidth: 1, borderColor: c.line }]} disabled={!!busy} onPress={() => act('scan')}>
            {busy === 'scan' ? <ActivityIndicator color={c.text} /> : <Text style={[s.btnText, { color: c.text, fontSize: 15 }]}>Scan now</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={{ flex: 1.3, opacity: rows.length ? 1 : 0.5 }} disabled={!!busy || !rows.length} onPress={() => act('ai')} activeOpacity={0.88}>
            <Grad colors={c.grad} style={s.btn}>
              {busy === 'ai' ? <ActivityIndicator color={c.heroText} /> : <Text style={[s.btnText, { color: c.heroText, fontSize: 15 }]}>✦ Get AI insights</Text>}
            </Grad>
          </TouchableOpacity>
        </View>
      </View>

      {!rows.length && (
        <View style={[s.card, { gap: 6 }]}>
          <Text style={[s.text, { fontWeight: '700' }]}>How it works</Text>
          <Text style={s.dim}>1. The EA (v1.40 or newer) scans the symbols in your MT5 Market Watch every 30 minutes, or when you tap Scan now.</Text>
          <Text style={s.dim}>2. For each market it measures spread against volatility, trend quality and signals per day, and replays this strategy on about the last day of 1-minute bars with your take profit and stop loss.</Text>
          <Text style={s.dim}>3. Get AI insights asks Claude to rank the markets and contract types and suggest settings for each.</Text>
          <Text style={[s.dim, { color: c.amber }]}>Needs supabase/upgrade_v14.sql, the updated EA, and (for AI insights) the market-insights function. See the README.</Text>
        </View>
      )}

      {ins && (
        <View style={[s.card, { gap: 10, borderColor: c.accent }]}>
          <View style={s.row}>
            <Text style={[s.text, { fontWeight: '800', color: c.accent }]}>✦ AI insights</Text>
            <Text style={[s.dim, { fontSize: 12 }]}>{ago(d.insight?.created_at)}{d.insight?.model ? ` · ${d.insight.model}` : ''}</Text>
          </View>
          {!!ins.summary && <Text style={s.text}>{ins.summary}</Text>}
          {!!ins.text && <Text style={s.text}>{ins.text}</Text>}
          {!!ins.top?.length && <Text style={s.label}>Best fits</Text>}
          {ins.top?.map((t, i) => (
            <View key={t.symbol + i} style={{ backgroundColor: c.card2, borderRadius: 12, padding: 10, gap: 4 }}>
              <View style={s.row}>
                <Text style={[s.text, { fontWeight: '800' }]}>{i + 1}. {t.symbol}{t.type ? <Text style={s.dim}>  {t.type}</Text> : null}</Text>
                <TouchableOpacity onPress={() => toggle(t.symbol)} hitSlop={6}>
                  <Text style={{ color: traded.includes(t.symbol) ? c.green : c.accent, fontWeight: '700' }}>{traded.includes(t.symbol) ? 'Trading ✓' : '+ Add'}</Text>
                </TouchableOpacity>
              </View>
              <Text style={s.dim}>{t.why}</Text>
              {(t.suggested_tp_pips != null || t.suggested_sl_pips != null) && (
                <Text style={[s.dim, { color: c.text }]}>Suggested: TP {f(t.suggested_tp_pips, 0)} · SL {f(t.suggested_sl_pips, 0)} · max spread {f(t.max_spread_pips, 1)} pips</Text>
              )}
            </View>
          ))}
          {!!ins.avoid?.length && <Text style={s.label}>Avoid for now</Text>}
          {ins.avoid?.map((a, i) => <Text key={a.symbol + i} style={s.dim}><Text style={{ color: c.red, fontWeight: '700' }}>{a.symbol}  </Text>{a.why}</Text>)}
          {!!ins.by_type?.length && <Text style={s.label}>Contract types</Text>}
          {ins.by_type?.map((b, i) => <Text key={b.type + i} style={s.dim}><Text style={{ color: c.text, fontWeight: '700' }}>{b.type}  </Text>{b.verdict}</Text>)}
          {!!ins.settings_tips?.length && <Text style={s.label}>Settings tips</Text>}
          {ins.settings_tips?.map((t, i) => <Text key={i} style={s.dim}>• {t}</Text>)}
          {ins.cautions?.map((t, i) => <Text key={'c' + i} style={[s.dim, { color: c.amber }]}>⚠ {t}</Text>)}
          <Text style={[s.dim, { fontSize: 11 }]}>AI suggestions are not applied automatically. Change settings yourself after testing on demo.</Text>
        </View>
      )}

      {!!types.length && (
        <>
          <Text style={s.section}>Contract types</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            {types.map((t) => (
              <View key={t.type} style={[s.card, { width: 150, gap: 4 }]}>
                <Text style={[s.text, { fontWeight: '800' }]}>{t.type}</Text>
                <Text style={[s.big, { fontSize: 22, color: scoreColor(t.avg) }]}>{t.avg == null ? '–' : Math.round(t.avg)}</Text>
                <Text style={s.dim}>avg score · {t.count} market{t.count === 1 ? '' : 's'}</Text>
                {!!t.best && <Text style={s.dim}>Best: <Text style={{ color: c.text, fontWeight: '700' }}>{t.best}</Text></Text>}
              </View>
            ))}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {['All', ...types.map((t) => t.type)].map((k) => (
              <TouchableOpacity key={k} onPress={() => setType(k)} style={[s.chip, { borderColor: type === k ? c.accent : c.line, backgroundColor: type === k ? c.accent : c.card }]}>
                <Text style={{ color: type === k ? c.onAccent : c.dim, fontWeight: '700' }}>{k}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <Text style={s.section}>Ranked markets</Text>
        </>
      )}

      {shown.map((r, i) => {
        const on = traded.includes(r.symbol);
        return (
          <View key={r.symbol} style={[s.card, { gap: 8 }]}>
            <View style={s.row}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
                <Text style={[s.dim, { fontWeight: '800' }]}>#{i + 1}</Text>
                <Text style={[s.text, { fontWeight: '800', fontSize: 16 }]} numberOfLines={1}>{r.symbol}</Text>
                <View style={[s.badge, { backgroundColor: c.card2 }]}><Text style={{ color: c.dim, fontSize: 11, fontWeight: '700' }}>{r.category ?? 'Other'}</Text></View>
                {r.open_now === false && <View style={[s.badge, { backgroundColor: c.card2 }]}><Text style={{ color: c.amber, fontSize: 11, fontWeight: '700' }}>CLOSED</Text></View>}
              </View>
              <Text style={{ color: scoreColor(r.score), fontWeight: '900', fontSize: 20 }}>{r.score == null ? '–' : Math.round(Number(r.score))}</Text>
            </View>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: c.card2, overflow: 'hidden' }}>
              <View style={{ height: 6, width: `${Math.max(0, Math.min(100, Number(r.score ?? 0)))}%`, backgroundColor: scoreColor(r.score) }} />
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 }}>
              {[
                ['Spread', `${f(r.spread_pips)} pips`], ['ATR 5m', `${f(r.atr_pips)} pips`], ['Cost', r.cost_ratio == null ? '–' : `${f(Number(r.cost_ratio) * 100, 0)}% of ATR`],
                ['Trend', r.efficiency == null ? '–' : `${f(Number(r.efficiency) * 100, 0)}%`], ['Signals/day', f(r.signals_day, 0)],
                ['Stops compared', r.fx_trades == null ? 'run a new scan (EA v1.70)' : `Fixed: ${r.fx_trades} trades · ${f(Number(r.fx_win_rate) * 100, 0)}% · ${Number(r.fx_expectancy_pips) >= 0 ? '+' : ''}${f(r.fx_expectancy_pips)} avg   |   ATR: ${r.ad_trades ?? 0} trades · ${f(Number(r.ad_win_rate) * 100, 0)}% · ${Number(r.ad_expectancy_pips) >= 0 ? '+' : ''}${f(r.ad_expectancy_pips)} avg${Number(r.er_filtered_pct) > 0 ? `   |   filter removed ${f(Number(r.er_filtered_pct) * 100, 0)}% of signals` : ''}`],
                ['Backtest', r.trades ? `${r.trades} trades · ${r.wins ?? 0} W / ${r.losses ?? 0} L · ${f(Number(r.win_rate) * 100, 0)}% win · ${Number(r.expectancy_pips) >= 0 ? '+' : ''}${f(r.expectancy_pips)} pips avg` : r.score == null ? 'not enough history yet' : 'no trades'],
              ].map(([k, v]) => (
                <View key={k} style={{ width: k === 'Backtest' || k === 'Stops compared' ? '100%' : '33.3%' }}>
                  <Text style={[s.label, { fontSize: 10 }]}>{k}</Text>
                  <Text style={[s.text, { fontSize: 13, fontWeight: '600' }]}>{v}</Text>
                </View>
              ))}
            </View>
            <TouchableOpacity onPress={() => toggle(r.symbol)} style={[s.btn, { paddingVertical: 10, backgroundColor: on ? c.card2 : 'transparent', borderWidth: 1, borderColor: on ? c.green : c.accent }]}>
              <Text style={{ color: on ? c.green : c.accent, fontWeight: '800' }}>{on ? 'Trading ✓  (tap to remove)' : '+ Add to markets'}</Text>
            </TouchableOpacity>
          </View>
        );
      })}

      {!!rows.length && (
        <Text style={[s.dim, { fontSize: 11 }]}>
          Score 0–100 = backtest result 50 + cost (spread vs ATR) 25 + trend efficiency 15 + signals per day 10. It ranks how well each market suited this strategy over roughly the last day; it is not a forecast, and a few backtest trades prove little.
        </Text>
      )}
    </ScrollView>
  );
}
