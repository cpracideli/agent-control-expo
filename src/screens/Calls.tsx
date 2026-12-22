// Ligações: ligar com IA, discador WhatsApp (WaCalls), sessões/QR e histórico.
// Fora do nativo: o áudio full-duplex ao vivo (AudioWorklet + WebSocket PCM) é exclusivo do navegador.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { useAction } from '@/lib/ops/util';
import { endReasonLabel, formatDuration, formatPeer, normalizeDialPhone, useWaCalls, waActions } from '@/lib/calls/wacalls';
import { Badge, Chip, ErrorLine, Page, Section, Skeleton, SmallBtn, ToastHost, confirmAsk, haptic, kitStyles, useOpsStyles, useToast, type Kind } from '@/components/ops/kit';
import AiCallCard from '@/components/calls/AiCallCard';

const KEYPAD = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'], ['+', ''], ['0', '+'], ['BACKSPACE', '']];

export default function CallsScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

function sessionBadge(s: any): { kind: Kind; label: string } {
  if (s.paired && (s.state === 'open' || s.state === 'connected')) return { kind: 'ok', label: 'Conectado' };
  if (s.paired) return { kind: 'warn', label: s.state || 'Conectando' };
  if (s.state === 'qr') return { kind: 'warn', label: 'Aguardando QR' };
  return { kind: 'muted', label: s.state || 'Desconectado' };
}

function Inner() {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const [busy, run] = useAction(toast);
  const wa = useWaCalls(true);
  const { serviceStatus, sseConnected, sessions, selectedSessionId, qrs, activeCall, lastCallError, historyVersion } = wa;

  const [phoneInput, setPhoneInput] = useState('');
  const [ddi55, setDdi55] = useState(true);
  const [showKeypad, setShowKeypad] = useState(true);
  const [newName, setNewName] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [histLoading, setHistLoading] = useState(false);
  const [histError, setHistError] = useState('');
  const [pulling, setPulling] = useState(false);

  const selected = useMemo(() => sessions.find((s) => s.id === selectedSessionId) || sessions[0] || null, [sessions, selectedSessionId]);
  const paired = useMemo(() => sessions.filter((s) => s.paired), [sessions]);
  const dialSession = selected?.paired ? selected : paired[0] || null;
  const normalized = useMemo(() => normalizeDialPhone(phoneInput, ddi55), [phoneInput, ddi55]);

  const histReqIdRef = useRef(0);
  const reloadHistory = useCallback(async (sid = selected?.id) => {
    const reqId = ++histReqIdRef.current;
    if (!sid || !serviceStatus.running) {
      setHistory([]);
      setHistLoading(false);
      setHistError('');
      return;
    }
    setHistLoading(true);
    setHistError('');
    try {
      const rows = await waActions.loadHistory(sid);
      if (reqId !== histReqIdRef.current) return;
      setHistory(rows);
    } catch (e: any) {
      if (reqId !== histReqIdRef.current) return;
      setHistError(e?.message || 'Erro ao carregar histórico');
    } finally {
      if (reqId === histReqIdRef.current) setHistLoading(false);
    }
  }, [selected?.id, serviceStatus.running]);
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      void reloadHistory(selected?.id);
    });
    return () => cancelAnimationFrame(raf);
  }, [selected?.id, historyVersion, serviceStatus.running, reloadHistory]);

  const dial = async (override?: string) => {
    const phone = normalizeDialPhone(override !== undefined ? override : phoneInput, ddi55);
    if (!phone) return toast('Informe um número de telefone.', 'err');
    if (!dialSession) return toast('Conecte uma sessão do WhatsApp para ligar.', 'err');
    haptic('medium');
    await run('dial', () => waActions.startCall(dialSession.id, phone));
  };
  const keyTap = (k: string) => {
    haptic('light'); waActions.setLastCallError('');
    if (k === 'BACKSPACE') setPhoneInput((p) => p.slice(0, -1));
    else if (k === '+') setPhoneInput((p) => (p.startsWith('+') ? p : '+' + p));
    else setPhoneInput((p) => (p.length < 24 ? p + k : p));
  };
  const createSession = async () => {
    const r = await run('create', () => waActions.createSession(newName.trim() || `WhatsApp ${sessions.length + 1}`), 'Sessão criada');
    if (r) { setNewName(''); setShowNew(false); }
  };
  const delSession = async (s: any) => { if (await confirmAsk('Remover sessão?', `Remover "${s.name || s.id}"? Será preciso parear de novo.`, 'Remover')) run('del-' + s.id, () => waActions.deleteSession(s.id), 'Sessão removida'); };
  const logoutSession = async (s: any) => { if (await confirmAsk('Desconectar?', `Desconectar "${s.name || s.id}" do WhatsApp?`, 'Desconectar')) run('logout-' + s.id, () => waActions.logoutSession(s.id), 'Sessão desconectada'); };
  const refreshAll = async () => {
    const st = await waActions.refreshStatus();
    if (st?.running) { await waActions.refreshSessions(); await reloadHistory(); }
  };

  const canDial = Boolean(serviceStatus.running && dialSession && normalized.length >= 8 && !activeCall);
  const sb: Kind = serviceStatus.running ? 'ok' : serviceStatus.available === false ? 'err' : 'muted';

  return (
    <Page refreshing={pulling} onRefresh={async () => { setPulling(true); await refreshAll(); setPulling(false); }}>
      <Section
        icon="call-outline"
        sf="phone"
        title="Serviço de ligações"
        right={
          serviceStatus.running
            ? <SmallBtn icon="stop" label="Parar" busy={busy === 'svc-stop'} onPress={() => run('svc-stop', waActions.stopService, 'Serviço parado')} />
            : <SmallBtn variant="primary" icon="play" label="Iniciar" busy={busy === 'svc-start'} disabled={serviceStatus.available === false} onPress={() => run('svc-start', waActions.startService, 'Serviço iniciado')} />
        }
      >
        <View style={kitStyles.wrap}>
          <Badge kind={sb}>{serviceStatus.loading ? 'Carregando…' : serviceStatus.running ? 'Em execução' : serviceStatus.available === false ? 'Indisponível' : 'Parado'}</Badge>
          {serviceStatus.running ? <Badge kind={sseConnected ? 'ok' : 'warn'}>{sseConnected ? 'SSE' : 'Offline'}</Badge> : null}
          {serviceStatus.port ? <Text style={ops.muted}>:{serviceStatus.port}</Text> : null}
          {serviceStatus.running ? <Text style={ops.muted}>{sessions.length} sessões</Text> : null}
        </View>
        <ErrorLine error={serviceStatus.error || undefined} onRetry={refreshAll} />
        {activeCall ? (
          <View style={[s.active, { backgroundColor: t.ok + '18', borderColor: t.ok + '55' }]}>
            <View style={[s.dot, { backgroundColor: t.ok }]} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: t.text, fontWeight: '700' }}>Em ligação com {formatPeer(activeCall.peer)}</Text>
              <Text style={ops.muted}>{activeCall.status} · sem áudio ao vivo no app nativo (use o painel web para falar)</Text>
            </View>
            <SmallBtn variant="danger" icon="call" sf="phone.down.fill" label="Desligar" onPress={() => waActions.hangupCall()} />
          </View>
        ) : null}
      </Section>

      <AiCallCard />

      {serviceStatus.loading ? <Skeleton rows={3} /> : !serviceStatus.running ? (
        <Section icon="call-outline" sf="phone" title="Ligações pelo WhatsApp">
          <Text style={ops.muted}>Inicie o serviço para parear um número, discar e receber ligações do WhatsApp.</Text>
          <SmallBtn variant="primary" icon="play" label="Iniciar serviço" block busy={busy === 'svc-start'} disabled={serviceStatus.available === false} onPress={() => run('svc-start', waActions.startService, 'Serviço iniciado')} />
        </Section>
      ) : (
        <>
          <Section
            icon="keypad-outline"
            sf="circle.grid.3x3"
            title="Discador"
            right={<SmallBtn icon="keypad" sf="circle.grid.3x3" label="Teclado" variant={showKeypad ? 'primary' : 'ghost'} onPress={() => setShowKeypad((v) => !v)} />}
          >
            {paired.length > 1 ? (
              <>
                <Text style={ops.muted}>Ligar de</Text>
                <View style={kitStyles.wrap}>{paired.map((p) => <Chip key={p.id} label={`${p.name}${p.jid ? ' (' + formatPeer(p.jid) + ')' : ''}`} on={dialSession?.id === p.id} onPress={() => waActions.setSelectedSessionId(p.id)} />)}</View>
              </>
            ) : null}
            <View style={[s.dialWrap, { backgroundColor: t.sunken }]}>
              <TextInput
                style={[s.dialInput, { color: t.text }]}
                keyboardType="phone-pad"
                value={phoneInput}
                onChangeText={(v) => { setPhoneInput(v); waActions.setLastCallError(''); }}
                placeholder={ddi55 ? '11 99999-8888 ou +55…' : '+55 11 99999-8888'}
                placeholderTextColor={t.muted}
                onSubmitEditing={() => canDial && dial()}
              />
              {phoneInput ? (
                <Pressable hitSlop={10} onPress={() => { setPhoneInput(''); waActions.setLastCallError(''); }} accessibilityLabel="Limpar">
                  <NativeIcon sf="xmark.circle.fill" fallback="close-circle" size={20} color={t.muted} />
                </Pressable>
              ) : null}
            </View>
            <View style={kitStyles.row}>
              <Switch value={ddi55} onValueChange={setDdi55} />
              <Text style={[ops.muted, { flex: 1 }]}>Assumir +55 (Brasil)</Text>
              {normalized ? <Text style={ops.muted}>→ {formatPeer(normalized)}</Text> : null}
            </View>
            {showKeypad ? (
              <View style={s.pad}>
                {KEYPAD.map(([k, sub]) => (
                  <Pressable
                    key={k}
                    onPress={() => keyTap(k)}
                    style={({ pressed }) => [
                      s.key,
                      { backgroundColor: pressed ? t.border : t.sunken },
                    ]}
                    accessibilityLabel={k === 'BACKSPACE' ? 'Apagar' : k}
                  >
                    {k === 'BACKSPACE' ? (
                      <NativeIcon sf="delete.left" fallback="backspace-outline" size={22} color={t.text} />
                    ) : (
                      <Text style={[s.keyMain, { color: t.text }]}>{k}</Text>
                    )}
                    {sub ? <Text style={[s.keySub, { color: t.muted }]}>{sub}</Text> : null}
                  </Pressable>
                ))}
              </View>
            ) : null}
            <SmallBtn variant="primary" icon="call" sf="phone.fill" label="Ligar" block busy={busy === 'dial'} disabled={!canDial} onPress={() => dial()} />
            {!dialSession ? <Text style={[ops.muted, { textAlign: 'center' }]}>Pareie uma sessão do WhatsApp abaixo para poder ligar.</Text> : null}
            <ErrorLine error={lastCallError || undefined} />
          </Section>

          <Section icon="phone-portrait-outline" sf="iphone" title="Sessões WhatsApp" right={<SmallBtn icon="add" label="Nova" onPress={() => setShowNew((v) => !v)} />}>
            {showNew || sessions.length === 0 ? (
              <View style={kitStyles.row}>
                <TextInput style={[ops.input, { flex: 1 }]} value={newName} onChangeText={setNewName} placeholder="Nome da sessão (opcional)" placeholderTextColor={t.muted} />
                <SmallBtn variant="primary" icon="add" label="Criar" busy={busy === 'create'} onPress={createSession} />
              </View>
            ) : null}
            {sessions.length === 0 ? <Text style={ops.muted}>Nenhuma sessão. Crie uma e pareie com o QR Code.</Text> : sessions.map((x) => {
              const st = sessionBadge(x);
              const qr = qrs[x.id];
              return (
                <Pressable
                  key={x.id}
                  onPress={() => { glassHaptic.selection(); waActions.setSelectedSessionId(x.id); }}
                  style={[
                    s.sess,
                    {
                      backgroundColor: t.sunken,
                      borderColor: selected?.id === x.id ? t.accent : 'transparent',
                    },
                  ]}
                >
                  <View style={kitStyles.row}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={kitStyles.wrap}>
                        <Text style={{ color: t.text, fontWeight: '700' }}>{x.name || x.id}</Text>
                        <Badge kind={st.kind}>{st.label}</Badge>
                      </View>
                      <Text style={ops.muted}>{x.jid ? formatPeer(x.jid) : 'Não pareado'} · #{String(x.id).slice(0, 8)}</Text>
                    </View>
                  </View>
                  <View style={kitStyles.wrap}>
                    {!x.paired ? <SmallBtn variant="primary" icon="qr-code-outline" sf="qrcode" label="Parear (QR)" busy={busy === 'pair-' + x.id} onPress={() => run('pair-' + x.id, () => waActions.pairSession(x.id), 'QR solicitado')} /> : null}
                    {x.paired ? <SmallBtn icon="log-out-outline" sf="rectangle.portrait.and.arrow.right" label="Desconectar" busy={busy === 'logout-' + x.id} onPress={() => logoutSession(x)} /> : null}
                    <SmallBtn icon="trash-outline" variant="ghost" busy={busy === 'del-' + x.id} onPress={() => delSession(x)} />
                  </View>
                  {!x.paired && qr ? (
                    <View style={{ alignItems: 'center', gap: 8 }}>
                      <View style={s.qr}><QRCode value={qr} size={232} backgroundColor="#ffffff" color="#000000" /></View>
                      <Text style={[ops.muted, { textAlign: 'center' }]}>No WhatsApp: Aparelhos conectados → Conectar um aparelho e aponte para este QR Code.</Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </Section>

          <Section icon="time-outline" sf="clock" title="Histórico recente" right={<SmallBtn icon="refresh" busy={histLoading} onPress={() => reloadHistory(selected?.id)} />}>
            <ErrorLine error={histError || undefined} onRetry={() => reloadHistory(selected?.id)} />
            {histLoading && !history.length ? <Skeleton rows={3} /> : !history.length ? <Text style={ops.muted}>Nenhuma ligação registrada.</Text> : history.map((row) => {
              const isIn = row.direction === 'inbound';
              const r = String(row.endReason || '').toLowerCase();
              const missed = isIn && (r.includes('declined') || r.includes('missed') || r.includes('timeout'));
              const sf = missed ? 'phone.down' : isIn ? 'phone.arrow.down.left' : 'phone.arrow.up.right';
              const fallback = missed ? 'call-outline' : isIn ? 'arrow-down-circle-outline' : 'arrow-up-circle-outline';
              const color = missed ? t.danger : isIn ? t.ok : t.accent;
              const durMs = row.endedAt && row.startedAt ? Math.max(0, row.endedAt - row.startedAt) : 0;
              const reason = endReasonLabel(row.endReason);
              const digits = String(row.peer || '').replace(/@.*$/, '').replace(/:\d+$/, '');
              return (
                <View key={row.callId + '-' + row.startedAt} style={[kitStyles.row, { paddingVertical: 6 }]}>
                  <NativeIcon sf={sf} fallback={fallback as any} size={20} color={color} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: t.text, fontWeight: '600', fontSize: 15 }} numberOfLines={1}>{formatPeer(row.peer)}</Text>
                    <Text style={ops.muted} numberOfLines={1}>{[isIn ? 'Recebida' : 'Realizada', row.startedAt ? new Date(row.startedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '', durMs > 0 ? formatDuration(durMs) : '', reason].filter(Boolean).join(' · ')}</Text>
                  </View>
                  {dialSession && digits ? <SmallBtn icon="call" sf="phone.fill" label="Retornar" disabled={Boolean(activeCall) || busy === 'dial'} onPress={() => { setPhoneInput('+' + digits); dial('+' + digits); }} /> : null}
                </View>
              );
            })}
          </Section>
        </>
      )}
    </Page>
  );
}

const s = StyleSheet.create({
  active: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, borderWidth: 1 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  dialWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16, paddingHorizontal: 14 },
  dialInput: { flex: 1, fontSize: 22, fontWeight: '600', paddingVertical: 12, textAlign: 'center' },
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
  key: { width: '30%', aspectRatio: 1.7, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  keyMain: { fontSize: 22, fontWeight: '600' },
  keySub: { fontSize: 9, letterSpacing: 1 },
  sess: { gap: 8, padding: 14, borderRadius: 16, borderWidth: 1 },
  qr: { padding: 12, backgroundColor: '#ffffff', borderRadius: 16 },
});
