// Logs: aba Container (logs do Coolify ao vivo) e aba Auditoria (eventos da ponte).
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { SegmentedControl } from '@/components/ui';
import { ToastHost } from '@/components/ops/kit';
import ContainerLogs from '@/components/logs/ContainerLogs';
import AuditTab from '@/components/logs/AuditTab';

const TABS: { value: 'container' | 'audit'; label: string }[] = [
  { value: 'container', label: 'Container' },
  { value: 'audit', label: 'Auditoria' },
];

export default function LogsScreen() {
  return (
    <ToastHost>
      <Inner />
    </ToastHost>
  );
}

function Inner() {
  const t = useTheme();
  const [tab, setTab] = useState<'container' | 'audit'>('container');
  return (
    <View style={[s.root, { backgroundColor: t.bg }]}>
      <View style={s.segWrap}>
        <SegmentedControl options={TABS} value={tab} onChange={setTab} />
      </View>
      {tab === 'container' ? <ContainerLogs /> : <AuditTab />}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  segWrap: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 },
});
