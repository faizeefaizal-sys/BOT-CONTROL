// Colour modes: Futuristic AI (default), Dark, Light, Gold. The choice is saved on the phone.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type Mode = 'ai' | 'dark' | 'light' | 'gold';
export type Palette = {
  name: string; statusBar: 'light-content' | 'dark-content';
  bg: string; card: string; card2: string; line: string; text: string; dim: string;
  green: string; red: string; amber: string; accent: string; onAccent: string; onColor: string;
  grad: [string, string];          // hero / primary gradient
  heroText: string;                // text on the gradient
  heroDim: string;
  goGrad: [string, string];        // Start button
  stopGrad: [string, string];      // Stop button
  bgGrad?: [string, string, string]; // optional screen background gradient (top to bottom)
  glow?: string;                   // optional glow colour around the main cards
};

export const PALETTES: Record<Mode, Palette> = {
  ai: {
    name: 'Futuristic AI', statusBar: 'light-content',
    bg: '#06031A', card: '#120B2E', card2: '#1B1242', line: '#2F2466', text: '#EEEAFF', dim: '#9C93C9',
    green: '#5CFFC4', red: '#FF5C8A', amber: '#FFC857', accent: '#00F0FF', onAccent: '#05030F', onColor: '#FFFFFF',
    grad: ['#1E3FB8', '#6D28D9'], heroText: '#FFFFFF', heroDim: 'rgba(236,232,255,0.75)',
    goGrad: ['#00D4FF', '#7C3AED'], stopGrad: ['#FF3DCB', '#FF5C8A'],
    bgGrad: ['#2A0D5C', '#0B0620', '#05030F'], glow: '#00F0FF',
  },
  dark: {
    name: 'Dark', statusBar: 'light-content',
    bg: '#070A12', card: '#0F1422', card2: '#171E30', line: '#232B40', text: '#F3F5FA', dim: '#8A93A8',
    green: '#22C55E', red: '#F05252', amber: '#F5A524', accent: '#6C8CFF', onAccent: '#FFFFFF', onColor: '#FFFFFF',
    grad: ['#3B5BFF', '#8B5CF6'], heroText: '#FFFFFF', heroDim: 'rgba(255,255,255,0.72)',
    goGrad: ['#22C55E', '#16A34A'], stopGrad: ['#F05252', '#C2263F'],
  },
  light: {
    name: 'Light', statusBar: 'dark-content',
    bg: '#F3F5FB', card: '#FFFFFF', card2: '#EEF1F8', line: '#E1E6F0', text: '#0F172A', dim: '#64748B',
    green: '#16A34A', red: '#E11D48', amber: '#D97706', accent: '#4F46E5', onAccent: '#FFFFFF', onColor: '#FFFFFF',
    grad: ['#4F46E5', '#7C3AED'], heroText: '#FFFFFF', heroDim: 'rgba(255,255,255,0.78)',
    goGrad: ['#22C55E', '#15803D'], stopGrad: ['#F43F5E', '#BE123C'],
  },
  gold: {
    name: 'Gold', statusBar: 'light-content',
    bg: '#0A0806', card: '#15110A', card2: '#1F1910', line: '#352B1B', text: '#F8F1E2', dim: '#A8997A',
    green: '#4ADE80', red: '#F87171', amber: '#FBBF24', accent: '#D9AE3A', onAccent: '#1A1405', onColor: '#1A1405',
    grad: ['#F2CC63', '#A97B12'], heroText: '#1A1405', heroDim: 'rgba(26,20,5,0.72)',
    goGrad: ['#4ADE80', '#16A34A'], stopGrad: ['#F87171', '#C2263F'],
  },
};
export const MODES: Mode[] = ['ai', 'dark', 'light', 'gold'];

export const makeStyles = (c: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bgGrad ? 'transparent' : c.bg },
  pad: { padding: 16, gap: 14, paddingBottom: 28 },
  card: { backgroundColor: c.card, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: c.line,
    ...(c.glow ? { shadowColor: c.glow, shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 0 }, elevation: 3 } : {}) },
  hero: { backgroundColor: c.card, borderRadius: 24, padding: 18, borderWidth: 1, borderColor: c.accent + '55',
    ...(c.glow ? { shadowColor: c.glow, shadowOpacity: 0.45, shadowRadius: 22, shadowOffset: { width: 0, height: 0 }, elevation: 10 } : {}) },
  h1: { color: c.text, fontSize: 22, fontWeight: '800', letterSpacing: 0.2 },
  section: { color: c.text, fontSize: 16, fontWeight: '800', marginTop: 8 },
  label: { color: c.dim, fontSize: 11.5, textTransform: 'uppercase', letterSpacing: 0.8, fontWeight: '700' },
  big: { color: c.text, fontSize: 32, fontWeight: '800', letterSpacing: -0.5 },
  text: { color: c.text, fontSize: 15 },
  dim: { color: c.dim, fontSize: 13, lineHeight: 18 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  btn: { borderRadius: 16, paddingVertical: 15, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: c.onColor, fontSize: 16, fontWeight: '800' },
  ghostBtn: { borderRadius: 16, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: c.line, backgroundColor: c.card },
  ghostText: { color: c.text, fontSize: 15, fontWeight: '700' },
  input: { backgroundColor: c.card2, borderColor: c.line, borderWidth: 1, borderRadius: 14, color: c.text, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 },
  logo: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  logoText: { color: c.heroText, fontWeight: '900', fontSize: 14, letterSpacing: 0.5 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1 },
  badge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: '#ffffff', fontWeight: '800', fontSize: 11, letterSpacing: 0.5 },
  tabBar: { flexDirection: 'row', marginHorizontal: 12, marginBottom: 10, padding: 6, borderRadius: 22, backgroundColor: c.card, borderWidth: 1, borderColor: c.line },
  tab: { flex: 1, paddingVertical: 7, borderRadius: 16, alignItems: 'center', gap: 2 },
  dock: { flexDirection: 'row', gap: 10, marginHorizontal: 12, marginBottom: 8, alignItems: 'stretch' },
});

export type Styles = ReturnType<typeof makeStyles>;
type Ctx = { mode: Mode; setMode: (m: Mode) => void; c: Palette; s: Styles;
  confirmLive: boolean; setConfirmLive: (v: boolean) => void };   // ask before starting on a LIVE account (off = one tap)
const ThemeCtx = createContext<Ctx | null>(null);
const KEY = 'bc_theme_mode';
const KEY_CONFIRM = 'bc_confirm_live';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<Mode>('ai');
  const [confirmLive, setConfirmState] = useState<boolean>(false);
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => { if (v === 'ai' || v === 'dark' || v === 'light' || v === 'gold') setModeState(v); }).catch(() => {});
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
