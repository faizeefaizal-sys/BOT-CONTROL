// Colour modes (v1.73): Glass Aurora (default), Obsidian Gold, Terminal Pro, Swiss Light. The choice is saved on the phone.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type Mode = 'aurora' | 'obsidian' | 'terminal' | 'swiss';
export type Palette = {
  name: string; statusBar: 'light-content' | 'dark-content';
  bg: string; card: string; card2: string; line: string; text: string; dim: string;
  green: string; red: string; amber: string; accent: string; onAccent: string; onColor: string;
  grad: [string, string];          // hero card
  heroText: string;                // text on the hero
  heroDim: string;
  goGrad: [string, string];        // Start button
  stopGrad: [string, string];      // Stop button
  bgGrad?: [string, string, string]; // optional screen background gradient (top to bottom)
  glow?: string;                   // optional glow colour around the main cards
  aurora?: [string, string];       // v1.73: two soft background lights (Glass Aurora)
  radius: number;                  // card corner radius
  mono?: boolean;                  // monospace numbers (Terminal Pro)
};

// v1.73 design: Glass Aurora layout, four colour sets
export const PALETTES: Record<Mode, Palette> = {
  aurora: {
    name: 'Glass Aurora', statusBar: 'light-content',
    bg: '#070B1A', card: 'rgba(255,255,255,0.06)', card2: 'rgba(255,255,255,0.10)', line: 'rgba(255,255,255,0.13)',
    text: '#EAF0FF', dim: '#9AA6C8',
    green: '#6EE7B7', red: '#FDA4AF', amber: '#FCD34D', accent: '#7DD3FC', onAccent: '#0B1020', onColor: '#FFFFFF',
    grad: ['rgba(255,255,255,0.10)', 'rgba(255,255,255,0.04)'], heroText: '#EAF0FF', heroDim: '#9AA6C8',
    goGrad: ['#0E7490', '#4338CA'], stopGrad: ['#BE185D', '#E11D48'],
    aurora: ['#3B2A8F', '#0E6E7A'], radius: 24,
  },
  obsidian: {
    name: 'Obsidian Gold', statusBar: 'light-content',
    bg: '#0B0A08', card: '#13110D', card2: '#1B1812', line: '#2E2719', text: '#F3EEE4', dim: '#A89E8C',
    green: '#6FCF97', red: '#F2A097', amber: '#E5C07B', accent: '#D9B26F', onAccent: '#17130B', onColor: '#17130B',
    grad: ['#1A160F', '#13110D'], heroText: '#F3EEE4', heroDim: '#A89E8C',
    goGrad: ['#C9A25A', '#E5C79A'], stopGrad: ['#E8968C', '#F2A097'],
    aurora: ['#3A2C12', '#1E1609'], radius: 22,
  },
  terminal: {
    name: 'Terminal Pro', statusBar: 'light-content',
    bg: '#0A0C0F', card: '#101419', card2: '#161B21', line: '#1E232A', text: '#E6E8EB', dim: '#8B939E',
    green: '#5FD39A', red: '#FF8C8C', amber: '#FFC170', accent: '#FF9F1C', onAccent: '#0A0C0F', onColor: '#0A0C0F',
    grad: ['#101419', '#101419'], heroText: '#E6E8EB', heroDim: '#8B939E',
    goGrad: ['#FF9F1C', '#FFB347'], stopGrad: ['#FF8C8C', '#FF6B6B'],
    radius: 6, mono: true,
  },
  swiss: {
    name: 'Swiss Light', statusBar: 'dark-content',
    bg: '#F5F5F2', card: '#FFFFFF', card2: '#EFEFEA', line: '#E3E3DE', text: '#111214', dim: '#4A4D52',
    green: '#1E7A47', red: '#B3241B', amber: '#9A6700', accent: '#1F3FD9', onAccent: '#FFFFFF', onColor: '#FFFFFF',
    grad: ['#FFFFFF', '#FFFFFF'], heroText: '#111214', heroDim: '#4A4D52',
    goGrad: ['#111214', '#2A2C31'], stopGrad: ['#B3241B', '#C2261D'],
    radius: 22,
  },
};
export const MODES: Mode[] = ['aurora', 'obsidian', 'terminal', 'swiss'];
// older saved choices map to the nearest new look
const LEGACY: Record<string, Mode> = { ai: 'aurora', dark: 'aurora', gold: 'obsidian', light: 'swiss' };
const NUM_FONT = Platform.select({ ios: 'Menlo', default: 'monospace' });

export const makeStyles = (c: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bgGrad || c.aurora ? 'transparent' : c.bg },
  pad: { padding: 16, gap: 14, paddingBottom: 28 },
  card: { backgroundColor: c.card, borderRadius: c.radius, padding: 16, borderWidth: 1, borderColor: c.line,
    ...(c.glow ? { shadowColor: c.glow, shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 0 }, elevation: 3 } : {}) },
  hero: { backgroundColor: c.card, borderRadius: c.radius + 4, padding: 18, borderWidth: 1, borderColor: c.accent + '55',
    ...(c.glow ? { shadowColor: c.glow, shadowOpacity: 0.45, shadowRadius: 22, shadowOffset: { width: 0, height: 0 }, elevation: 10 } : {}) },
  h1: { color: c.text, fontSize: 22, fontWeight: '800', letterSpacing: 0.2 },
  section: { color: c.text, fontSize: 16, fontWeight: '800', marginTop: 8 },
  label: { color: c.dim, fontSize: 11.5, textTransform: 'uppercase', letterSpacing: 0.8, fontWeight: '700' },
  big: { color: c.text, fontSize: 32, fontWeight: c.mono ? '600' : '800', letterSpacing: c.mono ? 0 : -0.5, ...(c.mono ? { fontFamily: NUM_FONT } : {}) },
  text: { color: c.text, fontSize: 15 },
  dim: { color: c.dim, fontSize: 13, lineHeight: 18 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  btn: { borderRadius: Math.min(16, c.radius + 4), paddingVertical: 15, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: c.onColor, fontSize: 16, fontWeight: '800' },
  ghostBtn: { borderRadius: Math.min(16, c.radius + 4), paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: c.line, backgroundColor: c.card },
  ghostText: { color: c.text, fontSize: 15, fontWeight: '700' },
  input: { backgroundColor: c.card2, borderColor: c.line, borderWidth: 1, borderRadius: Math.min(14, c.radius + 2), color: c.text, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 },
  logo: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  logoText: { color: c.heroText, fontWeight: '900', fontSize: 14, letterSpacing: 0.5 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1 },
  badge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: '#ffffff', fontWeight: '800', fontSize: 11, letterSpacing: 0.5 },
  tabBar: { flexDirection: 'row', marginHorizontal: 12, marginBottom: 10, padding: 6, borderRadius: c.radius + 2, backgroundColor: c.card, borderWidth: 1, borderColor: c.line },
  tab: { flex: 1, paddingVertical: 7, borderRadius: Math.max(4, c.radius - 6), alignItems: 'center', gap: 2 },
  dock: { flexDirection: 'row', gap: 10, marginHorizontal: 12, marginBottom: 8, alignItems: 'stretch' },
});

export type Styles = ReturnType<typeof makeStyles>;
type Ctx = { mode: Mode; setMode: (m: Mode) => void; c: Palette; s: Styles;
  confirmLive: boolean; setConfirmLive: (v: boolean) => void };   // ask before starting on a LIVE account (off = one tap)
const ThemeCtx = createContext<Ctx | null>(null);
const KEY = 'bc_theme_mode';
const KEY_CONFIRM = 'bc_confirm_live';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<Mode>('aurora');
  const [confirmLive, setConfirmState] = useState<boolean>(false);
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => { if (!v) return; if ((MODES as string[]).includes(v)) setModeState(v as Mode); else if (LEGACY[v]) setModeState(LEGACY[v]); }).catch(() => {});
    AsyncStorage.getItem(KEY_CONFIRM).then((v) => { if (v === '1') setConfirmState(true); }).catch(() => {});
  }, []);
  const setMode = useCallback((m: Mode) => { setModeState(m); AsyncStorage.setItem(KEY, m).catch(() => {}); }, []);
  const setConfirmLive = useCallback((v: boolean) => { setConfirmState(v); AsyncStorage.setItem(KEY_CONFIRM, v ? '1' : '0').catch(() => {}); }, []);
  const value = useMemo(() => ({ mode, setMode, c: PALETTES[mode], s: makeStyles(PALETTES[mode]), confirmLive, setConfirmLive }),
    [mode, setMode, confirmLive, setConfirmLive]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export function useTheme(): Ctx {
  const v = useContext(ThemeCtx) as Ctx | null;
  if (!v) throw new Error('useTheme must be used inside ThemeProvider');
  return v;
}

export const money = (n: number | null | undefined) =>
  n == null ? '–' : (n < 0 ? '-' : '') + Math.abs(Number(n)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pnlColor = (c: Palette, n: number | null | undefined) => (n == null || Number(n) === 0 ? c.text : Number(n) > 0 ? c.green : c.red);
