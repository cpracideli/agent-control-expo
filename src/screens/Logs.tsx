// Logs: aba Container (logs do Coolify ao vivo) e aba Auditoria (eventos da ponte).
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { Card, SegmentedControl } from '@/components/ui';
import { Empty, SmallBtn, ToastHost } from '@/components/ops/kit';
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
  const { coolify } = useAuth();
  const [tab, setTab] = useState<'container' | 'audit'>(() => (coolify ? 'container' : 'audit'));
  return (
    <View style={[s.root, { backgroundColor: t.bg }]}>
      <View style={s.segWrap}>
        <SegmentedControl options={TABS} value={tab} onChange={setTab} />
      </View>
      {tab === 'container' ? (
        coolify ? (
          <ContainerLogs />
        ) : (
          <View style={s.emptyWrap}>
            <Card>
              <Empty
                icon="server-outline"
                tone="muted"
                title="Logs do container indisponíveis"
                text="A integração com o Coolify não está configurada neste servidor. Consulte os eventos da ponte na aba Auditoria."
              >
                <SmallBtn variant="primary" icon="shield-checkmark" label="Abrir Auditoria" onPress={() => setTab('audit')} />
              </Empty>
            </Card>
          </View>
        )
      ) : (
        <AuditTab />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  segWrap: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 },
  emptyWrap: { padding: 16 },
});
