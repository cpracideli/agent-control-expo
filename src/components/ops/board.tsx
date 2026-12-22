// Board (Kanban de tarefas dos bots): formulário, detalhe com comentários e configuração do Auto-Executor.
import React, { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme, type ThemeColors } from '@/constants/theme';
import { NativeIcon } from '@/components/glass';
import { Card, Input, SegmentedControl } from '@/components/ui';
import { ops } from '@/lib/ops/bridge';
import { ago, dateTime } from '@/lib/ops/util';
import BotAvatar from './BotAvatar';
import DateTimeField from './DateTimeField';
import { Badge, Chip, Label, Sheet, SmallBtn, confirmAsk, kitStyles, useOpsStyles, useToast, type IconName, type Kind } from './kit';

export const STATUSES = ['todo', 'in_progress', 'review', 'blocked', 'done'] as const;
export const ST_LABEL: Record<string, string> = {
  todo: 'A fazer',
  in_progress: 'Em andamento',
  review: 'Em revisão',
  blocked: 'Bloqueado',
  done: 'Concluído',
};
export const PR_LABEL: Record<string, string> = {
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
  urgent: 'Urgente',
};
export const PRIO_KIND: Record<string, Kind> = {
  low: 'muted',
  medium: 'ok',
  high: 'warn',
  urgent: 'err',
};

export function resolveStatusMeta(t: ThemeColors, st: string): { icon: IconName; color: string } {
  switch (st) {
    case 'in_progress':
      return { icon: 'time-outline', color: t.accent };
    case 'review':
      return { icon: 'eye-outline', color: t.purple };
    case 'blocked':
      return { icon: 'warning-outline', color: t.danger };
    case 'done':
      return { icon: 'checkmark-circle-outline', color: t.ok };
    default:
      return { icon: 'ellipse-outline', color: t.muted };
  }
}

function BotChips({
  bots,
  value,
  onChange,
  emptyLabel,
}: {
  bots: any[];
  value: string;
  onChange: (id: string) => void;
  emptyLabel: string;
}) {
  return (
    <View style={kitStyles.wrap}>
      <Chip label={emptyLabel} on={!value} onPress={() => onChange('')} />
      {bots.map((b) => (
        <Chip key={b.id} label={b.name} on={value === b.id} onPress={() => onChange(b.id)} />
      ))}
    </View>
  );
}

export function TicketFormSheet({
  initial,
  bots,
  onClose,
  onSaved,
}: {
  initial: any;
  bots: any[];
  onClose: () => void;
  onSaved: (t: any) => void;
}) {
  const t = useTheme();
  const toast = useToast();
  const editing = Boolean(initial?.id);
  const [f, setF] = useState<any>(() => ({
    title: '',
    description: '',
    status: 'todo',
    priority: 'medium',
    bot: '',
    goal: false,
    doneCriteria: '',
    checkIntervalMin: 0,
    nextCheckAt: '',
    maxRuns: 0,
    ...initial,
  }));
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (v: any) => setF((c: any) => ({ ...c, [k]: v }));

  const submit = async () => {
    setBusy(true);
    const body = {
      title: f.title.trim(),
      description: f.description,
      status: f.status,
      priority: f.priority,
      bot: f.bot || '',
      goal: Boolean(f.goal),
      doneCriteria: f.doneCriteria || '',
      checkIntervalMin: Number(f.checkIntervalMin) || 0,
      maxRuns: Number(f.maxRuns) || 0,
      nextCheckAt: f.nextCheckAt ? new Date(f.nextCheckAt).toISOString() : '',
    };
    try {
      const r = editing ? await ops.patchTicket(initial.id, body) : await ops.addTicket(body);
      toast(editing ? 'Tarefa atualizada' : 'Tarefa criada');
      onSaved(r);
      onClose();
    } catch (e: any) {
      toast(e.message, 'err');
      setBusy(false);
    }
  };

  return (
    <Sheet visible title={editing ? `Editar tarefa #${initial.id}` : 'Criar tarefa'} onClose={onClose} full>
      <Label>Título</Label>
      <Input
        value={f.title}
        onChangeText={set('title')}
        maxLength={160}
        placeholder="Ex.: Revisar faturas do mês"
        autoFocus={!editing}
      />
      <Label>Status</Label>
      <View style={kitStyles.wrap}>
        {STATUSES.map((st) => (
          <Chip key={st} label={ST_LABEL[st]} on={f.status === st} onPress={() => set('status')(st)} />
        ))}
      </View>
      <Label>Prioridade</Label>
      <SegmentedControl
        options={[
          { value: 'low', label: 'Baixa' },
          { value: 'medium', label: 'Média' },
          { value: 'high', label: 'Alta' },
          { value: 'urgent', label: 'Urgente' },
        ]}
        value={f.priority}
        onChange={set('priority')}
      />
      <Label>Bot</Label>
      <BotChips bots={bots} value={f.bot || ''} onChange={set('bot')} emptyLabel="Sem bot" />
      <Label>Descrição</Label>
      <Input
        style={{ minHeight: 110, textAlignVertical: 'top' }}
        multiline
        value={f.description}
        onChangeText={set('description')}
        placeholder="Contexto, critérios de conclusão e arquivos relevantes..."
      />
      <Card style={{ gap: 10 }}>
        <View style={kitStyles.row}>
          <Switch value={Boolean(f.goal)} onValueChange={set('goal')} trackColor={{ true: t.accent }} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={kitStyles.row}>
              <NativeIcon sf="scope" fallback="locate-outline" size={14} color={t.accent} />
              <Text style={{ color: t.text, fontWeight: '700', fontSize: 14 }}>Objetivo contínuo (Auto-Wake)</Text>
            </View>
            <Text style={{ color: t.muted, fontSize: 12.5 }}>
              O bot acompanha e acorda sozinho até cumprir o critério de conclusão.
            </Text>
          </View>
        </View>
        {f.goal ? (
          <View style={{ gap: 8 }}>
            <Label>Critério de conclusão</Label>
            <Input
              value={f.doneCriteria || ''}
              onChangeText={set('doneCriteria')}
              placeholder="Ex.: Fatura paga ou PR aprovado"
            />
            <Label>Próximo despertar</Label>
            <DateTimeField value={f.nextCheckAt || ''} onChange={set('nextCheckAt')} />
            <Label>Intervalo padrão (min) · 0 = bot decide</Label>
            <Input
              keyboardType="number-pad"
              value={String(f.checkIntervalMin ?? 0)}
              onChangeText={(v) => set('checkIntervalMin')(v.replace(/\D/g, ''))}
            />
            <Label>Máx. ciclos · 0 = ilimitado</Label>
            <Input
              keyboardType="number-pad"
              value={String(f.maxRuns ?? 0)}
              onChangeText={(v) => set('maxRuns')(v.replace(/\D/g, ''))}
            />
          </View>
        ) : null}
      </Card>
      <View style={[kitStyles.row, { justifyContent: 'flex-end', marginTop: 4 }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn variant="primary" label="Salvar" busy={busy} disabled={!f.title.trim()} onPress={submit} />
      </View>
    </Sheet>
  );
}

export function TicketDetailSheet({
  ticket,
  onClose,
  onEdit,
  onChanged,
}: {
  ticket: any;
  onClose: () => void;
  onEdit: (t: any) => void;
  onChanged: () => void;
}) {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  const toast = useToast();
  const router = useRouter();
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState('');

  const act = async (key: string, fn: () => Promise<any>, ok?: string) => {
    setBusy(key);
    try {
      const r = await fn();
      if (ok) toast(ok);
      onChanged();
      return r;
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setBusy('');
    }
  };

  const canResume = Boolean(ticket.interrupted || (ticket.status === 'in_progress' && !ticket.running));
  const chatId = ticket.chatId && String(ticket.chatId).startsWith('web:') ? String(ticket.chatId).slice(4) : '';
  const comments: any[] = ticket.comments || [];

  return (
    <Sheet visible title={'#' + ticket.id + ' · ' + ticket.title} onClose={onClose} full>
      <View style={kitStyles.wrap}>
        <Badge kind={PRIO_KIND[ticket.priority] || 'muted'}>
          {PR_LABEL[ticket.priority] || ticket.priority}
        </Badge>
        {ticket.botName ? <Badge>{ticket.botName}</Badge> : null}
        {ticket.running ? <Badge kind="warn">Em execução</Badge> : null}
        {ticket.interrupted ? <Badge kind="err">Interrompida</Badge> : null}
        {ticket.goal ? <Badge kind="info">Goal</Badge> : null}
      </View>

      <Label>Status</Label>
      <View style={kitStyles.wrap}>
        {STATUSES.map((st) => (
          <Chip
            key={st}
            label={ST_LABEL[st]}
            on={ticket.status === st}
            icon={resolveStatusMeta(t, st).icon}
            onPress={() => {
              if (ticket.status !== st) act('st', () => ops.patchTicket(ticket.id, { status: st }));
            }}
          />
        ))}
      </View>

      <View style={kitStyles.wrap}>
        {canResume ? (
          <SmallBtn
            variant="primary"
            icon="refresh"
            label="Retomar"
            busy={busy === 'resume'}
            disabled={ticket.running}
            onPress={() => act('resume', () => ops.resumeTicket(ticket.id), 'Retomada iniciada!')}
          />
        ) : (
          <SmallBtn
            variant="primary"
            icon="play"
            label="Executar com bot"
            busy={busy === 'run'}
            disabled={ticket.running}
            onPress={() => act('run', () => ops.runTicket(ticket.id), 'Bot iniciado na tarefa!')}
          />
        )}
        {chatId ? (
          <SmallBtn
            icon="chatbubble-ellipses-outline"
            label="Abrir conversa"
            onPress={() => {
              onClose();
              router.push({ pathname: '/chat', params: { chat: chatId } } as any);
            }}
          />
        ) : null}
        <SmallBtn
          icon="create-outline"
          label="Editar"
          onPress={() => {
            onClose();
            onEdit(ticket);
          }}
        />
        <SmallBtn
          icon="trash-outline"
          variant="ghost"
          onPress={async () => {
            if (!(await confirmAsk('Apagar tarefa?', `Apagar a tarefa #${ticket.id}?`, 'Apagar'))) return;
            const r = await act('del', () => ops.deleteTicket(ticket.id), 'Removida');
            if (r !== undefined) onClose();
          }}
        />
      </View>

      {ticket.goal ? (
        <Card style={{ gap: 6 }}>
          <View style={kitStyles.row}>
            <NativeIcon sf="scope" fallback="locate-outline" size={15} color={t.accent} />
            <Text style={{ color: t.text, fontWeight: '700', fontSize: 14.5 }}>Objetivo contínuo</Text>
          </View>
          {ticket.doneCriteria ? <Text style={opsStyles.muted}>Critério: {ticket.doneCriteria}</Text> : null}
          {ticket.nextCheckAt ? (
            <View style={kitStyles.row}>
              <NativeIcon sf="clock" fallback="time-outline" size={13} color={t.muted} />
              <Text style={opsStyles.muted}>Próximo despertar: {dateTime(ticket.nextCheckAt)}</Text>
            </View>
          ) : null}
        </Card>
      ) : null}

      {ticket.description ? (
        <Card>
          <Text selectable style={{ color: t.text, fontSize: 14.5, lineHeight: 21 }}>
            {ticket.description}
          </Text>
        </Card>
      ) : null}

      <Label>{`Comentários (${comments.length})`}</Label>
      {!comments.length ? <Text style={opsStyles.muted}>Nenhum comentário ainda.</Text> : null}
      {comments.map((c) => (
        <Card key={c.id} style={{ gap: 4, padding: 12 }}>
          <View style={kitStyles.row}>
            <Text style={{ color: t.text, fontWeight: '700', flex: 1, fontSize: 14 }}>{c.author}</Text>
            <Text style={opsStyles.muted}>{ago(c.at)}</Text>
          </View>
          <Text selectable style={{ color: t.text, fontSize: 14.5, lineHeight: 20 }}>
            {c.text}
          </Text>
        </Card>
      ))}
      <View style={kitStyles.row}>
        <Input
          style={{ flex: 1 }}
          value={comment}
          onChangeText={setComment}
          placeholder="Adicionar comentário ou instrução…"
          multiline
        />
        <SmallBtn
          icon="send"
          variant="primary"
          busy={busy === 'cm'}
          disabled={!comment.trim()}
          onPress={async () => {
            const r = await act('cm', () => ops.commentTicket(ticket.id, comment.trim()));
            if (r !== undefined) setComment('');
          }}
        />
      </View>
    </Sheet>
  );
}

export function RunnerSheet({
  runner,
  bots,
  onClose,
  onSaved,
}: {
  runner: any;
  bots: any[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTheme();
  const toast = useToast();
  const [f, setF] = useState({
    enabled: Boolean(runner?.enabled),
    intervalMin: String(runner?.intervalMin ?? 10),
    defaultBot: runner?.defaultBot || 'default',
    maxConcurrent: String(runner?.maxConcurrent ?? 1),
    respectQuietHours: runner?.respectQuietHours !== false,
    onlyAssigned: Boolean(runner?.onlyAssigned),
  });
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await ops.saveTicketRunner({
        enabled: f.enabled,
        intervalMin: Math.min(1440, Math.max(1, Number(f.intervalMin) || 10)),
        defaultBot: f.defaultBot || 'default',
        maxConcurrent: Math.min(5, Math.max(1, Number(f.maxConcurrent) || 1)),
        respectQuietHours: f.respectQuietHours,
        onlyAssigned: f.onlyAssigned,
      });
      toast('Configuração do Auto-Executor salva');
      onSaved();
      onClose();
    } catch (e: any) {
      toast(e.message, 'err');
      setBusy(false);
    }
  };

  return (
    <Sheet visible title="Auto-Executor de Tarefas" onClose={onClose}>
      <Card>
        <View style={kitStyles.row}>
          <Switch value={f.enabled} onValueChange={(v) => setF({ ...f, enabled: v })} trackColor={{ true: t.accent }} />
          <Text style={{ color: t.text, flex: 1, fontSize: 13.5, lineHeight: 19 }}>
            <Text style={{ fontWeight: '700' }}>Monitoramento automático</Text> · Varre a fila "A fazer" e executa
            tarefas automaticamente com um bot.
          </Text>
        </View>
      </Card>
      <Label>Intervalo (min) · 1–1440</Label>
      <Input
        keyboardType="number-pad"
        value={f.intervalMin}
        onChangeText={(v) => setF({ ...f, intervalMin: v.replace(/\D/g, '') })}
      />
      <Label>Bot padrão</Label>
      <View style={kitStyles.wrap}>
        {bots.map((b) => (
          <Chip key={b.id} label={b.name} on={f.defaultBot === b.id} onPress={() => setF({ ...f, defaultBot: b.id })} />
        ))}
      </View>
      <Label>Máx. simultâneas · 1 evita conflitos no git/workspace</Label>
      <Input
        keyboardType="number-pad"
        value={f.maxConcurrent}
        onChangeText={(v) => setF({ ...f, maxConcurrent: v.replace(/\D/g, '') })}
      />
      <Card style={{ gap: 10 }}>
        <View style={kitStyles.row}>
          <Switch
            value={f.respectQuietHours}
            onValueChange={(v) => setF({ ...f, respectQuietHours: v })}
            trackColor={{ true: t.accent }}
          />
          <Text style={{ color: t.text, flex: 1, fontSize: 14 }}>
            Respeitar horário de silêncio (Quiet Hours)
          </Text>
        </View>
        <View style={[s.sep, { backgroundColor: t.sep }]} />
        <View style={kitStyles.row}>
          <Switch
            value={f.onlyAssigned}
            onValueChange={(v) => setF({ ...f, onlyAssigned: v })}
            trackColor={{ true: t.accent }}
          />
          <Text style={{ color: t.text, flex: 1, fontSize: 14 }}>
            Executar apenas tarefas com bot já atribuído
          </Text>
        </View>
      </Card>
      <View style={[kitStyles.row, { justifyContent: 'flex-end', marginTop: 4 }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn variant="primary" label="Salvar" busy={busy} onPress={save} />
      </View>
    </Sheet>
  );
}

export function RunnerBar({
  runner,
  bots,
  busy,
  onToggle,
  onConfigure,
  onTick,
}: {
  runner: any;
  bots: any[];
  busy: string;
  onToggle: () => void;
  onConfigure: () => void;
  onTick: () => void;
}) {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  if (!runner) return null;
  const botObj = bots.find((b) => b.id === runner.defaultBot);
  const active = (runner.activeRuns || []).length;
  return (
    <Card style={[runner.enabled && { borderColor: t.ok + '66' }]}>
      <View style={kitStyles.row}>
        <Switch
          value={Boolean(runner.enabled)}
          onValueChange={onToggle}
          disabled={busy === 'toggle'}
          trackColor={{ true: t.ok }}
        />
        <Text style={{ color: t.text, fontWeight: '700', flex: 1, fontSize: 14.5 }}>
          Monitoramento automático
        </Text>
        <SmallBtn icon="play" label="Fila agora" busy={busy === 'tick'} onPress={onTick} />
        <SmallBtn icon="settings-outline" onPress={onConfigure} />
      </View>
      <View style={kitStyles.wrap}>
        <Text style={opsStyles.muted}>a cada {runner.intervalMin} min</Text>
        {botObj ? (
          <View style={kitStyles.row}>
            <BotAvatar bot={botObj} size={16} />
            <Text style={opsStyles.muted}>{botObj.name}</Text>
          </View>
        ) : (
          <Text style={opsStyles.muted}>{runner.defaultBot}</Text>
        )}
        <Text style={opsStyles.muted}>{runner.queueCount ?? 0} na fila</Text>
        {active > 0 ? <Badge kind="warn">{active} rodando</Badge> : null}
        {runner.lastScanAt ? (
          <Text style={opsStyles.muted}>última varredura há {ago(runner.lastScanAt)}</Text>
        ) : null}
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  sep: { height: StyleSheet.hairlineWidth },
});
