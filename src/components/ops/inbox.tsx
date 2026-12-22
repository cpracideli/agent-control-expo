// Cartões da Action Inbox: rascunhos assistidos, aprovações/nudges, tarefas em revisão e recibo de rascunho.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, type ThemeColors } from '@/constants/theme';
import { NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { Card, Input } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { ops } from '@/lib/ops/bridge';
import { useNavigateScreen } from '@/lib/ops/nav';
import { dateTime, hhmm } from '@/lib/ops/util';
import { Badge, Label, SmallBtn, confirmAsk, kitStyles, useOpsStyles, useToast, type Kind } from './kit';
import DateTimeField from './DateTimeField';

export const DRAFT_STATUS: Record<string, { label: string; kind: Kind }> = {
  draft: { label: 'Rascunho', kind: 'muted' },
  scheduled: { label: 'Agendado', kind: 'warn' },
  sending: { label: 'Enviando…', kind: 'warn' },
  sent: { label: 'Enviado', kind: 'ok' },
  error: { label: 'Falhou', kind: 'err' },
  cancelled: { label: 'Cancelado', kind: 'muted' },
};

const LOG_LABELS: Record<string, string> = {
  created: 'Criado',
  edited: 'Editado',
  approved: 'Aprovado',
  sending: 'Enviando',
  sent: 'Enviado',
  error: 'Falha no envio',
  'duplicate-blocked': 'Duplicado bloqueado',
  cancelled: 'Cancelado',
  reopened: 'Reaberto',
  interrupted: 'Interrompido',
};

export const channelLabel = (c?: string) => (c === 'email' ? 'E-mail' : 'WhatsApp');

const statusBadge = (d: any, sending: boolean) => {
  if (sending || d.status === 'sending') return { label: 'Enviando…', kind: 'warn' as Kind };
  if (d.status === 'scheduled' && d.scheduledAt) {
    return { label: 'Agendado · ' + dateTime(d.scheduledAt), kind: 'warn' as Kind };
  }
  return DRAFT_STATUS[d.status] || { label: d.status || 'Rascunho', kind: 'muted' as Kind };
};

export function resolvePrioColor(t: ThemeColors, p?: string): string {
  if (p === 'urgent') return t.danger;
  if (p === 'high') return t.warn;
  if (p === 'low') return t.muted;
  return t.ok;
}

export function DraftLog({ log, defaultOpen = false }: { log?: any[]; defaultOpen?: boolean }) {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  const [open, setOpen] = useState(defaultOpen);
  if (!Array.isArray(log) || !log.length) return null;
  return (
    <View style={{ gap: 5 }}>
      <Pressable
        onPress={() => {
          glassHaptic.selection();
          setOpen((v) => !v);
        }}
        style={kitStyles.row}
        hitSlop={6}
      >
        <NativeIcon sf="clock" fallback="time-outline" size={14} color={t.muted} />
        <Text style={opsStyles.muted}>Histórico ({log.length})</Text>
        <NativeIcon
          sf={open ? 'chevron.down' : 'chevron.right'}
          fallback={open ? 'chevron-down' : 'chevron-forward'}
          size={12}
          color={t.muted}
        />
      </Pressable>
      {open
        ? log.map((e, i) => (
            <View key={(e.at || '') + i} style={[s.logItem, { borderLeftColor: t.border }]}>
              <Text style={{ color: t.text, fontWeight: '600', fontSize: 12.5 }}>
                {LOG_LABELS[e.event] || e.event || 'Evento'}
              </Text>
              <Text style={opsStyles.muted}>
                {[
                  e.via ? 'via ' + e.via : '',
                  e.attempt ? 'tentativa ' + e.attempt : '',
                  e.chatId || '',
                  e.error || '',
                  e.at ? dateTime(e.at) : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
          ))
        : null}
    </View>
  );
}

export function DraftReceipt({
  draft,
  loading,
  error,
  onDismiss,
}: {
  draft: any;
  loading: boolean;
  error: string;
  onDismiss: () => void;
}) {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  if (!loading && !error && !draft) return null;
  if (loading) {
    return (
      <Card style={{ borderColor: t.accent + '66' }}>
        <Text style={opsStyles.muted}>Carregando detalhes do rascunho…</Text>
      </Card>
    );
  }
  if (error) {
    return (
      <Card style={{ borderColor: t.danger }}>
        <View style={kitStyles.row}>
          <NativeIcon sf="exclamationmark.circle.fill" fallback="alert-circle-outline" size={16} color={t.danger} />
          <Text style={{ color: t.danger, flex: 1 }}>{error}</Text>
          <Pressable onPress={onDismiss} hitSlop={8}>
            <NativeIcon sf="xmark" fallback="close" size={15} color={t.muted} />
          </Pressable>
        </View>
      </Card>
    );
  }
  const st = statusBadge(draft, false);
  const delivery = draft.delivery?.chatId || draft.delivery?.messageId || draft.delivery?.via || '';
  return (
    <Card style={{ borderColor: t.accent + '66', gap: 8 }}>
      <View style={kitStyles.wrap}>
        <NativeIcon
          sf={
            draft.status === 'sent'
              ? 'checkmark.circle.fill'
              : draft.channel === 'email'
                ? 'envelope'
                : 'bubble.left'
          }
          fallback={
            draft.status === 'sent'
              ? 'checkmark-circle'
              : draft.channel === 'email'
                ? 'mail-outline'
                : 'chatbubble-outline'
          }
          size={16}
          color={draft.status === 'sent' ? t.ok : t.accent}
        />
        <Text style={{ color: t.text, fontWeight: '700', flex: 1, fontSize: 15 }}>
          Recibo do rascunho #{draft.id}
        </Text>
        <Badge kind={st.kind}>{st.label}</Badge>
        <Pressable onPress={onDismiss} hitSlop={8}>
          <NativeIcon sf="xmark" fallback="close" size={15} color={t.muted} />
        </Pressable>
      </View>
      <Text style={opsStyles.muted}>
        {[
          channelLabel(draft.channel),
          'Para: ' + (draft.to || '—'),
          draft.subject ? 'Assunto: ' + draft.subject : '',
          draft.sentAt ? 'Enviado em ' + dateTime(draft.sentAt) : '',
          draft.cancelledAt ? 'Cancelado em ' + dateTime(draft.cancelledAt) : '',
          delivery ? 'Entrega: ' + delivery : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {draft.note ? (
        <View style={[s.noteRow, { backgroundColor: t.sunken }]}>
          <NativeIcon sf="info.circle" fallback="information-circle-outline" size={14} color={t.muted} />
          <Text style={[opsStyles.muted, { flex: 1 }]}>{draft.note}</Text>
        </View>
      ) : null}
      {draft.body ? <Text style={{ color: t.text, fontSize: 14.5, lineHeight: 20 }}>{draft.body}</Text> : null}
      {draft.error ? <Text style={{ color: t.danger }}>{draft.error}</Text> : null}
      <DraftLog log={draft.log} defaultOpen />
    </Card>
  );
}

// Rascunho assistido: aprovar (envio idempotente), editar (destino/assunto/texto/agendamento), cancelar, reenviar se incerto.
export function DraftCard({
  d,
  refresh,
  highlighted,
  startEditing,
  showLog = true,
  onReceipt,
}: {
  d: any;
  refresh: () => void;
  highlighted?: boolean;
  startEditing?: boolean;
  showLog?: boolean;
  onReceipt?: (r: any) => void;
}) {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  const toast = useToast();
  const [editing, setEditing] = useState(Boolean(startEditing));
  const [prevStartEditing, setPrevStartEditing] = useState(Boolean(startEditing));
  const [to, setTo] = useState(d.to || '');
  const [subject, setSubject] = useState(d.subject || '');
  const [body, setBody] = useState(d.body || '');
  const [sched, setSched] = useState(d.scheduledAt || '');
  const [sending, setSending] = useState(false);
  const [prevStatus, setPrevStatus] = useState(d.status);
  const [uncertain, setUncertain] = useState(Boolean(d.uncertain));
  const [prevUncertain, setPrevUncertain] = useState(Boolean(d.uncertain));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const email = d.channel === 'email';

  if (Boolean(startEditing) !== prevStartEditing) {
    setPrevStartEditing(Boolean(startEditing));
    if (startEditing) {
      setTo(d.to || '');
      setSubject(d.subject || '');
      setBody(d.body || '');
      setSched(d.scheduledAt || '');
      setEditing(true);
    }
  }
  if (d.status !== prevStatus) {
    setPrevStatus(d.status);
    if (d.status !== 'sending') setSending(false);
  }
  if (Boolean(d.uncertain) !== prevUncertain) {
    setPrevUncertain(Boolean(d.uncertain));
    if (d.uncertain) setUncertain(true);
  }

  const isSending = sending || d.status === 'sending';
  const st = statusBadge(d, isSending);

  const open = () => {
    setTo(d.to || '');
    setSubject(d.subject || '');
    setBody(d.body || '');
    setSched(d.scheduledAt || '');
    setEditing(true);
  };

  const approve = async (confirmResend = false) => {
    if (isSending && !confirmResend) return;
    glassHaptic.medium();
    setSending(true);
    setErr('');
    if (confirmResend) setUncertain(false);
    try {
      const payload: any = {
        ...(editing ? { body, to: to.trim(), ...(email ? { subject: subject.trim() } : {}) } : {}),
        ...(confirmResend ? { confirmResend: true } : {}),
      };
      const r = await ops.approveDraft(d.id, payload);
      setSending(false);
      setUncertain(false);
      setEditing(false);
      glassHaptic.success();
      toast(r?.alreadySent ? 'Já tinha sido enviado (sem duplicar)' : 'Enviado para ' + (r?.to || d.to || 'destino'));
      if (r && (r.alreadySent || r.status === 'sent')) onReceipt?.(r);
      refresh();
    } catch (e: any) {
      const code = e instanceof ApiError ? e.data?.code : e?.code;
      if (e?.status === 409 && (code === 'in_progress' || /andamento/i.test(e?.message || ''))) {
        setSending(true);
        toast('Enviando… aguardando confirmação');
        refresh();
        return;
      }
      setSending(false);
      if (e?.status === 409 && (code === 'cancelled' || /cancelad/i.test(e?.message || ''))) {
        setEditing(false);
        toast('Rascunho já foi cancelado', 'err');
        refresh();
        return;
      }
      if (
        e?.status === 409 &&
        (code === 'uncertain' || /interrompido|confirmResend|pode ter chegado/i.test(e?.message || ''))
      ) {
        setUncertain(true);
        refresh();
        return;
      }
      const msg = e?.message || 'Erro ao enviar rascunho';
      setErr(msg);
      toast(msg, 'err');
      refresh();
    }
  };

  const save = async () => {
    setBusy('save');
    try {
      await ops.patchDraft(d.id, {
        to: to.trim(),
        ...(email ? { subject: subject.trim() } : {}),
        body,
        scheduledAt: sched || '',
      });
      toast('Rascunho salvo');
      setEditing(false);
      refresh();
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setBusy('');
    }
  };

  const cancel = async () => {
    if (
      !(await confirmAsk(
        'Cancelar rascunho?',
        'O rascunho para ' + (d.to || 'este destino') + ' será cancelado.',
        'Cancelar rascunho',
      ))
    )
      return;
    setBusy('cancel');
    try {
      const r = await ops.cancelDraft(d.id, {});
      toast('Rascunho cancelado');
      setEditing(false);
      if (r && r.id) onReceipt?.(r);
      refresh();
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setBusy('');
    }
  };

  return (
    <Card
      style={[
        { gap: 10 },
        highlighted && { borderColor: t.accent, borderWidth: 1.5 },
      ]}
    >
      <View style={kitStyles.wrap}>
        <View style={[s.ic, { backgroundColor: t.ok }]}>
          <NativeIcon
            sf={email ? 'envelope.fill' : 'bubble.left.fill'}
            fallback={email ? 'mail' : 'chatbubble'}
            size={14}
            color="#ffffff"
          />
        </View>
        <View style={{ flex: 1, minWidth: 120 }}>
          <Text style={[s.title, { color: t.text }]} numberOfLines={1}>
            Rascunho · {d.to || 'sem destino'}
          </Text>
          <Text style={opsStyles.muted} numberOfLines={1}>
            {[channelLabel(d.channel), d.bot, d.created ? hhmm(d.created) : ''].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Badge kind={st.kind}>{st.label}</Badge>
      </View>

      {d.subject && !editing ? (
        <Text style={opsStyles.muted}>
          <Text style={{ fontWeight: '700', color: t.text }}>Assunto:</Text> {d.subject}
        </Text>
      ) : null}

      {d.note ? (
        <View style={[s.noteRow, { backgroundColor: t.sunken }]}>
          <NativeIcon sf="info.circle" fallback="information-circle-outline" size={14} color={t.muted} />
          <Text style={[opsStyles.muted, { flex: 1 }]}>{d.note}</Text>
        </View>
      ) : null}

      {editing ? (
        <View style={{ gap: 8 }}>
          <Label>{email ? 'E-mail destinatário' : 'Destinatário'}</Label>
          <Input
            value={to}
            onChangeText={setTo}
            editable={!isSending}
            autoCapitalize="none"
            keyboardType={email ? 'email-address' : 'phone-pad'}
          />
          {email ? (
            <>
              <Label>Assunto</Label>
              <Input value={subject} onChangeText={setSubject} editable={!isSending} />
            </>
          ) : null}
          <Label>Mensagem</Label>
          <Input
            style={{ minHeight: 90, textAlignVertical: 'top' }}
            value={body}
            onChangeText={setBody}
            multiline
            editable={!isSending}
          />
          <Label>Agendar envio (opcional)</Label>
          <DateTimeField value={sched} onChange={setSched} disabled={isSending} />
        </View>
      ) : (
        <View style={[s.bodyBox, { backgroundColor: t.sunken }]}>
          <Text style={{ color: t.text, fontSize: 14.5, lineHeight: 20 }}>{d.body}</Text>
        </View>
      )}

      {err || d.error ? <Text style={{ color: t.danger, fontSize: 13 }}>{err || d.error}</Text> : null}

      {uncertain ? (
        <View style={[s.uncertain, { backgroundColor: t.warn + '1a', borderColor: t.warn + '66' }]}>
          <View style={kitStyles.row}>
            <NativeIcon sf="exclamationmark.triangle" fallback="warning-outline" size={15} color={t.warn} />
            <Text style={{ color: t.text, flex: 1, fontSize: 13 }}>
              Talvez já tenha sido enviado. Reenviar mesmo assim?
            </Text>
          </View>
          <View style={kitStyles.wrap}>
            <SmallBtn
              icon="send"
              variant="warn"
              label="Reenviar mesmo assim"
              disabled={isSending}
              onPress={() => approve(true)}
            />
            <SmallBtn label="Agora não" onPress={() => setUncertain(false)} />
          </View>
        </View>
      ) : null}

      {showLog ? <DraftLog log={d.log} /> : null}

      <View style={kitStyles.wrap}>
        <SmallBtn
          variant="primary"
          icon={isSending ? undefined : 'send'}
          busy={isSending}
          label={isSending ? 'Enviando…' : 'Aprovar & Disparar'}
          disabled={isSending || (editing && !body.trim())}
          onPress={() => approve()}
        />
        {editing ? (
          <>
            <SmallBtn
              label="Salvar"
              icon="checkmark"
              busy={busy === 'save'}
              disabled={isSending || !body.trim()}
              onPress={save}
            />
            <SmallBtn label="Fechar" disabled={isSending} onPress={() => setEditing(false)} />
          </>
        ) : (
          <SmallBtn icon="create-outline" label="Editar" disabled={isSending} onPress={open} />
        )}
        <View style={{ flex: 1 }} />
        <SmallBtn icon="trash-outline" variant="ghost" disabled={isSending} busy={busy === 'cancel'} onPress={cancel} />
      </View>
    </Card>
  );
}

// Aprovação (prompt) ou nudge proativo: botões pill com as opções.
export function PromptApproval({ p, refresh }: { p: any; refresh: () => void }) {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  const toast = useToast();
  const navigateScreen = useNavigateScreen();
  const [busy, setBusy] = useState('');
  const nudge = p.kind === 'nudge';
  const opts: string[] = (p.options || ['Aprovar', 'Cancelar'])
    .map((o: any) => (typeof o === 'string' ? o : o.label))
    .filter(Boolean);

  const answer = async (label: string) => {
    setBusy(label);
    glassHaptic.medium();
    try {
      await ops.answerPrompt(p.id, label);
      glassHaptic.success();
      toast('Resposta enviada: ' + label);
      refresh();
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setBusy('');
    }
  };

  const chat = typeof p.chatId === 'string' && p.chatId.startsWith('web:') ? p.chatId.slice(4) : '';
  return (
    <Card style={{ gap: 10 }}>
      <View style={kitStyles.wrap}>
        <View style={[s.ic, { backgroundColor: nudge ? t.warn : t.indigo }]}>
          <NativeIcon
            sf={nudge ? 'bell.fill' : 'checkmark.shield.fill'}
            fallback={nudge ? 'notifications' : 'shield-checkmark'}
            size={14}
            color="#ffffff"
          />
        </View>
        <View style={{ flex: 1, minWidth: 120 }}>
          <Text style={[s.title, { color: t.text }]} numberOfLines={2}>
            {p.title || (nudge ? 'Nudge' : 'Aprovação')}
          </Text>
          <Text style={opsStyles.muted}>
            {[nudge ? 'Nudge proativo' : 'Aprovação', p.bot, p.created ? hhmm(p.created) : '']
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        <Badge kind={nudge ? 'warn' : 'info'}>{nudge ? 'Nudge' : 'Aprovação'}</Badge>
      </View>
      {p.question ? <Text style={{ color: t.text, fontSize: 14.5, lineHeight: 20 }}>{p.question}</Text> : null}
      <View style={kitStyles.wrap}>
        {opts.map((label, i) => (
          <SmallBtn
            key={label}
            variant={i ? 'ghost' : 'primary'}
            icon={i ? undefined : 'checkmark-circle'}
            label={label}
            busy={busy === label}
            disabled={Boolean(busy)}
            onPress={() => answer(label)}
          />
        ))}
        {chat ? (
          <SmallBtn
            icon="chatbubble-ellipses-outline"
            onPress={() => navigateScreen('chat', { chat })}
          />
        ) : null}
      </View>
    </Card>
  );
}

export function ReviewTicketRow({ tk, refresh, long }: { tk: any; refresh: () => void; long?: boolean }) {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  const toast = useToast();
  const navigateScreen = useNavigateScreen();
  const [busy, setBusy] = useState(false);
  const resumable = tk.interrupted && !tk.running;
  const open = () => {
    glassHaptic.selection();
    navigateScreen('board', { ticket: tk.id });
  };
  const bad = tk.interrupted || tk.status === 'blocked';
  return (
    <Card style={{ gap: 8 }}>
      <Pressable onPress={open} style={kitStyles.wrap}>
        <View style={[s.pri, { backgroundColor: resolvePrioColor(t, tk.priority) }]} />
        <View style={{ flex: 1, minWidth: 120 }}>
          <Text style={[s.title, { color: t.text }]} numberOfLines={2}>
            {tk.title}
          </Text>
          <Text style={opsStyles.muted} numberOfLines={1}>
            #{tk.id} · {tk.bot || '—'}
          </Text>
        </View>
        <Badge kind={bad ? 'err' : 'warn'}>
          {tk.interrupted ? 'Interrompida' : tk.status === 'blocked' ? 'Bloqueada' : 'Revisar'}
        </Badge>
      </Pressable>
      {long && tk.description ? (
        <Text style={opsStyles.muted} numberOfLines={3}>
          {tk.description}
        </Text>
      ) : null}
      <View style={kitStyles.wrap}>
        {resumable ? (
          <SmallBtn
            variant="warn"
            icon="play"
            label="Retomar"
            busy={busy}
            onPress={async () => {
              setBusy(true);
              try {
                await ops.resumeTicket(tk.id);
                toast('Retomando ' + tk.id);
                refresh();
              } catch (e: any) {
                toast(e.message, 'err');
              } finally {
                setBusy(false);
              }
            }}
          />
        ) : null}
        <SmallBtn label={long ? 'Abrir Board' : 'Revisar'} onPress={open} />
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  ic: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  title: { fontWeight: '700', fontSize: 15, letterSpacing: -0.15 },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 9, borderRadius: 10 },
  bodyBox: { padding: 12, borderRadius: 14 },
  uncertain: { gap: 8, padding: 11, borderRadius: 14, borderWidth: 1 },
  logItem: { paddingLeft: 10, borderLeftWidth: 2, gap: 1 },
  pri: { width: 5, height: 34, borderRadius: 3 },
});
