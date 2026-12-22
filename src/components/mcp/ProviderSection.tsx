// Seção de um provider (Claude Code, Antigravity, Copilot, OpenCode): servidores, teste e config.
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@/constants/theme';
import { describeCfg, isDisabled, redactCfg, transportOf } from '@/lib/mcp/api';
import { Badge, IconBtn, Section, SmallBtn, kitStyles, mono } from '@/components/ops/kit';

export type McpRow = { n: string; cfg: any; scope: string; removable: boolean; health?: string };

export function Disclosure({ summary, open: o = false, children }: { summary: string; open?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(o);
  return (
    <View style={{ gap: 6 }}>
      <Pressable onPress={() => setOpen(!open)} style={kitStyles.row}>
        <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={15} color={theme.muted} />
        <Text style={[kitStyles.muted, { flex: 1 }]} numberOfLines={2}>{summary}</Text>
      </Pressable>
      {open ? <Text selectable style={kitStyles.pre}>{children}</Text> : null}
    </View>
  );
}

export default function ProviderSection({ title, installed, missingText, emptyText, emptyIsPre, rows, busy, testing, onTest, onAdd, onView, onRemove, statusOutput, statusSummary, config, configPath, showScope }: {
  title: string; installed?: boolean; missingText?: string; emptyText?: string; emptyIsPre?: boolean; rows: McpRow[]; busy: string; testing: boolean;
  onTest: () => void; onAdd?: () => void; onView: (r: McpRow) => void; onRemove: (r: McpRow) => void;
  statusOutput?: string; statusSummary: string; config?: any; configPath?: string; showScope?: boolean;
}) {
  return (
    <Section icon="extension-puzzle-outline" title={title} count={rows.length || undefined}
      right={installed !== false ? (
        <View style={kitStyles.row}>
          <SmallBtn icon="pulse" label={testing ? 'Testando…' : 'Testar'} busy={testing} disabled={testing} onPress={onTest} />
          {onAdd ? <SmallBtn variant="primary" icon="add" label="Add" onPress={onAdd} /> : null}
        </View>
      ) : undefined}>
      {installed === false ? <Text style={kitStyles.muted}>{missingText}</Text> : null}
      {installed !== false && !rows.length ? (emptyIsPre ? <Text selectable style={kitStyles.pre}>{emptyText}</Text> : <Text style={kitStyles.muted}>{emptyText}</Text>) : null}
      {rows.map((r) => {
        const h = r.health;
        return (
          <View key={title + r.scope + r.n} style={{ gap: 3, paddingVertical: 4, borderTopWidth: 0.5, borderColor: theme.border }}>
            <View style={kitStyles.row}>
              <Ionicons name="server-outline" size={16} color={theme.accent} />
              <Text style={{ color: theme.text, fontWeight: '700', flex: 1 }} numberOfLines={1}>{r.n}</Text>
              <IconBtn icon="eye-outline" label="Ver" onPress={() => onView(r)} />
              {r.removable ? <IconBtn icon="trash-outline" label="Remover" color={theme.danger} disabled={busy === 'rm-' + title + '-' + r.n} onPress={() => onRemove(r)} /> : null}
            </View>
            <View style={kitStyles.wrap}>
              <Badge small>{transportOf(r.cfg)}</Badge>
              {showScope || !r.removable ? <Badge kind="muted" small>{r.scope}</Badge> : null}
              {h ? <Badge small kind={/connected/i.test(h) ? 'ok' : /disabled/i.test(h) ? 'muted' : 'err'}>{h}</Badge> : isDisabled(r.cfg) ? <Badge kind="muted" small>disabled</Badge> : null}
            </View>
            <Text style={[kitStyles.muted, { fontFamily: mono }]} numberOfLines={2}>{describeCfg(r.cfg)}</Text>
          </View>
        );
      })}
      {statusOutput ? <Disclosure open summary={statusSummary}>{statusOutput}</Disclosure> : null}
      {config ? <Disclosure summary={`Config: ${configPath}`}>{JSON.stringify(redactCfg(config), null, 2)}</Disclosure> : null}
    </Section>
  );
}
