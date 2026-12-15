# AI TRADE Control Center - kit

Phone app + Supabase backend + MT5 bridge EA, so you can monitor and control an MT5 scalper from your Android phone.

    Phone app  <->  Supabase (Postgres)  <->  MT5 EA on your Windows laptop (WebRequest every 5s)

**Windows laptop + Android phone quick start:** 1) Supabase (step 1), 2) build the APK with GitHub (Option A, browser only) or `setup-windows.bat` (Option B), 3) install MT5 on the laptop and attach `mt5/ScalperBridge.mq5` (step 3). The full illustrated guide is `Bot Control Setup Guide.pdf`.

## 1. Backend (10 min)
1. Create a free project at supabase.com.
2. SQL Editor > paste `supabase/schema.sql` > Run.
3. Authentication > Users > Add user (your email + password, tick "auto confirm"). A bot row is created automatically.
4. Project Settings > API: copy the Project URL and the anon (public) key.

## 2. Phone app (build the APK)

### Option A - GitHub, no software on your PC (easiest)
1. Create a free GitHub account, make a new **private** repository and upload everything in this folder (including the hidden `.github` folder). On the web: "Add file > Upload files", drag the folder contents in.
2. Repo > **Settings > Secrets and variables > Actions > New repository secret**, add:
   - `SUPABASE_URL` = your Project URL
   - `SUPABASE_ANON_KEY` = your anon key
   - `PACKAGE_ID` (optional) = e.g. `com.yourname.botcontrol`
3. **Actions** tab > **Build APK** > **Run workflow**. It takes about 15-25 minutes.
4. Open the finished run, download **AI-TRADE-Control-Center-apk** under Artifacts, unzip it, copy `AI-TRADE-Control-Center.apk` to your phone and install it (allow "install unknown apps" when Android asks).
5. Sign in, open Settings and copy the Device token.

The APK is signed with a test key, which is fine for personal use. To update the app later, uninstall the old one first if Android refuses the update.

### Option B - build from your Windows laptop (Expo EAS)
Needs Node.js 20 LTS or newer (nodejs.org) and a free Expo account (expo.dev).
1. Double-click `setup-windows.bat`. It asks for your Supabase URL, anon key and package id, then creates the `botcontrol` folder (a few minutes).
2. In the same window (or a new PowerShell window): `cd botcontrol`, then `npx eas-cli login`, then `npx eas-cli build -p android --profile preview`.
3. EAS builds in the cloud and prints a link to the .apk. Open it on your phone, install, sign in and copy the Device token from Settings.

(Mac/Linux: `./setup.sh` does the same. To test before building: `npx expo start` and open it in Expo Go.)

## 3. MT5 EA
1. Copy `mt5/ScalperBridge.mq5` into `MQL5/Experts`, compile in MetaEditor.
2. MT5 > Tools > Options > Expert Advisors > tick "Allow WebRequest for listed URL" and add your Supabase URL.
3. Attach to an XAUUSD chart (e.g. XAUUSDc on Exness cent) and fill in SupabaseUrl, AnonKey, DeviceToken. Enable Algo Trading.
4. In the app, tap Start EA. The EA only trades while "Start" is on.

MT5 must stay running on the laptop for the bot to trade and for the app to show "online": plugged in, sleep set to Never when plugged in, lid close set to Do nothing. See the guide's "Keep the Windows laptop running".

## Notes
- All distances (take profit, stop loss, confirm move, ladder, spread) are in **pips**. On gold 1 pip = 0.10, so 100 pips = 10.00. The EA detects the pip size per symbol (gold 0.10, silver 0.01, 5/3-digit FX 10 points, else 1 point); set the PipSize input to override.
- The strategy (EMA 8/21 cross on M1 with RSI filter, spread filter, daily loss limit) is a simple starting point, not a proven edge. Backtest, then run on demo before real money.
- "Close all" is delivered on the next sync (about 5s); the EA closes only trades with its magic number.
- The device token gives control of your bot's data; keep it private.

## Brokers and account types
- Works with **any MetaTrader 5 broker** (Exness, IC Markets, Pepperstone, XM, FBS, Deriv MT5, prop-firm MT5 accounts...), demo or live. It does not run on MetaTrader 4.
- **Hedging accounts** (most retail MT5 accounts): full setups with several positions.
- **Netting accounts** (one position per symbol): the EA detects this and automatically uses 1 position per setup and 1 setup at a time, and it waits while any other position is open on that symbol.
- Any symbol works (gold, FX, indices). Settings are in pips, but a pip is worth very different amounts on gold and EURUSD, so retune per symbol and backtest.

### Exness notes
- Works on **Standard, Standard Cent, Raw Spread, Zero and Pro**, on demo or live. The EA trades the chart symbol it is attached to, so the broker's suffix does not matter (XAUUSD, XAUUSDm, XAUUSDc, XAUUSDz...).
- The EA reads the account mode (DEMO / LIVE), currency, login, leverage and server from MT5 and shows them in the app. Starting the EA on a LIVE account asks you to confirm.
- Each MT5 account is one "account" in the app with its own device token and its own settings. Add more in Settings > Add another account. To run demo and live at the same time, use two MT5 terminals, one per login.
- Pips are the same on 2-digit and 3-digit gold prices (1 pip = 0.10), so the same numbers work on every Exness gold symbol.
- Cent accounts report in US cents (currency USC). Raw Spread, Zero and Pro charge commission, which is included in the P/L figures.
- Pro, Zero and Raw accounts often need a higher minimum balance and have much tighter spreads, so check the Max spread setting.

## Settings (same as the Scalper EA app)

| Setting | What it does |
|---|---|
| Base balance (USD) | Starting balance the bot works from. The lot scales with balance ÷ base balance (1000 base, 1500 balance = 1.5 × base lot). 0 = fixed lot. |
| Lot size per position (Base lot) | Lot for each position. |
| Take profit (pips) | Take profit distance of the first position. On gold, 100 pips = 10.00. |
| Stop loss (pips) | One stop loss shared by every position in the setup. |
| Confirm move before entry (pips) | After a signal the EA waits for price to move this far in the signal direction before entering. 0 = enter at once. The wait expires after ConfirmBars bars (EA input, default 5). |
| Split per setup | Number of positions opened together in one setup (1-10). |
| Take profit ladder (pips) | Each position has its own take profit, this much further than the one before: TP 20 + ladder 10, split 3 = 20 / 30 / 40 pips. |
| Protective stop | After each take profit, the stop on the remaining positions moves up: 1st TP -> break-even, 2nd TP -> 1st TP level, and so on. It only tightens. Only take-profit hits count (they close in ladder order); a leg you close by hand further up the ladder does not move the stop. |
| Max loss per setup (USD, 0 = no limit) | Closes the whole setup when its open positions' floating loss reaches this amount. |
| Rest after every (setups) + Rest length | After every N setups opened, no new setup for the set minutes. Open setups keep being managed. The counter is saved in MT5 and survives restarts. |
| Max open setups | Limit on setups open at once (needs a hedging account; netting = 1). |
| Ticket cap (max open positions) | Never more than this many positions open in total. 0 = no cap. |
| Max spread (pips), Daily loss limit | Safety filters for new setups. |

- Setups are tracked by the position comment, with a backup record in MT5 global variables in case your broker rewrites comments.
- Protective levels use the current TP settings, so avoid changing the ladder while a setup is open.

## Upgrading an existing install
- From v1.0: run `supabase/upgrade_setups.sql`, then `supabase/upgrade_v12.sql`.
- From v1.10/v1.11: run `supabase/upgrade_v12.sql`. Old values are converted to pips (gold scale: 100 old units = 1 pip). Check your numbers in Settings afterwards.
- From v1.72: run `supabase/upgrade_v20.sql`.
- From v1.71: run `supabase/upgrade_v19.sql`, then `upgrade_v20.sql`.
- From v1.70: run `supabase/upgrade_v18.sql`, then `upgrade_v19.sql`.
- From v1.60: run `supabase/upgrade_v17.sql`, then `upgrade_v18.sql`.
- From v1.50 or older: run `supabase/upgrade_v14.sql` (if skipped), `upgrade_v16.sql`, `grants_fix.sql`, then `upgrade_v17.sql`.
- Then recompile the EA and rebuild the app.

## AI market analyzer (Markets tab) - setup
1. Run `supabase/upgrade_v14.sql` in the Supabase SQL Editor.
2. Recompile and re-attach the EA (v1.40). It scans your Market Watch every 30 minutes (input ScanMinutes) or when you tap **Scan now**.
3. For **Get AI insights** (optional), create the Edge Function in the Supabase dashboard:
   - **Edge Functions > Deploy a new function > Via editor**, name it exactly `market-insights`.
   - Paste the whole of `supabase/functions/market-insights/index.ts` and click **Deploy**. Keep "Verify JWT" on.
   - **Edge Functions > Secrets > Add**: `ANTHROPIC_API_KEY` = your key from console.anthropic.com (billed by Anthropic per use).
     Optional: `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`; `claude-haiku-5-5` is cheaper).
   - (CLI alternative: `npx supabase functions deploy market-insights` and `npx supabase secrets set ANTHROPIC_API_KEY=...`.)
4. In the app: Markets tab > Scan now, wait about a minute, then Get AI insights.

What the score means: backtest result 50 + cost (spread vs 5-minute ATR) 25 + trend efficiency 15 + signals per day 10.
The backtest replays this exact entry rule on about the last day of M1 bars (input ScanBars) with your TP/SL, stop counted first if both are hit
in one bar, spread deducted. It ranks recent suitability; it is not a forecast. AI suggestions are never applied automatically.

## Changes in v1.73 (four strategies, trading hours)
- **Quick Start** has four new buttons: **Asian breakout** and **NY open momentum** (both passed the backtest on both halves of the gold data), plus **Tick Scalper** and **Gold HFT** under an *Experimental, lost in testing, demo only* label.
- New execution modes 5–8 in the EA: each sets its own stop loss and take profit from the market (range or ATR), with real stops at the broker and a time exit.
- **HFT Wave (seconds)**, experimental and untested: follows a 3-pip tick wave within 2 s, closes after 3 s (millisecond hold check). Use a VPS and EngineMs 100.
- **Direction** for every strategy (Both, Buy only, Sell only, Auto candle match) and **Outcome control** (Profit lock, Ratio guard) shown in the Simple view.
- **New design: Glass Aurora** (default) with four looks in Settings → Appearance: Glass Aurora, Obsidian Gold, Terminal Pro, Swiss Light. Frosted cards, soft background lights, glowing trade-cycle steps, filled active tab.
- **Web app for iPhone**: workflow `Build Web App` publishes the app on GitHub Pages; open it in Safari → Share → Add to Home Screen. One-time: Settings → Pages → Source: GitHub Actions.
- **Trading hours** (Advanced → 04 Strategies): new setups only between two server-time hours. The Tested gold setup now fills in 07–20.
- EA v1.73, `supabase/upgrade_v20.sql`. Markets moved to section 05.

## Changes in v1.72 (trade cycle, Futuristic AI design)
- **Trade cycle** scan → analyze → enter → protect → exit → pause → repeat, shown live per market on Home (Trade cycle card) with the reason for the current step.
- **Scan gate** (Settings → 00 Execution, 0 = off): only trade a market whose latest scan scored at least the minimum and is recent; the EA requests a fresh scan when needed.
- **Pause after exit** (0 = off): wait N minutes after a position on a market closes before the next entry there.
- **Simple settings** (default): one Simple/Advanced switch. Simple shows a Quick start (Tested gold setup or Plain fixed pips) and six essentials; Advanced shows everything as before.
- **Futuristic AI** colour mode (default): dark violet gradient background, glowing cyan accents. Dark, Light and Gold remain in Settings → Appearance.
- EA v1.72, `supabase/upgrade_v19.sql`. App files changed: `app/App.tsx` and `app/src/` (Analyzer, Dashboard, SettingsScreen, settingsSpec, theme, useBot).

## Changes in v1.71 (close all in profit when full)
- Settings → 02 Limits: **Close all in profit when full** (switch) and **profit target (USD)**. Once every slot (Max setups × Orders per setup, or the ticket cap) is filled, the EA closes all positions together as soon as their combined profit reaches the target. Each position keeps its own stop loss; this only closes early in profit.
- EA v1.71, `supabase/upgrade_v18.sql`.

## Changes in v1.70 (trend filter, adaptive ATR stops)
- **Trend efficiency filter** (Settings → 00 Execution → Trend efficiency filter, 0 = off): skips a signal when the last N M1 bars were choppy (net move ÷ total path below the threshold). Combined with the EMA 8/21 cross and RSI confirmation to cut false crossovers. Not applied in Random mode.
- **ATR volatility**: the EA measures the average 5-minute range (ATR) of each market. The Home screen shows spread · ATR · trend efficiency per market.
- **Adaptive stop loss and take profit** (Stop loss and take profit → Adaptive (ATR)): SL = ATR × multiplier, first TP = ATR × multiplier, the ladder keeps its proportion, and the protective stop follows each setup's own ladder. These are real broker-side stops (not virtual), so trades stay protected when the PC is offline.
- **Comparison**: every market scan backtests fixed-pip stops and ATR stops side by side, and shows how many signals the trend filter removed (Markets tab → "Stops compared").
- EA v1.70, `supabase/upgrade_v17.sql`. New installs: `schema.sql` already includes it.

## Changes in v1.60 (execution mode, outcome control)
- New Settings section **00 Execution**.
- **Bot execution mode**: Strategy signal (both sides, default) · Buy only · Sell only · Both sides random · Auto candle match (green bar buy, red bar sell).
- **Tight entry**: optional limit order N pips better than price (buy limit below the bid, sell limit above the ask); cancelled if not filled within 5 bars (input ConfirmBars) or when the EA is stopped.
- **Outcome control**: Standard · **Profit lock** (stop moves to entry + Locked profit once a setup is Profit lock trigger pips ahead) · **Ratio guard** (pause new setups when more than X of the last N finished setups lost; default more than 1 in 5, 60 minutes).
- Dashboard shows the active mode, the last N setups as W:L, and any ratio guard pause.
- Honest limits: no setting can make every trade win or force a fixed win/loss ratio. Random mode has no edge. The market analyzer still scores the EMA/RSI strategy, not random or candle mode.
- EA v1.60, `supabase/upgrade_v16.sql`.

## Changes in v1.50 (premium redesign, one-hand control)
- **Control dock** at the bottom of every tab (except Settings), in thumb reach: big Start / Stop with vibration, and Close all (still asks to confirm).
  Start / Stop moved out of the header.
- **Home:** gradient equity card with an equity chart from your closed trades, floating and today's P/L, and tiles for today's win rate,
  open positions vs capacity, and markets.
- Icon tab bar, glass-style cards, gradient logo and buttons, pull down to refresh on Home, Positions and History.
  Dark, Light and Gold restyled. Account chips only show when you have more than one account.
- New libraries (installed by the setup scripts and the GitHub build): expo-linear-gradient, react-native-svg, expo-haptics, @expo/vector-icons.
- Previews: `App previews/New design - *.png`.

## Changes in v1.41 (new name)
- The app is now called **AI TRADE Control Center** (phone app name, header, sign-in screen, logo "AI", APK file name).
  The Android package id is unchanged, so it installs as an update over the old app if it was built the same way.

## Changes in v1.40 (AI market analyzer, trade statistics)
- New **Markets** tab: ranked markets with score, spread, ATR, cost, trend, signals/day and backtest (trades, wins/losses, win %, average pips);
  contract-type summary (Forex, Metals, Indices, Crypto, Energies, Stocks); filter by type; **Add to markets** in one tap; AI insights by Claude.
- **History** tab: performance for Today / 7 days / 30 days / All - trades, wins, losses, win %, net, average win and loss, profit factor,
  best and worst trade, streaks, and a breakdown by market. Each trade is marked WIN or LOSS.
- **Dashboard**: today's trades with wins / losses and win %, plus all recorded trades.
- EA v1.40: market scanner; sends up to 300 closed trades from the last 30 days (inputs HistoryDays, HistoryMax) so statistics fill in.

## Changes in v1.30 (multi-market, cooldown, group splits, capacity)
- **Markets:** pick several symbols in Settings > 04 Instruments (from your MT5 Market Watch, sent by the EA about once a minute). One EA on one chart trades all of them; none selected = the chart's symbol. Pip size is set per symbol. Max setups and the cooldown apply across all markets together.
- **Cooldown (0-1,440 min, 0.1 = 6 s):** pause after each new setup before the next one.
- **Group splits:** on = a split pack counts as one setup toward Max setups; off = every order counts.
- **Capacity:** Max setups x Orders per setup (or Max setups with Group splits off), limited by the ticket cap. Shown live in Settings and as "Open positions x / y" on the Dashboard, with each market's spread.
- **Ranges** on every setting (base lot 0.01-1,000, max setups 1-24, TP/SL 1-2,000 pips, ...) and "Raise it / Lower it / Start with" help under each setting.
- EA v1.30: one engine checks all markets every 250 ms (input EngineMs); fixed: the saved rest counter was deleted at every EA restart.
- Upgrade: run `supabase/upgrade_v13.sql`, recompile the EA, rebuild the APK.

## Changes in v1.23 (delete account, EA safety)
- App: Settings > Delete this account (with a confirmation that warns about open positions and a running EA). The only account cannot be deleted; add another first.
- EA v1.21: stops opening new trades if its device token is rejected (e.g. the account was deleted in the app), and opens no new setups while the server cannot be reached for MaxOfflineSec (default 60 s). Open setups keep being managed. Recompile the EA.

## Changes in v1.22 (one-tap Start / Stop)
- Start EA / Stop EA work with one tap, no pop-up: a large button on the Dashboard and a compact Start/Stop button in the header on every tab. The button flips at once and shows "Starting… / Stopping…" until the EA confirms on its next sync (about 5 s).
- Optional safety switch: Settings > Controls > "Ask before starting on a LIVE account" (off by default).
- `App previews/Settings page - all three modes.png` shows the full Settings page.

## Changes in v1.21 (app design)
- Three colour modes: **Dark** (default), **Light** and **Gold**. Switch in Settings > Appearance (or on the sign-in screen); the choice is saved on the phone. See the `App previews` folder.
- New look: header with logo and DEMO/LIVE badge, account chips, pill tab bar, equity hero card, account info grid, BUY/SELL badges, win rate on History.

## Changes in v1.20
- All Scalper EA settings: Base balance, Confirm move before entry, settings in pips, Ticket cap, labels and order as in the original app.
- Protective stop counts only take-profit hits; rest counter survives restarts; setups survive brokers that rewrite comments.
- Dashboard shows spread in pips and growth vs base balance.

## Changes in v1.11
- EA: netting accounts supported (falls back to 1 position per setup); removed the MQL4-only `#property strict`.
- App: proper safe-area handling on Android (content no longer slides under the status bar on new Expo versions); a Sign out button on the error screen; broker-neutral labels.
- Build: GitHub Actions workflow builds the APK with no local installs; `setup.sh` accepts PACKAGE_ID / APP_NAME / SUPABASE_URL / SUPABASE_ANON_KEY and runs without prompts.
