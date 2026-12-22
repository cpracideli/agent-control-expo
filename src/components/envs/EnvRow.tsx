// Linha de variável de ambiente: valor oculto por padrão se parecer segredo; editar, salvar e remover.
import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { theme } from '@/constants/theme';
import { SECRET_RE, coolifyApi } from '@/lib/envs/api';
import { useAction } from '@/lib/ops/util';
import { IconBtn, confirmAsk, kitStyles, mono, useToast } from '@/components/ops/kit';

export default function EnvRow({ e, onSaved }: { e: any; onSaved: () => void }) {
  const toast = useToast();
  const [busy, run] = useAction(toast);
  const [val, setVal] = useState<string>(e.value || '');
  const [show, setShow] = useState(!SECRET_RE.test(e.key));
  const dirty = val !== (e.value || '');
  return (
    <View style={[kitStyles.card, { backgroundColor: theme.cardAlt, padding: 10, gap: 6 }]}>
      <Text style={{ color: theme.text, fontFamily: mono, fontSize: 13, fontWeight: '700' }} numberOfLines={1}>{e.key}</Text>
      <View style={kitStyles.row}>
        <TextInput value={val} onChangeText={setVal} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} accessibilityLabel={e.key}
          style={[kitStyles.input, { flex: 1, fontFamily: mono, fontSize: 13, backgroundColor: theme.bg }]} placeholderTextColor={theme.muted} />
        <IconBtn icon={show ? 'eye-off-outline' : 'eye-outline'} label={show ? 'Ocultar' : 'Ver'} onPress={() => setShow(!show)} />
        <IconBtn icon="save-outline" label="Salvar" color={theme.accent} disabled={!dirty || Boolean(busy)}
          onPress={() => run('s', () => coolifyApi.setEnv(e.key, val), `${e.key} salvo`).then((r) => r !== undefined && onSaved())} />
        <IconBtn icon="trash-outline" label="Remover" color={theme.danger} disabled={Boolean(busy)}
          onPress={async () => { if (await confirmAsk('Remover variável?', `Remover ${e.key}?`, 'Remover')) run('d', () => coolifyApi.deleteEnv(e.uuid), 'Removido').then((r) => r !== undefined && onSaved()); }} />
      </View>
    </View>
  );
}
