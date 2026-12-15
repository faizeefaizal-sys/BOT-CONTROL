import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Session } from '@supabase/supabase-js';
import { supabase } from './src/supabase';
import { useBot } from './src/useBot';
import Login from './src/Login';
import Dashboard from './src/Dashboard';
import { Positions, History } from './src/Lists';
import SettingsScreen from './src/SettingsScreen';
import { ControlDock } from './src/RunButton';
import { Grad, Icon } from './src/ui';
import Analyzer from './src/Analyzer';
import { ThemeProvider, useTheme } from './src/theme';

const TABS = ['Dashboard', 'Positions', 'History', 'Markets', 'Settings'] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = { Dashboard: 'Home', Positions: 'Positions', History: 'History', Markets: 'Markets', Settings: 'Settings' };
const TAB_ICON: Record<Tab, [any, any]> = {
  Dashboard: ['home', 'home-outline'], Positions: ['layers', 'layers-outline'], History: ['time', 'time-outline'],
  Markets: ['sparkles', 'sparkles-outline'], Settings: ['settings', 'settings-outline'],
};

function Main() {
  const { c, s } = useTheme();
  const b = useBot();
  const { data, error } = b;
  const [tab, setTab] = useState<(typeof TABS)[number]>('Dashboard');

  if (error) return (
    <View style={[s.screen, { padding: 24, justifyContent: 'center', gap: 16 }]}>
      <Text style={{ color: c.red, fontSize: 15 }}>{error}</Text>
      <Text style={s.dim}>Retrying every 5 seconds…</Text>
      <TouchableOpacity style={s.ghostBtn} onPress={() => supabase.auth.signOut()}>
        <Text style={s.ghostText}>Sign out</Text>
      </TouchableOpacity>
    </View>
  );
  if (!data) return <View style={[s.screen, { justifyContent: 'center' }]}><ActivityIndicator color={c.accent} /></View>;

  const mode = (data.state.account_mode ?? '').toLowerCase();
  const refresh = b.refresh;
  return (
    <View style={s.screen}>
      <View style={s.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1, marginRight: 8 }}>
          <Grad colors={c.grad} style={s.logo}><Text style={s.logoText}>AI</Text></Grad>
          <View style={{ flexShrink: 1 }}>
            <Text style={[s.h1, { fontSize: 18, letterSpacing: 0.6 }]} numberOfLines={1}>AI TRADE</Text>
            <Text style={[s.dim, { fontSize: 12 }]} numberOfLines={1} accessibilityLabel={data.online ? 'Control Center, EA connected' : 'Control Center, waiting for EA'}>
              <Text style={{ color: data.online ? c.green : c.red }}>● </Text>
              <Text style={{ color: c.accent, fontWeight: '700' }}>Control Center</Text>
            </Text>
          </View>
        </View>
        {!!mode && (
          <View style={[s.badge, { backgroundColor: mode === 'live' ? c.red : mode === 'demo' ? c.accent : c.amber, paddingHorizontal: 10, paddingVertical: 5 }]}>
            <Text style={[s.badgeText, mode === 'demo' ? { color: c.onAccent } : null]}>{mode.toUpperCase()}</Text>
          </View>
        )}
      </View>

      {data.bots.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 8, gap: 8 }}>
          {data.bots.map((x) => {
            const on = x.id === data.bot.id;
            return (
              <TouchableOpacity key={x.id} onPress={() => b.select(x.id)}
                style={[s.chip, { borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accent : c.card, flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: x.running ? c.green : on ? c.onAccent : c.dim }} />
                <Text style={{ color: on ? c.onAccent : c.dim, fontWeight: '700' }}>{x.name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      <View style={{ flex: 1 }}>
        {tab === 'Dashboard' && <Dashboard d={data} refresh={refresh} />}
        {tab === 'Positions' && <Positions items={data.positions} refresh={refresh} />}
        {tab === 'History' && <History items={data.history} refresh={refresh} />}
        {tab === 'Markets' && <Analyzer d={data} requestScan={b.requestScan} getInsights={b.getInsights} setMarkets={b.setMarkets} />}
        {tab === 'Settings' && <SettingsScreen key={data.bot.id} d={data} save={b.saveSettings} addAccount={b.addAccount} renameAccount={b.renameAccount} deleteAccount={b.deleteAccount} />}
      </View>

      {tab !== 'Settings' && <ControlDock d={data} setRunning={b.setRunning} closeAll={b.closeAll} />}

      <View style={s.tabBar}>
        {TABS.map((t) => {
          const on = tab === t;
          return (
            <TouchableOpacity key={t} style={[s.tab, on ? { backgroundColor: c.accent } : null]} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Icon name={TAB_ICON[t][on ? 0 : 1]} size={21} color={on ? c.onAccent : c.dim} />
              <Text numberOfLines={1} style={{ color: on ? c.onAccent : c.dim, fontWeight: on ? '800' : '600', fontSize: 10.5 }}>{TAB_LABEL[t]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

// Glass Aurora: two soft coloured lights behind the glass cards
function AuroraLights({ colors }: { colors: [string, string] }) {
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id="ga" cx="85%" cy="4%" r="60%"><Stop offset="0" stopColor={colors[0]} stopOpacity="0.75" /><Stop offset="1" stopColor={colors[0]} stopOpacity="0" /></RadialGradient>
        <RadialGradient id="gb" cx="0%" cy="45%" r="55%"><Stop offset="0" stopColor={colors[1]} stopOpacity="0.55" /><Stop offset="1" stopColor={colors[1]} stopOpacity="0" /></RadialGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#ga)" />
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#gb)" />
    </Svg>
  );
}

function Root() {
  const { c, s } = useTheme();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, sess) => setSession(sess));
    return () => sub.subscription.unsubscribe();
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {c.bgGrad && <LinearGradient colors={c.bgGrad} locations={[0, 0.45, 1]} start={{ x: 0.85, y: 0 }} end={{ x: 0.2, y: 1 }} style={StyleSheet.absoluteFill} />}
      {c.aurora && <AuroraLights colors={c.aurora} />}
      <SafeAreaView style={s.screen} edges={['top', 'bottom', 'left', 'right']}>
        <StatusBar barStyle={c.statusBar} backgroundColor={c.bg} />
        {!ready ? <ActivityIndicator style={{ flex: 1 }} color={c.accent} /> : session ? <Main /> : <Login />}
      </SafeAreaView>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Root />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
