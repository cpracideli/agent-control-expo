// ErrorBoundary reutilizável por tela e raiz: impede que um erro em runtime derrube o app inteiro.
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/constants/theme';
import { NativeIcon } from '@/components/glass';

type Props = {
  children: React.ReactNode;
  name?: string;
  onBack?: () => void;
};

type State = {
  error: Error | null;
};

function ErrorFallback({
  error,
  name,
  onRetry,
  onBack,
}: {
  error: Error;
  name?: string;
  onRetry: () => void;
  onBack?: () => void;
}) {
  const t = useTheme();
  const detail = String(error?.message || 'Erro inesperado').slice(0, 240);

  return (
    <View style={[s.wrap, { backgroundColor: t.bg }]}>
      <View style={[s.card, { backgroundColor: t.card, borderColor: t.border }]}>
        <View style={[s.iconBox, { backgroundColor: t.danger + '1f' }]}>
          <NativeIcon sf="exclamationmark.triangle.fill" fallback="warning-outline" size={26} color={t.danger} />
        </View>
        <Text style={[s.title, { color: t.text }]}>
          {name ? `Erro ao abrir ${name}` : 'Algo deu errado nesta tela'}
        </Text>
        <Text style={[s.sub, { color: t.muted }]} numberOfLines={4}>
          {detail}
        </Text>
        <View style={s.actions}>
          <Pressable
            onPress={onRetry}
            style={({ pressed }) => [
              s.btn,
              { backgroundColor: t.accent, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <Text style={[s.btnText, { color: t.accentText }]}>Tentar novamente</Text>
          </Pressable>
          {onBack ? (
            <Pressable
              onPress={onBack}
              style={({ pressed }) => [
                s.btn,
                { backgroundColor: t.sunken, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <Text style={[s.btnText, { color: t.text }]}>Voltar</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export class ScreenErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error: error instanceof Error ? error : new Error(String(error || 'Erro desconhecido')) };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ScreenErrorBoundary]', this.props.name || 'screen', error, info?.componentStack);
  }

  handleRetry = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      return (
        <ErrorFallback
          error={this.state.error}
          name={this.props.name}
          onRetry={this.handleRetry}
          onBack={this.props.onBack}
        />
      );
    }
    return this.props.children;
  }
}

const s = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 22,
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  sub: {
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    marginTop: 8,
  },
  btn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  btnText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
