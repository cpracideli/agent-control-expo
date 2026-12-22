// Ligações: ligar com IA, discador WhatsApp (WaCalls), sessões/QR e histórico.
// Fora do nativo: o áudio full-duplex ao vivo (AudioWorklet + WebSocket PCM) é exclusivo do navegador.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import { theme } from '@/constants/theme';
import { useAction } from '@/lib/ops/util';
import { endReasonLabel, formatDuration, formatPeer, normalizeDialPhone, useWaCalls, waActions } from '@/lib/calls/wacalls';
import { Badge, Chip, ErrorLine, Page, Section, Skeleton, SmallBtn, ToastHost, confirmAsk, haptic, kitStyles, useToast, type Kind } from '@/components/ops/kit';
import AiCallCard from '@/components/calls/AiCallCard';

const KEYPAD = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'], ['+', ''], ['0', '+'], ['⌫', '']];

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

  const reloadHistory = useCallback(async (sid = selected?.id) => {
    if (!sid || !serviceStatus.running) { setHistory([]); return; }
    setHistLoading(true); setHistError('');
    try { setHistory(await waActions.loadHistory(sid)); }
    catch (e: any) { setHistError(e?.message || 'Erro ao carregar histórico'); }
    finally { setHistLoading(false); }
  }, [selected?.id, serviceStatus.running]);
  useEffect(() => { reloadHistory(selected?.id); }, [selected?.id, historyVersion, serviceStatus.running]); // eslint-disable-line react-hooks/exhaustive-deps

  const dial = async (override?: string) => {
    const phone = normalizeDialPhone(override !== undefined ? override : phoneInput, ddi55);
    if (!phone) return toast('Informe um número de telefone.', 'err');
    if (!dialSession) return toast('Conecte uma sessão do WhatsApp para ligar.', 'err');
    haptic('medium');
    await run('dial', () => waActions.startCall(dialSession.id, phone));
  };
  const keyTap = (k: string) => {
    haptic('light'); waActions.setLastCallError('');
    if (k === '⌫') setPhoneInput((p) => p.slice(0, -1));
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
      <Section icon="call-outline" title="Serviço de ligações" right={
        serviceStatus.running
          ? <SmallBtn icon="stop" label="Parar" busy={busy === 'svc-stop'} onPress={() => run('svc-stop', waActions.stopService, 'Serviço parado')} />
          : <SmallBtn variant="primary" icon="play" label="Iniciar" busy={busy === 'svc-start'} disabled={serviceStatus.available === false} onPress={() => run('svc-start', waActions.startService, 'Serviço iniciado')} />}>
        <View style={kitStyles.wrap}>
          <Badge kind={sb}>{serviceStatus.loading ? 'Carregando…' : serviceStatus.running ? 'Em execução' : serviceStatus.available === false ? 'Indisponível' : 'Parado'}</Badge>
          {serviceStatus.running ? <Badge kind={sseConnected ? 'ok' : 'warn'}>{sseConnected ? 'SSE' : 'Offline'}</Badge> : null}
          {serviceStatus.port ? <Text style={kitStyles.muted}>:{serviceStatus.port}</Text> : null}
          {serviceStatus.running ? <Text style={kitStyles.muted}>{sessions.length} sessões</Text> : null}
        </View>
        <ErrorLine error={serviceStatus.error || undefined} onRetry={refreshAll} />
        {activeCall ? (
          <View style={s.active}>
            <View style={s.dot} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: '800' }}>Em ligação com {formatPeer(activeCall.peer)}</Text>
              <Text style={kitStyles.muted}>{activeCall.status} · sem áudio ao vivo no app nativo (use o painel web para falar)</Text>
            </View>
            <SmallBtn variant="danger" icon="call" label="Desligar" onPress={() => waActions.hangupCall()} />
          </View>
        ) : null}
      </Section>

      <AiCallCard />

      {serviceStatus.loading ? <Skeleton rows={3} /> : !serviceStatus.running ? (
        <Section icon="call-outline" title="Ligações pelo WhatsApp">
          <Text style={kitStyles.muted}>Inicie o serviço para parear um número, discar e receber ligações do WhatsApp.</Text>
          <SmallBtn variant="primary" icon="play" label="Iniciar serviço" block busy={busy === 'svc-start'} disabled={serviceStatus.available === false} onPress={() => run('svc-start', waActions.startService, 'Serviço iniciado')} />
        </Section>
      ) : (
        <>
          <Section icon="keypad-outline" title="Discador" right={<SmallBtn icon="keypad" label="Teclado" variant={showKeypad ? 'primary' : 'ghost'} onPress={() => setShowKeypad((v) => !v)} />}>
            {paired.length > 1 ? (
              <>
                <Text style={kitStyles.muted}>Ligar de</Text>
                <View style={kitStyles.wrap}>{paired.map((p) => <Chip key={p.id} label={`${p.name}${p.jid ? ' (' + formatPeer(p.jid) + ')' : ''}`} on={dialSession?.id === p.id} onPress={() => waActions.setSelectedSessionId(p.id)} />)}</View>
              </>
            ) : null}
            <View style={s.dialWrap}>
              <TextInput style={s.dialInput} keyboardType="phone-pad" value={phoneInput} onChangeText={(v) => { setPhoneInput(v); waActions.setLastCallError(''); }}
                placeholder={ddi55 ? '11 99999-8888 ou +55…' : '+55 11 99999-8888'} placeholderTextColor={theme.muted} onSubmitEditing={() => canDial && dial()} />
              {phoneInput ? <Pressable hitSlop={10} onPress={() => { setPhoneInput(''); waActions.setLastCallError(''); }} accessibilityLabel="Limpar"><Ionicons name="close-circle" size={20} color={theme.muted} /></Pressable> : null}
            </View>
            <View style={kitStyles.row}>
              <Switch value={ddi55} onValueChange={setDdi55} />
              <Text style={[kitStyles.muted, { flex: 1 }]}>Assumir +55 (Brasil)</Text>
              {normalized ? <Text style={kitStyles.muted}>→ {formatPeer(normalized)}</Text> : null}
            </View>
            {showKeypad ? (
              <View style={s.pad}>
                {KEYPAD.map(([k, sub]) => (
                  <Pressable key={k} onPress={() => keyTap(k)} style={({ pressed }) => [s.key, pressed && { backgroundColor: theme.border }]} accessibilityLabel={k === '⌫' ? 'Apagar' : k}>
                    {k === '⌫' ? <Ionicons name="backspace-outline" size={22} color={theme.text} /> : <Text style={s.keyMain}>{k}</Text>}
                    {sub ? <Text style={s.keySub}>{sub}</Text> : null}
                  </Pressable>
                ))}
              </View>
            ) : null}
            <SmallBtn variant="primary" icon="call" label="Ligar" block busy={busy === 'dial'} disabled={!canDial} onPress={() => dial()} />
            {!dialSession ? <Text style={[kitStyles.muted, { textAlign: 'center' }]}>Pareie uma sessão do WhatsApp abaixo para poder ligar.</Text> : null}
            <ErrorLine error={lastCallError || undefined} />
          </Section>

          <Section icon="phone-portrait-outline" title="Sessões WhatsApp" right={<SmallBtn icon="add" label="Nova" onPress={() => setShowNew((v) => !v)} />}>
            {showNew || sessions.length === 0 ? (
              <View style={kitStyles.row}>
                <TextInput style={[kitStyles.input, { flex: 1 }]} value={newName} onChangeText={setNewName} placeholder="Nome da sessão (opcional)" placeholderTextColor={theme.muted} />
                <SmallBtn variant="primary" icon="add" label="Criar" busy={busy === 'create'} onPress={createSession} />
              </View>
            ) : null}
            {sessions.length === 0 ? <Text style={kitStyles.muted}>Nenhuma sessão. Crie uma e pareie com o QR Code.</Text> : sessions.map((x) => {
              const st = sessionBadge(x);
              const qr = qrs[x.id];
              return (
                <Pressable key={x.id} onPress={() => waActions.setSelectedSessionId(x.id)} style={[s.sess, selected?.id === x.id && { borderColor: theme.accent }]}>
                  <View style={kitStyles.row}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={kitStyles.wrap}><Text style={{ color: theme.text, fontWeight: '800' }}>{x.name || x.id}</Text><Badge kind={st.kind}>{st.label}</Badge></View>
                      <Text style={kitStyles.muted}>{x.jid ? formatPeer(x.jid) : 'Não pareado'} · #{String(x.id).slice(0, 8)}</Text>
                    </View>
                  </View>
                  <View style={kitStyles.wrap}>
                    {!x.paired ? <SmallBtn variant="primary" icon="qr-code-outline" label="Parear (QR)" busy={busy === 'pair-' + x.id} onPress={() => run('pair-' + x.id, () => waActions.pairSession(x.id), 'QR solicitado')} /> : null}
                    {x.paired ? <SmallBtn icon="log-out-outline" label="Desconectar" busy={busy === 'logout-' + x.id} onPress={() => logoutSession(x)} /> : null}
                    <SmallBtn icon="trash-outline" variant="ghost" busy={busy === 'del-' + x.id} onPress={() => delSession(x)} />
                  </View>
                  {!x.paired && qr ? (
                    <View style={{ alignItems: 'center', gap: 8 }}>
                      <View style={s.qr}><QRCode value={qr} size={232} backgroundColor="#ffffff" color="#000000" /></View>
                      <Text style={[kitStyles.muted, { textAlign: 'center' }]}>No WhatsApp: Aparelhos conectados → Conectar um aparelho e aponte para este QR Code.</Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </Section>

          <Section icon="time-outline" title="Histórico recente" right={<SmallBtn icon="refresh" busy={histLoading} onPress={() => reloadHistory(selected?.id)} />}>
            <ErrorLine error={histError || undefined} onRetry={() => reloadHistory(selected?.id)} />
            {histLoading && !history.length ? <Skeleton rows={3} /> : !history.length ? <Text style={kitStyles.muted}>Nenhuma ligação registrada.</Text> : history.map((row) => {
              const isIn = row.direction === 'inbound';
              const r = String(row.endReason || '').toLowerCase();
              const missed = isIn && (r.includes('declined') || r.includes('missed') || r.includes('timeout'));
              const icon = missed ? 'call-outline' : isIn ? 'arrow-down-circle-outline' : 'arrow-up-circle-outline';
              const color = missed ? theme.danger : isIn ? theme.ok : theme.accent;
              const durMs = row.endedAt && row.startedAt ? Math.max(0, row.endedAt - row.startedAt) : 0;
              const reason = endReasonLabel(row.endReason);
              const digits = String(row.peer || '').replace(/@.*$/, '').replace(/:\d+$/, '');
              return (
                <View key={row.callId + '-' + row.startedAt} style={[kitStyles.row, { paddingVertical: 4 }]}>
                  <Ionicons name={icon as any} size={22} color={color} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '700' }} numberOfLines={1}>{formatPeer(row.peer)}</Text>
                    <Text style={kitStyles.muted} numberOfLines={1}>{[isIn ? 'Recebida' : 'Realizada', row.startedAt ? new Date(row.startedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '', durMs > 0 ? formatDuration(durMs) : '', reason].filter(Boolean).join(' · ')}</Text>
                  </View>
                  {dialSession && digits ? <SmallBtn icon="call" label="Retornar" disabled={Boolean(activeCall) || busy === 'dial'} onPress={() => { setPhoneInput('+' + digits); dial('+' + digits); }} /> : null}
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
  active: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: theme.ok + '14', borderWidth: 1, borderColor: theme.ok + '55' },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: theme.ok },
  dialWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.cardAlt, borderRadius: 14, paddingHorizontal: 14 },
  dialInput: { flex: 1, color: theme.text, fontSize: 22, fontWeight: '600', paddingVertical: 12, textAlign: 'center' },
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
  key: { width: '30%', aspectRatio: 1.7, borderRadius: 16, backgroundColor: theme.cardAlt, alignItems: 'center', justifyContent: 'center' },
  keyMain: { color: theme.text, fontSize: 22, fontWeight: '600' },
  keySub: { color: theme.muted, fontSize: 9, letterSpacing: 1 },
  sess: { gap: 8, padding: 12, borderRadius: 14, backgroundColor: theme.cardAlt, borderWidth: 1, borderColor: 'transparent' },
  qr: { padding: 12, backgroundColor: '#fff', borderRadius: 14 },
});
