import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { theme } from '@/constants/theme';
import { schedApi } from '@/lib/bots/api';
import { STATUS_KIND, STATUS_LABEL, TRIGGER_LABEL } from '@/lib/bots/cron';
import { dateTime, dur, useLoad, usd } from '@/lib/ops/util';
import { Badge, ErrorLine, Sheet, kitStyles } from '@/components/ops/kit';

export default function RunsSheet({ sch, onClose }: { sch: any; onClose: () => void }) {
  const runs = useLoad(() => schedApi.runs(sch.id), [sch.id], 5000);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Sheet visible full title={`Execuções de #${sch.id} · ${sch.description || ''}`} onClose={onClose}>
      <ErrorLine error={runs.error} onRetry={() => runs.reload()} />
      {runs.data && !runs.data.length ? <Text style={kitStyles.muted}>Nenhuma execução registrada ainda.</Text> : null}
      {(runs.data || []).map((r) => (
        <View key={r.id} style={{ borderRadius: 12, backgroundColor: theme.cardAlt, padding: 10, gap: 6 }}>
          <Pressable onPress={() => setOpen(open === r.id ? null : r.id)} style={{ gap: 4 }}>
            <View style={kitStyles.row}>
              <Badge kind={STATUS_KIND[r.status] || 'muted'}>{STATUS_LABEL[r.status] || r.status}</Badge>
              <Text style={{ color: theme.text, fontWeight: '700', flex: 1 }}>{dateTime(r.at)}</Text>
            </View>
            <Text style={kitStyles.muted}>{TRIGGER_LABEL[r.trigger] || r.trigger}{r.ms ? ' · ' + dur(r.ms) : ''}{r.cost ? ' · ' + usd(r.cost) : ''}</Text>
          </Pressable>
          {open === r.id ? (r.text ? <Text selectable style={kitStyles.pre}>{r.text}</Text> : <Text style={kitStyles.muted}>(vazio)</Text>) : null}
        </View>
      ))}
    </Sheet>
  );
}
