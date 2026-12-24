import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { NativeIcon } from '@/components/glass';
import { SmallBtn } from '@/components/ops/kit';

export function Busy({ label, dark }: { label?: string; dark?: boolean }) {
  const t = useTheme();
  return (
    <View style={s.center}>
      <ActivityIndicator color={dark ? '#ffffff' : t.accent} />
      {label ? <Text style={{ color: dark ? '#bbbbbb' : t.muted, fontSize: 13 }}>{label}</Text> : null}
    </View>
  );
}

export type Action = { label: string; icon: any; sf: any; onPress: () => void };

export function Notice({ sf, icon, title, text, actions = [], dark }: { sf: any; icon: any; title?: string; text: string; actions?: Action[]; dark?: boolean }) {
  const t = useTheme();
  return (
    <View style={s.center}>
      <NativeIcon sf={sf} fallback={icon} size={46} color={dark ? '#bbbbbb' : t.muted} />
      {title ? <Text style={{ color: dark ? '#ffffff' : t.text, fontWeight: '700', fontSize: 16, textAlign: 'center' }}>{title}</Text> : null}
      <Text style={{ color: dark ? '#bbbbbb' : t.muted, textAlign: 'center' }}>{text}</Text>
      {actions.map((a, i) => (
        <SmallBtn key={a.label} variant={i ? undefined : 'primary'} icon={a.icon} sf={a.sf} label={a.label} onPress={a.onPress} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({ center: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 } });
