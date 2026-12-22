import React from 'react';
import Screen from '@/screens/Chat';
import { ScreenErrorBoundary } from '@/components/ErrorBoundary';

export default function ChatTabRoute() {
  return (
    <ScreenErrorBoundary name="Chat">
      <Screen />
    </ScreenErrorBoundary>
  );
}
