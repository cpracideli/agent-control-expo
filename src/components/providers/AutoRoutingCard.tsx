// Roteamento Automático (/auto): modelo por complexidade, provedor automático e revisão nas delegações.
// Sempre salva mesclando com settings.routing atual (preserva fallbackOrder, tierModels etc.).
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { Badge, Chip, ErrorLine, Skeleton, kitStyles, mono, useToast } from '@/components/ops/kit';
import { hhmm, useAction, useLoad } from '@/lib/ops/util';
import { REVIEW_OPTS, pressureKind, provApi } from '@/lib/providers/api';
import ProvIcon, { hasProvIcon } from './ProvIcon';
import { Card, Divider, Field, Hint, Input, SaveRow, Toggle } from './form';

export default function AutoRoutingCard() {
  const t = useTheme();
  const toast = useToast();
  const cfg = useLoad(() => provApi.getSettings(), [], 30000);
  const [busy, run] = useAction(toast);
  const [status, setStatus] = useState<any>(null);
  const [adv, setAdv] = useState({ maxPressure: '85', maxConcurrent: '3' });
  const r = cfg.data?.routing || {};
  useEffect(() => {
    if (!cfg.data) return;
    setStatus(cfg.data.routingStatus || null);
    setAdv({ maxPressure: String(Number(r.maxPressure ?? 85)), maxConcurrent: String(Number(r.maxConcurrent ?? 3)) });
  }, [cfg.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = (patch: any, msg: string) =>
    run(
      'auto',
      async () => {
        const fresh = await provApi.getSettings().catch(() => cfg.data);
        const res = await provApi.settings({ routing: { ...(fresh?.routing || r), ...patch } });
        if (res?.routingStatus) setStatus(res.routingStatus);
        return res;
      },
      msg,
    ).then((res) => {
      if (res !== undefined) haptic.success();
      cfg.reload();
    });

  const review = r.delegReview || 'auto';
  const on = Boolean(r.autoTier) || Boolean(r.autoProvider);
  const provs = Object.entries<any>(status?.providers || {});
  const maxP = Number(r.maxPressure ?? 85);
  const mp = Math.max(0, Math.min(100, Number(adv.maxPressure) || 0));
  const mc = Math.max(1, Math.min(50, Math.round(Number(adv.maxConcurrent) || 1)));
  const advDirty = mp !== maxP || mc !== Number(r.maxConcurrent ?? 3);
  const [advOpen, setAdvOpen] = useState(false);
  const col = (k: string) => (k === 'err' ? t.danger : k === 'warn' ? t.warn : k === 'ok' ? t.ok : t.muted);

  return (
    <Card
      title="Roteamento Automático (/auto)"
      icon="color-wand-outline"
      right={
        <Badge kind={on ? 'ok' : 'muted'} small>
          {on ? 'Ativo' : 'Desligado'}
        </Badge>
      }
    >
      {cfg.error && !cfg.data ? (
        <ErrorLine error={cfg.error} onRetry={() => cfg.reload()} />
      ) : !cfg.data ? (
        <Skeleton rows={3} height={40} />
      ) : (
        <View style={{ gap: 12 }}>
          <Toggle
            value={Boolean(r.autoTier)}
            disabled={busy === 'auto'}
            title="Modelo por complexidade"
            sub="Escolhe o menor modelo compatível com a tarefa (light / standard / heavy)"
            onChange={(v) => save({ autoTier: v }, v ? 'Modelo por complexidade ligado' : 'Modelo por complexidade desligado')}
          />
          <Toggle
            value={Boolean(r.autoProvider)}
            disabled={busy === 'auto'}
            title="Provedor automático"
            sub="Troca de provedor conforme disponibilidade, limites e carga"
            onChange={(v) => save({ autoProvider: v }, v ? 'Provedor automático ligado' : 'Provedor automático desligado')}
          />
          <Toggle
            value={Boolean(r.delegContinue)}
            disabled={busy === 'auto'}
            title="Continuar sessão nas delegações"
            sub="Reaproveita a sessão anterior do especialista (desligado = sessão nova com resumo)"
            onChange={(v) => save({ delegContinue: v }, 'Delegações atualizadas')}
          />
          <View style={{ gap: 6 }}>
            <Text style={{ color: t.text, fontWeight: '600', fontSize: 14.5 }}>Revisão nas delegações</Text>
            <View style={kitStyles.wrap}>
              {REVIEW_OPTS.map(([v, label]) => (
                <Chip
                  key={v}
                  label={label}
                  on={review === v}
                  onPress={() => {
                    if (review !== v && busy !== 'auto') save({ delegReview: v }, 'Revisão: ' + label);
                  }}
                />
              ))}
            </View>
          </View>
          <Divider />
          <Pressable
            onPress={() => {
              haptic.selection();
              setAdvOpen(!advOpen);
            }}
            style={({ pressed }) => [kitStyles.row, { gap: 6, opacity: pressed ? 0.7 : 1 }]}
          >
            <NativeIcon
              sf={advOpen ? 'chevron.down' : 'chevron.right'}
              fallback={advOpen ? 'chevron-down' : 'chevron-forward'}
              size={13}
              color={t.muted}
              weight="semibold"
            />
            <Text style={{ color: t.muted, fontSize: 13 }}>
              Avançado · pressão máx. {maxP}% · até {Number(r.maxConcurrent ?? 3)} simultâneas
            </Text>
          </Pressable>
          {advOpen ? (
            <View style={{ gap: 10 }}>
              <Field label="Limite de pressão (%)" hint="Acima disso o provedor é evitado">
                <Input numeric value={adv.maxPressure} onChangeText={(v) => setAdv({ ...adv, maxPressure: v.replace(/\D/g, '') })} />
              </Field>
              <Field label="Máx. simultâneas" hint="Execuções ativas por provedor">
                <Input numeric value={adv.maxConcurrent} onChangeText={(v) => setAdv({ ...adv, maxConcurrent: v.replace(/\D/g, '') })} />
              </Field>
              <SaveRow
                label="Salvar limites"
                busy={busy === 'auto'}
                disabled={busy === 'auto' || !advDirty}
                onPress={() => save({ maxPressure: mp, maxConcurrent: mc }, 'Limites salvos')}
              />
            </View>
          ) : null}
          {provs.length > 0 ? (
            <View style={{ gap: 7 }}>
              <Hint>Carga dos provedores{status?.at ? ' · ' + hhmm(status.at) : ''}</Hint>
              {provs.map(([id, p]) => {
                const pr = Math.max(0, Math.min(100, Math.round(Number(p?.pressure) || 0)));
                const off = p?.available === false;
                const k = off ? 'muted' : pressureKind(pr, maxP);
                return (
                  <View key={id} style={[kitStyles.row, off && { opacity: 0.55 }]}>
                    <View style={[kitStyles.row, { width: 120, gap: 6 }]}>
                      {hasProvIcon(id) ? <ProvIcon id={id} size={14} /> : null}
                      <Text style={{ color: t.text, fontSize: 13, flexShrink: 1 }} numberOfLines={1}>
                        {id}
                      </Text>
                    </View>
                    <View style={[s.track, { backgroundColor: t.sunken }]}>
                      <View style={[s.fill, { width: `${pr}%`, backgroundColor: col(k) }]} />
                    </View>
                    <Text style={{ color: t.text, fontFamily: mono, fontSize: 12, width: 38, textAlign: 'right' }}>
                      {off ? 'off' : pr + '%'}
                    </Text>
                    <View style={s.activeBadge}>
                      <Text style={{ color: t.muted, fontFamily: mono, fontSize: 12 }}>{p?.active || 0}</Text>
                      <NativeIcon sf="play.fill" fallback="play" size={9} color={t.muted} />
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}
          <Hint>Por conversa: use o botão Auto no chat (ou /auto lock|unlock) para fixar modelo e provedor.</Hint>
        </View>
      )}
    </Card>
  );
}

const s = StyleSheet.create({
  track: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  fill: {
    height: 8,
    borderRadius: 4,
  },
  activeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 2,
    width: 34,
  },
});
