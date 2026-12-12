import React, { useState } from 'react';
import { FlatList, RefreshControl, Text, TouchableOpacity, View } from 'react-native';
import { Position, Trade } from './useBot';
import { money, pnlColor, useTheme } from './theme';
import { PERIODS, Period, bySymbol, inPeriod, stats } from './stats';

function usePull(refresh?: () => Promise<void>) {
  const [on, setOn] = useState(false);
  const run = async () => { if (!refresh) return; setOn(true); try { await refresh(); } finally { setOn(false); } };
  return { on, run };
}

const setupLabel = (x?: string | null) => {
  const m = x ? /^SB(\d+)_(\d+)\/(\d+)$/.exec(x) : null;
  return m ? `Setup ${m[1].slice(-4)} · leg ${Number(m[2]) + 1}/${m[3]}` : '';
};
const when = (iso: string) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function Side({ type }: { type: string }) {
  const { c, s } = useTheme();
  const buy = type === 'buy';
  return (
    <View style={[s.badge, { backgroundColor: buy ? c.green : c.red }]}>
      <Text style={[s.badgeText, { color: '#0b0d12' }]}>{type.toUpperCase()}</Text>
    </View>
  );
}

export function Positions({ items, refresh }: { items: Position[]; refresh?: () => Promise<void> }) {
  const { c, s } = useTheme();
  const pull = usePull(refresh);
  const total = items.reduce((a, p) => a + Number(p.profit), 0);
  return (
    <FlatList contentContainerStyle={s.pad} data={items} keyExtractor={(p) => String(p.ticket)}
      refreshControl={<RefreshControl refreshing={pull.on} onRefresh={pull.run} tintColor={c.accent} colors={[c.accent]} />}
      ListHeaderComponent={items.length ? (
        <View style={[s.card, s.row]}>
          <View><Text style={s.label}>Open positions</Text><Text style={[s.text, { fontSize: 20, fontWeight: '900' }]}>{items.length}</Text></View>
          <View style={{ alignItems: 'flex-end' }}><Text style={s.label}>Floating</Text><Text style={{ fontSize: 20, fontWeight: '900', color: pnlColor(c, total) }}>{money(total)}</Text></View>
        </View>
      ) : null}
      ListEmptyComponent={<View style={[s.card, { alignItems: 'center', paddingVertical: 32 }]}><Text style={s.dim}>No open positions.</Text></View>}
      renderItem={({ item: p }) => (
        <View style={s.card}>
          <View style={s.row}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Side type={p.type} />
              <Text style={[s.text, { fontWeight: '700' }]}>{p.volume} {p.symbol}</Text>
            </View>
            <Text style={[s.text, { fontWeight: '800', fontSize: 16, color: pnlColor(c, p.profit) }]}>{money(p.profit)}</Text>
          </View>
          <Text style={[s.dim, { marginTop: 8 }]}>Open {p.open_price} · SL {p.sl || '–'} · TP {p.tp || '–'}</Text>
          <Text style={s.dim}>{when(p.open_time)} · #{p.ticket}{setupLabel(p.setup) ? ` · ${setupLabel(p.setup)}` : ''}</Text>
        </View>
      )} />
  );
}

function Perf({ list, period, setPeriod }: { list: Trade[]; period: Period; setPeriod: (p: Period) => void }) {
  const { c, s } = useTheme();
  const st = stats(list);
  const syms = bySymbol(list);
  const Cell = ({ k, v, color }: { k: string; v: string; color?: string }) => (
    <View style={{ width: '33.3%', paddingVertical: 6 }}>
      <Text style={[s.label, { fontSize: 10 }]}>{k}</Text>
      <Text style={[s.text, { fontWeight: '800', fontSize: 15 }, color ? { color } : null]}>{v}</Text>
    </View>
  );
  return (
    <View style={{ gap: 12, marginBottom: 4 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {PERIODS.map((p) => (
          <TouchableOpacity key={p.key} onPress={() => setPeriod(p.key)} style={[s.chip, { borderColor: period === p.key ? c.accent : c.line, backgroundColor: period === p.key ? c.accent : c.card }]}>
            <Text style={{ color: period === p.key ? c.onAccent : c.dim, fontWeight: '700', fontSize: 13 }}>{p.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={s.hero}>
        <View style={s.row}>
          <View>
            <Text style={s.label}>Win rate</Text>
            <Text style={[s.big, { color: st.trades ? (st.winRate >= 0.5 ? c.green : c.red) : c.text }]}>{st.trades ? `${Math.round(st.winRate * 100)}%` : '–'}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={s.label}>Net profit</Text>
            <Text style={[s.big, { fontSize: 24, color: pnlColor(c, st.net) }]}>{money(st.net)}</Text>
          </View>
        </View>
        <Text style={[s.text, { marginTop: 6, fontWeight: '700' }]}>
          {st.trades} trades · <Text style={{ color: c.green }}>{st.wins} won</Text> · <Text style={{ color: c.red }}>{st.losses} lost</Text>{st.breakeven ? ` · ${st.breakeven} break-even` : ''}
        </Text>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: c.red, marginTop: 8, overflow: 'hidden', opacity: st.trades ? 1 : 0.3 }}>
          <View style={{ height: 8, width: `${st.wins + st.losses ? (st.wins / (st.wins + st.losses)) * 100 : 0}%`, backgroundColor: c.green }} />
        </View>
      </View>
      <View style={[s.card, { flexDirection: 'row', flexWrap: 'wrap' }]}>
        <Cell k="Avg win" v={money(st.avgWin)} color={c.green} />
        <Cell k="Avg loss" v={st.avgLoss ? `-${money(st.avgLoss)}` : money(0)} color={c.red} />
        <Cell k="Profit factor" v={st.profitFactor == null ? '∞' : st.profitFactor.toFixed(2)} />
        <Cell k="Best trade" v={money(st.best)} color={c.green} />
        <Cell k="Worst trade" v={money(st.worst)} color={st.worst < 0 ? c.red : undefined} />
        <Cell k="Streaks W / L" v={`${st.streakWin} / ${st.streakLoss}`} />
        <Cell k="Gross won" v={money(st.grossWin)} />
        <Cell k="Gross lost" v={st.grossLoss ? `-${money(st.grossLoss)}` : money(0)} />
        <Cell k="Markets" v={String(syms.length)} />
      </View>
      {syms.length > 0 && (
        <View style={[s.card, { gap: 6 }]}>
          <Text style={s.label}>By market</Text>
          <View style={s.row}>
            {['Market', 'Trades', 'W / L', 'Win %', 'Net'].map((h, i) => <Text key={h} style={[s.dim, { flex: i === 0 ? 1.4 : 1, textAlign: i === 0 ? 'left' : 'right', fontSize: 11, fontWeight: '700' }]}>{h}</Text>)}
          </View>
          {syms.map((m) => (
            <View key={m.symbol} style={s.row}>
              <Text style={[s.text, { flex: 1.4, fontWeight: '700', fontSize: 13 }]} numberOfLines={1}>{m.symbol}</Text>
              <Text style={[s.text, { flex: 1, textAlign: 'right', fontSize: 13 }]}>{m.trades}</Text>
              <Text style={[s.text, { flex: 1, textAlign: 'right', fontSize: 13 }]}><Text style={{ color: c.green }}>{m.wins}</Text> / <Text style={{ color: c.red }}>{m.losses}</Text></Text>
              <Text style={[s.text, { flex: 1, textAlign: 'right', fontSize: 13 }]}>{Math.round(m.winRate * 100)}%</Text>
              <Text style={[s.text, { flex: 1, textAlign: 'right', fontSize: 13, fontWeight: '700', color: pnlColor(c, m.net) }]}>{money(m.net)}</Text>
            </View>
          ))}
        </View>
      )}
      <Text style={s.section}>Closed trades ({list.length})</Text>
    </View>
  );
}

export function History({ items, refresh }: { items: Trade[]; refresh?: () => Promise<void> }) {
  const { c, s } = useTheme();
  const pull = usePull(refresh);
  const [period, setPeriod] = useState<Period>('all');
  const list = inPeriod(items, period);
  return (
    <FlatList contentContainerStyle={s.pad} data={list} keyExtractor={(t) => String(t.ticket)}
      refreshControl={<RefreshControl refreshing={pull.on} onRefresh={pull.run} tintColor={c.accent} colors={[c.accent]} />}
      ListHeaderComponent={items.length ? <Perf list={list} period={period} setPeriod={setPeriod} /> : null}
      ListEmptyComponent={<View style={[s.card, { alignItems: 'center', paddingVertical: 32 }]}><Text style={s.dim}>{items.length ? 'No closed trades in this period.' : 'No closed trades yet.'}</Text></View>}
      renderItem={({ item: t }) => {
        const p = Number(t.profit) || 0;
        const tag = p > 0 ? 'WIN' : p < 0 ? 'LOSS' : 'EVEN';
        return (
          <View style={[s.card, { borderLeftWidth: 4, borderLeftColor: p > 0 ? c.green : p < 0 ? c.red : c.line }]}>
            <View style={s.row}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Side type={t.type} />
                <Text style={s.text}>{t.volume} {t.symbol}</Text>
                <View style={[s.badge, { backgroundColor: c.card2 }]}><Text style={{ color: p > 0 ? c.green : p < 0 ? c.red : c.dim, fontWeight: '800', fontSize: 11 }}>{tag}</Text></View>
              </View>
              <Text style={[s.text, { fontWeight: '800', color: pnlColor(c, t.profit) }]}>{money(t.profit)}</Text>
            </View>
            <Text style={[s.dim, { marginTop: 6 }]}>Closed {t.close_price} · {when(t.close_time)} · #{t.ticket}</Text>
          </View>
        );
      }} />
  );
}
