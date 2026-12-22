// Visão geral: status do container/ponte, totais, execuções, ações do Coolify, conversas e envio de WhatsApp.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { Button, Card, GroupedList, GroupedRow, Input, SectionHeader } from '@/components/ui';
import { ProvIcon } from '@/components/ProvIcon';
import { useAuth } from '@/lib/auth';
import { ops } from '@/lib/ops/bridge';
import { useNavigateScreen } from '@/lib/ops/nav';
import { ago, dur, usd, useAction, useLoad } from '@/lib/ops/util';
import {
  Badge,
  ErrorLine,
  Label,
  Page,
  Section,
  SmallBtn,
  ToastHost,
  confirmAsk,
  iconToSf,
  kitStyles,
  useOpsStyles,
  useToast,
  type IconName,
  type Kind,
} from '@/components/ops/kit';

export default function OverviewScreen() {
  return (
    <ToastHost>
      <Inner />
    </ToastHost>
  );
}

const statusKind = (v: any): Kind =>
  String(v).startsWith('running') ? 'ok' : /exit|stop/.test(String(v)) ? 'err' : 'warn';

function Stat({
  icon,
  label,
  children,
  sub,
}: {
  icon: IconName;
  label: string;
  children: React.ReactNode;
  sub?: string;
}) {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  return (
    <Card style={s.stat}>
      <View style={kitStyles.row}>
        <NativeIcon sf={iconToSf(icon)} fallback={icon} size={13} color={t.muted} />
        <Text style={opsStyles.muted}>{label}</Text>
      </View>
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text style={[s.big, { color: t.text }]}>{children}</Text>
      ) : (
        children
      )}
      {sub ? (
        <Text style={opsStyles.muted} numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </Card>
  );
}

function Inner() {
  const t = useTheme();
  const opsStyles = useOpsStyles();
  const toast = useToast();
  const navigateScreen = useNavigateScreen();
  const { coolify } = useAuth();
  const app = useLoad(coolify ? () => ops.coolifyStatus() : null, [coolify], 20000);
  const ov = useLoad(() => ops.overview(), [], 10000);
  const chats = useLoad(() => ops.chats(), [], 20000);
  const [busy, run] = useAction(toast);
  const [to, setTo] = useState('');
  const [msg, setMsg] = useState('');
  const [more, setMore] = useState(false);

  const all: any[] = Array.isArray(chats.data) ? chats.data : [];
  const vis = more ? all : all.slice(0, 8);
  const waChats = all.filter((c) => c?.kind === 'whatsapp');
  const tot = all.reduce(
    (a, c) => ({
      runs: a.runs + (c?.totals?.runs || 0),
      cost: a.cost + (c?.totals?.cost || 0),
      ms: a.ms + (c?.totals?.ms || 0),
      errors: a.errors + (c?.totals?.errors || 0),
    }),
    { runs: 0, cost: 0, ms: 0, errors: 0 },
  );
  const o = ov.data;
  const running: any[] = Array.isArray(o?.running) ? o.running : [];

  const restart = async () => {
    if (!coolify) return;
    if (await confirmAsk('Reiniciar o agente?', 'Tarefas em andamento serão interrompidas.', 'Reiniciar')) {
      run('restart', ops.coolifyRestart, 'Reinício solicitado');
    }
  };
  const redeploy = async () => {
    if (!coolify) return;
    if (await confirmAsk('Fazer redeploy?', 'Fazer redeploy do agente (puxa o compose do repo)?', 'Redeploy')) {
      run('deploy', ops.coolifyDeploy, 'Deploy enfileirado');
    }
  };
  const stopRun = (r: any) =>
    run(r.chatId, () => ops.stopChat(r.chatId), 'Interrompido').then(() => ov.reload());
  const send = async () => {
    const r = await run('send', () => ops.sendWhatsApp(to.trim(), msg), 'Mensagem enviada');
    if (r) setMsg('');
  };
  const refreshAll = async () => {
    await Promise.all([coolify ? app.reload() : Promise.resolve(), ov.reload(), chats.reload()]);
  };
  const [pulling, setPulling] = useState(false);

  return (
    <Page
      refreshing={pulling}
      onRefresh={async () => {
        setPulling(true);
        await refreshAll();
        setPulling(false);
      }}
    >
      <ErrorLine error={ov.error ? 'Bridge: ' + ov.error : undefined} onRetry={() => ov.reload()} />
      {coolify ? (
        <ErrorLine error={app.error ? 'Coolify: ' + app.error : undefined} onRetry={() => app.reload()} />
      ) : null}

      <View style={s.grid}>
        <Stat icon="cube-outline" label="Container">
          {coolify ? (
            <Badge kind={statusKind(app.data?.status)}>{app.data?.status || '…'}</Badge>
          ) : (
            <Badge kind="muted">não configurado</Badge>
          )}
        </Stat>
        <Stat
          icon="hardware-chip-outline"
          label="Ponte"
          sub={o ? 'ativa há ' + dur((o.uptime || 0) * 1000) : undefined}
        >
          {o ? 'v' + String(o.version || '').slice(0, 7) : ov.error ? 'offline' : '…'}
        </Stat>
        <Stat icon="pulse-outline" label="Execuções" sub={`${tot.errors} com erro`}>
          {String(tot.runs)}
        </Stat>
        <Stat icon="cash-outline" label="Custo" sub={'trabalho: ' + dur(tot.ms)}>
          {usd(tot.cost)}
        </Stat>
        <Stat icon="sparkles-outline" label="ai-memory">
          <Badge kind={o?.aiMemory?.status === 'ok' ? 'ok' : 'warn'}>{o?.aiMemory?.status || '…'}</Badge>
        </Stat>
      </View>

      <Section icon="play-outline" title="Em andamento" count={o ? running.length : undefined}>
        {o && !running.length ? <Text style={opsStyles.muted}>Nada rodando agora.</Text> : null}
        {running.map((r: any, idx: number) => {
          const cid = String(r?.chatId || '');
          return (
            <View key={cid || String(idx)} style={[kitStyles.row, s.runItem, { backgroundColor: t.sunken }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: t.text, fontWeight: '600', fontSize: 14.5 }}>
                  {cid.startsWith('web:') ? 'Web' : cid.split('@')[0] || 'Execução'}
                </Text>
                <Text style={opsStyles.muted} numberOfLines={2}>
                  “{r?.prompt || ''}” · há {ago(r?.started)}
                </Text>
              </View>
              <SmallBtn
                variant="danger"
                icon="stop"
                label="Parar"
                busy={busy === cid}
                onPress={() => stopRun(r)}
              />
            </View>
          );
        })}
      </Section>

      <Section icon="cube-outline" title="Ações do container">
        {coolify ? (
          <>
            <Text style={opsStyles.muted} numberOfLines={1}>
              {app.data?.git_repository || '…'}@{app.data?.git_branch || ''}
            </Text>
            <View style={kitStyles.wrap}>
              <SmallBtn
                variant="warn"
                icon="refresh"
                label="Reiniciar"
                disabled={Boolean(busy)}
                onPress={restart}
              />
              <SmallBtn
                icon="rocket-outline"
                label="Redeploy"
                disabled={Boolean(busy)}
                onPress={redeploy}
              />
            </View>
            <Text style={opsStyles.muted}>
              Mudanças em variáveis só valem depois de reiniciar ou fazer redeploy.
            </Text>
          </>
        ) : (
          <Text style={opsStyles.muted}>
            Integração com Coolify não configurada neste servidor (reinício e redeploy indisponíveis).
          </Text>
        )}
      </Section>

      <View style={{ gap: 6 }}>
        <SectionHeader title={`Conversas (${all.length})`} />
        {chats.data && !all.length ? (
          <Card>
            <Text style={opsStyles.muted}>Nenhuma conversa ainda.</Text>
          </Card>
        ) : (
          <GroupedList>
            {vis.map((c) => {
              const web = c?.kind === 'web';
              const lastRun = Array.isArray(c?.runs) ? c.runs.at(-1) : null;
              const chatParam = String(c?.id || '').replace(/^web:/, '');
              const cRuns = c?.totals?.runs || 0;
              const cCost = c?.totals?.cost || 0;
              const cErrs = c?.totals?.errors || 0;
              return (
                <GroupedRow
                  key={String(c?.id || '')}
                  title={c?.title || chatParam || 'Conversa'}
                  subtitle={`${c?.provider || '—'} · ${cRuns} execuções · ${usd(cCost)} · última ${ago(lastRun?.at) || '—'}`}
                  icon={{
                    sf: web ? 'globe' : 'iphone',
                    fallback: web ? 'globe-outline' : 'phone-portrait-outline',
                    color: web ? t.accent : t.ok,
                  }}
                  right={
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      {c?.provider ? <ProvIcon id={c.provider} size={14} /> : null}
                      {c?.running ? (
                        <Badge kind="warn">rodando</Badge>
                      ) : cErrs ? (
                        <Badge kind="err">{cErrs} erros</Badge>
                      ) : (
                        <Badge kind="ok">ok</Badge>
                      )}
                    </View>
                  }
                  chevron={web}
                  onPress={web && chatParam ? () => navigateScreen('chat', { chat: chatParam }) : undefined}
                />
              );
            })}
          </GroupedList>
        )}
        {all.length > 8 ? (
          <SmallBtn
            block
            label={more ? 'Mostrar menos' : `Mostrar mais (${all.length - 8})`}
            onPress={() => setMore(!more)}
          />
        ) : null}
      </View>

      <Section icon="send-outline" title="Enviar WhatsApp">
        {o?.whatsapp?.sharedNumber ? (
          <View style={[s.lockNote, { backgroundColor: t.sunken }]}>
            <NativeIcon sf="lock.fill" fallback="lock-closed-outline" size={14} color={t.muted} />
            <Text style={[opsStyles.muted, { flex: 1 }]}>
              Número compartilhado: o envio para terceiros ou grupos está bloqueado (somente seu próprio
              número). Conecte seu WhatsApp em Provedores › Canais para enviar mensagens a outras pessoas.
            </Text>
          </View>
        ) : null}
        <Label>Para · número com DDI ou id do WhatsApp</Label>
        <Input
          keyboardType="phone-pad"
          autoCapitalize="none"
          value={to}
          onChangeText={setTo}
          placeholder="+55 11 99999-8888"
        />
        {waChats.length ? (
          <View style={kitStyles.wrap}>
            {waChats.slice(0, 6).map((c) => (
              <Pressable
                key={String(c.id)}
                onPress={() => {
                  glassHaptic.selection();
                  setTo(String(c.id || ''));
                }}
                style={({ pressed }) => [
                  s.sug,
                  { backgroundColor: t.sunken, opacity: pressed ? 0.72 : 1 },
                ]}
              >
                <Text style={{ color: t.text, fontSize: 12.5, fontWeight: '500' }} numberOfLines={1}>
                  {c.title}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Label>Mensagem</Label>
        <Input
          style={{ minHeight: 86, textAlignVertical: 'top' }}
          multiline
          value={msg}
          onChangeText={setMsg}
          placeholder="Digite a mensagem…"
        />
        <Button
          label="Enviar pelo número do bot"
          icon={{ sf: 'paperplane.fill', fallback: 'send' }}
          busy={busy === 'send'}
          disabled={!to.trim() || !msg.trim()}
          onPress={send}
        />
      </Section>
    </Page>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { flexGrow: 1, flexBasis: '45%', gap: 4, padding: 14 },
  big: { fontSize: 21, fontWeight: '700', letterSpacing: -0.3 },
  runItem: { padding: 11, borderRadius: 14 },
  lockNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 10, borderRadius: 12 },
  sug: { maxWidth: 170, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999 },
});
