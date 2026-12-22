// Galeria de modelos de Página: prévia clara/escura, "usar este modelo" e "pedir ajuste ao bot".
import React, { useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useTheme } from '@/constants/theme';
import { SegmentedControl } from '@/components/ui';
import { pagesApi, type PageItem } from '@/lib/dashboards/api';
import { TEMPLATES, withTheme, type PageTemplate } from '@/lib/dashboards/templates';
import { useAction } from '@/lib/ops/util';
import { Chip, Label, Sheet, SmallBtn, useOpsStyles, useToast } from '@/components/ops/kit';

export default function TemplateGallery({ bots, onClose, onCreated }: { bots: any[]; onClose: () => void; onCreated?: (p: PageItem) => void }) {
  const t = useTheme();
  const ops = useOpsStyles();
  const toast = useToast();
  const [sel, setSel] = useState<PageTemplate>(TEMPLATES[0]);
  const [tm, setTm] = useState<'light' | 'dark'>(t.isDark ? 'dark' : 'light');
  const [ask, setAsk] = useState('');
  const [made, setMade] = useState<{ tpl: string; page: PageItem } | null>(null);
  const [busy, run] = useAction(toast);
  const doc = useMemo(() => withTheme(sel.html, tm), [sel, tm]);

  const create = async () => {
    if (made?.tpl === sel.id) return made.page;
    const page = await run('create', () => pagesApi.add({ title: sel.title, description: 'Modelo: ' + sel.name, bot: bots?.[0]?.id || 'default', public: false, html: sel.html }), 'Página criada');
    if (page && typeof page === 'object') { setMade({ tpl: sel.id, page }); onCreated?.(page); return page; }
    return null;
  };
  const request = async () => {
    if (!ask.trim()) return;
    const page = await create(); if (!page) return;
    const chats = await pagesApi.chats().catch(() => [] as any[]);
    const chat = (chats || []).find((c) => String(c.id).startsWith('web:')) || (chats || [])[0];
    if (!chat) return toast('Nenhuma conversa disponível para enviar o pedido', 'err');
    const prompt = `Ajuste a Página da ponte com id ${page.id} ("${sel.title}") conforme o pedido: ${ask.trim()}\nLeia com GET /pages/${page.id}, aplique o ajuste mantendo o tema claro/escuro e o window.PageData, e salve com PATCH /pages/${page.id} (campo html).`;
    const r = await run('ask', () => pagesApi.startTask({ parentChatId: chat.id, title: 'Ajustar página: ' + sel.name, prompt, bot: page.bot || undefined }), 'Pedido enviado ao bot');
    if (r) setAsk('');
  };

  return (
    <Sheet visible full disableBodySwipe title="Galeria de modelos" onClose={onClose}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {TEMPLATES.map((tpl) => <Chip key={tpl.id} icon={tpl.icon} label={tpl.name} on={tpl.id === sel.id} onPress={() => setSel(tpl)} />)}
      </ScrollView>
      <Text style={ops.muted}>{sel.desc}</Text>
      <SegmentedControl
        value={tm}
        onChange={setTm}
        options={[
          { value: 'light', label: 'Claro' },
          { value: 'dark', label: 'Escuro' },
        ]}
      />
      <View style={{ height: 380, borderRadius: 16, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: t.border }}>
        {Platform.OS === 'web' ? (
          React.createElement('iframe', {
            key: sel.id + tm,
            title: sel.name,
            srcDoc: doc,
            sandbox: 'allow-scripts allow-forms',
            style: { width: '100%', height: '100%', border: 0, display: 'block', background: '#ffffff' },
          })
        ) : (
          <WebView key={sel.id + tm} source={{ html: doc }} originWhitelist={['*']} javaScriptEnabled nestedScrollEnabled style={{ flex: 1 }} />
        )}
      </View>
      <SmallBtn
        block
        variant="primary"
        icon={made?.tpl === sel.id ? 'checkmark-circle' : 'sparkles-outline'}
        sf={made?.tpl === sel.id ? 'checkmark.circle.fill' : 'sparkles'}
        busy={busy === 'create'}
        disabled={made?.tpl === sel.id}
        label={made?.tpl === sel.id ? 'Página criada' : 'Usar este modelo'}
        onPress={create}
      />
      <Label>Pedir ajuste ao bot</Label>
      <TextInput
        style={[ops.input, { minHeight: 80, textAlignVertical: 'top' }]}
        multiline
        value={ask}
        onChangeText={setAsk}
        placeholder="Ex.: trocar para destino Lisboa e adicionar seção de hotéis"
        placeholderTextColor={t.muted}
      />
      <SmallBtn block label="Pedir ajuste" busy={busy === 'ask'} disabled={!ask.trim()} onPress={request} />
    </Sheet>
  );
}
