// Seletor de bot inline (expande logo abaixo do botão, sem Modal aninhado).
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { MenuRow } from '@/components/ops/kit';
import BotAvatar from '@/components/ops/BotAvatar';
import { ProvIcon } from '@/components/ProvIcon';

export default function BotPicker({
  bots = [],
  value,
  onChange,
  label = 'Bot',
  emptyLabel,
  emptyValue = '',
  emptyBot,
}: {
  bots: any[];
  value: string;
  onChange: (id: string) => void;
  label?: string;
  emptyLabel?: string;
  emptyValue?: string;
  emptyBot?: any;
}) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const sel = bots.find((b) => b.id === value);
  const shown = sel || (value === emptyValue ? emptyBot : null);

  const choose = (id: string) => {
    setOpen(false);
    if (id !== value) onChange(id);
  };

  return (
    <View style={s.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          haptic.selection();
          setOpen((v) => !v);
        }}
        style={({ pressed }) => [
          s.trigger,
          {
            backgroundColor: t.sunken,
            borderColor: open ? t.accent : 'transparent',
            opacity: pressed ? 0.78 : 1,
          },
        ]}
      >
        {shown ? (
          <BotAvatar bot={shown} size={22} />
        ) : (
          <NativeIcon sf="sparkles" fallback="sparkles-outline" size={18} color={t.muted} />
        )}
        <Text style={[s.triggerText, { color: t.text }]} numberOfLines={1}>
          {sel?.name || emptyLabel || ''}
        </Text>
        {shown?.provider ? <ProvIcon id={shown.provider} size={14} /> : null}
        <NativeIcon
          sf={open ? 'chevron.up' : 'chevron.down'}
          fallback={open ? 'chevron-up' : 'chevron-down'}
          size={15}
          color={t.muted}
          weight="semibold"
        />
      </Pressable>

      {open ? (
        <View
          style={[
            s.dropdown,
            {
              backgroundColor: t.card,
              borderColor: t.border,
            },
          ]}
        >
          <ScrollView
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            style={s.list}
            contentContainerStyle={s.listContent}
          >
            {emptyLabel ? (
              <MenuRow
                label={emptyLabel}
                on={value === emptyValue}
                onPress={() => choose(emptyValue)}
                right={emptyBot ? <BotAvatar bot={emptyBot} size={24} /> : undefined}
              />
            ) : null}
            {bots.map((b) => (
              <MenuRow
                key={b.id}
                label={b.name}
                on={b.id === value}
                onPress={() => choose(b.id)}
                right={
                  <View style={s.rowRight}>
                    {b.provider ? <ProvIcon id={b.provider} size={14} /> : null}
                    <BotAvatar bot={b} size={24} />
                  </View>
                }
              />
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    gap: 6,
  },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  triggerText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
  },
  dropdown: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  list: {
    maxHeight: 240,
  },
  listContent: {
    padding: 6,
    gap: 6,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
