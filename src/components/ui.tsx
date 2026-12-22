import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic, type IoniconsName } from '@/components/glass';

export function Screen({
  children,
  scroll = true,
  onRefresh,
  refreshing = false,
  style,
  contentContainerStyle,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  if (!scroll) {
    return <View style={[s.screen, { backgroundColor: t.bg }, style]}>{children}</View>;
  }
  return (
    <ScrollView
      style={[s.screen, { backgroundColor: t.bg }]}
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[{ padding: t.space * 1.33, gap: t.space }, style, contentContainerStyle]}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={t.accent}
            colors={[t.accent]}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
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
          padding: 16,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function H1({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
}) {
  const t = useTheme();
  return <Text style={[s.h1, { color: t.text }, style]}>{children}</Text>;
}

export function Muted({
  children,
  style,
  numberOfLines,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const t = useTheme();
  return (
    <Text numberOfLines={numberOfLines} style={[s.muted, { color: t.muted }, style]}>
      {children}
    </Text>
  );
}

export function T({
  children,
  style,
  numberOfLines,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const t = useTheme();
  return (
    <Text numberOfLines={numberOfLines} style={[s.text, { color: t.text }, style]}>
      {children}
    </Text>
  );
}

export type ButtonVariant = 'primary' | 'ghost' | 'danger' | 'glass';

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  busy,
  icon,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  busy?: boolean;
  icon?: { sf: SFSymbol; fallback: IoniconsName };
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const isDisabled = Boolean(disabled || busy);

  const handlePress = () => {
    if (isDisabled) return;
    if (variant === 'danger') haptic.warning();
    else haptic.light();
    onPress();
  };

  if (variant === 'glass') {
    return (
      <Pressable
        onPress={handlePress}
        disabled={isDisabled}
        style={({ pressed }) => [
          { opacity: isDisabled ? 0.5 : pressed ? 0.84 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
          style,
        ]}
      >
        <GlassSurface isInteractive style={s.btn}>
          {busy ? (
            <ActivityIndicator color={t.text} />
          ) : (
            <View style={s.btnInner}>
              {icon ? <NativeIcon sf={icon.sf} fallback={icon.fallback} size={17} color={t.text} weight="semibold" /> : null}
              <Text style={[s.btnText, { color: t.text }]}>{label}</Text>
            </View>
          )}
        </GlassSurface>
      </Pressable>
    );
  }

  const bg =
    variant === 'primary'
      ? t.accent
      : variant === 'danger'
        ? t.danger
        : t.sunken;
  const fg = variant === 'ghost' ? t.text : t.accentText;

  return (
    <Pressable
      onPress={handlePress}
      disabled={isDisabled}
      style={({ pressed }) => [
        s.btn,
        {
          backgroundColor: bg,
          opacity: isDisabled ? 0.5 : pressed ? 0.8 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={s.btnInner}>
          {icon ? <NativeIcon sf={icon.sf} fallback={icon.fallback} size={17} color={fg} weight="semibold" /> : null}
          <Text style={[s.btnText, { color: fg }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Input(p: TextInputProps) {
  const t = useTheme();
  return (
    <TextInput
      placeholderTextColor={t.muted}
      selectionColor={t.accent}
      {...p}
      style={[
        s.input,
        {
          backgroundColor: t.sunken,
          color: t.text,
        },
        p.style,
      ]}
    />
  );
}

export function Loading() {
  const t = useTheme();
  return (
    <View style={s.loading}>
      <ActivityIndicator color={t.accent} />
    </View>
  );
}

export function ErrorBox({ message }: { message: string }) {
  const t = useTheme();
  return (
    <Card style={{ borderColor: t.danger }}>
      <View style={s.errRow}>
        <NativeIcon sf="exclamationmark.triangle.fill" fallback="warning-outline" size={17} color={t.danger} />
        <Text style={[s.errText, { color: t.danger }]}>{message}</Text>
      </View>
    </Card>
  );
}

export function SectionHeader({
  title,
  children,
  right,
  first = false,
  style,
}: {
  title?: string;
  children?: React.ReactNode;
  right?: React.ReactNode;
  first?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const content = title ?? children;
  return (
    <View style={[s.sectionHeader, first && s.sectionHeaderFirst, style]}>
      <Text style={[s.sectionHeaderText, { color: t.muted }]} numberOfLines={1}>
        {content}
      </Text>
      {right ? <View>{right}</View> : null}
    </View>
  );
}

export function GroupedList({
  children,
  insetSeparator = 56,
  noIcon = false,
  style,
}: {
  children: React.ReactNode;
  insetSeparator?: number;
  noIcon?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const items = React.Children.toArray(children).filter(Boolean);
  const leftInset = noIcon ? 16 : insetSeparator;

  return (
    <View
      style={[
        s.groupedList,
        {
          backgroundColor: t.card,
          borderRadius: t.radius,
          borderColor: t.border,
        },
        style,
      ]}
    >
      {items.map((child, idx) => (
        <React.Fragment key={idx}>
          {idx > 0 ? (
            <View style={[s.hairline, { backgroundColor: t.sep, marginLeft: leftInset }]} />
          ) : null}
          {child}
        </React.Fragment>
      ))}
    </View>
  );
}

export function GroupedRow({
  title,
  subtitle,
  value,
  badge,
  icon,
  right,
  chevron,
  destructive = false,
  disabled = false,
  onPress,
  style,
}: {
  title: string;
  subtitle?: string;
  value?: string;
  badge?: string | number;
  icon?: { sf: SFSymbol; fallback: IoniconsName; color?: string; iconColor?: string };
  right?: React.ReactNode;
  chevron?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const showChevron = chevron ?? Boolean(onPress);
  const titleColor = destructive ? t.danger : t.text;

  const content = (
    <View style={[s.groupedRow, style]}>
      {icon ? (
        <View style={[s.squircle, { backgroundColor: icon.color ?? t.accent }]}>
          <NativeIcon
            sf={icon.sf}
            fallback={icon.fallback}
            size={16}
            color={icon.iconColor ?? '#ffffff'}
            weight="semibold"
          />
        </View>
      ) : null}
      <View style={s.rowBody}>
        <Text style={[s.rowTitle, { color: titleColor }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[s.rowSub, { color: t.muted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {badge !== undefined && badge !== '' ? (
        <View style={[s.badgePill, { backgroundColor: t.sunken }]}>
          <Text style={[s.badgeText, { color: t.muted }]}>{String(badge)}</Text>
        </View>
      ) : null}
      {value ? (
        <Text style={[s.rowValue, { color: t.muted }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {right}
      {showChevron ? (
        <NativeIcon sf="chevron.right" fallback="chevron-forward" size={14} color={t.muted} weight="semibold" />
      ) : null}
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      disabled={disabled}
      onPress={() => {
        if (destructive) haptic.warning();
        else haptic.selection();
        onPress();
      }}
      style={({ pressed }) => [
        { backgroundColor: pressed ? t.sunken : 'transparent', opacity: disabled ? 0.5 : 1 },
      ]}
    >
      {content}
    </Pressable>
  );
}

export function GlassPill({
  label,
  icon,
  active = false,
  badge,
  onPress,
  children,
  style,
}: {
  label?: string;
  icon?: { sf: SFSymbol; fallback: IoniconsName; color?: string };
  active?: boolean;
  badge?: string | number;
  onPress?: () => void;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const tint = active ? t.accent : undefined;
  const fg = active ? t.accent : t.text;

  const inner = (
    <GlassSurface
      isInteractive={Boolean(onPress)}
      tintColor={tint}
      style={[
        s.glassPill,
        active && { borderColor: t.accent },
        style,
      ]}
    >
      {children ? (
        children
      ) : (
        <>
          {icon ? (
            <NativeIcon
              sf={icon.sf}
              fallback={icon.fallback}
              size={15}
              color={icon.color ?? (active ? t.accent : t.accent)}
              weight="semibold"
            />
          ) : null}
          {label ? (
            <Text style={[s.glassPillText, { color: fg }]} numberOfLines={1}>
              {label}
            </Text>
          ) : null}
          {badge !== undefined && badge !== '' ? (
            <View style={[s.pillCount, { backgroundColor: t.accent }]}>
              <Text style={s.pillCountText}>{String(badge)}</Text>
            </View>
          ) : null}
        </>
      )}
    </GlassSurface>
  );

  if (!onPress) return inner;

  return (
    <Pressable
      onPress={() => {
        haptic.light();
        onPress();
      }}
      style={({ pressed }) => ({
        opacity: pressed ? 0.82 : 1,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      {inner}
    </Pressable>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const activeBg = t.isDark ? '#636366' : t.card;

  return (
    <View style={[s.segWrap, { backgroundColor: t.sunken }, style]}>
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => {
              if (opt.value === value) return;
              haptic.selection();
              onChange(opt.value);
            }}
            style={[
              s.segBtn,
              selected && [
                s.segBtnActive,
                {
                  backgroundColor: activeBg,
                },
              ],
            ]}
          >
            <Text
              style={[
                s.segLabel,
                {
                  color: selected ? t.text : t.muted,
                  fontWeight: selected ? '600' : '500',
                },
              ]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SheetModal({
  visible,
  onClose,
  title,
  children,
  style,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={s.sheetRoot}
      >
        <Pressable style={s.sheetScrim} onPress={onClose} />
        <View
          style={[
            s.sheetCard,
            {
              backgroundColor: t.bg,
              borderColor: t.border,
            },
            style,
          ]}
        >
          <View style={[s.grabber, { backgroundColor: t.sep }]} />
          <View style={s.sheetHeader}>
            <Text style={[s.sheetTitle, { color: t.text }]} numberOfLines={1}>
              {title ?? ''}
            </Text>
            <Pressable
              onPress={() => {
                haptic.light();
                onClose();
              }}
              hitSlop={10}
              style={({ pressed }) => [
                s.sheetClose,
                { backgroundColor: t.sunken, opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <NativeIcon sf="xmark" fallback="close" size={14} color={t.muted} weight="bold" />
            </Pressable>
          </View>
          <View style={s.sheetBody}>{children}</View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  h1: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  muted: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  text: {
    fontSize: 15.5,
    lineHeight: 21,
  },
  btn: {
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnText: {
    fontWeight: '600',
    fontSize: 15.5,
    letterSpacing: -0.2,
  },
  input: {
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    fontSize: 15.5,
  },
  loading: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '500',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 4,
  },
  sectionHeaderFirst: {
    paddingTop: 2,
  },
  sectionHeaderText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  groupedList: {
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  hairline: {
    height: StyleSheet.hairlineWidth,
  },
  groupedRow: {
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  squircle: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  rowTitle: {
    fontSize: 15.5,
    fontWeight: '500',
    letterSpacing: -0.15,
  },
  rowSub: {
    fontSize: 12.5,
    lineHeight: 16,
  },
  rowValue: {
    fontSize: 14,
    maxWidth: 130,
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  glassPill: {
    minHeight: 38,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  glassPillText: {
    fontSize: 13.5,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  pillCount: {
    minWidth: 18,
    height: 18,
    borderRadius: 999,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillCountText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  segWrap: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    gap: 2,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
    elevation: 2,
  },
  segLabel: {
    fontSize: 13,
    letterSpacing: -0.1,
  },
  sheetRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.38)',
  },
  sheetCard: {
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 34 : 24,
    maxHeight: '85%',
    gap: 12,
  },
  grabber: {
    width: 36,
    height: 5,
    borderRadius: 999,
    alignSelf: 'center',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
    flex: 1,
  },
  sheetClose: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBody: {
    gap: 10,
  },
});
