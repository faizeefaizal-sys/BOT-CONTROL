// Supabase Edge Function: AI insights for the market analyzer.
// Reads the caller's latest market scan + settings (with the caller's own login, so row security applies),
// asks Claude to rank markets and contract types for this strategy, and returns structured JSON.
// Secrets (Supabase > Edge Functions > Secrets): ANTHROPIC_API_KEY (required), ANTHROPIC_MODEL (optional).
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const SYSTEM = `You are a careful trading analyst helping one person configure their own MT5 scalping EA.
The EA enters on an EMA 8/21 cross on 1-minute bars confirmed by RSI(14) above/below 50, optionally only when the trend efficiency ratio (er_min, over er_period bars) shows a directional market. It exits at a take profit or stop loss that is either fixed in pips (stop_mode 0) or sized from the 5-minute ATR (stop_mode 1: atr_sl_mult and atr_tp_mult). Each scan row backtests both exit models: fx_* = fixed pips, ad_* = ATR-based; er_filtered_pct = share of signals the efficiency filter removed. Compare them when giving settings tips.
You receive a recent scan of the person's broker symbols: spread, 5-minute ATR, cost ratio (spread / ATR), trend efficiency (0-1),
strategy signals per day, and a quick backtest of this exact strategy on about the last day of M1 bars with the person's current TP/SL, after spread.
Rules:
- Use only the numbers given. Do not invent prices, news or events.
- Recent backtests on ~1 day of data are noisy: a few trades prove nothing. Say so when trade counts are small (under 20).
- Never promise or imply profit. This is a ranking of recent suitability, not a forecast.
- Prefer liquid markets with a low cost ratio for scalping. Flag closed markets.
- Suggested TP/SL should be in pips, scaled to each market's ATR, and comfortably above its spread.
Reply with JSON only, no markdown, exactly this shape:
{"summary": string (2-3 sentences),
 "top": [{"symbol": string, "type": string, "why": string, "suggested_tp_pips": number, "suggested_sl_pips": number, "max_spread_pips": number}] (up to 5, best first),
 "avoid": [{"symbol": string, "why": string}] (up to 5),
 "by_type": [{"type": string, "verdict": string}] (one per contract type present),
 "settings_tips": [string] (up to 4, about the person's current settings),
 "cautions": [string] (1-3)}`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    // trim spaces, line breaks and quotes that often come along when the key is pasted
    const key = (Deno.env.get('ANTHROPIC_API_KEY') ?? '').trim().replace(/^["']|["']$/g, '');
    if (!key) return json({ error: 'The ANTHROPIC_API_KEY secret is not set for this function.' }, 500);
    const model = Deno.env.get('ANTHROPIC_MODEL') || 'claude-sonnet-5-5';
    const auth = req.headers.get('Authorization') ?? '';
    const supa = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: auth } },
    });
    const { bot_id } = await req.json().catch(() => ({}));
    if (!bot_id) return json({ error: 'bot_id is missing.' }, 400);

    const [{ data: rows, error: e1 }, { data: st, error: e2 }, { data: state }] = await Promise.all([
      supa.from('market_scan').select('*').eq('bot_id', bot_id).order('score', { ascending: false, nullsFirst: false }).limit(40),
      supa.from('settings').select('*').eq('bot_id', bot_id).single(),
      supa.from('bot_state').select('currency,account_mode,balance,leverage').eq('bot_id', bot_id).single(),
    ]);
    if (e1 || e2) return json({ error: (e1 || e2)!.message }, 403);
    if (!rows || rows.length === 0) return json({ error: 'No market scan yet. Tap Scan now and wait for the EA (about a minute).' }, 400);

    const header = 'symbol,type,open,spread_pips,atr5m_pips,cost_ratio,efficiency,signals_day,bt_trades,bt_win_rate,bt_expectancy_pips,score';
    const lines = rows.map((r: any) => [r.symbol, r.category, r.open_now ? 'open' : 'closed', r.spread_pips, r.atr_pips, r.cost_ratio,
      r.efficiency, r.signals_day, r.trades, r.win_rate, r.expectancy_pips, r.score].join(','));
    const user = `Account: ${state?.account_mode ?? '?'} account, currency ${state?.currency ?? '?'}, balance ${state?.balance ?? '?'}, leverage 1:${state?.leverage ?? '?'}.
Current settings: base lot ${st.lot}, TP ${st.tp_pips} pips, SL ${st.sl_pips} pips, TP ladder ${st.tp_step_pips}, orders per setup ${st.split},
max setups ${st.max_setups}, cooldown ${st.cooldown_minutes} min, max spread ${st.max_spread_pips} pips, markets now traded: ${JSON.stringify(st.markets ?? [])}.
Scan (${rows.length} symbols, scanned ${rows[0].scanned_at}):
${header}
${lines.join('\n')}`;

    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 1500, system: SYSTEM, messages: [{ role: 'user', content: user }] }),
    });
    const out = await r.json();
    if (r.status === 401) return json({ error: 'Anthropic rejected the API key (invalid x-api-key). In Supabase > Edge Functions > Secrets, set ANTHROPIC_API_KEY again to a key from platform.claude.com > Settings > API keys (it starts with sk-ant-).' }, 502);
    if (!r.ok) return json({ error: out?.error?.message ?? `AI request failed (${r.status})` }, 502);
    const text: string = (out.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n').trim();
    let insights: unknown = null;
    try { insights = JSON.parse(text.replace(/^```(json)?/i, '').replace(/```$/, '').trim()); } catch { /* keep raw text */ }
    return json({ model, scanned_at: rows[0].scanned_at, insights, text: insights ? undefined : text });
  } catch (err) {
    return json({ error: String((err as Error)?.message ?? err) }, 500);
  }
});
