// Seletor de bot (equivalente ao BotSelect do web): botão + folha com a lista.
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { MenuRow, Sheet } from '@/components/ops/kit';
import BotAvatar from '@/components/ops/BotAvatar';
import { ProvIcon } from '@/components/ProvIcon';

export default function BotPicker({ bots = [], value, onChange, label = 'Bot', emptyLabel, emptyValue = '', emptyBot }: {
  bots: any[]; value: string; onChange: (id: string) => void; label?: string; emptyLabel?: string; emptyValue?: string; emptyBot?: any;
}) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const sel = bots.find((b) => b.id === value);
  const shown = sel || (value === emptyValue ? emptyBot : null);
  const choose = (id: string) => { setOpen(false); if (id !== value) onChange(id); };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => { haptic.selection(); setOpen(true); }}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          backgroundColor: t.sunken,
          borderRadius: 14,
          paddingHorizontal: 13,
          paddingVertical: 10,
          opacity: pressed ? 0.78 : 1,
        })}
      >
        {shown ? <BotAvatar bot={shown} size={22} /> : <NativeIcon sf="sparkles" fallback="sparkles-outline" size={18} color={t.muted} />}
        <Text style={{ color: t.text, flex: 1, fontSize: 15, fontWeight: '500' }} numberOfLines={1}>{sel?.name || emptyLabel || ''}</Text>
        {shown?.provider ? <ProvIcon id={shown.provider} size={14} /> : null}
        <NativeIcon sf="chevron.down" fallback="chevron-down" size={15} color={t.muted} weight="semibold" />
      </Pressable>
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        <View style={{ gap: 6 }}>
          {emptyLabel ? <MenuRow label={emptyLabel} on={value === emptyValue} onPress={() => choose(emptyValue)} right={emptyBot ? <BotAvatar bot={emptyBot} size={24} /> : undefined} /> : null}
          {bots.map((b) => (
            <MenuRow
              key={b.id}
              label={b.name}
              on={b.id === value}
              onPress={() => choose(b.id)}
              right={
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {b.provider ? <ProvIcon id={b.provider} size={14} /> : null}
                  <BotAvatar bot={b} size={24} />
                </View>
              }
            />
          ))}
        </View>
      </Sheet>
    </>
  );
}
