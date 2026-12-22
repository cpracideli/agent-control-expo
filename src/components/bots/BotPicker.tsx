// Seletor de bot (equivalente ao BotSelect do web): botão + folha com a lista.
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import { MenuRow, Sheet } from '@/components/ops/kit';
import BotAvatar from '@/components/ops/BotAvatar';
import { Pressable } from 'react-native';

export default function BotPicker({ bots = [], value, onChange, label = 'Bot', emptyLabel, emptyValue = '', emptyBot }: {
  bots: any[]; value: string; onChange: (id: string) => void; label?: string; emptyLabel?: string; emptyValue?: string; emptyBot?: any;
}) {
  const [open, setOpen] = useState(false);
  const sel = bots.find((b) => b.id === value);
  const shown = sel || (value === emptyValue ? emptyBot : null);
  const choose = (id: string) => { setOpen(false); if (id !== value) onChange(id); };
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.cardAlt, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 }}>
        {shown ? <BotAvatar bot={shown} size={22} /> : <Ionicons name="sparkles-outline" size={18} color={theme.muted} />}
        <Text style={{ color: theme.text, flex: 1, fontSize: 15 }} numberOfLines={1}>{sel?.name || emptyLabel || ''}</Text>
        <Ionicons name="chevron-down" size={16} color={theme.muted} />
      </Pressable>
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        <View style={{ gap: 6 }}>
          {emptyLabel ? <MenuRow label={emptyLabel} on={value === emptyValue} onPress={() => choose(emptyValue)} right={emptyBot ? <BotAvatar bot={emptyBot} size={24} /> : undefined} /> : null}
          {bots.map((b) => <MenuRow key={b.id} label={b.name} on={b.id === value} onPress={() => choose(b.id)} right={<BotAvatar bot={b} size={24} />} />)}
        </View>
      </Sheet>
    </>
  );
}
