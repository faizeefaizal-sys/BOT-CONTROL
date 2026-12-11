// Shared UI pieces for the premium design: gradients, icons, equity sparkline, KPI tile.
import React, { useState } from 'react';
import { StyleProp, Text, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from './theme';

export const Icon = Ionicons;

export function Grad({ colors, style, children }: { colors: [string, string]; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  return (
    <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={style}>
      {children}
    </LinearGradient>
  );
}

// Smooth line with a soft fill under it. Measures its own width.
export function Sparkline({ data, height = 64, color, fill }: { data: number[]; height?: number; color: string; fill: string }) {
  const [w, setW] = useState(0);
  const pts = data.filter((x) => isFinite(x));
  let d = '', area = '';
  if (w > 0 && pts.length >= 2) {
    const lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1;
    const xy = pts.map((v, i) => [(i / (pts.length - 1)) * w, height - 4 - ((v - lo) / span) * (height - 8)]);
    d = `M${xy[0][0].toFixed(1)} ${xy[0][1].toFixed(1)}`;
    for (let i = 1; i < xy.length; i++) {
      const [x0, y0] = xy[i - 1], [x1, y1] = xy[i], mx = (x0 + x1) / 2;
      d += ` C${mx.toFixed(1)} ${y0.toFixed(1)} ${mx.toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    }
    area = `${d} L${w.toFixed(1)} ${height} L0 ${height} Z`;
  }
  return (
    <View style={{ height }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {!!d && (
        <Svg width={w} height={height}>
          <Defs>
            <SvgGradient id="spark" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={fill} stopOpacity={0.35} />
              <Stop offset="1" stopColor={fill} stopOpacity={0} />
            </SvgGradient>
          </Defs>
          <Path d={area} fill="url(#spark)" />
          <Path d={d} stroke={color} strokeWidth={2.5} fill="none" strokeLinecap="round" />
        </Svg>
      )}
    </View>
  );
}

export function Kpi({ icon, label, value, sub, color }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string; sub?: string; color?: string }) {
  const { c, s } = useTheme();
  return (
    <View style={[s.card, { flex: 1, padding: 12, gap: 4 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name={icon} size={14} color={color ?? c.accent} />
        <Text style={[s.label, { fontSize: 10 }]} numberOfLines={1}>{label}</Text>
      </View>
      <Text style={[s.text, { fontSize: 18, fontWeight: '800' }, color ? { color } : null]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {!!sub && <Text style={[s.dim, { fontSize: 11 }]} numberOfLines={1}>{sub}</Text>}
    </View>
  );
}
