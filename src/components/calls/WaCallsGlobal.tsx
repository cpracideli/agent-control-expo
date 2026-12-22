// Ligação WhatsApp recebida / em andamento. Monte uma vez em um layout (ex.: (app)/_layout) para
// receber chamadas em qualquer tela. Nesta versão nativa não há áudio ao vivo (veja Calls.tsx).
import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '@/constants/theme';
import { formatDuration, formatPeer, useRingHaptics, useWaCalls, waActions } from '@/lib/calls/wacalls';
import { SmallBtn, ToastHost, useToast } from '@/components/ops/kit';

function Notice() {
  const wa = useWaCalls(false);
  const toast = useToast();
  useEffect(() => { if (wa.notice) { toast(wa.notice); waActions.clearNotice(); } }, [wa.notice, toast]);
  return null;
}

export default function WaCallsGlobal() {
  const wa = useWaCalls(true);
  const insets = useSafeAreaInsets();
  const [, tick] = useState(0);
  useRingHaptics(Boolean(wa.incoming));
  useEffect(() => {
    if (!wa.activeCall) return undefined;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [wa.activeCall]);
  const inc = wa.incoming;
  const ac = wa.activeCall;
  return (
    <ToastHost>
      <Notice />
      <Modal visible={Boolean(inc)} transparent animationType="fade" onRequestClose={() => waActions.rejectIncoming()} statusBarTranslucent>
        <View style={[s.wrap, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
          <Text style={s.kicker}>Chamada recebida · WhatsApp</Text>
          <Text style={s.peer}>{formatPeer(inc?.peer)}</Text>
          <Text style={s.note}>Áudio ao vivo ainda não é suportado no app nativo.</Text>
          <View style={s.actions}>
            <SmallBtn variant="danger" icon="close" label="Recusar" onPress={() => waActions.rejectIncoming()} />
            <SmallBtn variant="primary" icon="call" label="Atender" onPress={() => waActions.acceptIncoming()} />
          </View>
        </View>
      </Modal>
      {ac ? (
        <View style={[s.banner, { top: insets.top + 6 }]}>
          <View style={s.dot} />
          <Text style={{ color: theme.text, flex: 1, fontWeight: '700' }} numberOfLines={1}>{formatPeer(ac.peer)} · {ac.connectedAt ? formatDuration(Date.now() - ac.connectedAt) : ac.status}</Text>
          <SmallBtn variant="danger" icon="call" label="Desligar" onPress={() => waActions.hangupCall()} />
        </View>
      ) : null}
    </ToastHost>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: 'rgba(11,16,32,0.96)', alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 24 },
  kicker: { color: theme.muted, fontSize: 14, fontWeight: '700' },
  peer: { color: theme.text, fontSize: 28, fontWeight: '800', textAlign: 'center' },
  note: { color: theme.muted, fontSize: 12.5, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 16, marginTop: 20 },
  banner: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 14, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.ok + '66', zIndex: 98 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: theme.ok },
});
