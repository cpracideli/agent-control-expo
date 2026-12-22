// Cartões de pergunta/aprovação (/prompts): opção única, múltipla, várias perguntas em passos, "Outro…", PIN e segredo (cofre).
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic as glassHaptic } from '@/components/glass';
import { chatApi, type PromptCard as PromptT } from '@/lib/chat/bridge';
import { Badge, SmallBtn, useToast } from './kit';

type Item = { label: string; description?: string; recommended?: boolean };

function items(p: any): Item[] {
  if (Array.isArray(p.optionItems) && p.optionItems.length) return p.optionItems;
  return (p.options || [])
    .map((o: any) =>
      typeof o === 'string'
        ? { label: o }
        : { label: o.label || '', description: o.description || '', recommended: Boolean(o.recommended) },
    )
    .filter((x: Item) => x.label);
}

function PromptCardItem({
  p,
  busy,
  onReply,
}: {
  p: PromptT;
  busy: string | null;
  onReply: (p: PromptT, ans: string, note?: string, secret?: string, pin?: string, answers?: any) => void;
}) {
  const t = useTheme();
  const pending = p.status === 'pending';
  const isSecret = p.kind === 'secret';
  const questions =
    Array.isArray(p.questions) && p.questions.length > 1
      ? p.questions.map((q) => ({ question: q.question, items: items(q), multiSelect: Boolean(q.multiSelect) }))
      : [{ question: p.question || '', items: items(p), multiSelect: Boolean(p.multiSelect) }];
  const multiQ = questions.length > 1;
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<number, any>>({});
  const [customOpen, setCustomOpen] = useState(false);
  const [note, setNote] = useState('');
  const [secret, setSecret] = useState('');
  const [pin, setPin] = useState('');
  const isBusy = busy === p.id;
  const curQ = questions[Math.min(step, questions.length - 1)];
  const curSel = answers[step];
  const curMulti = curQ.multiSelect;
  const selList: string[] = curMulti && Array.isArray(curSel) ? curSel : [];

  const submitAll = (map = answers) => {
    if (multiQ) {
      const list = questions.map((q, i) => ({ question: q.question, answer: map[i] ?? '' }));
      onReply(
        p,
        list
          .map((x, i) => `${i + 1}) ${Array.isArray(x.answer) ? x.answer.join(', ') : x.answer}`)
          .join(' | '),
        note,
        '',
        pin,
        list,
      );
    } else {
      const v = map[0];
      if (Array.isArray(v)) onReply(p, v.join(', '), note, '', pin, v);
      else onReply(p, String(v || ''), note, '', pin);
    }
  };

  const pick = (label: string) => {
    if (isBusy) return;
    glassHaptic.light();
    if (curMulti) {
      setAnswers((m) => ({
        ...m,
        [step]: selList.includes(label) ? selList.filter((x) => x !== label) : [...selList, label],
      }));
      return;
    }
    const next = { ...answers, [step]: label };
    setAnswers(next);
    if (multiQ) {
      if (step < questions.length - 1) {
        setStep(step + 1);
        setCustomOpen(false);
      } else {
        submitAll(next);
      }
    } else {
      onReply(p, label, note, '', pin);
    }
  };

  const submitCustom = () => {
    const v = note.trim();
    if (!v || isBusy) return;
    glassHaptic.light();
    if (multiQ) {
      const next = { ...answers, [step]: curMulti ? [...selList, v] : v };
      setAnswers(next);
      setNote('');
      setCustomOpen(false);
      if (step < questions.length - 1) setStep(step + 1);
      else submitAll(next);
    } else if (curMulti && selList.length) {
      const merged = [...selList, v];
      onReply(p, merged.join(', '), v, '', pin, merged);
    } else {
      onReply(p, v, v, '', pin);
    }
  };

  const allAnswered =
    !multiQ ||
    questions.every((_, i) => {
      const v = answers[i];
      return Array.isArray(v) ? v.length > 0 : Boolean(String(v || '').trim());
    });

  return (
    <GlassSurface
      style={[
        s.card,
        {
          borderColor: pending ? t.warn + '66' : t.border,
        },
      ]}
    >
      <View style={s.head}>
        <NativeIcon
          sf={isSecret ? 'lock.fill' : 'questionmark.circle.fill'}
          fallback={isSecret ? 'lock-closed-outline' : 'help-circle-outline'}
          size={16}
          color={isSecret ? t.warn : t.accent}
        />
        <Text style={[s.title, { color: t.text }]} numberOfLines={2}>
          {p.title || 'Pergunta'}
        </Text>
        {isSecret && p.secretName ? <Badge>{p.secretName}</Badge> : null}
        <Badge kind={pending ? 'warn' : 'ok'}>{pending ? 'Aguardando' : 'Respondido'}</Badge>
      </View>

      {pending && multiQ ? (
        <Text style={[s.muted, { color: t.muted }]}>
          Pergunta {step + 1} de {questions.length}
        </Text>
      ) : null}

      <Text style={[s.q, { color: t.text }]}>{pending ? curQ.question : p.question}</Text>

      {!pending ? (
        <View style={s.row}>
          <NativeIcon sf="checkmark.circle.fill" fallback="checkmark-circle" size={16} color={t.ok} />
          <Text style={{ color: t.text, fontWeight: '600', flexShrink: 1, fontSize: 14.5 }}>
            {p.answer}
            {p.note && p.note !== p.answer ? (
              <Text style={[s.muted, { color: t.muted }]}> — {p.note}</Text>
            ) : null}
          </Text>
        </View>
      ) : isSecret ? (
        <View style={{ gap: 8 }}>
          <TextInput
            style={[
              s.input,
              {
                backgroundColor: t.sunken,
                color: t.text,
                borderColor: t.border,
              },
            ]}
            secureTextEntry
            value={secret}
            onChangeText={setSecret}
            placeholder="Valor (vai direto para o cofre criptografado)"
            placeholderTextColor={t.muted}
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={() => {
              if (secret.trim()) {
                onReply(p, '', '', secret, pin);
                setSecret('');
              }
            }}
          />
          <View style={[s.row, { justifyContent: 'flex-end' }]}>
            <SmallBtn label="Cancelar" disabled={isBusy} onPress={() => onReply(p, 'Cancelado', '', '', pin)} />
            <SmallBtn
              label="Salvar no cofre"
              variant="primary"
              icon="lock-closed"
              busy={isBusy}
              disabled={!secret.trim()}
              onPress={() => {
                onReply(p, '', '', secret, pin);
                setSecret('');
              }}
            />
          </View>
        </View>
      ) : (
        <View style={{ gap: 7 }}>
          {p.requirePin ? (
            <TextInput
              style={[
                s.input,
                {
                  backgroundColor: t.sunken,
                  color: t.text,
                  borderColor: t.border,
                },
              ]}
              secureTextEntry
              value={pin}
              onChangeText={setPin}
              placeholder="PIN de segurança obrigatório para aprovar"
              placeholderTextColor={t.muted}
              keyboardType="number-pad"
            />
          ) : null}

          {curQ.items.map((o, i) => {
            const sel = curMulti ? selList.includes(o.label) : curSel === o.label;
            const recBg = o.recommended && !sel ? t.accent + '18' : t.sunken;
            return (
              <Pressable
                key={o.label + i}
                disabled={isBusy}
                onPress={() => pick(o.label)}
                style={({ pressed }) => [
                  s.opt,
                  {
                    backgroundColor: sel ? t.accent : recBg,
                    borderColor: sel ? t.accent : o.recommended ? t.accent + '44' : t.border,
                    opacity: pressed || isBusy ? 0.78 : 1,
                    transform: [{ scale: pressed ? 0.99 : 1 }],
                  },
                ]}
              >
                <View
                  style={[
                    s.ind,
                    curMulti && { borderRadius: 5 },
                    {
                      borderColor: sel ? t.accentText : o.recommended ? t.accent : t.muted,
                      backgroundColor: sel ? t.accentText : 'transparent',
                    },
                  ]}
                >
                  {sel ? (
                    <NativeIcon sf="checkmark" fallback="checkmark" size={11} color={t.accent} weight="bold" />
                  ) : null}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={s.row}>
                    <Text
                      style={[
                        s.optLabel,
                        { color: sel ? t.accentText : o.recommended ? t.accent : t.text },
                      ]}
                    >
                      {o.label}
                    </Text>
                    {o.recommended && !sel ? <Badge kind="info">Recomendado</Badge> : null}
                  </View>
                  {o.description ? (
                    <Text
                      style={[
                        s.muted,
                        { color: sel ? t.accentText + 'cc' : t.muted },
                      ]}
                    >
                      {o.description}
                    </Text>
                  ) : null}
                </View>
                <Text style={[s.key, { color: sel ? t.accentText + 'aa' : t.muted }]}>{i + 1}</Text>
              </Pressable>
            );
          })}

          <Pressable
            disabled={isBusy}
            onPress={() => {
              glassHaptic.light();
              setCustomOpen((o) => !o);
            }}
            style={({ pressed }) => [
              s.opt,
              {
                backgroundColor: customOpen ? t.accent + '18' : t.sunken,
                borderColor: customOpen ? t.accent : t.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <View
              style={[
                s.ind,
                {
                  borderColor: customOpen ? t.accent : t.muted,
                  backgroundColor: customOpen ? t.accent : 'transparent',
                },
              ]}
            />
            <View style={{ flex: 1 }}>
              <Text style={[s.optLabel, { color: t.text }]}>Outro…</Text>
              <Text style={[s.muted, { color: t.muted }]}>Outra resposta ou observação…</Text>
            </View>
          </Pressable>

          {customOpen ? (
            <View style={s.row}>
              <TextInput
                style={[
                  s.input,
                  {
                    flex: 1,
                    backgroundColor: t.sunken,
                    color: t.text,
                    borderColor: t.border,
                  },
                ]}
                autoFocus
                value={note}
                onChangeText={setNote}
                placeholder="Outra resposta ou observação…"
                placeholderTextColor={t.muted}
                onSubmitEditing={submitCustom}
                returnKeyType="send"
              />
              <SmallBtn
                label="Enviar"
                variant="primary"
                disabled={!note.trim()}
                busy={isBusy}
                onPress={submitCustom}
              />
            </View>
          ) : null}

          {curMulti || multiQ ? (
            <View style={[s.row, { justifyContent: 'space-between', marginTop: 2 }]}>
              {multiQ && step > 0 ? (
                <SmallBtn
                  label="Voltar"
                  onPress={() => {
                    setStep(step - 1);
                    setCustomOpen(false);
                  }}
                />
              ) : (
                <View />
              )}
              <View style={s.row}>
                {multiQ && step < questions.length - 1 ? (
                  <SmallBtn
                    label="Próxima"
                    variant="primary"
                    disabled={curMulti ? !selList.length : !curSel}
                    onPress={() => {
                      setStep(step + 1);
                      setCustomOpen(false);
                    }}
                  />
                ) : null}
                {!multiQ && curMulti ? (
                  <SmallBtn
                    label={`Confirmar (${selList.length})`}
                    variant="primary"
                    disabled={!selList.length}
                    busy={isBusy}
                    onPress={() => submitAll()}
                  />
                ) : null}
                {multiQ && step === questions.length - 1 ? (
                  <SmallBtn
                    label="Concluir"
                    variant="primary"
                    disabled={!allAnswered}
                    busy={isBusy}
                    onPress={() => submitAll()}
                  />
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
      )}
    </GlassSurface>
  );
}

export function PromptList({
  prompts,
  onAnswered,
}: {
  prompts?: PromptT[];
  onAnswered?: (p: PromptT) => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  if (!prompts?.length) return null;

  const reply = async (p: PromptT, ans: string, note = '', secret = '', pin = '', answers?: any) => {
    const v = String(ans || '').trim();
    if ((!v && !secret && answers === undefined) || busy) return;
    setBusy(p.id);
    try {
      const upd = await chatApi.answerPrompt(p.id, v, note, secret, pin, answers);
      glassHaptic.success();
      onAnswered?.(upd);
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      {prompts.map((p) => (
        <PromptCardItem key={p.id} p={p} busy={busy} onReply={reply} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    gap: 9,
    padding: 14,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
  title: { fontWeight: '700', fontSize: 14.5, flexShrink: 1, letterSpacing: -0.2 },
  q: { fontSize: 14.5, lineHeight: 20.5 },
  muted: { fontSize: 12.5, lineHeight: 17 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    borderWidth: StyleSheet.hairlineWidth,
  },
  opt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  optLabel: { fontWeight: '600', fontSize: 14, flexShrink: 1 },
  ind: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  key: { fontSize: 11, fontWeight: '700' },
});
