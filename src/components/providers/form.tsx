// Primitivas de formulário da tela Providers (Liquid Glass iOS 26 com useTheme()).
import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { Badge, IconName, MenuRow, Sheet, SmallBtn, iconToSf, kitStyles, mono } from '@/components/ops/kit';

const EXTRA_SF: Partial<Record<IconName, SFSymbol>> = {
  'color-wand-outline': 'wand.and.stars',
  'copy-outline': 'doc.on.doc',
  'logo-discord': 'bubble.left.and.bubble.right',
  'logo-slack': 'number',
  'moon-outline': 'moon',
  'paper-plane-outline': 'paperplane',
  'people-outline': 'person.2',
  'save-outline': 'checkmark.circle',
  'shield-checkmark-outline': 'checkmark.shield',
  'speedometer-outline': 'gauge.medium',
  'chevron-up': 'chevron.up',
};

export function provIconToSf(icon: IconName): SFSymbol {
  return EXTRA_SF[icon] ?? iconToSf(icon);
}

export function Card({
  title,
  icon,
  sf,
  right,
  children,
}: {
  title: string;
  icon?: IconName;
  sf?: SFSymbol;
  right?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <View
      style={[
        s.card,
        {
          backgroundColor: t.card,
          borderRadius: t.radius,
          borderColor: t.border,
        },
      ]}
    >
      <View style={kitStyles.row}>
        {icon ? (
          <View style={[s.cardIconWrap, { backgroundColor: t.accent + '1a' }]}>
            <NativeIcon sf={sf || provIconToSf(icon)} fallback={icon} size={15} color={t.accent} weight="semibold" />
          </View>
        ) : null}
        <Text style={[s.cardTitle, { color: t.text }]} numberOfLines={2}>
          {title}
        </Text>
        {right}
      </View>
      {children}
    </View>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 5 }}>
      <Text style={[s.fieldLabel, { color: t.muted }]}>{label}</Text>
      {children}
      {hint ? <Text style={[s.fieldHint, { color: t.muted }]}>{hint}</Text> : null}
    </View>
  );
}

export function Input({
  value,
  onChangeText,
  placeholder,
  secure,
  numeric,
  monoFont,
  multiline,
  autoFocus,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  secure?: boolean;
  numeric?: boolean;
  monoFont?: boolean;
  multiline?: boolean;
  autoFocus?: boolean;
}) {
  const t = useTheme();
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={t.muted}
      selectionColor={t.accent}
      secureTextEntry={secure}
      autoCapitalize="none"
      autoCorrect={false}
      autoFocus={autoFocus}
      multiline={multiline}
      keyboardType={numeric ? 'numeric' : 'default'}
      style={[
        s.input,
        { backgroundColor: t.sunken, color: t.text },
        monoFont && { fontFamily: mono },
        multiline && { minHeight: 74, textAlignVertical: 'top' },
      ]}
    />
  );
}

export function Toggle({
  value,
  onChange,
  title,
  sub,
  disabled,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  title?: string;
  sub?: string;
  disabled?: boolean;
}) {
  const t = useTheme();
  return (
    <View style={[kitStyles.row, { alignItems: 'center' }]}>
      <View style={{ flex: 1, gap: 2 }}>
        {title ? <Text style={[s.toggleTitle, { color: t.text }]}>{title}</Text> : null}
        {sub ? <Text style={[s.toggleSub, { color: t.muted }]}>{sub}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={(v) => {
          haptic.selection();
          onChange(v);
        }}
        disabled={disabled}
        trackColor={{ true: t.ok, false: t.sunken }}
        thumbColor="#ffffff"
      />
    </View>
  );
}

export function Divider() {
  const t = useTheme();
  return <View style={[s.divider, { backgroundColor: t.sep }]} />;
}

export function SaveRow({
  label,
  onPress,
  busy,
  disabled,
  icon = 'save-outline',
  sf,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  icon?: IconName;
  sf?: SFSymbol;
}) {
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <SmallBtn
        label={label}
        icon={icon}
        sf={sf || provIconToSf(icon)}
        variant="primary"
        onPress={onPress}
        busy={busy}
        disabled={disabled}
      />
    </View>
  );
}

// Seletor (equivalente a <select>): botão + folha com opções.
export type Opt = { value: string; label: string; sub?: string; disabled?: boolean };
export function Select({
  value,
  options,
  onChange,
  label,
  disabled,
  placeholder,
}: {
  value: string;
  options: Opt[];
  onChange: (v: string) => void;
  label: string;
  disabled?: boolean;
  placeholder?: string;
}) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const sel = options.find((o) => o.value === value);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        onPress={() => {
          haptic.selection();
          setOpen(true);
        }}
        style={({ pressed }) => [
          s.select,
          {
            backgroundColor: t.sunken,
            opacity: disabled ? 0.5 : pressed ? 0.78 : 1,
          },
        ]}
      >
        <Text style={[s.selectText, { color: sel ? t.text : t.muted }]} numberOfLines={1}>
          {sel?.label ?? placeholder ?? ''}
        </Text>
        <NativeIcon sf="chevron.down" fallback="chevron-down" size={14} color={t.muted} weight="semibold" />
      </Pressable>
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        <View style={{ gap: 6 }}>
          {options.map((o) => (
            <MenuRow
              key={o.value || '__empty'}
              label={o.label}
              sub={o.sub}
              on={o.value === value}
              disabled={o.disabled}
              onPress={() => {
                setOpen(false);
                if (o.value !== value) onChange(o.value);
              }}
            />
          ))}
        </View>
      </Sheet>
    </>
  );
}

// Seção recolhível (equivalente a <details>).
export function Accordion({
  icon,
  sf,
  title,
  badge,
  badgeKind = 'muted',
  defaultOpen = false,
  children,
}: {
  icon?: IconName;
  sf?: SFSymbol;
  title: string;
  badge?: string;
  badgeKind?: 'ok' | 'warn' | 'err' | 'muted' | 'info';
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const t = useTheme();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <View
      style={[
        s.accordion,
        {
          borderColor: t.border,
          backgroundColor: t.isDark ? t.cardAlt : t.cardAlt,
        },
      ]}
    >
      <Pressable
        onPress={() => {
          haptic.selection();
          setOpen(!open);
        }}
        style={({ pressed }) => [kitStyles.row, s.accordionHead, { opacity: pressed ? 0.72 : 1 }]}
      >
        {icon ? (
          <NativeIcon sf={sf || provIconToSf(icon)} fallback={icon} size={15} color={t.muted} weight="semibold" />
        ) : null}
        <Text style={[s.accordionTitle, { color: t.text }]} numberOfLines={2}>
          {title}
        </Text>
        {badge ? (
          <Badge kind={badgeKind} small>
            {badge}
          </Badge>
        ) : null}
        <NativeIcon
          sf={open ? 'chevron.up' : 'chevron.down'}
          fallback={open ? 'chevron-up' : 'chevron-down'}
          size={14}
          color={t.muted}
          weight="semibold"
        />
      </Pressable>
      {open ? <View style={s.accordionBody}>{children}</View> : null}
    </View>
  );
}

export function Hint({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return <Text style={[s.hint, { color: t.muted }]}>{children}</Text>;
}

const s = StyleSheet.create({
  card: {
    padding: 16,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  cardIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontWeight: '700',
    fontSize: 16,
    letterSpacing: -0.2,
    flex: 1,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    paddingHorizontal: 2,
  },
  fieldHint: {
    fontSize: 11.5,
    lineHeight: 16,
    paddingHorizontal: 2,
  },
  input: {
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 15,
  },
  toggleTitle: {
    fontWeight: '600',
    fontSize: 14.5,
    letterSpacing: -0.1,
  },
  toggleSub: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
  },
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  selectText: {
    flex: 1,
    fontSize: 15,
  },
  accordion: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    overflow: 'hidden',
  },
  accordionHead: {
    padding: 12,
  },
  accordionTitle: {
    fontWeight: '600',
    fontSize: 14.5,
    flex: 1,
  },
  accordionBody: {
    padding: 12,
    paddingTop: 2,
    gap: 10,
  },
  hint: {
    fontSize: 12.5,
    lineHeight: 17.5,
  },
});
