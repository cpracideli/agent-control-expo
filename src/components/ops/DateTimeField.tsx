// Campo de data/hora simples e multiplataforma (sem módulo nativo): atalhos + digitação "AAAA-MM-DD HH:mm".
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { theme } from '@/constants/theme';
import { Chip } from './kit';

const pad = (n: number) => String(n).padStart(2, '0');
export const toLocalText = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const parseLocalText = (t: string): string => {
  const m = t.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/);
  if (!m) return '';
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
};

// value/onChange trabalham em ISO (ou '' quando vazio).
export default function DateTimeField({ value, onChange, disabled }: { value: string; onChange: (iso: string) => void; disabled?: boolean }) {
  const [text, setText] = useState(toLocalText(value));
  useEffect(() => { setText(toLocalText(value)); }, [value]);
  const shortcut = (d: Date) => { onChange(d.toISOString()); };
  const inHours = (h: number) => new Date(Date.now() + h * 3600e3);
  const at = (days: number, hour: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
  const bad = text.trim() !== '' && !parseLocalText(text);
  return (
    <View style={{ gap: 6 }}>
      <TextInput value={text} editable={!disabled} onChangeText={(t) => { setText(t); onChange(parseLocalText(t)); }} placeholder="AAAA-MM-DD HH:mm"
        placeholderTextColor={theme.muted} autoCapitalize="none" autoCorrect={false} keyboardType="numbers-and-punctuation"
        style={[s.input, bad && { borderColor: theme.danger, borderWidth: 1 }]} accessibilityLabel="Data e hora" />
      <View style={s.row}>
        <Chip label="+1 h" onPress={() => !disabled && shortcut(inHours(1))} />
        <Chip label="Hoje 18h" onPress={() => !disabled && shortcut(at(0, 18))} />
        <Chip label="Amanhã 9h" onPress={() => !disabled && shortcut(at(1, 9))} />
        <Chip label="Limpar" onPress={() => !disabled && onChange('')} />
      </View>
      {bad ? <Text style={{ color: theme.danger, fontSize: 12 }}>Use o formato AAAA-MM-DD HH:mm (hora local).</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  input: { backgroundColor: theme.cardAlt, color: theme.text, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
