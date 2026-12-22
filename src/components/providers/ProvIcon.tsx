import React from 'react';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '@/constants/theme';
import { NativeIcon } from '@/components/glass';
import { PROV_PATHS, hasProvIcon } from '@/lib/providers/icons';

export { hasProvIcon };

export default function ProvIcon({ id, size = 16 }: { id?: string; size?: number }) {
  const t = useTheme();
  const p = id || 'claude';
  if (p === 'antigravity') {
    return <NativeIcon sf="globe.americas.fill" fallback="planet-outline" size={size} color={t.purple} />;
  }
  const def = PROV_PATHS[p];
  if (!def) {
    return <NativeIcon sf="sparkles" fallback="sparkles-outline" size={size} color={t.muted} />;
  }
  const fill = def.fill === 'currentColor' ? t.text : def.fill;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={def.d} fill={fill} fillRule={def.evenodd ? 'evenodd' : 'nonzero'} />
    </Svg>
  );
}
