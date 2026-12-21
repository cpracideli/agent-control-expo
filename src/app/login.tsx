import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { Button, Card, ErrorBox, H1, Input, Muted } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { theme } from '@/constants/theme';

export default function Login() {
  const { login, baseUrl } = useAuth();
  const [url, setUrl] = useState(baseUrl);
  const [pwd, setPwd] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setErr('');
    try { await login(url, pwd); } catch (e: any) { setErr(e.message || 'Falha no login'); } finally { setBusy(false); }
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: theme.bg, justifyContent: 'center', padding: 24 }}>
      <View style={{ gap: 14 }}>
        <H1>Agent Control</H1>
        <Muted>Conecte ao seu servidor Agent Control.</Muted>
        <Card>
          <Input value={url} onChangeText={setUrl} placeholder="https://seu-painel.exemplo.com" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
          <Input value={pwd} onChangeText={setPwd} placeholder="Senha" secureTextEntry onSubmitEditing={submit} />
          <Button label="Entrar" onPress={submit} busy={busy} disabled={!url || !pwd} />
        </Card>
        {!!err && <ErrorBox message={err} />}
      </View>
    </KeyboardAvoidingView>
  );
}
