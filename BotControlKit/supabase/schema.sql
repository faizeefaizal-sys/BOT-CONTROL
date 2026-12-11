-- AI TRADE Control Center backend. Paste this whole file into Supabase > SQL Editor > Run.

create table public.bots (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name         text not null default 'My account',   -- e.g. 'Exness Demo Cent', 'Exness Live Pro'
  device_token text not null unique
               default replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-',''),
  running      boolean not null default false,   -- desired state, set from the phone
  created_at   timestamptz not null default now()
);

create table public.bot_state (
  bot_id      uuid primary key references public.bots(id) on delete cascade,
  last_seen   timestamptz,
  ea_running  boolean not null default false,
  symbol      text,
  balance     numeric, equity numeric, free_margin numeric,
  floating_pl numeric, day_pl numeric, spread numeric,
  account_mode text,      -- demo / live / contest (read from MT5)
  currency    text,       -- USD, USC (cent), EUR ...
  login       text, leverage int, server text,
  open_setups int not null default 0,
  rest_until  timestamptz,                 -- set while the EA rests between setups
  cooldown_until timestamptz,              -- no new setup before this time (cooldown)
  open_positions int not null default 0,
  watchlist   jsonb,                       -- symbols in the MT5 Market Watch (to pick markets in the app)
  active_markets jsonb,                    -- markets the EA is trading now: [{symbol, spread, ok}]
  guard_until timestamptz,                 -- ratio guard: no new setups before this time
  recent_wins int not null default 0,      -- last N finished setups (N = guard_window)
  recent_losses int not null default 0,
  updated_at  timestamptz not null default now()
);

create table public.settings (
  bot_id             uuid primary key references public.bots(id) on delete cascade,
  base_balance       numeric not null default 0,      -- starting balance the bot works from; lot scales with balance/base (0 = fixed lot)
  lot                numeric not null default 0.01,   -- lot size per position (base lot)
  tp_pips            numeric not null default 20,     -- take profit of the 1st position (gold: 100 pips = 10.00)
  sl_pips            numeric not null default 40,     -- one stop loss shared by the whole setup
  confirm_pips       numeric not null default 0,      -- price must move this far in the signal direction before entry (0 = enter at once)
  split              int     not null default 3 check (split between 1 and 10),  -- positions per setup
  tp_step_pips       numeric not null default 10,     -- take profit ladder: each next position's TP is this much further
  protective_stop    boolean not null default true,   -- move stop up after each take profit
  max_loss_per_setup numeric not null default 0,      -- USD (account currency), 0 = no limit
  rest_after_setups  int     not null default 0,      -- rest after every N setups, 0 = no rest
  rest_minutes       int     not null default 30,
  max_setups         int     not null default 1,      -- setups open at the same time
  max_positions      int     not null default 0,      -- ticket cap: max open positions in total, 0 = no cap
  max_spread_pips    numeric not null default 4,      -- no new setups above this spread
  daily_loss_limit   numeric not null default 0,      -- account currency, 0 = off
  cooldown_minutes   numeric not null default 0 check (cooldown_minutes between 0 and 1440),  -- pause before each new setup (0.1 = 6 s)
  group_splits       boolean not null default true,   -- on: a split pack counts as 1 toward max_setups; off: every order counts
  markets            jsonb   not null default '[]'::jsonb,  -- symbols to trade, e.g. ["XAUUSD","EURUSD"]; [] = the chart's symbol
  exec_mode          int     not null default 0 check (exec_mode between 0 and 4),       -- 0 strategy signal, 1 buy only, 2 sell only, 3 random side, 4 candle match
  outcome_mode       int     not null default 0 check (outcome_mode between 0 and 2),    -- 0 standard, 1 profit lock, 2 ratio guard
  tight_entry_pips   numeric not null default 0 check (tight_entry_pips between 0 and 100), -- 0 = market order; >0 = limit order this many pips better than price
  lock_trigger_pips  numeric not null default 10,     -- profit lock: trade must be this far in profit ...
  lock_pips          numeric not null default 1,      -- ... then the stop moves to entry + this
  guard_window       int     not null default 5 check (guard_window between 2 and 50),   -- ratio guard: look at the last N finished setups
  guard_max_losses   int     not null default 1 check (guard_max_losses between 0 and 49), -- losses allowed in that window
  guard_pause_minutes int    not null default 60 check (guard_pause_minutes between 1 and 1440),
  updated_at         timestamptz not null default now()
);

create table public.positions (
  bot_id uuid references public.bots(id) on delete cascade,
  ticket bigint, symbol text, type text, volume numeric,
  open_price numeric, sl numeric, tp numeric, profit numeric, open_time timestamptz,
  setup text,            -- 'SB<id>_<leg>/<legs>'
  primary key (bot_id, ticket)
);

create table public.history (
  bot_id uuid references public.bots(id) on delete cascade,
  ticket bigint, symbol text, type text, volume numeric,
  close_price numeric, profit numeric, close_time timestamptz,
  primary key (bot_id, ticket)
);

create table public.commands (
  id         bigint generated always as identity primary key,
  bot_id     uuid not null references public.bots(id) on delete cascade,
  cmd        text not null check (cmd in ('close_all','scan')),
  status     text not null default 'pending',
  created_at timestamptz not null default now()
);

-- AI market analyzer: one row per scanned symbol (written by the EA), and the last AI insight per account
create table public.market_scan (
  bot_id          uuid not null references public.bots(id) on delete cascade,
  symbol          text not null,
  category        text,          -- contract type: Forex, Metals, Indices, Crypto, Energies, Stocks, CFD, Futures
  contract_size   numeric,
  spread_pips     numeric,
  atr_pips        numeric,       -- average 5-minute range
  cost_ratio      numeric,       -- spread / ATR (lower is better for scalping)
  efficiency      numeric,       -- trend efficiency 0..1 (higher = cleaner moves)
  signals_day     numeric,       -- strategy signals per day
  trades          int,           -- backtest trades on recent M1 bars with your TP/SL
  wins            int,
  losses          int,
  win_rate        numeric,
  expectancy_pips numeric,       -- average result per trade after spread
  score           numeric,       -- 0..100
  open_now        boolean,
  bars            int,
  scanned_at      timestamptz not null default now(),
  primary key (bot_id, symbol)
);
create table public.ai_insights (
  bot_id     uuid primary key references public.bots(id) on delete cascade,
  model      text,
  content    jsonb,
  created_at timestamptz not null default now()
);

-- every new user automatically gets one bot + settings + state row
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into bots(owner_id, name) values (new.id, 'My first account');
  return new;
end $$;

-- every bot (= one MT5 account) gets its own settings + state rows
create function public.handle_new_bot() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into settings(bot_id) values (new.id);
  insert into bot_state(bot_id) values (new.id);
  return new;
end $$;

create trigger on_bot_created
after insert on public.bots for each row execute function public.handle_new_bot();

create trigger on_auth_user_created
after insert on auth.users for each row execute function public.handle_new_user();

-- Row level security: the phone user only sees their own bot
alter table bots       enable row level security;
alter table bot_state  enable row level security;
alter table settings   enable row level security;
alter table positions  enable row level security;
alter table history    enable row level security;
alter table commands   enable row level security;
alter table market_scan enable row level security;
alter table ai_insights enable row level security;

create policy bots_sel on bots for select using (owner_id = auth.uid());
create policy bots_ins on bots for insert with check (owner_id = auth.uid());
create policy bots_del on bots for delete using (owner_id = auth.uid());
create policy bots_upd on bots for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy state_sel on bot_state for select using (bot_id in (select id from bots where owner_id = auth.uid()));
create policy pos_sel   on positions for select using (bot_id in (select id from bots where owner_id = auth.uid()));
create policy hist_sel  on history   for select using (bot_id in (select id from bots where owner_id = auth.uid()));
create policy set_sel   on settings  for select using (bot_id in (select id from bots where owner_id = auth.uid()));
create policy set_upd   on settings  for update using (bot_id in (select id from bots where owner_id = auth.uid()))
                                              with check (bot_id in (select id from bots where owner_id = auth.uid()));
create policy cmd_sel   on commands  for select using (bot_id in (select id from bots where owner_id = auth.uid()));
create policy cmd_ins   on commands  for insert with check (bot_id in (select id from bots where owner_id = auth.uid()));
create policy scan_sel  on market_scan for select using (bot_id in (select id from bots where owner_id = auth.uid()));
create policy ai_sel    on ai_insights for select using (bot_id in (select id from bots where owner_id = auth.uid()));
create policy ai_ins    on ai_insights for insert with check (bot_id in (select id from bots where owner_id = auth.uid()));
create policy ai_upd    on ai_insights for update using (bot_id in (select id from bots where owner_id = auth.uid())) with check (bot_id in (select id from bots where owner_id = auth.uid()));

-- The MT5 EA calls this one function every few seconds, authenticated by the device token.
create function public.ea_sync(p_token text, p_state jsonb, p_positions jsonb, p_history jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b bots%rowtype; s settings%rowtype; want_close boolean; want_scan boolean;
begin
  select * into b from bots where device_token = p_token;
  if not found then raise exception 'invalid token'; end if;

  update bot_state set
    last_seen   = now(),
    ea_running  = coalesce((p_state->>'ea_running')::boolean, false),
    symbol      = p_state->>'symbol',
    balance     = (p_state->>'balance')::numeric,
    equity      = (p_state->>'equity')::numeric,
    free_margin = (p_state->>'free_margin')::numeric,
    floating_pl = (p_state->>'floating_pl')::numeric,
    day_pl      = (p_state->>'day_pl')::numeric,
    spread      = (p_state->>'spread')::numeric,
    account_mode= p_state->>'account_mode',
    currency    = p_state->>'currency',
    login       = p_state->>'login',
    leverage    = (p_state->>'leverage')::int,
    server      = p_state->>'server',
    open_setups = coalesce((p_state->>'open_setups')::int, 0),
    rest_until  = case when coalesce((p_state->>'rest_until')::bigint, 0) > 0 then to_timestamp((p_state->>'rest_until')::bigint) else null end,
    cooldown_until = case when coalesce((p_state->>'cooldown_until')::bigint, 0) > 0 then to_timestamp((p_state->>'cooldown_until')::bigint) else null end,
    open_positions = coalesce((p_state->>'open_positions')::int, 0),
    watchlist   = coalesce(p_state->'watchlist', watchlist),
    active_markets = coalesce(p_state->'active_markets', active_markets),
    guard_until = case when coalesce((p_state->>'guard_until')::bigint, 0) > 0 then to_timestamp((p_state->>'guard_until')::bigint) else null end,
    recent_wins = coalesce((p_state->>'recent_wins')::int, 0),
    recent_losses = coalesce((p_state->>'recent_losses')::int, 0),
    updated_at  = now()
  where bot_id = b.id;

  delete from positions where bot_id = b.id;
  insert into positions(bot_id,ticket,symbol,type,volume,open_price,sl,tp,profit,open_time,setup)
  select b.id,(x->>'ticket')::bigint,x->>'symbol',x->>'type',(x->>'volume')::numeric,
         (x->>'open_price')::numeric,(x->>'sl')::numeric,(x->>'tp')::numeric,
         (x->>'profit')::numeric,to_timestamp((x->>'open_time')::bigint),x->>'setup'
  from jsonb_array_elements(coalesce(p_positions,'[]'::jsonb)) x;

  insert into history(bot_id,ticket,symbol,type,volume,close_price,profit,close_time)
  select b.id,(x->>'ticket')::bigint,x->>'symbol',x->>'type',(x->>'volume')::numeric,
         (x->>'close_price')::numeric,(x->>'profit')::numeric,to_timestamp((x->>'close_time')::bigint)
  from jsonb_array_elements(coalesce(p_history,'[]'::jsonb)) x
  on conflict do nothing;

  if p_state ? 'scan' then
    delete from market_scan where bot_id = b.id;
    insert into market_scan(bot_id,symbol,category,contract_size,spread_pips,atr_pips,cost_ratio,efficiency,signals_day,
                            trades,wins,losses,win_rate,expectancy_pips,score,open_now,bars,scanned_at)
    select b.id, x->>'symbol', x->>'category', (x->>'contract_size')::numeric, (x->>'spread_pips')::numeric,
           (x->>'atr_pips')::numeric, (x->>'cost_ratio')::numeric, (x->>'efficiency')::numeric, (x->>'signals_day')::numeric,
           (x->>'trades')::int, (x->>'wins')::int, (x->>'losses')::int, (x->>'win_rate')::numeric,
           (x->>'expectancy_pips')::numeric, (x->>'score')::numeric, (x->>'open_now')::boolean, (x->>'bars')::int, now()
    from jsonb_array_elements(p_state->'scan') x
    on conflict (bot_id, symbol) do nothing;
  end if;

  select exists(select 1 from commands where bot_id=b.id and status='pending' and cmd='close_all') into want_close;
  select exists(select 1 from commands where bot_id=b.id and status='pending' and cmd='scan') into want_scan;
  update commands set status='done' where bot_id=b.id and status='pending';

  select * into s from settings where bot_id = b.id;
  return jsonb_build_object(
    'running', b.running, 'close_all', want_close, 'scan_now', want_scan,
    'base_balance', s.base_balance, 'lot', s.lot,
    'tp_pips', s.tp_pips, 'sl_pips', s.sl_pips, 'confirm_pips', s.confirm_pips,
    'split', s.split, 'tp_step_pips', s.tp_step_pips, 'protective_stop', s.protective_stop,
    'max_loss_per_setup', s.max_loss_per_setup, 'rest_after_setups', s.rest_after_setups,
    'rest_minutes', s.rest_minutes, 'max_setups', s.max_setups, 'max_positions', s.max_positions,
    'max_spread_pips', s.max_spread_pips, 'daily_loss_limit', s.daily_loss_limit,
    'cooldown_minutes', s.cooldown_minutes, 'group_splits', s.group_splits, 'markets', s.markets,
    'exec_mode', s.exec_mode, 'outcome_mode', s.outcome_mode, 'tight_entry_pips', s.tight_entry_pips,
    'lock_trigger_pips', s.lock_trigger_pips, 'lock_pips', s.lock_pips, 'guard_window', s.guard_window,
    'guard_max_losses', s.guard_max_losses, 'guard_pause_minutes', s.guard_pause_minutes);
end $$;

grant execute on function public.ea_sync(text,jsonb,jsonb,jsonb) to anon, authenticated;
