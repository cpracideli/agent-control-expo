import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Input, SegmentedControl } from '@/components/ui';
import { ops } from '@/lib/ops/bridge';
import { Label, Sheet, SmallBtn, kitStyles, useOpsStyles, useToast } from './kit';
import DateTimeField from './DateTimeField';

export default function NewDraftSheet({
  visible,
  onClose,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const opsStyles = useOpsStyles();
  const toast = useToast();
  const [channel, setChannel] = useState<'whatsapp' | 'email'>('whatsapp');
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sched, setSched] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await ops.addDraft({
        channel,
        to: to.trim(),
        subject: subject.trim(),
        body: body.trim(),
        scheduledAt: sched || '',
      });
      toast('Rascunho criado');
      setTo('');
      setSubject('');
      setBody('');
      setSched('');
      onSaved();
      onClose();
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} title="Novo rascunho" onClose={onClose}>
      <Label>Canal</Label>
      <SegmentedControl
        options={[
          { value: 'whatsapp', label: 'WhatsApp' },
          { value: 'email', label: 'E-mail (AgentMail)' },
        ]}
        value={channel}
        onChange={setChannel}
      />
      <Label>{channel === 'whatsapp' ? 'Número / destinatário' : 'E-mail destinatário'}</Label>
      <Input
        value={to}
        onChangeText={setTo}
        autoCapitalize="none"
        keyboardType={channel === 'email' ? 'email-address' : 'phone-pad'}
        placeholder={channel === 'whatsapp' ? '5511999998888' : 'alguem@empresa.com'}
      />
      {channel === 'email' ? (
        <>
          <Label>Assunto</Label>
          <Input value={subject} onChangeText={setSubject} placeholder="Assunto do e-mail" />
        </>
      ) : null}
      <Label>Mensagem</Label>
      <Input
        style={{ minHeight: 100, textAlignVertical: 'top' }}
        value={body}
        onChangeText={setBody}
        multiline
        placeholder="Texto do rascunho…"
      />
      <Label>Agendar envio (opcional)</Label>
      <DateTimeField value={sched} onChange={setSched} />
      <Text style={opsStyles.muted}>Nada é enviado agora: o rascunho fica aguardando sua aprovação.</Text>
      <View style={[kitStyles.row, { justifyContent: 'flex-end', marginTop: 4 }]}>
        <SmallBtn label="Cancelar" onPress={onClose} />
        <SmallBtn
          variant="primary"
          label="Salvar rascunho"
          busy={busy}
          disabled={!to.trim() || !body.trim()}
          onPress={save}
        />
      </View>
    </Sheet>
  );
}
