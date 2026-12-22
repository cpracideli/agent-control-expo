import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { theme } from '@/constants/theme';
import { hookUrl, schedApi } from '@/lib/bots/api';
import { humanCron, nextCronRun } from '@/lib/bots/cron';
import { dateTime, useAction } from '@/lib/ops/util';
import { Chip, Label, Sheet, SmallBtn, kitStyles, useToast } from '@/components/ops/kit';
import DateTimeField from '@/components/ops/DateTimeField';
import BotPicker from '@/components/bots/BotPicker';

const CRON_HELP: [string, string][] = [['0 8 * * *', 'todo dia às 8h'], ['0 9 * * 1-5', 'dias úteis às 9h'], ['*/30 * * * *', 'a cada 30 min'], ['0 18 * * 5', 'sexta às 18h']];

const Check = ({ on, onChange, title, hint }: { on: boolean; onChange: (v: boolean) => void; title: string; hint: string }) => (
  <View style={kitStyles.row}><Switch value={on} onValueChange={onChange} /><Text style={{ color: theme.text, flex: 1, fontSize: 13.5 }}><Text style={{ fontWeight: '800' }}>{title}</Text> · {hint}</Text></View>
);

export default function ScheduleForm({ initial, chats, bots, onClose, onSaved }: { initial: any; chats: any[]; bots: any[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const editing = Boolean(initial?.id);
  const [f, setF] = useState<any>(() => ({
    chatId: chats[0]?.id || '', kind: 'cron', cron: '0 8 * * *', at: '', description: '', prompt: '', bot: '', webhook: false, quiet: false,
    readOnly: false, respectQuietHours: false, urgent: false, triage: false, nudge: false, watchOn: false, watchCommand: '', watchEvery: '30', ...initial,
    ...(initial?.id ? {
      kind: initial.cron ? 'cron' : initial.at ? 'at' : 'none', at: initial.at || '', cron: initial.cron || '0 8 * * *', bot: initial.bot || '',
      webhook: Boolean(initial.webhook), quiet: Boolean(initial.quiet), readOnly: Boolean(initial.readOnly), respectQuietHours: Boolean(initial.respectQuietHours),
      urgent: Boolean(initial.urgent), triage: Boolean(initial.triage), nudge: Boolean(initial.nudge),
      watchOn: Boolean(initial.watch), watchCommand: initial.watch?.command || '', watchEvery: String(initial.watch?.every || 30),
    } : {}),
  }));
  const [busy, run] = useAction(toast);
  const [chatOpen, setChatOpen] = useState(false);
  const set = (k: string) => (v: any) => setF((c: any) => ({ ...c, [k]: v }));
  const nextAt = f.kind === 'cron' ? nextCronRun(f.cron) : null;
  const chatBot = (chats.find((c) => c.id === f.chatId) || {}).bot;
  const chatBotObj = bots.find((b) => b.id === (chatBot || 'default'));
  const botName = (id: string) => bots.find((b) => b.id === id)?.name || id;
  const chat = chats.find((c) => c.id === f.chatId);

  const submit = async () => {
    if (f.kind === 'none' && !f.webhook && !f.watchOn) return toast('Escolha pelo menos um gatilho: horário, webhook ou observação.', 'err');
    if (f.kind === 'at' && !f.at) return toast('Informe a data e hora.', 'err');
    const body = {
      description: f.description, prompt: f.prompt, bot: f.bot || '', webhook: f.webhook, quiet: f.quiet,
      readOnly: f.readOnly, respectQuietHours: f.respectQuietHours, urgent: f.urgent, triage: f.triage, nudge: f.nudge,
      watch: f.watchOn ? { command: f.watchCommand, every: Number(f.watchEvery) } : null,
      ...(f.kind === 'cron' ? { cron: f.cron } : f.kind === 'at' ? { at: new Date(f.at).toISOString() } : editing ? { cron: '', at: '' } : {}),
    };
    const r = editing ? await run('save', () => schedApi.patch(f.id, body), 'Agendamento salvo') : await run('save', () => schedApi.add({ chatId: f.chatId, ...body }), 'Agendamento criado');
    if (r) { onSaved(); onClose(); }
  };

  return (
    <Sheet visible full title={editing ? `Editar agendamento #${f.id}` : 'Novo agendamento'} onClose={onClose}>
      <Label>Entregar em</Label>
      <Pressable disabled={editing} onPress={() => setChatOpen(true)} style={[s.pick, editing && { opacity: 0.6 }]}>
        <Text style={{ color: theme.text, flex: 1 }} numberOfLines={1}>{chat ? (chat.kind === 'web' ? 'Web · ' : 'WhatsApp · ') + chat.title : f.chatId || '—'}</Text>
      </Pressable>
      <Text style={kitStyles.muted}>A resposta final vai para esta conversa</Text>
      <Sheet visible={chatOpen} title="Entregar em" onClose={() => setChatOpen(false)}>
        {chats.map((c) => (
          <Pressable key={c.id} onPress={() => { set('chatId')(c.id); setChatOpen(false); }} style={[s.pick, c.id === f.chatId && { borderColor: theme.accent }]}>
            <Text style={{ color: theme.text }} numberOfLines={1}>{c.kind === 'web' ? 'Web · ' : 'WhatsApp · '}{c.title}</Text>
          </Pressable>
        ))}
      </Sheet>

      <Label>Bot · quem executa a rotina</Label>
      <BotPicker bots={bots} value={f.bot} onChange={set('bot')} label="Bot" emptyBot={chatBotObj} emptyLabel={`o da conversa (${botName(chatBot || 'default')})`} />

      <Label>Quando</Label>
      <View style={kitStyles.wrap}>
        <Chip label="Recorrente (cron)" on={f.kind === 'cron'} onPress={() => set('kind')('cron')} />
        <Chip label="Uma vez" on={f.kind === 'at'} onPress={() => set('kind')('at')} />
        <Chip label="Sem horário (só gatilhos)" on={f.kind === 'none'} onPress={() => set('kind')('none')} />
      </View>
      {f.kind === 'cron' ? (
        <>
          <TextInput style={[kitStyles.input, { fontFamily: 'monospace' }]} value={f.cron} onChangeText={set('cron')} autoCapitalize="none" autoCorrect={false} placeholder="0 8 * * *" placeholderTextColor={theme.muted} />
          <Text style={kitStyles.muted}>{nextAt ? `${humanCron(f.cron)} · Próximo: ${dateTime(nextAt)}` : 'Expressão cron inválida'} · minuto hora dia mês dia-da-semana</Text>
          <View style={kitStyles.wrap}>{CRON_HELP.map(([c, l]) => <Chip key={c} label={l} on={f.cron === c} onPress={() => set('cron')(c)} />)}</View>
        </>
      ) : null}
      {f.kind === 'at' ? <DateTimeField value={f.at} onChange={set('at')} /> : null}

      <View style={s.box}>
        <Check on={f.webhook} onChange={set('webhook')} title="Webhook" hint="uma URL que dispara a rotina quando recebe um POST (o corpo vai junto como dados)" />
        {editing && f.webhook && initial.hookToken ? (
          <View style={{ gap: 6 }}>
            <Text style={[kitStyles.pre]} selectable numberOfLines={3}>{hookUrl(initial)}</Text>
            <View style={kitStyles.wrap}>
              <SmallBtn icon="link-outline" label="copiar" onPress={async () => { await Clipboard.setStringAsync(hookUrl(initial)); toast('Copiado'); }} />
              <SmallBtn icon="refresh" label="Nova URL" onPress={async () => { const r = await run('tok', () => schedApi.patch(f.id, { newToken: true }), 'Nova URL gerada (a antiga parou de funcionar)'); if (r) { onSaved(); onClose(); } }} />
            </View>
          </View>
        ) : null}
        <Check on={f.watchOn} onChange={set('watchOn')} title="Observar mudanças" hint="roda um comando de tempos em tempos e só dispara quando a saída muda" />
        {f.watchOn ? (
          <View style={{ gap: 8 }}>
            <View style={kitStyles.wrap}>
              <Chip label="Preset: Novo e-mail (Gmail)" onPress={() => setF({ ...f, watchCommand: '~/bin/gmail.py list --unread --limit 5', watchEvery: '15', quiet: true })} />
              <Chip label="Preset: Pasta inbox" onPress={() => setF({ ...f, watchCommand: 'ls -lt /home/node/workspace/inbox | head -n 10', watchEvery: '10', quiet: true })} />
            </View>
            <Label>Comando (bash)</Label>
            <TextInput style={[kitStyles.input, { fontFamily: 'monospace' }]} value={f.watchCommand} onChangeText={set('watchCommand')} autoCapitalize="none" autoCorrect={false} multiline placeholder="curl -s https://exemplo.com/status | jq .versao" placeholderTextColor={theme.muted} />
            <Text style={kitStyles.muted}>A saída nova vai junto para o agente</Text>
            <Label>A cada (minutos) · 5–1440</Label>
            <TextInput style={kitStyles.input} keyboardType="number-pad" value={String(f.watchEvery)} onChangeText={(v) => set('watchEvery')(v.replace(/\D/g, ''))} />
          </View>
        ) : null}
        {editing && initial.watchError ? <Text style={{ color: theme.danger, fontSize: 12.5 }}>Última verificação falhou: {initial.watchError}</Text> : null}
        <Check on={f.quiet} onChange={set('quiet')} title="Silenciosa" hint="não manda nada quando não houver novidade" />
        <Check on={f.readOnly} onChange={set('readOnly')} title="Somente leitura (Read-Only)" hint="Bloqueia envios e alterações em código (ideal para pesquisa proativa)" />
        <Check on={f.respectQuietHours} onChange={set('respectQuietHours')} title="Respeitar horário de silêncio" hint="Adia execuções fora do expediente e roda em lote ao encerrar" />
        <Check on={f.triage} onChange={set('triage')} title="Triagem rápida prévia" hint="Usa modelo leve para filtrar ruído antes do modelo principal" />
        <Check on={f.nudge} onChange={set('nudge')} title="Modo Nudge" hint="Envia sugestão com 1 clique / votação no WhatsApp em vez de agir sozinho" />
        <Check on={f.urgent} onChange={set('urgent')} title="Urgente" hint="Ignora horário de silêncio e pausa por teto mensal" />
      </View>

      <Label>Descrição</Label>
      <TextInput style={kitStyles.input} value={f.description} onChangeText={set('description')} placeholder="Resumo de notícias de IA" placeholderTextColor={theme.muted} />
      <Label>Instrução</Label>
      <TextInput style={[kitStyles.input, { minHeight: 120, textAlignVertical: 'top' }]} multiline value={f.prompt} onChangeText={set('prompt')} placeholderTextColor={theme.muted} />
      <Text style={kitStyles.muted}>Roda numa sessão nova, sem contexto: escreva tudo o que o agente precisa saber.</Text>
      <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn variant="primary" label="Salvar" busy={busy === 'save'} disabled={!f.description.trim() || !f.prompt.trim()} onPress={submit} />
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  pick: { padding: 12, borderRadius: 12, backgroundColor: theme.cardAlt, borderWidth: 1, borderColor: 'transparent' },
  box: { gap: 10, padding: 12, borderRadius: 14, backgroundColor: theme.cardAlt, borderWidth: 1, borderColor: theme.border },
});
