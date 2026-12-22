import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useTheme } from '@/constants/theme';
import { GlassSurface, NativeIcon, haptic } from '@/components/glass';
import { Button, GroupedList, SectionHeader, SheetModal } from '@/components/ui';
import {
  DEFAULT_DOCK,
  DOCK_BY_ID,
  MAX_DOCK,
  MIN_DOCK,
  isSameDock,
  normalizeDock,
  useDock,
  type DockItemDef,
} from '@/lib/dock';

type Props = {
  visible: boolean;
  onClose: () => void;
};

export function DockSettingsSheet({ visible, onClose }: Props) {
  const t = useTheme();
  const { height: winHeight } = useWindowDimensions();
  const { dock, catalog, saveDock } = useDock();
  const [draft, setDraft] = useState<string[]>(() => [...dock]);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [prevVisible, setPrevVisible] = useState(visible);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setDraft([...dock]);
      setStatusMsg('');
    }
  }

  useEffect(() => {
    if (!visible && closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [visible]);

  const activeScreens = useMemo(() => draft.filter((id) => id !== 'more'), [draft]);
  const fullDraft = useMemo(() => normalizeDock(activeScreens), [activeScreens]);
  const available = useMemo(
    () => catalog.filter((item) => item.id !== 'more' && !activeScreens.includes(item.id)),
    [catalog, activeScreens],
  );

  const isDefault = isSameDock(fullDraft, DEFAULT_DOCK);
  const dirty = !isSameDock(fullDraft, dock);
  const canAddMore = activeScreens.length < MAX_DOCK - 1;
  const canRemove = activeScreens.length > MIN_DOCK;

  const moveBy = (id: string, delta: -1 | 1) => {
    setDraft((prev) => {
      const screens = prev.filter((x) => x !== 'more');
      const idx = screens.indexOf(id);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= screens.length) return prev;
      const next = [...screens];
      [next[idx], next[target]] = [next[target], next[idx]];
      return [...next, 'more'];
    });
    haptic.selection();
  };

  const remove = (id: string) => {
    if (!canRemove || id === 'more') return;
    haptic.light();
    setDraft((prev) => {
      const screens = prev.filter((x) => x !== 'more' && x !== id);
      if (!screens.length) return prev;
      return [...screens, 'more'];
    });
  };

  const add = (id: string) => {
    if (!canAddMore || id === 'more' || activeScreens.includes(id)) return;
    haptic.light();
    setDraft((prev) => {
      const screens = prev.filter((x) => x !== 'more');
      return [...screens, id, 'more'];
    });
  };

  const restore = () => {
    haptic.selection();
    setDraft([...DEFAULT_DOCK]);
  };

  const handleSave = async () => {
    if (!dirty || saving) return;
    setSaving(true);
    setStatusMsg('');
    try {
      const res = await saveDock(fullDraft);
      haptic.success();
      if (!res.synced) {
        setStatusMsg('Salvo neste aparelho (sem sincronia no momento).');
        if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        closeTimerRef.current = setTimeout(() => {
          closeTimerRef.current = null;
          onClose();
        }, 1200);
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const colorOf = (item: DockItemDef) => t[item.colorKey] || t.accent;
  const scrollMaxHeight = Math.round(winHeight * 0.54);

  return (
    <SheetModal visible={visible} onClose={onClose} title="Personalizar barra inferior">
      <ScrollView
        style={[s.scroll, { maxHeight: scrollMaxHeight }]}
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Prévia da barra inferior Liquid Glass */}
        <View style={s.previewWrap}>
          <Text style={[s.previewLabel, { color: t.muted }]}>PRÉVIA DA BARRA ({fullDraft.length}/{MAX_DOCK})</Text>
          <GlassSurface style={s.previewBar}>
            {fullDraft.map((id, idx) => {
              const item = DOCK_BY_ID[id];
              if (!item) return null;
              const active = idx === 0;
              return (
                <View key={id} style={s.previewSlot}>
                  <NativeIcon
                    sf={item.sf}
                    fallback={item.fallback}
                    size={18}
                    color={active ? t.accent : t.muted}
                  />
                  <Text
                    style={[
                      s.previewSlotText,
                      { color: active ? t.accent : t.muted, fontWeight: active ? '600' : '500' },
                    ]}
                    numberOfLines={1}
                  >
                    {item.shortTitle}
                  </Text>
                </View>
              );
            })}
          </GlassSurface>
        </View>

        {/* Abas ativas */}
        <SectionHeader
          title={`Abas ativas (${activeScreens.length} de ${MAX_DOCK - 1} + Mais)`}
        />
        <GroupedList noIcon>
          {activeScreens.map((id, idx) => {
            const item = DOCK_BY_ID[id];
            if (!item) return null;
            const isFirst = idx === 0;
            const isLast = idx === activeScreens.length - 1;
            return (
              <View
                key={id}
                style={[
                  s.row,
                  idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.sep },
                ]}
              >
                <View style={[s.rowIcon, { backgroundColor: colorOf(item) }]}>
                  <NativeIcon sf={item.sf} fallback={item.fallback} size={15} color="#ffffff" />
                </View>
                <View style={s.rowBody}>
                  <Text style={[s.rowTitle, { color: t.text }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={[s.rowSub, { color: t.muted }]} numberOfLines={1}>
                    Posição #{idx + 1} · {item.subtitle}
                  </Text>
                </View>
                <View style={s.rowActions}>
                  <Pressable
                    onPress={() => moveBy(id, -1)}
                    disabled={isFirst}
                    hitSlop={6}
                    accessibilityLabel={`Mover ${item.title} para cima`}
                    style={({ pressed }) => [
                      s.iconAct,
                      {
                        backgroundColor: t.sunken,
                        opacity: isFirst ? 0.3 : pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <NativeIcon sf="chevron.up" fallback="chevron-up" size={14} color={t.text} weight="semibold" />
                  </Pressable>
                  <Pressable
                    onPress={() => moveBy(id, 1)}
                    disabled={isLast}
                    hitSlop={6}
                    accessibilityLabel={`Mover ${item.title} para baixo`}
                    style={({ pressed }) => [
                      s.iconAct,
                      {
                        backgroundColor: t.sunken,
                        opacity: isLast ? 0.3 : pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <NativeIcon sf="chevron.down" fallback="chevron-down" size={14} color={t.text} weight="semibold" />
                  </Pressable>
                  <Pressable
                    onPress={() => remove(id)}
                    disabled={!canRemove}
                    hitSlop={6}
                    accessibilityLabel={`Remover ${item.title}`}
                    style={({ pressed }) => [
                      s.iconAct,
                      {
                        backgroundColor: t.danger + '1f',
                        opacity: !canRemove ? 0.3 : pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <NativeIcon sf="minus" fallback="remove" size={14} color={t.danger} weight="bold" />
                  </Pressable>
                </View>
              </View>
            );
          })}

          {/* Mais (sempre fixo ao final) */}
          <View
            style={[
              s.row,
              { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.sep },
            ]}
          >
            <View style={[s.rowIcon, { backgroundColor: t.accent }]}>
              <NativeIcon sf="square.grid.2x2.fill" fallback="grid" size={15} color="#ffffff" />
            </View>
            <View style={s.rowBody}>
              <Text style={[s.rowTitle, { color: t.text }]}>Mais</Text>
              <Text style={[s.rowSub, { color: t.muted }]}>Fixo ao final para acessar todos os módulos</Text>
            </View>
            <View style={[s.fixedPill, { backgroundColor: t.sunken }]}>
              <Text style={[s.fixedPillText, { color: t.muted }]}>Fixo</Text>
            </View>
          </View>
        </GroupedList>

        {/* Telas disponíveis */}
        <SectionHeader
          title="Telas disponíveis"
          right={
            !canAddMore ? (
              <Text style={[s.limitHint, { color: t.muted }]}>Máximo de 4 + Mais atingido</Text>
            ) : undefined
          }
        />
        <GroupedList noIcon>
          {available.map((item, idx) => (
            <Pressable
              key={item.id}
              onPress={() => add(item.id)}
              disabled={!canAddMore}
              style={({ pressed }) => [
                s.row,
                idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.sep },
                { opacity: !canAddMore ? 0.45 : pressed ? 0.72 : 1 },
              ]}
            >
              <View style={[s.rowIcon, { backgroundColor: colorOf(item) }]}>
                <NativeIcon sf={item.sf} fallback={item.fallback} size={15} color="#ffffff" />
              </View>
              <View style={s.rowBody}>
                <Text style={[s.rowTitle, { color: t.text }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[s.rowSub, { color: t.muted }]} numberOfLines={1}>
                  {item.subtitle}
                </Text>
              </View>
              <View style={[s.iconAct, { backgroundColor: t.accent + '1f' }]}>
                <NativeIcon sf="plus" fallback="add" size={15} color={t.accent} weight="bold" />
              </View>
            </Pressable>
          ))}
        </GroupedList>

        {statusMsg ? (
          <Text style={[s.statusMsg, { color: t.muted }]}>{statusMsg}</Text>
        ) : null}
      </ScrollView>

      {/* Rodapé de ações */}
      <View style={[s.footer, { borderTopColor: t.sep }]}>
        <Button
          label="Restaurar padrão"
          variant="ghost"
          disabled={isDefault || saving}
          icon={{ sf: 'arrow.counterclockwise', fallback: 'refresh-outline' }}
          onPress={restore}
          style={{ flex: 1 }}
        />
        <Button
          label="Salvar"
          variant="primary"
          disabled={!dirty}
          busy={saving}
          onPress={handleSave}
          style={{ flex: 1 }}
        />
      </View>
    </SheetModal>
  );
}

const s = StyleSheet.create({
  scroll: {
    flexShrink: 1,
  },
  scrollContent: {
    gap: 10,
    paddingBottom: 12,
  },
  previewWrap: {
    gap: 6,
    marginBottom: 4,
  },
  previewLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.4,
    paddingHorizontal: 4,
  },
  previewBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 28,
  },
  previewSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 0,
  },
  previewSlotText: {
    fontSize: 10.5,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 11,
  },
  rowIcon: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '500',
  },
  rowSub: {
    fontSize: 12,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconAct: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fixedPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  fixedPillText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  limitHint: {
    fontSize: 11.5,
  },
  statusMsg: {
    fontSize: 12.5,
    textAlign: 'center',
    marginTop: 4,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
