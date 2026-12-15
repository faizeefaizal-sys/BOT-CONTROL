import React, { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from './alert';
import { BotData, Settings } from './useBot';
import { supabase } from './supabase';
import { MODES, PALETTES, useTheme } from './theme';
import { ALL_FIELDS, FIELD_DEFAULTS, Choice, EXEC_MODES, Field, OUTCOME_MODES, SECTIONS, SIDE_FILTERS, STOP_MODES, Toggle, capacity } from './settingsSpec';

function Help({ open, onToggle, rows }: { open: boolean; onToggle: () => void; rows: [string, string | undefined][] }) {
  const { c, s } = useTheme();
  const shown = rows.filter((r) => !!r[1]);
  if (!shown.length) return null;
  return (
    <View>
      <TouchableOpacity onPress={onToggle} hitSlop={6}>
        <Text style={{ color: c.accent, fontWeight: '700', fontSize: 13 }}>{open ? 'Hide help ▴' : 'How to set it ▾'}</Text>
      </TouchableOpacity>
      {open && (
        <View style={{ marginTop: 6, gap: 6, backgroundColor: c.card2, borderRadius: 10, padding: 10 }}>
          {shown.map(([k, t]) => (
            <Text key={k} style={s.dim}><Text style={{ color: c.text, fontWeight: '700' }}>{k}  </Text>{t}</Text>
          ))}
        </View>
      )}
    </View>
  );
}

const SIMPLE_KEYS = ['lot', 'max_setups', 'sl_pips', 'tp_pips', 'max_spread_pips', 'daily_loss_limit'];

export default function SettingsScreen({ d, save, addAccount, renameAccount, deleteAccount }: {
  d: BotData; save: (v: Settings) => Promise<void>; addAccount: (n: string) => Promise<void>; renameAccount: (n: string) => Promise<void>;
  deleteAccount: () => Promise<void> }) {
  const { c, s, mode, setMode, confirmLive, setConfirmLive } = useTheme();
  const [v, setV] = useState<Record<string, string>>(Object.fromEntries(ALL_FIELDS.map((f) => [f.key, String(d.settings[f.key] ?? FIELD_DEFAULTS[f.key] ?? 0)])));
  const [tog, setTog] = useState({ protective_stop: d.settings.protective_stop, group_splits: d.settings.group_splits ?? true, basket_close: d.settings.basket_close ?? false });
  const [pick, setPick] = useState({ exec_mode: d.settings.exec_mode ?? 0, outcome_mode: d.settings.outcome_mode ?? 0, stop_mode: d.settings.stop_mode ?? 0, side_filter: d.settings.side_filter ?? 0 });
  const [markets, setMarkets] = useState<string[]>(Array.isArray(d.settings.markets) ? d.settings.markets : []);
  const [find, setFind] = useState('');
  const [typed, setTyped] = useState('');
  const [openHelp, setOpenHelp] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  // v1.72: Simple view (default) shows only the few settings most people change; Advanced shows everything
  const [adv, setAdv] = useState(false);
  useEffect(() => { AsyncStorage.getItem('bc_settings_view').then((x) => { if (x === 'advanced') setAdv(true); }).catch(() => {}); }, []);
  const setView = (a: boolean) => { setAdv(a); AsyncStorage.setItem('bc_settings_view', a ? 'advanced' : 'simple').catch(() => {}); };
  const [accName, setAccName] = useState(d.bot.name);
  const [newName, setNewName] = useState('');
  const run = async (fn: () => Promise<void>, ok: string) => { try { await fn(); Alert.alert('Done', ok); } catch (e: any) { Alert.alert('Error', e.message); } };
  const flipHelp = (k: string) => setOpenHelp((o) => ({ ...o, [k]: !o[k] }));

  const num = (k: string) => Number(v[k]) || 0;
  const cap = capacity(num('max_setups'), num('split'), tog.group_splits, num('max_positions'));
  const blocked = !tog.group_splits && num('max_setups') < num('split');
  const watch = useMemo(() => (d.state.watchlist ?? []).filter((x) => !markets.includes(x) && x.toLowerCase().includes(find.trim().toLowerCase())), [d.state.watchlist, markets, find]);
  const bad = (d.state.active_markets ?? []).filter((m) => !m.ok).map((m) => m.symbol);
  const toggleMarket = (m: string) => setMarkets((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]));

  const confirmDelete = () => {
    const open = d.positions.length;
    const warn = [
      open ? `${open} position${open > 1 ? 's are' : ' is'} still open on this account. They stay open in MT5, but you will no longer see or close them from the app.` : '',
      d.online && d.state.ea_running ? 'The EA for this account is running. It will stop opening new trades; remove it from the MT5 chart afterwards.' : '',
      'This cannot be undone.',
    ].filter(Boolean).join('\n\n');
    Alert.alert(`Delete "${d.bot.name}"?`, warn, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { deleteAccount().catch((e: any) => Alert.alert('Could not delete', e?.message ?? String(e))); } },
    ]);
  };

  // Simple view presets: fill values in the form; Save sends them
  const applyTested = () => {
    setPick({ ...pick, exec_mode: 0, outcome_mode: 0, stop_mode: 1 });
    setTog({ ...tog, protective_stop: false });
    setV({ ...v, atr_tp_mult: '1.5', atr_sl_mult: '1', er_min: '0.3', atr_period: '14', er_period: '20', trade_from_hour: '7', trade_to_hour: '20' });
    Alert.alert('Tested gold setup filled in', 'Review the essentials, then tap Save settings. With trading hours 07–20 (server time) this made +236 USD at 0.01 lot on your gold data (Sep–Dec 2026), profit factor 1.40, worst drop −147 USD, but it still lost on many single days. Test it on demo first.');
  };
  // v1.73 strategies: each sets its own stops, so only the mode, hours and its own settings are filled in
  const applyStrategy = (mode: number, vals: Record<string, string>, title: string, msg: string) => {
    setPick({ ...pick, exec_mode: mode });            // direction and outcome control stay as you chose them
    setV({ ...v, ...vals });
    Alert.alert(title, msg + ' Then tap Save settings. Hours are MT5 server time; check them in Advanced → 04 Strategies.');
  };
  const applyAsian = () => applyStrategy(5, { trade_from_hour: '0', trade_to_hour: '24', london_open_hour: '8', asia_exit_hour: '12', asia_tp_mult: '1' },
    'Asian breakout filled in', 'Tested on your gold data: +115 USD at 0.01 lot in 3 months, 58% wins, profit factor 1.55, worst drop −70 USD, profitable in both test periods. One trade per day at most. London open is set to 08:00 server time (winter); change it to 7 from the end of March.');
  const applyNy = () => applyStrategy(6, { trade_from_hour: '0', trade_to_hour: '24', ny_open_hour: '14', ny_open_min: '30', ny_tp_mult: '2', ny_hold_min: '90' },
    'NY open momentum filled in', 'Tested on your gold data: profit factor about 2, but only 33 trades in 3 months, so it is promising, not proven. NY open is set to 14:30 server time (winter); change it to 13:30 from mid-March.');
  const applyTick = () => applyStrategy(7, { trade_from_hour: '7', trade_to_hour: '20', ts_z: '2.2', ts_min_stop_pips: '80', ts_hold_min: '40' },
    'Tick Scalper filled in (experimental)', 'Warning: this LOST in testing (−365 USD at 0.01 lot in 3 months on your gold data; none of 288 setting combinations held up). Use it on a demo account only.');
  const applyHft = () => applyStrategy(8, { trade_from_hour: '7', trade_to_hour: '20', hft_k: '3', hft_hold_min: '30' },
    'Gold HFT filled in (experimental)', 'Warning: this LOST in testing (none of 324 variants held up on your gold data). Use it on a demo account only.');
  const applyWave = () => {
    applyStrategy(9, { trade_from_hour: '7', trade_to_hour: '20', wave_window_sec: '2', wave_pips: '3', wave_min_ticks: '5', wave_tp_pips: '3', wave_sl_pips: '6', wave_hold_sec: '3', wave_gap_sec: '5', split: '1', max_setups: '1', max_spread_pips: '2.5', lock_trigger_pips: '2', lock_pips: '0.5' },
      'HFT Wave filled in (experimental, untested)', 'Enters within a second of a 3-pip tick wave and closes after 3 seconds. Not tested (needs tick data); the spread is most of a 3-second move on gold, so expect a loss. One order at a time. Run it on a demo account on a VPS near your broker, with EngineMs 100 in the EA inputs, for at least 2 weeks before deciding anything. Check that your broker allows trades held only seconds.');
  };
  const applyPlain = () => {
    setPick({ ...pick, exec_mode: 0, outcome_mode: 0, stop_mode: 0 });
    setV({ ...v, er_min: '0', scan_min_score: '0', pause_after_exit_min: '0' });
    Alert.alert('Plain fixed pips filled in', 'Set your stop loss and take profit below, then tap Save settings.');
  };

  const onSave = async () => {
    const out: any = { protective_stop: tog.protective_stop, group_splits: tog.group_splits, basket_close: tog.basket_close, markets, exec_mode: pick.exec_mode, outcome_mode: pick.outcome_mode, stop_mode: pick.stop_mode, side_filter: pick.side_filter };
    for (const f of ALL_FIELDS) {
      const n = Number(String(v[f.key]).replace(',', '.'));
      if (!isFinite(n) || n < f.min || n > f.max) return Alert.alert('Check values', `${f.label}: allowed range is ${f.range}.`);
      if (f.int && !Number.isInteger(n)) return Alert.alert('Check values', `${f.label} must be a whole number.`);
      if (f.key === 'base_balance' && n > 0 && n < 1) return Alert.alert('Check values', 'Reference balance must be 0 (off) or at least 1.');
      out[f.key] = n;
    }
    if (out.guard_max_losses >= out.guard_window) return Alert.alert('Check values', 'Ratio guard: losses allowed must be lower than the number of setups checked.');
    if (pick.outcome_mode === 1 && out.lock_trigger_pips > 0 && out.lock_pips >= out.lock_trigger_pips) return Alert.alert('Check values', 'Locked profit must be smaller than the Profit lock trigger.');
    if (blocked) return Alert.alert('Check values', 'With Group splits off, Max setups must be at least Orders per setup, or no setup can open.');
    setBusy(true);
    try { await save(out); Alert.alert('Saved', 'The EA picks this up on its next sync (about 5 seconds). Setups already open keep their stops.'); }
    catch (e: any) { Alert.alert('Could not save', e.message); }
    setBusy(false);
  };

  // reference balance: never typed in, always copied from the live MT5 balance the EA reports
  const liveBal = d.state.balance != null ? Number(d.state.balance) : null;
  const cur = d.state.currency ?? '';
  const money = (x: number) => x.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const takeBalance = () => {
    if (liveBal == null || !(liveBal > 0)) return Alert.alert('Balance not available', 'Start MT5 with the EA attached so the app can read your account balance (Home shows Server online), then try again.');
    setV({ ...v, base_balance: String(Math.round(liveBal * 100) / 100) });
  };
  const renderBalance = (f: Field) => {
    const ref = Number(String(v.base_balance ?? '0').replace(',', '.')) || 0;
    const on = ref > 0;
    const lotNow = on && liveBal ? (Number(v.lot) || 0) * liveBal / ref : null;
    return (
      <View key={f.key} style={{ gap: 6 }}>
        <View style={s.row}>
          <Text style={[s.text, { fontWeight: '700', flex: 1 }]}>{f.label}</Text>
          <Switch value={on} onValueChange={(x) => (x ? takeBalance() : setV({ ...v, base_balance: '0' }))} trackColor={{ false: c.line, true: c.accent }} thumbColor={on ? c.onAccent : c.dim} />
        </View>
        {on ? (
          <View style={{ gap: 6, padding: 10, borderRadius: 12, backgroundColor: c.card2 }}>
            <View style={s.row}><Text style={s.dim}>Reference balance (from MT5)</Text><Text style={[s.text, { fontWeight: '800' }]}>{money(ref)} {cur}</Text></View>
            <View style={s.row}><Text style={s.dim}>Balance now</Text><Text style={[s.text, { fontWeight: '700' }]}>{liveBal != null ? `${money(liveBal)} ${cur}` : 'EA offline'}</Text></View>
            {lotNow != null && <View style={s.row}><Text style={s.dim}>Lot per order now</Text><Text style={[s.text, { fontWeight: '700' }]}>{lotNow.toFixed(2)}</Text></View>}
            {liveBal != null && Math.abs(liveBal - ref) > 0.005 && (
              <TouchableOpacity onPress={takeBalance} style={[s.btn, { paddingVertical: 8, backgroundColor: 'transparent', borderWidth: 1, borderColor: c.accent }]}>
                <Text style={{ color: c.accent, fontWeight: '800' }}>Update to current balance ({money(liveBal)} {cur})</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <Text style={[s.dim, { color: c.text }]}>Off: every order uses the base lot.</Text>
        )}
        <Text style={s.dim}>{f.what}</Text>
        <Help open={!!openHelp[f.key]} onToggle={() => flipHelp(f.key)} rows={[['After a deposit', f.raise], ['Fixed lot', f.lower], ['Start with', f.start]]} />
      </View>
    );
  };
  const renderField = (f: Field) => f.key === 'base_balance' ? renderBalance(f) : (
    <View key={f.key} style={{ gap: 6 }}>
      <View style={s.row}>
        <Text style={[s.text, { fontWeight: '700', flex: 1 }]}>{f.label}</Text>
        <Text style={[s.dim, { fontSize: 12 }]}>{f.range}</Text>
      </View>
      <TextInput style={s.input} keyboardType="decimal-pad" value={v[f.key]} onChangeText={(t) => setV({ ...v, [f.key]: t })} />
      <Text style={s.dim}>{f.what}</Text>
      <Help open={!!openHelp[f.key]} onToggle={() => flipHelp(f.key)} rows={[['Raise it', f.raise], ['Lower it', f.lower], ['Start with', f.start]]} />
    </View>
  );
  const renderChoice = (title: string, key: 'exec_mode' | 'outcome_mode' | 'stop_mode' | 'side_filter', list: Choice[]) => (
    <View key={key} style={[s.card, { gap: 8 }]}>
      <Text style={s.label}>{title}</Text>
      {list.map((o) => {
        const on = pick[key] === o.value;
        return (
          <TouchableOpacity key={o.value} onPress={() => setPick({ ...pick, [key]: o.value })}
            style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 10, borderRadius: 14, borderWidth: on ? 2 : 1, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accent + '18' : c.card2 }}>
            <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: on ? c.accent : c.dim, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
              {on && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.accent }} />}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.text, { fontWeight: '700' }]}>{o.label}</Text>
              <Text style={s.dim}>{o.what}</Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
  const renderToggle = (t: Toggle) => (
    <View key={t.key} style={[s.card, { gap: 6 }]}>
      <View style={s.row}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={[s.text, { fontWeight: '700' }]}>{t.label}</Text>
          <Text style={s.dim}>{t.what}</Text>
        </View>
        <Switch value={tog[t.key]} onValueChange={(x) => setTog({ ...tog, [t.key]: x })} trackColor={{ false: c.line, true: c.accent }} thumbColor={tog[t.key] ? c.onAccent : c.dim} />
      </View>
      <Text style={s.dim}><Text style={{ color: c.text, fontWeight: '700' }}>{tog[t.key] ? 'On  ' : 'Off  '}</Text>{tog[t.key] ? t.on : t.off}</Text>
      <Help open={!!openHelp[t.key]} onToggle={() => flipHelp(t.key)} rows={[['On', t.on], ['Off', t.off], ['Start with', t.start]]} />
    </View>
  );

  return (
    <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      <Text style={[s.section, { marginTop: 0 }]}>Appearance</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {MODES.map((m) => {
          const p = PALETTES[m], on = mode === m;
          return (
            <TouchableOpacity key={m} onPress={() => setMode(m)} style={{ flexGrow: 1, flexBasis: '45%', borderRadius: Math.max(6, p.radius - 6), borderWidth: on ? 2 : 1, borderColor: on ? c.accent : c.line, backgroundColor: p.bg, padding: 10, gap: 6 }}>
              <View style={{ backgroundColor: p.card, borderRadius: 8, borderWidth: 1, borderColor: p.line, padding: 8, gap: 5 }}>
                <View style={{ height: 6, width: '70%', borderRadius: 3, backgroundColor: p.dim }} />
                <View style={{ height: 10, width: '50%', borderRadius: 3, backgroundColor: p.text }} />
                <View style={{ flexDirection: 'row', gap: 4 }}>
                  <View style={{ height: 6, flex: 1, borderRadius: 3, backgroundColor: p.green }} />
                  <View style={{ height: 6, flex: 1, borderRadius: 3, backgroundColor: p.red }} />
                </View>
              </View>
              <View style={{ height: 14, borderRadius: 5, backgroundColor: p.accent }} />
              <Text style={{ color: p.text, fontWeight: '700', textAlign: 'center' }}>{p.name}{on ? ' ✓' : ''}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={s.dim}>Saved on this phone. Changes the look only, not trading.</Text>
      <Text style={s.section}>Controls</Text>
      <View style={[s.card, s.row]}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={s.text}>Ask before starting on a LIVE account</Text>
          <Text style={s.dim}>Off: Start EA and Stop EA work with one tap, on the Dashboard and in the header on every tab.</Text>
        </View>
        <Switch value={confirmLive} onValueChange={setConfirmLive} trackColor={{ false: c.line, true: c.accent }} thumbColor={confirmLive ? c.onAccent : c.dim} />
      </View>
      <View style={{ flexDirection: 'row', backgroundColor: c.card2, borderRadius: 14, padding: 4, marginTop: 14, borderWidth: 1, borderColor: c.line }}>
        {[false, true].map((a) => (
          <TouchableOpacity key={String(a)} onPress={() => setView(a)} style={{ flex: 1, paddingVertical: 10, borderRadius: 11, alignItems: 'center', backgroundColor: adv === a ? c.accent : 'transparent' }}>
            <Text style={{ color: adv === a ? c.onAccent : c.dim, fontWeight: '800' }}>{a ? 'Advanced' : 'Simple'}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={s.dim}>{adv ? 'Every setting, grouped 00 to 05.' : 'Only the essentials. Everything else keeps its current value; open Advanced to see it all.'}</Text>

      {!adv && (
        <View style={{ gap: 12 }}>
          <Text style={s.section}>Quick start</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity onPress={applyTested} style={[s.card, { flex: 1, gap: 4, borderColor: c.accent }]}>
              <Text style={[s.text, { fontWeight: '900' }]}>Tested gold setup</Text>
              <Text style={[s.dim, { fontSize: 12 }]}>Strategy signal, adaptive stops (TP 1.5× / SL 1.0× ATR), trend filter 0.30</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={applyPlain} style={[s.card, { flex: 1, gap: 4 }]}>
              <Text style={[s.text, { fontWeight: '900' }]}>Plain fixed pips</Text>
              <Text style={[s.dim, { fontSize: 12 }]}>Strategy signal, fixed stop loss and take profit, no filters</Text>
            </TouchableOpacity>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity onPress={applyAsian} style={[s.card, { flex: 1, gap: 4, borderColor: c.accent }]}>
              <Text style={[s.text, { fontWeight: '900' }]}>Asian breakout</Text>
              <Text style={[s.dim, { fontSize: 12 }]}>Tested · London-open break of the overnight range, 1 trade a day, PF 1.55</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={applyNy} style={[s.card, { flex: 1, gap: 4 }]}>
              <Text style={[s.text, { fontWeight: '900' }]}>NY open momentum</Text>
              <Text style={[s.dim, { fontSize: 12 }]}>Tested, few trades · follows a strong first 5 minutes of New York</Text>
            </TouchableOpacity>
          </View>
          <Text style={[s.label, { color: c.amber }]}>EXPERIMENTAL · LOST IN TESTING · DEMO ONLY</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity onPress={applyTick} style={[s.card, { flex: 1, gap: 4, borderColor: c.amber }]}>
              <Text style={[s.text, { fontWeight: '900' }]}>Tick Scalper</Text>
              <Text style={[s.dim, { fontSize: 12 }]}>Fades 1-minute extremes back to the average (your V2 logic)</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={applyHft} style={[s.card, { flex: 1, gap: 4, borderColor: c.amber }]}>
              <Text style={[s.text, { fontWeight: '900' }]}>Gold HFT</Text>
              <Text style={[s.dim, { fontSize: 12 }]}>Jumps on sudden burst candles, exits within 30 minutes</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity onPress={applyWave} style={[s.card, { gap: 4, borderColor: c.amber }]}>
            <Text style={[s.text, { fontWeight: '900' }]}>HFT Wave (seconds)</Text>
            <Text style={[s.dim, { fontSize: 12 }]}>Untested · enters within 1 s of a fast tick wave, closes after 3 s · use a VPS</Text>
          </TouchableOpacity>
          <Text style={s.dim}>Tapping a setup fills the values below; nothing changes until you tap Save. Past results on gold do not promise future profit.</Text>
          <Text style={s.section}>Essentials</Text>
          {renderChoice('How the bot picks buy or sell', 'exec_mode', EXEC_MODES)}
          {SIMPLE_KEYS.filter((k) => !((pick.stop_mode === 1 || pick.exec_mode >= 5) && (k === 'sl_pips' || k === 'tp_pips'))).map((k) => { const f = ALL_FIELDS.find((x) => x.key === k); return f ? renderField(f) : null; })}
          {pick.exec_mode >= 5 && <Text style={s.dim}>This strategy sets its own stop loss, take profit and time exit. Its settings are in Advanced → 04 Strategies.</Text>}
          {pick.exec_mode >= 5 && renderChoice('Direction', 'side_filter', SIDE_FILTERS)}
          {renderChoice('Outcome control', 'outcome_mode', OUTCOME_MODES)}
          {pick.outcome_mode === 1 && ['lock_trigger_pips', 'lock_pips'].map((k) => { const f = ALL_FIELDS.find((x) => x.key === k); return f ? renderField(f) : null; })}
          {pick.outcome_mode === 2 && ['guard_window', 'guard_max_losses', 'guard_pause_minutes'].map((k) => { const f = ALL_FIELDS.find((x) => x.key === k); return f ? renderField(f) : null; })}
          {pick.outcome_mode !== 0 && <Text style={[s.dim, { color: c.amber }]}>Honest note: no setting can force 100% wins or exactly 1 loss in every 5 trades. Profit lock moves the stop into profit once a trade is far enough ahead, but trades that never get there can still lose. Ratio guard pauses trading when more trades lost than you allow; it limits losing streaks, it cannot decide which trade wins.</Text>}
          {pick.stop_mode === 1 && pick.exec_mode < 5 && <Text style={s.dim}>Stops are adaptive (ATR), so stop loss and take profit follow the market. Change this in Advanced → 00 Execution.</Text>}
        </View>
      )}

      {adv && SECTIONS.map((sec) => (
        <View key={sec.no} style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 10 }}>
            <Text style={{ color: c.accent, fontWeight: '800', fontSize: 15 }}>{sec.no}</Text>
            <View>
              <Text style={[s.section, { marginTop: 0 }]}>{sec.title}</Text>
              <Text style={s.dim}>{sec.sub}</Text>
            </View>
          </View>
          {sec.no === '00' && renderChoice('Bot execution mode', 'exec_mode', EXEC_MODES)}
          {sec.no === '00' && pick.exec_mode >= 5 && renderChoice('Direction (strategies 5–9)', 'side_filter', SIDE_FILTERS)}
          {sec.no === '00' && renderChoice('Outcome control (win/loss)', 'outcome_mode', OUTCOME_MODES)}
          {sec.no === '00' && renderChoice('Stop loss and take profit', 'stop_mode', STOP_MODES)}
          {sec.no === '00' && <Text style={[s.dim, { color: c.amber }]}>No setting can make every trade win or fix the win/loss ratio: the market decides each result. These options manage entries and risk. Test any change on a demo account first.</Text>}
          {sec.fields.map((f) => (
            <React.Fragment key={f.key}>
              {renderField(f)}
              {(sec.toggles ?? []).filter((x) => x.after === f.key).map((x) => renderToggle(x.t))}
            </React.Fragment>
          ))}
          {sec.no === '02' && (
            <View style={[s.card, { borderColor: blocked ? c.red : c.accent, gap: 4 }]}>
              <Text style={s.label}>Capacity</Text>
              <Text style={[s.text, { fontWeight: '800', fontSize: 17 }]}>
                {tog.group_splits ? `${num('max_setups')} × ${num('split')} = ` : `${num('max_setups')} orders = `}{cap} positions
              </Text>
              <Text style={s.dim}>{tog.group_splits ? 'Max setups × Orders per setup' : 'Group splits is off, so Max setups counts every order'}{num('max_positions') > 0 ? `, limited by the ticket cap (${num('max_positions')})` : ''}. The Dashboard shows open positions against this limit.</Text>
              {blocked && <Text style={[s.dim, { color: c.red }]}>Max setups is lower than Orders per setup, so no setup can open. Raise Max setups or turn Group splits on.</Text>}
            </View>
          )}
        </View>
      ))}

      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 10 }}>
          <Text style={{ color: c.accent, fontWeight: '800', fontSize: 15 }}>{adv ? '05' : ''}</Text>
          <View>
            <Text style={[s.section, { marginTop: 0 }]}>Instruments</Text>
            <Text style={s.dim}>What the EA may trade</Text>
          </View>
        </View>
        <Text style={[s.text, { fontWeight: '700' }]}>Markets</Text>
        <Text style={s.dim}>Tap a market to switch it on or off. Names follow your broker, e.g. XAUUSD or XAUUSDm. With none selected, the EA trades the symbol of the chart it is attached to.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {markets.length === 0 && <Text style={[s.dim, { fontStyle: 'italic' }]}>None selected: the chart's symbol ({d.state.symbol ?? 'unknown'})</Text>}
          {markets.map((m) => (
            <TouchableOpacity key={m} onPress={() => toggleMarket(m)} style={[s.chip, { backgroundColor: bad.includes(m) ? c.red : c.accent, borderColor: bad.includes(m) ? c.red : c.accent }]}>
              <Text style={{ color: c.onAccent, fontWeight: '700' }}>{m}  ✕</Text>
            </TouchableOpacity>
          ))}
        </View>
        {bad.length > 0 && <Text style={[s.dim, { color: c.red }]}>Not tradable on this MT5 account: {bad.join(', ')}. Check the exact name in Market Watch.</Text>}
        {(d.state.watchlist ?? []).length > 0 ? (
          <View style={[s.card, { gap: 8 }]}>
            <Text style={s.label}>Your MT5 Market Watch</Text>
            <TextInput style={s.input} placeholder="Search, e.g. XAU or USD" placeholderTextColor={c.dim} autoCapitalize="characters" value={find} onChangeText={setFind} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {watch.slice(0, 60).map((m) => (
                <TouchableOpacity key={m} onPress={() => toggleMarket(m)} style={[s.chip, { borderColor: c.line, backgroundColor: c.card2 }]}>
                  <Text style={{ color: c.text, fontWeight: '600' }}>+ {m}</Text>
                </TouchableOpacity>
              ))}
              {watch.length > 60 && <Text style={s.dim}>…{watch.length - 60} more, refine the search</Text>}
            </View>
          </View>
        ) : (
          <View style={[s.card, { gap: 8 }]}>
            <Text style={s.dim}>Your Market Watch list appears here about a minute after the EA (v1.30) syncs. You can also type a symbol:</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput style={[s.input, { flex: 1 }]} placeholder="e.g. XAUUSD" placeholderTextColor={c.dim} autoCapitalize="characters" value={typed} onChangeText={setTyped} />
              <TouchableOpacity style={[s.btn, { backgroundColor: c.accent, paddingHorizontal: 16 }]} onPress={() => { const t = typed.trim(); if (t && !markets.includes(t)) setMarkets([...markets, t]); setTyped(''); }}>
                <Text style={[s.btnText, { color: c.onAccent }]}>Add</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
        <Help open={!!openHelp.markets} onToggle={() => flipHelp('markets')} rows={[
          ['Add markets', 'More opportunities, but more exposure at once. Related markets, like several USD pairs, often move together.'],
          ['Remove markets', 'A tighter focus that is easier to monitor. Liquid, low-spread markets suit scalping best.'],
          ['Start with', 'One or two liquid markets. Pip size is set per market (gold 0.10). Max setups and the cooldown apply across all markets together.'],
        ]} />
      </View>

      <TouchableOpacity style={[s.btn, { backgroundColor: c.accent }]} onPress={onSave} disabled={busy}>
        <Text style={[s.btnText, { color: c.onAccent }]}>{busy ? 'Saving…' : 'Save settings'}</Text>
      </TouchableOpacity>

      <View style={[s.card, { marginTop: 12, gap: 8 }]}>
        <Text style={s.label}>This account's name</Text>
        <TextInput style={s.input} value={accName} onChangeText={setAccName} />
        <TouchableOpacity style={s.ghostBtn} onPress={() => run(() => renameAccount(accName), 'Renamed.')}>
          <Text style={s.ghostText}>Rename</Text>
        </TouchableOpacity>
      </View>
      <View style={[s.card, { gap: 8 }]}>
        <Text style={s.label}>Add another MT5 account (any broker, demo or live)</Text>
        <TextInput style={s.input} placeholder="e.g. IC Markets Demo, Exness Live Pro" placeholderTextColor={c.dim} value={newName} onChangeText={setNewName} />
        <TouchableOpacity style={[s.btn, { backgroundColor: c.green }]} onPress={() => run(async () => { await addAccount(newName); setNewName(''); }, 'Account added. Open its Settings to copy its own device token.')}>
          <Text style={[s.btnText, { color: '#0b0d12' }]}>Add account</Text>
        </TouchableOpacity>
        <Text style={s.dim}>Each account has its own token. Attach the EA to that MT5 account with that account's token.</Text>
      </View>
      <View style={s.card}>
        <Text style={s.label}>Device token (paste into the EA)</Text>
        <Text selectable style={[s.text, { marginTop: 8, fontFamily: 'monospace', fontSize: 13, backgroundColor: c.card2, padding: 10, borderRadius: 10 }]}>{d.bot.device_token}</Text>
        <Text style={[s.dim, { marginTop: 6 }]}>Long-press to select and copy. Keep it private.</Text>
      </View>
      <View style={[s.card, { gap: 8, borderColor: c.red }]}>
        <Text style={[s.label, { color: c.red }]}>Delete this account</Text>
        <Text style={s.dim}>Removes "{d.bot.name}" and its settings and trade history from the app. Trades already open in MT5 stay open with their stop loss and take profit. The EA using this token stops opening new trades.</Text>
        {d.bots.length <= 1 && <Text style={[s.dim, { color: c.amber }]}>This is your only account. Add another account first.</Text>}
        <TouchableOpacity disabled={d.bots.length <= 1} onPress={confirmDelete}
          style={[s.btn, { borderWidth: 1.5, borderColor: c.red, opacity: d.bots.length <= 1 ? 0.4 : 1 }]}>
          <Text style={[s.btnText, { color: c.red }]}>Delete account</Text>
        </TouchableOpacity>
      </View>
      <TouchableOpacity style={s.ghostBtn} onPress={() => supabase.auth.signOut()}>
        <Text style={[s.ghostText, { color: c.dim }]}>Sign out</Text>
      </TouchableOpacity>
      <Text style={[s.dim, { textAlign: 'center', fontSize: 12 }]}>AI TRADE Control Center · App v1.73</Text>
    </ScrollView>
  );
}
