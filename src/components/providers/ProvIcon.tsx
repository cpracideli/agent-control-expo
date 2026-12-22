import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import { theme } from '@/constants/theme';
import { PROV_PATHS, hasProvIcon } from '@/lib/providers/icons';

export { hasProvIcon };

export default function ProvIcon({ id, size = 16 }: { id?: string; size?: number }) {
  const p = id || 'claude';
  if (p === 'antigravity') return <Ionicons name="planet-outline" size={size} color="#a78bfa" />;
  const def = PROV_PATHS[p];
  if (!def) return <Ionicons name="sparkles-outline" size={size} color={theme.muted} />;
  const fill = def.fill === 'currentColor' ? theme.text : def.fill;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={def.d} fill={fill} fillRule={def.evenodd ? 'evenodd' : 'nonzero'} />
    </Svg>
  );
}
