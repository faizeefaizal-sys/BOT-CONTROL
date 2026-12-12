// Trading settings: sections, ranges and the "Raise it / Lower it / Start with" help shown in the app.
import { Settings } from './useBot';

export type NumKey = Exclude<keyof Settings, 'protective_stop' | 'group_splits' | 'basket_close' | 'markets' | 'exec_mode' | 'outcome_mode' | 'stop_mode'>;
export type Field = {
  key: NumKey; label: string; range: string; what: string;
  raise?: string; lower?: string; start?: string;
  int?: boolean; min: number; max: number;
};
export type Toggle = { key: 'protective_stop' | 'group_splits' | 'basket_close'; label: string; what: string; on: string; off: string; start: string };
export type Section = { no: string; title: string; sub: string; fields: Field[]; toggles?: { after: NumKey; t: Toggle }[] };

// v1.60: how the EA picks a side, and how it manages outcomes
export type Choice = { value: number; label: string; what: string };
export const EXEC_MODES: Choice[] = [
  { value: 0, label: 'Strategy signal (both sides)', what: 'Buys and sells on the EMA 8/21 cross confirmed by RSI. The default strategy.' },
  { value: 1, label: 'Buy only', what: 'Takes only the strategy\'s buy signals. With Tight entry above 0, it buys with a limit order below the bid.' },
  { value: 2, label: 'Sell only', what: 'Takes only the strategy\'s sell signals. With Tight entry above 0, it sells with a limit order above the ask.' },
  { value: 3, label: 'Both sides, random', what: 'On every new bar, buys or sells at random, whenever the limits allow. This has no edge: it is a coin flip, so expect the spread to make it lose over time.' },
  { value: 4, label: 'Auto candle match', what: 'Follows the colour of the bar that just closed: green bar = buy, red bar = sell, no trade on a doji.' },
];
export const OUTCOME_MODES: Choice[] = [
  { value: 0, label: 'Standard', what: 'Every setup ends at its take profit, its stop loss, the protective stop or Max loss per setup.' },
  { value: 1, label: 'Profit lock', what: 'Once a setup is Profit lock trigger pips ahead, its stop moves to entry + Locked profit. From then on it cannot close at a loss (except for a price gap or slippage). Trades that never reach the trigger can still hit their stop loss, so this cannot make 100% of trades win.' },
  { value: 2, label: 'Ratio guard (4W:1L)', what: 'Watches your last N finished setups. When more of them lost than you allow (default: more than 1 in 5), the EA pauses new setups for the pause time. It limits losing streaks; it cannot force a 4 wins : 1 loss pattern.' },
];

// v1.70: how the stop loss and take profit distances are set
export const STOP_MODES: Choice[] = [
  { value: 0, label: 'Fixed pips', what: 'Stop loss, take profit and ladder use the pip values in 03 Risk, whatever the market is doing.' },
  { value: 1, label: 'Adaptive (ATR)', what: 'Stop loss = SL × ATR and first take profit = TP × ATR, where ATR is the average 5-minute range right now. The ladder keeps its proportion. Quiet market: tighter stops; busy market: wider stops. They are real stops at the broker. Lot size stays the same, so money at risk per trade changes with the market: keep Max loss per setup set.' },
];

export const SECTIONS: Section[] = [
  { no: '00', title: 'Execution', sub: 'How the EA enters, and how it handles outcomes', fields: [
    { key: 'tight_entry_pips', label: 'Tight entry (pips, 0 = market order)', range: '0 – 100 pips', min: 0, max: 100,
      what: 'Above 0, the EA places a limit order this many pips better than price: buys below the bid, sells above the ask. Unfilled orders are cancelled after 5 bars.',
      raise: 'A better entry price when it fills, but more signals are missed because price never comes back.',
      lower: 'More orders fill. 0 enters at once at market price.',
      start: '0. Try 0.5–2 pips on gold once you know your broker\'s spread.' },
    { key: 'lock_trigger_pips', label: 'Profit lock trigger (pips)', range: '0 – 2,000 pips', min: 0, max: 2000,
      what: 'Profit lock only: how far a setup must be in profit before its stop moves into profit.',
      raise: 'Trades get more room before the stop moves, but fewer trades get locked.',
      lower: 'More trades get locked in profit, but small pullbacks close them early with a tiny gain.',
      start: 'About half of your take profit, e.g. 10 pips with a 20-pip take profit.' },
    { key: 'lock_pips', label: 'Locked profit (pips)', range: '0 – 2,000 pips', min: 0, max: 2000,
      what: 'Profit lock only: where the stop moves to, measured from entry. 0 = break-even.',
      raise: 'A bigger guaranteed gain once locked, but the stop sits closer to price.',
      lower: 'More room for the trade to breathe after it is locked.',
      start: '1 pip, enough to cover the spread and commission on most accounts.' },
    { key: 'guard_window', label: 'Ratio guard: last N setups', range: '2 – 50 setups', int: true, min: 2, max: 50,
      what: 'Ratio guard only: how many of your most recent finished setups are checked.',
      start: '5, for a 4 wins : 1 loss target.' },
    { key: 'guard_max_losses', label: 'Ratio guard: losses allowed', range: '0 – 49', int: true, min: 0, max: 49,
      what: 'Ratio guard only: the EA pauses when more setups than this lost within the last N.',
      raise: 'Pauses less often.',
      lower: 'Pauses sooner after losses.',
      start: '1 (more than 1 loss in 5 pauses the EA).' },
    { key: 'guard_pause_minutes', label: 'Ratio guard: pause (minutes)', range: '1 – 1,440 minutes', int: true, min: 1, max: 1440,
      what: 'Ratio guard only: how long new setups are paused, counted from the last loss.',
      start: '60 minutes.' },
    { key: 'er_min', label: 'Trend efficiency filter (0 = off)', range: '0 – 1', min: 0, max: 1,
      what: 'Skips a signal when the market was choppy. Efficiency = net move ÷ total distance travelled over the last N M1 bars: 1 = straight line, near 0 = back and forth. Works with the EMA cross and RSI to cut false crossovers. Not used in Random mode.',
      raise: 'Fewer, cleaner signals; you miss some good trades too.',
      lower: 'More signals, including more false crossovers in sideways markets.',
      start: '0.30, then compare the Markets scan (it shows how many signals the filter removed).' },
    { key: 'er_period', label: 'Trend efficiency: bars measured', range: '5 – 200 M1 bars', int: true, min: 5, max: 200,
      what: 'How many 1-minute bars the efficiency ratio looks back over.',
      start: '20 bars (the last 20 minutes).' },
    { key: 'atr_period', label: 'ATR: 5-minute bars', range: '2 – 100 bars', int: true, min: 2, max: 100,
      what: 'Adaptive stops only: how many closed 5-minute bars the average true range uses.',
      start: '14 bars (about the last 70 minutes).' },
    { key: 'atr_sl_mult', label: 'Adaptive stop loss (× ATR)', range: '0.1 – 20', min: 0.1, max: 20,
      what: 'Adaptive stops only: stop loss distance as a multiple of ATR.',
      raise: 'More room for the trade, bigger loss when stopped.',
      lower: 'Smaller losses, but normal noise stops you out more often.',
      start: '1.5' },
    { key: 'atr_tp_mult', label: 'Adaptive take profit (× ATR)', range: '0.1 – 20', min: 0.1, max: 20,
      what: 'Adaptive stops only: first take profit distance as a multiple of ATR. Later ladder levels keep the same proportion as in 03 Risk.',
      raise: 'Bigger wins, reached less often.',
      lower: 'Wins come more often but are smaller.',
      start: '1.0' },
    { key: 'scan_min_score', label: 'Cycle · scan gate: minimum score (0 = off)', range: '0 – 100', min: 0, max: 100,
      what: 'Step 1 of the cycle. A market may only be traded while its latest market scan scored at least this much (Markets tab). If its scan is too old, the EA asks for a fresh one and waits.',
      raise: 'Only the best-scoring markets are traded; fewer trades.',
      lower: 'More markets pass the gate.',
      start: '0 (off). Try 50 once you trade several markets.' },
    { key: 'scan_max_age_min', label: 'Cycle · scan may be this old (minutes)', range: '5 – 1,440 minutes', int: true, min: 5, max: 1440,
      what: 'Scan gate only: how recent the market\'s scan must be. The EA rescans every 30 minutes by itself.',
      start: '120 minutes.' },
    { key: 'pause_after_exit_min', label: 'Cycle · pause after exit (minutes, 0 = off)', range: '0 – 1,440 minutes', min: 0, max: 1440,
      what: 'Step 6 of the cycle. After a position on a market closes, the EA waits this long before looking for the next entry on that market.',
      raise: 'Calmer trading after each result, fewer trades.',
      lower: 'The next entry can come right away.',
      start: '0 (off), as tested. 5\u201315 minutes if you want a cool-off after each trade.' },
  ]},
  { no: '01', title: 'Sizing', sub: 'How large each trade is', fields: [
    { key: 'lot', label: 'Base lot', range: '0.01 – 1,000 lots', min: 0.01, max: 1000,
      what: 'The lot size the EA uses for each order it opens. It is the main control over how much a single trade can win or lose.',
      raise: 'Bigger profit and bigger loss per trade, more margin in use. Losses grow just as fast as wins.',
      lower: 'Smaller swings in your balance and less margin used, so the account can absorb more trades.',
      start: 'The smallest lot your broker allows, often 0.01. Raise it slowly once you trust the behaviour.' },
    { key: 'base_balance', label: 'Scale lot with account balance', range: 'read from MT5', min: 0, max: 1000000000,
      what: 'On: the reference balance is taken from your real MT5 account balance at that moment, and the lot then grows and shrinks with the balance (lot = base lot × balance ÷ reference). Off: always the base lot.',
      raise: 'Tap "Update to current balance" after a deposit or withdrawal, so the lot does not jump.',
      lower: 'Switch it off to trade a fixed lot.',
      start: 'Off for your first weeks on demo. Then On, using your balance at that time.' },
  ]},
  { no: '02', title: 'Limits', sub: 'How much can be open at once', fields: [
    { key: 'max_setups', label: 'Max setups', range: '1 – 24 setups', int: true, min: 1, max: 24,
      what: 'The most setups the EA keeps open at the same time, across all markets. A setup is one entry decision.',
      raise: 'More trades running in parallel and more opportunities taken, but more total exposure and margin.',
      lower: 'Fewer simultaneous trades and a smaller worst case if the market turns against all of them.',
      start: '1–3 setups while you learn how the EA behaves.' },
    { key: 'split', label: 'Orders per setup (split pack)', range: '1 – 10 orders', int: true, min: 1, max: 10,
      what: 'How many orders each setup opens together. Each order gets its own take profit on the ladder.',
      raise: 'Each entry opens more positions, so exposure per signal multiplies.',
      lower: 'Simpler behaviour and less exposure per entry. At 1, each setup is a single order.',
      start: '1, or 3 if you want the take profit ladder and protective stop.' },
    { key: 'max_positions', label: 'Ticket cap (max open positions)', range: '0 – 240, 0 = no cap', int: true, min: 0, max: 240,
      what: 'An extra hard limit on the total number of open positions.',
      start: '0, and let Max setups × Orders per setup set the capacity.' },
    { key: 'basket_profit', label: 'Close all when full: profit target (USD)', range: '0 – 1,000,000', min: 0, max: 1000000,
      what: 'Used when "Close all in profit when full" is on: the combined profit of all open positions that closes them together. Spread is already paid; swap is counted.',
      raise: 'Waits for a bigger combined profit before freeing the slots.',
      lower: 'Frees the slots sooner with a smaller profit.',
      start: 'About 1.5 × (orders per setup) × your usual profit per order, e.g. 5 USD per 0.01 lot of each order on gold.' },
  ], toggles: [
    { after: 'basket_profit', t: { key: 'basket_close', label: 'Close all in profit when full',
      what: 'Once every slot (Max setups × Orders per setup, or the ticket cap) is filled, the EA closes all positions together as soon as their combined profit reaches the target above.',
      on: 'Full house + combined profit at the target = everything closes, and new setups can start.',
      off: 'Each position closes on its own take profit or stop loss.',
      start: 'Off. If on, every position still keeps its own stop loss: this only closes early in profit, it cannot stop a losing basket from losing.' } },
    { after: 'split', t: { key: 'group_splits', label: 'Group splits',
      what: 'Decides how split packs count toward Max setups.',
      on: 'All orders from one setup count as a single setup, so Max setups limits entries.',
      off: 'Every order counts on its own, so Max setups limits individual orders. More conservative.',
      start: 'On, the default.' } },
  ]},
  { no: '03', title: 'Risk', sub: 'How each trade ends, and how often you trade', fields: [
    { key: 'tp_pips', label: 'Take profit (pips)', range: '1 – 2,000 pips', min: 1, max: 2000,
      what: 'Distance from entry to the take profit of the first order. On gold, 100 pips = 10.00.',
      raise: 'Trades stay open longer and each win is bigger. You will see fewer trades.',
      lower: 'Quicker, smaller wins. Spreads and commissions take a bigger share, and very small values may be rejected by your broker.',
      start: 'Comfortably above your broker\'s minimum stop distance and the typical spread for that market.' },
    { key: 'sl_pips', label: 'Stop loss (pips)', range: '1 – 2,000 pips', min: 1, max: 2000,
      what: 'Distance from entry to the stop loss, shared by every order in the setup.',
      raise: 'More room for the trade to move, but each loss is bigger.',
      lower: 'Smaller losses, but normal market noise and spread can hit the stop more often.',
      start: 'About the same as your take profit, then adjust after testing.' },
    { key: 'tp_step_pips', label: 'Take profit ladder (pips)', range: '0 – 2,000 pips', min: 0, max: 2000,
      what: 'Each next order in a setup gets a take profit this much further. TP 20 + ladder 10 with 3 orders = 20, 30, 40 pips.',
      start: 'Half of your take profit. 0 = every order has the same take profit.' },
    { key: 'cooldown_minutes', label: 'Cooldown (minutes)', range: '0 – 1,440 minutes', min: 0, max: 1440,
      what: 'A pause after each new setup before the EA may open the next one. This sets the trade cadence. 0.1 minutes is 6 seconds.',
      raise: 'Slower trading and fewer trades, useful in choppy or news-driven markets.',
      lower: 'Faster trading. At 0 there is no pause.',
      start: '0.5–1 minute, then shorten it once you are comfortable.' },
    { key: 'max_loss_per_setup', label: 'Max loss per setup (USD, 0 = no limit)', range: '0 – 100,000,000', min: 0, max: 100000000,
      what: 'Closes the whole setup when its open orders together lose this much (account currency).',
      start: 'About 1–2% of your balance.' },
    { key: 'rest_after_setups', label: 'Rest after every (setups)', range: '0 – 1,000, 0 = never', int: true, min: 0, max: 1000,
      what: 'A longer pause after this many setups.', start: '0, or 3 with a 30 minute rest.' },
    { key: 'rest_minutes', label: 'Rest length (minutes)', range: '0 – 1,440 minutes', int: true, min: 0, max: 1440,
      what: 'How long the rest lasts. Open setups keep being managed.' },
    { key: 'confirm_pips', label: 'Confirm move before entry (pips)', range: '0 – 2,000 pips', min: 0, max: 2000,
      what: 'After a signal, wait until price moves this far in the signal direction before entering. 0 = enter at once.' },
    { key: 'max_spread_pips', label: 'Max spread (pips)', range: '0 – 2,000 pips', min: 0, max: 2000,
      what: 'No new setup on a market while its spread is wider than this.',
      start: '3–5 on standard accounts, 1–2 on raw or zero spread accounts (gold).' },
    { key: 'daily_loss_limit', label: 'Daily loss limit (USD, 0 = off)', range: '0 – 100,000,000', min: 0, max: 100000000,
      what: 'Stops new setups for the rest of the day after this loss (account currency).', start: 'About 3% of your balance.' },
  ], toggles: [
    { after: 'tp_step_pips', t: { key: 'protective_stop', label: 'Protective stop',
      what: 'After each take profit, the stop on the remaining orders moves up to protect the gain.',
      on: 'First to break-even, then to the previous take profit level. It only ever tightens.',
      off: 'The stop stays where it was set at entry.',
      start: 'On, when Orders per setup is 2 or more.' } },
  ]},
];

export const ALL_FIELDS = SECTIONS.flatMap((s) => s.fields);
// values shown when the database has not been upgraded yet (so Save does not fail on an empty field)
export const FIELD_DEFAULTS: Record<string, number> = {
  tight_entry_pips: 0, lock_trigger_pips: 10, lock_pips: 1, guard_window: 5, guard_max_losses: 1, guard_pause_minutes: 60,
  er_min: 0, er_period: 20, atr_period: 14, atr_sl_mult: 1.5, atr_tp_mult: 1.0, basket_profit: 5,
  scan_min_score: 0, scan_max_age_min: 120, pause_after_exit_min: 0,
};

// Max setups x Orders per setup (or just Max setups with Group splits off), limited by the ticket cap
export function capacity(maxSetups: number, split: number, group: boolean, cap: number) {
  const base = group ? maxSetups * split : maxSetups;
  return cap > 0 ? Math.min(base, cap) : base;
}
