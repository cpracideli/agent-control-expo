import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, RefreshControl, ViewStyle, TextInputProps } from 'react-native';
import { theme } from '@/constants/theme';

export function Screen({ children, scroll = true, onRefresh, refreshing = false, style }: { children: React.ReactNode; scroll?: boolean; onRefresh?: () => void; refreshing?: boolean; style?: ViewStyle }) {
  if (!scroll) return <View style={[s.screen, style]}>{children}</View>;
  return (
    <ScrollView style={s.screen} contentContainerStyle={[{ padding: theme.space * 1.5, gap: theme.space }, style]}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} /> : undefined}>
      {children}
    </ScrollView>
  );
}
export const Card = ({ children, style }: { children: React.ReactNode; style?: ViewStyle }) => <View style={[s.card, style]}>{children}</View>;
export const H1 = ({ children }: { children: React.ReactNode }) => <Text style={s.h1}>{children}</Text>;
export const Muted = ({ children, style }: { children: React.ReactNode; style?: any }) => <Text style={[s.muted, style]}>{children}</Text>;
export const T = ({ children, style, numberOfLines }: { children: React.ReactNode; style?: any; numberOfLines?: number }) => <Text numberOfLines={numberOfLines} style={[s.text, style]}>{children}</Text>;
export function Button({ label, onPress, variant = 'primary', disabled, busy }: { label: string; onPress: () => void; variant?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; busy?: boolean }) {
  const bg = variant === 'primary' ? theme.accent : variant === 'danger' ? theme.danger : theme.cardAlt;
  const fg = variant === 'ghost' ? theme.text : theme.accentText;
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} style={({ pressed }) => [s.btn, { backgroundColor: bg, opacity: pressed || disabled ? 0.6 : 1 }]}>
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }]}>{label}</Text>}
    </Pressable>
  );
}
export const Input = (p: TextInputProps) => <TextInput placeholderTextColor={theme.muted} {...p} style={[s.input, p.style]} />;
export const Loading = () => <View style={{ padding: 40 }}><ActivityIndicator color={theme.accent} /></View>;
export const ErrorBox = ({ message }: { message: string }) => <Card><Text style={{ color: theme.danger }}>{message}</Text></Card>;

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  card: { backgroundColor: theme.card, borderRadius: theme.radius, padding: theme.space * 1.2, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border, gap: 6 },
  h1: { color: theme.text, fontSize: 26, fontWeight: '800' },
  muted: { color: theme.muted, fontSize: 14 },
  text: { color: theme.text, fontSize: 16 },
  btn: { paddingVertical: 13, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center' },
  btnText: { fontWeight: '700', fontSize: 16 },
  input: { backgroundColor: theme.cardAlt, color: theme.text, borderRadius: 12, padding: 13, fontSize: 16 },
});
