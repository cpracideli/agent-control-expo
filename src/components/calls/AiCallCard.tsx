// Ligar com IA: formulário, ligação ao vivo (polling) e histórico com transcrição.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, Text, TextInput, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { ops } from '@/lib/ops/bridge';
import { aiCalls, aiReason, aiStatus, elapsedSec, isLiveAiCall, OWNER_PHONE, VOICES } from '@/lib/calls/aiCalls';
import { formatDuration, formatPeer, normalizeDialPhone } from '@/lib/calls/wacalls';
import { Badge, Chip, ErrorLine, Label, Section, Skeleton, SmallBtn, confirmAsk, haptic, kitStyles, useOpsStyles, useToast } from '@/components/ops/kit';

const when = (v: any) => (v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');

export default function AiCallCard() {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  const toast = useToast();
  const [to, setTo] = useState(OWNER_PHONE);
  const [purpose, setPurpose] = useState('');
  const [botId, setBotId] = useState('default');
  const [voice, setVoice] = useState('');
  const [maxMinutes, setMaxMinutes] = useState('');
  const [showAdv, setShowAdv] = useState(false);
  const [bots, setBots] = useState<any[]>([]);
  const [calls, setCalls] = useState<any[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [sending, setSending] = useState(false);
  const [ending, setEnding] = useState('');
  const [openId, setOpenId] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  useEffect(() => { ops.bots().then((l) => { if (alive.current && Array.isArray(l)) setBots(l); }).catch(() => {}); }, []);

  const reload = useCallback(async () => {
    try {
      const r = await aiCalls.list();
      if (!alive.current) return;
      setCalls(Array.isArray(r?.calls) ? r.calls : []); setLoadError('');
    } catch (e: any) { if (alive.current) setLoadError(e?.message || 'Erro'); }
  }, []);
  const live = useMemo(() => (calls || []).find(isLiveAiCall) || null, [calls]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      void reload();
    });
    const id = setInterval(() => {
      if (AppState.currentState === 'active') void reload();
    }, live ? 2000 : 30000);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(id);
    };
  }, [reload, live]);
  useEffect(() => {
    if (!live?.connectedAt) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [live?.connectedAt]);

  const phone = normalizeDialPhone(to, true);
  const isOwner = phone === OWNER_PHONE;
  const canCall = Boolean(phone.length >= 10 && purpose.trim() && !sending && !live);
  const botName = (id: string) => { const b = bots.find((x) => x.id === id); return b ? `${b.emoji || ''} ${b.name}`.trim() : id; };

  const start = async () => {
    if (!canCall) return;
    setFormError('');
    if (!isOwner && !(await confirmAsk('Ligar para terceiro?', `A IA vai ligar para ${formatPeer(phone)} e conversar em seu nome. Continuar?`, 'Ligar', false))) return;
    haptic('medium');
    setSending(true);
    try {
      const body: any = { to: phone, purpose: purpose.trim(), bot: botId || 'default' };
      if (voice) body.voice = voice;
      const mm = Number(maxMinutes);
      if (mm > 0) body.maxMinutes = Math.min(60, mm);
      const rec = await aiCalls.start(body);
      toast('Ligação iniciada');
      if (rec?.id) setCalls((p) => [rec, ...(p || []).filter((c) => c.id !== rec.id)]);
      reload();
    } catch (e: any) {
      setFormError(e?.status === 403 ? 'Bloqueado: ' + e.message : e?.message || 'Erro');
      reload();
    } finally { setSending(false); }
  };
  const hangup = async (c: any) => {
    haptic('medium'); setEnding(c.id);
    try {
      const rec = await aiCalls.end(c.id);
      if (rec?.id) setCalls((p) => (p || []).map((x) => (x.id === rec.id ? rec : x)));
      toast('Ligação encerrada');
    } catch (e: any) { toast(e?.message || 'Erro', 'err'); } finally { setEnding(''); reload(); }
  };

  const history = useMemo(() => (calls || []).filter((c) => !isLiveAiCall(c)), [calls]);
  const shown = showAll ? history : history.slice(0, 6);

  return (
    <>
      <Section icon="sparkles-outline" sf="sparkles" title="Ligar com IA">
        <Text style={opsStyles.muted}>A IA liga pelo WhatsApp (voz ao vivo) e conversa seguindo o objetivo que você descrever.</Text>
        {live ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: t.ok + '18', borderWidth: 1, borderColor: t.ok + '55' }}>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: live.status === 'active' ? t.ok : t.warn }} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: t.text, fontWeight: '700' }} numberOfLines={1}>{formatPeer(live.to)}{live.isOwner ? ' · você' : ''}</Text>
              <Text style={opsStyles.muted} numberOfLines={1}>{aiStatus(live).label}{live.connectedAt ? ' · ' + formatDuration(elapsedSec(live, now) * 1000) : ''} · {botName(live.bot)}{live.voice ? ' · ' + live.voice : ''}</Text>
              <Text style={{ color: t.text, fontSize: 12.5 }} numberOfLines={2}>{live.purpose}</Text>
            </View>
            <SmallBtn variant="danger" icon="call" sf="phone.down.fill" label="Encerrar" busy={ending === live.id} onPress={() => hangup(live)} />
          </View>
        ) : null}

        <Label>Número · com DDI</Label>
        <TextInput style={opsStyles.input} keyboardType="phone-pad" value={to} onChangeText={(v) => { setTo(v); setFormError(''); }} placeholder="5511999998888" placeholderTextColor={t.muted} />
        {phone ? <Text style={opsStyles.muted}>→ {formatPeer(phone)}{isOwner ? ' · você' : ''}</Text> : null}
        {!isOwner && phone ? <Text style={{ color: t.warn, fontSize: 12.5 }}>Ligação para terceiros: peça sempre com um objetivo claro; será pedida confirmação.</Text> : null}
        <Label>Bot</Label>
        <View style={kitStyles.wrap}>
          {!bots.some((b) => b.id === 'default') ? <Chip icon="hardware-chip-outline" label="default" on={botId === 'default'} onPress={() => setBotId('default')} /> : null}
          {bots.map((b) => <Chip key={b.id} label={`${b.emoji || ''} ${b.name}`.trim()} on={botId === b.id} onPress={() => setBotId(b.id)} />)}
        </View>
        <Label>Objetivo da ligação</Label>
        <TextInput style={[opsStyles.input, { minHeight: 90, textAlignVertical: 'top' }]} multiline maxLength={4000} value={purpose} onChangeText={(v) => { setPurpose(v); setFormError(''); }}
          placeholder="Ex.: Confirmar a consulta de amanhã às 15h e perguntar se há vaga mais cedo." placeholderTextColor={t.muted} />
        <Pressable onPress={() => { glassHaptic.selection(); setShowAdv((v) => !v); }} style={kitStyles.row} accessibilityRole="button">
          <NativeIcon sf={showAdv ? 'chevron.down' : 'chevron.right'} fallback={showAdv ? 'chevron-down' : 'chevron-forward'} size={13} color={t.muted} weight="semibold" />
          <Text style={opsStyles.muted}>Avançado</Text>
        </Pressable>
        {showAdv ? (
          <View style={{ gap: 8 }}>
            <Label>Voz</Label>
            <View style={kitStyles.wrap}>
              <Chip label="Padrão" on={!voice} onPress={() => setVoice('')} />
              {VOICES.map((v) => <Chip key={v} label={v} on={voice === v} onPress={() => setVoice(v)} />)}
            </View>
            <Label>Duração máx. (min) · até 60</Label>
            <TextInput style={opsStyles.input} keyboardType="number-pad" value={maxMinutes} onChangeText={(v) => setMaxMinutes(v.replace(/\D/g, ''))} placeholder="10" placeholderTextColor={t.muted} />
          </View>
        ) : null}
        <SmallBtn variant="primary" icon="call" sf="phone.fill" block busy={sending} disabled={!canCall} label={isOwner ? 'Ligue para mim' : 'Ligar com IA'} onPress={start} />
        {live ? <Text style={opsStyles.muted}>Só uma ligação por vez: encerre a atual para iniciar outra.</Text> : null}
        <ErrorLine error={formError || undefined} />
      </Section>

      <Section icon="time-outline" sf="clock" title="Histórico de ligações com IA" right={<SmallBtn icon="refresh" onPress={reload} />}>
        <ErrorLine error={loadError || undefined} onRetry={reload} />
        {calls === null && !loadError ? <Skeleton rows={3} /> : !history.length ? <Text style={opsStyles.muted}>Nenhuma ligação com IA ainda.</Text> : shown.map((c) => {
          const st = aiStatus(c);
          const dur = elapsedSec(c, now);
          const reason = c.error || aiReason(c.endReason);
          const inbound = /^O Caio ligou/.test(c.purpose || '');
          const open = openId === c.id;
          return (
            <View key={c.id} style={{ borderRadius: 16, backgroundColor: t.sunken, padding: 12, gap: 6 }}>
              <Pressable onPress={() => { glassHaptic.selection(); setOpenId(open ? '' : c.id); }} style={kitStyles.row} accessibilityRole="button">
                <NativeIcon sf="sparkles" fallback="sparkles" size={16} color={c.status === 'error' || c.status === 'no_answer' ? t.danger : t.accent} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={kitStyles.row}>
                    <Text style={{ color: t.text, fontWeight: '700', flexShrink: 1 }} numberOfLines={1}>{formatPeer(c.to)}</Text>
                    <Badge kind={st.kind}>{st.label}</Badge>
                  </View>
                  <Text style={{ color: t.text, fontSize: 12.5 }} numberOfLines={1}>{inbound ? 'Ligação recebida pela IA' : c.purpose}</Text>
                  <Text style={opsStyles.muted} numberOfLines={1}>{[when(c.startedAt), dur > 0 ? formatDuration(dur * 1000) : '', botName(c.bot), reason].filter(Boolean).join(' · ')}</Text>
                </View>
                <NativeIcon sf={open ? 'chevron.up' : 'chevron.down'} fallback={open ? 'chevron-up' : 'chevron-down'} size={15} color={t.muted} weight="semibold" />
              </Pressable>
              {open ? (
                <View style={{ gap: 6, marginTop: 2 }}>
                  <Text selectable style={{ color: t.text, fontSize: 13.5, lineHeight: 19 }}>{c.purpose}</Text>
                  {c.error ? <Text style={{ color: t.danger, fontSize: 13 }}>{c.error}</Text> : null}
                  {Array.isArray(c.transcript) && c.transcript.length ? c.transcript.map((x: any, i: number) => (
                    <Text key={i} selectable style={{ color: t.text, fontSize: 13, lineHeight: 18 }}>
                      <Text style={{ fontWeight: '700', color: x.role === 'assistant' ? t.accent : t.text }}>{x.role === 'assistant' ? 'IA' : 'Pessoa'}: </Text>
                      {x.text}
                    </Text>
                  )) : <Text style={opsStyles.muted}>Sem transcrição.</Text>}
                  <SmallBtn icon="call" sf="phone.fill" label="Reutilizar" disabled={Boolean(live)} onPress={() => { setTo(c.to); if (!inbound) setPurpose(c.purpose); setBotId(c.bot || 'default'); }} />
                </View>
              ) : null}
            </View>
          );
        })}
        {history.length > 6 ? <SmallBtn block label={showAll ? 'Mostrar menos' : `Mostrar mais (${history.length - 6})`} onPress={() => setShowAll((v) => !v)} /> : null}
      </Section>
    </>
  );
}
