// Ligação WhatsApp recebida / em andamento. Monte uma vez em um layout (ex.: (app)/_layout) para
// receber chamadas em qualquer tela. Nesta versão nativa não há áudio ao vivo (veja Calls.tsx).
import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon } from '@/components/glass';
import { formatDuration, formatPeer, useRingHaptics, useWaCalls, waActions } from '@/lib/calls/wacalls';
import { SmallBtn } from '@/components/ops/kit';

export default function WaCallsGlobal() {
  const t = useTheme();
  const wa = useWaCalls(true);
  const insets = useSafeAreaInsets();
  const [nowMs, setNowMs] = useState(() => Date.now());
  useRingHaptics(Boolean(wa.incoming));

  useEffect(() => {
    if (!wa.activeCall) return undefined;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [wa.activeCall]);

  useEffect(() => {
    if (!wa.notice) return undefined;
    const id = setTimeout(() => waActions.clearNotice(), 4000);
    return () => clearTimeout(id);
  }, [wa.notice]);

  const inc = wa.incoming;
  const ac = wa.activeCall;

  return (
    <>
      <Modal visible={Boolean(inc)} transparent animationType="fade" onRequestClose={() => waActions.rejectIncoming()} statusBarTranslucent>
        <View
          style={[
            s.wrap,
            {
              backgroundColor: t.isDark ? 'rgba(0,0,0,0.92)' : 'rgba(242,242,247,0.95)',
              paddingTop: insets.top + 24,
              paddingBottom: insets.bottom + 24,
            },
          ]}
        >
          <View style={[s.avatarBadge, { backgroundColor: t.ok + '22', borderColor: t.ok + '55' }]}>
            <NativeIcon sf="phone.arrow.down.left" fallback="call-outline" size={32} color={t.ok} weight="semibold" />
          </View>
          <Text style={[s.kicker, { color: t.muted }]}>Chamada recebida · WhatsApp</Text>
          <Text style={[s.peer, { color: t.text }]}>{formatPeer(inc?.peer)}</Text>
          <Text style={[s.note, { color: t.muted }]}>Áudio ao vivo ainda não é suportado no app nativo.</Text>
          <View style={s.actions}>
            <SmallBtn variant="danger" icon="close" sf="phone.down.fill" label="Recusar" onPress={() => waActions.rejectIncoming()} />
            <SmallBtn variant="primary" icon="call" sf="phone.fill" label="Atender" onPress={() => waActions.acceptIncoming()} />
          </View>
        </View>
      </Modal>
      {ac ? (
        <GlassSurface style={[s.banner, { top: insets.top + 8, borderColor: t.ok + '66' }]}>
          <View style={[s.dot, { backgroundColor: t.ok }]} />
          <Text style={{ color: t.text, flex: 1, fontWeight: '700', fontSize: 14 }} numberOfLines={1}>
            {formatPeer(ac.peer)} · {ac.connectedAt ? formatDuration(Math.max(0, nowMs - ac.connectedAt)) : ac.status}
          </Text>
          <SmallBtn variant="danger" icon="call" sf="phone.down.fill" label="Desligar" onPress={() => waActions.hangupCall()} />
        </GlassSurface>
      ) : wa.notice ? (
        <GlassSurface style={[s.banner, { top: insets.top + 8, borderColor: t.border }]}>
          <NativeIcon sf="phone.fill" fallback="call-outline" size={15} color={t.accent} />
          <Text style={{ color: t.text, flex: 1, fontWeight: '500', fontSize: 13.5 }} numberOfLines={2}>
            {wa.notice}
          </Text>
        </GlassSurface>
      ) : null}
    </>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 24 },
  avatarBadge: { width: 72, height: 72, borderRadius: 36, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  kicker: { fontSize: 14, fontWeight: '600' },
  peer: { fontSize: 28, fontWeight: '700', textAlign: 'center', letterSpacing: -0.5 },
  note: { fontSize: 13, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 16, marginTop: 20 },
  banner: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, borderWidth: 1, zIndex: 98 },
  dot: { width: 9, height: 9, borderRadius: 5 },
});
