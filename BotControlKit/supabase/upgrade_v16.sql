-- Upgrade to v1.60 (execution mode and outcome control). Supabase > SQL Editor > Run. Safe to run more than once.
-- Run upgrade_v14.sql first if you have not.

alter table settings add column if not exists exec_mode int not null default 0;
alter table settings add column if not exists outcome_mode int not null default 0;
alter table settings add column if not exists tight_entry_pips numeric not null default 0;
alter table settings add column if not exists lock_trigger_pips numeric not null default 10;
alter table settings add column if not exists lock_pips numeric not null default 1;
alter table settings add column if not exists guard_window int not null default 5;
alter table settings add column if not exists guard_max_losses int not null default 1;
alter table settings add column if not exists guard_pause_minutes int not null default 60;
alter table settings drop constraint if exists settings_v16_check;
alter table settings add constraint settings_v16_check check (
  exec_mode between 0 and 4 and outcome_mode between 0 and 2 and tight_entry_pips between 0 and 100
  and guard_window between 2 and 50 and guard_max_losses between 0 and 49 and guard_pause_minutes between 1 and 1440);

alter table bot_state add column if not exists guard_until timestamptz;
alter table bot_state add column if not exists recent_wins int not null default 0;
alter table bot_state add column if not exists recent_losses int not null default 0;

create or replace function public.ea_sync(p_token text, p_state jsonb, p_positions jsonb, p_history jsonb)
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
