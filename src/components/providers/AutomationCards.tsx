// Aba "Automação": proatividade/horário de silêncio, API Direta (BYOM), roteador/failover e acesso convidado.
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { Badge, IconBtn, SmallBtn, confirmAsk, kitStyles, mono, useOpsStyles, useToast } from '@/components/ops/kit';
import BotPicker from '@/components/bots/BotPicker';
import { useAction, useLoad } from '@/lib/ops/util';
import { BYOM_PRESETS, provApi } from '@/lib/providers/api';
import { Card, Divider, Field, Hint, Input, Opt, SaveRow, Select, Toggle } from './form';

const provOpts = (providers: any, blank?: string): Opt[] => [
  ...(blank ? [{ value: '', label: blank }] : []),
  ...(providers?.providers || []).map((p: any) => ({ value: p.id, label: p.name })),
];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function ProactivityCard({ providers }: { providers: any }) {
  const t = useTheme();
  const toast = useToast();
  const cfg = useLoad(() => provApi.getSettings(), []);
  const [busy, run] = useAction(toast);
  const [qh, setQh] = useState({ enabled: false, start: '22:00', end: '07:00' });
  const [models, setModels] = useState({
    triageProvider: '',
    triageModel: '',
    backgroundProvider: '',
    backgroundModel: '',
    semanticMemory: false,
  });
  const [byom, setByom] = useState({
    enabled: false,
    baseUrl: '',
    defaultModel: 'gpt-4.1-mini',
    models: 'gpt-4.1-mini, gpt-4.1',
    apiKey: '',
  });
  useEffect(() => {
    const s = cfg.data;
    if (!s) return;
    if (s.proactivity?.quietHours) setQh(s.proactivity.quietHours);
    if (s.proactivity) {
      setModels({
        triageProvider: s.proactivity.triageProvider || '',
        triageModel: s.proactivity.triageModel || '',
        backgroundProvider: s.proactivity.backgroundProvider || '',
        backgroundModel: s.proactivity.backgroundModel || '',
        semanticMemory: Boolean(s.proactivity.semanticMemory),
      });
    }
    if (s.openaiCompat) {
      setByom((cur) => ({
        ...cur,
        enabled: Boolean(s.openaiCompat.enabled),
        baseUrl: s.openaiCompat.baseUrl || '',
        defaultModel: s.openaiCompat.defaultModel || 'gpt-4.1-mini',
        models: (s.openaiCompat.models || []).map((m: any) => m.id || m).join(', '),
      }));
    }
  }, [cfg.data]);

  const s = cfg.data || {};
  const savePro = () => {
    if (!HHMM.test(qh.start) || !HHMM.test(qh.end)) return toast('Use o formato HH:MM (ex.: 22:00)', 'err');
    run('pro', () => provApi.settings({ proactivity: { quietHours: qh, ...models } }), 'Proatividade salva').then((res) => {
      if (res !== undefined) haptic.success();
      cfg.reload();
    });
  };
  const saveByom = () =>
    run(
      'byom',
      () =>
        provApi.settings({
          openaiCompat: {
            enabled: byom.enabled,
            baseUrl: byom.baseUrl.trim(),
            defaultModel: byom.defaultModel.trim(),
            models: byom.models,
            ...(byom.apiKey.trim() ? { apiKey: byom.apiKey.trim() } : {}),
          },
        }),
      'API Direta (BYOM) salva',
    ).then((res) => {
      if (res !== undefined) haptic.success();
      setByom((c) => ({ ...c, apiKey: '' }));
      cfg.reload();
    });

  return (
    <Card title="Proatividade & Horário de Silêncio" icon="moon-outline">
      <Toggle
        value={Boolean(qh.enabled)}
        onChange={(v) => setQh({ ...qh, enabled: v })}
        title="Ativar Horário de Silêncio (Quiet Hours)"
        sub="Adia rotinas não urgentes e dispara em lote depois"
      />
      <View style={kitStyles.row}>
        <View style={{ flex: 1 }}>
          <Field label="Início (HH:MM)">
            <Input value={qh.start} onChangeText={(v) => setQh({ ...qh, start: v })} placeholder="22:00" />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Fim (HH:MM)">
            <Input value={qh.end} onChangeText={(v) => setQh({ ...qh, end: v })} placeholder="07:00" />
          </Field>
        </View>
      </View>
      <Field label="Provedor de triagem leve">
        <Select
          label="Provedor de triagem leve"
          value={models.triageProvider}
          onChange={(v) => setModels({ ...models, triageProvider: v })}
          options={provOpts(providers, 'Padrão')}
        />
      </Field>
      <Field label="Modelo de triagem" hint="Ex.: haiku ou flash">
        <Input value={models.triageModel} onChangeText={(v) => setModels({ ...models, triageModel: v })} placeholder="haiku" />
      </Field>
      <Field label="Provedor background (rotinas)">
        <Select
          label="Provedor background"
          value={models.backgroundProvider}
          onChange={(v) => setModels({ ...models, backgroundProvider: v })}
          options={provOpts(providers, 'Padrão')}
        />
      </Field>
      <Field label="Modelo background">
        <Input
          value={models.backgroundModel}
          onChangeText={(v) => setModels({ ...models, backgroundModel: v })}
          placeholder="sonnet"
        />
      </Field>
      <Toggle
        value={models.semanticMemory}
        onChange={(v) => setModels({ ...models, semanticMemory: v })}
        title="Memória semântica automática (ai-memory)"
        sub="Recupera trechos relevantes antes de cada resposta"
      />
      <SaveRow label="Salvar proatividade" busy={busy === 'pro'} onPress={savePro} />
      <Divider />
      <View style={kitStyles.wrap}>
        <NativeIcon sf="sparkles" fallback="sparkles-outline" size={14} color={t.muted} />
        <Text style={{ color: t.text, fontWeight: '700', fontSize: 14.5 }}>3º Provedor: API Direta (BYOM)</Text>
        <Badge kind={s.openaiCompat?.enabled ? 'ok' : 'muted'} small>
          {s.openaiCompat?.enabled ? 'Ativo' : 'Desligado'}
        </Badge>
      </View>
      <View style={kitStyles.wrap}>
        {BYOM_PRESETS.map((p) => (
          <SmallBtn
            key={p.label}
            label={p.label}
            onPress={() =>
              setByom({ ...byom, enabled: true, baseUrl: p.baseUrl, defaultModel: p.defaultModel, models: p.models })
            }
          />
        ))}
      </View>
      <Toggle
        value={byom.enabled}
        onChange={(v) => setByom({ ...byom, enabled: v })}
        title="Habilitar provedor OpenAI-compatible"
        sub="Com tool-calling nativo"
      />
      <Field label="Base URL">
        <Input
          value={byom.baseUrl}
          onChangeText={(v) => setByom({ ...byom, baseUrl: v })}
          placeholder="https://api.openai.com/v1"
        />
      </Field>
      <Field label="Modelo padrão">
        <Input
          value={byom.defaultModel}
          onChangeText={(v) => setByom({ ...byom, defaultModel: v })}
          placeholder="gpt-4.1-mini"
        />
      </Field>
      <Field label="Modelos (vírgula)">
        <Input
          value={byom.models}
          onChangeText={(v) => setByom({ ...byom, models: v })}
          placeholder="gpt-4.1-mini, gpt-4.1"
        />
      </Field>
      <Field label="API Key (salva no Cofre AES-GCM)">
        <Input
          secure
          value={byom.apiKey}
          onChangeText={(v) => setByom({ ...byom, apiKey: v })}
          placeholder={s.openaiCompat?.hasKey ? '•••• salva no cofre' : 'sk-... (vazio p/ Ollama)'}
        />
      </Field>
      <SaveRow label="Salvar BYOM" busy={busy === 'byom'} onPress={saveByom} />
    </Card>
  );
}

export function RouterGuestsCard({ providers }: { providers: any }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const cfg = useLoad(() => provApi.getSettings(), []);
  const bots = useLoad(() => provApi.bots(), []);
  const [busy, run] = useAction(toast);
  const [routing, setRouting] = useState({
    enabled: false,
    fallbackOrder: 'antigravity, claude, opencode, openai_compat',
    lightRouting: false,
    lightProvider: 'opencode',
    lightModel: 'opencode/deepseek-v4.1-flash-free',
  });
  const [startupNotify, setStartupNotify] = useState(true);
  const [guests, setGuests] = useState<any[]>([]);
  const [newGuest, setNewGuest] = useState({ name: '', number: '', bot: 'familia', readOnly: true });
  useEffect(() => {
    const s = cfg.data;
    if (!s) return;
    if (s.routing) {
      setRouting({
        enabled: Boolean(s.routing.enabled),
        fallbackOrder: (s.routing.fallbackOrder || ['antigravity', 'claude', 'opencode', 'openai_compat']).join(', '),
        lightRouting: Boolean(s.routing.lightRouting),
        lightProvider: s.routing.lightProvider || 'opencode',
        lightModel: s.routing.lightModel || 'opencode/deepseek-v4.1-flash-free',
      });
    }
    setStartupNotify(s.startupNotify !== false);
    setGuests(Array.isArray(s.guestAccess) ? s.guestAccess : []);
  }, [cfg.data]);

  const saveRouting = () =>
    run(
      'rt',
      () =>
        provApi.settings({
          startupNotify,
          routing: {
            ...(cfg.data?.routing || {}),
            enabled: routing.enabled,
            fallbackOrder: routing.fallbackOrder
              .split(/[,\s]+/)
              .map((x) => x.trim())
              .filter(Boolean),
            lightRouting: routing.lightRouting,
            lightProvider: routing.lightProvider,
            lightModel: routing.lightModel,
          },
        }),
      'Roteamento salvo',
    ).then((res) => {
      if (res !== undefined) haptic.success();
      cfg.reload();
    });

  const saveGuests = (next: any[]) =>
    run('gst', () => provApi.settings({ guestAccess: next }), 'Acesso convidado atualizado').then((res) => {
      if (res !== undefined) haptic.success();
      cfg.reload();
    });

  const addGuest = () => {
    if (!newGuest.name.trim() || newGuest.number.replace(/\D/g, '').length < 10) {
      return toast('Informe nome e número com DDI+DDD', 'err');
    }
    const next = [
      ...guests,
      { ...newGuest, name: newGuest.name.trim(), number: newGuest.number.replace(/\D/g, ''), enabled: true },
    ];
    setNewGuest({ name: '', number: '', bot: newGuest.bot, readOnly: true });
    saveGuests(next);
  };

  const removeGuest = async (i: number) => {
    if (await confirmAsk('Remover convidado?', guests[i]?.name || '', 'Remover')) {
      saveGuests(guests.filter((_, j) => j !== i));
    }
  };

  const active = guests.filter((g) => g.enabled).length;

  return (
    <Card title="Roteador Inteligente & Failover" icon="sparkles-outline">
      <Toggle
        value={routing.enabled}
        onChange={(v) => setRouting({ ...routing, enabled: v })}
        title="Failover automático entre provedores"
        sub="Se um provedor falhar/der rate-limit, tenta o próximo da fila automaticamente"
      />
      <Field
        label="Ordem de failover (vírgula)"
        hint="Valores: antigravity, claude, deepseek, copilot, opencode, ollama, openai_compat"
      >
        <Input monoFont value={routing.fallbackOrder} onChangeText={(v) => setRouting({ ...routing, fallbackOrder: v })} />
      </Field>
      <Toggle
        value={routing.lightRouting}
        onChange={(v) => setRouting({ ...routing, lightRouting: v })}
        title="Roteamento econômico em perguntas leves"
        sub="Envia perguntas curtas sem código/ação para modelo leve/gratuito"
      />
      <Field label="Provedor leve">
        <Select
          label="Provedor leve"
          value={routing.lightProvider}
          onChange={(v) => setRouting({ ...routing, lightProvider: v })}
          options={provOpts(providers)}
        />
      </Field>
      <Field label="Modelo leve">
        <Input monoFont value={routing.lightModel} onChangeText={(v) => setRouting({ ...routing, lightModel: v })} />
      </Field>
      <Toggle
        value={startupNotify}
        onChange={setStartupNotify}
        title="Avisar no WhatsApp quando a ponte reiniciar"
        sub="Sempre silenciado no Horário de Silêncio"
      />
      <SaveRow label="Salvar roteador" busy={busy === 'rt'} onPress={saveRouting} />
      <Divider />
      <View style={kitStyles.wrap}>
        <NativeIcon sf="person.2" fallback="people-outline" size={15} color={t.muted} />
        <Text style={{ color: t.text, fontWeight: '700', fontSize: 14.5, flex: 1 }}>
          Acesso Convidado / Família (WhatsApp isolado)
        </Text>
        <Badge kind={active ? 'ok' : 'muted'} small>
          {active} ativos
        </Badge>
      </View>
      <Hint>
        Permite que familiares conversem apenas com um bot isolado (sandbox, sem acesso a trabalho, infra ou credenciais).
      </Hint>
      {guests.map((g, i) => (
        <View
          key={g.id || i}
          style={[
            kitStyles.row,
            st.guestRow,
            i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.sep },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ color: t.text, fontWeight: '600', fontSize: 14.5 }}>
              {g.name}{' '}
              <Text style={{ color: t.muted, fontFamily: mono, fontSize: 12 }}>{g.number}</Text>
            </Text>
            <Text style={ops.muted}>
              Bot: {g.bot} · {g.readOnly ? 'somente leitura' : 'padrão'}
            </Text>
          </View>
          <Toggle
            value={Boolean(g.enabled)}
            onChange={(v) => saveGuests(guests.map((x, j) => (j === i ? { ...x, enabled: v } : x)))}
          />
          <IconBtn icon="trash-outline" label="Remover" color={t.danger} onPress={() => removeGuest(i)} />
        </View>
      ))}
      <Field label="Nome">
        <Input value={newGuest.name} onChangeText={(v) => setNewGuest({ ...newGuest, name: v })} placeholder="Ex.: Bia" />
      </Field>
      <Field label="WhatsApp (DDI+DDD)">
        <Input
          numeric
          value={newGuest.number}
          onChangeText={(v) => setNewGuest({ ...newGuest, number: v })}
          placeholder="5511999998888"
        />
      </Field>
      <Field label="Bot exclusivo">
        <BotPicker
          bots={bots.data || []}
          value={newGuest.bot}
          onChange={(bot) => setNewGuest((cur) => ({ ...cur, bot }))}
          label="Bot exclusivo"
        />
      </Field>
      <Toggle value={newGuest.readOnly} onChange={(v) => setNewGuest({ ...newGuest, readOnly: v })} title="Somente leitura" />
      <SmallBtn label="Adicionar convidado" icon="add" onPress={addGuest} busy={busy === 'gst'} />
    </Card>
  );
}

const st = StyleSheet.create({
  guestRow: {
    alignItems: 'center',
    paddingVertical: 8,
  },
});
