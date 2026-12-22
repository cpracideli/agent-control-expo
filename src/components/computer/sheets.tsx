// Folhas/modais do Computador: anotar tela, ensinar tarefa, linha do tempo, Local Bridge, mais ações e visualizador de imagem.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { Directory, File as FsFile, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '@/constants/theme';
import { authHeaders } from '@/lib/api';
import { hashToRoute } from '@/lib/ops/nav';
import { ago, dateTime, useAction, useLoad } from '@/lib/ops/util';
import { Badge, Chip, Empty, ErrorLine, IconBtn, Label, MenuRow, Sheet, SmallBtn, confirmAsk, kitStyles, mono, useToast } from '@/components/ops/kit';
import { T, computerApi, computerUrls, type Frame, type LocalDevice } from '@/lib/computer/api';

// ---------- download autenticado ----------
async function downloadToCache(url: string, name: string) {
  const dir = new Directory(Paths.cache, 'computer');
  try { dir.create({ idempotent: true, intermediates: true }); } catch {}
  const dest = new FsFile(dir, Date.now() + '-' + name.replace(/[^\w.\-]+/g, '_'));
  return FsFile.downloadFileAsync(url, dest, { headers: authHeaders(), idempotent: true });
}
async function shareRemote(url: string, name: string, mimeType?: string) {
  const f = await downloadToCache(url, name);
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri, { dialogTitle: name, mimeType });
}

// ---------- visualizador de imagem (print / frame) ----------
export function ImageViewer({ uri, title, onClose }: { uri: string; title: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const share = async () => {
    setBusy(true); setErr('');
    try { await shareRemote(uri, (title || 'tela').slice(0, 40) + '.png', 'image/png'); } catch (e: any) { setErr(e?.message || 'Falha ao baixar'); }
    setBusy(false);
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.95)' }}>
        <View style={[kitStyles.row, { paddingTop: insets.top + 8, paddingHorizontal: 12 }]}>
          <Text style={{ color: '#fff', flex: 1, fontWeight: '700' }} numberOfLines={1}>{title}</Text>
          {busy ? <ActivityIndicator color="#fff" /> : <IconBtn icon="share-outline" label="Compartilhar" color="#fff" onPress={share} />}
          <IconBtn icon="close" label="Fechar" color="#fff" onPress={onClose} />
        </View>
        {err ? <View style={{ padding: 12 }}><ErrorLine error={err} /></View> : null}
        <Pressable style={{ flex: 1, justifyContent: 'center' }} onPress={onClose}>
          <Image source={{ uri, headers: authHeaders() }} style={{ width: '100%', height: '85%' }} contentFit="contain" onLoadEnd={() => setLoading(false)} cachePolicy="none" />
          {loading ? <ActivityIndicator style={StyleSheet.absoluteFill} color="#fff" /> : null}
        </Pressable>
      </View>
    </Modal>
  );
}

// ---------- anotar tela e enviar ao chat ----------
const annotateHtml = (b64: string) => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>html,body{margin:0;padding:0;background:#0b1020;overflow:hidden}#w{position:relative;touch-action:none;user-select:none;-webkit-user-select:none}img{width:100%;display:block;-webkit-user-drag:none}#r{position:absolute;border:2px solid #ff375f;background:rgba(255,55,95,.16);display:none;pointer-events:none}</style></head>
<body><div id="w"><img id="i" src="data:image/png;base64,${b64}"><div id="r"></div></div><script>
var w=document.getElementById('w'),img=document.getElementById('i'),r=document.getElementById('r'),drag=null,rect=null;
function post(o){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(o));}
img.onload=function(){post({type:'size',w:img.naturalWidth,h:img.naturalHeight});};
function rel(e){var b=w.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-b.left)/b.width)),y:Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))};}
function draw(){if(!rect||rect.w<=0.005){r.style.display='none';return;}r.style.display='block';r.style.left=rect.x*100+'%';r.style.top=rect.y*100+'%';r.style.width=rect.w*100+'%';r.style.height=rect.h*100+'%';}
w.addEventListener('pointerdown',function(e){e.preventDefault();try{w.setPointerCapture(e.pointerId);}catch(x){}var p=rel(e);drag=p;rect={x:p.x,y:p.y,w:0,h:0};draw();});
w.addEventListener('pointermove',function(e){if(!drag)return;e.preventDefault();var p=rel(e);rect={x:Math.min(drag.x,p.x),y:Math.min(drag.y,p.y),w:Math.abs(p.x-drag.x),h:Math.abs(p.y-drag.y)};draw();});
function up(){if(!drag)return;drag=null;post({type:'rect',has:!!(rect&&rect.w>0.01&&rect.h>0.01)});}
w.addEventListener('pointerup',up);w.addEventListener('pointercancel',up);
window.__clear=function(){rect=null;draw();post({type:'rect',has:false});};
window.__export=function(){try{var c=document.createElement('canvas');c.width=img.naturalWidth||1280;c.height=img.naturalHeight||800;var x=c.getContext('2d');x.drawImage(img,0,0,c.width,c.height);
if(rect&&rect.w>0.01&&rect.h>0.01){x.strokeStyle='#ff375f';x.lineWidth=Math.max(4,Math.round(c.width/250));x.strokeRect(rect.x*c.width,rect.y*c.height,rect.w*c.width,rect.h*c.height);x.fillStyle='rgba(255,55,95,0.14)';x.fillRect(rect.x*c.width,rect.y*c.height,rect.w*c.width,rect.h*c.height);}
post({type:'export',data:(c.toDataURL('image/png').split(',')[1]||'')});}catch(err){post({type:'export',error:String(err&&err.message||err)});}};
</script></body></html>`;

export function AnnotateModal({ currentUrl, onClose }: { currentUrl?: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const chats = useLoad(() => computerApi.chats(), []);
  const webChats = useMemo(() => (chats.data || []).filter((c: any) => c.kind === 'web' && !c.archived), [chats.data]);
  const [chatId, setChatId] = useState('');
  const [note, setNote] = useState('');
  const [b64, setB64] = useState('');
  const [loadErr, setLoadErr] = useState('');
  const [ratio, setRatio] = useState(800 / 1280);
  const [hasRect, setHasRect] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendErr, setSendErr] = useState('');
  const web = useRef<WebView<object>>(null);
  const noteRef = useRef(note); noteRef.current = note;
  const chatRef = useRef(chatId); chatRef.current = chatId;

  useEffect(() => { if (!chatId && webChats.length) setChatId(webChats[0].id); }, [webChats, chatId]);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const f = await downloadToCache(computerUrls.screenshot(), 'tela.png');
        const data = await f.base64();
        try { f.delete(); } catch {}
        if (alive) setB64(data);
      } catch (e: any) { if (alive) setLoadErr(e?.message || 'Não foi possível capturar a tela'); }
    })();
    return () => { alive = false; };
  }, []);

  const html = useMemo(() => (b64 ? annotateHtml(b64) : ''), [b64]);

  const submit = () => {
    const targetId = chatId || webChats[0]?.id;
    if (!targetId) { setSendErr('Crie uma conversa web primeiro'); return; }
    if (!note.trim()) { setSendErr('Escreva a instrução / comentário'); return; }
    setSendErr('');
    setSending(true);
    web.current?.injectJavaScript('window.__export && window.__export(); true;');
  };

  const onMessage = async (raw: string) => {
    let m: any; try { m = JSON.parse(raw); } catch { return; }
    if (m.type === 'size' && m.w > 0 && m.h > 0) setRatio(m.h / m.w);
    else if (m.type === 'rect') setHasRect(Boolean(m.has));
    else if (m.type === 'export') {
      if (!m.data) { setSending(false); setSendErr(m.error || 'Falha ao gerar a imagem'); return; }
      const targetId = chatRef.current || webChats[0]?.id;
      const msg = `[Anotação na tela do Computador${currentUrl ? ' (' + currentUrl + ')' : ''}]\n${noteRef.current.trim() || 'Veja a área destacada em vermelho nesta tela.'}`;
      try {
        await computerApi.send(targetId, msg, [{ name: 'tela-anotada.png', type: 'image/png', data: m.data }]);
        toast('Anotação enviada ao chat');
        onClose();
        const r = hashToRoute('#/chat/' + String(targetId).replace(/^web:/, ''));
        if (r) router.push(r);
      } catch (e: any) { setSendErr(e?.message || 'Erro'); }
      setSending(false);
    }
  };

  const imgW = width - 28;
  return (
    <Modal visible animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[s.mHead, { paddingTop: insets.top + 6 }]}>
          <Text style={s.mTitle} numberOfLines={1}>Anotar tela e enviar ao chat</Text>
          <IconBtn icon="close" label="Fechar" onPress={onClose} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: insets.bottom + 24 }} scrollEnabled>
          <Text style={kitStyles.muted}>Arraste sobre a captura para destacar a área desejada, adicione seu comentário e envie direto para o bot.</Text>
          <View style={{ width: imgW, height: imgW * ratio, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card }}>
            {html ? (
              <WebView ref={web} source={{ html }} originWhitelist={['*']} scrollEnabled={false} bounces={false} overScrollMode="never"
                style={{ flex: 1, backgroundColor: theme.bg }} onMessage={(e) => onMessage(e.nativeEvent.data)} setBuiltInZoomControls={false} />
            ) : loadErr ? <View style={{ padding: 12 }}><ErrorLine error={loadErr} /></View> : <ActivityIndicator style={{ flex: 1 }} color={theme.accent} />}
          </View>
          {hasRect ? <SmallBtn icon="close-circle-outline" label="Limpar destaque" onPress={() => web.current?.injectJavaScript('window.__clear && window.__clear(); true;')} /> : null}
          <Label>Enviar para conversa</Label>
          {chats.loading ? <ActivityIndicator color={theme.accent} /> : !webChats.length ? <Text style={kitStyles.muted}>Crie uma conversa web primeiro.</Text> : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {webChats.map((c: any) => <Chip key={c.id} label={c.title || c.id} on={chatId === c.id} onPress={() => setChatId(c.id)} />)}
            </ScrollView>
          )}
          <Label>Instrução / comentário</Label>
          <TextInput value={note} onChangeText={setNote} placeholder="Ex.: Clique neste botão ou corrija este valor" placeholderTextColor={theme.muted} style={kitStyles.input} multiline />
          <ErrorLine error={sendErr} />
          <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
            <SmallBtn label={T.cancel} onPress={onClose} />
            <SmallBtn icon="send" label="Enviar anotação ao chat" variant="primary" busy={sending} disabled={!b64 || !webChats.length || !note.trim()} onPress={submit} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------- ensinar tarefa (criar skill) ----------
export function TeachSheet({ currentUrl, onClose }: { currentUrl?: string; onClose: () => void }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [steps, setSteps] = useState(currentUrl && currentUrl !== 'about:blank' ? `1. Abrir ${currentUrl}\n2. ` : '1. ');
  const [busy, run] = useAction(toast);
  const save = async () => {
    if (!name.trim() || !steps.trim()) { toast('Preencha nome e passo a passo', 'err'); return; }
    const r = await run('teach', () => computerApi.addSkill({ name: name.trim(), description: goal.trim(), instructions: steps.trim(), source: 'taught' }), T.taughtSaved);
    if (r) onClose();
  };
  return (
    <Sheet visible title={T.teachTitle} onClose={onClose} full>
      <Text style={kitStyles.muted}>{T.teachIntro}</Text>
      <Label>{T.skName}</Label>
      <TextInput value={name} onChangeText={setName} autoFocus placeholder={T.teachNamePh} placeholderTextColor={theme.muted} style={kitStyles.input} />
      <Label>{T.skDesc}</Label>
      <TextInput value={goal} onChangeText={setGoal} placeholder={T.teachGoalPh} placeholderTextColor={theme.muted} style={kitStyles.input} />
      <Label>{T.skInstructions}</Label>
      <TextInput value={steps} onChangeText={setSteps} multiline style={[kitStyles.input, { minHeight: 180, textAlignVertical: 'top' }]} />
      <Text style={kitStyles.muted}>{T.teachStepsHint}</Text>
      <View style={[kitStyles.row, { justifyContent: 'flex-end' }]}>
        <SmallBtn label={T.cancel} onPress={onClose} />
        <SmallBtn icon="school-outline" label={T.teachSave} variant="primary" busy={busy === 'teach'} disabled={!name.trim() || !steps.trim()} onPress={save} />
      </View>
    </Sheet>
  );
}

// ---------- linha do tempo ----------
export function TimelineSheet({ frames, running, busy, onCapture, onOpen, onClose }: { frames: Frame[]; running: boolean; busy: string; onCapture: () => void; onOpen: (f: Frame) => void; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const colW = (width - 28 - 10) / 2;
  return (
    <Sheet visible title={`Linha do tempo (${frames.length})`} onClose={onClose} full>
      {running ? <SmallBtn icon="camera-outline" label="Capturar agora" busy={busy === 'cap'} onPress={onCapture} /> : null}
      {!frames.length ? <Text style={kitStyles.muted}>Os snapshots automáticos aparecem aqui conforme o bot navega, faz login ou pede ajuda.</Text> : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {frames.slice(0, 12).map((fr) => (
            <Pressable key={fr.id} onPress={() => onOpen(fr)} style={({ pressed }) => [s.frame, { width: colW, opacity: pressed ? 0.7 : 1 }]} accessibilityLabel={fr.label}>
              <Image source={{ uri: computerUrls.frame(fr.id), headers: authHeaders() }} style={{ width: '100%', aspectRatio: 1.6, borderRadius: 8, backgroundColor: theme.bg }} contentFit="cover" recyclingKey={fr.id} />
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 12.5 }} numberOfLines={1}>{fr.label}</Text>
              <Text style={kitStyles.muted}>{ago(fr.at)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </Sheet>
  );
}

// ---------- Local Bridge (meus computadores) ----------
export function LocalBridgePanel({ onCount }: { onCount?: (c: { total: number; online: number }) => void }) {
  const toast = useToast();
  const devs = useLoad(() => computerApi.localDevices(), [], 10000);
  const [name, setName] = useState('');
  const [paired, setPaired] = useState<{ name: string; token: string } | null>(null);
  const [busy, run] = useAction(toast);
  const list: LocalDevice[] = devs.data || [];

  useEffect(() => { onCount?.({ total: list.length, online: list.filter((d) => d.online).length }); }, [devs.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const pair = async () => {
    const r = await run('pair', () => computerApi.localPair(name.trim() || 'Meu Computador'), 'Dispositivo pareado');
    if (r && typeof r === 'object') { setPaired(r as any); setName(''); devs.reload(); }
  };
  const download = async () => {
    if (!paired) return;
    await run('dl', () => shareRemote(computerUrls.localAgent(paired.token), 'local-bridge-agent.mjs', 'text/javascript'));
  };
  const revoke = async (d: LocalDevice) => {
    if (!(await confirmAsk('Revogar acesso?', `"${d.name}" perde a conexão com os bots.`, 'Revogar'))) return;
    await run('rev' + d.id, () => computerApi.localRevoke(d.id), 'Acesso revogado');
    devs.reload();
  };
  const test = async (d: LocalDevice) => {
    const r: any = await run('ping' + d.id, () => computerApi.localCall({ deviceId: d.id, action: 'info' }));
    if (r && typeof r === 'object') toast(`Conectado: ${r.hostname} (${r.platform})`);
  };

  return (
    <View style={{ gap: 10 }}>
      <Text style={kitStyles.muted}>Conecte seu Mac, Linux ou Windows pessoal (estilo OpenAI Dots) para os bots acessarem arquivos locais ou abrirem sites no seu navegador pessoal. Conexão revogável a qualquer momento.</Text>
      <View style={kitStyles.row}>
        <TextInput value={name} onChangeText={setName} placeholder="Nome do computador (ex.: Meu MacBook Pro)" placeholderTextColor={theme.muted} style={[kitStyles.input, { flex: 1 }]} onSubmitEditing={pair} returnKeyType="done" />
        <SmallBtn icon="add" label="Parear" variant="primary" busy={busy === 'pair'} onPress={pair} />
      </View>
      {paired ? (
        <View style={[kitStyles.card, { borderColor: theme.accent + '66' }]}>
          <Text style={{ color: theme.text, fontWeight: '700' }}>Token gerado para “{paired.name}” (mostrado uma única vez)</Text>
          <Text style={[kitStyles.pre]} selectable numberOfLines={2}>node local-bridge-agent.mjs</Text>
          <View style={kitStyles.wrap}>
            <SmallBtn icon="download-outline" label="Baixar local-bridge-agent.mjs" busy={busy === 'dl'} onPress={download} />
            <SmallBtn icon="copy-outline" label="Copiar token" onPress={() => Clipboard.setStringAsync(paired.token).then(() => toast('Token copiado'))} />
          </View>
          <Text style={kitStyles.muted}>Baixe o script acima (Node 22+, zero dependências), envie para o seu Mac/PC (AirDrop, e-mail…) e rode no terminal. O status muda para Online na hora.</Text>
        </View>
      ) : null}
      <ErrorLine error={devs.error} onRetry={() => devs.reload()} />
      {!devs.loading && !list.length ? <Text style={kitStyles.muted}>Nenhum computador local pareado ainda.</Text> : null}
      {list.map((d) => (
        <View key={d.id} style={[kitStyles.card, { backgroundColor: theme.cardAlt }]}>
          <View style={kitStyles.wrap}>
            <Ionicons name="laptop-outline" size={15} color={theme.muted} />
            <Text style={{ color: theme.text, fontWeight: '700' }}>{d.name}</Text>
            <Badge kind={d.online ? 'ok' : 'muted'} small>{d.online ? 'Online' : 'Offline'}</Badge>
            {d.os ? <Badge small>{d.os}</Badge> : null}
          </View>
          <Text style={kitStyles.muted}>{d.cwd ? d.cwd + ' · ' : ''}{d.lastSeen ? 'visto há ' + ago(d.lastSeen) : 'nunca conectou'}</Text>
          <View style={kitStyles.wrap}>
            {d.online ? <SmallBtn icon="refresh" label="Testar" busy={busy === 'ping' + d.id} onPress={() => test(d)} /> : null}
            <SmallBtn icon="trash-outline" label="Revogar" variant="danger" busy={busy === 'rev' + d.id} onPress={() => revoke(d)} />
          </View>
        </View>
      ))}
    </View>
  );
}

// ---------- detalhes ----------
export function DetailsCard({ display, cdpUrl }: { display?: string; cdpUrl?: string }) {
  return (
    <View style={kitStyles.card}>
      <Text style={{ color: theme.text, fontWeight: '800' }}>{T.details}</Text>
      {display ? <View style={kitStyles.row}><Text style={[kitStyles.muted, { width: 64 }]}>Display</Text><Text style={{ color: theme.text, fontFamily: mono, fontSize: 12.5 }} selectable>{display}</Text></View> : null}
      {cdpUrl ? <View style={kitStyles.row}><Text style={[kitStyles.muted, { width: 64 }]}>CDP</Text><Text style={{ color: theme.text, fontFamily: mono, fontSize: 12.5, flex: 1 }} selectable>{cdpUrl}</Text></View> : null}
      <Text style={kitStyles.muted}>{T.profileHint}</Text>
    </View>
  );
}

// ---------- mais ações ----------
export function MoreSheet({ running, cursorEnabled, busy, onToggleCursor, onAnnotate, onTeach, onScreenshot, onReconnect, onStop, onStart, onClose }: {
  running: boolean; cursorEnabled: boolean; busy: string; onToggleCursor: () => void; onAnnotate: () => void; onTeach: () => void;
  onScreenshot: () => void; onReconnect: () => void; onStop: () => void; onStart: () => void; onClose: () => void;
}) {
  return (
    <Sheet visible title="Mais ações" onClose={onClose}>
      <MenuRow icon="navigate-outline" label={T.cursor} sub="Mostra onde o bot está clicando" onPress={onToggleCursor}
        right={<View style={[s.sw, cursorEnabled && s.swOn]}><View style={[s.swKnob, cursorEnabled && { alignSelf: 'flex-end' }]} /></View>} />
      {running ? (
        <>
          <MenuRow icon="brush-outline" label="Anotar tela e enviar ao chat" onPress={onAnnotate} />
          <MenuRow icon="school-outline" label={T.teach} onPress={onTeach} />
          <MenuRow icon="camera-outline" label={T.screenshot} onPress={onScreenshot} />
          <MenuRow icon="refresh" label={T.reconnect} onPress={onReconnect} />
          <MenuRow icon="power" label={T.stop} danger disabled={busy === 'stop'} onPress={onStop} />
        </>
      ) : (
        <MenuRow icon="play" label={T.start} disabled={busy === 'start'} onPress={onStart} />
      )}
    </Sheet>
  );
}

export function EmptyOff({ busy, onStart }: { busy: string; onStart: () => void }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 18 }}>
      <Empty icon="desktop-outline" tone="muted" title={T.offTitle} text={T.offHint}>
        <View style={{ marginTop: 6 }}><SmallBtn icon="play" label={T.start} variant="primary" busy={busy === 'start'} onPress={onStart} /></View>
      </Empty>
    </View>
  );
}

export const frameTitle = (f: Frame) => f.label + ' · ' + dateTime(f.at);

const s = StyleSheet.create({
  mHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, backgroundColor: theme.card },
  mTitle: { flex: 1, color: theme.text, fontSize: 17, fontWeight: '800' },
  frame: { gap: 4, backgroundColor: theme.cardAlt, borderRadius: 12, padding: 6 },
  sw: { width: 40, height: 24, borderRadius: 12, backgroundColor: theme.border, padding: 2, justifyContent: 'center' },
  swOn: { backgroundColor: theme.ok },
  swKnob: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff' },
});
