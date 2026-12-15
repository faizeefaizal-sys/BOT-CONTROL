-- Fix for "permission denied for table bots" (and other tables) in the app.
-- Newer Supabase projects do not give the app's signed-in role access to tables created in the SQL Editor.
-- This grants it. Row level security still applies: each user sees and changes only their own rows.
-- Supabase > SQL Editor > New query > paste > Run. Safe to run more than once.

grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on table
  public.bots, public.bot_state, public.settings, public.positions,
  public.history, public.commands, public.market_scan, public.ai_insights
to authenticated;

grant usage, select on all sequences in schema public to authenticated;

grant execute on function public.ea_sync(text,jsonb,jsonb,jsonb) to anon, authenticated;

-- tell the API to reload its view of permissions
notify pgrst, 'reload schema';
