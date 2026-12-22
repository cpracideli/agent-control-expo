// Seção de um provider (Claude Code, Antigravity, Copilot, OpenCode): servidores, teste e config.
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { describeCfg, isDisabled, redactCfg, transportOf } from '@/lib/mcp/api';
import { Badge, IconBtn, Section, SmallBtn, mono, useOpsStyles } from '@/components/ops/kit';

export type McpRow = { n: string; cfg: any; scope: string; removable: boolean; health?: string };

export function Disclosure({
  summary,
  open: initialOpen = false,
  children,
}: {
  summary: string;
  open?: boolean;
  children: React.ReactNode;
}) {
  const t = useTheme();
  const ops = useOpsStyles();
  const [open, setOpen] = useState(initialOpen);
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        onPress={() => {
          haptic.selection();
          setOpen(!open);
        }}
        style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
      >
        <NativeIcon
          sf={open ? 'chevron.down' : 'chevron.right'}
          fallback={open ? 'chevron-down' : 'chevron-forward'}
          size={13}
          color={t.muted}
          weight="semibold"
        />
        <Text style={[ops.muted, { flex: 1 }]} numberOfLines={2}>
          {summary}
        </Text>
      </Pressable>
      {open ? (
        <Text selectable style={ops.pre}>
          {children}
        </Text>
      ) : null}
    </View>
  );
}

export default function ProviderSection({
  title,
  installed,
  missingText,
  emptyText,
  emptyIsPre,
  rows,
  busy,
  testing,
  onTest,
  onAdd,
  onView,
  onRemove,
  statusOutput,
  statusSummary,
  config,
  configPath,
  showScope,
}: {
  title: string;
  installed?: boolean;
  missingText?: string;
  emptyText?: string;
  emptyIsPre?: boolean;
  rows: McpRow[];
  busy: string;
  testing: boolean;
  onTest: () => void;
  onAdd?: () => void;
  onView: (r: McpRow) => void;
  onRemove: (r: McpRow) => void;
  statusOutput?: string;
  statusSummary: string;
  config?: any;
  configPath?: string;
  showScope?: boolean;
}) {
  const t = useTheme();
  const ops = useOpsStyles();

  return (
    <Section
      sf="puzzlepiece.extension"
      icon="extension-puzzle-outline"
      title={title}
      count={rows.length || undefined}
      right={
        installed !== false ? (
          <View style={styles.row}>
            <SmallBtn
              sf="waveform.path.ecg"
              icon="pulse-outline"
              label={testing ? 'Testando…' : 'Testar'}
              busy={testing}
              disabled={testing}
              onPress={onTest}
            />
            {onAdd ? <SmallBtn variant="primary" sf="plus" icon="add" label="Add" onPress={onAdd} /> : null}
          </View>
        ) : undefined
      }
    >
      {installed === false ? <Text style={ops.muted}>{missingText}</Text> : null}
      {installed !== false && !rows.length ? (
        emptyIsPre ? (
          <Text selectable style={ops.pre}>
            {emptyText}
          </Text>
        ) : (
          <Text style={ops.muted}>{emptyText}</Text>
        )
      ) : null}
      {rows.map((r, idx) => {
        const h = r.health;
        return (
          <View
            key={title + r.scope + r.n}
            style={[
              styles.serverRow,
              {
                borderTopWidth: idx > 0 ? StyleSheet.hairlineWidth : StyleSheet.hairlineWidth,
                borderColor: t.sep,
              },
            ]}
          >
            <View style={styles.row}>
              <View style={[styles.serverIcon, { backgroundColor: t.accent + '1a' }]}>
                <NativeIcon sf="server.rack" fallback="server-outline" size={14} color={t.accent} weight="semibold" />
              </View>
              <Text style={{ color: t.text, fontSize: 15, fontWeight: '600', flex: 1 }} numberOfLines={1}>
                {r.n}
              </Text>
              <IconBtn sf="eye" icon="eye-outline" label="Ver" size={18} color={t.muted} onPress={() => onView(r)} />
              {r.removable ? (
                <IconBtn
                  sf="trash"
                  icon="trash-outline"
                  label="Remover"
                  size={18}
                  color={t.danger}
                  disabled={busy === 'rm-' + title + '-' + r.n}
                  onPress={() => onRemove(r)}
                />
              ) : null}
            </View>
            <View style={styles.wrap}>
              <Badge small>{transportOf(r.cfg)}</Badge>
              {showScope || !r.removable ? (
                <Badge kind="muted" small>
                  {r.scope}
                </Badge>
              ) : null}
              {h ? (
                <Badge small kind={/connected/i.test(h) ? 'ok' : /disabled/i.test(h) ? 'muted' : 'err'}>
                  {h}
                </Badge>
              ) : isDisabled(r.cfg) ? (
                <Badge kind="muted" small>
                  disabled
                </Badge>
              ) : null}
            </View>
            <Text style={[ops.muted, { fontFamily: mono, fontSize: 12 }]} numberOfLines={2}>
              {describeCfg(r.cfg)}
            </Text>
          </View>
        );
      })}
      {statusOutput ? (
        <Disclosure open summary={statusSummary}>
          {statusOutput}
        </Disclosure>
      ) : null}
      {config ? (
        <Disclosure summary={`Config: ${configPath}`}>{JSON.stringify(redactCfg(config), null, 2)}</Disclosure>
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  serverRow: { gap: 6, paddingTop: 10, paddingBottom: 4 },
  serverIcon: { width: 26, height: 26, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
});
