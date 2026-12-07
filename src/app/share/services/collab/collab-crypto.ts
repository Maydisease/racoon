import {
  b64ToU8,
  COLLAB_PROTOCOL_VERSION,
} from './collab-protocol';

const te = new TextEncoder();
const td = new TextDecoder();

export async function importCollabKeyFromB64(keyB64: string): Promise<CryptoKey> {
  const raw = b64ToU8(keyB64.trim());
  if (raw.byteLength !== 32) {
    throw new Error('Invalid collab key length');
  }
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptCollabFrame(
  cryptoKey: CryptoKey,
  roomId: string,
  frameType: number,
  plaintext: Uint8Array,
): Promise<Uint8Array> {
  const nonce = new Uint8Array(12);
  crypto.getRandomValues(nonce);
  const aad = te.encode(`racoon-collab:v1:${roomId}:${frameType}`);
  const ctBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: aad },
    cryptoKey,
    plaintext,
  );
  const ct = new Uint8Array(ctBuf);
  const out = new Uint8Array(2 + 12 + ct.length);
  out[0] = COLLAB_PROTOCOL_VERSION;
  out[1] = frameType;
  out.set(nonce, 2);
  out.set(ct, 14);
  return out;
}

export async function decryptCollabFrame(
  cryptoKey: CryptoKey,
  roomId: string,
  frameBytes: Uint8Array,
): Promise<{ frameType: number; plaintext: Uint8Array }> {
  if (frameBytes.byteLength < 2 + 12 + 16) {
    throw new Error('Collab frame too short');
  }
  if (frameBytes[0] !== COLLAB_PROTOCOL_VERSION) {
    throw new Error('Unsupported collab protocol version');
  }
  const frameType = frameBytes[1];
  const nonce = frameBytes.subarray(2, 14);
  const ct = frameBytes.subarray(14);
  const aad = te.encode(`racoon-collab:v1:${roomId}:${frameType}`);
  const ptBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: aad },
    cryptoKey,
    ct,
  );
  return { frameType, plaintext: new Uint8Array(ptBuf) };
}

export function decodeCollabControlFrame(
  frameBytes: Uint8Array,
): { frameType: number; data: Record<string, any> } | null {
  if (frameBytes.byteLength < 3 || frameBytes[0] !== COLLAB_PROTOCOL_VERSION) {
    return null;
  }
  const frameType = frameBytes[1];
  if (frameType < 0x10) {
    return null;
  }
  try {
    const data = JSON.parse(td.decode(frameBytes.subarray(2)));
    return { frameType, data };
  } catch {
    return null;
  }
}
