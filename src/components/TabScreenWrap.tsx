import React, { createContext, useContext } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/constants/theme';
import { ScreenErrorBoundary } from '@/components/ErrorBoundary';

export const TabScreenContext = createContext(false);
export const useInTab = (): boolean => useContext(TabScreenContext);

export function TabScreenWrap({ children, name }: { children: React.ReactNode; name?: string }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <TabScreenContext.Provider value={true}>
      <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }}>
        <ScreenErrorBoundary name={name}>{children}</ScreenErrorBoundary>
      </View>
    </TabScreenContext.Provider>
  );
}
