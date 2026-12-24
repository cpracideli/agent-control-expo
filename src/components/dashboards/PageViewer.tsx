// FullPreview com estado próprio de recarga e cópia do link público (quando houver).
import React, { useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { haptic } from '@/components/glass';
import { publicUrlOf, type PageItem } from '@/lib/dashboards/api';
import FullPreview from './FullPreview';

export default function PageViewer({ page, onClose }: { page: PageItem; onClose: () => void }) {
  const [rev, setRev] = useState(0);
  const url = publicUrlOf(page);
  return (
    <FullPreview
      page={page}
      rev={rev}
      onReload={() => setRev((n) => n + 1)}
      onData={() => {}}
      onClose={onClose}
      onCopy={url ? () => { Clipboard.setStringAsync(url).then(() => haptic.success()).catch(() => {}); } : undefined}
    />
  );
}
