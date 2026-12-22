import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, ErrorBox, H1, Input, Muted } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { theme } from '@/constants/theme';

export default function Login() {
  const { login, loginWithGoogle, baseUrl } = useAuth();
  const [url, setUrl] = useState(baseUrl);
  const [pwd, setPwd] = useState('');
  const [err, setErr] = useState('');
  const [busyMode, setBusyMode] = useState<'google' | 'password' | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (baseUrl && !url) setUrl(baseUrl);
  }, [baseUrl, url]);

  const busy = busyMode !== null;
  const hasUrl = url.trim().length > 0;

  const submitGoogle = async () => {
    if (!hasUrl || busy) return;
    setBusyMode('google');
    setErr('');
    try {
      await loginWithGoogle(url);
    } catch (e: any) {
      setErr(e?.message || 'Falha no login com Google.');
    } finally {
      setBusyMode(null);
    }
  };

  const submitPassword = async () => {
    if (!hasUrl || !pwd || busy) return;
    setBusyMode('password');
    setErr('');
    try {
      await login(url, pwd);
    } catch (e: any) {
      setErr(e?.message || 'Falha no login.');
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={s.root}
    >
      <View style={s.wrap}>
        <H1>Agent Control</H1>
        <Muted>Conecte diretamente ao seu servidor bridge.</Muted>
        <Card>
          <Input
            value={url}
            onChangeText={setUrl}
            placeholder="https://seu-bridge.exemplo.com"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            editable={!busy}
          />
          <Button
            label="Entrar com Google"
            onPress={submitGoogle}
            busy={busyMode === 'google'}
            disabled={!hasUrl || busy}
          />

          <Pressable
            onPress={() => setShowPassword((v) => !v)}
            disabled={busy}
            style={s.altToggle}
          >
            <View style={s.divider} />
            <Text style={s.altLabel}>ou entrar com senha</Text>
            <Ionicons
              name={showPassword ? 'chevron-up' : 'chevron-down'}
              size={14}
              color={theme.muted}
            />
            <View style={s.divider} />
          </Pressable>

          {showPassword ? (
            <View style={{ gap: 8 }}>
              <Input
                value={pwd}
                onChangeText={setPwd}
                placeholder="Senha"
                secureTextEntry
                onSubmitEditing={submitPassword}
                editable={!busy}
              />
              <Button
                label="Entrar com senha"
                variant="ghost"
                onPress={submitPassword}
                busy={busyMode === 'password'}
                disabled={!hasUrl || !pwd || busy}
              />
            </View>
          ) : null}
        </Card>
        {!!err && <ErrorBox message={err} />}
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.bg, justifyContent: 'center', padding: 24 },
  wrap: { gap: 14 },
  altToggle: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  altLabel: { color: theme.muted, fontSize: 13 },
  divider: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: theme.border },
});
