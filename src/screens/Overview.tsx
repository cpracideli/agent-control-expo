// Visão geral: status do container/ponte, totais, execuções, ações do Coolify, conversas e envio de WhatsApp.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { theme } from '@/constants/theme';
import { ops } from '@/lib/ops/bridge';
import { ago, dur, usd, useAction, useLoad } from '@/lib/ops/util';
import { Badge, ErrorLine, Label, Page, Section, SmallBtn, ToastHost, confirmAsk, kitStyles, useToast, type IconName, type Kind } from '@/components/ops/kit';

export default function OverviewScreen() {
  return <ToastHost><Inner /></ToastHost>;
}

const statusKind = (v: any): Kind => (String(v).startsWith('running') ? 'ok' : /exit|stop/.test(String(v)) ? 'err' : 'warn');

function Stat({ icon, label, children, sub }: { icon: IconName; label: string; children: React.ReactNode; sub?: string }) {
  return (
    <View style={s.stat}>
      <View style={kitStyles.row}><Ionicons name={icon} size={13} color={theme.muted} /><Text style={kitStyles.muted}>{label}</Text></View>
      {typeof children === 'string' || typeof children === 'number' ? <Text style={s.big}>{children}</Text> : children}
      {sub ? <Text style={kitStyles.muted} numberOfLines={1}>{sub}</Text> : null}
    </View>
  );
}

function Inner() {
  const toast = useToast();
  const router = useRouter();
  const app = useLoad(() => ops.coolifyStatus(), [], 20000);
  const ov = useLoad(() => ops.overview(), [], 10000);
  const chats = useLoad(() => ops.chats(), [], 20000);
  const [busy, run] = useAction(toast);
  const [to, setTo] = useState('');
  const [msg, setMsg] = useState('');
  const [more, setMore] = useState(false);

  const all = chats.data || [];
  const vis = more ? all : all.slice(0, 8);
  const waChats = all.filter((c) => c.kind === 'whatsapp');
  const tot = all.reduce((a, c) => ({ runs: a.runs + c.totals.runs, cost: a.cost + c.totals.cost, ms: a.ms + c.totals.ms, errors: a.errors + c.totals.errors }), { runs: 0, cost: 0, ms: 0, errors: 0 });
  const o = ov.data;

  const restart = async () => { if (await confirmAsk('Reiniciar o agente?', 'Tarefas em andamento serão interrompidas.', 'Reiniciar')) run('restart', ops.coolifyRestart, 'Reinício solicitado'); };
  const redeploy = async () => { if (await confirmAsk('Fazer redeploy?', 'Fazer redeploy do agente (puxa o compose do repo)?', 'Redeploy')) run('deploy', ops.coolifyDeploy, 'Deploy enfileirado'); };
  const stopRun = (r: any) => run(r.chatId, () => ops.stopChat(r.chatId), 'Interrompido').then(() => ov.reload());
  const send = async () => { const r = await run('send', () => ops.sendWhatsApp(to.trim(), msg), 'Mensagem enviada'); if (r) setMsg(''); };
  const refreshAll = async () => { await Promise.all([app.reload(), ov.reload(), chats.reload()]); };
  const [pulling, setPulling] = useState(false);

  return (
    <Page refreshing={pulling} onRefresh={async () => { setPulling(true); await refreshAll(); setPulling(false); }}>
      <ErrorLine error={ov.error ? 'Bridge: ' + ov.error : undefined} onRetry={() => ov.reload()} />
      <ErrorLine error={app.error ? 'Coolify: ' + app.error : undefined} onRetry={() => app.reload()} />

      <View style={s.grid}>
        <Stat icon="cube-outline" label="Container"><Badge kind={statusKind(app.data?.status)}>{app.data?.status || '…'}</Badge></Stat>
        <Stat icon="hardware-chip-outline" label="Ponte" sub={o ? 'ativa há ' + dur(o.uptime * 1000) : undefined}>{o ? 'v' + String(o.version).slice(0, 7) : ov.error ? 'offline' : '…'}</Stat>
        <Stat icon="pulse-outline" label="Execuções" sub={`${tot.errors} com erro`}>{String(tot.runs)}</Stat>
        <Stat icon="cash-outline" label="Custo" sub={'trabalho: ' + dur(tot.ms)}>{usd(tot.cost)}</Stat>
        <Stat icon="sparkles-outline" label="ai-memory"><Badge kind={o?.aiMemory?.status === 'ok' ? 'ok' : 'warn'}>{o?.aiMemory?.status || '…'}</Badge></Stat>
      </View>

      <Section icon="play-outline" title="Em andamento" count={o ? o.running.length : undefined}>
        {o && !o.running.length ? <Text style={kitStyles.muted}>Nada rodando agora.</Text> : null}
        {o?.running.map((r: any) => (
          <View key={r.chatId} style={kitStyles.row}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: '700' }}>{r.chatId.startsWith('web:') ? 'Web' : r.chatId.split('@')[0]}</Text>
              <Text style={kitStyles.muted} numberOfLines={2}>"{r.prompt}" · há {ago(r.started)}</Text>
            </View>
            <SmallBtn variant="danger" icon="stop" label="Parar" busy={busy === r.chatId} onPress={() => stopRun(r)} />
          </View>
        ))}
      </Section>

      <Section icon="cube-outline" title="Ações do container">
        <Text style={kitStyles.muted} numberOfLines={1}>{app.data?.git_repository || '…'}@{app.data?.git_branch || ''}</Text>
        <View style={kitStyles.wrap}>
          <SmallBtn variant="warn" icon="refresh" label="Reiniciar" disabled={Boolean(busy)} onPress={restart} />
          <SmallBtn icon="rocket-outline" label="Redeploy" disabled={Boolean(busy)} onPress={redeploy} />
        </View>
        <Text style={kitStyles.muted}>Mudanças em variáveis só valem depois de reiniciar ou fazer redeploy.</Text>
      </Section>

      <Section icon="chatbubbles-outline" title="Conversas" count={all.length}>
        {chats.data && !all.length ? <Text style={kitStyles.muted}>Nenhuma conversa ainda.</Text> : null}
        {vis.map((c) => {
          const web = c.kind === 'web';
          return (
            <Pressable key={c.id} disabled={!web} onPress={() => router.push({ pathname: '/chat', params: { chat: c.id.slice(4) } } as any)} style={({ pressed }) => [kitStyles.row, s.chat, pressed && { opacity: 0.7 }]}>
              <Ionicons name={web ? 'globe-outline' : 'phone-portrait-outline'} size={17} color={theme.muted} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.text, fontWeight: '700' }} numberOfLines={1}>{c.title}</Text>
                <Text style={kitStyles.muted} numberOfLines={1}>{c.provider} · {c.totals.runs} execuções · {usd(c.totals.cost)} · última {ago((c.runs.at(-1) || {}).at) || '—'}</Text>
              </View>
              {c.running ? <Badge kind="warn">rodando</Badge> : c.totals.errors ? <Badge kind="err">{c.totals.errors} erros</Badge> : <Badge>ok</Badge>}
            </Pressable>
          );
        })}
        {all.length > 8 ? <SmallBtn block label={more ? 'Mostrar menos' : `Mostrar mais (${all.length - 8})`} onPress={() => setMore(!more)} /> : null}
      </Section>

      <Section icon="send-outline" title="Enviar WhatsApp">
        {o?.whatsapp?.sharedNumber ? <Text style={kitStyles.muted}>🔒 Número compartilhado: o envio para terceiros ou grupos está bloqueado (somente seu próprio número). Conecte seu WhatsApp em Provedores → Canais para enviar mensagens a outras pessoas.</Text> : null}
        <Label>Para · número com DDI ou id do WhatsApp</Label>
        <TextInput style={kitStyles.input} keyboardType="phone-pad" autoCapitalize="none" value={to} onChangeText={setTo} placeholder="+55 11 99999-8888" placeholderTextColor={theme.muted} />
        {waChats.length ? (
          <View style={kitStyles.wrap}>
            {waChats.slice(0, 6).map((c) => (
              <Pressable key={c.id} onPress={() => setTo(c.id)} style={s.sug}><Text style={{ color: theme.text, fontSize: 12.5 }} numberOfLines={1}>{c.title}</Text></Pressable>
            ))}
          </View>
        ) : null}
        <Label>Mensagem</Label>
        <TextInput style={[kitStyles.input, { minHeight: 80, textAlignVertical: 'top' }]} multiline value={msg} onChangeText={setMsg} placeholderTextColor={theme.muted} />
        <SmallBtn variant="primary" icon="send" label="Enviar pelo número do bot" busy={busy === 'send'} disabled={!to.trim() || !msg.trim()} onPress={send} block />
      </Section>
    </Page>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { flexGrow: 1, flexBasis: '45%', gap: 4, padding: 12, borderRadius: 14, backgroundColor: theme.card, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  big: { color: theme.text, fontSize: 20, fontWeight: '800' },
  chat: { paddingVertical: 6 },
  sug: { maxWidth: 170, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.cardAlt },
});
