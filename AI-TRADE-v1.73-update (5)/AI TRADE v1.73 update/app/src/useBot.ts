import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

export type Bot = { id: string; name: string; device_token: string; running: boolean };
export type State = { last_seen: string | null; ea_running: boolean; symbol: string | null; balance: number | null;
  equity: number | null; free_margin: number | null; floating_pl: number | null; day_pl: number | null; spread: number | null;
  account_mode: string | null; currency: string | null; login: string | null; leverage: number | null; server: string | null;
  open_setups: number; rest_until: string | null; cooldown_until: string | null; open_positions: number;
  guard_until?: string | null; recent_wins?: number; recent_losses?: number;
  watchlist: string[] | null; active_markets: { symbol: string; spread: number | null; atr?: number | null; er?: number | null; stage?: string | null; note?: string | null; ok: boolean }[] | null };
export type Settings = { base_balance: number; lot: number; tp_pips: number; sl_pips: number; confirm_pips: number; split: number;
  tp_step_pips: number; protective_stop: boolean; max_loss_per_setup: number; rest_after_setups: number; rest_minutes: number;
  max_setups: number; max_positions: number; max_spread_pips: number; daily_loss_limit: number;
  cooldown_minutes: number; group_splits: boolean; markets: string[];
  exec_mode: number; outcome_mode: number; tight_entry_pips: number; lock_trigger_pips: number; lock_pips: number;
  guard_window: number; guard_max_losses: number; guard_pause_minutes: number;
  er_min: number; er_period: number; stop_mode: number; atr_period: number; atr_sl_mult: number; atr_tp_mult: number;
  basket_close: boolean; basket_profit: number;
  scan_min_score: number; scan_max_age_min: number; pause_after_exit_min: number;
  trade_from_hour: number; trade_to_hour: number; london_open_hour: number; asia_exit_hour: number; asia_tp_mult: number;
  ny_open_hour: number; ny_open_min: number; ny_tp_mult: number; ny_hold_min: number;
  ts_z: number; ts_min_stop_pips: number; ts_hold_min: number; hft_k: number; hft_hold_min: number;
  wave_window_sec: number; wave_pips: number; wave_min_ticks: number; wave_tp_pips: number; wave_sl_pips: number; wave_hold_sec: number; wave_gap_sec: number; side_filter: number };
export type Position = { ticket: number; symbol: string; type: string; volume: number; open_price: number; sl: number; tp: number; profit: number; open_time: string; setup: string | null };
export type Trade = { ticket: number; symbol: string; type: string; volume: number; close_price: number; profit: number; close_time: string };

export type ScanRow = { symbol: string; category: string | null; contract_size: number | null; spread_pips: number | null; atr_pips: number | null;
  cost_ratio: number | null; efficiency: number | null; signals_day: number | null; trades: number | null; wins: number | null; losses: number | null;
  win_rate: number | null; expectancy_pips: number | null; score: number | null; open_now: boolean | null; bars: number | null; scanned_at: string;
  fx_trades?: number | null; fx_win_rate?: number | null; fx_expectancy_pips?: number | null;
  ad_trades?: number | null; ad_win_rate?: number | null; ad_expectancy_pips?: number | null; er_filtered_pct?: number | null };
export type AiInsight = { summary?: string; top?: { symbol: string; type?: string; why: string; suggested_tp_pips?: number; suggested_sl_pips?: number; max_spread_pips?: number }[];
  avoid?: { symbol: string; why: string }[]; by_type?: { type: string; verdict: string }[]; settings_tips?: string[]; cautions?: string[]; text?: string };
export type InsightRow = { model: string | null; content: AiInsight; created_at: string } | null;

export type BotData = { bot: Bot; bots: Bot[]; state: State; settings: Settings; positions: Position[]; history: Trade[]; online: boolean;
  scan: ScanRow[]; insight: InsightRow; scanPending: boolean };

export function useBot() {
  const [data, setData] = useState<BotData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sel = useRef<string | null>(null);
  const pend = useRef<{ id: string; running: boolean; until: number } | null>(null);   // a tap still being saved

  const load = useCallback(async () => {
    const { data: list, error: e } = await supabase.from('bots').select('*').order('created_at');
    if (e) return setError(e.message);
    if (!list || !list.length) return setError('No account found for this user. Run supabase/schema.sql before creating the user.');
    const p = pend.current;
    if (p && Date.now() < p.until) list.forEach((b: any) => { if (b.id === p.id) b.running = p.running; });
    const bot = (list.find((b) => b.id === sel.current) ?? list[0]) as Bot;
    sel.current = bot.id;
    const [st, se, po, hi, sc, ai, cm] = await Promise.all([
      supabase.from('bot_state').select('*').eq('bot_id', bot.id).single(),
      supabase.from('settings').select('*').eq('bot_id', bot.id).single(),
      supabase.from('positions').select('*').eq('bot_id', bot.id).order('open_time', { ascending: false }),
      supabase.from('history').select('*').eq('bot_id', bot.id).order('close_time', { ascending: false }).limit(2000),
      supabase.from('market_scan').select('*').eq('bot_id', bot.id).order('score', { ascending: false, nullsFirst: false }),
      supabase.from('ai_insights').select('model,content,created_at').eq('bot_id', bot.id).maybeSingle(),
      supabase.from('commands').select('id').eq('bot_id', bot.id).eq('cmd', 'scan').eq('status', 'pending').limit(1),
    ]);
    const err = st.error || se.error || po.error || hi.error;
    if (err) return setError(err.message);
    const state = st.data as State;
    const online = !!state.last_seen && Date.now() - new Date(state.last_seen).getTime() < 20000;
    setError(null);
    setData({ bot, bots: list as Bot[], state, settings: se.data as Settings, positions: (po.data ?? []) as Position[], history: (hi.data ?? []) as Trade[], online,
      // analyzer tables are optional (older databases without upgrade_v14.sql simply show an empty analyzer)
      scan: (sc.error ? [] : sc.data ?? []) as ScanRow[], insight: (ai.error ? null : ai.data) as InsightRow,
      scanPending: !cm.error && (cm.data ?? []).length > 0 });
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, [load]);

  const select = (id: string) => { sel.current = id; setData(null); load(); };
  // one tap: flip the button at once, then save; undo if saving fails
  const setRunning = async (running: boolean) => {
    if (!data) return;
    const id = data.bot.id;
    const flip = (r: boolean) => setData((d) => d && d.bot.id === id
      ? { ...d, bot: { ...d.bot, running: r }, bots: d.bots.map((x) => (x.id === id ? { ...x, running: r } : x)) } : d);
    pend.current = { id, running, until: Date.now() + 8000 };
    flip(running);
    const { error: e } = await supabase.from('bots').update({ running }).eq('id', id);
    pend.current = null;
    if (e) { flip(!running); throw new Error(e.message); }
    load();
  };
  const closeAll = async () => {
    if (!data) return;
    await supabase.from('commands').insert({ bot_id: data.bot.id, cmd: 'close_all' });
  };
  const saveSettings = async (v: Settings) => {
    if (!data) return;
    const { error: e } = await supabase.from('settings').update({ ...v, updated_at: new Date().toISOString() }).eq('bot_id', data.bot.id);
    if (e) throw new Error(e.message);
    load();
  };
  const addAccount = async (name: string) => {
    const { data: row, error: e } = await supabase.from('bots').insert({ name: name.trim() || 'New account' }).select().single();
    if (e) throw new Error(e.message);
    select((row as Bot).id);
  };
  const renameAccount = async (name: string) => {
    if (!data) return;
    const { error: e } = await supabase.from('bots').update({ name: name.trim() }).eq('id', data.bot.id);
    if (e) throw new Error(e.message);
    load();
  };
  // deletes the selected account and everything stored for it (settings, state, positions, history)
  const deleteAccount = async () => {
    if (!data) return;
    if (data.bots.length <= 1) throw new Error('This is your only account. Add another account before deleting this one.');
    const id = data.bot.id;
    const { error: e } = await supabase.from('bots').delete().eq('id', id);
    if (e) throw new Error(e.message);
    sel.current = data.bots.find((b) => b.id !== id)?.id ?? null;
    setData(null);
    load();
  };
  // market analyzer
  const requestScan = async () => {
    if (!data) return;
    const { error: e } = await supabase.from('commands').insert({ bot_id: data.bot.id, cmd: 'scan' });
    if (e) throw new Error(e.message.includes('check') ? 'Run supabase/upgrade_v14.sql first.' : e.message);
    load();
  };
  const getInsights = async () => {
    if (!data) return;
    const { data: res, error: e } = await supabase.functions.invoke('market-insights', { body: { bot_id: data.bot.id } });
    if (e) {
      let msg = e.message;
      try { const b = await (e as any).context?.json?.(); if (b?.error) msg = b.error; } catch { /* keep message */ }
      throw new Error(msg);
    }
    if (res?.error) throw new Error(res.error);
    const content = (res?.insights ?? { text: res?.text ?? '' }) as AiInsight;
    const { error: e2 } = await supabase.from('ai_insights').upsert({ bot_id: data.bot.id, model: res?.model ?? null, content, created_at: new Date().toISOString() });
    if (e2) throw new Error(e2.message);
    load();
  };
  const setMarkets = async (markets: string[]) => {
    if (!data) return;
    const { error: e } = await supabase.from('settings').update({ markets, updated_at: new Date().toISOString() }).eq('bot_id', data.bot.id);
    if (e) throw new Error(e.message);
    load();
  };
  const refresh = async () => { await load(); };
  return { data, error, select, refresh, setRunning, closeAll, saveSettings, addAccount, renameAccount, deleteAccount, requestScan, getInsights, setMarkets };
}
