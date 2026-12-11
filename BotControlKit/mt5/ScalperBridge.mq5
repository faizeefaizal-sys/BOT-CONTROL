//+------------------------------------------------------------------+
//| ScalperBridge.mq5 v1.60 - M1 scalper with "setups", several      |
//| markets and phone remote control (Supabase, see schema.sql).     |
//| TEST ON A DEMO ACCOUNT FIRST. No strategy guarantees profit.     |
//|                                                                  |
//| A SETUP = a group of positions opened together on one signal.    |
//|   - all positions share ONE stop loss                            |
//|   - each position has its own take profit (the TP ladder)        |
//|   - PROTECTIVE STOP: after a take profit hits, the stop of the   |
//|     remaining positions moves up (1st TP: break-even, then to    |
//|     the previous TP level)                                       |
//|   - MAX LOSS PER SETUP closes the whole setup                    |
//|   - REST pauses new setups after every N setups                  |
//|   - COOLDOWN pauses before each new setup (0.1 min = 6 s)        |
//|   - GROUP SPLITS on: a split pack counts as 1 toward max setups; |
//|     off: every order counts                                      |
//|   - MARKETS: trades every symbol chosen in the app (one EA on    |
//|     one chart); none chosen = the chart's symbol                 |
//|   - CONFIRM MOVE waits for price to move N pips before entry     |
//|   - BASE BALANCE scales the lot with balance / base balance      |
//|   - all distances are in PIPS (gold: 100 pips = 10.00)           |
//|   - MARKET SCAN for the app's AI market analyzer: scores every   |
//|     Market Watch symbol for this strategy (spread vs ATR, trend  |
//|     efficiency, signals/day, quick backtest with your TP/SL)     |
//|   - EXECUTION MODE (v1.60): strategy signal, buy only, sell only,|
//|     random side, or candle match (green bar buy, red bar sell)   |
//|   - TIGHT ENTRY: limit order N pips better than price (buy below |
//|     bid / sell above ask), cancelled if not filled in time       |
//|   - OUTCOME CONTROL: Profit lock (stop moves into profit once a  |
//|     trade is N pips up) or Ratio guard (pause when more than X   |
//|     of the last N setups lost). Neither can make every trade win.|
//+------------------------------------------------------------------+
#property version "1.60"
#include <Trade/Trade.mqh>

input string SupabaseUrl = "https://YOURPROJECT.supabase.co"; // also add to Tools>Options>Expert Advisors>Allow WebRequest
input string AnonKey     = "";                                // Supabase anon/public key
input string DeviceToken = "";                                // copy from the app: Settings > Device token
input long   MagicNumber = 7700123;
input ENUM_TIMEFRAMES SignalTF = PERIOD_M1;
input int    FastEMA     = 8;
input int    SlowEMA     = 21;
input int    RSIPeriod   = 14;
input int    SyncSeconds = 5;
input int    HistoryDays = 30;   // closed trades sent to the app (win/loss statistics)
input int    HistoryMax  = 300;  // most closed trades sent per update
input int    Slippage    = 30;
input double PipSize     = 0;    // 0 = auto per symbol (gold 0.10, silver 0.01, 5/3-digit FX 10 points, else 1 point)
input int    ConfirmBars = 5;    // a waiting "confirm move" signal expires after this many SignalTF bars
input int    MaxOfflineSec = 60; // no NEW setups if the server cannot be reached this long (0 = keep trading offline)
input int    EngineMs    = 250;  // how often all markets are checked (milliseconds)
input int    MaxWatchlist = 300; // most Market Watch symbols sent to the app
input int    ScanMinutes = 30;   // market analyzer: rescan every N minutes (0 = only when you tap Scan now)
input int    ScanMaxSymbols = 40;// market analyzer: most symbols scanned (traded markets first, then Market Watch)
input int    ScanBars = 1500;    // market analyzer: M1 bars used for the quick backtest (1500 = about one day)

//--- one entry per traded market -------------------------------------
struct Mkt
{
   string   sym;
   int      hF, hS, hR;        // EMA fast, EMA slow, RSI
   datetime lastBar;
   int      pendDir;           // a signal waiting for its confirm move: +1 buy, -1 sell, 0 none
   double   pendRef;
   datetime pendUntil;
   double   pip;
};
Mkt    g_m[];
string g_marketsApplied = "#";   // the list last applied ("" = chart symbol)
string g_badMarkets = "";        // chosen in the app but not tradable here (comma list)

CTrade trade;
int      g_syncCount = 0;
ulong    g_lastSyncMs = 0;
int      g_setupsOpened = 0;
datetime g_restUntil = 0;
datetime g_lastSetupAt = 0;      // for the cooldown
long     g_idSeq = 0;
bool     g_netting = false;
datetime g_lastSyncOk = 0;
datetime g_lastScan = 0;      // market analyzer (local time)
bool     g_scanReq = false;
string   g_scanJson = "";      // waiting to be sent with the next sync

// settings pushed from the phone (safe defaults until first sync)
bool   g_running = false, g_protect = true, g_groupSplits = true;
double g_baseBal = 0, g_lot = 0.01, g_dailyLoss = 0, g_maxLossSetup = 0, g_cooldownMin = 0;
double g_sl = 40, g_tp = 20, g_tpStep = 10, g_confirm = 0, g_maxSpread = 4;   // pips
int    g_split = 3, g_maxSetups = 1, g_maxPositions = 0, g_restAfter = 0, g_restMin = 30;
// v1.60 execution mode and outcome control
int    g_execMode = 0;        // 0 strategy signal (both sides), 1 buy only, 2 sell only, 3 random side, 4 candle match
int    g_outcome = 0;         // 0 standard, 1 profit lock, 2 ratio guard
double g_tightEntry = 0;      // pips; 0 = market order, >0 = limit order this much better than price
double g_lockTrigger = 10, g_lockPips = 1;
int    g_guardWindow = 5, g_guardMaxLoss = 1, g_guardPauseMin = 60;
datetime g_guardUntil = 0;
int    g_recentW = 0, g_recentL = 0;
ulong  g_lastGuardMs = 0;

//--- symbol helpers ---------------------------------------------------
int    Dg(const string s) { return (int)SymbolInfoInteger(s, SYMBOL_DIGITS); }
double Pt(const string s) { return SymbolInfoDouble(s, SYMBOL_POINT); }
double CalcPip(const string s)
{
   if(PipSize > 0) return PipSize;
   string u = s; StringToUpper(u);
   if(StringFind(u, "XAU") >= 0 || StringFind(u, "GOLD") >= 0)   return 0.1;
   if(StringFind(u, "XAG") >= 0 || StringFind(u, "SILVER") >= 0) return 0.01;
   int d = Dg(s);
   if(d == 3 || d == 5) return Pt(s) * 10;
   return Pt(s);
}
double MinStopDist(const string s)
{
   return (double)MathMax(SymbolInfoInteger(s, SYMBOL_TRADE_STOPS_LEVEL), SymbolInfoInteger(s, SYMBOL_TRADE_FREEZE_LEVEL)) * Pt(s)
          + SymbolInfoInteger(s, SYMBOL_SPREAD) * Pt(s);
}
double SpreadPips(const string s, double pip) { return pip > 0 ? SymbolInfoInteger(s, SYMBOL_SPREAD) * Pt(s) / pip : 0; }

//--- tiny JSON helpers (server returns a flat object) -----------------
string Raw(const string j, const string key)
{
   int p = StringFind(j, "\"" + key + "\":");
   if(p < 0) return "";
   p += StringLen(key) + 3;
   int e = p, n = StringLen(j);
   while(e < n) { ushort c = StringGetCharacter(j, e); if(c == ',' || c == '}') break; e++; }
   return StringSubstr(j, p, e - p);
}
double Num(const string j, const string k, double d) { string r = Raw(j, k); return r == "" ? d : StringToDouble(r); }
bool   Bool(const string j, const string k, bool d)  { string r = Raw(j, k); return r == "" ? d : (r == "true"); }
// "key":["A","B"]  ->  "A,B"   ("#none" if the key is missing)
string RawList(const string j, const string key)
{
   int p = StringFind(j, "\"" + key + "\":[");
   if(p < 0) return "#none";
   p += StringLen(key) + 4;
   int e = StringFind(j, "]", p);
   if(e < 0) return "#none";
   string s = StringSubstr(j, p, e - p);
   StringReplace(s, "\"", "");
   return s;
}
string JsonStr(string s) { StringReplace(s, "\\", "\\\\"); StringReplace(s, "\"", "\\\""); return s; }

//--- markets -----------------------------------------------------------
void ReleaseMarkets()
{
   for(int i = 0; i < ArraySize(g_m); i++)
   {
      if(g_m[i].hF != INVALID_HANDLE) IndicatorRelease(g_m[i].hF);
      if(g_m[i].hS != INVALID_HANDLE) IndicatorRelease(g_m[i].hS);
      if(g_m[i].hR != INVALID_HANDLE) IndicatorRelease(g_m[i].hR);
   }
   ArrayResize(g_m, 0);
}
bool AddMarket(const string sym)
{
   for(int i = 0; i < ArraySize(g_m); i++) if(g_m[i].sym == sym) return true;
   if(!SymbolSelect(sym, true)) return false;
   if(SymbolInfoInteger(sym, SYMBOL_TRADE_MODE) == SYMBOL_TRADE_MODE_DISABLED) return false;
   int hF = iMA(sym, SignalTF, FastEMA, 0, MODE_EMA, PRICE_CLOSE);
   int hS = iMA(sym, SignalTF, SlowEMA, 0, MODE_EMA, PRICE_CLOSE);
   int hR = iRSI(sym, SignalTF, RSIPeriod, PRICE_CLOSE);
   if(hF == INVALID_HANDLE || hS == INVALID_HANDLE || hR == INVALID_HANDLE)
   {
      if(hF != INVALID_HANDLE) IndicatorRelease(hF);
      if(hS != INVALID_HANDLE) IndicatorRelease(hS);
      if(hR != INVALID_HANDLE) IndicatorRelease(hR);
      return false;
   }
   int k = ArraySize(g_m);
   ArrayResize(g_m, k + 1);
   g_m[k].sym = sym; g_m[k].hF = hF; g_m[k].hS = hS; g_m[k].hR = hR;
   g_m[k].lastBar = 0; g_m[k].pendDir = 0; g_m[k].pendRef = 0; g_m[k].pendUntil = 0;
   g_m[k].pip = CalcPip(sym);
   PrintFormat("ScalperBridge: trading %s (pip size %s)", sym, DoubleToString(g_m[k].pip, Dg(sym)));
   return true;
}
void ApplyMarkets(const string list)          // comma list; "" = the chart's symbol
{
   if(list == g_marketsApplied) return;
   g_marketsApplied = list;
   ReleaseMarkets();
   g_badMarkets = "";
   string parts[];
   int n = (list == "") ? 0 : StringSplit(list, ',', parts);
   for(int i = 0; i < n; i++)
   {
      string s = parts[i]; StringTrimLeft(s); StringTrimRight(s);
      if(s == "") continue;
      if(!AddMarket(s))
      {
         g_badMarkets += (g_badMarkets == "" ? "" : ",") + s;
         Print("ScalperBridge: cannot trade ", s, " on this account (not found or trading disabled).");
      }
   }
   if(ArraySize(g_m) == 0) AddMarket(_Symbol);
}

//+------------------------------------------------------------------+
int OnInit()
{
   if(DeviceToken == "" || AnonKey == "") { Alert("ScalperBridge: set AnonKey and DeviceToken"); return INIT_PARAMETERS_INCORRECT; }
   trade.SetExpertMagicNumber(MagicNumber);
   trade.SetDeviationInPoints(Slippage);
   g_netting = (AccountInfoInteger(ACCOUNT_MARGIN_MODE) != ACCOUNT_MARGIN_MODE_RETAIL_HEDGING);
   if(g_netting)
      Print("ScalperBridge: netting account detected - 1 position per setup, and no new setup on a symbol that already has a position.");
   ApplyMarkets("");
   if(ArraySize(g_m) == 0) return INIT_FAILED;
   LoadRest();
   CleanLegRecords();
   MathSrand((uint)(GetTickCount() ^ (uint)TimeLocal()));
   EventSetMillisecondTimer((int)MathMax(50, EngineMs));
   Sync();
   g_lastSyncMs = GetTickCount64();
   return INIT_SUCCEEDED;
}
void OnDeinit(const int reason) { EventKillTimer(); Sync(); ReleaseMarkets(); }
void OnTick() { Engine(); }
void OnTimer()
{
   Engine();
   if(!MQLInfoInteger(MQL_TESTER) && (g_scanReq || (ScanMinutes > 0 && TimeLocal() - g_lastScan >= ScanMinutes * 60)))
   {
      g_scanReq = false;
      g_lastScan = TimeLocal();
      g_scanJson = RunScan();
   }
   if(GetTickCount64() - g_lastSyncMs >= (ulong)MathMax(1, SyncSeconds) * 1000UL)
   {
      g_lastSyncMs = GetTickCount64();
      Sync();
   }
}

//--- setup bookkeeping -----------------------------------------------
// position comment format:  SB<setupId>_<leg>/<legsInSetup>
bool ParseComment(const string c, string &id, int &leg, int &n)
{
   if(StringSubstr(c, 0, 2) != "SB") return false;
   int us = StringFind(c, "_"), sl = StringFind(c, "/");
   if(us < 0 || sl < us) return false;
   id  = StringSubstr(c, 2, us - 2);
   leg = (int)StringToInteger(StringSubstr(c, us + 1, sl - us - 1));
   n   = (int)StringToInteger(StringSubstr(c, sl + 1));
   return true;
}
// backup record per ticket (some brokers rewrite position comments):
// value = setupId * 10000 + leg * 100 + legsInSetup
string GvName(ulong ticket) { return StringFormat("SB_%I64d_%I64u", MagicNumber, ticket); }
void RememberLeg(ulong ticket, const string id, int leg, int n)
{
   GlobalVariableSet(GvName(ticket), (double)StringToInteger(id) * 10000.0 + leg * 100 + n);
}
bool LegInfo(string &id, int &leg, int &n)     // setup info of the currently selected position
{
   if(ParseComment(PositionGetString(POSITION_COMMENT), id, leg, n)) return true;
   string g = GvName((ulong)PositionGetInteger(POSITION_TICKET));
   if(!GlobalVariableCheck(g)) return false;
   double v = GlobalVariableGet(g);
   long sid = (long)MathFloor(v / 10000.0 + 1e-6);
   int rest = (int)MathRound(v - (double)sid * 10000.0);
   id = IntegerToString(sid); leg = rest / 100; n = rest % 100;
   return n > 0;
}
void CleanLegRecords()                        // drop backup records of positions that no longer exist
{
   string pre = StringFormat("SB_%I64d_", MagicNumber);
   for(int i = GlobalVariablesTotal() - 1; i >= 0; i--)
   {
      string g = GlobalVariableName(i);
      if(StringFind(g, pre) != 0) continue;
      string rest = StringSubstr(g, StringLen(pre));
      if(StringFind(rest, "_") >= 0) continue;          // rest/cooldown keys, not tickets
      ulong t = (ulong)StringToInteger(rest);
      if(!PositionSelectByTicket(t)) GlobalVariableDel(g);
   }
}
// rest and cooldown state survive restarts
string RestKey(const string k) { return StringFormat("SB_%I64d_%s_%s", MagicNumber, _Symbol, k); }
void SaveRest()
{
   GlobalVariableSet(RestKey("opened"), g_setupsOpened);
   GlobalVariableSet(RestKey("until"), (double)g_restUntil);
   GlobalVariableSet(RestKey("last"), (double)g_lastSetupAt);
}
void LoadRest()
{
   if(GlobalVariableCheck(RestKey("opened"))) g_setupsOpened = (int)GlobalVariableGet(RestKey("opened"));
   if(GlobalVariableCheck(RestKey("until")))  g_restUntil   = (datetime)(long)GlobalVariableGet(RestKey("until"));
   if(GlobalVariableCheck(RestKey("last")))   g_lastSetupAt = (datetime)(long)GlobalVariableGet(RestKey("last"));
}
string NewSetupId() { g_idSeq++; return IntegerToString((long)TimeCurrent() * 100 + (g_idSeq % 100)); }

int OpenSetupIds(string &ids[])
{
   ArrayResize(ids, 0);
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong t = PositionGetTicket(i);
      if(t == 0 || PositionGetInteger(POSITION_MAGIC) != MagicNumber) continue;
      string id; int leg, n;
      if(!LegInfo(id, leg, n)) continue;
      bool found = false;
      for(int k = 0; k < ArraySize(ids); k++) if(ids[k] == id) found = true;
      if(!found) { int m = ArraySize(ids); ArrayResize(ids, m + 1); ids[m] = id; }
   }
   return ArraySize(ids);
}
void CloseSetup(const string setupId)
{
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong t = PositionGetTicket(i);
      if(t == 0 || PositionGetInteger(POSITION_MAGIC) != MagicNumber) continue;
      string id; int leg, n;
      if(LegInfo(id, leg, n) && id == setupId) trade.PositionClose(t);
   }
}

//--- profit lock: move the stop into profit once a setup is far enough ahead (only ever tightens)
void ProfitLock(const ulong &tk[], long type, double entry, const string sym)
{
   double pip = CalcPip(sym), pt = Pt(sym);
   int dg = Dg(sym);
   double bid = SymbolInfoDouble(sym, SYMBOL_BID), ask = SymbolInfoDouble(sym, SYMBOL_ASK), minD = MinStopDist(sym);
   bool buy = (type == POSITION_TYPE_BUY);
   double gain = buy ? bid - entry : entry - ask;
   if(gain < g_lockTrigger * pip) return;
   double lvl = NormalizeDouble(buy ? entry + g_lockPips * pip : entry - g_lockPips * pip, dg);
   for(int q = 0; q < ArraySize(tk); q++)
   {
      if(!PositionSelectByTicket(tk[q])) continue;
      double cur = PositionGetDouble(POSITION_SL), tp = PositionGetDouble(POSITION_TP);
      if(buy)  { if((cur == 0 || lvl > cur + pt) && lvl < bid - minD) trade.PositionModify(tk[q], lvl, tp); }
      else     { if((cur == 0 || lvl < cur - pt) && lvl > ask + minD) trade.PositionModify(tk[q], lvl, tp); }
   }
}

//--- ratio guard: results of the last N closed setups (a setup = all orders of one signal)
void UpdateGuard()
{
   int win = MathMax(2, MathMin(50, g_guardWindow));
   if(!HistorySelect(TimeCurrent() - 30 * 86400, TimeCurrent())) return;
   string posKey[], posSet[];          // position id -> setup id (from the entry deal's comment)
   string setId[]; double setPl[]; datetime setT[];
   int nd = HistoryDealsTotal();
   for(int i = 0; i < nd; i++)
   {
      ulong d = HistoryDealGetTicket(i);
      if(HistoryDealGetInteger(d, DEAL_MAGIC) != MagicNumber || HistoryDealGetInteger(d, DEAL_ENTRY) != DEAL_ENTRY_IN) continue;
      string id; int leg, n;
      string pk = IntegerToString(HistoryDealGetInteger(d, DEAL_POSITION_ID));
      int m = ArraySize(posKey); ArrayResize(posKey, m + 1); ArrayResize(posSet, m + 1);
      posKey[m] = pk; posSet[m] = ParseComment(HistoryDealGetString(d, DEAL_COMMENT), id, leg, n) ? id : "P" + pk;
   }
   for(int i = 0; i < nd; i++)
   {
      ulong d = HistoryDealGetTicket(i);
      if(HistoryDealGetInteger(d, DEAL_MAGIC) != MagicNumber) continue;
      long e = HistoryDealGetInteger(d, DEAL_ENTRY);
      if(e != DEAL_ENTRY_OUT && e != DEAL_ENTRY_OUT_BY) continue;
      string pk = IntegerToString(HistoryDealGetInteger(d, DEAL_POSITION_ID)), sid = "P" + pk;
      for(int k = 0; k < ArraySize(posKey); k++) if(posKey[k] == pk) { sid = posSet[k]; break; }
      double pl = HistoryDealGetDouble(d, DEAL_PROFIT) + HistoryDealGetDouble(d, DEAL_SWAP) + HistoryDealGetDouble(d, DEAL_COMMISSION);
      datetime t = (datetime)HistoryDealGetInteger(d, DEAL_TIME);
      int f = -1;
      for(int k = 0; k < ArraySize(setId); k++) if(setId[k] == sid) { f = k; break; }
      if(f < 0) { f = ArraySize(setId); ArrayResize(setId, f + 1); ArrayResize(setPl, f + 1); ArrayResize(setT, f + 1); setId[f] = sid; setPl[f] = 0; setT[f] = 0; }
      setPl[f] += pl; if(t > setT[f]) setT[f] = t;
   }
   string open[]; OpenSetupIds(open);                       // setups still running are not finished results
   // newest finished setups first
   int w = 0, l = 0; datetime lastLoss = 0;
   int used[]; ArrayResize(used, ArraySize(setId)); if(ArraySize(used) > 0) ArrayInitialize(used, 0);
   for(int take = 0; take < win; take++)
   {
      int best = -1;
      for(int k = 0; k < ArraySize(setId); k++)
      {
         if(used[k] != 0) continue;
         bool isOpen = false;
         for(int q = 0; q < ArraySize(open); q++) if(open[q] == setId[k]) isOpen = true;
         if(isOpen) { used[k] = 1; continue; }
         if(best < 0 || setT[k] > setT[best]) best = k;
      }
      if(best < 0) break;
      used[best] = 1;
      if(setPl[best] < 0) { l++; if(setT[best] > lastLoss) lastLoss = setT[best]; } else w++;
   }
   g_recentW = w; g_recentL = l;
   g_guardUntil = (l > g_guardMaxLoss && lastLoss > 0) ? lastLoss + g_guardPauseMin * 60 : 0;
}

//--- every engine pass: max loss per setup + protective stop ----------
void ManageSetups()
{
   string ids[];
   int ns = OpenSetupIds(ids);
   for(int s = 0; s < ns; s++)
   {
      ulong tk[]; ArrayResize(tk, 0);
      double pl = 0, entry = 0; long type = -1; int nTot = 0, minLeg = 99; string sym = "";
      for(int i = PositionsTotal() - 1; i >= 0; i--)
      {
         ulong t = PositionGetTicket(i);
         if(t == 0 || PositionGetInteger(POSITION_MAGIC) != MagicNumber) continue;
         string id; int leg, n;
         if(!LegInfo(id, leg, n) || id != ids[s]) continue;
         int m = ArraySize(tk); ArrayResize(tk, m + 1); tk[m] = t;
         pl += PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP);
         entry = PositionGetDouble(POSITION_PRICE_OPEN);
         type = PositionGetInteger(POSITION_TYPE);
         sym = PositionGetString(POSITION_SYMBOL);
         nTot = n;
         if(leg < minLeg) minLeg = leg;
      }
      int cnt = ArraySize(tk);
      if(cnt == 0) continue;

      // 1) max loss per setup (based on the setup's open positions)
      if(g_maxLossSetup > 0 && pl <= -g_maxLossSetup) { CloseSetup(ids[s]); continue; }

      // 1b) profit lock: once price is lock_trigger pips in profit, the stop moves to entry + lock_pips
      if(g_outcome == 1 && g_lockTrigger > 0) ProfitLock(tk, type, entry, sym);

      // 2) protective stop: k = take profits already hit (the ladder closes legs in order,
      //    so k = the lowest leg still open; a leg closed by hand further up does not count)
      if(!g_protect) continue;
      int k = minLeg;
      if(k <= 0 || k >= nTot) continue;
      double pip = CalcPip(sym), pt = Pt(sym);
      int dg = Dg(sym);
      double lvl;
      if(k == 1) lvl = entry;                                    // first TP hit: break-even
      else { double d = (g_tp + (k - 2) * g_tpStep) * pip;        // later: previous TP level
             lvl = (type == POSITION_TYPE_BUY) ? entry + d : entry - d; }
      lvl = NormalizeDouble(lvl, dg);
      double bid = SymbolInfoDouble(sym, SYMBOL_BID), ask = SymbolInfoDouble(sym, SYMBOL_ASK), minD = MinStopDist(sym);
      for(int q = 0; q < cnt; q++)
      {
         if(!PositionSelectByTicket(tk[q])) continue;
         double cur = PositionGetDouble(POSITION_SL), tp = PositionGetDouble(POSITION_TP);
         if(type == POSITION_TYPE_BUY)
         {
            if((cur == 0 || lvl > cur + pt) && lvl < bid - minD) trade.PositionModify(tk[q], lvl, tp);
         }
         else
         {
            if((cur == 0 || lvl < cur - pt) && lvl > ask + minD) trade.PositionModify(tk[q], lvl, tp);
         }
      }
   }
}

int OurPositions()
{
   int c = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong t = PositionGetTicket(i);
      if(t > 0 && PositionGetInteger(POSITION_MAGIC) == MagicNumber) c++;
   }
   return c;
}
double FloatingPL()
{
   double s = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong t = PositionGetTicket(i);
      if(t > 0 && PositionGetInteger(POSITION_MAGIC) == MagicNumber)
         s += PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP);
   }
   return s;
}
void CloseAll()
{
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong t = PositionGetTicket(i);
      if(t > 0 && PositionGetInteger(POSITION_MAGIC) == MagicNumber) trade.PositionClose(t);
   }
}
double DayPL()
{
   datetime t0 = iTime(_Symbol, PERIOD_D1, 0);
   double s = FloatingPL();
   if(!HistorySelect(t0, TimeCurrent())) return s;
   for(int i = HistoryDealsTotal() - 1; i >= 0; i--)
   {
      ulong tk = HistoryDealGetTicket(i);
      if(HistoryDealGetInteger(tk, DEAL_MAGIC) != MagicNumber) continue;
      if(HistoryDealGetInteger(tk, DEAL_ENTRY) != DEAL_ENTRY_OUT) continue;
      s += HistoryDealGetDouble(tk, DEAL_PROFIT) + HistoryDealGetDouble(tk, DEAL_SWAP) + HistoryDealGetDouble(tk, DEAL_COMMISSION);
   }
   return s;
}
bool MarginOK(const string sym, ENUM_ORDER_TYPE type, double lot, double price)
{
   double need = 0;
   if(!OrderCalcMargin(type, sym, lot, price, need)) return false;
   return need <= AccountInfoDouble(ACCOUNT_MARGIN_FREE) * 0.9;   // keep 10% spare
}
string ModeName()
{
   long m = AccountInfoInteger(ACCOUNT_TRADE_MODE);
   if(m == ACCOUNT_TRADE_MODE_DEMO) return "demo";
   if(m == ACCOUNT_TRADE_MODE_REAL) return "live";
   return "contest";
}
double NormLot(const string sym, double l)
{
   double mn = SymbolInfoDouble(sym, SYMBOL_VOLUME_MIN), mx = SymbolInfoDouble(sym, SYMBOL_VOLUME_MAX);
   double st = SymbolInfoDouble(sym, SYMBOL_VOLUME_STEP);
   if(st <= 0) st = 0.01;
   l = MathFloor(l / st + 1e-9) * st;
   int dg = (int)MathMax(0, MathCeil(-MathLog10(st) - 1e-9));
   return MathMax(mn, MathMin(mx, NormalizeDouble(l, dg)));
}
double SetupLot(const string sym)             // base lot, scaled by balance / base balance when set
{
   double l = g_lot;
   if(g_baseBal > 0) l = g_lot * AccountInfoDouble(ACCOUNT_BALANCE) / g_baseBal;
   return NormLot(sym, l);
}
int OrdersPerSetup() { return g_netting ? 1 : MathMax(1, MathMin(g_split, 10)); }

//--- pending (tight entry) orders of this EA
int OurPending(const string sym = "")
{
   int c = 0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      ulong t = OrderGetTicket(i);
      if(t == 0 || OrderGetInteger(ORDER_MAGIC) != MagicNumber) continue;
      if(sym == "" || OrderGetString(ORDER_SYMBOL) == sym) c++;
   }
   return c;
}
void CancelSetupOrders(const string setupId)
{
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      ulong t = OrderGetTicket(i);
      if(t == 0 || OrderGetInteger(ORDER_MAGIC) != MagicNumber) continue;
      string id; int leg, n;
      if(ParseComment(OrderGetString(ORDER_COMMENT), id, leg, n) && id == setupId) trade.OrderDelete(t);
   }
}
// a tight-entry order that is not filled within ConfirmBars bars is cancelled (also when the EA is stopped)
void ExpirePending()
{
   int life = ConfirmBars * PeriodSeconds(SignalTF);
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      ulong t = OrderGetTicket(i);
      if(t == 0 || OrderGetInteger(ORDER_MAGIC) != MagicNumber) continue;
      if(!g_running || TimeCurrent() - (datetime)OrderGetInteger(ORDER_TIME_SETUP) >= life) trade.OrderDelete(t);
   }
}

//--- open one setup on market i: N positions, one shared SL, laddered TPs
void OpenSetup(int i, bool buy)
{
   string sym = g_m[i].sym;
   double pip = g_m[i].pip;
   int dg = Dg(sym);
   double lot = SetupLot(sym);
   int n = OrdersPerSetup();
   double price = buy ? SymbolInfoDouble(sym, SYMBOL_ASK) : SymbolInfoDouble(sym, SYMBOL_BID);
   if(price <= 0) return;
   if(!MarginOK(sym, buy ? ORDER_TYPE_BUY : ORDER_TYPE_SELL, lot * n, price)) return;
   trade.SetTypeFillingBySymbol(sym);        // account types differ in allowed fill modes
   double minD = MinStopDist(sym);
   // tight entry: buy limit below the bid / sell limit above the ask
   bool limit = (g_tightEntry > 0);
   datetime exp = 0;
   ENUM_ORDER_TYPE_TIME tt = ORDER_TIME_GTC;
   if(limit)
   {
      double bid = SymbolInfoDouble(sym, SYMBOL_BID), ask = SymbolInfoDouble(sym, SYMBOL_ASK);
      double off = g_tightEntry * pip;
      price = buy ? MathMin(bid - off, ask - minD) : MathMax(ask + off, bid + minD);
      price = NormalizeDouble(price, dg);
      if((SymbolInfoInteger(sym, SYMBOL_EXPIRATION_MODE) & SYMBOL_EXPIRATION_SPECIFIED) != 0)
      { tt = ORDER_TIME_SPECIFIED; exp = TimeCurrent() + ConfirmBars * PeriodSeconds(SignalTF) + 60; }
   }
   double slD = MathMax(g_sl * pip, minD);
   string id = NewSetupId();
   int opened = 0;
   for(int j = 0; j < n; j++)
   {
      double tpD = MathMax((g_tp + j * g_tpStep) * pip, minD);
      double sl = NormalizeDouble(buy ? price - slD : price + slD, dg);
      double tp = NormalizeDouble(buy ? price + tpD : price - tpD, dg);
      string cm = StringFormat("SB%s_%d/%d", id, j, n);
      bool ok;
      if(limit) ok = buy ? trade.BuyLimit(lot, price, sym, sl, tp, tt, exp, cm) : trade.SellLimit(lot, price, sym, sl, tp, tt, exp, cm);
      else      ok = buy ? trade.Buy(lot, sym, 0, sl, tp, cm) : trade.Sell(lot, sym, 0, sl, tp, cm);
      uint rc = trade.ResultRetcode();
      if(ok && (rc == TRADE_RETCODE_DONE || rc == TRADE_RETCODE_PLACED)) { opened++; RememberLeg(trade.ResultOrder(), id, j, n); }
   }
   if(opened < n) { CancelSetupOrders(id); CloseSetup(id); return; }   // never leave a half-built setup
   g_setupsOpened++;
   g_lastSetupAt = TimeCurrent();
   if(g_restAfter > 0 && g_setupsOpened % g_restAfter == 0) g_restUntil = TimeCurrent() + g_restMin * 60;
   SaveRest();
}

//+------------------------------------------------------------------+
//| Strategy: EMA cross on closed bars, confirmed by RSI side,       |
//| then (optionally) a confirm move of N pips before entry          |
//+------------------------------------------------------------------+
datetime CooldownUntil() { return g_cooldownMin > 0 ? g_lastSetupAt + (int)MathRound(g_cooldownMin * 60) : 0; }

// all the "may I open a new setup on market i now?" checks
bool CanOpen(int i)
{
   string sym = g_m[i].sym;
   // safety: no new setups while the app/server is unreachable (open setups are still managed)
   if(!MQLInfoInteger(MQL_TESTER) && MaxOfflineSec > 0 && TimeCurrent() - g_lastSyncOk > MaxOfflineSec) return false;
   if(TimeCurrent() < g_restUntil) return false;                               // resting between setups
   if(TimeCurrent() < CooldownUntil()) return false;                           // cooldown between setups
   if(g_outcome == 2 && TimeCurrent() < g_guardUntil) return false;            // ratio guard pause
   if(OurPending(sym) > 0) return false;                                       // a tight-entry order is still waiting
   if(SpreadPips(sym, g_m[i].pip) > g_maxSpread) return false;
   int n = OrdersPerSetup();
   int pos = OurPositions() + OurPending();
   string ids[];
   if(g_groupSplits) { if(OpenSetupIds(ids) >= g_maxSetups) return false; }   // a split pack counts as one
   else              { if(pos + n > g_maxSetups) return false; }              // every order counts
   if(g_maxPositions > 0 && pos + n > g_maxPositions) return false;            // ticket cap
   if(g_netting && PositionSelect(sym)) return false;                          // would be netted into another position
   if(g_dailyLoss > 0 && DayPL() <= -g_dailyLoss) return false;
   return true;
}

// direction for the bar that just closed, by execution mode: +1 buy, -1 sell, 0 none
int SignalDir(const string sym, const double &f[], const double &s[], const double &r[])
{
   int ema = 0;
   if(f[2] <= s[2] && f[1] > s[1] && r[1] > 50) ema = 1;
   else if(f[2] >= s[2] && f[1] < s[1] && r[1] < 50) ema = -1;
   switch(g_execMode)
   {
      case 1: return ema > 0 ? 1 : 0;                       // buy only: the strategy's buy signals
      case 2: return ema < 0 ? -1 : 0;                      // sell only: the strategy's sell signals
      case 3: return (MathRand() % 2 == 0) ? 1 : -1;        // random side on every new bar (no edge: a coin flip)
      case 4:                                               // candle match: follow the colour of the bar that just closed
      {
         double o = iOpen(sym, SignalTF, 1), c = iClose(sym, SignalTF, 1);
         if(o <= 0 || c <= 0) return 0;
         return c > o ? 1 : (c < o ? -1 : 0);               // doji: no trade
      }
   }
   return ema;                                              // 0: strategy signal, both sides
}

void ProcessMarket(int i)
{
   string sym = g_m[i].sym;
   double bid = SymbolInfoDouble(sym, SYMBOL_BID);
   if(bid <= 0) return;

   // 1) new bar: look for a fresh signal
   datetime bar = iTime(sym, SignalTF, 0);
   if(bar != 0 && bar != g_m[i].lastBar)
   {
      double f[], s[], r[];
      ArraySetAsSeries(f, true); ArraySetAsSeries(s, true); ArraySetAsSeries(r, true);
      if(CopyBuffer(g_m[i].hF, 0, 0, 4, f) >= 4 && CopyBuffer(g_m[i].hS, 0, 0, 4, s) >= 4 && CopyBuffer(g_m[i].hR, 0, 0, 3, r) >= 3)
      {
         g_m[i].lastBar = bar;                // only mark the bar done once the indicators are ready
         int dir = SignalDir(sym, f, s, r);
         if(dir != 0)
         {
            if(g_confirm <= 0) { if(CanOpen(i)) OpenSetup(i, dir > 0); g_m[i].pendDir = 0; }
            else { g_m[i].pendDir = dir; g_m[i].pendRef = bid; g_m[i].pendUntil = bar + ConfirmBars * PeriodSeconds(SignalTF); }
         }
      }
   }

   // 2) waiting signal: enter once price has moved confirm_pips in its direction
   if(g_m[i].pendDir != 0)
   {
      if(TimeCurrent() > g_m[i].pendUntil) { g_m[i].pendDir = 0; return; }
      double moved = (bid - g_m[i].pendRef) * g_m[i].pendDir;
      if(moved >= g_confirm * g_m[i].pip)
      {
         int dir = g_m[i].pendDir; g_m[i].pendDir = 0;
         if(CanOpen(i)) OpenSetup(i, dir > 0);
      }
   }
}

void Engine()
{
   ManageSetups();                            // always manage open setups, even when stopped
   ExpirePending();
   if(GetTickCount64() - g_lastGuardMs >= 10000) { g_lastGuardMs = GetTickCount64(); UpdateGuard(); }
   if(!g_running)
   {
      for(int i = 0; i < ArraySize(g_m); i++) g_m[i].pendDir = 0;
      return;
   }
   for(int i = 0; i < ArraySize(g_m); i++) ProcessMarket(i);
}

//+------------------------------------------------------------------+
//| Market analyzer: scores symbols for THIS strategy on recent data |
//| (a ranking of recent suitability, not a forecast)                |
//+------------------------------------------------------------------+
double Clamp(double x, double lo, double hi) { return x < lo ? lo : (x > hi ? hi : x); }
bool   Has(const string u, const string k) { return StringFind(u, k) >= 0; }
string Category(const string sym)
{
   string u = SymbolInfoString(sym, SYMBOL_PATH) + "\\" + sym;
   StringToLower(u);
   if(Has(u, "crypto") || Has(u, "btc") || Has(u, "eth") || Has(u, "ltc") || Has(u, "xrp")) return "Crypto";
   if(Has(u, "metal") || Has(u, "xau") || Has(u, "xag") || Has(u, "gold") || Has(u, "silver") || Has(u, "xpt") || Has(u, "xpd")) return "Metals";
   if(Has(u, "energ") || Has(u, "oil") || Has(u, "wti") || Has(u, "brent") || Has(u, "ngas") || Has(u, "xng")) return "Energies";
   if(Has(u, "indic") || Has(u, "index") || Has(u, "cash") || Has(u, "us30") || Has(u, "nas") || Has(u, "spx") || Has(u, "us500")
      || Has(u, "dax") || Has(u, "ger40") || Has(u, "uk100") || Has(u, "jp225") || Has(u, "stoxx")) return "Indices";
   if(Has(u, "stock") || Has(u, "share") || Has(u, "equit")) return "Stocks";
   if(Has(u, "forex") || Has(u, "\\fx") || Has(u, "major") || Has(u, "minor") || Has(u, "exotic") || Has(u, "cross")) return "Forex";
   long cm = SymbolInfoInteger(sym, SYMBOL_TRADE_CALC_MODE);
   if(cm == SYMBOL_CALC_MODE_FOREX || cm == SYMBOL_CALC_MODE_FOREX_NO_LEVERAGE) return "Forex";
   if(cm == SYMBOL_CALC_MODE_FUTURES || cm == SYMBOL_CALC_MODE_EXCH_FUTURES) return "Futures";
   return "CFD";
}
string Fx(double v, int d) { if(!MathIsValidNumber(v)) return "null"; return DoubleToString(v, d); }

string ScanSymbol(const string sym)
{
   if(!SymbolSelect(sym, true)) return "";
   double pip = CalcPip(sym);
   if(pip <= 0) return "";
   double spreadP = SpreadPips(sym, pip);
   bool openNow = (TimeCurrent() - (datetime)SymbolInfoInteger(sym, SYMBOL_TIME)) < 300;
   string head = StringFormat("{\"symbol\":\"%s\",\"category\":\"%s\",\"contract_size\":%s,\"spread_pips\":%s,\"open_now\":%s",
                              JsonStr(sym), Category(sym), Fx(SymbolInfoDouble(sym, SYMBOL_TRADE_CONTRACT_SIZE), 2), Fx(spreadP, 2), openNow ? "true" : "false");
   MqlRates r[];
   ArraySetAsSeries(r, false);
   int n = CopyRates(sym, PERIOD_M1, 0, MathMax(300, ScanBars), r);
   int warm = MathMax(SlowEMA, RSIPeriod) * 3;
   if(n < warm + 150)
      return head + StringFormat(",\"bars\":%d,\"trades\":0,\"wins\":0,\"losses\":0,\"score\":null}", MathMax(0, n));

   // indicators from closes: EMA fast/slow and Wilder RSI
   double ef[], es[], rs[];
   ArrayResize(ef, n); ArrayResize(es, n); ArrayResize(rs, n);
   double kF = 2.0 / (FastEMA + 1), kS = 2.0 / (SlowEMA + 1);
   ef[0] = r[0].close; es[0] = r[0].close; rs[0] = 50;
   double ag = 0, al = 0;
   for(int i = 1; i < n; i++)
   {
      ef[i] = r[i].close * kF + ef[i - 1] * (1 - kF);
      es[i] = r[i].close * kS + es[i - 1] * (1 - kS);
      double ch = r[i].close - r[i - 1].close, g = ch > 0 ? ch : 0, l = ch < 0 ? -ch : 0;
      if(i <= RSIPeriod) { ag += g / RSIPeriod; al += l / RSIPeriod; }
      else { ag = (ag * (RSIPeriod - 1) + g) / RSIPeriod; al = (al * (RSIPeriod - 1) + l) / RSIPeriod; }
      rs[i] = (al == 0) ? 100 : 100 - 100 / (1 + ag / al);
   }

   // quick backtest: same entry rule, first-leg TP / shared SL, one trade at a time, spread deducted
   double tpD = g_tp * pip, slD = g_sl * pip;
   int trades = 0, wins = 0, losses = 0, signals = 0, busy = -1;
   double sum = 0;
   for(int i = warm; i < n - 1; i++)
   {
      int dir = 0;
      if(ef[i - 1] <= es[i - 1] && ef[i] > es[i] && rs[i] > 50) dir = 1;
      else if(ef[i - 1] >= es[i - 1] && ef[i] < es[i] && rs[i] < 50) dir = -1;
      if(dir == 0) continue;
      signals++;
      if(i <= busy) continue;
      double entry = r[i + 1].open, res = 0;
      int j = i + 1, last = MathMin(n - 1, i + 240);
      bool done = false;
      for(; j <= last; j++)
      {
         if(dir > 0)
         {
            if(r[j].low <= entry - slD)  { res = -g_sl; losses++; done = true; break; }   // stop first if both in one bar
            if(r[j].high >= entry + tpD) { res = g_tp;  wins++;   done = true; break; }
         }
         else
         {
            if(r[j].high >= entry + slD) { res = -g_sl; losses++; done = true; break; }
            if(r[j].low <= entry - tpD)  { res = g_tp;  wins++;   done = true; break; }
         }
      }
      if(!done)
      {
         j = last;
         res = dir * (r[j].close - entry) / pip;
         if(res > 0) wins++; else losses++;
      }
      res -= spreadP;
      sum += res; trades++; busy = j;
   }
   double expP = trades > 0 ? sum / trades : 0;
   double winRate = trades > 0 ? (double)wins / trades : 0;
   double sigDay = signals * 1440.0 / MathMax(1, n - warm);

   // trend efficiency over the last 100 M1 bars
   double path = 0;
   for(int k = n - 100; k < n; k++) path += MathAbs(r[k].close - r[k - 1].close);
   double eff = path > 0 ? MathAbs(r[n - 1].close - r[n - 101].close) / path : 0;

   // ATR on M5 (average true range of the last 50 bars), in pips
   MqlRates m5[];
   ArraySetAsSeries(m5, false);
   int n5 = CopyRates(sym, PERIOD_M5, 0, 51, m5);
   double atr = 0;
   if(n5 >= 2)
   {
      for(int k = 1; k < n5; k++)
         atr += MathMax(m5[k].high, m5[k - 1].close) - MathMin(m5[k].low, m5[k - 1].close);
      atr = atr / (n5 - 1) / pip;
   }
   double cost = atr > 0 ? spreadP / atr : 1;

   // score 0..100: backtest result 50, cost 25, trend efficiency 15, activity 10
   double eR = g_sl > 0 ? expP / g_sl : 0;
   double sExp = trades >= 5 ? Clamp((eR + 0.3) / 0.6, 0, 1) * 50 : 25 * Clamp(trades / 5.0, 0, 1);
   double score = sExp + Clamp(1 - cost / 0.5, 0, 1) * 25 + Clamp(eff / 0.4, 0, 1) * 15 + Clamp(sigDay / 10.0, 0, 1) * 10;

   return head + StringFormat(",\"bars\":%d,\"atr_pips\":%s,\"cost_ratio\":%s,\"efficiency\":%s,\"signals_day\":%s,\"trades\":%d,\"wins\":%d,\"losses\":%d,\"win_rate\":%s,\"expectancy_pips\":%s,\"score\":%s}",
                              n, Fx(atr, 2), Fx(cost, 3), Fx(eff, 3), Fx(sigDay, 1), trades, wins, losses, Fx(winRate, 3), Fx(expP, 2), Fx(MathRound(score), 0));
}

string RunScan()
{
   string list[];
   int cnt = 0, lim = MathMax(1, ScanMaxSymbols);
   for(int i = 0; i < ArraySize(g_m) && cnt < lim; i++) { ArrayResize(list, cnt + 1); list[cnt++] = g_m[i].sym; }
   int tot = SymbolsTotal(true);
   for(int i = 0; i < tot && cnt < lim; i++)
   {
      string s = SymbolName(i, true);
      bool dup = false;
      for(int k = 0; k < cnt; k++) if(list[k] == s) { dup = true; break; }
      if(!dup) { ArrayResize(list, cnt + 1); list[cnt++] = s; }
   }
   string o = "[";
   int done = 0;
   for(int i = 0; i < cnt; i++)
   {
      string row = ScanSymbol(list[i]);
      if(row == "") continue;
      o += (done > 0 ? "," : "") + row;
      done++;
   }
   PrintFormat("ScalperBridge: market scan finished, %d symbols", done);
   return o + "]";
}

//+------------------------------------------------------------------+
//| Cloud sync                                                       |
//+------------------------------------------------------------------+
string PositionsJson()
{
   string o = "[";
   bool first = true;
   for(int i = 0; i < PositionsTotal(); i++)
   {
      ulong t = PositionGetTicket(i);
      if(t == 0 || PositionGetInteger(POSITION_MAGIC) != MagicNumber) continue;
      if(!first) o += ","; first = false;
      string sym = PositionGetString(POSITION_SYMBOL);
      int dg = Dg(sym);
      string sid; int sleg, sn; string setup = "";
      if(LegInfo(sid, sleg, sn)) setup = StringFormat("SB%s_%d/%d", sid, sleg, sn);
      o += StringFormat("{\"ticket\":%I64u,\"symbol\":\"%s\",\"type\":\"%s\",\"volume\":%.2f,\"open_price\":%s,\"sl\":%s,\"tp\":%s,\"profit\":%.2f,\"open_time\":%I64d,\"setup\":\"%s\"}",
           t, JsonStr(sym),
           PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY ? "buy" : "sell",
           PositionGetDouble(POSITION_VOLUME),
           DoubleToString(PositionGetDouble(POSITION_PRICE_OPEN), dg),
           DoubleToString(PositionGetDouble(POSITION_SL), dg),
           DoubleToString(PositionGetDouble(POSITION_TP), dg),
           PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP),
           (long)PositionGetInteger(POSITION_TIME),
           setup);
   }
   return o + "]";
}
string HistoryJson()
{
   string o = "[";
   if(!HistorySelect(TimeCurrent() - HistoryDays * 86400, TimeCurrent())) return "[]";
   bool first = true; int cnt = 0;
   for(int i = HistoryDealsTotal() - 1; i >= 0 && cnt < MathMax(1, HistoryMax); i--)
   {
      ulong tk = HistoryDealGetTicket(i);
      if(HistoryDealGetInteger(tk, DEAL_MAGIC) != MagicNumber) continue;
      if(HistoryDealGetInteger(tk, DEAL_ENTRY) != DEAL_ENTRY_OUT) continue;
      if(!first) o += ","; first = false; cnt++;
      string sym = HistoryDealGetString(tk, DEAL_SYMBOL);
      // a closing SELL deal means a BUY position was closed, and vice versa
      string typ = HistoryDealGetInteger(tk, DEAL_TYPE) == DEAL_TYPE_SELL ? "buy" : "sell";
      o += StringFormat("{\"ticket\":%I64u,\"symbol\":\"%s\",\"type\":\"%s\",\"volume\":%.2f,\"close_price\":%s,\"profit\":%.2f,\"close_time\":%I64d}",
           tk, JsonStr(sym), typ, HistoryDealGetDouble(tk, DEAL_VOLUME),
           DoubleToString(HistoryDealGetDouble(tk, DEAL_PRICE), Dg(sym)),
           HistoryDealGetDouble(tk, DEAL_PROFIT) + HistoryDealGetDouble(tk, DEAL_SWAP) + HistoryDealGetDouble(tk, DEAL_COMMISSION),
           (long)HistoryDealGetInteger(tk, DEAL_TIME));
   }
   return o + "]";
}
string ActiveMarketsJson()
{
   string o = "[";
   for(int i = 0; i < ArraySize(g_m); i++)
      o += StringFormat("%s{\"symbol\":\"%s\",\"spread\":%.1f,\"ok\":true}", (i > 0) ? "," : "", JsonStr(g_m[i].sym), SpreadPips(g_m[i].sym, g_m[i].pip));
   string bad[];
   int nb = (g_badMarkets == "") ? 0 : StringSplit(g_badMarkets, ',', bad);
   for(int b = 0; b < nb; b++)
      o += StringFormat("%s{\"symbol\":\"%s\",\"spread\":null,\"ok\":false}", (o == "[") ? "" : ",", JsonStr(bad[b]));
   return o + "]";
}
string WatchlistJson()
{
   string o = "[";
   int n = (int)MathMin(SymbolsTotal(true), MathMax(1, MaxWatchlist));
   for(int i = 0; i < n; i++)
      o += ((i > 0) ? "," : "") + StringFormat("\"%s\"", JsonStr(SymbolName(i, true)));
   return o + "]";
}

void Sync()
{
   string ids[];
   int openSetups = OpenSetupIds(ids);
   long restUntil = (TimeCurrent() < g_restUntil) ? (long)g_restUntil : 0;
   long coolUntil = (TimeCurrent() < CooldownUntil()) ? (long)CooldownUntil() : 0;
   string sym0 = ArraySize(g_m) > 0 ? g_m[0].sym : _Symbol;
   double sp0 = ArraySize(g_m) > 0 ? SpreadPips(g_m[0].sym, g_m[0].pip) : 0;
   bool sendList = (g_syncCount % 12 == 0);                 // watchlist and history roughly once a minute
   string state = StringFormat("{\"ea_running\":%s,\"symbol\":\"%s\",\"balance\":%.2f,\"equity\":%.2f,\"free_margin\":%.2f,\"floating_pl\":%.2f,\"day_pl\":%.2f,\"spread\":%.1f,\"account_mode\":\"%s\",\"currency\":\"%s\",\"login\":\"%I64d\",\"leverage\":%d,\"server\":\"%s\",\"open_setups\":%d,\"rest_until\":%I64d,\"cooldown_until\":%I64d,\"open_positions\":%d,\"guard_until\":%I64d,\"recent_wins\":%d,\"recent_losses\":%d,\"active_markets\":%s",
        g_running ? "true" : "false", JsonStr(sym0),
        AccountInfoDouble(ACCOUNT_BALANCE), AccountInfoDouble(ACCOUNT_EQUITY), AccountInfoDouble(ACCOUNT_MARGIN_FREE),
        FloatingPL(), DayPL(), sp0,
        ModeName(), AccountInfoString(ACCOUNT_CURRENCY), AccountInfoInteger(ACCOUNT_LOGIN),
        (int)AccountInfoInteger(ACCOUNT_LEVERAGE), JsonStr(AccountInfoString(ACCOUNT_SERVER)), openSetups, restUntil, coolUntil,
        OurPositions(), (g_outcome == 2 && TimeCurrent() < g_guardUntil) ? (long)g_guardUntil : 0, g_recentW, g_recentL, ActiveMarketsJson());
   if(sendList) state += ",\"watchlist\":" + WatchlistJson();
   bool sentScan = (g_scanJson != "");
   if(sentScan) state += ",\"scan\":" + g_scanJson;
   state += "}";
   string hist = sendList ? HistoryJson() : "[]";
   g_syncCount++;
   string body = "{\"p_token\":\"" + DeviceToken + "\",\"p_state\":" + state + ",\"p_positions\":" + PositionsJson() + ",\"p_history\":" + hist + "}";

   char post[], res[];
   int n = StringToCharArray(body, post, 0, StringLen(body), CP_UTF8);
   ArrayResize(post, n);
   string headers = "Content-Type: application/json\r\napikey: " + AnonKey + "\r\n";
   string rh;
   int code = WebRequest("POST", SupabaseUrl + "/rest/v1/rpc/ea_sync", headers, 5000, post, res, rh);
   if(code != 200)
   {
      string err = CharArrayToString(res, 0, WHOLE_ARRAY, CP_UTF8);
      Print("ScalperBridge sync failed, http=", code, " err=", GetLastError(), " ", err);
      if(StringFind(err, "invalid token") >= 0 && g_running)
      {
         g_running = false;   // account deleted in the app, or wrong token: stop new trades at once
         Print("ScalperBridge: device token rejected - EA stopped (no new trades). Open setups keep being managed. Remove the EA or attach it with a valid token.");
      }
      return;
   }
   g_lastSyncOk = TimeCurrent();
   if(sentScan) g_scanJson = "";                            // delivered
   string j = CharArrayToString(res, 0, WHOLE_ARRAY, CP_UTF8);
   StringReplace(j, " ", "");
   g_running      = Bool(j, "running", false);
   g_baseBal      = Num(j, "base_balance", 0);
   g_lot          = Num(j, "lot", 0.01);
   g_tp           = Num(j, "tp_pips", 20);
   g_sl           = Num(j, "sl_pips", 40);
   g_confirm      = Num(j, "confirm_pips", 0);
   g_split        = (int)Num(j, "split", 3);
   g_tpStep       = Num(j, "tp_step_pips", 10);
   g_protect      = Bool(j, "protective_stop", true);
   g_maxLossSetup = Num(j, "max_loss_per_setup", 0);
   g_restAfter    = (int)Num(j, "rest_after_setups", 0);
   g_restMin      = (int)Num(j, "rest_minutes", 30);
   g_maxSetups    = (int)Num(j, "max_setups", 1);
   g_maxPositions = (int)Num(j, "max_positions", 0);
   g_maxSpread    = Num(j, "max_spread_pips", 4);
   g_dailyLoss    = Num(j, "daily_loss_limit", 0);
   g_cooldownMin  = MathMax(0, MathMin(1440, Num(j, "cooldown_minutes", 0)));
   g_groupSplits  = Bool(j, "group_splits", true);
   g_execMode     = (int)MathMax(0, MathMin(4, Num(j, "exec_mode", 0)));
   g_outcome      = (int)MathMax(0, MathMin(2, Num(j, "outcome_mode", 0)));
   g_tightEntry   = MathMax(0, Num(j, "tight_entry_pips", 0));
   g_lockTrigger  = MathMax(0, Num(j, "lock_trigger_pips", 10));
   g_lockPips     = MathMax(0, Num(j, "lock_pips", 1));
   g_guardWindow  = (int)Num(j, "guard_window", 5);
   g_guardMaxLoss = (int)MathMax(0, Num(j, "guard_max_losses", 1));
   g_guardPauseMin= (int)MathMax(1, Num(j, "guard_pause_minutes", 60));
   string mk = RawList(j, "markets");
   if(mk != "#none") ApplyMarkets(mk);
   if(Bool(j, "scan_now", false)) g_scanReq = true;
   if(Bool(j, "close_all", false)) CloseAll();
}
