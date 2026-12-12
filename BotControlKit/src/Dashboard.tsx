import React, { useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { BotData } from './useBot';
import { money, pnlColor, useTheme } from './theme';
import { capacity } from './settingsSpec';
import { inPeriod, stats } from './stats';
import { Grad, Icon, Kpi, Sparkline } from './ui';

function Pill({ ok, icon, label }: { ok: boolean; icon: any; label: string }) {
  const { c, s } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 11 }}>
      <Icon name={icon} size={13} color={ok ? c.green : c.red} />
      <Text style={[s.text, { fontSize: 12.5, fontWeight: '700' }]}>{label}</Text>
    </View>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  const { s } = useTheme();
  return (
    <View style={{ width: '50%', paddingVertical: 6 }}>
      <Text style={[s.label, { fontSize: 10.5 }]}>{label}</Text>
      <Text style={[s.text, { marginTop: 2, fontWeight: '700' }]} numberOfLines={1}>{value}</Text>
    </View>
  );
}

// balance path from closed trades (oldest -> newest), ending at today's balance
function equityCurve(d: BotData): number[] {
  const bal = Number(d.state.balance);
  const list = [...d.history].sort((a, b) => new Date(a.close_time).getTime() - new Date(b.close_time).getTime()).slice(-60);
  if (!isFinite(bal) || list.length < 2) return [];
  const total = list.reduce((a, t) => a + (Number(t.profit) || 0), 0);
  let run = bal - total;
  const pts = [run];
  list.forEach((t) => { run += Number(t.profit) || 0; pts.push(run); });
  return pts;
}

export default function Dashboard({ d, refresh }: { d: BotData; refresh: () => Promise<void> }) {
  const { c, s } = useTheme();
  const [pulling, setPulling] = useState(false);
  const { state, online } = d;
  const cur = state.currency ?? '';
  const isCent = cur === 'USC';
  const base = Number(d.settings.base_balance) || 0;
  const resting = !!state.rest_until && new Date(state.rest_until).getTime() > Date.now();
  const cooling = !!state.cooldown_until && new Date(state.cooldown_until).getTime() > Date.now();
  const guarded = !!state.guard_until && new Date(state.guard_until).getTime() > Date.now();
  const EXEC = ['Strategy signal', 'Buy only', 'Sell only', 'Random side', 'Candle match'];
  const OUT = ['Standard', 'Profit lock', 'Ratio guard'];
  const st = d.settings;
  const cap = capacity(st.max_setups, st.split, st.group_splits ?? true, st.max_positions);
  const openPos = state.open_positions ?? d.positions.length;
  const markets = (state.active_markets ?? []).length ? (state.active_markets ?? []) : [{ symbol: state.symbol ?? '–', spread: state.spread, ok: true }];
  const today = stats(inPeriod(d.history, 'today'));
  const curve = equityCurve(d);
  const change = curve.length ? curve[curve.length - 1] - curve[0] : null;
  const changePct = change != null && curve[0] ? (change / curve[0]) * 100 : null;
  const growth = base > 0 && state.balance != null ? ((state.balance - base) / base) * 100 : null;
  const mode = (state.account_mode ?? '').toLowerCase();

  const onPull = async () => { setPulling(true); try { await refresh(); } finally { setPulling(false); } };

  return (
    <ScrollView contentContainerStyle={s.pad} refreshControl={<RefreshControl refreshing={pulling} onRefresh={onPull} tintColor={c.accent} colors={[c.accent]} />}>
      <Grad colors={c.grad} style={{ borderRadius: 26, padding: 18, paddingBottom: 12, overflow: 'hidden' }}>
        <View style={s.row}>
          <Text style={{ color: c.heroDim, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 }}>EQUITY {cur}</Text>
          {(changePct != null || growth != null) && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}>
              <Icon name={(growth ?? changePct ?? 0) >= 0 ? 'trending-up' : 'trending-down'} size={13} color={c.heroText} />
              <Text style={{ color: c.heroText, fontWeight: '800', fontSize: 12 }}>
                {growth != null ? `${growth >= 0 ? '+' : ''}${growth.toFixed(1)}% vs base` : `${(changePct ?? 0) >= 0 ? '+' : ''}${(changePct ?? 0).toFixed(1)}%`}
              </Text>
            </View>
          )}
        </View>
        <Text style={{ color: c.heroText, fontSize: 36, fontWeight: '900', letterSpacing: -0.8, marginTop: 4 }} numberOfLines={1} adjustsFontSizeToFit>{money(state.equity)}</Text>
        <Text style={{ color: c.heroDim, fontSize: 13, fontWeight: '600' }}>Balance {money(state.balance)} · Free margin {money(state.free_margin)}</Text>
        <View style={{ marginTop: 10, marginHorizontal: -4 }}>
          {curve.length ? <Sparkline data={curve} height={70} color={c.heroText} fill={c.heroText} />
            : <Text style={{ color: c.heroDim, fontSize: 12, paddingVertical: 24, textAlign: 'center' }}>Your equity chart appears after the first closed trades.</Text>}
        </View>
        <View style={{ flexDirection: 'row', marginTop: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.2)' }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.heroDim, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>FLOATING</Text>
            <Text style={{ color: c.heroText, fontSize: 18, fontWeight: '900' }}>{money(state.floating_pl)}</Text>
          </View>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <Text style={{ color: c.heroDim, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>TODAY</Text>
            <Text style={{ color: c.heroText, fontSize: 18, fontWeight: '900' }}>{money(state.day_pl)}</Text>
          </View>
        </View>
      </Grad>
      {isCent && <Text style={s.dim}>Cent account: amounts are in US cents (100 = 1 USD).</Text>}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Kpi icon="trophy" label="Win today" value={today.trades ? `${Math.round(today.winRate * 100)}%` : '–'}
          sub={`${today.wins} W / ${today.losses} L`} color={today.trades ? (today.winRate >= 0.5 ? c.green : c.red) : undefined} />
        <Kpi icon="layers" label="Positions" value={`${openPos} / ${cap}`} sub={`${state.open_setups ?? 0} setups open`} color={openPos >= cap && cap > 0 ? c.amber : undefined} />
        <Kpi icon="globe" label="Markets" value={String(markets.filter((m) => m.ok).length)} sub={markets.map((m) => m.symbol).slice(0, 2).join(', ')} />
      </View>

      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Pill ok={online} icon={online ? 'cloud-done' : 'cloud-offline'} label={online ? 'Server online' : 'Server offline'} />
        <Pill ok={online && state.ea_running} icon={online && state.ea_running ? 'flash' : 'pause-circle'} label={online && state.ea_running ? 'EA running' : 'EA stopped'} />
        {resting && <Pill ok={false} icon="bed" label={`Rest until ${new Date(state.rest_until as string).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`} />}
        <Pill ok icon="options" label={`${EXEC[d.settings.exec_mode ?? 0] ?? 'Strategy signal'} · ${OUT[d.settings.outcome_mode ?? 0] ?? 'Standard'}`} />
        {(state.recent_wins ?? 0) + (state.recent_losses ?? 0) > 0 && <Pill ok={(state.recent_losses ?? 0) <= (d.settings.guard_max_losses ?? 1)} icon="stats-chart" label={`Last ${(state.recent_wins ?? 0) + (state.recent_losses ?? 0)} setups: ${state.recent_wins ?? 0}W:${state.recent_losses ?? 0}L`} />}
        {guarded && <Pill ok={false} icon="shield-half" label={`Ratio guard pause until ${new Date(state.guard_until as string).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`} />}
        {cooling && !resting && <Pill ok={false} icon="hourglass" label={`Cooldown ${new Date(state.cooldown_until as string).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`} />}
      </View>

      <View style={[s.card, { gap: 10 }]}>
        <View style={s.row}>
          <Text style={s.label}>Markets</Text>
          <Text style={[s.dim, { fontSize: 12 }]}>spread · ATR · trend</Text>
        </View>
        {markets.map((m) => (
          <View key={m.symbol} style={s.row}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: m.ok ? c.green : c.red }} />
              <Text style={[s.text, { fontWeight: '800' }]}>{m.symbol}</Text>
            </View>
            <Text style={[s.text, { color: m.ok ? c.text : c.red, fontWeight: '600' }]}>{m.ok ? `${m.spread != null ? Number(m.spread).toFixed(1) : '–'} · ${m.atr != null ? Number(m.atr).toFixed(0) : '–'} · ${m.er != null ? Math.round(Number(m.er) * 100) + '%' : '–'}` : 'not tradable'}</Text>
          </View>
        ))}
        <View style={{ height: 6, borderRadius: 3, backgroundColor: c.card2, overflow: 'hidden' }}>
          <View style={{ height: 6, width: `${Math.min(100, cap ? (openPos / cap) * 100 : 0)}%`, backgroundColor: openPos >= cap ? c.amber : c.accent }} />
        </View>
        <Text style={[s.dim, { fontSize: 12 }]}>Capacity {st.group_splits ?? true ? `${st.max_setups} setups × ${st.split} orders` : `${st.max_setups} orders`} = {cap} positions</Text>
      </View>

      <View style={s.card}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Info label="Account" value={mode ? `${mode.toUpperCase()} ${state.login ? '#' + state.login : ''}` : '–'} />
          <Info label="Leverage" value={state.leverage ? `1:${state.leverage}` : '–'} />
          <Info label="Server" value={state.server ?? '–'} />
          <Info label="Base balance" value={base > 0 ? money(base) : 'off'} />
        </View>
      </View>
      {!online && <Text style={s.dim}>The EA has not synced in the last 20 seconds. Check that the laptop is awake and online, MT5 is open and the EA is attached to a chart.</Text>}
    </ScrollView>
  );
}
