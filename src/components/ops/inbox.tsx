// Cartões da Action Inbox: rascunhos assistidos, aprovações/nudges, tarefas em revisão e recibo de rascunho.
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { theme } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { ops } from '@/lib/ops/bridge';
import { dateTime, hhmm } from '@/lib/ops/util';
import { Badge, Label, SmallBtn, confirmAsk, haptic, kitStyles, useToast, type Kind } from './kit';
import DateTimeField from './DateTimeField';

export const DRAFT_STATUS: Record<string, { label: string; kind: Kind }> = {
  draft: { label: 'Rascunho', kind: 'muted' }, scheduled: { label: 'Agendado', kind: 'warn' }, sending: { label: 'Enviando…', kind: 'warn' },
  sent: { label: 'Enviado', kind: 'ok' }, error: { label: 'Falhou', kind: 'err' }, cancelled: { label: 'Cancelado', kind: 'muted' },
};
const LOG_LABELS: Record<string, string> = {
  created: 'Criado', edited: 'Editado', approved: 'Aprovado', sending: 'Enviando', sent: 'Enviado', error: 'Falha no envio',
  'duplicate-blocked': 'Duplicado bloqueado', cancelled: 'Cancelado', reopened: 'Reaberto', interrupted: 'Interrompido',
};
export const channelLabel = (c?: string) => (c === 'email' ? 'E-mail' : 'WhatsApp');
const statusBadge = (d: any, sending: boolean) => {
  if (sending || d.status === 'sending') return { label: 'Enviando…', kind: 'warn' as Kind };
  if (d.status === 'scheduled' && d.scheduledAt) return { label: 'Agendado · ' + dateTime(d.scheduledAt), kind: 'warn' as Kind };
  return DRAFT_STATUS[d.status] || { label: d.status || 'Rascunho', kind: 'muted' as Kind };
};

export function DraftLog({ log, defaultOpen = false }: { log?: any[]; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  if (!Array.isArray(log) || !log.length) return null;
  return (
    <View style={{ gap: 4 }}>
      <Pressable onPress={() => setOpen((v) => !v)} style={kitStyles.row} hitSlop={6}>
        <Ionicons name="time-outline" size={14} color={theme.muted} />
        <Text style={kitStyles.muted}>Histórico ({log.length})</Text>
        <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={13} color={theme.muted} />
      </Pressable>
      {open ? log.map((e, i) => (
        <View key={(e.at || '') + i} style={s.logItem}>
          <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12.5 }}>{LOG_LABELS[e.event] || e.event || 'Evento'}</Text>
          <Text style={kitStyles.muted}>{[e.via ? 'via ' + e.via : '', e.attempt ? 'tentativa ' + e.attempt : '', e.chatId || '', e.error || '', e.at ? dateTime(e.at) : ''].filter(Boolean).join(' · ')}</Text>
        </View>
      )) : null}
    </View>
  );
}

export function DraftReceipt({ draft, loading, error, onDismiss }: { draft: any; loading: boolean; error: string; onDismiss: () => void }) {
  if (!loading && !error && !draft) return null;
  if (loading) return <View style={s.receipt}><Text style={kitStyles.muted}>Carregando detalhes do rascunho…</Text></View>;
  if (error) return (
    <View style={[s.receipt, { borderColor: theme.danger }]}>
      <View style={kitStyles.row}><Ionicons name="alert-circle-outline" size={16} color={theme.danger} /><Text style={{ color: theme.danger, flex: 1 }}>{error}</Text>
        <Pressable onPress={onDismiss} hitSlop={8}><Ionicons name="close" size={16} color={theme.muted} /></Pressable></View>
    </View>
  );
  const st = statusBadge(draft, false);
  const delivery = draft.delivery?.chatId || draft.delivery?.messageId || draft.delivery?.via || '';
  return (
    <View style={s.receipt}>
      <View style={kitStyles.wrap}>
        <Ionicons name={draft.status === 'sent' ? 'checkmark-circle' : draft.channel === 'email' ? 'mail-outline' : 'chatbubble-outline'} size={16} color={draft.status === 'sent' ? theme.ok : theme.text} />
        <Text style={{ color: theme.text, fontWeight: '800', flex: 1 }}>Recibo do rascunho #{draft.id}</Text>
        <Badge kind={st.kind}>{st.label}</Badge>
        <Pressable onPress={onDismiss} hitSlop={8}><Ionicons name="close" size={16} color={theme.muted} /></Pressable>
      </View>
      <Text style={kitStyles.muted}>{[channelLabel(draft.channel), 'Para: ' + (draft.to || '—'), draft.subject ? 'Assunto: ' + draft.subject : '', draft.sentAt ? 'Enviado em ' + dateTime(draft.sentAt) : '', draft.cancelledAt ? 'Cancelado em ' + dateTime(draft.cancelledAt) : '', delivery ? 'Entrega: ' + delivery : ''].filter(Boolean).join(' · ')}</Text>
      {draft.note ? <Text style={s.note}>ⓘ {draft.note}</Text> : null}
      {draft.body ? <Text style={{ color: theme.text }}>{draft.body}</Text> : null}
      {draft.error ? <Text style={{ color: theme.danger }}>{draft.error}</Text> : null}
      <DraftLog log={draft.log} defaultOpen />
    </View>
  );
}

// Rascunho assistido: aprovar (envio idempotente), editar (destino/assunto/texto/agendamento), cancelar, reenviar se incerto.
export function DraftCard({ d, refresh, highlighted, startEditing, showLog = true, onReceipt }: { d: any; refresh: () => void; highlighted?: boolean; startEditing?: boolean; showLog?: boolean; onReceipt?: (r: any) => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [to, setTo] = useState(d.to || '');
  const [subject, setSubject] = useState(d.subject || '');
  const [body, setBody] = useState(d.body || '');
  const [sched, setSched] = useState(d.scheduledAt || '');
  const [sending, setSending] = useState(false);
  const [uncertain, setUncertain] = useState(Boolean(d.uncertain));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const email = d.channel === 'email';
  const isSending = sending || d.status === 'sending';
  const st = statusBadge(d, isSending);

  const open = () => { setTo(d.to || ''); setSubject(d.subject || ''); setBody(d.body || ''); setSched(d.scheduledAt || ''); setEditing(true); };
  useEffect(() => { if (startEditing) open(); }, [startEditing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (d.status !== 'sending') setSending(false); if (d.uncertain) setUncertain(true); }, [d.status, d.uncertain]);

  const approve = async (confirmResend = false) => {
    if (isSending && !confirmResend) return;
    haptic('medium');
    setSending(true); setErr('');
    if (confirmResend) setUncertain(false);
    try {
      const payload: any = { ...(editing ? { body, to: to.trim(), ...(email ? { subject: subject.trim() } : {}) } : {}), ...(confirmResend ? { confirmResend: true } : {}) };
      const r = await ops.approveDraft(d.id, payload);
      setSending(false); setUncertain(false); setEditing(false);
      toast(r?.alreadySent ? 'Já tinha sido enviado (sem duplicar)' : 'Enviado para ' + (r?.to || d.to || 'destino'));
      if (r && (r.alreadySent || r.status === 'sent')) onReceipt?.(r);
      refresh();
    } catch (e: any) {
      const code = e instanceof ApiError ? e.data?.code : e?.code;
      if (e?.status === 409 && (code === 'in_progress' || /andamento/i.test(e?.message || ''))) { setSending(true); toast('Enviando… aguardando confirmação'); refresh(); return; }
      setSending(false);
      if (e?.status === 409 && (code === 'cancelled' || /cancelad/i.test(e?.message || ''))) { setEditing(false); toast('Rascunho já foi cancelado', 'err'); refresh(); return; }
      if (e?.status === 409 && (code === 'uncertain' || /interrompido|confirmResend|pode ter chegado/i.test(e?.message || ''))) { setUncertain(true); refresh(); return; }
      const msg = e?.message || 'Erro ao enviar rascunho';
      setErr(msg); toast(msg, 'err'); refresh();
    }
  };
  const save = async () => {
    setBusy('save');
    try {
      await ops.patchDraft(d.id, { to: to.trim(), ...(email ? { subject: subject.trim() } : {}), body, scheduledAt: sched || '' });
      toast('Rascunho salvo'); setEditing(false); refresh();
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(''); }
  };
  const cancel = async () => {
    if (!(await confirmAsk('Cancelar rascunho?', 'O rascunho para ' + (d.to || 'este destino') + ' será cancelado.', 'Cancelar rascunho'))) return;
    setBusy('cancel');
    try { const r = await ops.cancelDraft(d.id, {}); toast('Rascunho cancelado'); setEditing(false); if (r && r.id) onReceipt?.(r); refresh(); }
    catch (e: any) { toast(e.message, 'err'); } finally { setBusy(''); }
  };

  return (
    <View style={[s.card, highlighted && { borderColor: theme.accent, borderWidth: 1.5 }]}>
      <View style={kitStyles.wrap}>
        <View style={[s.ic, { backgroundColor: theme.ok }]}><Ionicons name={email ? 'mail' : 'chatbubble'} size={14} color="#04121f" /></View>
        <View style={{ flex: 1, minWidth: 120 }}>
          <Text style={s.title} numberOfLines={1}>Rascunho · {d.to || 'sem destino'}</Text>
          <Text style={kitStyles.muted} numberOfLines={1}>{[channelLabel(d.channel), d.bot, d.created ? hhmm(d.created) : ''].filter(Boolean).join(' · ')}</Text>
        </View>
        <Badge kind={st.kind}>{st.label}</Badge>
      </View>
      {d.subject && !editing ? <Text style={kitStyles.muted}><Text style={{ fontWeight: '700' }}>Assunto:</Text> {d.subject}</Text> : null}
      {d.note ? <Text style={s.note}>ⓘ {d.note}</Text> : null}
      {editing ? (
        <View style={{ gap: 8 }}>
          <Label>{email ? 'E-mail destinatário' : 'Destinatário'}</Label>
          <TextInput style={kitStyles.input} value={to} onChangeText={setTo} editable={!isSending} autoCapitalize="none" keyboardType={email ? 'email-address' : 'phone-pad'} placeholderTextColor={theme.muted} />
          {email ? <><Label>Assunto</Label><TextInput style={kitStyles.input} value={subject} onChangeText={setSubject} editable={!isSending} placeholderTextColor={theme.muted} /></> : null}
          <Label>Mensagem</Label>
          <TextInput style={[kitStyles.input, { minHeight: 90, textAlignVertical: 'top' }]} value={body} onChangeText={setBody} multiline editable={!isSending} placeholderTextColor={theme.muted} />
          <Label>Agendar envio (opcional)</Label>
          <DateTimeField value={sched} onChange={setSched} disabled={isSending} />
        </View>
      ) : <View style={s.bodyBox}><Text style={{ color: theme.text, fontSize: 14.5 }}>{d.body}</Text></View>}
      {(err || d.error) ? <Text style={{ color: theme.danger, fontSize: 13 }}>{err || d.error}</Text> : null}
      {uncertain ? (
        <View style={s.uncertain}>
          <View style={kitStyles.row}><Ionicons name="warning-outline" size={15} color={theme.warn} /><Text style={{ color: theme.text, flex: 1, fontSize: 13 }}>Talvez já tenha sido enviado. Reenviar mesmo assim?</Text></View>
          <View style={kitStyles.wrap}>
            <SmallBtn icon="send" variant="warn" label="Reenviar mesmo assim" disabled={isSending} onPress={() => approve(true)} />
            <SmallBtn label="Agora não" onPress={() => setUncertain(false)} />
          </View>
        </View>
      ) : null}
      {showLog ? <DraftLog log={d.log} /> : null}
      <View style={kitStyles.wrap}>
        <SmallBtn variant="primary" icon={isSending ? undefined : 'send'} busy={isSending} label={isSending ? 'Enviando…' : 'Aprovar & Disparar'} disabled={isSending || (editing && !body.trim())} onPress={() => approve()} />
        {editing ? (
          <>
            <SmallBtn label="Salvar" icon="checkmark" busy={busy === 'save'} disabled={isSending || !body.trim()} onPress={save} />
            <SmallBtn label="Fechar" disabled={isSending} onPress={() => setEditing(false)} />
          </>
        ) : <SmallBtn icon="create-outline" label="Editar" disabled={isSending} onPress={open} />}
        <View style={{ flex: 1 }} />
        <SmallBtn icon="trash-outline" variant="ghost" disabled={isSending} busy={busy === 'cancel'} onPress={cancel} />
      </View>
    </View>
  );
}

// Aprovação (prompt) ou nudge proativo: botões com as opções.
export function PromptApproval({ p, refresh }: { p: any; refresh: () => void }) {
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState('');
  const nudge = p.kind === 'nudge';
  const opts: string[] = (p.options || ['Aprovar', 'Cancelar']).map((o: any) => (typeof o === 'string' ? o : o.label)).filter(Boolean);
  const answer = async (label: string) => {
    setBusy(label); haptic('medium');
    try { await ops.answerPrompt(p.id, label); toast('Resposta enviada: ' + label); refresh(); }
    catch (e: any) { toast(e.message, 'err'); } finally { setBusy(''); }
  };
  const chat = typeof p.chatId === 'string' && p.chatId.startsWith('web:') ? p.chatId.slice(4) : '';
  return (
    <View style={s.card}>
      <View style={kitStyles.wrap}>
        <View style={[s.ic, { backgroundColor: nudge ? theme.warn : '#818cf8' }]}><Ionicons name={nudge ? 'notifications' : 'shield-checkmark'} size={14} color="#04121f" /></View>
        <View style={{ flex: 1, minWidth: 120 }}>
          <Text style={s.title} numberOfLines={2}>{p.title || (nudge ? 'Nudge' : 'Aprovação')}</Text>
          <Text style={kitStyles.muted}>{[nudge ? 'Nudge proativo' : 'Aprovação', p.bot, p.created ? hhmm(p.created) : ''].filter(Boolean).join(' · ')}</Text>
        </View>
        <Badge kind={nudge ? 'warn' : 'ok'}>{nudge ? 'Nudge' : 'Aprovação'}</Badge>
      </View>
      {p.question ? <Text style={{ color: theme.text, fontSize: 14.5 }}>{p.question}</Text> : null}
      <View style={kitStyles.wrap}>
        {opts.map((label, i) => <SmallBtn key={label} variant={i ? 'ghost' : 'primary'} icon={i ? undefined : 'checkmark-circle'} label={label} busy={busy === label} disabled={Boolean(busy)} onPress={() => answer(label)} />)}
        {chat ? <SmallBtn icon="chatbubble-ellipses-outline" onPress={() => router.push({ pathname: '/chat', params: { chat: chat } } as any)} /> : null}
      </View>
    </View>
  );
}

export function ReviewTicketRow({ tk, refresh, long }: { tk: any; refresh: () => void; long?: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const resumable = tk.interrupted && !tk.running;
  const open = () => router.push({ pathname: '/board', params: { ticket: tk.id } } as any);
  const bad = tk.interrupted || tk.status === 'blocked';
  return (
    <View style={s.card}>
      <Pressable onPress={open} style={kitStyles.wrap}>
        <View style={[s.pri, { backgroundColor: prioColor(tk.priority) }]} />
        <View style={{ flex: 1, minWidth: 120 }}>
          <Text style={s.title} numberOfLines={2}>{tk.title}</Text>
          <Text style={kitStyles.muted} numberOfLines={1}>#{tk.id} · {tk.bot || '—'}</Text>
        </View>
        <Badge kind={bad ? 'err' : 'warn'}>{tk.interrupted ? 'Interrompida' : tk.status === 'blocked' ? 'Bloqueada' : 'Revisar'}</Badge>
      </Pressable>
      {long && tk.description ? <Text style={kitStyles.muted} numberOfLines={3}>{tk.description}</Text> : null}
      <View style={kitStyles.wrap}>
        {resumable ? <SmallBtn variant="warn" icon="play" label="Retomar" busy={busy} onPress={async () => {
          setBusy(true);
          try { await ops.resumeTicket(tk.id); toast('Retomando ' + tk.id); refresh(); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
        }} /> : null}
        <SmallBtn label={long ? 'Abrir Board' : 'Revisar'} onPress={open} />
      </View>
    </View>
  );
}

export const prioColor = (p?: string) => (p === 'urgent' ? theme.danger : p === 'high' ? theme.warn : p === 'low' ? theme.muted : theme.ok);

const s = StyleSheet.create({
  card: { gap: 8, padding: 12, borderRadius: 14, backgroundColor: theme.cardAlt, borderWidth: 1, borderColor: theme.border },
  ic: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  title: { color: theme.text, fontWeight: '800', fontSize: 15 },
  note: { color: theme.muted, fontSize: 12.5, backgroundColor: theme.bg, padding: 8, borderRadius: 8 },
  bodyBox: { backgroundColor: theme.bg, padding: 10, borderRadius: 10 },
  uncertain: { gap: 8, padding: 10, borderRadius: 10, backgroundColor: theme.warn + '1a', borderWidth: 1, borderColor: theme.warn + '66' },
  logItem: { paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: theme.border, gap: 1 },
  receipt: { gap: 8, padding: 12, borderRadius: 14, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.accent + '66' },
  pri: { width: 6, height: 34, borderRadius: 3 },
});
