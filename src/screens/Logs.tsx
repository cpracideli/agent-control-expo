// Logs: aba Container (logs do Coolify ao vivo) e aba Auditoria (eventos da ponte).
import React, { useState } from 'react';
import { View } from 'react-native';
import { theme } from '@/constants/theme';
import { Chip, ToastHost, kitStyles } from '@/components/ops/kit';
import ContainerLogs from '@/components/logs/ContainerLogs';
import AuditTab from '@/components/logs/AuditTab';

export default function LogsScreen() {
  const [tab, setTab] = useState<'container' | 'audit'>('container');
  return (
    <ToastHost>
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <View style={[kitStyles.wrap, { padding: 14, paddingBottom: 0 }]}>
          <Chip label="Container" icon="terminal-outline" on={tab === 'container'} onPress={() => setTab('container')} />
          <Chip label="Auditoria" icon="shield-checkmark-outline" on={tab === 'audit'} onPress={() => setTab('audit')} />
        </View>
        {tab === 'container' ? <ContainerLogs /> : <AuditTab />}
      </View>
    </ToastHost>
  );
}
