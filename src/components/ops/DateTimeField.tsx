// Campo de data/hora simples e multiplataforma (sem módulo nativo): atalhos + digitação "AAAA-MM-DD HH:mm".
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { Chip } from './kit';

const pad = (n: number) => String(n).padStart(2, '0');
export const toLocalText = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const parseLocalText = (txt: string): string => {
  const m = txt.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/);
  if (!m) return '';
  const y = +m[1];
  const mo = +m[2];
  const day = +m[3];
  const hh = +m[4];
  const mm = +m[5];
  const d = new Date(y, mo - 1, day, hh, mm);
  if (
    Number.isNaN(d.getTime()) ||
    d.getFullYear() !== y ||
    d.getMonth() !== mo - 1 ||
    d.getDate() !== day ||
    d.getHours() !== hh ||
    d.getMinutes() !== mm
  ) {
    return '';
  }
  return d.toISOString();
};

// value/onChange trabalham em ISO (ou '' quando vazio).
export default function DateTimeField({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (iso: string) => void;
  disabled?: boolean;
}) {
  const t = useTheme();
  const [text, setText] = useState(() => toLocalText(value));
  const lastEmittedRef = useRef<string>(value);

  useEffect(() => {
    if (value !== lastEmittedRef.current) {
      lastEmittedRef.current = value;
      setText(toLocalText(value));
    }
  }, [value]);

  const emitExternal = (iso: string) => {
    lastEmittedRef.current = iso;
    setText(toLocalText(iso));
    onChange(iso);
  };

  const shortcut = (d: Date) => {
    emitExternal(d.toISOString());
  };
  const inHours = (h: number) => new Date(Date.now() + h * 3600e3);
  const at = (days: number, hour: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  const bad = text.trim() !== '' && !parseLocalText(text);
  return (
    <View style={{ gap: 7 }}>
      <TextInput
        value={text}
        editable={!disabled}
        onChangeText={(val) => {
          setText(val);
          const parsed = parseLocalText(val);
          lastEmittedRef.current = parsed;
          onChange(parsed);
        }}
        placeholder="AAAA-MM-DD HH:mm"
        placeholderTextColor={t.muted}
        selectionColor={t.accent}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="numbers-and-punctuation"
        style={[
          s.input,
          { backgroundColor: t.sunken, color: t.text },
          bad && { borderColor: t.danger, borderWidth: 1 },
        ]}
        accessibilityLabel="Data e hora"
      />
      <View style={s.row}>
        <Chip label="+1 h" onPress={() => !disabled && shortcut(inHours(1))} />
        <Chip label="Hoje 18h" onPress={() => !disabled && shortcut(at(0, 18))} />
        <Chip label="Amanhã 9h" onPress={() => !disabled && shortcut(at(1, 9))} />
        <Chip label="Limpar" onPress={() => !disabled && emitExternal('')} />
      </View>
      {bad ? (
        <Text style={{ color: t.danger, fontSize: 12 }}>
          Use o formato AAAA-MM-DD HH:mm (hora local).
        </Text>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  input: { borderRadius: 14, paddingHorizontal: 13, paddingVertical: 11, fontSize: 15 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
