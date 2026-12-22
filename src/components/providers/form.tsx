// Primitivas de formulário da tela Providers: cartão, campo, interruptor, seletor e linha de salvar.
import React, { useState } from 'react';
import { Pressable, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import { Badge, IconName, MenuRow, Sheet, SmallBtn, kitStyles, mono } from '@/components/ops/kit';

export function Card({ title, icon, right, children }: { title: string; icon?: IconName; right?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <View style={[kitStyles.card, { gap: 10 }]}>
      <View style={kitStyles.row}>
        {icon ? <Ionicons name={icon} size={16} color={theme.accent} /> : null}
        <Text style={{ color: theme.text, fontWeight: '700', fontSize: 15, flex: 1 }} numberOfLines={2}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: theme.muted, fontSize: 12.5, fontWeight: '600' }}>{label}</Text>
      {children}
      {hint ? <Text style={{ color: theme.muted, fontSize: 11.5 }}>{hint}</Text> : null}
    </View>
  );
}

export function Input({ value, onChangeText, placeholder, secure, numeric, monoFont, multiline, autoFocus }: {
  value: string; onChangeText: (v: string) => void; placeholder?: string; secure?: boolean; numeric?: boolean; monoFont?: boolean; multiline?: boolean; autoFocus?: boolean;
}) {
  return (
    <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={theme.muted}
      secureTextEntry={secure} autoCapitalize="none" autoCorrect={false} autoFocus={autoFocus} multiline={multiline}
      keyboardType={numeric ? 'numeric' : 'default'} style={[kitStyles.input, monoFont && { fontFamily: mono }, multiline && { minHeight: 70, textAlignVertical: 'top' }]} />
  );
}

export function Toggle({ value, onChange, title, sub, disabled }: { value: boolean; onChange: (v: boolean) => void; title?: string; sub?: string; disabled?: boolean }) {
  return (
    <View style={[kitStyles.row, { alignItems: 'flex-start' }]}>
      <View style={{ flex: 1, gap: 2 }}>
        {title ? <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>{title}</Text> : null}
        {sub ? <Text style={{ color: theme.muted, fontSize: 12.5 }}>{sub}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: theme.accent, false: theme.border }} thumbColor="#fff" />
    </View>
  );
}

export const Divider = () => <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 4 }} />;

export function SaveRow({ label, onPress, busy, disabled, icon = 'save-outline' }: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean; icon?: IconName }) {
  return <View style={{ alignItems: 'flex-end' }}><SmallBtn label={label} icon={icon} variant="primary" onPress={onPress} busy={busy} disabled={disabled} /></View>;
}

// Seletor (equivalente a <select>): botão + folha com opções.
export type Opt = { value: string; label: string; sub?: string; disabled?: boolean };
export function Select({ value, options, onChange, label, disabled, placeholder }: { value: string; options: Opt[]; onChange: (v: string) => void; label: string; disabled?: boolean; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  const sel = options.find((o) => o.value === value);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={() => setOpen(true)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.cardAlt, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, opacity: disabled ? 0.5 : 1 }}>
        <Text style={{ color: sel ? theme.text : theme.muted, flex: 1, fontSize: 15 }} numberOfLines={1}>{sel?.label ?? placeholder ?? ''}</Text>
        <Ionicons name="chevron-down" size={16} color={theme.muted} />
      </Pressable>
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        <View style={{ gap: 6 }}>
          {options.map((o) => (
            <MenuRow key={o.value || '__empty'} label={o.label} sub={o.sub} on={o.value === value} disabled={o.disabled}
              onPress={() => { setOpen(false); if (o.value !== value) onChange(o.value); }} />
          ))}
        </View>
      </Sheet>
    </>
  );
}

// Seção recolhível (equivalente a <details>).
export function Accordion({ icon, title, badge, badgeKind = 'muted', defaultOpen = false, children }: { icon?: IconName; title: string; badge?: string; badgeKind?: 'ok' | 'warn' | 'err' | 'muted' | 'info'; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <View style={{ borderWidth: 1, borderColor: theme.border, borderRadius: 12, overflow: 'hidden' }}>
      <Pressable onPress={() => setOpen(!open)} style={[kitStyles.row, { padding: 10 }]}>
        {icon ? <Ionicons name={icon} size={15} color={theme.muted} /> : null}
        <Text style={{ color: theme.text, fontWeight: '700', flex: 1 }} numberOfLines={2}>{title}</Text>
        {badge ? <Badge kind={badgeKind} small>{badge}</Badge> : null}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={theme.muted} />
      </Pressable>
      {open ? <View style={{ padding: 10, paddingTop: 2, gap: 10 }}>{children}</View> : null}
    </View>
  );
}

export const Hint = ({ children }: { children: React.ReactNode }) => <Text style={{ color: theme.muted, fontSize: 12.5 }}>{children}</Text>;
