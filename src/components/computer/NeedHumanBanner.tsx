// Fluxo guiado "o bot precisa de você": assumir controle → (preencher do Cofre) → devolver ao bot; pular a qualquer momento.
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import { SmallBtn, kitStyles, mono } from '@/components/ops/kit';
import { T, formatMmSs, type Secret } from '@/lib/computer/api';

export type NeedInfo = {
  reason: string; bot: string; chatTitle: string; elapsedSec: number; remainingSec: number | null; progressPct: number | null;
  hasVaultStep: boolean; totalSteps: number; step: number; steps: string[];
};

type Props = {
  info: NeedInfo; compact?: boolean; busy: string; domain: string; topSecret: Secret | null;
  onTake: () => void; onFill: (s: Secret) => void; onManual: () => void; onDone: () => void; onSkip: () => void;
};

export default function NeedHumanBanner({ info, compact, busy, domain, topSecret, onTake, onFill, onManual, onDone, onSkip }: Props) {
  const ctas = (
    <View style={[kitStyles.wrap, { gap: 8 }]}>
      {info.step === 1 ? (
        <SmallBtn icon="hand-left-outline" label={T.takeControl} variant="primary" busy={busy === 'ctrl'} onPress={onTake} />
      ) : info.hasVaultStep && info.step === 2 && topSecret ? (
        <>
          <SmallBtn icon="key-outline" label={`Preencher ${topSecret.label || topSecret.name}`} variant="primary" busy={busy === 'fill'} onPress={() => onFill(topSecret)} />
          <SmallBtn label={compact ? 'Digitar' : 'Digitar eu mesmo'} onPress={onManual} />
        </>
      ) : (
        <Pressable disabled={busy === 'res'} onPress={onDone} style={({ pressed }) => [s.done, { opacity: busy === 'res' ? 0.5 : pressed ? 0.7 : 1 }]}>
          <Ionicons name="checkmark" size={15} color={theme.accentText} />
          <Text style={{ color: theme.accentText, fontWeight: '800', fontSize: 13 }}>Já fiz, devolver ao bot</Text>
        </Pressable>
      )}
      <Pressable disabled={busy === 'res'} onPress={onSkip} hitSlop={6} style={({ pressed }) => [s.skip, { opacity: busy === 'res' ? 0.5 : pressed ? 0.6 : 1 }]} accessibilityLabel={T.skip}>
        <Ionicons name="play-skip-forward" size={14} color={theme.text} />
        {!compact ? <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>{T.skip}</Text> : null}
      </Pressable>
    </View>
  );

  const timer = (
    <View style={[kitStyles.wrap, { gap: 4 }]}>
      <Ionicons name="time-outline" size={12} color={theme.muted} />
      <Text style={s.meta}>Esperando há {formatMmSs(info.elapsedSec)}</Text>
      {info.remainingSec !== null ? <Text style={s.meta}>· expira em {formatMmSs(info.remainingSec)}</Text> : null}
      <Text style={s.meta}>· passo {info.step}/{info.totalSteps}</Text>
    </View>
  );

  if (compact) {
    return (
      <View style={[s.box, s.compact]} accessibilityRole="alert">
        <View style={kitStyles.row}>
          <View style={s.ic}><Ionicons name="warning" size={15} color={theme.warn} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.title} numberOfLines={1}>{info.reason}</Text>
            {timer}
          </View>
        </View>
        {ctas}
      </View>
    );
  }

  return (
    <View style={s.box} accessibilityRole="alert">
      <View style={[kitStyles.row, { alignItems: 'flex-start' }]}>
        <View style={s.ic}><Ionicons name="warning" size={17} color={theme.warn} /></View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={s.title}>{T.needsYou}</Text>
          <Text style={s.why}>
            {info.reason}
            {domain ? <Text> em <Text style={{ fontFamily: mono }}>{domain}</Text></Text> : null}
            {info.bot ? <Text> · pedido por <Text style={{ fontWeight: '800' }}>{info.bot}</Text></Text> : null}
            {info.chatTitle ? <Text> no chat “{info.chatTitle}”</Text> : null}
          </Text>
          {timer}
        </View>
      </View>
      {info.progressPct !== null ? <View style={s.bar}><View style={[s.barFill, { width: `${info.progressPct}%` as any }]} /></View> : null}
      {ctas}
      <View style={[kitStyles.wrap, { gap: 10 }]}>
        {info.steps.map((lbl, idx) => {
          const n = idx + 1;
          const done = n < info.step, cur = n === info.step;
          return (
            <View key={lbl} style={[kitStyles.row, { gap: 5 }]}>
              <View style={[s.stepN, done && { backgroundColor: theme.ok, borderColor: theme.ok }, cur && { borderColor: theme.warn }]}>
                {done ? <Ionicons name="checkmark" size={11} color={theme.accentText} /> : <Text style={[s.stepNText, cur && { color: theme.warn }]}>{n}</Text>}
              </View>
              <Text style={[s.stepLbl, cur && { color: theme.text, fontWeight: '700' }]}>{lbl}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  box: { backgroundColor: theme.warn + '14', borderColor: theme.warn + '66', borderWidth: 1, borderRadius: 16, padding: 12, gap: 10 },
  compact: { backgroundColor: 'rgba(40,30,8,0.95)', padding: 10, gap: 8 },
  ic: { width: 30, height: 30, borderRadius: 15, backgroundColor: theme.warn + '26', alignItems: 'center', justifyContent: 'center' },
  title: { color: theme.text, fontWeight: '800', fontSize: 15 },
  why: { color: theme.text, fontSize: 13.5 },
  meta: { color: theme.muted, fontSize: 12 },
  bar: { height: 4, borderRadius: 2, backgroundColor: theme.border, overflow: 'hidden' },
  barFill: { height: 4, backgroundColor: theme.warn },
  done: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.ok, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  skip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: theme.cardAlt, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10 },
  stepN: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: theme.border, alignItems: 'center', justifyContent: 'center' },
  stepNText: { color: theme.muted, fontSize: 10.5, fontWeight: '800' },
  stepLbl: { color: theme.muted, fontSize: 12 },
});
