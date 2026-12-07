import type * as Y from 'yjs';

export const COLLAB_PROTOCOL_VERSION = 0x01;
export const COLLAB_FRAME_DOC_UPDATE = 0x01;
export const COLLAB_FRAME_DOC_SNAPSHOT = 0x02;
export const COLLAB_FRAME_AWARENESS = 0x03;
export const COLLAB_FRAME_SYNC_REQ = 0x04;
export const COLLAB_FRAME_SERVER_HELLO = 0x10;
export const COLLAB_FRAME_SERVER_PEER_LEFT = 0x11;
export const COLLAB_FRAME_SERVER_ACK = 0x12;

export const EVENT_COLLAB_FRAME = 'CLOUD_COLLAB_FRAME';
export const EVENT_COLLAB_STATE = 'CLOUD_COLLAB_STATE';

export type CollabModule = 'note' | 'board' | 'bookmark' | 'vault' | string;

export type CollabConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'synced'
  | 'reconnecting'
  | 'closed'
  | 'unavailable';

export interface CollabContextInfo {
  available: boolean;
  endpoint_url: string;
  device_name: string;
  device_kind: string;
  collab_key_b64: string | null;
}

export interface CollabPeerAwareness {
  peerId: string;
  deviceName: string;
  deviceKind: 'desktop' | 'pwa' | 'web' | string;
  color: string;
  status: 'typing' | 'viewing' | string;
  line: number;
  column: number;
  cursorRel?: string;
  anchorRel?: string;
  meta?: Record<string, unknown>;
  ts: number;
  receivedAt?: number;
}

export interface CollabStatusSnapshot {
  roomId: string;
  state: CollabConnectionState;
  connected: boolean;
  synced: boolean;
  peerCount: number;
  error?: string;
}

export type CollabKeyProvider = () => Promise<CryptoKey | null>;

export interface CollabSessionOptions {
  module: CollabModule;
  entityId: string;
  /** Optional custom key provider (e.g. unlocked Vault key for future Vault collab). Defaults to Cloud Sync collab key. */
  keyProvider?: CollabKeyProvider;
  /** Called only when joining a brand-new empty room so legacy data can be seeded deterministically (clientID = 1). */
  onSeedEmpty?: (seedDoc: Y.Doc) => void;
  onReady?: (doc: Y.Doc, hasRemoteState: boolean) => void;
  onStatusChange?: (status: CollabStatusSnapshot) => void;
  onPeersChange?: (peers: CollabPeerAwareness[]) => void;
  onRemoteUpdate?: (update: Uint8Array) => void;
  onPersistDebounced?: (doc: Y.Doc) => void;
}

const PEER_COLORS = ['#34D399', '#38BDF8', '#A78BFA', '#FBBF24', '#FB7185', '#2DD4BF'];

export function makeCollabRoomId(module: CollabModule, entityId: string): string {
  const cleanMod = String(module || 'doc').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'doc';
  const cleanEnt = String(entityId || '').trim().replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 128);
  return `${cleanMod}:${cleanEnt}`;
}

export function pickPeerColor(seed: string): string {
  let h = 2166136261;
  const s = String(seed || 'peer');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return PEER_COLORS[Math.abs(h) % PEER_COLORS.length];
}

export function randomPeerId(prefix = 'desktop'): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}-${hex}`;
}

export function u8ToB64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(bin);
}

export function b64ToU8(b64: string): Uint8Array {
  const bin = atob(String(b64 || ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}
