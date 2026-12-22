// Anotar imagem: arraste para destacar uma área, escreva a instrução e envie para uma conversa web.
// O web desenha num <canvas>; aqui a composição (imagem + retângulo vermelho → PNG) é feita num WebView invisível,
// a partir da imagem baixada localmente (data URL, sem problema de CORS/canvas "tainted").
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { useTheme } from '@/constants/theme';
import { authHeaders } from '@/lib/api';
import { artifactFileUrl, artifactsApi, downloadArtifact, type Artifact } from '@/lib/artifacts/api';
import { useNavigateScreen } from '@/lib/ops/nav';
import { useLoad } from '@/lib/ops/util';
import { Label, MenuRow, Sheet, SmallBtn, kitStyles, useOpsStyles, useToast } from '@/components/ops/kit';

type Rect = { x: number; y: number; w: number; h: number };

const composeHtml = (dataUrl: string, rect: Rect | null) => `<!doctype html><html><body style="margin:0"><script>
(function(){
  var R=${JSON.stringify(rect)};
  var img=new Image();
  img.onload=function(){
    try{
      var c=document.createElement('canvas');c.width=img.naturalWidth||1024;c.height=img.naturalHeight||768;
      var x=c.getContext('2d');x.drawImage(img,0,0,c.width,c.height);
      if(R&&R.w>0.01&&R.h>0.01){
        x.strokeStyle='#ff375f';x.lineWidth=Math.max(4,Math.round(c.width/220));
        x.strokeRect(R.x*c.width,R.y*c.height,R.w*c.width,R.h*c.height);
        x.fillStyle='rgba(255,55,95,0.14)';x.fillRect(R.x*c.width,R.y*c.height,R.w*c.width,R.h*c.height);
      }
      window.ReactNativeWebView.postMessage(JSON.stringify({ok:true,b64:(c.toDataURL('image/png').split(',')[1]||'')}));
    }catch(e){window.ReactNativeWebView.postMessage(JSON.stringify({ok:false,error:String(e&&e.message||e)}));}
  };
  img.onerror=function(){window.ReactNativeWebView.postMessage(JSON.stringify({ok:false,error:'Falha ao carregar a imagem'}));};
  img.src=${JSON.stringify(dataUrl)};
})();
</script></body></html>`;

export default function AnnotateSheet({ item, onClose }: { item: Artifact; onClose: () => void }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const navigateScreen = useNavigateScreen();
  const chats = useLoad(() => artifactsApi.chats(), []);
  const webChats = (Array.isArray(chats.data) ? chats.data : []).filter((c: any) => c.kind === 'web' && !c.archived);
  const [chatId, setChatId] = useState(item.chatId?.startsWith('web:') ? item.chatId : '');
  const [pickOpen, setPickOpen] = useState(false);
  const [note, setNote] = useState('');
  const [rect, setRect] = useState<Rect | null>(null);
  const [ratio, setRatio] = useState(4 / 3);
  const [busy, setBusy] = useState(false);
  const [composeDoc, setComposeDoc] = useState('');
  const box = useRef({ w: 1, h: 1 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const pending = useRef<{ resolve: (b64: string) => void; reject: (e: Error) => void } | null>(null);
  const composeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (composeTimerRef.current) clearTimeout(composeTimerRef.current);
      if (pending.current) {
        pending.current.reject(new Error('Cancelado'));
        pending.current = null;
      }
    },
    [],
  );

  const targetId = chatId || webChats[0]?.id || '';
  const target = webChats.find((c: any) => c.id === targetId);
  const rel = (lx: number, ly: number) => ({ x: Math.max(0, Math.min(1, lx / box.current.w)), y: Math.max(0, Math.min(1, ly / box.current.h)) });

  const compose = async (): Promise<string> => {
    const f = await downloadArtifact(item);
    const b64 = await f.base64();
    const mime = item.type && item.type.startsWith('image/') ? item.type : 'image/png';
    return new Promise((resolve, reject) => {
      pending.current = { resolve, reject };
      setComposeDoc(composeHtml(`data:${mime};base64,${b64}`, rect));
      if (composeTimerRef.current) clearTimeout(composeTimerRef.current);
      composeTimerRef.current = setTimeout(() => {
        composeTimerRef.current = null;
        if (pending.current) {
          pending.current.reject(new Error('Tempo esgotado ao gerar a imagem anotada'));
          pending.current = null;
          setComposeDoc('');
        }
      }, 30000);
    });
  };
  const onComposed = (e: WebViewMessageEvent) => {
    if (composeTimerRef.current) {
      clearTimeout(composeTimerRef.current);
      composeTimerRef.current = null;
    }
    const p = pending.current;
    pending.current = null;
    setComposeDoc('');
    if (!p) return;
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m.ok && m.b64) p.resolve(m.b64); else p.reject(new Error(m.error || 'Falha ao gerar a imagem anotada'));
    } catch (er: any) { p.reject(er); }
  };
  const onComposeError = () => {
    if (composeTimerRef.current) {
      clearTimeout(composeTimerRef.current);
      composeTimerRef.current = null;
    }
    const p = pending.current;
    pending.current = null;
    setComposeDoc('');
    p?.reject(new Error('Falha no compositor da imagem anotada'));
  };

  const submit = async () => {
    if (!targetId) return toast('Crie uma conversa web primeiro', 'err');
    if (!note.trim()) return toast('Escreva o comentário / instrução', 'err');
    setBusy(true);
    try {
      const b64 = await compose();
      const msg = `[Anotação no artefato "${item.origName}"]\n${note.trim() || 'Veja a área destacada em vermelho.'}`;
      await artifactsApi.send(targetId, msg, [{ name: 'anotado-' + item.origName.replace(/\.[^.]+$/, '') + '.png', type: 'image/png', data: b64 }]);
      toast('Anotação enviada ao chat');
      onClose();
      navigateScreen('chat', { chat: targetId.slice(4) });
    } catch (e: any) {
      toast(e?.message || 'Erro', 'err');
    } finally { setBusy(false); }
  };

  return (
    <Sheet visible full disableBodySwipe title={'Anotar: ' + item.origName} onClose={onClose}>
      <Text style={ops.muted}>Arraste sobre a imagem para destacar a área.</Text>
      <View
        style={{ width: '100%', aspectRatio: ratio, borderRadius: 16, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: t.border, backgroundColor: '#000000' }}
        onLayout={(e) => { box.current = { w: e.nativeEvent.layout.width || 1, h: e.nativeEvent.layout.height || 1 }; }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => { const p = rel(e.nativeEvent.locationX, e.nativeEvent.locationY); drag.current = p; setRect({ x: p.x, y: p.y, w: 0, h: 0 }); }}
        onResponderMove={(e) => {
          const d = drag.current; if (!d) return;
          const p = rel(e.nativeEvent.locationX, e.nativeEvent.locationY);
          setRect({ x: Math.min(d.x, p.x), y: Math.min(d.y, p.y), w: Math.abs(p.x - d.x), h: Math.abs(p.y - d.y) });
        }}
        onResponderRelease={() => { drag.current = null; }}>
        <View pointerEvents="none" style={{ flex: 1 }}>
          <Image source={{ uri: artifactFileUrl(item.name), headers: authHeaders() }} style={{ flex: 1 }} contentFit="contain"
            onLoad={(e) => { const { width, height } = e.source; if (width && height) setRatio(width / height); }} />
          {rect && rect.w > 0.005 ? (
            <View style={{ position: 'absolute', left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%`, borderWidth: 2, borderColor: '#ff375f', backgroundColor: 'rgba(255,55,95,0.16)' }} />
          ) : null}
        </View>
      </View>
      {rect && rect.w > 0.005 ? <SmallBtn icon="close-circle-outline" sf="xmark.circle" label="Limpar destaque" onPress={() => setRect(null)} /> : null}

      <Label>Enviar para conversa</Label>
      <MenuRow
        icon="chatbubbles-outline"
        label={target?.title || (chats.loading ? 'Carregando…' : 'Nenhuma conversa web')}
        sub={pickOpen ? 'Toque para recolher' : 'Toque para trocar'}
        onPress={webChats.length ? () => setPickOpen((o) => !o) : undefined}
      />
      {pickOpen && webChats.length ? (
        <View style={[s.pickerCard, { backgroundColor: t.card, borderColor: t.border }]}>
          <ScrollView nestedScrollEnabled style={{ maxHeight: 220 }} contentContainerStyle={{ gap: 6, padding: 8 }}>
            {webChats.map((c: any) => (
              <MenuRow
                key={c.id}
                label={c.title || c.id}
                on={c.id === targetId}
                onPress={() => {
                  setChatId(c.id);
                  setPickOpen(false);
                }}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}
      <Label>Comentário / instrução</Label>
      <TextInput style={[ops.input, { minHeight: 76, textAlignVertical: 'top' }]} multiline value={note} onChangeText={setNote}
        placeholder="O que ajustar ou analisar nesta área?" placeholderTextColor={t.muted} />
      <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn variant="primary" icon="send" sf="paperplane.fill" label="Enviar anotação" busy={busy} disabled={!webChats.length} onPress={submit} />
      </View>

      {composeDoc ? (
        <View style={{ width: 1, height: 1, opacity: 0, position: 'absolute' }} pointerEvents="none">
          <WebView
            source={{ html: composeDoc }}
            originWhitelist={['*']}
            javaScriptEnabled
            onMessage={onComposed}
            onError={onComposeError}
            style={{ width: 1, height: 1 }}
          />
        </View>
      ) : null}
    </Sheet>
  );
}

const s = StyleSheet.create({
  pickerCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
});
