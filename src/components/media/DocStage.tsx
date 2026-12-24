// PDF e Office (Quick Look embutido do WebKit, no iOS), HTML enviado na conversa (isolado, sem sessão)
// e páginas web do painel.
import React, { useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { canonicalUrl, extOf, isFileUrl, mediaKind, sourceFor, type MediaItem, type MediaKind } from '@/lib/media/kinds';
import { useLocalFile } from '@/lib/media/local';
import { Busy, Notice, type Action } from './common';

export default function DocStage({ item, kind, errorActions }: { item: MediaItem; kind: MediaKind; errorActions: Action[] }) {
  if (Platform.OS === 'web') return <Notice sf="doc" icon="document-outline" title={item.name} text="Prévia disponível no aparelho." actions={errorActions} />;
  if (kind === 'html') return isFileUrl(item.url) ? <LocalHtml item={item} errorActions={errorActions} /> : <RemoteHtml item={item} errorActions={errorActions} />;
  if (Platform.OS !== 'ios') return <Notice sf="doc" icon="document-outline" title={item.name} text="Este formato abre no app do sistema." actions={errorActions} />;
  return <LocalDoc item={item} errorActions={errorActions} />;
}

const failed = (text: string, retry: () => void, actions: Action[]) => (
  <Notice sf="exclamationmark.circle" icon="alert-circle-outline" text={text} actions={[{ label: 'Tentar de novo', icon: 'refresh', sf: 'arrow.clockwise', onPress: retry }, ...actions]} />
);

const external = (url: string) => {
  if (/^(https?|mailto|tel):/i.test(url)) Linking.openURL(url).catch(() => {});
};

function LocalDoc({ item, errorActions }: { item: MediaItem; errorActions: Action[] }) {
  // Sem a extensão o WebKit não reconhece o PDF local.
  const name = mediaKind(item.name, item.type) === 'pdf' && extOf(item.name) !== 'pdf' ? item.name + '.pdf' : item.name;
  const dl = useLocalFile(canonicalUrl(item.url), name);
  const [broken, setBroken] = useState(false);
  if (dl.error) return failed(dl.error, dl.retry, []);
  if (broken) return <Notice sf="doc" icon="document-outline" title={item.name} text="Sem prévia para este arquivo." actions={errorActions} />;
  if (!dl.file) return <Busy label="Baixando…" />;
  const uri = dl.file.uri;
  return (
    <WebView
      source={{ uri }}
      originWhitelist={['*']}
      allowFileAccess
      allowingReadAccessToURL={uri}
      javaScriptEnabled={false}
      startInLoadingState
      style={{ flex: 1, backgroundColor: '#ffffff' }}
      onError={() => setBroken(true)}
      onShouldStartLoadWithRequest={(r) => {
        if (r.url.startsWith('file:') || r.url === 'about:blank' || r.url.startsWith('x-apple')) return true;
        external(r.url);
        return false;
      }}
    />
  );
}

// HTML de arquivo roda em about:blank: não herda a origem nem a sessão do painel.
function LocalHtml({ item, errorActions }: { item: MediaItem; errorActions: Action[] }) {
  const dl = useLocalFile(canonicalUrl(item.url), item.name);
  const [html, setHtml] = useState<{ uri: string; text: string }>({ uri: '', text: '' });
  const file = dl.file;
  useEffect(() => {
    if (!file) return;
    let alive = true;
    void file.text().then((text) => alive && setHtml({ uri: file.uri, text }));
    return () => {
      alive = false;
    };
  }, [file]);
  if (dl.error) return failed(dl.error, dl.retry, errorActions);
  if (!file || html.uri !== file.uri) return <Busy label="Abrindo…" />;
  return (
    <WebView
      source={{ html: html.text, baseUrl: 'about:blank' }}
      originWhitelist={['*']}
      setSupportMultipleWindows={false}
      style={{ flex: 1, backgroundColor: '#ffffff' }}
      onShouldStartLoadWithRequest={(r) => {
        if (r.url === 'about:blank' || r.url.startsWith('about:blank#') || (r as any).isTopFrame === false) return true;
        external(r.url);
        return false;
      }}
    />
  );
}

function RemoteHtml({ item, errorActions }: { item: MediaItem; errorActions: Action[] }) {
  const [error, setError] = useState('');
  const [nonce, setNonce] = useState(0);
  const prefix = item.url.split('?')[0];
  if (error) return <View style={{ flex: 1 }}>{failed(error, () => { setError(''); setNonce((n) => n + 1); }, errorActions)}</View>;
  return (
    <WebView
      key={nonce}
      source={sourceFor(item.url)}
      originWhitelist={['*']}
      style={{ flex: 1, backgroundColor: '#ffffff' }}
      startInLoadingState
      domStorageEnabled
      setSupportMultipleWindows={false}
      onError={(e) => setError(e.nativeEvent.description || 'Falha ao carregar.')}
      onHttpError={(e) => {
        if (e.nativeEvent.url?.startsWith(prefix)) setError(e.nativeEvent.statusCode === 401 ? 'Sessão expirada. Entre de novo.' : `Indisponível (HTTP ${e.nativeEvent.statusCode}).`);
      }}
      onShouldStartLoadWithRequest={(r) => {
        if (r.url.startsWith(prefix) || r.url === 'about:blank' || r.url.startsWith('data:') || r.url.startsWith('blob:') || (r as any).isTopFrame === false) return true;
        external(r.url);
        return false;
      }}
    />
  );
}
