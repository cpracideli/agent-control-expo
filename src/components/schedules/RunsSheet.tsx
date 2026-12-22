import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { NativeIcon, haptic } from '@/components/glass';
import { Card } from '@/components/ui';
import { schedApi } from '@/lib/bots/api';
import { STATUS_KIND, STATUS_LABEL, TRIGGER_LABEL } from '@/lib/bots/cron';
import { dateTime, dur, useLoad, usd } from '@/lib/ops/util';
import { Badge, ErrorLine, Sheet, kitStyles, useOpsStyles } from '@/components/ops/kit';

export default function RunsSheet({ sch, onClose }: { sch: any; onClose: () => void }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const runs = useLoad(() => schedApi.runs(sch.id), [sch.id], 5000);
  const [open, setOpen] = useState<string | null>(null);
  const list = Array.isArray(runs.data) ? runs.data : [];
  return (
    <Sheet visible full title={`Execuções de #${sch.id} · ${sch.description || ''}`} onClose={onClose}>
      <ErrorLine error={runs.error} onRetry={() => runs.reload()} />
      {runs.data && !list.length ? <Text style={ops.muted}>Nenhuma execução registrada ainda.</Text> : null}
      {list.map((r) => {
        const isOpen = open === r.id;
        return (
          <Card key={r.id} style={{ padding: 14, gap: 8 }}>
            <Pressable
              onPress={() => {
                haptic.selection();
                setOpen(isOpen ? null : r.id);
              }}
              style={{ gap: 4 }}
            >
              <View style={kitStyles.row}>
                <Badge kind={STATUS_KIND[r.status] || 'muted'}>{STATUS_LABEL[r.status] || r.status}</Badge>
                <Text style={{ color: t.text, fontWeight: '700', flex: 1 }}>{dateTime(r.at)}</Text>
                <NativeIcon
                  sf={isOpen ? 'chevron.down' : 'chevron.right'}
                  fallback={isOpen ? 'chevron-down' : 'chevron-forward'}
                  size={14}
                  color={t.muted}
                />
              </View>
              <Text style={ops.muted}>
                {TRIGGER_LABEL[r.trigger] || r.trigger}
                {r.ms ? ' · ' + dur(r.ms) : ''}
                {r.cost ? ' · ' + usd(r.cost) : ''}
              </Text>
            </Pressable>
            {isOpen ? (r.text ? <Text selectable style={ops.pre}>{r.text}</Text> : <Text style={ops.muted}>(vazio)</Text>) : null}
          </Card>
        );
      })}
    </Sheet>
  );
}
