import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { launchCameraAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import { collection, doc } from 'firebase/firestore';
import { Button, ui } from './ui';
import type { Ticket } from '../domain/tickets';
import { getFirebase, friendlyError } from '../services/firebase';
import { cameraAttachment, listEvidence, readEvidence, selectAttachment, storeEvidence, type Attachment, type EvidenceStage } from '../services/attachments';

export function EvidenceGallery({ ticket, edit, open }: {
  ticket: Ticket; edit: boolean; open(file: Attachment, name: string): Promise<void>;
}) {
  return <View style={{gap:10}}>
    <EvidenceGroup key="before" ticket={ticket} stage="before" edit={edit} open={open} />
    <EvidenceGroup key="after" ticket={ticket} stage="after" edit={edit} open={open} />
  </View>;
}
function EvidenceGroup({ ticket, stage, edit, open }: {
  ticket: Ticket; stage: EvidenceStage; edit: boolean; open(file: Attachment, name: string): Promise<void>;
}) {
  const [photos, setPhotos] = useState<string[]>();
  const [pending, setPending] = useState<{ id: string; file: Attachment }>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');
  const label = stage === 'before' ? 'antes' : 'después';
  const refresh = async () => setPhotos(await listEvidence(ticket.tenantId,ticket.id,stage));
  async function run(action: () => Promise<void>) {
    setBusy(true); setError('');
    try { await action(); }
    catch(e) { setError(friendlyError(e)); }
    finally { setBusy(false); }
  }
  async function select(camera: boolean) {
    let file: Attachment | null = null;
    if (camera) {
      const permission = await requestCameraPermissionsAsync();
      if (!permission.granted) throw new Error('Autoriza la cámara para tomar una foto.');
      const result = await launchCameraAsync({ mediaTypes:['images'], quality:0.75, exif:false });
      if (!result.canceled) file = await cameraAttachment(result.assets[0].uri,stage);
    } else file = await selectAttachment(stage);
    if (file) {
      const id = doc(collection(getFirebase().db,'localPhotoIds')).id;
      setPending({ id,file }); setFailed(false);
    }
  }
  async function upload() {
    if (!pending || !edit) return;
    try {
      await storeEvidence(ticket.tenantId,ticket.id,stage,pending.id,pending.file);
    } catch(e) { setFailed(true); throw e; }
    const id = pending.id;
    setPending(undefined); setFailed(false);
    setPhotos(current => current ? Array.from(new Set([...current,id])) : [id]);
    await refresh();
  }
  return <View style={ui.card}>
    <Text style={ui.label}>Fotos adicionales · {label}</Text>
    <View style={ui.row}>
      <Button title={`Consultar fotos de ${label}`} secondary disabled={busy} onPress={() => void run(refresh)} />
      {edit && !pending && <Button title={`Elegir foto de ${label}`} secondary disabled={busy} onPress={() => void run(() => select(false))} />}
      {edit && !pending && Platform.OS !== 'web' && <Button title={`Tomar foto de ${label}`} disabled={busy} onPress={() => void run(() => select(true))} />}
    </View>
    {photos?.map((id, i) => <Button key={id} title={`Abrir foto de ${label} ${i+1}`} secondary disabled={busy} onPress={() => void run(async () => {
      const file = await readEvidence(ticket.tenantId,ticket.id,stage,id);
      await open(file,`${stage}-${i+1}.${file.type === 'image/png' ? 'png' : 'jpg'}`);
    })} />)}
    {photos?.length === 0 && <Text style={ui.subtitle}>Sin fotos adicionales.</Text>}
    {pending && edit && <>
      <Text style={ui.notice}>La foto quedará disponible para las personas autorizadas del expediente.</Text>
      <View style={ui.row}>
        <Button title={failed ? 'Reintentar subida' : 'Subir foto adicional'} disabled={busy} onPress={() => void run(upload)} />
        <Button title="Descartar selección" secondary disabled={busy} onPress={() => { setPending(undefined); setFailed(false); }} />
      </View>
    </>}
    {error && <Text style={ui.error}>{error}</Text>}
  </View>;
}
