// Linha de variável de ambiente: valor oculto por padrão se parecer segredo; editar, salvar e remover.
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { SECRET_RE, coolifyApi } from '@/lib/envs/api';
import { useAction } from '@/lib/ops/util';
import { NativeIcon, haptic } from '@/components/glass';
import { Card } from '@/components/ui';
import { IconBtn, confirmAsk, kitStyles, mono, useToast } from '@/components/ops/kit';

export default function EnvRow({ e, onSaved }: { e: any; onSaved: () => void }) {
  const t = useTheme();
  const toast = useToast();
  const [busy, run] = useAction(toast);
  const extVal = e.value || '';
  const [val, setVal] = useState<string>(extVal);
  const [prevExtVal, setPrevExtVal] = useState<string>(extVal);
  if (extVal !== prevExtVal) {
    setPrevExtVal(extVal);
    setVal(extVal);
  }
  const isSecret = SECRET_RE.test(e.key);
  const [show, setShow] = useState(!isSecret);
  const dirty = val !== extVal;

  const save = () => {
    run('s', () => coolifyApi.setEnv(e.key, val), `${e.key} salvo`).then((r) => {
      if (r !== undefined) {
        haptic.success();
        onSaved();
      }
    });
  };

  const remove = async () => {
    if (await confirmAsk('Remover variável?', `Remover ${e.key}?`, 'Remover')) {
      run('d', () => coolifyApi.deleteEnv(e.uuid), 'Removido').then((r) => {
        if (r !== undefined) {
          haptic.success();
          onSaved();
        }
      });
    }
  };

  return (
    <Card style={s.card}>
      <View style={kitStyles.row}>
        {isSecret ? (
          <NativeIcon sf="lock.fill" fallback="lock-closed-outline" size={13} color={t.muted} />
        ) : null}
        <Text style={[s.key, { color: t.text }]} numberOfLines={1}>
          {e.key}
        </Text>
      </View>
      <View style={kitStyles.row}>
        <TextInput
          value={val}
          onChangeText={setVal}
          secureTextEntry={!show}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={e.key}
          placeholderTextColor={t.muted}
          selectionColor={t.accent}
          style={[s.input, { backgroundColor: t.sunken, color: t.text }]}
        />
        <IconBtn
          icon={show ? 'eye-off-outline' : 'eye-outline'}
          sf={show ? 'eye.slash' : 'eye'}
          label={show ? 'Ocultar' : 'Ver'}
          color={t.muted}
          onPress={() => setShow(!show)}
        />
        <IconBtn
          icon="save-outline"
          sf="checkmark.circle.fill"
          label="Salvar"
          color={dirty ? t.accent : t.muted}
          disabled={!dirty || Boolean(busy)}
          onPress={save}
        />
        <IconBtn
          icon="trash-outline"
          sf="trash"
          label="Remover"
          color={t.danger}
          disabled={Boolean(busy)}
          onPress={remove}
        />
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  card: { padding: 14, gap: 8 },
  key: { flex: 1, fontFamily: mono, fontSize: 13, fontWeight: '700' },
  input: {
    flex: 1,
    fontFamily: mono,
    fontSize: 13,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
});
