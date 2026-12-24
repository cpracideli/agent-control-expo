import React from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { useNow } from '@/lib/useNow';

const two = (n: number) => String(n).padStart(2, '0');

/** Duração da ligação pelo horário de início (não acumula erro em segundo plano). */
export function CallClock({ started, style }: { started: number; style?: StyleProp<TextStyle> }) {
  const sec = Math.max(0, Math.floor((useNow() - started) / 1000));
  const h = Math.floor(sec / 3600);
  return <Text style={style} maxFontSizeMultiplier={1.2}>{h ? h + ':' : ''}{two(Math.floor(sec / 60) % 60)}:{two(sec % 60)}</Text>;
}
