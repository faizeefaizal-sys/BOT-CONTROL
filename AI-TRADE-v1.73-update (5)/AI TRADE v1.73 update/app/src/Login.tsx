import React, { useState } from 'react';
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { supabase } from './supabase';
import { MODES, PALETTES, useTheme } from './theme';
import { Grad } from './ui';

export default function Login() {
  const { c, s, mode, setMode } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    setBusy(true); setErr('');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) setErr(error.message);
    setBusy(false);
  };
  return (
    <View style={[s.screen, { justifyContent: 'center', padding: 24, gap: 14 }]}>
      <Grad colors={c.grad} style={[s.logo, { width: 64, height: 64, borderRadius: 20 }]}><Text style={[s.logoText, { fontSize: 22 }]}>AI</Text></Grad>
      <Text style={[s.h1, { fontSize: 28 }]}>AI TRADE{'\n'}Control Center</Text>
      <Text style={s.dim}>Sign in to monitor and control your MT5 EA.</Text>
      <TextInput style={s.input} placeholder="Email" placeholderTextColor={c.dim} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={s.input} placeholder="Password" placeholderTextColor={c.dim} secureTextEntry value={password} onChangeText={setPassword} />
      {!!err && <Text style={{ color: c.red }}>{err}</Text>}
      <TouchableOpacity onPress={submit} disabled={busy} activeOpacity={0.88}>
        <Grad colors={c.grad} style={s.btn}>
          {busy ? <ActivityIndicator color={c.heroText} /> : <Text style={[s.btnText, { color: c.heroText }]}>Sign in</Text>}
        </Grad>
      </TouchableOpacity>
      <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', marginTop: 8 }}>
        {MODES.map((m) => (
          <TouchableOpacity key={m} onPress={() => setMode(m)}
            style={[s.chip, { flexDirection: 'row', alignItems: 'center', gap: 6, borderColor: mode === m ? c.accent : c.line }]}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: PALETTES[m].accent, borderWidth: 1, borderColor: PALETTES[m].line }} />
            <Text style={{ color: mode === m ? c.text : c.dim, fontWeight: '600' }}>{PALETTES[m].name}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}
