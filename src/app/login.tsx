import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Button, ErrorBox, GlassPill, Input } from '@/components/ui';
import { GlassSurface, NativeIcon, haptic } from '@/components/glass';
import { useAuth } from '@/lib/auth';
import { useTheme, type ThemeMode } from '@/constants/theme';

function GoogleMark() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path
        fill="#4285F4"
        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.7-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"
      />
      <Path
        fill="#34A853"
        d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24z"
      />
      <Path
        fill="#FBBC05"
        d="M5.2 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.2C.4 8.2 0 10.1 0 12s.4 3.8 1.2 5.4l4-3.1z"
      />
      <Path
        fill="#EA4335"
        d="M12 4.7c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.6l4 3.1c1-2.9 3.7-5 6.8-5z"
      />
    </Svg>
  );
}

const MODE_ORDER: ThemeMode[] = ['system', 'light', 'dark'];
const MODE_META: Record<ThemeMode, { label: string; sf: 'circle.lefthalf.filled' | 'sun.max.fill' | 'moon.fill'; fallback: 'contrast-outline' | 'sunny-outline' | 'moon-outline' }> = {
  system: { label: 'Sistema', sf: 'circle.lefthalf.filled', fallback: 'contrast-outline' },
  light: { label: 'Claro', sf: 'sun.max.fill', fallback: 'sunny-outline' },
  dark: { label: 'Escuro', sf: 'moon.fill', fallback: 'moon-outline' },
};

export default function Login() {
  const { login, loginWithGoogle, baseUrl } = useAuth();
  const t = useTheme();
  const insets = useSafeAreaInsets();

  const [url, setUrl] = useState(baseUrl);
  const [pwd, setPwd] = useState('');
  const [err, setErr] = useState('');
  const [busyMode, setBusyMode] = useState<'google' | 'password' | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const didInitUrl = useRef(Boolean(baseUrl));
  useEffect(() => {
    if (didInitUrl.current || !baseUrl) return;
    didInitUrl.current = true;
    setUrl(baseUrl);
  }, [baseUrl]);

  const busy = busyMode !== null;
  const hasUrl = url.trim().length > 0;

  const cycleTheme = () => {
    const next = MODE_ORDER[(MODE_ORDER.indexOf(t.mode) + 1) % MODE_ORDER.length];
    t.setMode(next);
  };

  const submitGoogle = async () => {
    if (!hasUrl || busy) return;
    haptic.light();
    setBusyMode('google');
    setErr('');
    try {
      await loginWithGoogle(url);
      haptic.success();
    } catch (e: any) {
      haptic.error();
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
      haptic.success();
    } catch (e: any) {
      haptic.error();
      setErr(e?.message || 'Falha no login.');
    } finally {
      setBusyMode(null);
    }
  };

  const modeInfo = MODE_META[t.mode];
  const webBloom =
    Platform.OS === 'web' ? ({ filter: 'blur(72px)' } as any) : undefined;

  return (
    <View style={[s.root, { backgroundColor: t.bg }]}>
      {/* Apple bloom sutil no fundo */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View
          style={[
            s.bloomTop,
            {
              backgroundColor: t.accent,
              opacity: t.isDark ? 0.22 : 0.16,
            },
            webBloom,
          ]}
        />
        <View
          style={[
            s.bloomBottom,
            {
              backgroundColor: t.ok,
              opacity: t.isDark ? 0.14 : 0.12,
            },
            webBloom,
          ]}
        />
      </View>

      {/* Alternador discreto de tema no canto superior direito */}
      <View style={[s.topBar, { top: Math.max(insets.top, 16) + 8 }]}>
        <GlassPill
          label={modeInfo.label}
          icon={{ sf: modeInfo.sf, fallback: modeInfo.fallback, color: t.accent }}
          onPress={cycleTheme}
          style={s.themePill}
        />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={s.flex}
      >
        <ScrollView
          contentContainerStyle={[
            s.scrollContent,
            {
              paddingTop: Math.max(insets.top, 24) + 56,
              paddingBottom: Math.max(insets.bottom, 24) + 16,
            },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={s.wrap}>
            <GlassSurface isInteractive style={s.loginCard}>
              <View style={s.head}>
                <View style={[s.appIcon, { backgroundColor: t.accent }]}>
                  <NativeIcon
                    sf="cube.transparent.fill"
                    fallback="cube-outline"
                    size={32}
                    color="#ffffff"
                    weight="medium"
                  />
                </View>
                <Text style={[s.title, { color: t.text }]}>Agent Control</Text>
                <Text style={[s.subtitle, { color: t.muted }]}>
                  Conecte diretamente ao seu servidor bridge.
                </Text>
              </View>

              <View style={s.field}>
                <Text style={[s.fieldLabel, { color: t.muted }]}>URL do bridge</Text>
                <Input
                  value={url}
                  onChangeText={setUrl}
                  placeholder="https://seu-bridge.exemplo.com"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  editable={!busy}
                />
              </View>

              <Pressable
                onPress={submitGoogle}
                disabled={!hasUrl || busy}
                style={({ pressed }) => [
                  s.googleBtn,
                  {
                    opacity: !hasUrl || busy ? 0.5 : pressed ? 0.85 : 1,
                    transform: [{ scale: pressed ? 0.98 : 1 }],
                  },
                ]}
              >
                {busyMode === 'google' ? (
                  <ActivityIndicator color="#1f1f1f" />
                ) : (
                  <>
                    <GoogleMark />
                    <Text style={s.googleBtnText}>Entrar com Google</Text>
                  </>
                )}
              </Pressable>

              <Pressable
                onPress={() => {
                  haptic.selection();
                  setShowPassword((v) => !v);
                }}
                disabled={busy}
                style={({ pressed }) => [s.altToggle, { opacity: pressed ? 0.65 : 1 }]}
              >
                <View style={[s.divider, { backgroundColor: t.sep }]} />
                <Text style={[s.altLabel, { color: t.accent }]}>ou entrar com senha</Text>
                <NativeIcon
                  sf={showPassword ? 'chevron.up' : 'chevron.down'}
                  fallback={showPassword ? 'chevron-up' : 'chevron-down'}
                  size={12}
                  color={t.accent}
                  weight="semibold"
                />
                <View style={[s.divider, { backgroundColor: t.sep }]} />
              </Pressable>

              {showPassword ? (
                <View style={s.pwdBox}>
                  <Input
                    value={pwd}
                    onChangeText={setPwd}
                    placeholder="Senha do painel"
                    secureTextEntry
                    onSubmitEditing={submitPassword}
                    editable={!busy}
                  />
                  <Button
                    label="Entrar com senha"
                    variant="primary"
                    onPress={submitPassword}
                    busy={busyMode === 'password'}
                    disabled={!hasUrl || !pwd || busy}
                  />
                </View>
              ) : null}

              <View style={[s.secureNote, { backgroundColor: t.sunken }]}>
                <NativeIcon
                  sf="lock.shield.fill"
                  fallback="shield-checkmark-outline"
                  size={16}
                  color={t.ok}
                  weight="semibold"
                />
                <Text style={[s.secureText, { color: t.muted }]}>
                  Sessão protegida no Keychain via SecureStore.
                </Text>
              </View>
            </GlassSurface>

            {!!err && <ErrorBox message={err} />}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  flex: {
    flex: 1,
  },
  bloomTop: {
    position: 'absolute',
    width: 320,
    height: 320,
    borderRadius: 160,
    top: -90,
    alignSelf: 'center',
  },
  bloomBottom: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130,
    bottom: -60,
    right: -70,
  },
  topBar: {
    position: 'absolute',
    right: 16,
    zIndex: 10,
  },
  themePill: {
    minHeight: 34,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  wrap: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    gap: 14,
  },
  loginCard: {
    borderRadius: 30,
    paddingHorizontal: 22,
    paddingTop: 28,
    paddingBottom: 22,
    gap: 13,
  },
  head: {
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  appIcon: {
    width: 64,
    height: 64,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
    shadowColor: '#007aff',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.38,
    shadowRadius: 18,
    elevation: 6,
  },
  title: {
    fontSize: 25,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  field: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    paddingLeft: 6,
  },
  googleBtn: {
    height: 48,
    borderRadius: 999,
    backgroundColor: '#ffffff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.12)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 3,
  },
  googleBtnText: {
    color: '#1f1f1f',
    fontSize: 15.5,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  altToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  altLabel: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  divider: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  pwdBox: {
    gap: 10,
  },
  secureNote: {
    marginTop: 2,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  secureText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
  },
});
