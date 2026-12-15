// One-hand control dock (bottom of every tab): big Start / Stop + Close all, with vibration feedback.
import React from 'react';
import { Platform, Text, TouchableOpacity, View } from 'react-native';
import { Alert } from './alert';
import * as Haptics from 'expo-haptics';
import { BotData } from './useBot';
import { useTheme } from './theme';
import { Grad, Icon } from './ui';

const buzz = (kind: 'go' | 'stop' | 'warn') => {
  try {
    if (Platform.OS === 'web') return;                // no vibration in the web app
    if (kind === 'warn') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    else Haptics.impactAsync(kind === 'go' ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  } catch { /* no vibration on this device */ }
};

export function useRunToggle(d: BotData, setRunning: (r: boolean) => Promise<void>) {
  const { confirmLive } = useTheme();
  const mode = (d.state.account_mode ?? '').toLowerCase();
  return () => {
    const next = !d.bot.running;
    const go = () => {
      buzz(next ? 'go' : 'stop');
      setRunning(next).catch((e: any) => Alert.alert('Could not change', e?.message ?? String(e)));
    };
    if (next && mode === 'live' && confirmLive)
      return Alert.alert('Start on a LIVE account?', `${d.bot.name} is a real-money account. The EA will open real trades.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Start on live', style: 'destructive', onPress: go },
      ]);
    go();
  };
}

export function ControlDock({ d, setRunning, closeAll }: { d: BotData; setRunning: (r: boolean) => Promise<void>; closeAll: () => void }) {
  const { c, s } = useTheme();
  const tap = useRunToggle(d, setRunning);
  const running = d.bot.running;
  const pending = d.online && running !== d.state.ea_running;
  const open = d.positions.length;
  const sub = pending ? (running ? 'Starting… waiting for the EA' : 'Stopping… waiting for the EA')
    : running ? 'Running · tap to stop new trades' : 'Stopped · tap to start trading';
  const confirmClose = () => {
    buzz('warn');
    Alert.alert('Close all positions?', open ? `${open} open position${open > 1 ? 's' : ''} will be closed on the EA's next sync (about 5 seconds).` : 'There are no open positions right now.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Close all', style: 'destructive', onPress: closeAll },
    ]);
  };
  return (
    <View style={s.dock}>
      <TouchableOpacity onPress={tap} activeOpacity={0.88} style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={running ? 'Stop EA' : 'Start EA'}>
        <Grad colors={running ? c.stopGrad : c.goGrad} style={{ borderRadius: 20, paddingVertical: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.18)', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={running ? 'stop' : 'play'} size={20} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '900' }}>{running ? 'Stop EA' : 'Start EA'}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12, fontWeight: '600' }} numberOfLines={1}>{sub}</Text>
          </View>
        </Grad>
      </TouchableOpacity>
      <TouchableOpacity onPress={confirmClose} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="Close all positions"
        style={{ width: 78, borderRadius: 20, borderWidth: 1.5, borderColor: c.red, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
        <Icon name="close-circle" size={22} color={c.red} />
        <Text style={{ color: c.red, fontSize: 11, fontWeight: '800' }}>Close all</Text>
        {open > 0 && <Text style={{ color: c.dim, fontSize: 10, fontWeight: '700' }}>{open} open</Text>}
      </TouchableOpacity>
    </View>
  );
}

export default ControlDock;
