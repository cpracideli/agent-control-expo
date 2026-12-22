// Fluxo guiado "o bot precisa de você": assumir controle → (preencher do Cofre) → devolver ao bot; pular a qualquer momento.
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, type ThemeColors } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic } from '@/components/glass';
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
  const t = useTheme();
  const s = useMemo(() => makeStyles(t), [t]);

  const ctas = (
    <View style={[kitStyles.wrap, { gap: 8 }]}>
      {info.step === 1 ? (
        <SmallBtn icon="hand-left-outline" sf="hand.raised" label={T.takeControl} variant="primary" busy={busy === 'ctrl'} onPress={onTake} />
      ) : info.hasVaultStep && info.step === 2 && topSecret ? (
        <>
          <SmallBtn icon="key-outline" sf="key" label={`Preencher ${topSecret.label || topSecret.name}`} variant="primary" busy={busy === 'fill'} onPress={() => onFill(topSecret)} />
          <SmallBtn label={compact ? 'Digitar' : 'Digitar eu mesmo'} onPress={onManual} />
        </>
      ) : (
        <Pressable
          disabled={busy === 'res'}
          onPress={() => { haptic.success(); onDone(); }}
          style={({ pressed }) => [s.done, { opacity: busy === 'res' ? 0.5 : pressed ? 0.78 : 1 }]}
        >
          <NativeIcon sf="checkmark" fallback="checkmark" size={14} color={t.accentText} weight="bold" />
          <Text style={{ color: t.accentText, fontWeight: '700', fontSize: 13 }}>Já fiz, devolver ao bot</Text>
        </Pressable>
      )}
      <Pressable
        disabled={busy === 'res'}
        onPress={() => { haptic.light(); onSkip(); }}
        hitSlop={6}
        style={({ pressed }) => [s.skip, { opacity: busy === 'res' ? 0.5 : pressed ? 0.65 : 1 }]}
        accessibilityLabel={T.skip}
      >
        <NativeIcon sf="forward.end.fill" fallback="play-skip-forward" size={13} color={t.text} />
        {!compact ? <Text style={{ color: t.text, fontWeight: '600', fontSize: 13 }}>{T.skip}</Text> : null}
      </Pressable>
    </View>
  );

  const timer = (
    <View style={[kitStyles.wrap, { gap: 4 }]}>
      <NativeIcon sf="clock" fallback="time-outline" size={12} color={t.muted} />
      <Text style={s.meta}>Esperando há {formatMmSs(info.elapsedSec)}</Text>
      {info.remainingSec !== null ? <Text style={s.meta}>· expira em {formatMmSs(info.remainingSec)}</Text> : null}
      <Text style={s.meta}>· passo {info.step}/{info.totalSteps}</Text>
    </View>
  );

  if (compact) {
    return (
      <GlassSurface style={[s.box, s.compact]} tintColor={t.warn + '1f'} accessibilityRole="alert">
        <View style={kitStyles.row}>
          <View style={s.ic}><NativeIcon sf="exclamationmark.triangle.fill" fallback="warning" size={15} color={t.warn} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.title} numberOfLines={1}>{info.reason}</Text>
            {timer}
          </View>
        </View>
        {ctas}
      </GlassSurface>
    );
  }

  return (
    <View style={s.box} accessibilityRole="alert">
      <View style={[kitStyles.row, { alignItems: 'flex-start' }]}>
        <View style={s.ic}><NativeIcon sf="exclamationmark.triangle.fill" fallback="warning" size={16} color={t.warn} /></View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={s.title}>{T.needsYou}</Text>
          <Text style={s.why}>
            {info.reason}
            {domain ? <Text> em <Text style={{ fontFamily: mono }}>{domain}</Text></Text> : null}
            {info.bot ? <Text> · pedido por <Text style={{ fontWeight: '700' }}>{info.bot}</Text></Text> : null}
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
              <View style={[s.stepN, done && { backgroundColor: t.ok, borderColor: t.ok }, cur && { borderColor: t.warn }]}>
                {done ? (
                  <NativeIcon sf="checkmark" fallback="checkmark" size={10} color={t.accentText} weight="bold" />
                ) : (
                  <Text style={[s.stepNText, cur && { color: t.warn }]}>{n}</Text>
                )}
              </View>
              <Text style={[s.stepLbl, cur && { color: t.text, fontWeight: '700' }]}>{lbl}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const makeStyles = (t: ThemeColors) =>
  StyleSheet.create({
    box: {
      backgroundColor: t.warn + '16',
      borderColor: t.warn + '55',
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: t.radius,
      padding: 14,
      gap: 10,
    },
    compact: {
      padding: 12,
      gap: 8,
      borderRadius: 20,
      borderColor: t.warn + '66',
    },
    ic: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: t.warn + '26',
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { color: t.text, fontWeight: '700', fontSize: 15, letterSpacing: -0.2 },
    why: { color: t.text, fontSize: 13.5, lineHeight: 19 },
    meta: { color: t.muted, fontSize: 12 },
    bar: { height: 4, borderRadius: 2, backgroundColor: t.sunken, overflow: 'hidden' },
    barFill: { height: 4, backgroundColor: t.warn },
    done: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: t.ok,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 999,
    },
    skip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: t.sunken,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 999,
    },
    stepN: {
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepNText: { color: t.muted, fontSize: 10.5, fontWeight: '700' },
    stepLbl: { color: t.muted, fontSize: 12 },
  });
