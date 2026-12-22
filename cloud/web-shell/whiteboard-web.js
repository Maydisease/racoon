// Racoon Web/PWA Whiteboard Engine v2.18 — Full Desktop-Parity Infinite Canvas & Freeform Gallery
// - Authentic iOS 26 Liquid Glass floating toolbars (matching Note Detail Dock 1:1)
// - Full interaction suite: Select / Multi-Select Marquee / Pan / Pen / Highlighter / Eraser
// - 8-direction resize handles, 4-side anchor drag-to-connect edges + edge inspector
// - 60-step Undo/Redo stack, node duplicate/z-order/lock/color/shape/align
// - Full node creation (Sticky, Text, Shape, Checklist, Markdown, Code, Link, Frame, E2EE Image)
// - Unified pointer-event state machine verified on both Desktop mouse/trackpad & Mobile touch
(function (global) {
  'use strict';

  const _t = (k, p) => (window.RacoonI18n ? window.RacoonI18n.t(k, p) : k);
  const _intlLocale = () => (window.RacoonI18n ? window.RacoonI18n.getIntlLocale() : 'en-US');

  const QUICK_STICKY_BOARD_ID = '__quick_sticky_board__';
  const MIN_ZOOM = 0.12;
  const MAX_ZOOM = 3.0;
  const GRID_STEP = 24;
  const MAX_HISTORY = 60;

  const STICKY_PALETTES = {
    amber: { labelKey: 'wb.color.amber', bg: 'linear-gradient(160deg, #3D331B 0%, #312814 100%)', border: 'rgba(245, 198, 86, .34)', fold: 'rgba(245, 198, 86, .24)', text: '#FDF2D0', swatch: '#F0BC4A' },
    rose: { labelKey: 'wb.color.rose', bg: 'linear-gradient(160deg, #3E212B 0%, #301922 100%)', border: 'rgba(244, 122, 158, .34)', fold: 'rgba(244, 122, 158, .24)', text: '#FCE2EA', swatch: '#F27D9E' },
    mint: { labelKey: 'wb.color.mint', bg: 'linear-gradient(160deg, #1B362E 0%, #152B24 100%)', border: 'rgba(78, 212, 166, .34)', fold: 'rgba(78, 212, 166, .24)', text: '#D8F8EC', swatch: '#4AD2A2' },
    sky: { labelKey: 'wb.color.sky', bg: 'linear-gradient(160deg, #1B2E42 0%, #152435 100%)', border: 'rgba(92, 184, 246, .36)', fold: 'rgba(92, 184, 246, .24)', text: '#DCEEFF', swatch: '#5CB8F6' },
    violet: { labelKey: 'wb.color.violet', bg: 'linear-gradient(160deg, #2D2442 0%, #231C35 100%)', border: 'rgba(167, 139, 250, .36)', fold: 'rgba(167, 139, 250, .24)', text: '#EAE3FF', swatch: '#A78BFA' },
    slate: { labelKey: 'wb.color.slate', bg: 'linear-gradient(160deg, #272B35 0%, #1F232C 100%)', border: 'rgba(164, 180, 206, .28)', fold: 'rgba(164, 180, 206, .2)', text: '#E6ECF5', swatch: '#8A9AB5' },
  };

  const SHAPE_SWATCHES = [
    { labelKey: 'wb.color.navy', fill: 'rgba(35, 42, 56, 0.72)', stroke: '#60A5FA' },
    { labelKey: 'wb.color.sky', fill: 'rgba(56, 139, 253, 0.22)', stroke: '#5CB8F6' },
    { labelKey: 'wb.color.mint', fill: 'rgba(16, 185, 129, 0.2)', stroke: '#4AD2A2' },
    { labelKey: 'wb.color.gold', fill: 'rgba(245, 158, 11, 0.2)', stroke: '#F5B841' },
    { labelKey: 'wb.color.roseRed', fill: 'rgba(244, 63, 94, 0.2)', stroke: '#F4729B' },
    { labelKey: 'wb.color.purple', fill: 'rgba(139, 92, 246, 0.22)', stroke: '#A78BFA' },
  ];

  const FRAME_PALETTES = [
    { labelKey: 'wb.color.slate', tint: 'rgba(148, 163, 184, 0.06)', border: 'rgba(148, 163, 184, 0.28)', accent: '#94A3B8' },
    { labelKey: 'wb.color.sky', tint: 'rgba(92, 184, 246, 0.07)', border: 'rgba(92, 184, 246, 0.34)', accent: '#5CB8F6' },
    { labelKey: 'wb.color.mint', tint: 'rgba(74, 210, 162, 0.07)', border: 'rgba(74, 210, 162, 0.34)', accent: '#4AD2A2' },
    { labelKey: 'wb.color.gold', tint: 'rgba(245, 184, 65, 0.07)', border: 'rgba(245, 184, 65, 0.34)', accent: '#F5B841' },
    { labelKey: 'wb.color.rose', tint: 'rgba(244, 114, 155, 0.07)', border: 'rgba(244, 114, 155, 0.34)', accent: '#F4729B' },
    { labelKey: 'wb.color.purple', tint: 'rgba(167, 139, 250, 0.08)', border: 'rgba(167, 139, 250, 0.34)', accent: '#A78BFA' },
  ];

  const TEXT_COLORS = ['#EDF2FA', '#93C5FD', '#6EE7B7', '#FCD34D', '#F9A8D4', '#C4B5FD'];
  const PEN_COLORS = ['#F8FAFC', '#38BDF8', '#34D399', '#F59E0B', '#F43F5E', '#A78BFA'];
  const EDGE_COLORS = ['#7FA6D8', '#5CB8F6', '#4AD2A2', '#F5B841', '#F4729B', '#A78BFA'];
  const SHAPE_KINDS = [
    { key: 'rounded', labelKey: 'wb.shape.rounded' },
    { key: 'rect', labelKey: 'wb.shape.rect' },
    { key: 'ellipse', labelKey: 'wb.shape.ellipse' },
    { key: 'diamond', labelKey: 'wb.shape.diamond' },
    { key: 'pill', labelKey: 'wb.shape.pill' },
  ];

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function uid(prefix) { return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`; }
  function safeParseJson(raw, fallback) {
    if (!raw || typeof raw !== 'string') return fallback;
    try { const p = JSON.parse(raw); return p && typeof p === 'object' ? p : fallback; } catch { return fallback; }
  }
  function createEmptyDoc() { return { version: 1, nodes: [], edges: [], strokes: [], settings: { showGrid: true } }; }
  function normalizeDoc(raw) {
    const d = typeof raw === 'string' ? safeParseJson(raw, createEmptyDoc()) : (raw || createEmptyDoc());
    return {
      version: Number(d.version || 1),
      nodes: Array.isArray(d.nodes) ? d.nodes : [],
      edges: Array.isArray(d.edges) ? d.edges : [],
      strokes: Array.isArray(d.strokes) ? d.strokes : [],
      settings: { showGrid: d.settings?.showGrid !== false },
    };
  }
  function cloneDoc(doc) { return JSON.parse(JSON.stringify(doc)); }

  const MAX_VOICE_RECORD_SEC = 120;
  const VOICE_MIME_CANDIDATES = [
    'audio/mp4',
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
  ];

  function pickSupportedAudioMime() {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
      return '';
    }
    for (const mime of VOICE_MIME_CANDIDATES) {
      try {
        if (MediaRecorder.isTypeSupported(mime)) return mime;
      } catch {}
    }
    return '';
  }

  function audioExtForMime(mime) {
    const m = String(mime || '').toLowerCase();
    if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'm4a';
    if (m.includes('ogg') || m.includes('opus')) return 'ogg';
    if (m.includes('webm')) return 'webm';
    if (m.includes('wav')) return 'wav';
    if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
    return 'webm';
  }

  function inferAudioMimeFromAssetId(assetId, fallbackMime = '') {
    if (fallbackMime && String(fallbackMime).toLowerCase().startsWith('audio/')) {
      return String(fallbackMime).split(';')[0];
    }
    const lower = String(assetId || '').toLowerCase();
    if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) return 'audio/mp4';
    if (lower.endsWith('.webm')) return 'audio/webm';
    if (lower.endsWith('.ogg') || lower.endsWith('.opus')) return 'audio/ogg';
    if (lower.endsWith('.wav')) return 'audio/wav';
    if (lower.endsWith('.mp3')) return 'audio/mpeg';
    return 'audio/mp4';
  }

  function fmtVoiceClock(sec) {
    const s = Math.max(0, Math.floor(Number(sec || 0)));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  function fmtVoiceDuration(ms) {
    const totalSec = Math.max(1, Math.round(Number(ms || 0) / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  // ==================== CURATED WHITEBOARD TEMPLATES ====================
  let _tplSeq = 0;
  function tplUid(prefix) {
    _tplSeq = (_tplSeq + 1) % 100000;
    return `${prefix}-${Date.now().toString(36)}-${_tplSeq.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function frameStyleData(title, paletteIdx) {
    const pal = FRAME_PALETTES[paletteIdx] || FRAME_PALETTES[0];
    return { title, tint: pal.tint, border: pal.border, accent: pal.accent };
  }

  function todayDateLabel() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  const WB_TEMPLATES = [
    {
      id: 'blank',
      titleKey: 'wb.tpl.blank.title',
      badgeKey: 'wb.tpl.blank.badge',
      icon: '✦',
      accent: '#94A3B8',
      descKey: 'wb.tpl.blank.desc',
      nodeCount: 0,
      edgeCount: 0,
      build: () => createEmptyDoc(),
    },
    {
      id: 'kanban',
      titleKey: 'wb.tpl.kanban.title',
      badgeKey: 'wb.tpl.kanban.badge',
      icon: '▤',
      accent: '#4AD2A2',
      descKey: 'wb.tpl.kanban.desc',
      nodeCount: 7,
      edgeCount: 0,
      build: () => {
        const nodes = [
          { id: tplUid('n'), type: 'frame', x: -540, y: -250, width: 340, height: 520, zIndex: 1, data: frameStyleData(_t('wb.tpl.kanban.col1'), 0) },
          { id: tplUid('n'), type: 'frame', x: -170, y: -250, width: 340, height: 520, zIndex: 2, data: frameStyleData(_t('wb.tpl.kanban.col2'), 1) },
          { id: tplUid('n'), type: 'frame', x: 200, y: -250, width: 340, height: 520, zIndex: 3, data: frameStyleData(_t('wb.tpl.kanban.col3'), 2) },
          { id: tplUid('n'), type: 'sticky', x: -508, y: -210, width: 276, height: 150, zIndex: 10, data: { text: _t('wb.tpl.kanban.s1'), color: 'amber', fontSize: 15, attachments: [], voiceClips: [] } },
          { id: tplUid('n'), type: 'sticky', x: -508, y: -36, width: 276, height: 150, zIndex: 11, data: { text: _t('wb.tpl.kanban.s2'), color: 'slate', fontSize: 15, attachments: [], voiceClips: [] } },
          {
            id: tplUid('n'),
            type: 'checklist',
            x: -138,
            y: -210,
            width: 276,
            height: 230,
            zIndex: 12,
            data: {
              title: _t('wb.tpl.kanban.cTitle'),
              accent: '#5CB8F6',
              items: [
                { id: tplUid('ci'), text: _t('wb.tpl.kanban.c1'), done: true },
                { id: tplUid('ci'), text: _t('wb.tpl.kanban.c2'), done: false },
                { id: tplUid('ci'), text: _t('wb.tpl.kanban.c3'), done: false },
              ],
            },
          },
          { id: tplUid('n'), type: 'sticky', x: 232, y: -210, width: 276, height: 150, zIndex: 13, data: { text: _t('wb.tpl.kanban.s3'), color: 'mint', fontSize: 15, attachments: [], voiceClips: [] } },
        ];
        return { version: 1, nodes, edges: [], strokes: [], settings: { showGrid: true } };
      },
    },
    {
      id: 'architecture',
      titleKey: 'wb.tpl.arch.title',
      badgeKey: 'wb.tpl.arch.badge',
      icon: '❖',
      accent: '#A78BFA',
      descKey: 'wb.tpl.arch.desc',
      nodeCount: 9,
      edgeCount: 5,
      build: () => {
        const client = tplUid('n');
        const gw = tplUid('n');
        const svcA = tplUid('n');
        const svcB = tplUid('n');
        const db = tplUid('n');
        const cache = tplUid('n');
        const nodes = [
          { id: tplUid('n'), type: 'frame', x: -480, y: -320, width: 960, height: 170, zIndex: 1, data: frameStyleData(_t('wb.tpl.arch.f1'), 1) },
          { id: tplUid('n'), type: 'frame', x: -480, y: -110, width: 960, height: 185, zIndex: 2, data: frameStyleData(_t('wb.tpl.arch.f2'), 5) },
          { id: tplUid('n'), type: 'frame', x: -480, y: 115, width: 960, height: 175, zIndex: 3, data: frameStyleData(_t('wb.tpl.arch.f3'), 2) },
          {
            id: client, type: 'shape', x: -360, y: -275, width: 240, height: 84, zIndex: 10,
            data: { shape: 'rounded', text: _t('wb.tpl.arch.n1'), fill: 'rgba(56, 139, 253, 0.22)', stroke: '#5CB8F6', strokeWidth: 2, strokeStyle: 'solid', fontSize: 15, textColor: '#EEF4FC' },
          },
          {
            id: gw, type: 'shape', x: 110, y: -275, width: 240, height: 84, zIndex: 11,
            data: { shape: 'rounded', text: _t('wb.tpl.arch.n2'), fill: 'rgba(56, 139, 253, 0.22)', stroke: '#5CB8F6', strokeWidth: 2, strokeStyle: 'solid', fontSize: 15, textColor: '#EEF4FC' },
          },
          {
            id: svcA, type: 'shape', x: -320, y: -60, width: 250, height: 90, zIndex: 12,
            data: { shape: 'rounded', text: _t('wb.tpl.arch.n3'), fill: 'rgba(139, 92, 246, 0.22)', stroke: '#A78BFA', strokeWidth: 2, strokeStyle: 'solid', fontSize: 15, textColor: '#EEF4FC' },
          },
          {
            id: svcB, type: 'shape', x: 90, y: -60, width: 250, height: 90, zIndex: 13,
            data: { shape: 'rounded', text: _t('wb.tpl.arch.n4'), fill: 'rgba(139, 92, 246, 0.22)', stroke: '#A78BFA', strokeWidth: 2, strokeStyle: 'solid', fontSize: 15, textColor: '#EEF4FC' },
          },
          {
            id: db, type: 'shape', x: -320, y: 160, width: 250, height: 84, zIndex: 14,
            data: { shape: 'rounded', text: _t('wb.tpl.arch.n5'), fill: 'rgba(16, 185, 129, 0.2)', stroke: '#4AD2A2', strokeWidth: 2, strokeStyle: 'solid', fontSize: 15, textColor: '#EEF4FC' },
          },
          {
            id: cache, type: 'shape', x: 90, y: 160, width: 250, height: 84, zIndex: 15,
            data: { shape: 'rounded', text: _t('wb.tpl.arch.n6'), fill: 'rgba(16, 185, 129, 0.2)', stroke: '#4AD2A2', strokeWidth: 2, strokeStyle: 'solid', fontSize: 15, textColor: '#EEF4FC' },
          },
        ];
        const edges = [
          { id: tplUid('e'), fromNodeId: client, fromAnchor: 'right', toNodeId: gw, toAnchor: 'left', style: 'straight', color: '#5CB8F6', strokeWidth: 2, dashed: false, arrowEnd: true, label: 'HTTPS / IPC' },
          { id: tplUid('e'), fromNodeId: gw, fromAnchor: 'bottom', toNodeId: svcA, toAnchor: 'top', style: 'curve', color: '#A78BFA', strokeWidth: 2, dashed: false, arrowEnd: true },
          { id: tplUid('e'), fromNodeId: gw, fromAnchor: 'bottom', toNodeId: svcB, toAnchor: 'top', style: 'curve', color: '#A78BFA', strokeWidth: 2, dashed: false, arrowEnd: true },
          { id: tplUid('e'), fromNodeId: svcA, fromAnchor: 'bottom', toNodeId: db, toAnchor: 'top', style: 'straight', color: '#4AD2A2', strokeWidth: 2, dashed: false, arrowEnd: true },
          { id: tplUid('e'), fromNodeId: svcB, fromAnchor: 'bottom', toNodeId: cache, toAnchor: 'top', style: 'straight', color: '#4AD2A2', strokeWidth: 2, dashed: true, arrowEnd: true },
        ];
        return { version: 1, nodes, edges, strokes: [], settings: { showGrid: true } };
      },
    },
    {
      id: 'brainstorm',
      titleKey: 'wb.tpl.mind.title',
      badgeKey: 'wb.tpl.mind.badge',
      icon: '✺',
      accent: '#5CB8F6',
      descKey: 'wb.tpl.mind.desc',
      nodeCount: 5,
      edgeCount: 4,
      build: () => {
        const root = tplUid('n');
        const b1 = tplUid('n');
        const b2 = tplUid('n');
        const b3 = tplUid('n');
        const b4 = tplUid('n');
        const nodes = [
          {
            id: root, type: 'shape', x: -120, y: -48, width: 240, height: 96, zIndex: 10,
            data: { shape: 'pill', text: _t('wb.tpl.mind.center'), fill: 'rgba(56, 139, 253, 0.28)', stroke: '#5CB8F6', strokeWidth: 2, strokeStyle: 'solid', fontSize: 20, textColor: '#F3F8FF' },
          },
          { id: b1, type: 'sticky', x: -440, y: -210, width: 224, height: 150, zIndex: 11, data: { text: _t('wb.tpl.mind.b1'), color: 'sky', fontSize: 15, attachments: [], voiceClips: [] } },
          { id: b2, type: 'sticky', x: 220, y: -210, width: 224, height: 150, zIndex: 12, data: { text: _t('wb.tpl.mind.b2'), color: 'mint', fontSize: 15, attachments: [], voiceClips: [] } },
          { id: b3, type: 'sticky', x: -440, y: 70, width: 224, height: 150, zIndex: 13, data: { text: _t('wb.tpl.mind.b3'), color: 'amber', fontSize: 15, attachments: [], voiceClips: [] } },
          { id: b4, type: 'sticky', x: 220, y: 70, width: 224, height: 150, zIndex: 14, data: { text: _t('wb.tpl.mind.b4'), color: 'violet', fontSize: 15, attachments: [], voiceClips: [] } },
        ];
        const edges = [
          { id: tplUid('e'), fromNodeId: root, fromAnchor: 'left', toNodeId: b1, toAnchor: 'right', style: 'curve', color: '#5CB8F6', strokeWidth: 2, dashed: false, arrowEnd: true },
          { id: tplUid('e'), fromNodeId: root, fromAnchor: 'right', toNodeId: b2, toAnchor: 'left', style: 'curve', color: '#4AD2A2', strokeWidth: 2, dashed: false, arrowEnd: true },
          { id: tplUid('e'), fromNodeId: root, fromAnchor: 'left', toNodeId: b3, toAnchor: 'right', style: 'curve', color: '#F5B841', strokeWidth: 2, dashed: false, arrowEnd: true },
          { id: tplUid('e'), fromNodeId: root, fromAnchor: 'right', toNodeId: b4, toAnchor: 'left', style: 'curve', color: '#A78BFA', strokeWidth: 2, dashed: false, arrowEnd: true },
        ];
        return { version: 1, nodes, edges, strokes: [], settings: { showGrid: true } };
      },
    },
    {
      id: 'meeting',
      titleKey: 'wb.tpl.meeting.title',
      badgeKey: 'wb.tpl.meeting.badge',
      icon: '☰',
      accent: '#F5B841',
      descKey: 'wb.tpl.meeting.desc',
      nodeCount: 6,
      edgeCount: 0,
      build: () => {
        const nodes = [
          { id: tplUid('n'), type: 'frame', x: -500, y: -270, width: 1000, height: 560, zIndex: 1, data: frameStyleData(_t('wb.tpl.meeting.frame', { date: todayDateLabel() }), 3) },
          {
            id: tplUid('n'), type: 'markdown', x: -468, y: -230, width: 440, height: 250, zIndex: 10,
            data: {
              title: _t('wb.tpl.meeting.mdTitle'),
              accent: '#5CB8F6',
              markdown: _t('wb.tpl.meeting.mdBody'),
            },
          },
          {
            id: tplUid('n'), type: 'checklist', x: 12, y: -230, width: 452, height: 250, zIndex: 11,
            data: {
              title: _t('wb.tpl.meeting.cTitle'),
              accent: '#4AD2A2',
              items: [
                { id: tplUid('ci'), text: _t('wb.tpl.meeting.c1'), done: false },
                { id: tplUid('ci'), text: _t('wb.tpl.meeting.c2'), done: false },
                { id: tplUid('ci'), text: _t('wb.tpl.meeting.c3'), done: false },
              ],
            },
          },
          { id: tplUid('n'), type: 'sticky', x: -468, y: 52, width: 288, height: 200, zIndex: 12, data: { text: _t('wb.tpl.meeting.s1'), color: 'amber', fontSize: 15, attachments: [], voiceClips: [] } },
          { id: tplUid('n'), type: 'sticky', x: -146, y: 52, width: 288, height: 200, zIndex: 13, data: { text: _t('wb.tpl.meeting.s2'), color: 'rose', fontSize: 15, attachments: [], voiceClips: [] } },
          { id: tplUid('n'), type: 'sticky', x: 176, y: 52, width: 288, height: 200, zIndex: 14, data: { text: _t('wb.tpl.meeting.s3'), color: 'violet', fontSize: 15, attachments: [], voiceClips: [] } },
        ];
        return { version: 1, nodes, edges: [], strokes: [], settings: { showGrid: true } };
      },
    },
    {
      id: 'retro',
      titleKey: 'wb.tpl.retro.title',
      badgeKey: 'wb.tpl.retro.badge',
      icon: '⊞',
      accent: '#F4729B',
      descKey: 'wb.tpl.retro.desc',
      nodeCount: 8,
      edgeCount: 0,
      build: () => {
        const nodes = [
          { id: tplUid('n'), type: 'frame', x: -480, y: -310, width: 460, height: 290, zIndex: 1, data: frameStyleData(_t('wb.tpl.retro.f1'), 2) },
          { id: tplUid('n'), type: 'frame', x: 20, y: -310, width: 460, height: 290, zIndex: 2, data: frameStyleData(_t('wb.tpl.retro.f2'), 4) },
          { id: tplUid('n'), type: 'frame', x: -480, y: 20, width: 460, height: 290, zIndex: 3, data: frameStyleData(_t('wb.tpl.retro.f3'), 1) },
          { id: tplUid('n'), type: 'frame', x: 20, y: 20, width: 460, height: 290, zIndex: 4, data: frameStyleData(_t('wb.tpl.retro.f4'), 3) },
          { id: tplUid('n'), type: 'sticky', x: -446, y: -268, width: 224, height: 168, zIndex: 10, data: { text: _t('wb.tpl.retro.s1'), color: 'mint', fontSize: 15, attachments: [], voiceClips: [] } },
          { id: tplUid('n'), type: 'sticky', x: 54, y: -268, width: 224, height: 168, zIndex: 11, data: { text: _t('wb.tpl.retro.s2'), color: 'rose', fontSize: 15, attachments: [], voiceClips: [] } },
          { id: tplUid('n'), type: 'sticky', x: -446, y: 62, width: 224, height: 168, zIndex: 12, data: { text: _t('wb.tpl.retro.s3'), color: 'sky', fontSize: 15, attachments: [], voiceClips: [] } },
          { id: tplUid('n'), type: 'sticky', x: 54, y: 62, width: 224, height: 168, zIndex: 13, data: { text: _t('wb.tpl.retro.s4'), color: 'amber', fontSize: 15, attachments: [], voiceClips: [] } },
        ];
        return { version: 1, nodes, edges: [], strokes: [], settings: { showGrid: true } };
      },
    },
  ];

  function getTemplates() {
    return WB_TEMPLATES.map((t) => ({
      id: t.id,
      title: _t(t.titleKey),
      badge: _t(t.badgeKey),
      icon: t.icon,
      accent: t.accent,
      description: _t(t.descKey),
      nodeCount: t.nodeCount,
      edgeCount: t.edgeCount,
    }));
  }

  function fmtRelDate(ts) {
    const n = Number(ts || 0);
    if (!n) return _t('common.justNow');
    const d = new Date(n);
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const diffDays = Math.floor((startToday - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    if (diffDays <= 0) return _t('wb.todayTime', { time: `${hh}:${mm}` });
    if (diffDays === 1) return _t('wb.yesterdayTime', { time: `${hh}:${mm}` });
    if (diffDays < 7) return _t('wb.daysAgo', { n: diffDays });
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function timeGroupKey(ts) {
    const n = Number(ts || 0);
    if (!n) return { key: 'earlier', label: _t('wb.grpEarlier'), order: 4 };
    const d = new Date(n);
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startItem = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diffDays = Math.floor((startToday - startItem) / 86400000);
    if (diffDays <= 0) return { key: 'today', label: _t('wb.grpToday'), order: 0 };
    if (diffDays === 1) return { key: 'yesterday', label: _t('wb.grpYesterday'), order: 1 };
    if (diffDays < 7) return { key: 'week', label: _t('wb.grpWeek'), order: 2 };
    if (diffDays < 30) return { key: 'month', label: _t('wb.grpMonth'), order: 3 };
    return { key: 'earlier', label: _t('wb.grpEarlier'), order: 4 };
  }

  function anchorPoint(node, side) {
    const x = Number(node.x || 0), y = Number(node.y || 0);
    const w = Math.max(20, Number(node.width || 180)), h = Math.max(20, Number(node.height || 100));
    switch (side) {
      case 'top': return { x: x + w * 0.5, y };
      case 'right': return { x: x + w, y: y + h * 0.5 };
      case 'bottom': return { x: x + w * 0.5, y: y + h };
      case 'left': return { x, y: y + h * 0.5 };
      default: return { x: x + w * 0.5, y: y + h * 0.5 };
    }
  }

  function nearestAnchorSide(node, wx, wy) {
    const sides = ['top', 'right', 'bottom', 'left'];
    let best = 'left', bestDist = Infinity;
    for (const s of sides) {
      const p = anchorPoint(node, s);
      const d = Math.hypot(p.x - wx, p.y - wy);
      if (d < bestDist) { bestDist = d; best = s; }
    }
    return best;
  }

  function anchorNormal(side) {
    switch (side) {
      case 'top': return { dx: 0, dy: -1 };
      case 'right': return { dx: 1, dy: 0 };
      case 'bottom': return { dx: 0, dy: 1 };
      case 'left': return { dx: -1, dy: 0 };
      default: return { dx: 0, dy: 0 };
    }
  }

  function buildEdgeSvgGeometry(edge, nodeById) {
    const a = nodeById.get(edge.fromNodeId);
    const b = nodeById.get(edge.toNodeId);
    if (!a || !b) return null;
    const p1 = anchorPoint(a, edge.fromAnchor || 'right');
    const p2 = anchorPoint(b, edge.toAnchor || 'left');
    const style = edge.style || 'curve';

    let d = '';
    let mid = { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 };
    let c1 = null;
    let c2 = null;
    let poly = null;
    let endAngle = Math.atan2(p2.y - p1.y, p2.x - p1.x);

    if (style === 'straight') {
      d = `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`;
      poly = [p1, p2];
      endAngle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    } else if (style === 'orthogonal') {
      const n1 = anchorNormal(edge.fromAnchor || 'right');
      const n2 = anchorNormal(edge.toAnchor || 'left');
      const stub = 26;
      const s1 = { x: p1.x + n1.dx * stub, y: p1.y + n1.dy * stub };
      const s2 = { x: p2.x + n2.dx * stub, y: p2.y + n2.dy * stub };
      const mx = (s1.x + s2.x) * 0.5, my = (s1.y + s2.y) * 0.5;
      if (Math.abs(n1.dx) > 0) {
        poly = [p1, s1, { x: mx, y: s1.y }, { x: mx, y: s2.y }, s2, p2];
        d = `M ${p1.x} ${p1.y} L ${s1.x} ${s1.y} L ${mx} ${s1.y} L ${mx} ${s2.y} L ${s2.x} ${s2.y} L ${p2.x} ${p2.y}`;
        mid = { x: mx, y: (s1.y + s2.y) * 0.5 };
      } else {
        poly = [p1, s1, { x: s1.x, y: my }, { x: s2.x, y: my }, s2, p2];
        d = `M ${p1.x} ${p1.y} L ${s1.x} ${s1.y} L ${s1.x} ${my} L ${s2.x} ${my} L ${s2.x} ${s2.y} L ${p2.x} ${p2.y}`;
        mid = { x: (s1.x + s2.x) * 0.5, y: my };
      }
      if (Math.hypot(p2.x - s2.x, p2.y - s2.y) > 0.01) {
        endAngle = Math.atan2(p2.y - s2.y, p2.x - s2.x);
      }
    } else {
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const offset = clamp(dist * 0.36, 40, 220);
      const n1 = anchorNormal(edge.fromAnchor || 'right');
      const n2 = anchorNormal(edge.toAnchor || 'left');
      const c1x = p1.x + n1.dx * offset, c1y = p1.y + n1.dy * offset;
      const c2x = p2.x + n2.dx * offset, c2y = p2.y + n2.dy * offset;
      c1 = { x: c1x, y: c1y };
      c2 = { x: c2x, y: c2y };
      d = `M ${p1.x} ${p1.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
      mid = {
        x: 0.125 * p1.x + 0.375 * c1x + 0.375 * c2x + 0.125 * p2.x,
        y: 0.125 * p1.y + 0.375 * c1y + 0.375 * c2y + 0.125 * p2.y,
      };
      if (Math.hypot(p2.x - c2x, p2.y - c2y) > 0.01) {
        endAngle = Math.atan2(p2.y - c2y, p2.x - c2x);
      }
    }
    return { d, mid, p1, p2, style, c1, c2, poly, endAngle };
  }

  function buildStrokePath(points) {
    if (!Array.isArray(points) || points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x} ${points[0].y} l 0.1 0.1`;
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length - 1; i++) {
      const mx = (points[i].x + points[i + 1].x) * 0.5;
      const my = (points[i].y + points[i + 1].y) * 0.5;
      d += ` Q ${points[i].x} ${points[i].y} ${mx} ${my}`;
    }
    const last = points[points.length - 1];
    d += ` L ${last.x} ${last.y}`;
    return d;
  }

  function distPointToSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-4) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function strokeHitTest(stroke, wx, wy, radius) {
    const pts = stroke.points || [];
    const hitR = radius + Number(stroke.width || 3) * 0.5;
    if (pts.length === 1) return Math.hypot(pts[0].x - wx, pts[0].y - wy) <= hitR;
    for (let i = 0; i < pts.length - 1; i++) {
      if (distPointToSeg(wx, wy, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= hitR) return true;
    }
    return false;
  }

  function computeDocBounds(doc) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of doc.nodes) {
      const x = Number(n.x || 0), y = Number(n.y || 0);
      const w = Math.max(20, Number(n.width || 180)), h = Math.max(20, Number(n.height || 100));
      if (x < minX) minX = x; if (y < minY) minY = y;
      if (x + w > maxX) maxX = x + w; if (y + h > maxY) maxY = y + h;
    }
    for (const s of doc.strokes) {
      for (const p of (s.points || [])) {
        if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y;
      }
    }
    if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 800, maxY: 500, empty: true };
    return { minX, minY, maxX, maxY, empty: false };
  }

  function safeCssColor(raw, fallback) {
    const s = String(raw ?? '').trim();
    if (!s) return fallback;
    if (s === 'transparent' || s === 'none') return s;
    if (/^#[0-9a-fA-F]{3,8}$/.test(s)) return s;
    if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/.test(s)) return s;
    if (/^hsla?\(\s*\d{1,3}(?:\.\d+)?\s*,\s*\d{1,3}%?\s*,\s*\d{1,3}%?(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/.test(s)) return s;
    return fallback;
  }

  function safeCssAlign(raw, fallback = 'left') {
    const s = String(raw ?? '').trim().toLowerCase();
    return s === 'left' || s === 'center' || s === 'right' || s === 'justify' ? s : fallback;
  }

  function safeNum(raw, fallback, min = -1e7, max = 1e7) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function safeImgDataUrl(raw) {
    const s = String(raw ?? '').trim();
    return /^data:image\/(?:png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i.test(s) ? s : '';
  }

  function buildMiniSvgPreview(wb) {
    const doc = normalizeDoc(wb.doc_json);
    if (doc.nodes.length === 0 && doc.strokes.length === 0) {
      return `<svg class="wb-empty-art" viewBox="0 0 220 132" fill="none" aria-hidden="true">
        <ellipse cx="144" cy="64" rx="58" ry="44" fill="rgba(96,165,250,0.12)"/>
        <ellipse cx="68" cy="56" rx="46" ry="36" fill="rgba(245,184,65,0.10)"/>
        <path d="M92 52 C 108 52, 108 46, 122 46" stroke="rgba(148,163,184,0.34)" stroke-width="1.25" stroke-dasharray="3.2 2.8" stroke-linecap="round"/>
        <path d="M124 84 C 106 94, 96 96, 84 96" stroke="rgba(74,210,162,0.34)" stroke-width="1.25" stroke-dasharray="3.2 2.8" stroke-linecap="round"/>
        <rect x="46" y="34" width="46" height="36" rx="6" fill="rgba(245,198,86,0.16)" stroke="rgba(245,198,86,0.35)" stroke-width="1"/>
        <rect x="122" y="28" width="54" height="56" rx="7" fill="rgba(147,197,253,0.11)" stroke="rgba(147,197,253,0.3)" stroke-width="1"/>
        <rect x="52" y="84" width="34" height="22" rx="11" fill="rgba(74,210,162,0.12)" stroke="rgba(74,210,162,0.32)" stroke-width="1"/>
      </svg>`;
    }
    const bounds = computeDocBounds(doc);
    const pad = 48;
    const vx = bounds.minX - pad, vy = bounds.minY - pad;
    const vw = Math.max(240, bounds.maxX - bounds.minX + pad * 2);
    const vh = Math.max(150, bounds.maxY - bounds.minY + pad * 2);
    const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
    let svg = `<svg class="wb-mini-svg" viewBox="${vx} ${vy} ${vw} ${vh}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">`;
    for (const n of doc.nodes) {
      if (n.type !== 'frame') continue;
      const fx = safeNum(n.x, 0), fy = safeNum(n.y, 0);
      const fw = safeNum(n.width, 240, 24, 50000), fh = safeNum(n.height, 160, 24, 50000);
      const ftint = safeCssColor(n.data?.tint, 'rgba(148,163,184,0.08)');
      const fborder = safeCssColor(n.data?.border, 'rgba(148,163,184,0.35)');
      svg += `<rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" rx="12" fill="${ftint}" stroke="${fborder}" stroke-width="${Math.max(2, vw * 0.003)}"/>`;
    }
    for (const e of doc.edges) {
      const geo = buildEdgeSvgGeometry(e, nodeById);
      if (geo) svg += `<path d="${geo.d}" fill="none" stroke="${safeCssColor(e.color, '#7FA6D8')}" stroke-opacity="0.72" stroke-width="${Math.max(2.5, vw * 0.004)}"/>`;
    }
    for (const n of doc.nodes) {
      if (n.type === 'frame') continue;
      const x = safeNum(n.x, 0), y = safeNum(n.y, 0);
      const w = safeNum(n.width, 180, 24, 50000), h = safeNum(n.height, 100, 18, 50000);
      let fill = 'rgba(51, 65, 85, 0.78)', stroke = 'rgba(148, 163, 184, 0.35)';
      if (n.type === 'sticky') { const pal = STICKY_PALETTES[n.data?.color] || STICKY_PALETTES.amber; fill = pal.swatch + '36'; stroke = pal.swatch; }
      else if (n.type === 'shape') { fill = n.data?.fill && n.data.fill !== 'transparent' ? safeCssColor(n.data.fill, 'rgba(59,130,246,0.18)') : 'rgba(59,130,246,0.18)'; stroke = safeCssColor(n.data?.stroke, '#60A5FA'); }
      else if (n.type === 'image') { fill = 'rgba(99, 102, 241, 0.25)'; stroke = 'rgba(165, 180, 252, 0.5)'; }
      else if (n.type === 'markdown' || n.type === 'note_ref') { fill = 'rgba(30, 41, 59, 0.9)'; stroke = safeCssColor(n.data?.accent, '#58A6FF'); }
      else if (n.type === 'checklist') { fill = 'rgba(16, 185, 129, 0.18)'; stroke = '#34D399'; }
      else if (n.type === 'text') { fill = 'rgba(226, 232, 240, 0.22)'; stroke = 'none'; }
      if (n.type === 'shape' && n.data?.shape === 'ellipse') {
        svg += `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${Math.max(2, vw * 0.003)}"/>`;
      } else if (n.type === 'shape' && n.data?.shape === 'diamond') {
        svg += `<polygon points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${Math.max(2, vw * 0.003)}"/>`;
      } else {
        svg += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${n.type === 'shape' && n.data?.shape === 'pill' ? h / 2 : 10}" fill="${fill}" stroke="${stroke}" stroke-width="${Math.max(2, vw * 0.003)}"/>`;
      }
    }
    for (const s of doc.strokes) {
      const d = buildStrokePath(s.points);
      if (d) svg += `<path d="${d}" fill="none" stroke="${safeCssColor(s.color, '#38BDF8')}" stroke-opacity="${safeNum(s.opacity, 0.85, 0.05, 1)}" stroke-width="${safeNum(s.width, 4, 1, 64)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    return svg + '</svg>';
  }

  function generateCanvasThumbnail(doc, worldEl) {
    try {
      const norm = doc && Array.isArray(doc.nodes) ? doc : createEmptyDoc();
      if (norm.nodes.length === 0 && norm.strokes.length === 0) return '';
      const W = 440, H = 270;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';

      // Dark obsidian dot-grid background matching Desktop thumbnail style
      ctx.fillStyle = '#1B1D24';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      for (let gx = 12; gx < W; gx += 16) {
        for (let gy = 12; gy < H; gy += 16) {
          ctx.fillRect(gx, gy, 1.2, 1.2);
        }
      }

      const bounds = computeDocBounds(norm);
      const pad = 36;
      const bw = Math.max(120, bounds.maxX - bounds.minX + pad * 2);
      const bh = Math.max(80, bounds.maxY - bounds.minY + pad * 2);
      const scale = Math.min((W - 28) / bw, (H - 24) / bh);
      const ox = (W - bw * scale) * 0.5 - (bounds.minX - pad) * scale;
      const oy = (H - bh * scale) * 0.5 - (bounds.minY - pad) * scale;
      const tx = (x) => x * scale + ox;
      const ty = (y) => y * scale + oy;

      const drawRoundedRect = (x, y, w, h, r) => {
        const rr = Math.min(r, w * 0.5, h * 0.5);
        ctx.beginPath();
        ctx.moveTo(x + rr, y);
        ctx.arcTo(x + w, y, x + w, y + h, rr);
        ctx.arcTo(x + w, y + h, x, y + h, rr);
        ctx.arcTo(x, y + h, x, y, rr);
        ctx.arcTo(x, y, x + w, y, rr);
        ctx.closePath();
      };

      const sorted = norm.nodes.slice().sort((a, b) => {
        if ((a.type === 'frame') !== (b.type === 'frame')) return a.type === 'frame' ? -1 : 1;
        return Number(a.zIndex || 0) - Number(b.zIndex || 0);
      });

      // 1. Frames first
      for (const n of sorted) {
        if (n.type !== 'frame') continue;
        const x = tx(n.x), y = ty(n.y), w = Math.max(4, n.width * scale), h = Math.max(4, n.height * scale);
        drawRoundedRect(x, y, w, h, Math.max(3, 10 * scale));
        ctx.fillStyle = n.data?.tint || 'rgba(92, 184, 246, 0.08)';
        ctx.fill();
        ctx.strokeStyle = n.data?.border || 'rgba(92, 184, 246, 0.36)';
        ctx.lineWidth = Math.max(1, 1.5 * scale);
        ctx.stroke();
      }

      // 2. Edges
      const nodeById = new Map(norm.nodes.map((n) => [n.id, n]));
      for (const e of norm.edges) {
        const geo = buildEdgeSvgGeometry(e, nodeById);
        if (!geo) continue;
        ctx.save();
        ctx.strokeStyle = e.color || '#7FA6D8';
        ctx.lineWidth = Math.max(1.2, Number(e.strokeWidth || 2) * scale);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tx(geo.p1.x), ty(geo.p1.y));
        ctx.lineTo(tx(geo.p2.x), ty(geo.p2.y));
        ctx.stroke();
        ctx.restore();
      }

      // 3. Nodes (including hydrated images & crisp text snippets)
      for (const n of sorted) {
        if (n.type === 'frame') continue;
        const x = tx(n.x), y = ty(n.y);
        const w = Math.max(6, Number(n.width || 180) * scale);
        const h = Math.max(5, Number(n.height || 100) * scale);
        const d = n.data || {};

        if (n.type === 'image') {
          const rad = d.rounded !== false ? Math.max(3, 10 * scale) : 0;
          ctx.save();
          drawRoundedRect(x, y, w, h, rad);
          ctx.fillStyle = '#141720';
          ctx.fill();
          ctx.clip();
          const imgEl = worldEl?.querySelector?.(`.wbc-node[data-node-id="${CSS.escape(n.id)}"] img.wbc-img-el`);
          if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
            const ir = imgEl.naturalWidth / Math.max(1, imgEl.naturalHeight);
            const br = w / Math.max(1, h);
            let dw = w, dh = h, dx = x, dy = y;
            if (ir > br) { dh = w / ir; dy = y + (h - dh) * 0.5; }
            else { dw = h * ir; dx = x + (w - dw) * 0.5; }
            try { ctx.drawImage(imgEl, dx, dy, dw, dh); } catch {}
          } else {
            ctx.fillStyle = 'rgba(99, 102, 241, 0.24)';
            ctx.fillRect(x, y, w, h);
          }
          ctx.restore();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
          ctx.lineWidth = 1;
          drawRoundedRect(x, y, w, h, rad);
          ctx.stroke();
          continue;
        }

        let fill = 'rgba(34, 41, 56, 0.9)', stroke = 'rgba(148, 163, 184, 0.35)', txtColor = '#E2E8F0';
        if (n.type === 'sticky') {
          const pal = STICKY_PALETTES[d.color] || STICKY_PALETTES.amber;
          fill = pal.swatch + '3B'; stroke = pal.swatch + '99'; txtColor = pal.text;
        } else if (n.type === 'shape') {
          fill = d.fill && d.fill !== 'transparent' ? d.fill : 'rgba(59,130,246,0.22)';
          stroke = d.stroke || '#60A5FA';
          txtColor = d.textColor || '#EDF2FA';
        } else if (n.type === 'checklist') {
          fill = 'rgba(22, 34, 34, 0.92)'; stroke = '#34D39988';
        } else if (n.type === 'markdown' || n.type === 'note_ref' || n.type === 'code' || n.type === 'link') {
          fill = 'rgba(24, 30, 42, 0.92)'; stroke = (d.accent || '#58A6FF') + '88';
        } else if (n.type === 'text') {
          fill = 'transparent'; stroke = 'transparent'; txtColor = d.color || '#EDF2FA';
        }

        if (n.type === 'shape' && d.shape === 'ellipse') {
          ctx.beginPath();
          ctx.ellipse(x + w * 0.5, y + h * 0.5, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
          ctx.fillStyle = fill; ctx.fill();
          ctx.strokeStyle = stroke; ctx.lineWidth = Math.max(1, 1.5 * scale); ctx.stroke();
        } else if (n.type === 'shape' && d.shape === 'diamond') {
          ctx.beginPath();
          ctx.moveTo(x + w * 0.5, y); ctx.lineTo(x + w, y + h * 0.5);
          ctx.lineTo(x + w * 0.5, y + h); ctx.lineTo(x, y + h * 0.5);
          ctx.closePath();
          ctx.fillStyle = fill; ctx.fill();
          ctx.strokeStyle = stroke; ctx.lineWidth = Math.max(1, 1.5 * scale); ctx.stroke();
        } else if (fill !== 'transparent' || stroke !== 'transparent') {
          const rad = n.type === 'shape' && d.shape === 'pill' ? h * 0.5 : Math.max(3, 9 * scale);
          drawRoundedRect(x, y, w, h, rad);
          if (fill !== 'transparent') { ctx.fillStyle = fill; ctx.fill(); }
          if (stroke !== 'transparent') { ctx.strokeStyle = stroke; ctx.lineWidth = Math.max(1, 1.4 * scale); ctx.stroke(); }
        }

        const label = String(d.text || d.title || '').trim();
        if (label && w >= 18 && h >= 10) {
          const fs = clamp(Math.round((d.fontSize || 14) * scale), 6, 15);
          ctx.save();
          ctx.fillStyle = txtColor;
          ctx.font = `600 ${fs}px -apple-system, BlinkMacSystemFont, sans-serif`;
          ctx.textBaseline = 'top';
          const padIn = Math.max(3, 8 * scale);
          const snippet = label.split('\n')[0].slice(0, 18);
          if (n.type === 'shape') {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(snippet, x + w * 0.5, y + h * 0.5, Math.max(8, w - padIn * 2));
          } else {
            ctx.textAlign = 'left';
            ctx.fillText(snippet, x + padIn, y + padIn, Math.max(8, w - padIn * 2));
          }
          ctx.restore();
        }
      }

      // 4. Freehand strokes on top (matching live canvas z-order!)
      for (const s of norm.strokes) {
        const pts = s.points || [];
        if (pts.length === 0) continue;
        ctx.save();
        ctx.strokeStyle = s.color || '#38BDF8';
        ctx.globalAlpha = s.tool === 'highlighter' ? (s.opacity || 0.36) : (s.opacity || 0.95);
        ctx.lineWidth = Math.max(1.5, Number(s.width || 3) * scale);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(tx(pts[0].x), ty(pts[0].y));
        if (pts.length === 1) {
          ctx.lineTo(tx(pts[0].x) + 0.5, ty(pts[0].y) + 0.5);
        } else {
          for (let i = 1; i < pts.length - 1; i++) {
            const mx = (pts[i].x + pts[i + 1].x) * 0.5;
            const my = (pts[i].y + pts[i + 1].y) * 0.5;
            ctx.quadraticCurveTo(tx(pts[i].x), ty(pts[i].y), tx(mx), ty(my));
          }
          const last = pts[pts.length - 1];
          ctx.lineTo(tx(last.x), ty(last.y));
        }
        ctx.stroke();
        ctx.restore();
      }

      try {
        const webp = canvas.toDataURL('image/webp', 0.82);
        if (webp && webp.startsWith('data:image/webp')) return webp;
      } catch {}
      return canvas.toDataURL('image/png');
    } catch {
      return '';
    }
  }

  function extractBoardSearchText(wb) {
    let text = String(wb.title || '');
    if (wb.doc_json) {
      const doc = normalizeDoc(wb.doc_json);
      for (const n of doc.nodes) {
        const d = n.data || {};
        if (d.title) text += ' ' + d.title;
        if (d.text) text += ' ' + d.text;
        if (d.markdown) text += ' ' + d.markdown;
        if (d.note) text += ' ' + d.note;
        if (d.excerpt) text += ' ' + d.excerpt;
        if (Array.isArray(d.items)) { for (const it of d.items) text += ' ' + (it.text || it.title || ''); }
      }
    }
    return text.toLowerCase();
  }

  // ==================== EXPORT & CONFLICT DIFF PURE HELPERS ====================
  function escXml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeExportFilename(title, ext) {
    const clean = String(title || _t('common.untitledBoard'))
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'racoon-whiteboard';
    return `${clean}.${ext}`;
  }

  function parseLinearGradientHexPair(cssBg, fallbackA = '#3D331B', fallbackB = '#312814') {
    const m = String(cssBg || '').match(/#[0-9a-fA-F]{6}/g);
    if (m && m.length >= 2) return [m[0], m[1]];
    if (m && m.length === 1) return [m[0], m[0]];
    return [fallbackA, fallbackB];
  }

  function computeExportViewBox(doc, pad = 48) {
    const norm = doc && Array.isArray(doc.nodes) ? doc : createEmptyDoc();
    const bounds = computeDocBounds(norm);
    if (bounds.empty) {
      return { vx: 0, vy: 0, vw: 1200, vh: 800, empty: true };
    }
    const vx = Math.floor(bounds.minX - pad);
    const vy = Math.floor(bounds.minY - pad);
    const vw = Math.max(240, Math.ceil(bounds.maxX - bounds.minX + pad * 2));
    const vh = Math.max(160, Math.ceil(bounds.maxY - bounds.minY + pad * 2));
    return { vx, vy, vw, vh, empty: false };
  }

  function wrapCanvasLines(ctx, text, maxWidth, maxLines = 64) {
    const raw = String(text ?? '').replace(/\r\n/g, '\n');
    if (!raw) return [];
    const safeW = Math.max(16, Number(maxWidth || 100));
    const paragraphs = raw.split('\n');
    const out = [];
    let truncated = false;
    for (let p = 0; p < paragraphs.length; p++) {
      const para = paragraphs[p];
      if (!para) {
        out.push('');
        if (out.length >= maxLines) { truncated = p < paragraphs.length - 1; break; }
        continue;
      }
      let cur = '';
      for (const ch of Array.from(para)) {
        const next = cur + ch;
        if (cur && ctx.measureText(next).width > safeW) {
          out.push(cur);
          if (out.length >= maxLines) { truncated = true; cur = ''; break; }
          cur = ch === ' ' ? '' : ch;
        } else {
          cur = next;
        }
      }
      if (truncated) break;
      if (cur || para.length === 0) {
        out.push(cur);
        if (out.length >= maxLines) { truncated = p < paragraphs.length - 1; break; }
      }
    }
    if (truncated && out.length > 0) {
      let last = out[out.length - 1];
      while (last.length > 1 && ctx.measureText(last + '…').width > safeW) {
        last = last.slice(0, -1);
      }
      out[out.length - 1] = last + '…';
    }
    return out;
  }

  function wrapSvgLines(text, maxWidth, fontSize = 14, maxLines = 48) {
    const raw = String(text ?? '').replace(/\r\n/g, '\n');
    if (!raw) return [];
    const safeW = Math.max(20, Number(maxWidth || 120));
    const fs = Math.max(8, Number(fontSize || 14));
    const charW = (ch) => {
      const code = ch.charCodeAt(0);
      if (code > 255) return fs * 1.02;
      if (ch === 'i' || ch === 'l' || ch === 'I' || ch === '.' || ch === ',' || ch === ':' || ch === ' ') return fs * 0.36;
      if (ch >= 'A' && ch <= 'Z') return fs * 0.68;
      return fs * 0.56;
    };
    const paragraphs = raw.split('\n');
    const out = [];
    let truncated = false;
    for (let p = 0; p < paragraphs.length; p++) {
      const para = paragraphs[p];
      if (!para) {
        out.push('');
        if (out.length >= maxLines) { truncated = p < paragraphs.length - 1; break; }
        continue;
      }
      let cur = '';
      let w = 0;
      for (const ch of Array.from(para)) {
        const cw = charW(ch);
        if (cur && w + cw > safeW) {
          out.push(cur);
          if (out.length >= maxLines) { truncated = true; cur = ''; break; }
          cur = ch === ' ' ? '' : ch;
          w = ch === ' ' ? 0 : cw;
        } else {
          cur += ch;
          w += cw;
        }
      }
      if (truncated) break;
      if (cur) {
        out.push(cur);
        if (out.length >= maxLines) { truncated = p < paragraphs.length - 1; break; }
      }
    }
    if (truncated && out.length > 0) {
      const last = out[out.length - 1];
      out[out.length - 1] = (last.length > 1 ? last.slice(0, -1) : last) + '…';
    }
    return out;
  }

  function isConflictCopyTitle(title) {
    const s = String(title || '').trim();
    if (!s) return false;
    return /[（(]\s*(?:冲突副本|衝突副本|conflict\s*copy)[^）)]*[）)]\s*$/i.test(s) || /(?:冲突副本|衝突副本|conflict\s*copy)/i.test(s);
  }

  function stripConflictCopySuffix(title) {
    let s = String(title || '').trim();
    if (!s) return '';
    const parenRe = /\s*[（(]\s*(?:冲突副本|衝突副本|conflict\s*copy)[^）)]*[）)]\s*$/i;
    let prev = '';
    while (s !== prev) {
      prev = s;
      s = s.replace(parenRe, '').trim();
    }
    if (/(?:冲突副本|衝突副本|conflict\s*copy)/i.test(s)) {
      s = s.replace(/\s*[-–—·]?\s*(?:冲突副本|衝突副本|conflict\s*copy).*$/i, '').trim();
    }
    return s;
  }

  function nodeTypeLabel(type) {
    const map = {
      sticky: _t('wb.type.sticky'),
      text: _t('wb.type.text'),
      shape: _t('wb.type.shape'),
      image: _t('wb.type.image'),
      frame: _t('wb.type.frame'),
      markdown: 'Markdown',
      code: _t('wb.type.code'),
      checklist: _t('wb.type.checklist'),
      link: _t('wb.type.link'),
      note_ref: _t('wb.type.note_ref'),
      table: _t('wb.type.table'),
      timeline: _t('wb.type.timeline'),
    };
    return map[type] || String(type || _t('wb.type.element'));
  }

  function extractNodeSummaryLabel(node) {
    if (!node || typeof node !== 'object') return _t('wb.unnamedElement');
    const d = node.data || {};
    const candidates = [
      d.title,
      d.text,
      d.name,
      d.markdown,
      d.code,
      d.excerpt,
      d.note,
      d.url,
      d.description,
    ];
    for (const c of candidates) {
      const clean = String(c || '').replace(/\s+/g, ' ').trim();
      if (clean) return clean.length > 42 ? clean.slice(0, 42) + '…' : clean;
    }
    if (Array.isArray(d.items) && d.items.length > 0) {
      const first = String(d.items[0]?.text || d.items[0]?.title || '').trim();
      if (first) return `${first.slice(0, 32)}${d.items.length > 1 ? _t('wb.andMoreItems', { n: d.items.length }) : ''}`;
    }
    return `${nodeTypeLabel(node.type)} #${String(node.id || '').slice(-4)}`;
  }

  function computeBoardDiffSummary(origDoc, copyDoc) {
    const orig = normalizeDoc(origDoc);
    const copy = normalizeDoc(copyDoc);
    const origMap = new Map(orig.nodes.map((n) => [n.id, n]));
    const copyMap = new Map(copy.nodes.map((n) => [n.id, n]));

    const addedNodes = [];
    const removedNodes = [];
    const changedNodes = [];

    for (const cn of copy.nodes) {
      if (!origMap.has(cn.id)) {
        addedNodes.push({
          id: cn.id,
          type: cn.type,
          typeLabel: nodeTypeLabel(cn.type),
          label: extractNodeSummaryLabel(cn),
          node: cn,
        });
      }
    }

    for (const on of orig.nodes) {
      if (!copyMap.has(on.id)) {
        removedNodes.push({
          id: on.id,
          type: on.type,
          typeLabel: nodeTypeLabel(on.type),
          label: extractNodeSummaryLabel(on),
          node: on,
        });
        continue;
      }
      const cn = copyMap.get(on.id);
      const reasons = [];
      if (on.type !== cn.type) reasons.push(_t('wb.diff.type'));
      const dx = Math.abs(Number(cn.x || 0) - Number(on.x || 0));
      const dy = Math.abs(Number(cn.y || 0) - Number(on.y || 0));
      if (dx > 2 || dy > 2) reasons.push(_t('wb.diff.pos'));
      const dw = Math.abs(Number(cn.width || 0) - Number(on.width || 0));
      const dh = Math.abs(Number(cn.height || 0) - Number(on.height || 0));
      if (dw > 2 || dh > 2) reasons.push(_t('wb.diff.size'));
      let dataDiff = false;
      try {
        dataDiff = JSON.stringify(on.data || {}) !== JSON.stringify(cn.data || {});
      } catch {
        dataDiff = true;
      }
      if (dataDiff) reasons.push(_t('wb.diff.content'));
      if (Boolean(on.locked) !== Boolean(cn.locked)) reasons.push(cn.locked ? _t('wb.diff.locked') : _t('wb.diff.unlocked'));

      if (reasons.length > 0) {
        changedNodes.push({
          id: cn.id,
          type: cn.type,
          typeLabel: nodeTypeLabel(cn.type),
          label: extractNodeSummaryLabel(cn),
          reasons,
          origNode: on,
          copyNode: cn,
        });
      }
    }

    const edgeDelta = copy.edges.length - orig.edges.length;
    const strokeDelta = copy.strokes.length - orig.strokes.length;
    let edgesChanged = edgeDelta !== 0;
    if (!edgesChanged) {
      try { edgesChanged = JSON.stringify(orig.edges) !== JSON.stringify(copy.edges); } catch { edgesChanged = true; }
    }
    let strokesChanged = strokeDelta !== 0;
    if (!strokesChanged) {
      try { strokesChanged = JSON.stringify(orig.strokes) !== JSON.stringify(copy.strokes); } catch { strokesChanged = true; }
    }

    return {
      addedNodes,
      removedNodes,
      changedNodes,
      edgeDelta,
      strokeDelta,
      origEdgeCount: orig.edges.length,
      copyEdgeCount: copy.edges.length,
      edgesChanged,
      origStrokeCount: orig.strokes.length,
      copyStrokeCount: copy.strokes.length,
      strokesChanged,
      origNodeCount: orig.nodes.length,
      copyNodeCount: copy.nodes.length,
      totalChanges: addedNodes.length + removedNodes.length + changedNodes.length + (edgesChanged ? 1 : 0) + (strokesChanged ? 1 : 0),
    };
  }

  // ==================== CONTROLLER ====================
  function createController(deps) {
    const {
      state, escHtml, escJsAttr, sanitizeHttpUrl, fmtDate, renderMarkdown, loadEncryptedAssetUrl,
      decryptAssetBlob, uploadEncryptedWbAsset, wbUploads, pushMutation, updateCounts,
      showToast, openModal, openActionSheet, closeModal, openImgLightbox,
      switchTab, isMobileView, updateMobileHeader, getDeviceLabel,
      publishBoardIndexEvent, renderSyncingStageHtml, getSearchInputEl,
      openNoteByHash, getAppViewEl, getMountEl,
    } = deps;

    const ui = {
      sidebarOpen: true,
      category: 'all',
      layout: 'grid',
      search: '',
      activeBoardId: null,
      doc: createEmptyDoc(),
      vp: { x: 120, y: 100, zoom: 1 },
      showMinimap: true,
      tool: 'select', // 'select' | 'pan' | 'pen' | 'highlighter' | 'eraser'
      penColor: '#38BDF8',
      penWidth: 4,
      selectedNodeIds: new Set(),
      selectedEdgeId: null,
      undoStack: [],
      redoStack: [],
      pendingUndoBefore: null,
      savingState: 'saved',
      saveTimer: null,
      spacePressed: false,
      activeAudioEl: null,
      activeAudioAssetId: null,
      batchMode: false,
      batchSelectedIds: new Set(),
    };

    let stageEl = null;
    let worldEl = null;
    let marqueeEl = null;
    let minimapCanvas = null;
    let stageCleanup = null;
    let resetGestureFn = null;
    let getGestureDebugFn = null;
    let minimapRaf = 0;
    const hydratedUrlByAsset = new Map(); // assetId -> objectURL (instant zero-flicker re-render)
    const hydratedAudioUrlByAsset = new Map(); // assetId -> audio-typed objectURL (Safari/Chrome safe)
    const WB_RING_CIRC = 75.398; // 2 * Math.PI * 12
    const WB_VOICE_RING_CIRC = 37.699; // 2 * Math.PI * 6

    function resolveLocalUploadUrl(assetId) {
      if (!assetId) return '';
      return hydratedUrlByAsset.get(assetId) || wbUploads?.get?.(assetId)?.blobUrl || '';
    }

    function buildVoiceInlineRingHtml(task) {
      if (!task) return '';
      const pct = Math.max(0, Math.min(100, Math.round(task.pct || 0)));
      const dashOffset = (WB_VOICE_RING_CIRC * (1 - pct / 100)).toFixed(2);
      const isDone = task.status === 'done';
      const isErr = task.status === 'error';
      const cls = `wbc-voice-ring${isDone ? ' is-done' : ''}${isErr ? ' is-error' : ''}`;
      const title = isDone ? _t('wb.voiceSynced') : isErr ? _t('asset.failedRetry', { err: task.error || _t('asset.upFailed') }) : _t('wb.uploadingPct', { pct });
      const inner = isDone
        ? `<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2.5 6.3 2.3 2.3 4.7-4.8"/></svg>`
        : isErr
          ? `<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9.6 6a3.6 3.6 0 1 1-1-2.5M9.6 2.6v2h-2"/></svg>`
          : `<svg class="wvr-svg" viewBox="0 0 16 16" aria-hidden="true"><circle class="wvr-track" cx="8" cy="8" r="6"/><circle class="wvr-arc" cx="8" cy="8" r="6" stroke-dasharray="${WB_VOICE_RING_CIRC.toFixed(2)}" stroke-dashoffset="${dashOffset}"/></svg>`;
      return `<span class="${cls}" data-state="${escHtml(task.status)}" title="${escHtml(title)}" aria-label="${escHtml(title)}">${inner}</span>`;
    }

    function syncWbRingElement(hostEl, task, compact = false, allowRetry = true) {
      if (!hostEl) return;
      const existing = hostEl.querySelector(':scope > .img-up-ring');
      if (!task) {
        if (existing) existing.remove();
        return;
      }
      if (existing && existing.dataset.state === task.status && (task.status === 'uploading' || task.status === 'encrypting')) {
        const pct = Math.max(0, Math.min(100, Math.round(task.pct || 0)));
        const dashOffset = (WB_RING_CIRC * (1 - pct / 100)).toFixed(2);
        const title = task.status === 'encrypting' ? _t('wb.encryptingUp') : _t('asset.silentUploading', { pct });
        const arc = existing.querySelector('.iur-arc');
        if (arc) arc.setAttribute('stroke-dashoffset', dashOffset);
        const pctEl = existing.querySelector('.iur-pct');
        if (pctEl) pctEl.textContent = compact ? String(pct) : `${pct}%`;
        existing.setAttribute('title', title);
        existing.setAttribute('aria-label', title);
        return;
      }
      const html = wbUploads?.buildRingHtml?.(task, compact, allowRetry) || '';
      if (!html) return;
      if (existing) {
        existing.outerHTML = html;
      } else {
        hostEl.insertAdjacentHTML('beforeend', html);
      }
    }

    function syncWbVoicePillUploadUi(pillEl, task) {
      if (!pillEl) return;
      const existing = pillEl.querySelector('.wbc-voice-ring');
      if (!task) {
        if (existing) existing.remove();
        pillEl.classList.remove('is-up-error');
        return;
      }
      pillEl.classList.toggle('is-up-error', task.status === 'error');
      if (existing && existing.dataset.state === task.status && (task.status === 'uploading' || task.status === 'encrypting')) {
        const pct = Math.max(0, Math.min(100, Math.round(task.pct || 0)));
        const dashOffset = (WB_VOICE_RING_CIRC * (1 - pct / 100)).toFixed(2);
        const arc = existing.querySelector('.wvr-arc');
        if (arc) arc.setAttribute('stroke-dashoffset', dashOffset);
        const title = _t('wb.uploadingPct', { pct });
        existing.setAttribute('title', title);
        existing.setAttribute('aria-label', title);
        return;
      }
      const html = buildVoiceInlineRingHtml(task);
      if (existing) existing.outerHTML = html;
      else pillEl.insertAdjacentHTML('beforeend', html);
    }

    function syncWbUploadUi(taskOrNull) {
      const targetAid = taskOrNull && typeof taskOrNull === 'object' ? taskOrNull.assetId : null;
      const targetBoardId = taskOrNull && typeof taskOrNull === 'object' ? taskOrNull.boardId : null;
      if (ui.activeBoardId && worldEl) {
        const imgSel = targetAid
          ? `.wbc-image[data-wb-upload-asset="${CSS.escape(targetAid)}"]`
          : '.wbc-image[data-wb-upload-asset]';
        worldEl.querySelectorAll(imgSel).forEach((el) => {
          const aid = el.getAttribute('data-wb-upload-asset') || '';
          syncWbRingElement(el, wbUploads?.get?.(aid) || null, false, true);
        });
        const attSel = targetAid
          ? `.wbc-sticky-att-wrap[data-wb-upload-asset="${CSS.escape(targetAid)}"]`
          : '.wbc-sticky-att-wrap[data-wb-upload-asset]';
        worldEl.querySelectorAll(attSel).forEach((el) => {
          const aid = el.getAttribute('data-wb-upload-asset') || '';
          syncWbRingElement(el, wbUploads?.get?.(aid) || null, true, true);
        });
        const voiceSel = targetAid
          ? `.wbc-voice-pill[data-voice-asset="${CSS.escape(targetAid)}"]`
          : '.wbc-voice-pill[data-voice-asset]';
        worldEl.querySelectorAll(voiceSel).forEach((el) => {
          const aid = el.getAttribute('data-voice-asset') || '';
          syncWbVoicePillUploadUi(el, wbUploads?.get?.(aid) || null);
        });
        const modalVoices = document.getElementById('wbStickyVoicesList');
        if (modalVoices) {
          modalVoices.querySelectorAll(voiceSel).forEach((el) => {
            const aid = el.getAttribute('data-voice-asset') || '';
            syncWbVoicePillUploadUi(el, wbUploads?.get?.(aid) || null);
          });
        }
      } else {
        const mount = getMountEl?.();
        if (mount) {
          const cardSel = targetBoardId
            ? `.wbg-card[data-board-id="${CSS.escape(targetBoardId)}"] .wbg-preview, .wbg-list-row[data-board-id="${CSS.escape(targetBoardId)}"] .wbg-list-thumb`
            : '.wbg-card[data-board-id] .wbg-preview, .wbg-list-row[data-board-id] .wbg-list-thumb';
          mount.querySelectorAll(cardSel).forEach((host) => {
            const card = host.closest('[data-board-id]');
            const bid = card?.getAttribute('data-board-id') || '';
            const sum = bid ? wbUploads?.getBoardSummary?.(bid) : null;
            syncWbRingElement(host, sum, true, false);
          });
        }
      }
    }

    function retryAssetUpload(assetId) {
      if (!assetId || typeof wbUploads?.retry !== 'function') return;
      wbUploads.retry(assetId);
    }

    wbUploads?.onChange?.((t) => syncWbUploadUi(t));

    function destroyStageListeners() {
      if (resetGestureFn) { try { resetGestureFn(); } catch {} }
      if (stageCleanup) { stageCleanup(); stageCleanup = null; }
      resetGestureFn = null;
      getGestureDebugFn = null;
      if (minimapRaf) { cancelAnimationFrame(minimapRaf); minimapRaf = 0; }
      stageEl = null; worldEl = null; marqueeEl = null; minimapCanvas = null;
    }

    // ---- Collaborative-Safe Diff-Based Undo / Redo ----
    function computeMapDiff(beforeArr, afterArr) {
      const bList = Array.isArray(beforeArr) ? beforeArr : [];
      const aList = Array.isArray(afterArr) ? afterArr : [];
      const bMap = new Map();
      for (const it of bList) if (it?.id) bMap.set(it.id, it);
      const aMap = new Map();
      for (const it of aList) if (it?.id) aMap.set(it.id, it);
      const added = [];
      const removed = [];
      const updated = [];
      for (const [id, aItem] of aMap.entries()) {
        const bItem = bMap.get(id);
        if (!bItem) added.push(JSON.parse(JSON.stringify(aItem)));
        else if (JSON.stringify(bItem) !== JSON.stringify(aItem)) {
          updated.push({ before: JSON.parse(JSON.stringify(bItem)), after: JSON.parse(JSON.stringify(aItem)) });
        }
      }
      for (const [id, bItem] of bMap.entries()) {
        if (!aMap.has(id)) removed.push(JSON.parse(JSON.stringify(bItem)));
      }
      if (!added.length && !removed.length && !updated.length) return null;
      return { added, removed, updated };
    }

    function applyMapDiff(currentArr, diff, direction) {
      const base = Array.isArray(currentArr) ? currentArr : [];
      if (!diff) return base;
      const toRemove = new Set((direction === 'undo' ? diff.added : diff.removed).map((x) => x.id));
      const toRestore = direction === 'undo' ? diff.removed : diff.added;
      const toUpdate = new Map();
      for (const pair of diff.updated) {
        const target = direction === 'undo' ? pair.before : pair.after;
        toUpdate.set(target.id, JSON.parse(JSON.stringify(target)));
      }
      const next = [];
      const seen = new Set();
      for (const cur of base) {
        if (!cur?.id || toRemove.has(cur.id)) continue;
        next.push(toUpdate.has(cur.id) ? toUpdate.get(cur.id) : cur);
        seen.add(cur.id);
      }
      for (const item of toRestore) {
        if (!item?.id || seen.has(item.id)) continue;
        next.push(JSON.parse(JSON.stringify(item)));
        seen.add(item.id);
      }
      return next;
    }

    function computeDocDelta(beforeDoc, afterDoc) {
      if (!beforeDoc || !afterDoc) return null;
      const nodes = computeMapDiff(beforeDoc.nodes, afterDoc.nodes);
      const edges = computeMapDiff(beforeDoc.edges, afterDoc.edges);
      const strokes = computeMapDiff(beforeDoc.strokes, afterDoc.strokes);
      const sChanged = JSON.stringify(beforeDoc.settings || {}) !== JSON.stringify(afterDoc.settings || {});
      if (!nodes && !edges && !strokes && !sChanged) return null;
      const delta = {};
      if (nodes) delta.nodes = nodes;
      if (edges) delta.edges = edges;
      if (strokes) delta.strokes = strokes;
      if (sChanged) {
        delta.settingsBefore = JSON.parse(JSON.stringify(beforeDoc.settings || {}));
        delta.settingsAfter = JSON.parse(JSON.stringify(afterDoc.settings || {}));
      }
      return delta;
    }

    function applyDocDelta(currentDoc, delta, direction) {
      return {
        ...currentDoc,
        nodes: delta.nodes ? applyMapDiff(currentDoc.nodes, delta.nodes, direction) : currentDoc.nodes,
        edges: delta.edges ? applyMapDiff(currentDoc.edges, delta.edges, direction) : currentDoc.edges,
        strokes: delta.strokes ? applyMapDiff(currentDoc.strokes || [], delta.strokes, direction) : (currentDoc.strokes || []),
        settings: (delta.settingsBefore && delta.settingsAfter)
          ? JSON.parse(JSON.stringify(direction === 'undo' ? delta.settingsBefore : delta.settingsAfter))
          : currentDoc.settings,
      };
    }

    function trackPendingCollabDeletions(beforeDoc, afterDoc) {
      if (boardCollab.ready || !beforeDoc || !afterDoc) return;
      const track = (prevArr, nextArr, set) => {
        const nextIds = new Set((nextArr || []).map((x) => x?.id).filter(Boolean));
        for (const it of (prevArr || [])) {
          if (it?.id && !nextIds.has(it.id)) set.add(it.id);
        }
        for (const id of nextIds) set.delete(id);
      };
      track(beforeDoc.nodes, afterDoc.nodes, boardCollab.pendingLocalDeletions.nodes);
      track(beforeDoc.edges, afterDoc.edges, boardCollab.pendingLocalDeletions.edges);
      track(beforeDoc.strokes, afterDoc.strokes, boardCollab.pendingLocalDeletions.strokes);
    }

    function finalizePendingUndo() {
      if (!ui.pendingUndoBefore) return;
      const before = ui.pendingUndoBefore;
      ui.pendingUndoBefore = null;
      const delta = computeDocDelta(before, ui.doc);
      if (!delta) return;
      trackPendingCollabDeletions(before, ui.doc);
      ui.undoStack.push(delta);
      if (ui.undoStack.length > MAX_HISTORY) ui.undoStack.shift();
      ui.redoStack = [];
      updateUndoRedoButtons();
    }

    function pushUndoSnapshot() {
      finalizePendingUndo();
      ui.pendingUndoBefore = cloneDoc(ui.doc);
    }

    function updateUndoRedoButtons() {
      const u = document.getElementById('wbUndoBtn');
      const r = document.getElementById('wbRedoBtn');
      if (u) u.disabled = ui.undoStack.length === 0;
      if (r) r.disabled = ui.redoStack.length === 0;
    }

    function applyHistoryStep(direction) {
      finalizePendingUndo();
      const src = direction === 'undo' ? ui.undoStack : ui.redoStack;
      const dst = direction === 'undo' ? ui.redoStack : ui.undoStack;
      if (!src.length) return;
      const delta = src.pop();
      dst.push(delta);
      const beforeDoc = ui.doc;
      ui.doc = applyDocDelta(ui.doc, delta, direction);
      trackPendingCollabDeletions(beforeDoc, ui.doc);
      pruneInvalidSelection();
      if (!delta.nodes && !delta.settingsBefore && worldEl && worldEl.querySelector('.wbc-strokes-layer')) {
        // Stroke/edge-only undo/redo: zero DOM teardown or image flicker!
        refreshSvgLayerOnly();
        scheduleMinimapDraw();
      } else {
        renderWorldContents();
      }
      updateContextHud();
      updateUndoRedoButtons();
      scheduleBoardSave();
    }

    function undo() { applyHistoryStep('undo'); }
    function redo() { applyHistoryStep('redo'); }

    function pruneInvalidSelection() {
      const ids = new Set(ui.doc.nodes.map((n) => n.id));
      for (const sid of Array.from(ui.selectedNodeIds)) {
        if (!ids.has(sid)) ui.selectedNodeIds.delete(sid);
      }
      if (ui.selectedEdgeId && !ui.doc.edges.some((e) => e.id === ui.selectedEdgeId)) {
        ui.selectedEdgeId = null;
      }
    }

    function screenToWorld(clientX, clientY) {
      const r = stageEl.getBoundingClientRect();
      return {
        x: (clientX - r.left - ui.vp.x) / ui.vp.zoom,
        y: (clientY - r.top - ui.vp.y) / ui.vp.zoom,
      };
    }

    function setTool(nextTool) {
      ui.tool = nextTool;
      if (nextTool !== 'select' && (ui.selectedNodeIds.size > 0 || ui.selectedEdgeId)) {
        ui.selectedNodeIds.clear();
        ui.selectedEdgeId = null;
        renderWorldContents();
      }
      updateToolButtons();
      updateContextHud();
      if (stageEl) {
        stageEl.classList.toggle('tool-pan', nextTool === 'pan');
        stageEl.classList.toggle('tool-draw', nextTool === 'pen' || nextTool === 'highlighter');
        stageEl.classList.toggle('tool-eraser', nextTool === 'eraser');
      }
    }

    function updateToolButtons() {
      document.querySelectorAll('[data-wb-tool]').forEach((btn) => {
        btn.classList.toggle('active', btn.getAttribute('data-wb-tool') === ui.tool);
      });
    }

    async function hydrateOverflowBoard(wb) {
      if (!wb || !wb.__r2_overflow_hash || wb.doc_json) return wb;
      try {
        const resp = await fetch(`/api/assets/${encodeURIComponent(wb.__r2_overflow_hash)}`, {
          headers: { Authorization: `Bearer ${state.authProof}` }, cache: 'no-store',
        });
        if (!resp.ok) return wb;
        const rawBuf = await decryptAssetBlob(wb.__r2_overflow_hash, await resp.arrayBuffer());
        const full = JSON.parse(new TextDecoder().decode(rawBuf));
        state.whiteboards.set(wb.id, full);
        return full;
      } catch { return wb; }
    }

    function applyViewportTransform() {
      if (!stageEl || !worldEl) return;
      const { x, y, zoom } = ui.vp;
      worldEl.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${zoom})`;
      worldEl.style.setProperty('--wb-hz', String(clamp(1 / zoom, 0.75, 2.1)));
      if (ui.doc.settings?.showGrid !== false) {
        const step = Math.max(10, GRID_STEP * zoom);
        const dotR = clamp(1.15 * Math.sqrt(zoom), 0.75, 2.2);
        const ox = ((x % step) + step) % step;
        const oy = ((y % step) + step) % step;
        stageEl.style.backgroundImage = `radial-gradient(circle, rgba(148, 163, 184, ${clamp(0.24 * Math.sqrt(zoom), 0.1, 0.34)}) ${dotR}px, transparent ${dotR + 0.35}px)`;
        stageEl.style.backgroundSize = `${step}px ${step}px`;
        stageEl.style.backgroundPosition = `${ox}px ${oy}px`;
      } else {
        stageEl.style.backgroundImage = 'none';
      }
      const zoomLabel = document.getElementById('wbZoomPct');
      if (zoomLabel) zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
      scheduleMinimapDraw();
    }

    function scheduleMinimapDraw() {
      if (!ui.showMinimap || !minimapCanvas || minimapRaf) return;
      minimapRaf = requestAnimationFrame(() => { minimapRaf = 0; drawMinimap(); });
    }

    function drawMinimap() {
      if (!minimapCanvas || !stageEl) return;
      const ctx = minimapCanvas.getContext('2d');
      if (!ctx) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = 176, ch = 112;
      if (minimapCanvas.width !== cw * dpr || minimapCanvas.height !== ch * dpr) {
        minimapCanvas.width = cw * dpr; minimapCanvas.height = ch * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      const rect = stageEl.getBoundingClientRect();
      const vpMinX = -ui.vp.x / ui.vp.zoom, vpMinY = -ui.vp.y / ui.vp.zoom;
      const vpMaxX = (rect.width - ui.vp.x) / ui.vp.zoom, vpMaxY = (rect.height - ui.vp.y) / ui.vp.zoom;
      const b = computeDocBounds(ui.doc);
      const minX = Math.min(b.empty ? vpMinX : b.minX, vpMinX) - 120;
      const minY = Math.min(b.empty ? vpMinY : b.minY, vpMinY) - 120;
      const maxX = Math.max(b.empty ? vpMaxX : b.maxX, vpMaxX) + 120;
      const maxY = Math.max(b.empty ? vpMaxY : b.maxY, vpMaxY) + 120;
      const worldW = Math.max(1, maxX - minX), worldH = Math.max(1, maxY - minY);
      const scale = Math.min((cw - 12) / worldW, (ch - 12) / worldH);
      const offX = (cw - worldW * scale) * 0.5 - minX * scale;
      const offY = (ch - worldH * scale) * 0.5 - minY * scale;
      minimapCanvas._mapTransform = { scale, offX, offY };

      for (const n of ui.doc.nodes) {
        const x = n.x * scale + offX, y = n.y * scale + offY;
        const w = Math.max(3, n.width * scale), h = Math.max(2, n.height * scale);
        ctx.fillStyle = n.type === 'frame' ? 'rgba(148,163,184,0.16)'
          : n.type === 'sticky' ? (STICKY_PALETTES[n.data?.color]?.swatch || '#F0BC4A')
          : n.type === 'image' ? '#818CF8' : '#60A5FA';
        ctx.fillRect(x, y, w, h);
      }
      const rx = vpMinX * scale + offX, ry = vpMinY * scale + offY;
      const rw = (vpMaxX - vpMinX) * scale, rh = (vpMaxY - vpMinY) * scale;
      ctx.fillStyle = 'rgba(88, 166, 255, 0.14)';
      ctx.strokeStyle = 'rgba(124, 192, 255, 0.85)';
      ctx.lineWidth = 1.25;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
    }

    function fitContentToStage() {
      if (!stageEl) return;
      const rect = stageEl.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const bounds = computeDocBounds(ui.doc);
      if (bounds.empty) {
        ui.vp = { x: Math.round(rect.width * 0.12), y: Math.round(rect.height * 0.15), zoom: 1 };
        applyViewportTransform();
        return;
      }
      const padX = Math.min(84, rect.width * 0.08);
      const padY = Math.min(110, rect.height * 0.14);
      const bw = Math.max(160, bounds.maxX - bounds.minX);
      const bh = Math.max(120, bounds.maxY - bounds.minY);
      const zoom = clamp(Math.min((rect.width - padX * 2) / bw, (rect.height - padY * 2) / bh), 0.18, 1.05);
      const cx = (bounds.minX + bounds.maxX) * 0.5, cy = (bounds.minY + bounds.maxY) * 0.5;
      ui.vp = { x: rect.width * 0.5 - cx * zoom, y: rect.height * 0.5 - cy * zoom, zoom };
      applyViewportTransform();
    }

    function zoomAroundPoint(nextZoom, clientX, clientY) {
      if (!stageEl) return;
      const rect = stageEl.getBoundingClientRect();
      const sx = clientX - rect.left, sy = clientY - rect.top;
      const clamped = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
      const worldX = (sx - ui.vp.x) / ui.vp.zoom;
      const worldY = (sy - ui.vp.y) / ui.vp.zoom;
      ui.vp.zoom = clamped;
      ui.vp.x = sx - worldX * clamped;
      ui.vp.y = sy - worldY * clamped;
      applyViewportTransform();
    }

    function zoomByStep(factor) {
      if (!stageEl) return;
      const r = stageEl.getBoundingClientRect();
      zoomAroundPoint(ui.vp.zoom * factor, r.left + r.width * 0.5, r.top + r.height * 0.5);
    }

    function setSavingBadge(mode) {
      ui.savingState = mode;
      const dot = document.getElementById('wbSyncDot');
      if (!dot) return;
      dot.className = `wbc-sync-dot ${mode === 'saving' ? 'syncing' : mode === 'dirty' ? 'dirty' : ''}`;
      dot.title = mode === 'saving' ? _t('wb.syncSaving') : mode === 'dirty' ? _t('wb.syncDirty') : _t('wb.syncClean');
    }

    function syncLocalBoardSnapshot(withThumb = true) {
      const id = ui.activeBoardId;
      if (!id || !state.whiteboards.has(id)) return null;
      const cur = state.whiteboards.get(id);
      if (!cur) return null;
      const now = Date.now();
      const docStr = JSON.stringify(ui.doc);
      const vpStr = JSON.stringify({ x: Math.round(ui.vp.x), y: Math.round(ui.vp.y), zoom: Number(ui.vp.zoom.toFixed(3)) });
      const thumb = withThumb ? generateCanvasThumbnail(ui.doc, worldEl) : (cur.thumbnail || '');
      const nextWb = {
        ...cur,
        viewport_json: vpStr,
        doc_json: docStr,
        node_count: ui.doc.nodes.length,
        thumbnail: thumb,
        updated_at: now,
      };
      state.whiteboards.set(id, nextWb);
      return nextWb;
    }

    function scheduleBoardSave(immediate = false) {
      finalizePendingUndo();
      const id = ui.activeBoardId;
      if (!id || !state.whiteboards.has(id)) return;
      pushLocalDocToCollab(true);
      setSavingBadge('dirty');
      clearTimeout(ui.saveTimer);
      const run = async () => {
        ui.saveTimer = null;
        const nextWb = syncLocalBoardSnapshot(true);
        if (!nextWb) return;
        const now = nextWb.updated_at;
        const docStr = nextWb.doc_json || '';
        const vpStr = nextWb.viewport_json || '';
        setSavingBadge('saving');
        try {
          await pushMutation('whiteboard', id, nextWb, false);
          const curLatest = state.whiteboards.get(id);
          if (!curLatest || Number(curLatest.updated_at || 0) <= now) {
            state.whiteboards.set(id, nextWb);
          }
          updateCounts();
          setSavingBadge('saved');
          publishBoardIndexEvent?.({
            id,
            op: 'upsert',
            title: nextWb.title || _t('common.untitledCanvas'),
            kind: nextWb.kind || 'board',
            pinned: Boolean(nextWb.pinned),
            node_count: nextWb.node_count,
            thumbnail: nextWb.thumbnail && nextWb.thumbnail.length <= 60_000 ? nextWb.thumbnail : undefined,
            viewport_json: vpStr,
            doc_json: docStr.length <= 200_000 ? docStr : undefined,
            created_at: nextWb.created_at || now,
            updated_at: now,
            ts: now,
          });
        } catch (err) {
          setSavingBadge('dirty');
          showToast(err?.message || _t('wb.syncFailed'));
        }
      };
      if (immediate) void run();
      else ui.saveTimer = setTimeout(() => { void run(); }, 700);
    }

    // ==================== REAL-TIME BOARD COLLAB (board:{id} E2EE Yjs + Peer Cursors) ====================
    function emptyDeletionSets() {
      return { nodes: new Set(), edges: new Set(), strokes: new Set() };
    }
    const boardCollab = {
      session: null,
      boardId: '',
      ready: false,
      readyOnce: false,
      synced: false,
      applyingRemote: false,
      localDirtyBeforeReady: false,
      pendingLocalDeletions: emptyDeletionSets(),
      lastLocalUpdatedAt: 0,
      peers: [],
      assetStates: new Map(),
      syncTimer: null,
      lastCursorSentAt: 0,
      unobserveFns: [],
    };

    function stopBoardCollab() {
      if (boardCollab.syncTimer) {
        clearTimeout(boardCollab.syncTimer);
        boardCollab.syncTimer = null;
        if (boardCollab.ready && boardCollab.session && !boardCollab.applyingRemote && boardCollab.boardId === ui.activeBoardId) {
          const wb = state.whiteboards.get(ui.activeBoardId);
          try {
            window.RacoonCollab?.syncWhiteboardDocToYDoc?.(
              boardCollab.session.doc,
              ui.doc,
              wb?.title || '',
              'local-wb',
              boardCollab.lastLocalUpdatedAt || Date.now()
            );
          } catch {}
        }
      }
      for (const fn of boardCollab.unobserveFns) {
        try { fn(); } catch {}
      }
      boardCollab.unobserveFns = [];
      if (boardCollab.session) {
        try { boardCollab.session.destroy(); } catch {}
        boardCollab.session = null;
      }
      boardCollab.boardId = '';
      boardCollab.ready = false;
      boardCollab.readyOnce = false;
      boardCollab.synced = false;
      boardCollab.localDirtyBeforeReady = false;
      boardCollab.pendingLocalDeletions = emptyDeletionSets();
      boardCollab.lastLocalUpdatedAt = 0;
      boardCollab.peers = [];
      boardCollab.assetStates.clear();
      renderCollabPill();
      renderPeerCursors();
    }

    function pushLocalDocToCollab(immediate = false) {
      if (boardCollab.applyingRemote) return;
      if (boardCollab.boardId !== ui.activeBoardId) return;
      boardCollab.lastLocalUpdatedAt = Date.now();
      if (!boardCollab.ready || !boardCollab.session) {
        boardCollab.localDirtyBeforeReady = true;
        return;
      }
      const run = () => {
        boardCollab.syncTimer = null;
        if (!boardCollab.ready || !boardCollab.session || boardCollab.applyingRemote) return;
        const wb = state.whiteboards.get(ui.activeBoardId);
        window.RacoonCollab?.syncWhiteboardDocToYDoc?.(
          boardCollab.session.doc,
          ui.doc,
          wb?.title || '',
          'local-wb',
          boardCollab.lastLocalUpdatedAt || Date.now()
        );
      };
      if (immediate) {
        clearTimeout(boardCollab.syncTimer);
        run();
      } else if (!boardCollab.syncTimer) {
        boardCollab.syncTimer = setTimeout(run, 70);
      }
    }

    function sendLocalCursorAwareness(wx, wy, isEditing = false) {
      if (!boardCollab.session || !boardCollab.synced) return;
      const now = Date.now();
      if (now - boardCollab.lastCursorSentAt < 65) return;
      boardCollab.lastCursorSentAt = now;
      boardCollab.session.updateAwareness({
        status: isEditing ? 'typing' : 'viewing',
        line: 0,
        column: 0,
        meta: {
          x: Math.round(wx),
          y: Math.round(wy),
          tool: ui.tool,
          selectedIds: Array.from(ui.selectedNodeIds).slice(0, 8),
        },
      });
    }

    function renderCollabPill() {
      const el = document.getElementById('wbCollabPill');
      if (!el) return;
      const peers = boardCollab.peers || [];
      if (peers.length === 0) {
        el.classList.add('hidden');
        el.innerHTML = '';
        return;
      }
      el.classList.remove('hidden');
      const dots = peers.slice(0, 3).map((p) => `<span class="wbc-collab-dot" style="background:${escHtml(p.color || '#34D399')}"></span>`).join('');
      const names = isMobileView?.()
        ? `${peers.length + 1}`
        : (peers.length === 1
          ? _t(peers[0].status === 'typing' ? 'wb.peerEditing' : 'wb.peerCollab', { name: peers[0].deviceName || _t('common.collaborator') })
          : _t('wb.peersCount', { n: peers.length + 1 }));
      el.innerHTML = `<span class="wbc-collab-dots">${dots}</span><span class="wbc-collab-txt">${escHtml(names)}</span>`;
    }

    function renderPeerCursors() {
      if (!worldEl) return;
      let layer = worldEl.querySelector('.wbc-peer-layer');
      if (!layer) {
        layer = document.createElement('div');
        layer.className = 'wbc-peer-layer';
        worldEl.appendChild(layer);
      }
      const peers = (boardCollab.peers || []).filter((p) => p.meta && typeof p.meta.x === 'number' && typeof p.meta.y === 'number');
      if (peers.length === 0) {
        layer.innerHTML = '';
        return;
      }
      layer.innerHTML = peers.map((p) => {
        const col = escHtml(p.color || '#34D399');
        const x = Number(p.meta.x || 0), y = Number(p.meta.y || 0);
        const label = escHtml(p.deviceName || _t('common.collaborator'));
        return `<div class="wbc-peer-cursor" data-peer-id="${escHtml(p.peerId || '')}" style="transform:translate3d(${x}px,${y}px,0) scale(var(--wb-hz, 1));">
          <svg class="wbc-peer-arrow" viewBox="0 0 20 20" fill="none"><path d="M3 2.5 16.5 9.2l-5.8 1.9-2.4 5.9L3 2.5Z" fill="${col}" stroke="#0B1018" stroke-width="1.3" stroke-linejoin="round"/></svg>
          <span class="wbc-peer-tag" style="background:${col};">${label}</span>
        </div>`;
      }).join('');
    }

    function applyRemoteCollabDoc(yDoc) {
      if (!yDoc || boardCollab.boardId !== ui.activeBoardId) return;
      const parsed = window.RacoonCollab?.readWhiteboardDocFromYDoc?.(yDoc, ui.doc);
      if (!parsed) return;
      const curWbCheck = state.whiteboards.get(ui.activeBoardId);
      const remoteDelta = computeDocDelta(ui.doc, parsed.doc);
      const titleUnchanged = !parsed.title || !curWbCheck || parsed.title === curWbCheck.title;
      if (!remoteDelta && titleUnchanged) return;

      boardCollab.applyingRemote = true;
      try {
        // Rebase any in-progress mid-gesture undo base so remote peer edits never leak into local undo diff!
        if (ui.pendingUndoBefore && remoteDelta) {
          ui.pendingUndoBefore = applyDocDelta(ui.pendingUndoBefore, remoteDelta, 'redo');
        }
        const nodesUnchanged = !remoteDelta?.nodes && !remoteDelta?.settingsBefore;
        ui.doc = parsed.doc;
        const aliveIds = new Set(ui.doc.nodes.map((n) => n.id));
        for (const sid of Array.from(ui.selectedNodeIds)) {
          if (!aliveIds.has(sid)) ui.selectedNodeIds.delete(sid);
        }
        if (ui.selectedEdgeId && !ui.doc.edges.some((e) => e.id === ui.selectedEdgeId)) {
          ui.selectedEdgeId = null;
        }
        const curWb = state.whiteboards.get(ui.activeBoardId);
        if (curWb) {
          const nextTitle = parsed.title || curWb.title;
          state.whiteboards.set(ui.activeBoardId, {
            ...curWb,
            title: nextTitle,
            doc_json: JSON.stringify(ui.doc),
            node_count: ui.doc.nodes.length,
            updated_at: Date.now(),
          });
          const titleEl = document.getElementById('wbCanvasTitle');
          if (titleEl && nextTitle && titleEl.textContent !== nextTitle) {
            titleEl.textContent = nextTitle;
          }
        }
        if (nodesUnchanged && worldEl && worldEl.querySelector('.wbc-strokes-layer')) {
          // Fast path: strokes/edges-only remote update never tears down loaded image/node DOM!
          refreshSvgLayerOnly();
          scheduleMinimapDraw();
        } else {
          renderWorldContents();
          applyViewportTransform();
        }
        updateContextHud();
      } finally {
        boardCollab.applyingRemote = false;
      }
    }

    function startBoardCollab(wb) {
      stopBoardCollab();
      if (!wb?.id || !window.RacoonCollab || !window.Y || !state.authProof || !state.collabKey) return;
      const boardId = wb.id;
      boardCollab.lastLocalUpdatedAt = Number(wb.updated_at || 0);
      const isPwa = Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone);
      const session = window.RacoonCollab.createSession({
        roomId: `board:${boardId}`,
        authProof: state.authProof,
        getCryptoKey: async () => state.collabKey,
        deviceName: getDeviceLabel ? getDeviceLabel() : _t('common.webClient'),
        deviceKind: isPwa ? 'pwa' : 'web',
        onSeedEmpty: (seedDoc) => {
          window.RacoonCollab?.seedWhiteboardYDoc?.(seedDoc, ui.doc, wb.title || '');
          if (boardCollab.lastLocalUpdatedAt > 0) {
            seedDoc.getMap('meta').set('updatedAt', boardCollab.lastLocalUpdatedAt);
          }
        },
        onReady: (doc, hasRemoteState) => {
          if (boardCollab.session !== session || ui.activeBoardId !== boardId) return;
          boardCollab.ready = true;
          boardCollab.synced = true;
          // On WebSocket RECONNECT, observers are already bound and Yjs Doc already holds our live edits/deletes.
          // Never re-run mergeLocalWhiteboardIntoYDoc or stack duplicate observers on reconnect!
          if (boardCollab.readyOnce) {
            if (boardCollab.localDirtyBeforeReady) {
              boardCollab.localDirtyBeforeReady = false;
              boardCollab.pendingLocalDeletions = emptyDeletionSets();
              pushLocalDocToCollab(true);
            }
            return;
          }
          boardCollab.readyOnce = true;

          if (hasRemoteState) {
            const curWb = state.whiteboards.get(boardId);
            const remoteUpdatedAt = Number(doc.getMap('meta').get('updatedAt') || 0);
            const peerCount = Number(session.peerCount || 1);
            const localIsNewerSolo =
              peerCount <= 1 &&
              boardCollab.lastLocalUpdatedAt > 0 &&
              remoteUpdatedAt > 0 &&
              boardCollab.lastLocalUpdatedAt > remoteUpdatedAt + 500;
            if (localIsNewerSolo) {
              window.RacoonCollab?.syncWhiteboardDocToYDoc?.(
                doc,
                ui.doc,
                curWb?.title || '',
                'local-wb',
                boardCollab.lastLocalUpdatedAt
              );
            } else {
              window.RacoonCollab?.mergeLocalWhiteboardIntoYDoc?.(
                doc,
                ui.doc,
                curWb?.title || '',
                boardCollab.localDirtyBeforeReady,
                'local-wb',
                boardCollab.pendingLocalDeletions,
                boardCollab.lastLocalUpdatedAt || Date.now()
              );
            }
            boardCollab.localDirtyBeforeReady = false;
            boardCollab.pendingLocalDeletions = emptyDeletionSets();
            applyRemoteCollabDoc(doc);
          } else {
            boardCollab.localDirtyBeforeReady = false;
            boardCollab.pendingLocalDeletions = emptyDeletionSets();
            pushLocalDocToCollab(true);
          }
          session.updateAwareness({
            status: 'viewing',
            line: 0,
            column: 0,
            meta: { tool: ui.tool, selectedIds: Array.from(ui.selectedNodeIds).slice(0, 8) },
          });
          const onRemoteMapChange = (ev) => {
            if (ev.transaction.origin === 'local-wb' || ev.transaction.origin === 'seed-init') return;
            applyRemoteCollabDoc(doc);
          };
          const maps = [doc.getMap('nodes'), doc.getMap('edges'), doc.getMap('strokes'), doc.getMap('meta')];
          for (const m of maps) {
            m.observe(onRemoteMapChange);
            boardCollab.unobserveFns.push(() => m.unobserve(onRemoteMapChange));
          }

          // Real-time encrypted asset metadata channel (`assets` Y.Map)
          const yAssets = doc.getMap('assets');
          const processAssetsMap = () => {
            yAssets.forEach((raw, key) => {
              if (typeof raw !== 'string') return;
              try {
                const info = JSON.parse(raw);
                const aid = String(info?.asset_id || key || '').trim();
                if (!aid) return;
                boardCollab.assetStates.set(aid, info);
                if (info.state === 'ready' && info.sha256) {
                  state.wbAssetMetas.set(aid, {
                    asset_id: aid,
                    sha256: String(info.sha256).toLowerCase(),
                    mime: info.mime || 'image/png',
                    size: Number(info.size || 0),
                  });
                  void hydrateCanvasImages(worldEl, aid);
                } else {
                  updateImagePlaceholderDom(aid);
                }
              } catch {}
            });
          };
          const onAssetsChange = (ev) => {
            if (boardCollab.session !== session || ui.activeBoardId !== boardId) return;
            if (ev.transaction.origin === 'local-wb-asset') return;
            processAssetsMap();
          };
          yAssets.observe(onAssetsChange);
          boardCollab.unobserveFns.push(() => yAssets.unobserve(onAssetsChange));
          processAssetsMap();
        },
        onStatusChange: (st) => {
          if (boardCollab.session !== session) return;
          boardCollab.synced = Boolean(st?.synced);
          renderCollabPill();
        },
        onPeersChange: (peers) => {
          if (boardCollab.session !== session) return;
          boardCollab.peers = Array.isArray(peers) ? peers : [];
          renderCollabPill();
          renderPeerCursors();
        },
      });
      boardCollab.session = session;
      boardCollab.boardId = boardId;
      session.start();
    }

    function stopActiveAudio() {
      if (ui.activeAudioEl) { try { ui.activeAudioEl.pause(); } catch {} ui.activeAudioEl = null; }
      ui.activeAudioAssetId = null;
      document.querySelectorAll('.wbc-voice-pill.playing').forEach((b) => b.classList.remove('playing'));
    }

    async function resolvePlayableAudioUrl(assetId, meta) {
      if (hydratedAudioUrlByAsset.has(assetId)) return hydratedAudioUrlByAsset.get(assetId);
      const rawUrl = await loadEncryptedAssetUrl(meta.sha256, assetId);
      if (!rawUrl) return '';
      try {
        const resp = await fetch(rawUrl);
        const blob = await resp.blob();
        const targetMime = inferAudioMimeFromAssetId(assetId, meta.mime);
        if (blob.type && blob.type.toLowerCase().startsWith('audio/')) {
          return rawUrl;
        }
        const typedUrl = URL.createObjectURL(new Blob([blob], { type: targetMime }));
        hydratedAudioUrlByAsset.set(assetId, typedUrl);
        return typedUrl;
      } catch {
        return rawUrl;
      }
    }

    async function toggleVoiceClipPlayback(assetId, btnEl) {
      if (!assetId) return;
      const upTask = wbUploads?.get?.(assetId);
      if (upTask?.status === 'error') {
        wbUploads.retry(assetId);
        return;
      }
      if (ui.activeAudioAssetId === assetId && ui.activeAudioEl) {
        stopActiveAudio(); return;
      }
      stopActiveAudio();
      const localUrl = hydratedAudioUrlByAsset.get(assetId) || upTask?.blobUrl || '';
      const meta = state.wbAssetMetas.get(assetId);
      if (!localUrl && !meta?.sha256) { showToast(_t('wb.voiceNotOnR2')); return; }
      try {
        const url = localUrl || await resolvePlayableAudioUrl(assetId, meta);
        if (!url) { showToast(_t('wb.voiceDecryptErr')); return; }
        const audio = new Audio(url);
        ui.activeAudioEl = audio; ui.activeAudioAssetId = assetId;
        btnEl?.classList.add('playing');
        audio.onended = () => { ui.activeAudioEl = null; ui.activeAudioAssetId = null; btnEl?.classList.remove('playing'); };
        audio.onerror = () => { ui.activeAudioEl = null; ui.activeAudioAssetId = null; btnEl?.classList.remove('playing'); showToast(_t('wb.voiceFmtErr')); };
        await audio.play();
      } catch { btnEl?.classList.remove('playing'); showToast(_t('wb.voiceLoadErr')); }
    }

    // ==================== STICKY ENCRYPTED VOICE RECORDER ====================
    const voiceRec = {
      active: false,
      uploading: false,
      nodeId: null,
      recorder: null,
      stream: null,
      chunks: [],
      mime: '',
      startedAt: 0,
      tickTimer: null,
      maxTimer: null,
      cancelled: false,
      modalObserver: null,
    };

    function releaseVoiceStream() {
      if (voiceRec.stream) {
        try {
          voiceRec.stream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
        } catch {}
        voiceRec.stream = null;
      }
    }

    function detachVoiceModalObserver() {
      if (voiceRec.modalObserver) {
        try { voiceRec.modalObserver.disconnect(); } catch {}
        voiceRec.modalObserver = null;
      }
    }

    function clearVoiceTimers() {
      if (voiceRec.tickTimer) { clearInterval(voiceRec.tickTimer); voiceRec.tickTimer = null; }
      if (voiceRec.maxTimer) { clearTimeout(voiceRec.maxTimer); voiceRec.maxTimer = null; }
      detachVoiceModalObserver();
    }

    function attachVoiceModalObserver() {
      detachVoiceModalObserver();
      const mask = document.getElementById('modalMask');
      if (!mask || typeof MutationObserver === 'undefined') return;
      const obs = new MutationObserver(() => {
        if (!voiceRec.active) { detachVoiceModalObserver(); return; }
        const btn = document.getElementById('wbVoiceRecBtn');
        if (mask.classList.contains('hidden') || mask.classList.contains('is-closing') || !btn || !btn.isConnected) {
          cancelStickyVoiceRecord(true);
        }
      });
      obs.observe(mask, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
      voiceRec.modalObserver = obs;
    }

    function updateVoiceRecordButtonDom() {
      const btn = document.getElementById('wbVoiceRecBtn');
      if (!btn) return;
      if (voiceRec.uploading) {
        btn.disabled = true;
        btn.setAttribute('aria-pressed', 'false');
        btn.style.background = 'rgba(96, 165, 250, 0.16)';
        btn.style.borderColor = 'rgba(96, 165, 250, 0.42)';
        btn.style.color = '#93C5FD';
        btn.textContent = _t('wb.voiceUploadingBtn');
        return;
      }
      btn.disabled = false;
      if (voiceRec.active) {
        const elapsedSec = Math.max(0, Math.floor((Date.now() - voiceRec.startedAt) / 1000));
        btn.setAttribute('aria-pressed', 'true');
        btn.style.background = 'rgba(255, 69, 58, 0.22)';
        btn.style.borderColor = 'rgba(255, 69, 58, 0.58)';
        btn.style.color = '#FF8A80';
        btn.textContent = _t('wb.voiceStopBtn', { time: fmtVoiceClock(elapsedSec) });
      } else {
        btn.setAttribute('aria-pressed', 'false');
        btn.style.background = '';
        btn.style.borderColor = '';
        btn.style.color = '';
        btn.textContent = _t('wb.voiceRecBtn');
      }
    }

    function renderStickyEditorVoiceListHtml(node) {
      const voices = Array.isArray(node?.data?.voiceClips) ? node.data.voiceClips : [];
      if (!voices.length) return '';
      return voices.map((v, idx) => {
        const aid = String(v?.assetId || '');
        const clipKey = String(v?.id || aid || idx);
        const isPlaying = Boolean(aid && ui.activeAudioAssetId === aid && ui.activeAudioEl);
        const durLabel = fmtVoiceDuration(v?.durationMs || 0);
        const timeLabel = v?.createdAt ? fmtRelDate(v.createdAt) : _t('wb.voiceLabel');
        const upTask = aid ? (wbUploads?.get?.(aid) || null) : null;
        return `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:10px;background:rgba(255,255,255,.04);border:0.5px solid rgba(255,255,255,.09);">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;">
              <button type="button" class="wbc-voice-pill${isPlaying ? ' playing' : ''}${upTask?.status === 'error' ? ' is-up-error' : ''}" data-voice-asset="${escHtml(aid)}" onclick="RacoonWb.toggleVoiceClipPlayback('${escJsAttr(aid)}', this)" style="flex-shrink:0;">▶ ${escHtml(durLabel)}${buildVoiceInlineRingHtml(upTask)}</button>
              <span style="font-size:11.5px;color:#94A3B8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escHtml(timeLabel)}</span>
            </div>
            <button type="button" class="r-btn sm danger" title="${escHtml(_t('wb.voiceDeleteTitle'))}" onclick="RacoonWb.deleteStickyVoiceClip('${escJsAttr(node.id)}', '${escJsAttr(clipKey)}')" style="padding:3px 9px;font-size:11.5px;flex-shrink:0;">${escHtml(_t('common.delete'))}</button>
          </div>`;
      }).join('');
    }

    function refreshStickyEditorVoiceList(nodeId) {
      const listEl = document.getElementById('wbStickyVoicesList');
      if (!listEl || listEl.getAttribute('data-sticky-node-id') !== nodeId) return;
      const node = ui.doc.nodes.find((n) => n.id === nodeId && n.type === 'sticky');
      if (!node) return;
      listEl.innerHTML = renderStickyEditorVoiceListHtml(node);
      const metaEl = document.getElementById('wbStickyMediaMeta');
      if (metaEl) {
        const attCount = Array.isArray(node.data?.attachments) ? node.data.attachments.length : 0;
        const voiceCount = Array.isArray(node.data?.voiceClips) ? node.data.voiceClips.length : 0;
        metaEl.textContent = _t('wb.stickyMediaMeta', { att: attCount, voice: voiceCount });
      }
    }

    function cancelStickyVoiceRecord(silent = true) {
      const wasActive = voiceRec.active || Boolean(voiceRec.stream) || Boolean(voiceRec.recorder);
      voiceRec.cancelled = true;
      voiceRec.active = false;
      clearVoiceTimers();
      const rec = voiceRec.recorder;
      voiceRec.recorder = null;
      voiceRec.nodeId = null;
      voiceRec.chunks = [];
      voiceRec.startedAt = 0;
      if (rec && rec.state !== 'inactive') {
        try { rec.ondataavailable = null; rec.onstop = null; rec.onerror = null; rec.stop(); } catch {}
      }
      releaseVoiceStream();
      updateVoiceRecordButtonDom();
      if (wasActive && !silent) showToast(_t('wb.voiceCancelled'));
    }

    function stopStickyVoiceRecordAndUpload() {
      if (!voiceRec.active || !voiceRec.recorder) return;
      const rec = voiceRec.recorder;
      voiceRec.active = false;
      voiceRec.cancelled = false;
      clearVoiceTimers();
      updateVoiceRecordButtonDom();
      try {
        if (rec.state !== 'inactive') {
          rec.stop();
        } else {
          releaseVoiceStream();
        }
      } catch {
        releaseVoiceStream();
        voiceRec.recorder = null;
        showToast(_t('wb.voiceStopErr'));
      }
    }

    async function finalizeStickyVoiceRecord(targetNodeId, chunks, mime, durationMs, wasCancelled) {
      releaseVoiceStream();
      voiceRec.recorder = null;
      voiceRec.active = false;
      clearVoiceTimers();
      if (wasCancelled) {
        updateVoiceRecordButtonDom();
        return;
      }
      if (!chunks || chunks.length === 0) {
        updateVoiceRecordButtonDom();
        showToast(_t('wb.voiceTooShort'));
        return;
      }
      if (typeof uploadEncryptedWbAsset !== 'function') {
        updateVoiceRecordButtonDom();
        showToast(_t('wb.voiceNoUpload'));
        return;
      }
      const nodeCheck = ui.doc.nodes.find((n) => n.id === targetNodeId && n.type === 'sticky');
      if (!nodeCheck) {
        updateVoiceRecordButtonDom();
        return;
      }

      const fullMime = mime || chunks[0]?.type || 'audio/mp4';
      const cleanMime = String(fullMime).split(';')[0] || 'audio/mp4';
      const ext = audioExtForMime(fullMime);
      const blob = new Blob(chunks, { type: fullMime });
      if (!blob.size) {
        updateVoiceRecordButtonDom();
        showToast(_t('wb.voiceEmpty'));
        return;
      }
      const fileName = `voice_${Date.now()}.${ext}`;
      const audioFile = typeof File !== 'undefined'
        ? new File([blob], fileName, { type: fullMime })
        : Object.assign(blob, { name: fileName });
      const preAssetId = `wb_voice_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const targetBoardId = ui.activeBoardId || '';

      if (typeof wbUploads?.prepare === 'function') {
        try {
          const { task, raw } = await wbUploads.prepare(audioFile, {
            assetId: preAssetId,
            boardId: targetBoardId,
            nodeId: targetNodeId,
            kind: 'voice',
            mimeOverride: cleanMime,
          });
          hydratedAudioUrlByAsset.set(preAssetId, task.blobUrl);
          const node = ui.doc.nodes.find((n) => n.id === targetNodeId && n.type === 'sticky');
          if (!node) {
            wbUploads.cancel(preAssetId);
            updateVoiceRecordButtonDom();
            return;
          }
          const edBody = document.getElementById('wbEdBody');
          const listEl = document.getElementById('wbStickyVoicesList');
          if (edBody && listEl && listEl.getAttribute('data-sticky-node-id') === targetNodeId) {
            node.data.text = edBody.value;
          }
          pushUndoSnapshot();
          if (!Array.isArray(node.data.voiceClips)) node.data.voiceClips = [];
          node.data.voiceClips.push({
            id: uid('vc'),
            assetId: preAssetId,
            mime: cleanMime,
            durationMs: Math.max(500, Math.round(durationMs)),
            createdAt: Date.now(),
            engine: 'web_recorder',
          });
          announceUploadingAssetToCollab(preAssetId);
          renderWorldContents();
          scheduleBoardSave();
          refreshStickyEditorVoiceList(targetNodeId);
          updateVoiceRecordButtonDom();

          wbUploads.start(task, raw, {
            onDone(doneTask) {
              if (ui.activeBoardId === doneTask.boardId) {
                announceUploadedAssetToCollab({ assetId: doneTask.assetId, ...doneTask.meta });
                scheduleBoardSave();
              }
            },
          });
          return;
        } catch (err) {
          updateVoiceRecordButtonDom();
          showToast(err?.message || _t('wb.voiceUpFailed'));
          return;
        }
      }

      voiceRec.uploading = true;
      updateVoiceRecordButtonDom();
      announceUploadingAssetToCollab(preAssetId);
      try {
        const meta = await uploadEncryptedWbAsset(audioFile, preAssetId);
        const finalAssetId = meta.assetId || preAssetId;
        const finalMime = (meta.mime && meta.mime.startsWith('audio/')) ? meta.mime : cleanMime;
        const finalMeta = { ...meta, assetId: finalAssetId, mime: finalMime };
        // Ensure local meta carries audio MIME for immediate Safari/Chrome playback
        const existingMeta = state.wbAssetMetas.get(finalAssetId);
        if (existingMeta) existingMeta.mime = finalMime;
        announceUploadedAssetToCollab(finalMeta);

        const node = ui.doc.nodes.find((n) => n.id === targetNodeId && n.type === 'sticky');
        if (!node) return;
        const edBody = document.getElementById('wbEdBody');
        const listEl = document.getElementById('wbStickyVoicesList');
        if (edBody && listEl && listEl.getAttribute('data-sticky-node-id') === targetNodeId) {
          node.data.text = edBody.value;
        }

        pushUndoSnapshot();
        if (!Array.isArray(node.data.voiceClips)) node.data.voiceClips = [];
        const clip = {
          id: uid('vc'),
          assetId: finalAssetId,
          mime: finalMime,
          durationMs: Math.max(500, Math.round(durationMs)),
          createdAt: Date.now(),
          engine: 'web_recorder',
        };
        node.data.voiceClips.push(clip);

        pushLocalDocToCollab(true);
        renderWorldContents();
        scheduleBoardSave();
        refreshStickyEditorVoiceList(targetNodeId);
        showToast(_t('wb.voiceInserted'));
      } catch (err) {
        clearAssetFromCollab(preAssetId);
        showToast(err?.message || _t('wb.voiceUpFailed'));
      } finally {
        voiceRec.uploading = false;
        updateVoiceRecordButtonDom();
      }
    }

    async function toggleStickyVoiceRecord(nodeId) {
      const node = ui.doc.nodes.find((n) => n.id === nodeId && n.type === 'sticky');
      if (!node) { showToast(_t('wb.stickyNotFound')); return; }
      if (voiceRec.uploading) { showToast(_t('wb.voiceUpBusy')); return; }

      if (voiceRec.active) {
        if (voiceRec.nodeId === nodeId) {
          stopStickyVoiceRecordAndUpload();
          return;
        }
        cancelStickyVoiceRecord(true);
      }

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function' || typeof MediaRecorder === 'undefined') {
        showToast(_t('wb.voiceUnsupported'));
        return;
      }

      const edBody = document.getElementById('wbEdBody');
      if (edBody) node.data.text = edBody.value;
      stopActiveAudio();

      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        const name = String(err?.name || '');
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
          showToast(_t('wb.micDenied'));
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          showToast(_t('wb.micNotFound'));
        } else {
          showToast(err?.message || _t('wb.micErr'));
        }
        return;
      }

      const preferredMime = pickSupportedAudioMime();
      let recorder = null;
      try {
        recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
      } catch {
        try {
          recorder = new MediaRecorder(stream);
        } catch (err) {
          try { stream.getTracks().forEach((t) => t.stop()); } catch {}
          showToast(err?.message || _t('wb.recInitErr'));
          return;
        }
      }

      const startedAt = Date.now();
      const chunks = [];
      const actualMime = recorder.mimeType || preferredMime || 'audio/mp4';

      voiceRec.active = true;
      voiceRec.cancelled = false;
      voiceRec.nodeId = nodeId;
      voiceRec.stream = stream;
      voiceRec.recorder = recorder;
      voiceRec.chunks = chunks;
      voiceRec.mime = actualMime;
      voiceRec.startedAt = startedAt;

      recorder.ondataavailable = (ev) => {
        if (ev?.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onerror = () => {
        cancelStickyVoiceRecord(true);
        showToast(_t('wb.recRuntimeErr'));
      };
      recorder.onstop = () => {
        const elapsedMs = Date.now() - startedAt;
        const wasCancelled = voiceRec.cancelled;
        void finalizeStickyVoiceRecord(nodeId, chunks.slice(), recorder.mimeType || actualMime, elapsedMs, wasCancelled);
      };

      try {
        recorder.start(250);
      } catch {
        try { recorder.start(); } catch (err) {
          cancelStickyVoiceRecord(true);
          showToast(err?.message || _t('wb.recStartErr'));
          return;
        }
      }

      updateVoiceRecordButtonDom();
      attachVoiceModalObserver();
      voiceRec.tickTimer = setInterval(() => {
        if (!voiceRec.active) { clearVoiceTimers(); return; }
        updateVoiceRecordButtonDom();
      }, 250);
      voiceRec.maxTimer = setTimeout(() => {
        if (voiceRec.active && voiceRec.nodeId === nodeId) {
          showToast(_t('wb.recMaxReached', { sec: MAX_VOICE_RECORD_SEC }));
          stopStickyVoiceRecordAndUpload();
        }
      }, MAX_VOICE_RECORD_SEC * 1000);
    }

    function deleteStickyVoiceClip(nodeId, clipId) {
      const node = ui.doc.nodes.find((n) => n.id === nodeId && n.type === 'sticky');
      if (!node || !Array.isArray(node.data?.voiceClips)) return;
      const idx = node.data.voiceClips.findIndex((c, i) => String(c?.id || '') === String(clipId) || String(c?.assetId || '') === String(clipId) || String(i) === String(clipId));
      if (idx < 0) return;
      const target = node.data.voiceClips[idx];
      if (target?.assetId && ui.activeAudioAssetId === target.assetId) {
        stopActiveAudio();
      }
      if (target?.assetId) {
        wbUploads?.cancel?.(target.assetId);
        clearAssetFromCollab(target.assetId);
      }
      const edBody = document.getElementById('wbEdBody');
      const listEl = document.getElementById('wbStickyVoicesList');
      if (edBody && listEl && listEl.getAttribute('data-sticky-node-id') === nodeId) {
        node.data.text = edBody.value;
      }
      pushUndoSnapshot();
      node.data.voiceClips.splice(idx, 1);
      pushLocalDocToCollab(true);
      renderWorldContents();
      scheduleBoardSave();
      refreshStickyEditorVoiceList(nodeId);
      showToast(_t('wb.voiceDeleted'));
    }

    function announceUploadingAssetToCollab(assetId) {
      if (!assetId) return;
      const localEntry = { asset_id: assetId, state: 'uploading', local: true, ts: Date.now() };
      boardCollab.assetStates.set(assetId, localEntry);
      if (boardCollab.ready && boardCollab.session) {
        const yAssets = boardCollab.session.doc.getMap('assets');
        boardCollab.session.doc.transact(() => {
          yAssets.set(assetId, JSON.stringify({ asset_id: assetId, state: 'uploading', ts: localEntry.ts }));
        }, 'local-wb-asset');
      }
    }

    function clearAssetFromCollab(assetId) {
      if (!assetId) return;
      boardCollab.assetStates.delete(assetId);
      if (boardCollab.ready && boardCollab.session) {
        const yAssets = boardCollab.session.doc.getMap('assets');
        if (yAssets.has(assetId)) {
          boardCollab.session.doc.transact(() => {
            yAssets.delete(assetId);
          }, 'local-wb-asset');
        }
      }
    }

    function announceUploadedAssetToCollab(meta) {
      if (!meta?.assetId || !meta?.sha256) return;
      const entry = {
        asset_id: meta.assetId,
        sha256: String(meta.sha256).toLowerCase(),
        mime: meta.mime || 'image/png',
        size: Number(meta.size || 0),
        state: 'ready',
        ts: Date.now(),
      };
      boardCollab.assetStates.set(meta.assetId, entry);
      if (boardCollab.ready && boardCollab.session) {
        const yAssets = boardCollab.session.doc.getMap('assets');
        boardCollab.session.doc.transact(() => {
          yAssets.set(meta.assetId, JSON.stringify(entry));
        }, 'local-wb-asset');
      }
    }

    function resolveImagePlaceholderInfo(assetId) {
      const info = boardCollab.assetStates.get(assetId);
      if (state.wbAssetMetas.has(assetId)) {
        return { text: _t('wb.imgDecrypting'), error: false };
      }
      if (info?.state === 'uploading') {
        return { text: info.local ? _t('wb.imgUpLocal') : _t('wb.imgUpPeer'), error: false };
      }
      if (info?.state === 'error') {
        return { text: _t('wb.imgNotOnR2'), error: true };
      }
      return { text: _t('wb.imgSyncing'), error: false };
    }

    function updateImagePlaceholderDom(assetId) {
      if (!worldEl || !assetId) return;
      const phs = worldEl.querySelectorAll(`.wbc-img-ph[data-wb-ph="${CSS.escape(assetId)}"]`);
      const st = resolveImagePlaceholderInfo(assetId);
      for (const ph of phs) {
        ph.classList.toggle('is-error', st.error);
        const txt = ph.querySelector('.wbc-img-ph-txt');
        if (txt) txt.textContent = st.text;
      }
    }

    async function hydrateCanvasImages(container, onlyAssetId = null) {
      if (!container) return;
      const selector = onlyAssetId
        ? `img[data-wb-asset="${CSS.escape(onlyAssetId)}"]`
        : 'img[data-wb-asset]';
      const imgs = Array.from(container.querySelectorAll(selector));
      await Promise.all(imgs.map(async (img) => {
        const assetId = img.getAttribute('data-wb-asset') || '';
        if (!assetId) return;
        const ph = img.parentElement?.querySelector?.(`.wbc-img-ph[data-wb-ph="${CSS.escape(assetId)}"]`);
        const localUrl = resolveLocalUploadUrl(assetId);
        if (localUrl) {
          hydratedUrlByAsset.set(assetId, localUrl);
          if (img.getAttribute('src') !== localUrl) img.src = localUrl;
          img.classList.add('loaded');
          if (ph) ph.classList.add('is-hidden');
          img.ondblclick = (e) => { e.stopPropagation(); openImgLightbox(localUrl); };
          const upTask = wbUploads?.get?.(assetId) || null;
          if (upTask && img.parentElement) {
            const isAtt = img.parentElement.classList.contains('wbc-sticky-att-wrap');
            syncWbRingElement(img.parentElement, upTask, isAtt, true);
          }
          return;
        }
        const meta = state.wbAssetMetas.get(assetId);
        if (!meta?.sha256) {
          updateImagePlaceholderDom(assetId);
          return;
        }
        if (ph && !img.classList.contains('loaded')) {
          ph.classList.remove('is-error');
          const txt = ph.querySelector('.wbc-img-ph-txt');
          if (txt) txt.textContent = _t('wb.imgDecrypting');
        }
        try {
          const url = await loadEncryptedAssetUrl(meta.sha256, assetId);
          if (url) hydratedUrlByAsset.set(assetId, url);
          if (url && img.isConnected) {
            if (img.getAttribute('src') !== url) img.src = url;
            img.classList.add('loaded');
            if (ph) ph.classList.add('is-hidden');
            img.ondblclick = (e) => { e.stopPropagation(); openImgLightbox(url); };
          }
        } catch (err) {
          if (ph && ph.isConnected) {
            ph.classList.add('is-error');
            const txt = ph.querySelector('.wbc-img-ph-txt');
            if (txt) txt.textContent = err?.message || _t('asset.imgLoadFailed');
          }
        }
      }));
    }

    // ---- Handles & Connectors Overlay (rendered directly inside single-selected node!) ----
    function renderNodeOverlayControls(n) {
      if (ui.tool !== 'select' || ui.selectedNodeIds.size !== 1 || !ui.selectedNodeIds.has(n.id)) return '';
      if (n.locked) return `<div class="wbc-lock-tag" title="${escHtml(_t('wb.diff.locked'))}">🔒</div>`;
      const dragConnTitle = escHtml(_t('wb.anchorDrag'));
      return `
        <div class="wbc-rh rh-nw" data-rh="nw" data-node-id="${escHtml(n.id)}"></div>
        <div class="wbc-rh rh-n"  data-rh="n"  data-node-id="${escHtml(n.id)}"></div>
        <div class="wbc-rh rh-ne" data-rh="ne" data-node-id="${escHtml(n.id)}"></div>
        <div class="wbc-rh rh-e"  data-rh="e"  data-node-id="${escHtml(n.id)}"></div>
        <div class="wbc-rh rh-se" data-rh="se" data-node-id="${escHtml(n.id)}"></div>
        <div class="wbc-rh rh-s"  data-rh="s"  data-node-id="${escHtml(n.id)}"></div>
        <div class="wbc-rh rh-sw" data-rh="sw" data-node-id="${escHtml(n.id)}"></div>
        <div class="wbc-rh rh-w"  data-rh="w"  data-node-id="${escHtml(n.id)}"></div>
        <div class="wbc-anchor an-top"    data-anchor="top"    data-node-id="${escHtml(n.id)}" title="${dragConnTitle}"></div>
        <div class="wbc-anchor an-right"  data-anchor="right"  data-node-id="${escHtml(n.id)}" title="${dragConnTitle}"></div>
        <div class="wbc-anchor an-bottom" data-anchor="bottom" data-node-id="${escHtml(n.id)}" title="${dragConnTitle}"></div>
        <div class="wbc-anchor an-left"   data-anchor="left"   data-node-id="${escHtml(n.id)}" title="${dragConnTitle}"></div>
      `;
    }

    function renderSingleNodeHtml(n) {
      const d = n.data || {};
      const x = Number(n.x || 0), y = Number(n.y || 0);
      const w = Math.max(24, Number(n.width || 220)), h = Math.max(24, Number(n.height || 120));
      const z = Number(n.zIndex || 1);
      const selected = ui.selectedNodeIds.has(n.id);
      const selCls = selected ? ' is-selected' : '';
      const lockCls = n.locked ? ' is-locked' : '';
      const overlay = renderNodeOverlayControls(n);
      const autoH = (n.type === 'sticky' || n.type === 'markdown' || n.type === 'checklist' || n.type === 'table' || n.type === 'timeline');
      const boxStyle = `left:${x}px;top:${y}px;width:${w}px;min-height:${h}px;height:${autoH ? 'auto' : h + 'px'};z-index:${n.type === 'frame' ? Math.max(1, z) : z + 10};`;

      if (n.type === 'frame') {
        const tint = safeCssColor(d.tint, 'rgba(148,163,184,0.06)');
        const border = safeCssColor(d.border, 'rgba(148,163,184,0.28)');
        const accent = safeCssColor(d.accent, '#94A3B8');
        return `<div class="wbc-node wbc-frame${selCls}${lockCls}" data-node-id="${escHtml(n.id)}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:${Math.max(1, z)};background:${tint};border-color:${border};">
          <div class="wbc-frame-label" style="color:${accent};border-color:${border};">${escHtml(d.title || _t('wb.type.frame'))}</div>
          ${overlay}
        </div>`;
      }

      if (n.type === 'sticky') {
        const pal = STICKY_PALETTES[d.color] || STICKY_PALETTES.amber;
        const fs = clamp(Number(d.fontSize || 14), 11, 28);
        const ta = safeCssAlign(d.textAlign, 'left');
        const atts = Array.isArray(d.attachments) ? d.attachments : [];
        const voices = Array.isArray(d.voiceClips) ? d.voiceClips : [];
        return `<div class="wbc-node wbc-sticky${selCls}${lockCls}" data-node-id="${escHtml(n.id)}" style="${boxStyle}background:${pal.bg};border-color:${pal.border};color:${pal.text};">
          <div class="wbc-sticky-fold" style="border-bottom-color:${pal.fold};border-left-color:${pal.fold};"></div>
          <div class="wbc-sticky-body" style="font-size:${fs}px;text-align:${ta};">${escHtml(d.text || '')}</div>
          ${atts.length ? `<div class="wbc-sticky-atts">${atts.map((a) => {
            const aId = String(a.assetId || '');
            const aUrl = resolveLocalUploadUrl(aId);
            const aTask = aId ? (wbUploads?.get?.(aId) || null) : null;
            return `<div class="wbc-sticky-att-wrap" data-wb-upload-asset="${escHtml(aId)}"><img class="wbc-sticky-att-img${aUrl ? ' loaded' : ''}" ${aUrl ? `src="${escHtml(aUrl)}"` : ''} data-wb-asset="${escHtml(aId)}" alt="${escHtml(a.name || _t('wb.attAlt'))}" />${aTask ? wbUploads.buildRingHtml(aTask, true, true) : ''}</div>`;
          }).join('')}</div>` : ''}
          ${voices.length ? `<div class="wbc-sticky-voices">${voices.map((v) => {
            const vId = String(v.assetId || '');
            const vTask = vId ? (wbUploads?.get?.(vId) || null) : null;
            return `<button type="button" class="wbc-voice-pill${vTask?.status === 'error' ? ' is-up-error' : ''}" data-voice-asset="${escHtml(vId)}">${escHtml(_t('wb.voicePill', { sec: Math.max(1, Math.round(Number(v.durationMs || 0) / 1000)) }))}${buildVoiceInlineRingHtml(vTask)}</button>`;
          }).join('')}</div>` : ''}
          ${overlay}
        </div>`;
      }

      if (n.type === 'text') {
        const fs = clamp(Number(d.fontSize || 18), 11, 64);
        const fw = d.fontWeight === 'bold' ? 700 : 400;
        const col = safeCssColor(d.color, '#EDF2FA');
        const ta = safeCssAlign(d.align, 'left');
        return `<div class="wbc-node wbc-text${selCls}${lockCls}" data-node-id="${escHtml(n.id)}" style="left:${x}px;top:${y}px;width:${w}px;min-height:${h}px;z-index:${z + 10};font-size:${fs}px;font-weight:${fw};color:${col};text-align:${ta};">${escHtml(d.text || '')}${overlay}</div>`;
      }

      if (n.type === 'shape') {
        const shape = d.shape || 'rounded';
        const fill = safeCssColor(d.fill, 'rgba(35,42,56,0.72)');
        const stroke = safeCssColor(d.stroke, '#60A5FA');
        const sw = safeNum(d.strokeWidth, 2, 0, 32);
        const dashed = d.strokeStyle === 'dashed';
        const tc = safeCssColor(d.textColor, '#EDF2FA');
        const fs = clamp(Number(d.fontSize || 14), 11, 32);
        if (shape === 'diamond') {
          return `<div class="wbc-node wbc-shape wbc-shape-diamond${selCls}${lockCls}" data-node-id="${escHtml(n.id)}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:${z + 10};">
            <svg class="wbc-shape-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
              <polygon points="${w / 2},${sw} ${w - sw},${h / 2} ${w / 2},${h - sw} ${sw},${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${dashed ? 'stroke-dasharray="6 4"' : ''}/>
            </svg>
            <div class="wbc-shape-text" style="color:${tc};font-size:${fs}px;">${escHtml(d.text || '')}</div>
            ${overlay}
          </div>`;
        }
        const radius = shape === 'ellipse' ? '50%' : shape === 'pill' ? '999px' : shape === 'rect' ? '3px' : '12px';
        return `<div class="wbc-node wbc-shape${selCls}${lockCls}" data-node-id="${escHtml(n.id)}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:${z + 10};background:${fill};border:${sw}px ${dashed ? 'dashed' : 'solid'} ${stroke};border-radius:${radius};color:${tc};font-size:${fs}px;">
          <div class="wbc-shape-text">${escHtml(d.text || '')}</div>
          ${overlay}
        </div>`;
      }

      if (n.type === 'image') {
        const rad = d.rounded !== false ? '12px' : '2px';
        const aid = String(d.assetId || '');
        const cachedUrl = resolveLocalUploadUrl(aid);
        const upTask = aid ? (wbUploads?.get?.(aid) || null) : null;
        const ph = resolveImagePlaceholderInfo(aid);
        return `<div class="wbc-node wbc-image${selCls}${lockCls}${d.shadow !== false ? ' has-shadow' : ''}" data-node-id="${escHtml(n.id)}" data-wb-upload-asset="${escHtml(aid)}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:${z + 10};border-radius:${rad};">
          <div class="wbc-img-ph${ph.error ? ' is-error' : ''}${cachedUrl ? ' is-hidden' : ''}" data-wb-ph="${escHtml(aid)}" style="border-radius:${rad};">
            <span class="wbc-img-spin"></span>
            <span class="wbc-img-ph-txt">${escHtml(ph.text)}</span>
          </div>
          <img class="wbc-img-el${cachedUrl ? ' loaded' : ''}" ${cachedUrl ? `src="${escHtml(cachedUrl)}"` : ''} data-wb-asset="${escHtml(aid)}" alt="${escHtml(d.name || _t('wb.type.image'))}" style="border-radius:${rad};" />
          ${upTask ? wbUploads.buildRingHtml(upTask, false, true) : ''}
          ${overlay}
        </div>`;
      }

      if (n.type === 'markdown') {
        const accent = safeCssColor(d.accent, '#58A6FF');
        const rendered = typeof renderMarkdown === 'function' ? renderMarkdown(String(d.markdown || '')) : escHtml(d.markdown || '');
        return `<div class="wbc-node wbc-card-node${selCls}${lockCls}" data-node-id="${escHtml(n.id)}" style="${boxStyle}--node-accent:${accent};">
          <div class="wbc-card-head"><span class="wbc-card-dot"></span><span>${escHtml(d.title || _t('wb.cardMarkdown'))}</span></div>
          <div class="wbc-card-md">${rendered}</div>
          ${overlay}
        </div>`;
      }

      if (n.type === 'checklist') {
        const accent = safeCssColor(d.accent, '#34D399');
        const items = Array.isArray(d.items) ? d.items : [];
        const doneCount = items.filter((it) => it.done).length;
        return `<div class="wbc-node wbc-card-node${selCls}${lockCls}" data-node-id="${escHtml(n.id)}" style="${boxStyle}--node-accent:${accent};">
          <div class="wbc-card-head">
            <span class="wbc-card-dot"></span><span>${escHtml(d.title || _t('wb.cardChecklist'))}</span>
            <span class="wbc-card-meta mono">${doneCount}/${items.length}</span>
          </div>
          <div class="wbc-chk-list">
            ${items.map((it) => `<label class="wbc-chk-row${it.done ? ' done' : ''}" data-chk-node="${escHtml(n.id)}" data-chk-id="${escHtml(it.id || '')}">
              <span class="wbc-chk-box">${it.done ? '✓' : ''}</span>
              <span class="wbc-chk-txt">${escHtml(it.text || '')}</span>
            </label>`).join('')}
          </div>
          ${overlay}
        </div>`;
      }

      if (n.type === 'code') {
        const accent = safeCssColor(d.accent, '#38BDF8');
        return `<div class="wbc-node wbc-card-node wbc-code-node${selCls}${lockCls}" data-node-id="${escHtml(n.id)}" style="${boxStyle}--node-accent:${accent};">
          <div class="wbc-card-head">
            <span class="wbc-card-dot"></span><span>${escHtml(d.title || _t('wb.cardCode'))}</span>
            ${d.language ? `<span class="wbc-code-lang mono">${escHtml(d.language)}</span>` : ''}
          </div>
          <pre class="wbc-code-pre mono"><code>${escHtml(d.code || '')}</code></pre>
          ${overlay}
        </div>`;
      }

      if (n.type === 'link') {
        const accent = safeCssColor(d.accent, '#38BDF8');
        const safeHref = sanitizeHttpUrl(d.url);
        let host = d.url || ''; try { host = new URL(d.url).hostname; } catch {}
        return `<div class="wbc-node wbc-card-node${selCls}${lockCls}" data-node-id="${escHtml(n.id)}" style="${boxStyle}--node-accent:${accent};">
          <div class="wbc-card-head"><span class="wbc-card-dot"></span><span>${escHtml(d.title || host || _t('wb.cardLink'))}</span></div>
          <div class="wbc-link-body">
            ${d.note ? `<div class="wbc-link-note">${escHtml(d.note)}</div>` : ''}
            ${safeHref ? `<a class="wbc-link-url mono" href="${escHtml(safeHref)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">↗ ${escHtml(d.url)}</a>` : (d.url ? `<div class="wbc-link-url mono">${escHtml(d.url)}</div>` : '')}
          </div>
          ${overlay}
        </div>`;
      }

      if (n.type === 'note_ref') {
        const accent = safeCssColor(d.accent, '#F39A56');
        return `<div class="wbc-node wbc-card-node wbc-noteref${selCls}${lockCls}" data-node-id="${escHtml(n.id)}" data-noteref-hash="${escHtml(d.noteHash || '')}" style="${boxStyle}--node-accent:${accent};">
          <div class="wbc-card-head">
            <span class="wbc-card-dot"></span><span>${escHtml(d.title || _t('wb.cardNoteRef'))}</span>
            <button type="button" class="wbc-open-ref-btn" data-open-note-hash="${escHtml(d.noteHash || '')}">${escHtml(_t('wb.cardOpenRef'))}</button>
          </div>
          ${d.excerpt ? `<div class="wbc-noteref-excerpt">${escHtml(d.excerpt)}</div>` : ''}
          ${overlay}
        </div>`;
      }

      if (n.type === 'table') {
        const accent = safeCssColor(d.accent, '#60A5FA');
        const cols = Array.isArray(d.columns) ? d.columns : [];
        const rows = Array.isArray(d.rows) ? d.rows : [];
        return `<div class="wbc-node wbc-card-node${selCls}${lockCls}" data-node-id="${escHtml(n.id)}" style="${boxStyle}--node-accent:${accent};">
          <div class="wbc-card-head"><span class="wbc-card-dot"></span><span>${escHtml(d.title || _t('wb.type.table'))}</span></div>
          <div class="wbc-table-wrap"><table class="wbc-table">
            <thead><tr>${cols.map((c) => `<th>${escHtml(c.name || '')}</th>`).join('')}</tr></thead>
            <tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${escHtml(r.cells?.[c.id] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody>
          </table></div>
          ${overlay}
        </div>`;
      }

      if (n.type === 'timeline') {
        const accent = safeCssColor(d.accent, '#A78BFA');
        const items = Array.isArray(d.items) ? d.items : [];
        return `<div class="wbc-node wbc-card-node${selCls}${lockCls}" data-node-id="${escHtml(n.id)}" style="${boxStyle}--node-accent:${accent};">
          <div class="wbc-card-head"><span class="wbc-card-dot"></span><span>${escHtml(d.title || _t('wb.type.timeline'))}</span></div>
          <div class="wbc-timeline">${items.map((it) => `<div class="wbc-tl-item">
            <span class="wbc-tl-dot" style="background:${safeCssColor(it.color, accent)};"></span>
            <div class="wbc-tl-body">
              <div class="wbc-tl-top"><span class="wbc-tl-title">${escHtml(it.title || '')}</span><span class="wbc-tl-date mono">${escHtml(it.date || '')}</span></div>
              ${it.detail ? `<div class="wbc-tl-detail">${escHtml(it.detail)}</div>` : ''}
            </div>
          </div>`).join('')}</div>
          ${overlay}
        </div>`;
      }

      const accent = safeCssColor(d.accent, '#94A3B8');
      const headTitle = d.title || d.name || n.type;
      const bodyTxt = d.note || d.description || d.path || d.url || (Array.isArray(d.markers) ? _t('wb.mapMarkers', { n: d.markers.length }) : '');
      return `<div class="wbc-node wbc-card-node${selCls}${lockCls}" data-node-id="${escHtml(n.id)}" style="${boxStyle}--node-accent:${accent};">
        <div class="wbc-card-head"><span class="wbc-card-dot"></span><span>${escHtml(headTitle)}</span></div>
        ${bodyTxt ? `<div class="wbc-noteref-excerpt">${escHtml(bodyTxt)}</div>` : ''}
        ${overlay}
      </div>`;
    }

    function renderEdgesAndStrokesSvg(draftConnect = null, draftStroke = null, snapGuides = null) {
      const nodeById = new Map(ui.doc.nodes.map((n) => [n.id, n]));
      let defs = '';
      let edgesMarkup = '';
      for (const e of ui.doc.edges) {
        const geo = buildEdgeSvgGeometry(e, nodeById);
        if (!geo) continue;
        const isSel = ui.selectedEdgeId === e.id;
        const col = isSel ? '#58A6FF' : safeCssColor(e.color, '#7FA6D8');
        const sw = safeNum(e.strokeWidth, 2, 0.5, 24) + (isSel ? 1.2 : 0);
        const markerId = `wbc-arr-${String(e.id || '').replace(/[^a-zA-Z0-9_-]/g, '')}`;
        if (e.arrowEnd !== false) {
          defs += `<marker id="${markerId}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
            <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="${col}"/>
          </marker>`;
        }
        edgesMarkup += `<g class="wbc-edge-g${isSel ? ' is-selected' : ''}" data-edge-id="${escHtml(e.id)}">
          <path class="wbc-edge-hit" data-edge-id="${escHtml(e.id)}" d="${geo.d}" fill="none" stroke="transparent" stroke-width="18"/>
          <path d="${geo.d}" fill="none" stroke="${col}" stroke-width="${sw}" ${e.dashed ? 'stroke-dasharray="7 5"' : ''} ${e.arrowEnd !== false ? `marker-end="url(#${markerId})"` : ''} stroke-linecap="round"/>
          ${e.label ? `<g transform="translate(${geo.mid.x},${geo.mid.y})">
            <rect x="-44" y="-11" width="88" height="22" rx="6" fill="#181B22" stroke="${col}" stroke-opacity="0.55" stroke-width="1"/>
            <text text-anchor="middle" dominant-baseline="central" fill="#E2E8F0" font-size="11.5">${escHtml(e.label)}</text>
          </g>` : ''}
        </g>`;
      }

      if (draftConnect) {
        const p1 = draftConnect.p1, p2 = draftConnect.p2;
        edgesMarkup += `<path d="M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}" fill="none" stroke="#58A6FF" stroke-width="2.2" stroke-dasharray="6 4" stroke-linecap="round"/>`;
      }

      if (Array.isArray(snapGuides) && snapGuides.length > 0) {
        const sw = Math.max(1, 1.3 / Math.max(0.2, ui.vp.zoom));
        for (const g of snapGuides) {
          edgesMarkup += `<line class="wbc-snap-line" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}" stroke="#F4729B" stroke-width="${sw.toFixed(2)}" stroke-dasharray="5 4" stroke-opacity="0.92"/>`;
        }
      }

      return `<svg class="wbc-svg-layer" overflow="visible">
        <defs>${defs}</defs>
        ${edgesMarkup}
      </svg>`;
    }

    function renderStrokesSvg(draftStroke = null) {
      let strokesMarkup = '';
      const allStrokes = draftStroke ? [...ui.doc.strokes, draftStroke] : ui.doc.strokes;
      for (const s of allStrokes) {
        const d = buildStrokePath(s.points);
        if (!d) continue;
        const opacity = safeNum(s.opacity, s.tool === 'highlighter' ? 0.36 : 0.95, 0.05, 1);
        strokesMarkup += `<path d="${d}" fill="none" stroke="${safeCssColor(s.color, '#38BDF8')}" stroke-opacity="${opacity}" stroke-width="${safeNum(s.width, 3, 0.5, 64)}" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      return `<svg class="wbc-strokes-layer" overflow="visible">${strokesMarkup}</svg>`;
    }

    function refreshSvgLayerOnly(draftConnect = null, draftStroke = null, snapGuides = null) {
      if (!worldEl) return;
      const svgEl = worldEl.querySelector('.wbc-svg-layer');
      if (svgEl) {
        const tmp = document.createElement('div');
        tmp.innerHTML = renderEdgesAndStrokesSvg(draftConnect, null, snapGuides);
        if (tmp.firstElementChild) svgEl.replaceWith(tmp.firstElementChild);
      }
      const stEl = worldEl.querySelector('.wbc-strokes-layer');
      if (stEl) {
        const tmp2 = document.createElement('div');
        tmp2.innerHTML = renderStrokesSvg(draftStroke);
        if (tmp2.firstElementChild) stEl.replaceWith(tmp2.firstElementChild);
      }
    }

    function computeDragSnap(dragItems, rawDx, rawDy) {
      const draggedIds = new Set(dragItems.map((it) => it.node.id));
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const it of dragItems) {
        const nx = it.x + rawDx, ny = it.y + rawDy;
        const nw = Number(it.node.width || 180), nh = Number(it.node.height || 100);
        if (nx < minX) minX = nx; if (ny < minY) minY = ny;
        if (nx + nw > maxX) maxX = nx + nw; if (ny + nh > maxY) maxY = ny + nh;
      }
      if (!Number.isFinite(minX)) return { dx: rawDx, dy: rawDy, guides: [] };
      const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5;
      const thresh = Math.max(5, 7 / Math.max(0.25, ui.vp.zoom));
      let bestSnapX = null, bestSnapY = null;
      for (const other of ui.doc.nodes) {
        if (draggedIds.has(other.id)) continue;
        const ox = Number(other.x || 0), oy = Number(other.y || 0);
        const ow = Number(other.width || 180), oh = Number(other.height || 100);
        const ocx = ox + ow * 0.5, ocy = oy + oh * 0.5;
        const xCandidates = [
          [minX, ox], [minX, ox + ow], [maxX, ox], [maxX, ox + ow], [cx, ocx],
        ];
        for (const [src, dst] of xCandidates) {
          const diff = dst - src;
          if (Math.abs(diff) <= thresh && (!bestSnapX || Math.abs(diff) < Math.abs(bestSnapX.diff))) {
            bestSnapX = { diff, x: dst, y1: Math.min(minY, oy) - 24, y2: Math.max(maxY, oy + oh) + 24 };
          }
        }
        const yCandidates = [
          [minY, oy], [minY, oy + oh], [maxY, oy], [maxY, oy + oh], [cy, ocy],
        ];
        for (const [src, dst] of yCandidates) {
          const diff = dst - src;
          if (Math.abs(diff) <= thresh && (!bestSnapY || Math.abs(diff) < Math.abs(bestSnapY.diff))) {
            bestSnapY = { diff, y: dst, x1: Math.min(minX, ox) - 24, x2: Math.max(maxX, ox + ow) + 24 };
          }
        }
      }
      const guides = [];
      let adjDx = rawDx, adjDy = rawDy;
      if (bestSnapX) {
        adjDx += bestSnapX.diff;
        guides.push({ x1: Math.round(bestSnapX.x), y1: Math.round(bestSnapX.y1), x2: Math.round(bestSnapX.x), y2: Math.round(bestSnapX.y2) });
      }
      if (bestSnapY) {
        adjDy += bestSnapY.diff;
        guides.push({ x1: Math.round(bestSnapY.x1), y1: Math.round(bestSnapY.y), x2: Math.round(bestSnapY.x2), y2: Math.round(bestSnapY.y) });
      }
      return { dx: adjDx, dy: adjDy, guides };
    }

    function renderWorldContents() {
      if (!worldEl) return;
      const sortedNodes = ui.doc.nodes.slice().sort((a, b) => {
        if ((a.type === 'frame') !== (b.type === 'frame')) return a.type === 'frame' ? -1 : 1;
        return Number(a.zIndex || 0) - Number(b.zIndex || 0);
      });
      worldEl.innerHTML = renderEdgesAndStrokesSvg() + sortedNodes.map(renderSingleNodeHtml).join('') + renderStrokesSvg() + '<div class="wbc-peer-layer"></div>';
      renderPeerCursors();
      void hydrateCanvasImages(worldEl);
      scheduleMinimapDraw();
    }

    // ---- Contextual Liquid Glass HUD (Pen options / Single Node / Multi-Select / Selected Edge) ----
    function updateContextHud() {
      const wrap = document.getElementById('wbSelectionHud');
      if (!wrap) return;

      // 1. Drawing mode (Pen / Highlighter) -> Liquid Glass color & stroke width bar
      if (ui.tool === 'pen' || ui.tool === 'highlighter') {
        wrap.classList.remove('hidden');
        const widths = ui.tool === 'highlighter' ? [12, 18, 26] : [2, 4, 7];
        wrap.innerHTML = `<div class="wbc-glass-capsule wbc-sel-capsule" role="toolbar" aria-label="${escHtml(_t('wb.tbPenAria'))}">
          ${PEN_COLORS.map((c) => `<button type="button" class="wbc-swatch${ui.penColor === c ? ' active' : ''}" style="background:${c}" onclick="RacoonWb.setPenColor('${c}')"></button>`).join('')}
          <span class="nd-sep"></span>
          ${widths.map((w) => `<button type="button" class="wbc-cap-btn${ui.penWidth === w ? ' active' : ''}" title="${escHtml(_t('wb.penWidth', { w }))}" onclick="RacoonWb.setPenWidth(${w})"><span style="width:${clamp(w, 4, 16)}px;height:${clamp(w, 4, 16)}px;border-radius:50%;background:currentColor;display:block;"></span></button>`).join('')}
        </div>`;
        return;
      }

      // 2. Selected Edge -> Liquid Glass edge inspector
      if (ui.selectedEdgeId) {
        const edge = ui.doc.edges.find((e) => e.id === ui.selectedEdgeId);
        if (edge) {
          wrap.classList.remove('hidden');
          const styleLbl = edge.style === 'straight' ? _t('wb.edgeStraight') : edge.style === 'orthogonal' ? _t('wb.edgeOrtho') : _t('wb.edgeCurve');
          wrap.innerHTML = `<div class="wbc-glass-capsule wbc-sel-capsule" role="toolbar" aria-label="${escHtml(_t('wb.tbEdgeAria'))}">
            <button type="button" class="wbc-cap-txt" title="${escHtml(_t('wb.edgeStyleTitle'))}" onclick="RacoonWb.cycleEdgeStyle()">${escHtml(styleLbl)}</button>
            <button type="button" class="wbc-cap-txt${edge.dashed ? ' active' : ''}" title="${escHtml(_t('wb.edgeDashedTitle'))}" onclick="RacoonWb.toggleEdgeDashed()">${escHtml(_t('wb.edgeDashed'))}</button>
            <button type="button" class="wbc-cap-txt" title="${escHtml(_t('wb.edgeLabelTitle'))}" onclick="RacoonWb.promptEdgeLabel()">${escHtml(_t('wb.edgeLabelBtn'))}</button>
            <span class="nd-sep"></span>
            ${EDGE_COLORS.slice(0, 5).map((c) => `<button type="button" class="wbc-swatch${(edge.color || '#7FA6D8') === c ? ' active' : ''}" style="background:${c}" onclick="RacoonWb.setEdgeColor('${c}')"></button>`).join('')}
            <span class="nd-sep"></span>
            <button type="button" class="wbc-cap-btn is-del" title="${escHtml(_t('wb.edgeDeleteTitle'))}" onclick="RacoonWb.deleteSelectedEdge()">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4.5 7.5h15M9 7.5V5.3A1.3 1.3 0 0 1 10.3 4h3.4A1.3 1.3 0 0 1 15 5.3v2.2M6.4 7.5l.9 11.4a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8l.9-11.4"/></svg>
            </button>
          </div>`;
          return;
        }
      }

      // 3. Multi-Select Nodes -> Liquid Glass Align / Duplicate / Delete bar
      if (ui.selectedNodeIds.size > 1) {
        wrap.classList.remove('hidden');
        wrap.innerHTML = `<div class="wbc-glass-capsule wbc-sel-capsule" role="toolbar" aria-label="${escHtml(_t('wb.tbMultiAria'))}">
          <span class="wbc-cap-badge">${escHtml(_t('wb.selectedCount', { n: ui.selectedNodeIds.size }))}</span>
          <button type="button" class="wbc-cap-txt" onclick="RacoonWb.alignSelected('left')">${escHtml(_t('wb.alignLeft'))}</button>
          <button type="button" class="wbc-cap-txt" onclick="RacoonWb.alignSelected('top')">${escHtml(_t('wb.alignTop'))}</button>
          <button type="button" class="wbc-cap-txt" onclick="RacoonWb.duplicateSelected()">${escHtml(_t('common.copy'))}</button>
          <span class="nd-sep"></span>
          <button type="button" class="wbc-cap-btn is-del" title="${escHtml(_t('wb.batchDeleteTitle'))}" onclick="RacoonWb.deleteSelectedNodes()">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4.5 7.5h15M9 7.5V5.3A1.3 1.3 0 0 1 10.3 4h3.4A1.3 1.3 0 0 1 15 5.3v2.2M6.4 7.5l.9 11.4a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8l.9-11.4"/></svg>
          </button>
        </div>`;
        return;
      }

      // 4. Single Selected Node -> Liquid Glass Edit / Color / Duplicate / More / Delete bar
      if (ui.selectedNodeIds.size === 1) {
        const nid = Array.from(ui.selectedNodeIds)[0];
        const node = ui.doc.nodes.find((n) => n.id === nid);
        if (node) {
          wrap.classList.remove('hidden');
          const canEdit = ['sticky', 'text', 'shape', 'markdown', 'code', 'link', 'checklist', 'frame'].includes(node.type);
          let swatchesHtml = '';
          if (node.type === 'sticky') {
            swatchesHtml = `<span class="nd-sep"></span>` + Object.entries(STICKY_PALETTES).map(([k, p]) =>
              `<button type="button" class="wbc-swatch${node.data?.color === k ? ' active' : ''}" style="background:${p.swatch}" title="${escHtml(_t(p.labelKey))}" onclick="RacoonWb.setSelectedColor('${k}')"></button>`
            ).join('');
          } else if (node.type === 'shape') {
            swatchesHtml = `<span class="nd-sep"></span>` + SHAPE_SWATCHES.map((s, idx) =>
              `<button type="button" class="wbc-swatch${node.data?.stroke === s.stroke ? ' active' : ''}" style="background:${s.stroke}" title="${escHtml(_t(s.labelKey))}" onclick="RacoonWb.setSelectedShapeSwatch(${idx})"></button>`
            ).join('');
          } else if (node.type === 'text') {
            swatchesHtml = `<span class="nd-sep"></span>` + TEXT_COLORS.map((c) =>
              `<button type="button" class="wbc-swatch${(node.data?.color || '#EDF2FA') === c ? ' active' : ''}" style="background:${c}" onclick="RacoonWb.setSelectedTextColor('${c}')"></button>`
            ).join('');
          } else if (node.type === 'frame') {
            swatchesHtml = `<span class="nd-sep"></span>` + FRAME_PALETTES.map((p, idx) =>
              `<button type="button" class="wbc-swatch${node.data?.accent === p.accent ? ' active' : ''}" style="background:${p.accent}" title="${escHtml(_t(p.labelKey))}" onclick="RacoonWb.setSelectedFramePalette(${idx})"></button>`
            ).join('');
          }
          wrap.innerHTML = `<div class="wbc-glass-capsule wbc-sel-capsule" role="toolbar" aria-label="${escHtml(_t('wb.tbElemAria'))}">
            ${canEdit ? `<button type="button" class="wbc-cap-btn" title="${escHtml(_t('wb.editContent'))}" aria-label="${escHtml(_t('wb.editContent'))}" onclick="RacoonWb.editSelectedNode()">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16.2 3.8a2.3 2.3 0 0 1 3.3 3.3L9.2 17.4 4.8 18.7l1.3-4.4L16.2 3.8Z"/><path d="M14.3 5.7l3.3 3.3"/></svg>
            </button>` : ''}
            ${swatchesHtml}
            <span class="nd-sep"></span>
            <button type="button" class="wbc-cap-btn" title="${escHtml(_t('wb.moreNodeActions'))}" aria-label="${escHtml(_t('wb.moreNodeActions'))}" onclick="RacoonWb.openSelectedNodeMore()">
              <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5.5" cy="12" r="1.75"/><circle cx="12" cy="12" r="1.75"/><circle cx="18.5" cy="12" r="1.75"/></svg>
            </button>
            <button type="button" class="wbc-cap-btn is-del" title="${escHtml(_t('wb.deleteElem'))}" aria-label="${escHtml(_t('wb.deleteElem'))}" onclick="RacoonWb.deleteSelectedNodes()">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4.5 7.5h15M9 7.5V5.3A1.3 1.3 0 0 1 10.3 4h3.4A1.3 1.3 0 0 1 15 5.3v2.2M6.4 7.5l.9 11.4a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8l.9-11.4"/></svg>
            </button>
          </div>`;
          return;
        }
      }

      wrap.classList.add('hidden');
    }

    // ---- Unified Pointer State Machine (Mouse + Trackpad + Touch) ----
    function bindCanvasInteractions() {
      destroyStageListeners();
      stageEl = document.getElementById('wbCanvasStage');
      worldEl = document.getElementById('wbCanvasWorld');
      marqueeEl = document.getElementById('wbMarquee');
      minimapCanvas = document.getElementById('wbMinimapCanvas');
      if (!stageEl || !worldEl) return;

      const onWheel = (e) => {
        const scrollable = e.target.closest?.('.wbc-code-pre, .wbc-card-md, .wbc-table-wrap');
        if (scrollable && !e.ctrlKey && !e.metaKey && scrollable.scrollHeight > scrollable.clientHeight + 2) return;
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) {
          zoomAroundPoint(ui.vp.zoom * Math.exp(-e.deltaY * 0.0085), e.clientX, e.clientY);
        } else {
          ui.vp.x -= e.deltaX;
          ui.vp.y -= e.deltaY;
          applyViewportTransform();
        }
      };

      let mode = null; // 'pan' | 'node' | 'resize' | 'connect' | 'marquee' | 'draw' | 'erase' | 'pinch' | 'touch-pending'
      let downNodeId = null;
      let downEdgeId = null;
      let downWasSelected = false;
      let resizeDir = '';
      let resizeNode = null;
      let resizeStart = null;
      let dragNodesStart = [];
      let connectFrom = null;
      let connectHoverNodeId = null;
      let draftStroke = null;
      let erasedAny = false;
      let marqueeStart = null;
      let startClientX = 0, startClientY = 0;
      let startVpX = 0, startVpY = 0;
      let moved = false;
      let lastTapInfo = { ts: 0, nodeId: null };

      const activePointers = new Map();
      let pinchInitDist = 0, pinchInitZoom = 1, pinchMidX = 0, pinchMidY = 0;

      const safeSetPointerCapture = (pid) => {
        try { stageEl?.setPointerCapture?.(pid); } catch {}
      };
      const resetGestureState = () => {
        for (const pid of activePointers.keys()) {
          try { stageEl?.releasePointerCapture?.(pid); } catch {}
        }
        activePointers.clear();
        const hadDraft = Boolean(draftStroke || connectFrom);
        mode = null;
        downNodeId = null;
        downEdgeId = null;
        downWasSelected = false;
        resizeDir = '';
        resizeNode = null;
        resizeStart = null;
        dragNodesStart = [];
        connectFrom = null;
        connectHoverNodeId = null;
        draftStroke = null;
        erasedAny = false;
        marqueeStart = null;
        moved = false;
        miniDrag = false;
        ui.spacePressed = false;
        stageEl?.classList.remove('is-panning', 'is-space');
        marqueeEl?.classList.add('hidden');
        worldEl?.querySelectorAll('.wbc-node.is-connect-target').forEach((n) => n.classList.remove('is-connect-target'));
        if (hadDraft) refreshSvgLayerOnly();
      };
      resetGestureFn = resetGestureState;
      getGestureDebugFn = () => ({ activePointerCount: activePointers.size, gestureMode: mode });

      const onPointerDown = (e) => {
        if (e.target.closest?.('.wbc-top-bar, .wbc-dock-wrap, .wbc-sel-wrap, .wbc-glass-pill, .wbc-glass-orb, .wbc-glass-capsule, .wbc-minimap, a')) return;

        // Voice playback pill
        const voiceBtn = e.target.closest?.('.wbc-voice-pill');
        if (voiceBtn) {
          e.stopPropagation();
          void toggleVoiceClipPlayback(voiceBtn.getAttribute('data-voice-asset') || '', voiceBtn);
          return;
        }

        // Open linked note button
        const openRefBtn = e.target.closest?.('.wbc-open-ref-btn');
        if (openRefBtn) {
          e.stopPropagation();
          const nh = openRefBtn.getAttribute('data-open-note-hash');
          if (nh && typeof openNoteByHash === 'function') openNoteByHash(nh);
          return;
        }

        // Checklist item toggle
        const chkRow = e.target.closest?.('.wbc-chk-row');
        if (chkRow) {
          e.stopPropagation();
          const nid = chkRow.getAttribute('data-chk-node');
          const cid = chkRow.getAttribute('data-chk-id');
          const node = ui.doc.nodes.find((x) => x.id === nid);
          if (node && Array.isArray(node.data?.items)) {
            const item = node.data.items.find((it) => it.id === cid);
            if (item) {
              pushUndoSnapshot();
              item.done = !item.done;
              renderWorldContents();
              scheduleBoardSave();
            }
          }
          return;
        }

        // Self-heal stale pointers dropped by iOS Safari / PWA backgrounding or interrupted edge swipes
        const nowTs = Date.now();
        if (e.pointerType === 'mouse') {
          if (activePointers.size > 0) resetGestureState();
        } else if (activePointers.size > 0) {
          for (const [pid, pt] of Array.from(activePointers.entries())) {
            const age = nowTs - Number(pt.ts || 0);
            if (age > 8000 || (e.isPrimary && age > 1500)) {
              try { stageEl?.releasePointerCapture?.(pid); } catch {}
              activePointers.delete(pid);
            }
          }
          if (activePointers.size === 0 && mode) {
            resetGestureState();
          }
        }

        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, ts: nowTs });
        if (activePointers.size === 2) {
          mode = 'pinch';
          const pts = Array.from(activePointers.values());
          pinchInitDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
          pinchInitZoom = ui.vp.zoom;
          pinchMidX = (pts[0].x + pts[1].x) * 0.5;
          pinchMidY = (pts[0].y + pts[1].y) * 0.5;
          safeSetPointerCapture(e.pointerId);
          return;
        }

        startClientX = e.clientX;
        startClientY = e.clientY;
        moved = false;
        downNodeId = null;
        downEdgeId = null;
        downWasSelected = false;

        // 1. Drawing tools (Pen / Highlighter)
        if ((ui.tool === 'pen' || ui.tool === 'highlighter') && (e.button === 0 || e.pointerType === 'touch')) {
          const wp = screenToWorld(e.clientX, e.clientY);
          mode = 'draw';
          draftStroke = {
            id: uid('str'),
            tool: ui.tool,
            color: ui.penColor,
            width: ui.penWidth,
            opacity: ui.tool === 'highlighter' ? 0.36 : 0.96,
            points: [{ x: Math.round(wp.x), y: Math.round(wp.y) }],
          };
          safeSetPointerCapture(e.pointerId);
          refreshSvgLayerOnly(null, draftStroke);
          return;
        }

        // 2. Eraser tool
        if (ui.tool === 'eraser' && (e.button === 0 || e.pointerType === 'touch')) {
          mode = 'erase';
          erasedAny = false;
          safeSetPointerCapture(e.pointerId);
          const wp = screenToWorld(e.clientX, e.clientY);
          const before = ui.doc.strokes.length;
          const next = ui.doc.strokes.filter((s) => !strokeHitTest(s, wp.x, wp.y, 14 / ui.vp.zoom));
          if (next.length !== before) {
            pushUndoSnapshot();
            ui.doc.strokes = next;
            erasedAny = true;
            refreshSvgLayerOnly();
          }
          return;
        }

        // 3. Resize Handle (works identically on mouse AND touch!)
        const rhEl = e.target.closest?.('.wbc-rh');
        if (rhEl && ui.tool === 'select') {
          const nid = rhEl.getAttribute('data-node-id');
          const node = ui.doc.nodes.find((x) => x.id === nid);
          if (node && !node.locked) {
            e.stopPropagation();
            mode = 'resize';
            resizeDir = rhEl.getAttribute('data-rh') || 'se';
            resizeNode = node;
            resizeStart = { x: Number(node.x || 0), y: Number(node.y || 0), w: Math.max(40, Number(node.width || 180)), h: Math.max(30, Number(node.height || 100)) };
            safeSetPointerCapture(e.pointerId);
            return;
          }
        }

        // 4. Connector Anchor (works identically on mouse AND touch!)
        const anEl = e.target.closest?.('.wbc-anchor');
        if (anEl && ui.tool === 'select') {
          const nid = anEl.getAttribute('data-node-id');
          const side = anEl.getAttribute('data-anchor') || 'right';
          const node = ui.doc.nodes.find((x) => x.id === nid);
          if (node) {
            e.stopPropagation();
            mode = 'connect';
            const p1 = anchorPoint(node, side);
            connectFrom = { nodeId: nid, side, p1 };
            connectHoverNodeId = null;
            safeSetPointerCapture(e.pointerId);
            refreshSvgLayerOnly({ p1, p2: p1 });
            return;
          }
        }

        // 5. Pan Mode / Space / Middle Mouse
        if (ui.tool === 'pan' || ui.spacePressed || e.button === 1) {
          mode = 'pan';
          startVpX = ui.vp.x; startVpY = ui.vp.y;
          stageEl.classList.add('is-panning');
          safeSetPointerCapture(e.pointerId);
          return;
        }

        // 6. Edge click hit-test
        const edgeHit = e.target.closest?.('.wbc-edge-hit');
        if (edgeHit) {
          downEdgeId = edgeHit.getAttribute('data-edge-id');
          ui.selectedNodeIds.clear();
          ui.selectedEdgeId = downEdgeId;
          renderWorldContents();
          updateContextHud();
          return;
        }

        // 7. Node hit-test
        const nodeEl = e.target.closest?.('.wbc-node');
        if (nodeEl) {
          const nid = nodeEl.getAttribute('data-node-id');
          const node = ui.doc.nodes.find((x) => x.id === nid);
          if (node) {
            downNodeId = nid;
            downWasSelected = ui.selectedNodeIds.has(nid);

            // Touch: if node is ALREADY selected & unlocked -> drag it immediately;
            // if node is NOT yet selected -> allow 1-finger pan if dragged, or select on tap release!
            if (e.pointerType === 'touch') {
              if (downWasSelected && !node.locked) {
                mode = 'node';
                dragNodesStart = Array.from(ui.selectedNodeIds)
                  .map((id) => ui.doc.nodes.find((n) => n.id === id))
                  .filter((n) => n && !n.locked)
                  .map((n) => ({ node: n, x: Number(n.x || 0), y: Number(n.y || 0) }));
                safeSetPointerCapture(e.pointerId);
                return;
              }
              mode = 'touch-pending';
              startVpX = ui.vp.x; startVpY = ui.vp.y;
              safeSetPointerCapture(e.pointerId);
              return;
            }

            // Desktop mouse: select immediately & start dragging
            ui.selectedEdgeId = null;
            if (e.shiftKey) {
              if (ui.selectedNodeIds.has(nid)) ui.selectedNodeIds.delete(nid);
              else ui.selectedNodeIds.add(nid);
            } else if (!ui.selectedNodeIds.has(nid)) {
              ui.selectedNodeIds.clear();
              ui.selectedNodeIds.add(nid);
            }
            renderWorldContents();
            updateContextHud();

            if (!node.locked) {
              mode = 'node';
              dragNodesStart = Array.from(ui.selectedNodeIds)
                .map((id) => ui.doc.nodes.find((n) => n.id === id))
                .filter((n) => n && !n.locked)
                .map((n) => ({ node: n, x: Number(n.x || 0), y: Number(n.y || 0) }));
              safeSetPointerCapture(e.pointerId);
            }
            return;
          }
        }

        // 8. Empty Canvas: Desktop -> Marquee box-select (or pan on touch!)
        if (ui.selectedNodeIds.size > 0 || ui.selectedEdgeId) {
          ui.selectedNodeIds.clear();
          ui.selectedEdgeId = null;
          renderWorldContents();
          updateContextHud();
        }
        if (e.pointerType === 'touch') {
          mode = 'pan';
          startVpX = ui.vp.x; startVpY = ui.vp.y;
          stageEl.classList.add('is-panning');
          safeSetPointerCapture(e.pointerId);
        } else {
          mode = 'marquee';
          const r = stageEl.getBoundingClientRect();
          marqueeStart = { sx: e.clientX - r.left, sy: e.clientY - r.top };
          safeSetPointerCapture(e.pointerId);
        }
      };

      const onPointerMove = (e) => {
        if (activePointers.has(e.pointerId)) activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, ts: Date.now() });
        if (boardCollab.synced && stageEl) {
          const wpCur = screenToWorld(e.clientX, e.clientY);
          sendLocalCursorAwareness(wpCur.x, wpCur.y, mode === 'node' || mode === 'resize' || mode === 'draw' || mode === 'connect' || mode === 'erase');
        }

        if (mode === 'pinch' && activePointers.size >= 2) {
          const pts = Array.from(activePointers.values());
          const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
          const midX = (pts[0].x + pts[1].x) * 0.5, midY = (pts[0].y + pts[1].y) * 0.5;
          ui.vp.x += midX - pinchMidX; ui.vp.y += midY - pinchMidY;
          pinchMidX = midX; pinchMidY = midY;
          zoomAroundPoint(pinchInitZoom * (dist / pinchInitDist), midX, midY);
          return;
        }

        if (mode === 'touch-pending') {
          const dx = e.clientX - startClientX, dy = e.clientY - startClientY;
          if (Math.hypot(dx, dy) > 6) {
            mode = 'pan';
            moved = true;
            stageEl.classList.add('is-panning');
            ui.vp.x = startVpX + dx; ui.vp.y = startVpY + dy;
            applyViewportTransform();
          }
          return;
        }

        if (mode === 'pan') {
          const dx = e.clientX - startClientX, dy = e.clientY - startClientY;
          if (Math.hypot(dx, dy) > 3) moved = true;
          ui.vp.x = startVpX + dx; ui.vp.y = startVpY + dy;
          applyViewportTransform();
          return;
        }

        if (mode === 'node' && dragNodesStart.length) {
          const rawDx = (e.clientX - startClientX) / ui.vp.zoom;
          const rawDy = (e.clientY - startClientY) / ui.vp.zoom;
          if (!moved && Math.hypot(rawDx, rawDy) > 2) {
            moved = true;
            pushUndoSnapshot();
          }
          if (!moved) return;
          const snapped = e.altKey ? { dx: rawDx, dy: rawDy, guides: [] } : computeDragSnap(dragNodesStart, rawDx, rawDy);
          for (const item of dragNodesStart) {
            item.node.x = Math.round(item.x + snapped.dx);
            item.node.y = Math.round(item.y + snapped.dy);
            const el = worldEl.querySelector(`[data-node-id="${CSS.escape(item.node.id)}"]`);
            if (el) { el.style.left = `${item.node.x}px`; el.style.top = `${item.node.y}px`; }
          }
          if (ui.doc.edges.length > 0 || snapped.guides.length > 0 || worldEl.querySelector('.wbc-snap-line')) {
            refreshSvgLayerOnly(null, null, snapped.guides);
          }
          scheduleMinimapDraw();
          pushLocalDocToCollab(false);
          return;
        }

        if (mode === 'resize' && resizeNode && resizeStart) {
          const dx = (e.clientX - startClientX) / ui.vp.zoom;
          const dy = (e.clientY - startClientY) / ui.vp.zoom;
          if (!moved && Math.hypot(dx, dy) > 2) {
            moved = true;
            pushUndoSnapshot();
          }
          if (!moved) return;
          let { x, y, w, h } = resizeStart;
          const minW = 80, minH = 44;
          if (resizeDir.includes('e')) w = Math.max(minW, resizeStart.w + dx);
          if (resizeDir.includes('s')) h = Math.max(minH, resizeStart.h + dy);
          if (resizeDir.includes('w')) {
            const nw = Math.max(minW, resizeStart.w - dx);
            x = resizeStart.x + (resizeStart.w - nw);
            w = nw;
          }
          if (resizeDir.includes('n')) {
            const nh = Math.max(minH, resizeStart.h - dy);
            y = resizeStart.y + (resizeStart.h - nh);
            h = nh;
          }
          if (resizeNode.type === 'image' && resizeDir.length === 2) {
            const ratio = resizeStart.w / Math.max(1, resizeStart.h);
            const dw = Math.abs(w - resizeStart.w);
            const dh = Math.abs(h - resizeStart.h);
            if (dw >= dh) {
              h = Math.max(minH, Math.round(w / ratio));
              if (resizeDir.includes('n')) y = resizeStart.y + (resizeStart.h - h);
            } else {
              w = Math.max(minW, Math.round(h * ratio));
              if (resizeDir.includes('w')) x = resizeStart.x + (resizeStart.w - w);
            }
          }
          resizeNode.x = Math.round(x); resizeNode.y = Math.round(y);
          resizeNode.width = Math.round(w); resizeNode.height = Math.round(h);
          const el = worldEl.querySelector(`[data-node-id="${CSS.escape(resizeNode.id)}"]`);
          if (el) {
            el.style.left = `${resizeNode.x}px`; el.style.top = `${resizeNode.y}px`;
            el.style.width = `${resizeNode.width}px`; el.style.minHeight = `${resizeNode.height}px`;
            if (el.style.height !== 'auto') el.style.height = `${resizeNode.height}px`;
          }
          if (ui.doc.edges.length > 0) refreshSvgLayerOnly();
          scheduleMinimapDraw();
          pushLocalDocToCollab(false);
          return;
        }

        if (mode === 'connect' && connectFrom) {
          const wp = screenToWorld(e.clientX, e.clientY);
          moved = true;
          // Highlight hovered target node
          let targetNode = null;
          for (let i = ui.doc.nodes.length - 1; i >= 0; i--) {
            const n = ui.doc.nodes[i];
            if (n.id === connectFrom.nodeId || n.type === 'frame') continue;
            if (wp.x >= n.x - 16 && wp.x <= n.x + n.width + 16 && wp.y >= n.y - 16 && wp.y <= n.y + n.height + 16) {
              targetNode = n; break;
            }
          }
          const nextHover = targetNode?.id || null;
          if (nextHover !== connectHoverNodeId) {
            if (connectHoverNodeId) worldEl.querySelector(`[data-node-id="${CSS.escape(connectHoverNodeId)}"]`)?.classList.remove('is-connect-target');
            if (nextHover) worldEl.querySelector(`[data-node-id="${CSS.escape(nextHover)}"]`)?.classList.add('is-connect-target');
            connectHoverNodeId = nextHover;
          }
          const p2 = targetNode ? anchorPoint(targetNode, nearestAnchorSide(targetNode, wp.x, wp.y)) : wp;
          refreshSvgLayerOnly({ p1: connectFrom.p1, p2 });
          return;
        }

        if (mode === 'marquee' && marqueeStart && marqueeEl) {
          const r = stageEl.getBoundingClientRect();
          const cx = e.clientX - r.left, cy = e.clientY - r.top;
          if (Math.hypot(cx - marqueeStart.sx, cy - marqueeStart.sy) > 4) moved = true;
          if (!moved) return;
          const x = Math.min(marqueeStart.sx, cx), y = Math.min(marqueeStart.sy, cy);
          const w = Math.abs(cx - marqueeStart.sx), h = Math.abs(cy - marqueeStart.sy);
          marqueeEl.classList.remove('hidden');
          marqueeEl.style.left = `${x}px`; marqueeEl.style.top = `${y}px`;
          marqueeEl.style.width = `${w}px`; marqueeEl.style.height = `${h}px`;
          return;
        }

        if (mode === 'draw' && draftStroke) {
          const wp = screenToWorld(e.clientX, e.clientY);
          const last = draftStroke.points[draftStroke.points.length - 1];
          if (!last || Math.hypot(wp.x - last.x, wp.y - last.y) >= 2.5 / ui.vp.zoom) {
            draftStroke.points.push({ x: Math.round(wp.x), y: Math.round(wp.y) });
            refreshSvgLayerOnly(null, draftStroke);
          }
          return;
        }

        if (mode === 'erase') {
          const wp = screenToWorld(e.clientX, e.clientY);
          const before = ui.doc.strokes.length;
          const next = ui.doc.strokes.filter((s) => !strokeHitTest(s, wp.x, wp.y, 14 / ui.vp.zoom));
          if (next.length !== before) {
            if (!erasedAny) pushUndoSnapshot();
            ui.doc.strokes = next;
            erasedAny = true;
            refreshSvgLayerOnly();
          }
        }
      };

      const onPointerUp = (e) => {
        const hadPointer = activePointers.has(e.pointerId);
        activePointers.delete(e.pointerId);
        try { stageEl?.releasePointerCapture?.(e.pointerId); } catch {}
        if (!hadPointer && !mode) return;
        if (e.type === 'pointercancel') {
          if (activePointers.size === 0) resetGestureState();
          return;
        }

        if (mode === 'touch-pending' && !moved && downNodeId) {
          // Reliable Mobile Tap-to-Select directly in pointerup (zero Safari click quirks!)
          const now = Date.now();
          ui.selectedEdgeId = null;
          ui.selectedNodeIds.clear();
          ui.selectedNodeIds.add(downNodeId);
          renderWorldContents();
          updateContextHud();
          if (lastTapInfo.nodeId === downNodeId && now - lastTapInfo.ts < 340) {
            const node = ui.doc.nodes.find((n) => n.id === downNodeId);
            if (node && ['sticky', 'text', 'shape', 'markdown', 'code', 'link', 'checklist', 'frame'].includes(node.type)) {
              openNodeEditorModal(node);
            }
            lastTapInfo = { ts: 0, nodeId: null };
          } else {
            lastTapInfo = { ts: now, nodeId: downNodeId };
          }
        } else if (mode === 'node' && !moved && e.pointerType === 'touch' && downNodeId) {
          // Second tap on already-selected node -> open editor on double-tap!
          const now = Date.now();
          if (lastTapInfo.nodeId === downNodeId && now - lastTapInfo.ts < 360) {
            const node = ui.doc.nodes.find((n) => n.id === downNodeId);
            if (node && ['sticky', 'text', 'shape', 'markdown', 'code', 'link', 'checklist', 'frame'].includes(node.type)) {
              openNodeEditorModal(node);
            }
            lastTapInfo = { ts: 0, nodeId: null };
          } else {
            lastTapInfo = { ts: now, nodeId: downNodeId };
          }
        } else if (mode === 'node' && !moved && !e.shiftKey && e.pointerType !== 'touch' && ui.selectedNodeIds.size > 1 && downNodeId) {
          // Clicking one node inside a multi-selection without dragging collapses to single-select (Figma/Desktop parity)
          ui.selectedNodeIds.clear();
          ui.selectedNodeIds.add(downNodeId);
          renderWorldContents();
          updateContextHud();
        } else if (mode === 'node' && moved) {
          if (worldEl?.querySelector('.wbc-snap-line')) refreshSvgLayerOnly();
          scheduleBoardSave();
        } else if (mode === 'resize' && moved) {
          renderWorldContents();
          scheduleBoardSave();
        } else if (mode === 'connect' && connectFrom) {
          if (connectHoverNodeId) {
            worldEl.querySelector(`[data-node-id="${CSS.escape(connectHoverNodeId)}"]`)?.classList.remove('is-connect-target');
            const target = ui.doc.nodes.find((n) => n.id === connectHoverNodeId);
            if (target && target.id !== connectFrom.nodeId) {
              const wp = screenToWorld(e.clientX, e.clientY);
              const toAnchor = nearestAnchorSide(target, wp.x, wp.y);
              pushUndoSnapshot();
              const newEdge = {
                id: uid('edge'),
                fromNodeId: connectFrom.nodeId,
                fromAnchor: connectFrom.side,
                toNodeId: target.id,
                toAnchor,
                style: 'curve',
                color: '#7FA6D8',
                strokeWidth: 2,
                dashed: false,
                arrowEnd: true,
                label: '',
              };
              ui.doc.edges.push(newEdge);
              ui.selectedNodeIds.clear();
              ui.selectedEdgeId = newEdge.id;
              renderWorldContents();
              updateContextHud();
              scheduleBoardSave();
            } else {
              refreshSvgLayerOnly();
            }
          } else {
            refreshSvgLayerOnly();
          }
        } else if (mode === 'marquee' && marqueeEl) {
          marqueeEl.classList.add('hidden');
          if (moved && marqueeStart) {
            const r = stageEl.getBoundingClientRect();
            const sx1 = Math.min(marqueeStart.sx, e.clientX - r.left);
            const sy1 = Math.min(marqueeStart.sy, e.clientY - r.top);
            const sx2 = Math.max(marqueeStart.sx, e.clientX - r.left);
            const sy2 = Math.max(marqueeStart.sy, e.clientY - r.top);
            const wx1 = (sx1 - ui.vp.x) / ui.vp.zoom, wy1 = (sy1 - ui.vp.y) / ui.vp.zoom;
            const wx2 = (sx2 - ui.vp.x) / ui.vp.zoom, wy2 = (sy2 - ui.vp.y) / ui.vp.zoom;
            ui.selectedNodeIds.clear();
            for (const n of ui.doc.nodes) {
              if (n.x + n.width >= wx1 && n.x <= wx2 && n.y + n.height >= wy1 && n.y <= wy2) {
                ui.selectedNodeIds.add(n.id);
              }
            }
            renderWorldContents();
            updateContextHud();
          }
        } else if (mode === 'draw' && draftStroke) {
          if (draftStroke.points.length >= 2) {
            pushUndoSnapshot();
            ui.doc.strokes.push(draftStroke);
            scheduleBoardSave();
          }
          draftStroke = null;
          refreshSvgLayerOnly();
        } else if (mode === 'erase' && erasedAny) {
          scheduleBoardSave();
        } else if (mode === 'pan' && !moved && e.pointerType === 'touch') {
          const now = Date.now();
          if (lastTapInfo.nodeId === null && now - lastTapInfo.ts < 300) {
            fitContentToStage();
            lastTapInfo = { ts: 0, nodeId: null };
          } else {
            lastTapInfo = { ts: now, nodeId: null };
          }
        }

        if (activePointers.size < 2) {
          mode = null;
          dragNodesStart = [];
          resizeNode = null;
          resizeStart = null;
          connectFrom = null;
          connectHoverNodeId = null;
          marqueeStart = null;
          stageEl?.classList.remove('is-panning');
        }
      };

      const onDblClick = (e) => {
        if (e.target.closest?.('.wbc-top-bar, .wbc-dock-wrap, .wbc-sel-wrap, .wbc-minimap')) return;
        const nodeEl = e.target.closest?.('.wbc-node');
        if (!nodeEl) { fitContentToStage(); return; }
        const nid = nodeEl.getAttribute('data-node-id');
        const node = ui.doc.nodes.find((x) => x.id === nid);
        if (node && ['sticky', 'text', 'shape', 'markdown', 'code', 'link', 'checklist', 'frame'].includes(node.type)) {
          openNodeEditorModal(node);
        }
      };

      const onKeyDown = (e) => {
        if (state.activeTab !== 'whiteboards' || !ui.activeBoardId) return;
        const tag = (e.target?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;
        if (e.code === 'Space') { ui.spacePressed = true; stageEl?.classList.add('is-space'); }
        else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) redo(); else undo();
        } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
          e.preventDefault(); redo();
        } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && ui.selectedNodeIds.size > 0) {
          e.preventDefault(); duplicateSelected();
        } else if ((e.key === 'Backspace' || e.key === 'Delete')) {
          if (ui.selectedEdgeId) { e.preventDefault(); deleteSelectedEdge(); }
          else if (ui.selectedNodeIds.size > 0) { e.preventDefault(); deleteSelectedNodes(); }
        } else if (e.key === '0' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); fitContentToStage(); }
        else if ((e.key === '=' || e.key === '+') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); zoomByStep(1.2); }
        else if (e.key === '-' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); zoomByStep(1 / 1.2); }
        else if (e.key === 'Escape') {
          if (ui.tool !== 'select') setTool('select');
          else if (ui.selectedNodeIds.size > 0 || ui.selectedEdgeId) {
            ui.selectedNodeIds.clear(); ui.selectedEdgeId = null;
            renderWorldContents(); updateContextHud();
          }
        }
      };
      const onKeyUp = (e) => { if (e.code === 'Space') { ui.spacePressed = false; stageEl?.classList.remove('is-space'); } };

      let miniDrag = false;
      const panFromMinimap = (e) => {
        if (!minimapCanvas?._mapTransform || !stageEl) return;
        const r = minimapCanvas.getBoundingClientRect();
        const { scale, offX, offY } = minimapCanvas._mapTransform;
        const wx = (e.clientX - r.left - offX) / scale, wy = (e.clientY - r.top - offY) / scale;
        const sr = stageEl.getBoundingClientRect();
        ui.vp.x = sr.width * 0.5 - wx * ui.vp.zoom;
        ui.vp.y = sr.height * 0.5 - wy * ui.vp.zoom;
        applyViewportTransform();
      };
      const onMiniDown = (e) => { e.stopPropagation(); miniDrag = true; panFromMinimap(e); };
      const onMiniMove = (e) => { if (miniDrag) { e.stopPropagation(); panFromMinimap(e); } };
      const onMiniUp = () => { miniDrag = false; };
      const onLostPointerCapture = (e) => {
        if (activePointers.has(e.pointerId)) {
          activePointers.delete(e.pointerId);
          if (activePointers.size === 0 && mode) {
            resetGestureState();
          }
        }
      };
      const onTouchCancel = () => { resetGestureState(); };
      const onStageBlur = () => { resetGestureState(); };
      const onStageVisibility = () => {
        if (document.visibilityState === 'hidden') {
          resetGestureState();
        } else {
          resetGestureState();
          updateToolButtons();
          updateContextHud();
          applyViewportTransform();
          scheduleMinimapDraw();
        }
      };
      const onResize = () => {
        resetGestureState();
        applyViewportTransform();
        scheduleMinimapDraw();
      };

      const onPaste = (e) => {
        if (state.activeTab !== 'whiteboards' || !ui.activeBoardId) return;
        const tag = (e.target?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;
        const items = Array.from(e.clipboardData?.items || []);
        const imgFiles = items
          .filter((it) => it.kind === 'file' && it.type.startsWith('image/'))
          .map((it) => it.getAsFile())
          .filter(Boolean);
        if (imgFiles.length > 0) {
          e.preventDefault();
          for (const f of imgFiles) void uploadImageFileToCanvas(f);
        }
      };
      const onDragOver = (e) => {
        if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files')) {
          e.preventDefault();
          stageEl?.classList.add('is-file-drop');
        }
      };
      const onDragLeave = (e) => {
        const rel = e.relatedTarget;
        if (!rel || (stageEl && !stageEl.contains(rel))) {
          stageEl?.classList.remove('is-file-drop');
        }
      };
      const onDrop = (e) => {
        stageEl?.classList.remove('is-file-drop');
        const files = Array.from(e.dataTransfer?.files || []).filter(
          (f) => f.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|heic)$/i.test(f.name || '')
        );
        if (!files.length) return;
        e.preventDefault();
        e.stopPropagation();
        const wp = screenToWorld(e.clientX, e.clientY);
        files.forEach((f, idx) => {
          void uploadImageFileToCanvas(f, { x: Math.round(wp.x + idx * 24), y: Math.round(wp.y + idx * 24) });
        });
      };

      stageEl.addEventListener('wheel', onWheel, { passive: false });
      stageEl.addEventListener('dragover', onDragOver);
      stageEl.addEventListener('dragleave', onDragLeave);
      stageEl.addEventListener('drop', onDrop);
      stageEl.addEventListener('pointerdown', onPointerDown);
      stageEl.addEventListener('pointermove', onPointerMove);
      stageEl.addEventListener('pointerup', onPointerUp);
      stageEl.addEventListener('pointercancel', onPointerUp);
      stageEl.addEventListener('lostpointercapture', onLostPointerCapture);
      stageEl.addEventListener('touchcancel', onTouchCancel);
      stageEl.addEventListener('dblclick', onDblClick);
      window.addEventListener('paste', onPaste);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
      window.addEventListener('blur', onStageBlur);
      document.addEventListener('visibilitychange', onStageVisibility);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('resize', onResize);
      window.addEventListener('orientationchange', onResize);
      if (minimapCanvas) {
        minimapCanvas.addEventListener('pointerdown', onMiniDown);
        window.addEventListener('pointermove', onMiniMove);
        window.addEventListener('pointerup', onMiniUp);
      }

      stageCleanup = () => {
        stageEl?.removeEventListener('wheel', onWheel);
        stageEl?.removeEventListener('dragover', onDragOver);
        stageEl?.removeEventListener('dragleave', onDragLeave);
        stageEl?.removeEventListener('drop', onDrop);
        stageEl?.removeEventListener('pointerdown', onPointerDown);
        stageEl?.removeEventListener('pointermove', onPointerMove);
        stageEl?.removeEventListener('pointerup', onPointerUp);
        stageEl?.removeEventListener('pointercancel', onPointerUp);
        stageEl?.removeEventListener('lostpointercapture', onLostPointerCapture);
        stageEl?.removeEventListener('touchcancel', onTouchCancel);
        stageEl?.removeEventListener('dblclick', onDblClick);
        window.removeEventListener('paste', onPaste);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
        window.removeEventListener('blur', onStageBlur);
        document.removeEventListener('visibilitychange', onStageVisibility);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('resize', onResize);
        window.removeEventListener('orientationchange', onResize);
        if (minimapCanvas) {
          minimapCanvas.removeEventListener('pointerdown', onMiniDown);
          window.removeEventListener('pointermove', onMiniMove);
          window.removeEventListener('pointerup', onMiniUp);
        }
      };
    }

    // ---- Node / Edge Mutations ----
    function openInsertMenu() {
      const actions = [
        { label: _t('wb.ins.sticky'), onclick: "closeModal();RacoonWb.addNode('sticky')" },
        { label: _t('wb.ins.text'), onclick: "closeModal();RacoonWb.addNode('text')" },
        { label: _t('wb.ins.shape'), onclick: "closeModal();RacoonWb.addNode('shape')" },
        { label: _t('wb.ins.checklist'), onclick: "closeModal();RacoonWb.addNode('checklist')" },
        { label: _t('wb.ins.markdown'), onclick: "closeModal();RacoonWb.addNode('markdown')" },
        { label: _t('wb.ins.code'), onclick: "closeModal();RacoonWb.addNode('code')" },
        { label: _t('wb.ins.link'), onclick: "closeModal();RacoonWb.addNode('link')" },
        { label: _t('wb.ins.frame'), onclick: "closeModal();RacoonWb.addNode('frame')" },
        { label: _t('wb.ins.image'), onclick: 'closeModal();RacoonWb.triggerImageUpload()' },
      ];
      if (typeof openActionSheet === 'function') {
        openActionSheet(_t('wb.ins.title'), _t('wb.ins.sub'), actions);
      }
    }

    function addNodeAtCenter(kind, extraData = null, opts = null) {
      if (!stageEl || !ui.activeBoardId) return null;
      setTool('select');
      const rect = stageEl.getBoundingClientRect();
      const cx = (rect.width * 0.5 - ui.vp.x) / ui.vp.zoom;
      const cy = (rect.height * 0.5 - ui.vp.y) / ui.vp.zoom;
      const maxZ = ui.doc.nodes.reduce((m, n) => Math.max(m, Number(n.zIndex || 0)), 0);
      const id = uid(kind);
      let node;
      if (kind === 'sticky') {
        node = { id, type: 'sticky', x: Math.round(cx - 125), y: Math.round(cy - 85), width: 250, height: 170, zIndex: maxZ + 1, data: { text: '', color: 'amber', fontSize: 14, attachments: [], voiceClips: [] } };
      } else if (kind === 'text') {
        node = { id, type: 'text', x: Math.round(cx - 120), y: Math.round(cy - 30), width: 240, height: 56, zIndex: maxZ + 1, data: { text: _t('wb.def.text'), fontSize: 20, fontWeight: 'bold', color: '#EDF2FA', align: 'left' } };
      } else if (kind === 'shape') {
        node = { id, type: 'shape', x: Math.round(cx - 100), y: Math.round(cy - 50), width: 200, height: 100, zIndex: maxZ + 1, data: { shape: 'rounded', text: _t('wb.def.shape'), fill: 'rgba(35, 42, 56, 0.72)', stroke: '#60A5FA', strokeWidth: 2, strokeStyle: 'solid', fontSize: 15, textColor: '#EDF2FA' } };
      } else if (kind === 'checklist') {
        node = { id, type: 'checklist', x: Math.round(cx - 135), y: Math.round(cy - 80), width: 270, height: 150, zIndex: maxZ + 1, data: { title: _t('wb.cardChecklist'), accent: '#34D399', items: [{ id: uid('it'), text: _t('wb.def.todo1'), done: false }, { id: uid('it'), text: _t('wb.def.todo2'), done: false }] } };
      } else if (kind === 'markdown') {
        node = { id, type: 'markdown', x: Math.round(cx - 160), y: Math.round(cy - 110), width: 320, height: 220, zIndex: maxZ + 1, data: { title: _t('wb.cardMarkdown'), markdown: _t('wb.def.mdBody'), accent: '#58A6FF' } };
      } else if (kind === 'code') {
        node = { id, type: 'code', x: Math.round(cx - 170), y: Math.round(cy - 100), width: 340, height: 200, zIndex: maxZ + 1, data: { title: _t('wb.cardCode'), language: 'typescript', code: _t('wb.def.codeBody'), accent: '#38BDF8' } };
      } else if (kind === 'link') {
        node = { id, type: 'link', x: Math.round(cx - 140), y: Math.round(cy - 60), width: 280, height: 120, zIndex: maxZ + 1, data: { title: _t('wb.def.linkTitle'), url: 'https://', note: '', accent: '#38BDF8' } };
      } else if (kind === 'frame') {
        node = { id, type: 'frame', x: Math.round(cx - 240), y: Math.round(cy - 160), width: 480, height: 320, zIndex: 1, data: { title: _t('wb.def.frameTitle'), tint: 'rgba(92, 184, 246, 0.07)', border: 'rgba(92, 184, 246, 0.34)', accent: '#5CB8F6' } };
      } else if (kind === 'image' && extraData) {
        const nw = Math.max(1, Number(extraData.naturalWidth || 360));
        const nh = Math.max(1, Number(extraData.naturalHeight || 240));
        const maxW = 460, maxH = 520;
        let scale = Math.min(1, maxW / nw, maxH / nh);
        if (nw * scale < 90 && nh * scale < 90) {
          scale = Math.min(maxW / nw, maxH / nh, 90 / Math.min(nw, nh));
        }
        const w = Math.max(48, Math.round(nw * scale));
        const h = Math.max(48, Math.round(nh * scale));
        node = { id, type: 'image', x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), width: w, height: h, zIndex: maxZ + 1, data: { assetId: extraData.assetId, name: extraData.name || 'image.png', naturalWidth: nw, naturalHeight: nh, rounded: true, shadow: true } };
      }
      if (!node) return null;
      pushUndoSnapshot();
      ui.doc.nodes.push(node);
      ui.selectedEdgeId = null;
      ui.selectedNodeIds.clear();
      ui.selectedNodeIds.add(id);
      renderWorldContents();
      updateContextHud();
      if (opts?.skipD1Save) {
        pushLocalDocToCollab(true);
      } else {
        scheduleBoardSave();
      }
      if (['sticky', 'text', 'shape', 'link'].includes(kind)) {
        openNodeEditorModal(node);
      }
      return node;
    }

    function measureLocalImageFile(file) {
      return new Promise((resolve) => {
        if (!file) { resolve({ w: 360, h: 240 }); return; }
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          URL.revokeObjectURL(url);
          resolve({ w: img.naturalWidth || 360, h: img.naturalHeight || 240 });
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          resolve({ w: 360, h: 240 });
        };
        img.src = url;
      });
    }

    async function uploadImageFileToCanvas(file, atWorld = null) {
      if (!file || (typeof wbUploads?.prepare !== 'function' && typeof uploadEncryptedWbAsset !== 'function')) return;
      const ext = (String(file.name || '').split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      const preAssetId = `wb_asset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const targetBoardId = ui.activeBoardId || '';

      // Optimistic iOS Photos-style flow: render real local image immediately with top-right circular progress ring,
      // upload silently in background & inherit state across board/tab switches!
      if (typeof wbUploads?.prepare === 'function') {
        let prepared;
        let dims;
        try {
          [prepared, dims] = await Promise.all([
            wbUploads.prepare(file, { assetId: preAssetId, boardId: targetBoardId, kind: 'image' }),
            measureLocalImageFile(file),
          ]);
        } catch (err) {
          showToast(err?.message || _t('wb.imgReadErr'));
          return;
        }
        const { task, raw } = prepared;
        hydratedUrlByAsset.set(preAssetId, task.blobUrl);
        announceUploadingAssetToCollab(preAssetId);

        const imgNode = addNodeAtCenter(
          'image',
          {
            assetId: preAssetId,
            name: file.name || `image.${ext}`,
            naturalWidth: dims.w,
            naturalHeight: dims.h,
          },
          { skipD1Save: false }
        );
        if (imgNode) {
          task.nodeId = imgNode.id;
          if (atWorld && Number.isFinite(atWorld.x) && Number.isFinite(atWorld.y)) {
            imgNode.x = Math.round(atWorld.x - imgNode.width * 0.5);
            imgNode.y = Math.round(atWorld.y - imgNode.height * 0.5);
            const el = worldEl?.querySelector?.(`[data-node-id="${CSS.escape(imgNode.id)}"]`);
            if (el) { el.style.left = `${imgNode.x}px`; el.style.top = `${imgNode.y}px`; }
            scheduleBoardSave();
          }
          // Ensure snapshot in state.whiteboards includes the optimistic node immediately in case user switches boards right away
          syncLocalBoardSnapshot(true);
        }

        wbUploads.start(task, raw, {
          onDone(doneTask) {
            if (ui.activeBoardId === doneTask.boardId) {
              const stillPresent = !doneTask.nodeId || ui.doc.nodes.some((n) => n.id === doneTask.nodeId);
              if (!stillPresent) {
                clearAssetFromCollab(doneTask.assetId);
                return;
              }
              announceUploadedAssetToCollab({ assetId: doneTask.assetId, ...doneTask.meta });
              void hydrateCanvasImages(worldEl, doneTask.assetId);
              scheduleBoardSave();
            }
          },
        });
        return;
      }

      const dims = await measureLocalImageFile(file);
      announceUploadingAssetToCollab(preAssetId);
      const placeholderNode = addNodeAtCenter(
        'image',
        {
          assetId: preAssetId,
          name: file.name || `image.${ext}`,
          naturalWidth: dims.w,
          naturalHeight: dims.h,
        },
        { skipD1Save: true }
      );
      if (placeholderNode && atWorld && Number.isFinite(atWorld.x) && Number.isFinite(atWorld.y)) {
        placeholderNode.x = Math.round(atWorld.x - placeholderNode.width * 0.5);
        placeholderNode.y = Math.round(atWorld.y - placeholderNode.height * 0.5);
        const el = worldEl?.querySelector?.(`[data-node-id="${CSS.escape(placeholderNode.id)}"]`);
        if (el) { el.style.left = `${placeholderNode.x}px`; el.style.top = `${placeholderNode.y}px`; }
        pushLocalDocToCollab(true);
      }
      try {
        const meta = await uploadEncryptedWbAsset(file, preAssetId);
        const stillPresent = placeholderNode && ui.doc.nodes.some((n) => n.id === placeholderNode.id);
        if (!stillPresent) { clearAssetFromCollab(preAssetId); return; }
        announceUploadedAssetToCollab(meta);
        void hydrateCanvasImages(worldEl, preAssetId);
        scheduleBoardSave();
        showToast(_t('wb.imgInserted'));
      } catch (err) {
        clearAssetFromCollab(preAssetId);
        if (placeholderNode) {
          const idx = ui.doc.nodes.findIndex((n) => n.id === placeholderNode.id);
          if (idx >= 0) {
            ui.doc.nodes.splice(idx, 1);
            ui.selectedNodeIds.delete(placeholderNode.id);
            renderWorldContents();
            updateContextHud();
            pushLocalDocToCollab(true);
          }
        }
        showToast(err?.message || _t('wb.imgUpErr'));
      }
    }

    function triggerStickyPhotoUpload(nodeId) {
      const node = ui.doc.nodes.find((n) => n.id === nodeId && n.type === 'sticky');
      const inp = document.getElementById('wbImageUploadInp');
      if (!node || !inp || (typeof wbUploads?.prepare !== 'function' && typeof uploadEncryptedWbAsset !== 'function')) return;
      // Preserve any text typed into modal before picking photo
      const edBody = document.getElementById('wbEdBody');
      if (edBody) node.data.text = edBody.value;
      inp.value = '';
      inp.onchange = async () => {
        const files = Array.from(inp.files || []);
        if (!files.length) return;
        cancelStickyVoiceRecord(true);
        closeModal();
        const targetBoardId = ui.activeBoardId || '';

        if (typeof wbUploads?.prepare === 'function') {
          const preparedList = [];
          for (const file of files) {
            const ext = (String(file.name || '').split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
            const preAssetId = `wb_asset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
            try {
              const [{ task, raw }, dims] = await Promise.all([
                wbUploads.prepare(file, { assetId: preAssetId, boardId: targetBoardId, nodeId: node.id, kind: 'sticky-photo' }),
                measureLocalImageFile(file),
              ]);
              hydratedUrlByAsset.set(preAssetId, task.blobUrl);
              preparedList.push({ task, raw, dims, file, preAssetId, ext });
            } catch (err) {
              showToast(err?.message || _t('wb.attReadErr'));
            }
          }
          if (!preparedList.length) return;
          pushUndoSnapshot();
          if (!Array.isArray(node.data.attachments)) node.data.attachments = [];
          for (const item of preparedList) {
            node.data.attachments.push({
              id: uid('att'),
              assetId: item.preAssetId,
              name: item.file.name || `image.${item.ext}`,
              naturalWidth: item.dims.w,
              naturalHeight: item.dims.h,
            });
            announceUploadingAssetToCollab(item.preAssetId);
          }
          renderWorldContents();
          syncLocalBoardSnapshot(true);
          scheduleBoardSave();

          for (const item of preparedList) {
            wbUploads.start(item.task, item.raw, {
              onDone(doneTask) {
                if (ui.activeBoardId === doneTask.boardId) {
                  announceUploadedAssetToCollab({ assetId: doneTask.assetId, ...doneTask.meta });
                  void hydrateCanvasImages(worldEl, doneTask.assetId);
                  scheduleBoardSave();
                }
              },
            });
          }
          return;
        }

        const file = files[0];
        const ext = (String(file.name || '').split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
        const preAssetId = `wb_asset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const dims = await measureLocalImageFile(file);
        pushUndoSnapshot();
        if (!Array.isArray(node.data.attachments)) node.data.attachments = [];
        const att = { id: uid('att'), assetId: preAssetId, name: file.name || `image.${ext}`, naturalWidth: dims.w, naturalHeight: dims.h };
        node.data.attachments.push(att);
        announceUploadingAssetToCollab(preAssetId);
        renderWorldContents();
        pushLocalDocToCollab(true);
        showToast(_t('wb.attUploading'));
        try {
          const meta = await uploadEncryptedWbAsset(file, preAssetId);
          announceUploadedAssetToCollab(meta);
          void hydrateCanvasImages(worldEl, preAssetId);
          scheduleBoardSave();
          showToast(_t('wb.attUploaded'));
        } catch (err) {
          clearAssetFromCollab(preAssetId);
          node.data.attachments = (node.data.attachments || []).filter((a) => a.id !== att.id);
          renderWorldContents();
          pushLocalDocToCollab(true);
          showToast(err?.message || _t('wb.attUpErr'));
        }
      };
      inp.click();
    }

    function triggerImageUpload() {
      const inp = document.getElementById('wbImageUploadInp');
      if (!inp) return;
      inp.value = '';
      inp.onchange = () => {
        const files = Array.from(inp.files || []);
        const rect = stageEl?.getBoundingClientRect?.();
        const baseX = rect ? (rect.width * 0.5 - ui.vp.x) / ui.vp.zoom : null;
        const baseY = rect ? (rect.height * 0.5 - ui.vp.y) / ui.vp.zoom : null;
        files.forEach((f, idx) => {
          const pos = (files.length > 1 && baseX !== null && baseY !== null)
            ? { x: Math.round(baseX + idx * 28), y: Math.round(baseY + idx * 28) }
            : null;
          void uploadImageFileToCanvas(f, pos);
        });
      };
      inp.click();
    }

    function openNodeEditorModal(node) {
      if (!node) return;
      const d = node.data || {};
      if (node.type === 'link') {
        openModal(`
          <div class="modal-title">${escHtml(_t('wb.editLinkTitle'))}</div>
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px;">
            <input id="wbEdTitle" class="r-inp" enterkeyhint="next" placeholder="${escHtml(_t('bm.titleLabel'))}" value="${escHtml(d.title || '')}" />
            <input id="wbEdUrl" class="r-inp" type="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" placeholder="https://..." value="${escHtml(d.url || '')}" />
            <textarea id="wbEdBody" class="r-txt" rows="3" placeholder="${escHtml(_t('wb.editLinkNotePh'))}">${escHtml(d.note || '')}</textarea>
          </div>
          <div class="modal-foot">
            <button type="button" class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
            <button type="button" class="r-btn primary" onclick="RacoonWb.commitNodeEdit('${escJsAttr(node.id)}')">${escHtml(_t('common.save'))}</button>
          </div>
        `);
      } else if (node.type === 'markdown' || node.type === 'code' || node.type === 'checklist') {
        const bodyVal = node.type === 'markdown' ? (d.markdown || '')
          : node.type === 'code' ? (d.code || '')
          : (Array.isArray(d.items) ? d.items.map((it) => `${it.done ? '[x] ' : ''}${it.text}`).join('\n') : '');
        const hint = node.type === 'checklist' ? _t('wb.checklistHint') : '';
        openModal(`
          <div class="modal-title">${escHtml(node.type === 'code' ? _t('wb.editCodeTitle') : node.type === 'checklist' ? _t('wb.editChecklistTitle') : _t('wb.editMdTitle'))}</div>
          ${hint ? `<div style="font-size:12px;color:var(--muted);margin-bottom:8px;">${escHtml(hint)}</div>` : ''}
          <div style="display:flex;flex-direction:column;gap:8px;">
            <input id="wbEdTitle" class="r-inp" enterkeyhint="next" placeholder="${escHtml(_t('bm.titleLabel'))}" value="${escHtml(d.title || '')}" />
            ${node.type === 'code' ? `<input id="wbEdLang" class="r-inp" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" placeholder="${escHtml(_t('wb.langPlaceholder'))}" value="${escHtml(d.language || '')}" />` : ''}
            <textarea id="wbEdBody" class="r-txt" rows="7" style="font-family:${node.type === 'code' ? 'var(--mono)' : 'inherit'};">${escHtml(bodyVal)}</textarea>
          </div>
          <div class="modal-foot">
            <button type="button" class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
            <button type="button" class="r-btn primary" onclick="RacoonWb.commitNodeEdit('${escJsAttr(node.id)}')">${escHtml(_t('common.save'))}</button>
          </div>
        `);
      } else if (node.type === 'frame') {
        openModal(`
          <div class="modal-title">${escHtml(_t('wb.editFrameTitle'))}</div>
          <input id="wbEdTitle" class="r-inp" enterkeyhint="done" placeholder="${escHtml(_t('wb.frameNamePh'))}" value="${escHtml(d.title || '')}" />
          <div class="modal-foot">
            <button type="button" class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
            <button type="button" class="r-btn primary" onclick="RacoonWb.commitNodeEdit('${escJsAttr(node.id)}')">${escHtml(_t('common.save'))}</button>
          </div>
        `);
      } else {
        const val = d.text || '';
        const title = node.type === 'sticky' ? _t('wb.editStickyTitle') : node.type === 'shape' ? _t('wb.editShapeTitle') : _t('wb.editTextTitle');
        const attCount = node.type === 'sticky' && Array.isArray(d.attachments) ? d.attachments.length : 0;
        const voiceCount = node.type === 'sticky' && Array.isArray(d.voiceClips) ? d.voiceClips.length : 0;
        openModal(`
          <div class="modal-title">${escHtml(title)}</div>
          <textarea id="wbEdBody" class="r-txt" rows="6">${escHtml(val)}</textarea>
          ${node.type === 'sticky' ? `
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:10px;">
              <span id="wbStickyMediaMeta" style="font-size:12px;color:#8E8E93;">${escHtml(_t('wb.stickyMediaMeta', { att: attCount, voice: voiceCount }))}</span>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <button type="button" id="wbVoiceRecBtn" class="r-btn sm" onclick="RacoonWb.toggleStickyVoiceRecord('${escJsAttr(node.id)}')">${escHtml(_t('wb.voiceRecBtn'))}</button>
                <button type="button" class="r-btn sm" onclick="RacoonWb.triggerStickyPhotoUpload('${escJsAttr(node.id)}')">${escHtml(_t('wb.insertAttBtn'))}</button>
              </div>
            </div>
            <div id="wbStickyVoicesList" data-sticky-node-id="${escHtml(node.id)}" style="display:flex;flex-direction:column;gap:6px;margin-top:8px;">
              ${renderStickyEditorVoiceListHtml(node)}
            </div>` : ''}
          <div class="modal-foot">
            <button type="button" class="r-btn" onclick="RacoonWb.cancelStickyVoiceRecord(true);closeModal()">${escHtml(_t('common.cancel'))}</button>
            <button type="button" class="r-btn primary" onclick="RacoonWb.commitNodeEdit('${escJsAttr(node.id)}')">${escHtml(_t('common.save'))}</button>
          </div>
        `);
      }
      setTimeout(() => {
        const el = document.getElementById('wbEdBody') || document.getElementById('wbEdTitle');
        if (el) { el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch {} }
      }, 60);
    }

    function commitNodeEdit(nodeId) {
      cancelStickyVoiceRecord(true);
      const node = ui.doc.nodes.find((n) => n.id === nodeId);
      const tVal = document.getElementById('wbEdTitle')?.value;
      const bVal = document.getElementById('wbEdBody')?.value;
      const uVal = document.getElementById('wbEdUrl')?.value;
      const lVal = document.getElementById('wbEdLang')?.value;
      closeModal();
      if (!node) return;
      pushUndoSnapshot();
      if (node.type === 'link') {
        node.data.title = (tVal || '').trim() || _t('wb.cardLink');
        node.data.url = (uVal || '').trim();
        node.data.note = bVal || '';
      } else if (node.type === 'markdown') {
        node.data.title = (tVal || '').trim() || _t('wb.cardMarkdown');
        node.data.markdown = bVal || '';
      } else if (node.type === 'code') {
        node.data.title = (tVal || '').trim() || _t('wb.cardCode');
        node.data.language = (lVal || '').trim();
        node.data.code = bVal || '';
      } else if (node.type === 'checklist') {
        node.data.title = (tVal || '').trim() || _t('wb.cardChecklist');
        const lines = String(bVal || '').split('\n').map((s) => s.trim()).filter(Boolean);
        node.data.items = lines.map((line) => {
          const done = /^\[x\]\s*/i.test(line);
          return { id: uid('it'), text: line.replace(/^\[[x ]\]\s*/i, ''), done };
        });
      } else if (node.type === 'frame') {
        node.data.title = (tVal || '').trim() || _t('wb.type.frame');
      } else {
        node.data.text = bVal ?? '';
      }
      renderWorldContents();
      scheduleBoardSave();
    }

    function deleteSelectedNodes() {
      if (ui.selectedNodeIds.size === 0) return;
      pushUndoSnapshot();
      const delSet = new Set(ui.selectedNodeIds);
      for (const n of ui.doc.nodes) {
        if (!delSet.has(n.id)) continue;
        if (n.type === 'image' && n.data?.assetId) {
          wbUploads?.cancel?.(n.data.assetId);
          clearAssetFromCollab(n.data.assetId);
        } else if (n.type === 'sticky') {
          for (const a of (Array.isArray(n.data?.attachments) ? n.data.attachments : [])) {
            if (a?.assetId) { wbUploads?.cancel?.(a.assetId); clearAssetFromCollab(a.assetId); }
          }
          for (const v of (Array.isArray(n.data?.voiceClips) ? n.data.voiceClips : [])) {
            if (v?.assetId) { wbUploads?.cancel?.(v.assetId); clearAssetFromCollab(v.assetId); }
          }
        }
      }
      ui.doc.nodes = ui.doc.nodes.filter((n) => !delSet.has(n.id));
      ui.doc.edges = ui.doc.edges.filter((e) => !delSet.has(e.fromNodeId) && !delSet.has(e.toNodeId));
      ui.selectedNodeIds.clear();
      renderWorldContents();
      updateContextHud();
      scheduleBoardSave();
    }

    function duplicateSelected() {
      if (ui.selectedNodeIds.size === 0) return;
      pushUndoSnapshot();
      const maxZ = ui.doc.nodes.reduce((m, n) => Math.max(m, Number(n.zIndex || 0)), 0);
      const nextSel = new Set();
      let z = maxZ + 1;
      for (const nid of ui.selectedNodeIds) {
        const src = ui.doc.nodes.find((n) => n.id === nid);
        if (!src) continue;
        const copy = JSON.parse(JSON.stringify(src));
        copy.id = uid(src.type);
        copy.x = Number(src.x || 0) + 28;
        copy.y = Number(src.y || 0) + 28;
        copy.zIndex = z++;
        copy.locked = false;
        ui.doc.nodes.push(copy);
        nextSel.add(copy.id);
      }
      ui.selectedNodeIds = nextSel;
      renderWorldContents();
      updateContextHud();
      scheduleBoardSave();
    }

    function alignSelected(dir) {
      if (ui.selectedNodeIds.size < 2) return;
      const targets = Array.from(ui.selectedNodeIds)
        .map((id) => ui.doc.nodes.find((n) => n.id === id))
        .filter((n) => n && !n.locked);
      if (targets.length < 2) return;
      pushUndoSnapshot();
      if (dir === 'left') {
        const minX = Math.min(...targets.map((n) => Number(n.x || 0)));
        targets.forEach((n) => { n.x = minX; });
      } else if (dir === 'top') {
        const minY = Math.min(...targets.map((n) => Number(n.y || 0)));
        targets.forEach((n) => { n.y = minY; });
      }
      renderWorldContents();
      scheduleBoardSave();
    }

    function openSelectedNodeMore() {
      if (ui.selectedNodeIds.size !== 1) return;
      const nid = Array.from(ui.selectedNodeIds)[0];
      const node = ui.doc.nodes.find((n) => n.id === nid);
      if (!node) return;
      const actions = [];
      if (node.type === 'shape') {
        for (const sk of SHAPE_KINDS) {
          if (node.data?.shape !== sk.key) {
            actions.push({ label: _t('wb.switchShape', { label: _t(sk.labelKey) }), onclick: `closeModal();RacoonWb.setSelectedShapeKind('${sk.key}')` });
          }
        }
      }
      actions.push({ label: _t('wb.duplicate'), onclick: 'closeModal();RacoonWb.duplicateSelected()' });
      actions.push({ label: _t('wb.bringFront'), onclick: "closeModal();RacoonWb.reorderSelected('front')" });
      actions.push({ label: _t('wb.sendBack'), onclick: "closeModal();RacoonWb.reorderSelected('back')" });
      actions.push({ label: node.locked ? _t('wb.unlockElem') : _t('wb.lockPos'), onclick: 'closeModal();RacoonWb.toggleSelectedLock()' });
      actions.push({ label: _t('wb.deleteElem'), danger: true, onclick: 'closeModal();RacoonWb.deleteSelectedNodes()' });
      if (typeof openActionSheet === 'function') {
        openActionSheet(_t('wb.tbElemAria'), `${node.width} × ${node.height}`, actions);
      }
    }

    function reorderSelected(where) {
      if (ui.selectedNodeIds.size !== 1) return;
      const node = ui.doc.nodes.find((n) => n.id === Array.from(ui.selectedNodeIds)[0]);
      if (!node) return;
      pushUndoSnapshot();
      if (where === 'front') {
        node.zIndex = ui.doc.nodes.reduce((m, n) => Math.max(m, Number(n.zIndex || 0)), 0) + 1;
      } else {
        const minZ = ui.doc.nodes.reduce((m, n) => Math.min(m, Number(n.zIndex || 1)), 1);
        node.zIndex = Math.max(1, minZ - 1);
      }
      renderWorldContents();
      scheduleBoardSave();
    }

    function toggleSelectedLock() {
      if (ui.selectedNodeIds.size !== 1) return;
      const node = ui.doc.nodes.find((n) => n.id === Array.from(ui.selectedNodeIds)[0]);
      if (!node) return;
      pushUndoSnapshot();
      node.locked = !node.locked;
      renderWorldContents();
      updateContextHud();
      scheduleBoardSave();
    }

    function deleteSelectedEdge() {
      if (!ui.selectedEdgeId) return;
      pushUndoSnapshot();
      ui.doc.edges = ui.doc.edges.filter((e) => e.id !== ui.selectedEdgeId);
      ui.selectedEdgeId = null;
      renderWorldContents();
      updateContextHud();
      scheduleBoardSave();
    }

    function cycleEdgeStyle() {
      const edge = ui.doc.edges.find((e) => e.id === ui.selectedEdgeId);
      if (!edge) return;
      pushUndoSnapshot();
      const order = ['curve', 'straight', 'orthogonal'];
      edge.style = order[(order.indexOf(edge.style || 'curve') + 1) % order.length];
      refreshSvgLayerOnly();
      updateContextHud();
      scheduleBoardSave();
    }

    function toggleEdgeDashed() {
      const edge = ui.doc.edges.find((e) => e.id === ui.selectedEdgeId);
      if (!edge) return;
      pushUndoSnapshot();
      edge.dashed = !edge.dashed;
      refreshSvgLayerOnly();
      updateContextHud();
      scheduleBoardSave();
    }

    function setEdgeColor(c) {
      const edge = ui.doc.edges.find((e) => e.id === ui.selectedEdgeId);
      if (!edge) return;
      pushUndoSnapshot();
      edge.color = c;
      refreshSvgLayerOnly();
      updateContextHud();
      scheduleBoardSave();
    }

    function promptEdgeLabel() {
      const edge = ui.doc.edges.find((e) => e.id === ui.selectedEdgeId);
      if (!edge) return;
      openModal(`
        <div class="modal-title">${escHtml(_t('wb.edgeLabelModal'))}</div>
        <input id="wbEdgeLblInp" class="r-inp" enterkeyhint="done" placeholder="${escHtml(_t('wb.edgeLabelPh'))}" value="${escHtml(edge.label || '')}" />
        <div class="modal-foot">
          <button type="button" class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
          <button type="button" class="r-btn primary" onclick="RacoonWb.commitEdgeLabel()">${escHtml(_t('common.save'))}</button>
        </div>
      `);
      setTimeout(() => document.getElementById('wbEdgeLblInp')?.focus(), 50);
    }

    function commitEdgeLabel() {
      const edge = ui.doc.edges.find((e) => e.id === ui.selectedEdgeId);
      const val = (document.getElementById('wbEdgeLblInp')?.value || '').trim();
      closeModal();
      if (!edge) return;
      pushUndoSnapshot();
      edge.label = val;
      refreshSvgLayerOnly();
      scheduleBoardSave();
    }

    // ==================== GALLERY VIEW ====================
    function renderGallery() {
      destroyStageListeners();
      stopActiveAudio();
      getAppViewEl()?.classList.remove('in-wb-canvas');

      const mount = getMountEl();
      if (!mount) return;
      const sharedSearchVal = getSearchInputEl?.()?.value;
      if (typeof sharedSearchVal === 'string') ui.search = sharedSearchVal;

      const allBoards = Array.from(state.whiteboards.values());
      const normalBoards = allBoards.filter((b) => b.id !== QUICK_STICKY_BOARD_ID && b.kind !== 'quick_sticky');
      const quickBoard = state.whiteboards.get(QUICK_STICKY_BOARD_ID);
      const quickCount = Number(quickBoard?.node_count || 0);
      const weekAgo = Date.now() - 7 * 86400000;
      const recentCount = normalBoards.filter((b) => Number(b.updated_at || 0) >= weekAgo).length;
      const favCount = normalBoards.filter((b) => Boolean(b.pinned)).length;

      const q = ui.search.trim().toLowerCase();
      let filtered = normalBoards.slice();
      if (ui.category === 'recent') filtered = filtered.filter((b) => Number(b.updated_at || 0) >= weekAgo);
      else if (ui.category === 'favorites') filtered = filtered.filter((b) => Boolean(b.pinned));
      if (q) filtered = filtered.filter((b) => extractBoardSearchText(b).includes(q));
      filtered.sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return Number(b.updated_at || 0) - Number(a.updated_at || 0);
      });

      const groupMap = new Map();
      for (const b of filtered) {
        const g = timeGroupKey(b.updated_at);
        if (!groupMap.has(g.key)) groupMap.set(g.key, { ...g, boards: [] });
        groupMap.get(g.key).boards.push(b);
      }
      const groups = Array.from(groupMap.values()).sort((a, b) => a.order - b.order);

      const headingMeta = ui.category === 'favorites' ? { title: _t('wb.catFav'), color: '#FB7185' }
        : ui.category === 'recent' ? { title: _t('wb.catRecent'), color: '#FBBF24' }
        : { title: _t('wb.catAll'), color: '#E2E8F0' };
      const moreSvg = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.75"/><circle cx="12" cy="12" r="1.75"/><circle cx="18.5" cy="12" r="1.75"/></svg>`;

      const isSyncingEmpty = !q && ui.category === 'all' && Boolean(state.syncProgress?.active) && (Boolean(state.syncProgress?.initialLoad) || groups.length === 0);
      const conflictBoards = normalBoards.filter((b) => isConflictCopyTitle(b.title));
      const showInlineWbCreate = typeof window !== 'undefined' && window.innerWidth <= 780 && !q && !ui.batchMode && ui.category !== 'favorites';
      const wbCreateGridCard = showInlineWbCreate
        ? `<button type="button" class="wbg-card wbg-create-card" data-inline-create="whiteboard" onclick="RacoonWb.createNewBoard()">
            <div class="wbg-preview wbg-create-preview">
              <span class="m-ic-plus" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span>
            </div>
            <div class="wbg-card-foot wbg-create-foot">
              <div class="wbg-card-copy">
                <div class="wbg-card-title wbg-create-title">${escHtml(_t('wb.newBoard'))}</div>
                <div class="wbg-card-meta"><span>${escHtml(_t('wb.blankInfinite'))}</span></div>
              </div>
            </div>
          </button>`
        : '';
      const wbCreateListRow = showInlineWbCreate
        ? `<button type="button" class="m-inline-create is-wb" data-inline-create="whiteboard" onclick="RacoonWb.createNewBoard()"><span class="m-ic-plus" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span><span class="m-ic-label">${escHtml(_t('wb.newBoard'))}</span></button>`
        : '';
      const cardsMarkup = isSyncingEmpty
        ? (typeof renderSyncingStageHtml === 'function' ? renderSyncingStageHtml(_t('nav.whiteboards')) : '')
        : groups.length === 0
        ? `<div class="wbg-empty">
            <div class="wbg-empty-txt">${escHtml(q ? _t('wb.emptySearch') : ui.category === 'favorites' ? _t('wb.emptyFav') : _t('wb.emptyBoards'))}</div>
            ${!q && ui.category !== 'favorites' ? `<div style="display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:10px;">
              <button type="button" class="r-btn primary" onclick="RacoonWb.createNewBoard()">${escHtml(_t('wb.newCanvasPlus'))}</button>
              <button type="button" class="r-btn" onclick="RacoonWb.openTemplatesModal()">${escHtml(_t('wb.newFromTplPlus'))}</button>
            </div>` : ''}
          </div>`
        : groups.map((g, gIdx) => `
          <section class="wbg-section">
            <div class="wbg-time-label">${g.label}</div>
            ${ui.layout === 'grid'
              ? `<div class="wbg-grid">${gIdx === 0 ? wbCreateGridCard : ''}${g.boards.map((b) => {
                const isSel = ui.batchMode && ui.batchSelectedIds.has(b.id);
                const isConflict = isConflictCopyTitle(b.title);
                const upSummary = wbUploads?.getBoardSummary?.(b.id) || null;
                const clickAct = ui.batchMode ? `RacoonWb.toggleBatchSelect('${escJsAttr(b.id)}')` : `RacoonWb.openBoard('${escJsAttr(b.id)}')`;
                return `
                <article class="wbg-card${isSel ? ' is-batch-sel' : ''}" data-board-id="${escHtml(b.id)}" onclick="${clickAct}">
                  <div class="wbg-preview">
                    ${safeImgDataUrl(b.thumbnail)
                      ? `<img class="wbg-thumb-img" src="${escHtml(safeImgDataUrl(b.thumbnail))}" alt="${escHtml(b.title)}" draggable="false" />`
                      : buildMiniSvgPreview(b)}
                    ${upSummary ? wbUploads.buildRingHtml(upSummary, true, false) : ''}
                    ${!ui.batchMode && isConflict ? `<button type="button" class="wbg-conflict-diff-pill" title="${escHtml(_t('wb.conflictDiffTitle'))}" onclick="event.stopPropagation();RacoonWb.openConflictDiffModal('${escJsAttr(b.id)}')" style="position:absolute;top:8px;left:8px;z-index:3;padding:3px 9px;border-radius:999px;border:0.5px solid rgba(251,191,36,.46);background:rgba(24,20,14,.78);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#FCD34D;font-size:11px;font-weight:600;line-height:1.35;cursor:pointer;">${escHtml(_t('note.diffBtn'))}</button>` : ''}
                    ${b.pinned ? `<span class="wbg-fav-pill" aria-label="${escHtml(_t('wb.favorited'))}"><svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 13.4s-4.7-2.95-4.7-6.35A2.75 2.75 0 0 1 8 5.15a2.75 2.75 0 0 1 4.7 1.9C12.7 10.45 8 13.4 8 13.4Z"/></svg></span>` : ''}
                    ${ui.batchMode ? `<span class="wbg-batch-check${isSel ? ' checked' : ''}" aria-hidden="true">${isSel ? '✓' : ''}</span>` : ''}
                  </div>
                  <div class="wbg-card-foot">
                    <div class="wbg-card-copy">
                      <div class="wbg-card-title">${escHtml(b.title || _t('common.untitledBoard'))}</div>
                      <div class="wbg-card-meta"><span>${fmtRelDate(b.updated_at)}</span><span>·</span><span>${escHtml(_t('wb.elemCount', { n: Number(b.node_count || 0) }))}</span></div>
                    </div>
                    ${ui.batchMode ? '' : `<button type="button" class="wbg-card-more" title="${escHtml(_t('common.moreActions'))}" aria-label="${escHtml(_t('common.moreActions'))}" onclick="event.stopPropagation();RacoonWb.openBoardMenu('${escJsAttr(b.id)}')">${moreSvg}</button>`}
                  </div>
                </article>`;
              }).join('')}</div>`
              : `<div class="wbg-list">${gIdx === 0 ? wbCreateListRow : ''}${g.boards.map((b) => {
                const isSel = ui.batchMode && ui.batchSelectedIds.has(b.id);
                const isConflict = isConflictCopyTitle(b.title);
                const upSummary = wbUploads?.getBoardSummary?.(b.id) || null;
                const clickAct = ui.batchMode ? `RacoonWb.toggleBatchSelect('${escJsAttr(b.id)}')` : `RacoonWb.openBoard('${escJsAttr(b.id)}')`;
                return `
                <div class="wbg-list-row${isSel ? ' is-batch-sel' : ''}" data-board-id="${escHtml(b.id)}" onclick="${clickAct}" style="position:relative;">
                  <div class="wbg-list-thumb" style="position:relative;">${safeImgDataUrl(b.thumbnail) ? `<img src="${escHtml(safeImgDataUrl(b.thumbnail))}" alt="" />` : buildMiniSvgPreview(b)}${upSummary ? wbUploads.buildRingHtml(upSummary, true, false) : ''}</div>
                  <div class="wbg-list-info">
                    <div class="wbg-card-title">${b.pinned ? '<span style="color:#FB7185;margin-right:4px;">♥</span>' : ''}${escHtml(b.title || _t('common.untitledBoard'))}</div>
                    <div class="wbg-card-meta"><span>${fmtRelDate(b.updated_at)}</span><span>·</span><span>${escHtml(_t('wb.elemCount', { n: Number(b.node_count || 0) }))}</span></div>
                  </div>
                  ${!ui.batchMode && isConflict ? `<button type="button" class="wbg-conflict-diff-pill" title="${escHtml(_t('wb.conflictDiffTitle'))}" onclick="event.stopPropagation();RacoonWb.openConflictDiffModal('${escJsAttr(b.id)}')" style="padding:4px 10px;border-radius:999px;border:0.5px solid rgba(251,191,36,.46);background:rgba(251,191,36,.12);color:#FCD34D;font-size:11.5px;font-weight:600;line-height:1.3;cursor:pointer;flex-shrink:0;margin-right:4px;">${escHtml(_t('note.diffBtn'))}</button>` : ''}
                  ${ui.batchMode
                    ? `<span class="wbg-batch-check${isSel ? ' checked' : ''}" style="position:static;">${isSel ? '✓' : ''}</span>`
                    : `<button type="button" class="wbg-card-more" title="${escHtml(_t('common.moreActions'))}" onclick="event.stopPropagation();RacoonWb.openBoardMenu('${escJsAttr(b.id)}')">${moreSvg}</button>`}
                </div>`;
              }).join('')}</div>`}
          </section>
        `).join('');

      mount.innerHTML = `
        <div class="wbg-layout">
          <aside class="wbg-sidebar${ui.sidebarOpen ? '' : ' collapsed'}">
            <div class="wbg-side-top">
              <span class="wbg-side-label">${escHtml(_t('wb.sideLabel'))}</span>
              <button type="button" class="wbg-icon-btn" title="${escHtml(_t('wb.collapseSide'))}" onclick="RacoonWb.toggleSidebar()">
                <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.45"><rect x="2.25" y="3" width="13.5" height="12" rx="2.2"/><path d="M6.75 3v12"/></svg>
              </button>
            </div>
            <nav class="wbg-cat-nav">
              <button type="button" class="wbg-cat-item${ui.category === 'all' ? ' active' : ''}" onclick="RacoonWb.setCategory('all')">
                <span class="wbg-cat-badge blue"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2.5" y="3" width="11" height="10" rx="1.8"/><path d="M5.5 6.3h5M5.5 9.5h3.2" stroke-linecap="round"/></svg></span>
                <span class="wbg-cat-name">${escHtml(_t('wb.catAll'))}</span><span class="wbg-cat-cnt">${normalBoards.length}</span>
              </button>
              <button type="button" class="wbg-cat-item" onclick="RacoonWb.openQuickStickyBoard()">
                <span class="wbg-cat-badge gold"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3.2 2.8h9.6a1 1 0 0 1 1 1v6.2l-3.6 3.2H3.2a1 1 0 0 1-1-1V3.8a1 1 0 0 1 1-1Z"/><path d="M10.2 13.2v-2.6a.6.6 0 0 1 .6-.6h3"/></svg></span>
                <span class="wbg-cat-name">${escHtml(_t('wb.catQuickSticky'))}</span><span class="wbg-cat-cnt">${quickCount}</span>
              </button>
              <button type="button" class="wbg-cat-item${ui.category === 'recent' ? ' active' : ''}" onclick="RacoonWb.setCategory('recent')">
                <span class="wbg-cat-badge amber"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"><circle cx="8" cy="8" r="5.2"/><path d="M8 5.2V8l2 1.3"/></svg></span>
                <span class="wbg-cat-name">${escHtml(_t('wb.catRecent'))}</span><span class="wbg-cat-cnt">${recentCount}</span>
              </button>
              <button type="button" class="wbg-cat-item${ui.category === 'favorites' ? ' active' : ''}" onclick="RacoonWb.setCategory('favorites')">
                <span class="wbg-cat-badge rose"><svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 13.4s-4.7-2.95-4.7-6.35A2.75 2.75 0 0 1 8 5.15a2.75 2.75 0 0 1 4.7 1.9C12.7 10.45 8 13.4 8 13.4Z"/></svg></span>
                <span class="wbg-cat-name">${escHtml(_t('wb.catFav'))}</span><span class="wbg-cat-cnt">${favCount}</span>
              </button>
            </nav>
            <div style="flex:1;"></div>
            <div class="wbg-side-foot">
              <button type="button" class="wbg-qs-btn" onclick="RacoonWb.openQuickStickyComposer()">${escHtml(_t('wb.addQuickSticky'))}</button>
            </div>
          </aside>

          <section class="wbg-main">
            <div class="glass-dock-wrap">
              <div class="glass-dock">
                ${!ui.sidebarOpen ? `<button type="button" class="wbg-dock-btn" title="${escHtml(_t('wb.expandSide'))}" onclick="RacoonWb.toggleSidebar()"><svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.45"><rect x="2.25" y="3" width="13.5" height="12" rx="2.2"/><path d="M6.75 3v12"/></svg></button>` : ''}
                <div class="dock-search">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
                  <input id="wbgSearchInp" type="text" value="${escHtml(ui.search)}" placeholder="${escHtml(_t('wb.searchPlaceholder'))}" oninput="RacoonWb.onSearchInput(this.value)" />
                </div>
                <span class="wbg-dock-sep"></span>
                <div class="wbg-view-sw">
                  <button type="button" class="wbg-vs-btn${ui.layout === 'grid' ? ' active' : ''}" title="${escHtml(_t('wb.gridView'))}" onclick="RacoonWb.setLayout('grid')">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2.4" y="2.4" width="4.4" height="4.4" rx="1"/><rect x="9.2" y="2.4" width="4.4" height="4.4" rx="1"/><rect x="2.4" y="9.2" width="4.4" height="4.4" rx="1"/><rect x="9.2" y="9.2" width="4.4" height="4.4" rx="1"/></svg>
                  </button>
                  <button type="button" class="wbg-vs-btn${ui.layout === 'list' ? ' active' : ''}" title="${escHtml(_t('wb.listView'))}" onclick="RacoonWb.setLayout('list')">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M3 4.5h10M3 8h10M3 11.5h10"/></svg>
                  </button>
                </div>
                <span class="wbg-dock-sep"></span>
                ${conflictBoards.length > 0 ? `<button type="button" class="wbg-dock-btn" style="color:#FDA4AF;" onclick="RacoonWb.cleanupConflictCopies()">${escHtml(_t('wb.cleanConflictsBtn', { n: conflictBoards.length }))}</button>` : ''}
                <button type="button" class="wbg-dock-btn${ui.batchMode ? ' accent' : ''}" onclick="RacoonWb.toggleBatchMode()">${escHtml(ui.batchMode ? _t('wb.doneBatch') : _t('wb.batchManage'))}</button>
                <button type="button" class="wbg-dock-btn" onclick="RacoonWb.openTemplatesModal()">
                  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="5.5" height="5.5" rx="1.2"/><rect x="10" y="2.5" width="5.5" height="5.5" rx="1.2"/><rect x="2.5" y="10" width="5.5" height="5.5" rx="1.2"/><path d="M12.75 10.2v5.1M10.2 12.75h5.1"/></svg>
                  <span>${escHtml(_t('wb.fromTemplate'))}</span>
                </button>
                <button type="button" class="wbg-dock-btn accent" onclick="RacoonWb.createNewBoard()">
                  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 4v10M4 9h10"/></svg>
                  <span>${escHtml(_t('wb.newCanvas'))}</span>
                </button>
              </div>
            </div>
            <div class="wbg-scroll">
              ${isSyncingEmpty ? '' : `<h1 class="wbg-heading" style="color:${headingMeta.color};">${escHtml(headingMeta.title)}</h1>`}
              ${!isSyncingEmpty && !ui.batchMode && isMobileView?.() && groups.length > 0 ? `
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px;overflow-x:auto;-webkit-overflow-scrolling:touch;">
                  <button type="button" onclick="RacoonWb.openTemplatesModal()" style="display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:999px;border:0.5px solid rgba(96,165,250,.34);background:rgba(56,139,253,.14);color:#BFDBFE;font-size:12.5px;font-weight:600;cursor:pointer;flex-shrink:0;">
                    <span>✦</span><span>${escHtml(_t('sheet.newFromTemplate'))}</span>
                  </button>
                  <button type="button" onclick="RacoonWb.openQuickStickyComposer()" style="display:inline-flex;align-items:center;gap:5px;padding:7px 12px;border-radius:999px;border:0.5px solid rgba(245,184,65,.32);background:rgba(245,184,65,.12);color:#FDE68A;font-size:12.5px;font-weight:600;cursor:pointer;flex-shrink:0;">
                    <span>${escHtml(_t('wb.addQuickStickyShort'))}</span>
                  </button>
                </div>` : ''}
              ${cardsMarkup}
            </div>
            ${ui.batchMode ? `
              <div class="wbg-batch-bar">
                <span>${_t('wb.batchSelected', { n: ui.batchSelectedIds.size })}</span>
                <button type="button" class="wbc-cap-txt" onclick="RacoonWb.selectAllBatch()">${escHtml(_t('wb.selectAll'))}</button>
                <button type="button" class="wbc-cap-txt" style="color:#FF6961;" onclick="RacoonWb.confirmBatchDelete()" ${ui.batchSelectedIds.size === 0 ? 'disabled style="opacity:.45;color:#FF6961;"' : ''}>${escHtml(_t('wb.deleteSelected'))}</button>
                <button type="button" class="wbc-cap-txt" onclick="RacoonWb.toggleBatchMode()">${escHtml(_t('common.done'))}</button>
              </div>` : ''}
          </section>
        </div>
      `;
    }

    // ==================== INFINITE CANVAS DETAIL VIEW ====================
    function renderCanvasView() {
      const mount = getMountEl();
      if (!mount) return;
      const wb = state.whiteboards.get(ui.activeBoardId);
      if (!wb) { ui.activeBoardId = null; renderGallery(); return; }
      getAppViewEl()?.classList.add('in-wb-canvas');

      mount.innerHTML = `
        <div class="wbc-root">
          <input id="wbImageUploadInp" type="file" accept="image/*" multiple style="display:none;" />
          <div id="wbCanvasStage" class="wbc-stage">
            <div id="wbCanvasWorld" class="wbc-world"></div>
            <div id="wbMarquee" class="wbc-marquee hidden"></div>
          </div>

          <!-- Top Floating Liquid Glass Bar: Title Pill + Undo/Redo & Desktop Zoom Pills -->
          <div class="wbc-top-bar">
            <div class="wbc-glass-pill">
              <span id="wbSyncDot" class="wbc-sync-dot" title="${escHtml(_t('wb.syncClean'))}"></span>
              <button id="wbCanvasTitle" type="button" class="wbc-title-btn" data-i18n-title="wb.clickRename" title="${escHtml(_t('wb.clickRename'))}" onclick="RacoonWb.promptRenameBoard('${escJsAttr(wb.id)}')">${escHtml(wb.title || _t('common.untitledBoard'))}</button>
            </div>

            <div class="wbc-top-right">
              <div id="wbCollabPill" class="wbc-glass-pill wbc-collab-pill hidden" aria-live="polite"></div>
              <div class="wbc-glass-pill wbc-undo-pill">
                <button type="button" id="wbUndoBtn" class="wbc-zoom-btn" data-i18n-title="wb.undoTitle" data-i18n-aria="kbd.undo" title="${escHtml(_t('wb.undoTitle'))}" aria-label="${escHtml(_t('kbd.undo'))}" onclick="RacoonWb.undo()" disabled>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="width:16px;height:16px;"><path d="M9 14 4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>
                </button>
                <button type="button" id="wbRedoBtn" class="wbc-zoom-btn" data-i18n-title="wb.redoTitle" data-i18n-aria="kbd.redo" title="${escHtml(_t('wb.redoTitle'))}" aria-label="${escHtml(_t('kbd.redo'))}" onclick="RacoonWb.redo()" disabled>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="width:16px;height:16px;"><path d="m15 14 5-5-5-5"/><path d="M4 20v-7a4 4 0 0 1 4-4h12"/></svg>
                </button>
              </div>
              <div class="wbc-glass-pill wbc-zoom-pill">
                <button type="button" class="wbc-zoom-btn" data-i18n-title="vault.zoomOut" title="${escHtml(_t('vault.zoomOut'))}" onclick="RacoonWb.zoomOut()">−</button>
                <button type="button" id="wbZoomPct" class="wbc-zoom-pct mono" data-i18n-title="vault.zoomReset" title="${escHtml(_t('vault.zoomReset'))}" onclick="RacoonWb.resetZoom()">100%</button>
                <button type="button" class="wbc-zoom-btn" data-i18n-title="vault.zoomIn" title="${escHtml(_t('vault.zoomIn'))}" onclick="RacoonWb.zoomIn()">+</button>
              </div>
            </div>
          </div>

          <!-- Context Liquid Glass Capsule (Pen / Node / Multi-Select / Edge) -->
          <div id="wbSelectionHud" class="wbc-sel-wrap hidden"></div>

          <!-- Desktop Interactive Minimap -->
          <div id="wbMinimapBox" class="wbc-minimap${ui.showMinimap ? '' : ' hidden'}">
            <canvas id="wbMinimapCanvas" width="176" height="112"></canvas>
          </div>

          <!-- Bottom Floating Liquid Glass Dock (Exact 54px iOS 26 Standard matching Note Detail Dock!) -->
          <div class="wbc-dock-wrap" data-i18n-aria="wb.canvasToolbarAria" aria-label="${escHtml(_t('wb.canvasToolbarAria'))}">
            <div class="wbc-dock-inner">
              <button type="button" class="wbc-glass-orb" data-i18n-title="wb.backToBoards" data-i18n-aria="wb.backToBoards" title="${escHtml(_t('wb.backToBoards'))}" aria-label="${escHtml(_t('wb.backToBoards'))}" onclick="RacoonWb.closeBoard()">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.2 18.2 9 12l6.2-6.2"/></svg>
              </button>

              <div class="wbc-glass-capsule" role="toolbar" data-i18n-aria="wb.canvasModesAria" aria-label="${escHtml(_t('wb.canvasModesAria'))}">
                <button type="button" class="wbc-cap-btn active" data-wb-tool="select" data-i18n-title="wb.toolSelectTitle" data-i18n-aria="wb.toolSelect" title="${escHtml(_t('wb.toolSelectTitle'))}" aria-label="${escHtml(_t('wb.toolSelect'))}" onclick="RacoonWb.setTool('select')">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3.5 18.5 11l-6.2 1.6-2.5 6.2L5 3.5Z"/></svg>
                </button>
                <button type="button" class="wbc-cap-btn" data-wb-tool="pan" data-i18n-title="wb.toolPanTitle" data-i18n-aria="wb.toolPan" title="${escHtml(_t('wb.toolPanTitle'))}" aria-label="${escHtml(_t('wb.toolPan'))}" onclick="RacoonWb.setTool('pan')">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11V6a2 2 0 0 0-4 0v4M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8l-1.5-1.5a2 2 0 0 0-2.8 2.8l4.6 4.7A4 4 0 0 0 9.1 21H15a5 5 0 0 0 5-5v-5a2 2 0 0 0-2 0Z"/></svg>
                </button>
                <button type="button" class="wbc-cap-btn" data-wb-tool="pen" data-i18n-title="wb.toolPenTitle" data-i18n-aria="wb.toolPen" title="${escHtml(_t('wb.toolPenTitle'))}" aria-label="${escHtml(_t('wb.toolPen'))}" onclick="RacoonWb.setTool('pen')">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M16.2 3.8a2.3 2.3 0 0 1 3.3 3.3L9.2 17.4 4.8 18.7l1.3-4.4L16.2 3.8Z"/><path d="M14.3 5.7l3.3 3.3"/></svg>
                </button>
                <button type="button" class="wbc-cap-btn" data-wb-tool="eraser" data-i18n-title="wb.toolEraserTitle" data-i18n-aria="wb.toolEraser" title="${escHtml(_t('wb.toolEraserTitle'))}" aria-label="${escHtml(_t('wb.toolEraser'))}" onclick="RacoonWb.setTool('eraser')">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>
                </button>
                <span class="nd-sep" aria-hidden="true"></span>
                <button type="button" class="wbc-cap-btn" data-i18n-title="wb.insertElem" data-i18n-aria="wb.insertElem" title="${escHtml(_t('wb.insertElem'))}" aria-label="${escHtml(_t('wb.insertElem'))}" onclick="RacoonWb.openInsertMenu()">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
                </button>
              </div>

              <button type="button" class="wbc-glass-orb" data-i18n-title="wb.canvasMenuTitle" data-i18n-aria="common.more" title="${escHtml(_t('wb.canvasMenuTitle'))}" aria-label="${escHtml(_t('common.more'))}" onclick="RacoonWb.openCanvasMenu()">
                <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5.5" cy="12" r="1.75"/><circle cx="12" cy="12" r="1.75"/><circle cx="18.5" cy="12" r="1.75"/></svg>
              </button>
            </div>
          </div>
        </div>
      `;

      bindCanvasInteractions();
      updateToolButtons();
      updateUndoRedoButtons();
      updateContextHud();
      renderWorldContents();
      fitContentToStage();
    }

    // ==================== HIGH-RES PNG & VECTOR SVG EXPORT ====================
    function loadImageFromUrl(url, timeoutMs = 2500) {
      return new Promise((resolve) => {
        if (!url) { resolve(null); return; }
        let settled = false;
        const done = (val) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(val);
        };
        const img = new Image();
        try { img.crossOrigin = 'anonymous'; } catch {}
        img.onload = () => done(img.naturalWidth > 0 ? img : null);
        img.onerror = () => done(null);
        const timer = setTimeout(() => done(null), timeoutMs);
        img.src = url;
      });
    }

    async function resolveHydratedImageEl(nodeId, assetId) {
      const aid = String(assetId || '').trim();
      if (worldEl) {
        if (nodeId && aid) {
          const exact = worldEl.querySelector(`.wbc-node[data-node-id="${CSS.escape(nodeId)}"] img[data-wb-asset="${CSS.escape(aid)}"]`);
          if (exact && exact.complete && exact.naturalWidth > 0) return exact;
        }
        if (nodeId) {
          const byNode = worldEl.querySelector(`.wbc-node[data-node-id="${CSS.escape(nodeId)}"] img.wbc-img-el`);
          if (byNode && byNode.complete && byNode.naturalWidth > 0) return byNode;
        }
        if (aid) {
          const byAsset = worldEl.querySelector(`img[data-wb-asset="${CSS.escape(aid)}"]`);
          if (byAsset && byAsset.complete && byAsset.naturalWidth > 0) return byAsset;
        }
      }
      if (aid && hydratedUrlByAsset.has(aid)) {
        const cachedUrl = hydratedUrlByAsset.get(aid);
        const loaded = await loadImageFromUrl(cachedUrl);
        if (loaded) return loaded;
      }
      return null;
    }

    async function collectHydratedImagesForDoc(doc) {
      const map = new Map(); // key: assetId or nodeId -> HTMLImageElement
      const tasks = [];
      for (const n of (doc.nodes || [])) {
        const d = n.data || {};
        if (n.type === 'image') {
          const aid = String(d.assetId || '').trim();
          const key = aid || `node:${n.id}`;
          if (!map.has(key)) {
            map.set(key, null);
            tasks.push((async () => {
              const img = await resolveHydratedImageEl(n.id, aid);
              if (img) map.set(key, img);
            })());
          }
        } else if (n.type === 'sticky' && Array.isArray(d.attachments)) {
          for (const att of d.attachments) {
            const aid = String(att?.assetId || '').trim();
            if (!aid || map.has(aid)) continue;
            map.set(aid, null);
            tasks.push((async () => {
              const img = await resolveHydratedImageEl(n.id, aid);
              if (img) map.set(aid, img);
            })());
          }
        }
      }
      if (tasks.length) await Promise.all(tasks);
      return map;
    }

    function imageElToDataUri(imgEl, maxEdge = 1200) {
      if (!imgEl || !imgEl.naturalWidth || !imgEl.naturalHeight) return '';
      try {
        const nw = imgEl.naturalWidth;
        const nh = imgEl.naturalHeight;
        const ratio = Math.min(1, maxEdge / Math.max(nw, nh));
        const cw = Math.max(1, Math.round(nw * ratio));
        const ch = Math.max(1, Math.round(nh * ratio));
        const c = document.createElement('canvas');
        c.width = cw;
        c.height = ch;
        const ctx = c.getContext('2d');
        if (!ctx) return '';
        ctx.drawImage(imgEl, 0, 0, cw, ch);
        try {
          const png = c.toDataURL('image/png');
          if (png && png.startsWith('data:image/')) {
            if (png.length <= 450_000) return png;
            const jpg = c.toDataURL('image/jpeg', 0.86);
            return jpg && jpg.startsWith('data:image/') ? jpg : png;
          }
        } catch {}
        return '';
      } catch {
        return '';
      }
    }

    async function deliverExportedBlob(blob, filename, mimeType, shareTitle) {
      const isIosOrMobile = Boolean(
        isMobileView?.() ||
        /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '') ||
        (navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints || 0) > 1)
      );
      if (isIosOrMobile && typeof navigator.share === 'function' && typeof File === 'function') {
        try {
          const file = new File([blob], filename, { type: mimeType });
          if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: shareTitle || filename });
            return 'shared';
          }
        } catch {
          // Gracefully fall back to <a download> if user cancels or share fails
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 15000);
      return 'downloaded';
    }

    function canvasToPngBlob(canvas) {
      return new Promise((resolve) => {
        if (typeof canvas.toBlob === 'function') {
          canvas.toBlob((blob) => {
            if (blob) { resolve(blob); return; }
            try {
              const dataUrl = canvas.toDataURL('image/png');
              const bin = atob(dataUrl.split(',')[1] || '');
              const arr = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
              resolve(new Blob([arr], { type: 'image/png' }));
            } catch {
              resolve(null);
            }
          }, 'image/png');
          return;
        }
        try {
          const dataUrl = canvas.toDataURL('image/png');
          const bin = atob(dataUrl.split(',')[1] || '');
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          resolve(new Blob([arr], { type: 'image/png' }));
        } catch {
          resolve(null);
        }
      });
    }

    async function exportBoardPng(scale = 2) {
      const wb = state.whiteboards.get(ui.activeBoardId);
      const doc = normalizeDoc(ui.doc);
      const box = computeExportViewBox(doc, 48);
      const reqScale = clamp(Number(scale) || 2, 0.5, 4);
      const MAX_DIM = 4096;
      const MAX_PIXELS = 16_777_216;
      let effScale = reqScale;
      if (box.vw * effScale > MAX_DIM) effScale = Math.min(effScale, MAX_DIM / box.vw);
      if (box.vh * effScale > MAX_DIM) effScale = Math.min(effScale, MAX_DIM / box.vh);
      const estPx = (box.vw * effScale) * (box.vh * effScale);
      if (estPx > MAX_PIXELS) effScale *= Math.sqrt(MAX_PIXELS / estPx);

      const outW = Math.max(1, Math.round(box.vw * effScale));
      const outH = Math.max(1, Math.round(box.vh * effScale));

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        showToast(_t('wb.exportPngCtxErr'));
        return null;
      }

      const hydratedImgs = await collectHydratedImagesForDoc(doc);

      const SANS = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif';
      const MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

      const drawRoundedRect = (x, y, w, h, r) => {
        const rr = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
        ctx.beginPath();
        ctx.moveTo(x + rr, y);
        ctx.arcTo(x + w, y, x + w, y + h, rr);
        ctx.arcTo(x + w, y + h, x, y + h, rr);
        ctx.arcTo(x, y + h, x, y, rr);
        ctx.arcTo(x, y, x + w, y, rr);
        ctx.closePath();
      };

      const drawCardShell = (x, y, w, h, accent, title, rightBadge = '') => {
        drawRoundedRect(x, y, w, h, 12);
        ctx.fillStyle = '#1B202C';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.lineWidth = 1.25;
        ctx.stroke();

        // Header divider
        const headH = 34;
        ctx.save();
        drawRoundedRect(x, y, w, h, 12);
        ctx.clip();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
        ctx.fillRect(x, y, w, headH);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y + headH);
        ctx.lineTo(x + w, y + headH);
        ctx.stroke();

        // Accent dot
        ctx.beginPath();
        ctx.arc(x + 15, y + headH * 0.5, 4, 0, Math.PI * 2);
        ctx.fillStyle = accent || '#58A6FF';
        ctx.fill();

        let titleMaxW = w - 34;
        if (rightBadge) {
          ctx.font = `500 11px ${MONO}`;
          const bw = Math.min(84, ctx.measureText(rightBadge).width + 12);
          titleMaxW = Math.max(24, w - 38 - bw);
          drawRoundedRect(x + w - bw - 10, y + 8, bw, 18, 6);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
          ctx.fill();
          ctx.fillStyle = '#AAB6C8';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(rightBadge, x + w - bw * 0.5 - 10, y + 17, bw - 8);
        }

        ctx.font = `600 13px ${SANS}`;
        ctx.fillStyle = '#F1F5F9';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(title || ''), x + 26, y + headH * 0.5, titleMaxW);
        ctx.restore();
        return headH;
      };

      // Background (#12161F)
      ctx.fillStyle = '#12161F';
      ctx.fillRect(0, 0, outW, outH);

      // Transform to world coordinates
      ctx.save();
      ctx.setTransform(effScale, 0, 0, effScale, -box.vx * effScale, -box.vy * effScale);

      // Crisp dot-grid background
      if (doc.settings?.showGrid !== false) {
        let step = GRID_STEP;
        while ((box.vw / step) * (box.vh / step) > 28_000) step *= 2;
        const startX = Math.floor(box.vx / step) * step;
        const startY = Math.floor(box.vy / step) * step;
        const endX = box.vx + box.vw;
        const endY = box.vy + box.vh;
        ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
        const r = Math.max(0.95, 1.15);
        for (let gx = startX; gx <= endX; gx += step) {
          for (let gy = startY; gy <= endY; gy += step) {
            ctx.beginPath();
            ctx.arc(gx, gy, r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      const sorted = doc.nodes.slice().sort((a, b) => {
        if ((a.type === 'frame') !== (b.type === 'frame')) return a.type === 'frame' ? -1 : 1;
        return Number(a.zIndex || 0) - Number(b.zIndex || 0);
      });

      // 1. Frames
      for (const n of sorted) {
        if (n.type !== 'frame') continue;
        const x = Number(n.x || 0), y = Number(n.y || 0);
        const w = Math.max(40, Number(n.width || 320)), h = Math.max(40, Number(n.height || 240));
        const d = n.data || {};
        drawRoundedRect(x, y, w, h, 14);
        ctx.fillStyle = d.tint || 'rgba(148, 163, 184, 0.06)';
        ctx.fill();
        ctx.strokeStyle = d.border || 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        const title = String(d.title || _t('wb.type.frame'));
        ctx.save();
        ctx.font = `600 12px ${SANS}`;
        const tw = Math.min(w - 24, ctx.measureText(title).width + 18);
        drawRoundedRect(x + 12, y + 10, Math.max(44, tw), 24, 7);
        ctx.fillStyle = 'rgba(18, 22, 31, 0.78)';
        ctx.fill();
        ctx.strokeStyle = d.border || 'rgba(148, 163, 184, 0.34)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = d.accent || '#94A3B8';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(title, x + 21, y + 22, Math.max(24, tw - 16));
        ctx.restore();
      }

      // 2. Edges (curves / straight / orthogonal + arrowheads + labels)
      const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
      for (const e of doc.edges) {
        const geo = buildEdgeSvgGeometry(e, nodeById);
        if (!geo) continue;
        const col = e.color || '#7FA6D8';
        const sw = Number(e.strokeWidth || 2);
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = sw;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (e.dashed) ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(geo.p1.x, geo.p1.y);
        if (geo.style === 'curve' && geo.c1 && geo.c2) {
          ctx.bezierCurveTo(geo.c1.x, geo.c1.y, geo.c2.x, geo.c2.y, geo.p2.x, geo.p2.y);
        } else if (Array.isArray(geo.poly) && geo.poly.length > 1) {
          for (let i = 1; i < geo.poly.length; i++) ctx.lineTo(geo.poly[i].x, geo.poly[i].y);
        } else {
          ctx.lineTo(geo.p2.x, geo.p2.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        if (e.arrowEnd !== false) {
          const headLen = Math.max(9, sw * 4.2);
          const headHalf = headLen * 0.48;
          ctx.save();
          ctx.translate(geo.p2.x, geo.p2.y);
          ctx.rotate(geo.endAngle || 0);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-headLen, -headHalf);
          ctx.lineTo(-headLen * 0.82, 0);
          ctx.lineTo(-headLen, headHalf);
          ctx.closePath();
          ctx.fillStyle = col;
          ctx.fill();
          ctx.restore();
        }

        if (e.label) {
          ctx.font = `500 11.5px ${SANS}`;
          const lbl = String(e.label);
          const pillW = Math.max(52, Math.min(180, ctx.measureText(lbl).width + 20));
          const pillH = 22;
          drawRoundedRect(geo.mid.x - pillW * 0.5, geo.mid.y - pillH * 0.5, pillW, pillH, 6);
          ctx.fillStyle = '#181B22';
          ctx.fill();
          ctx.strokeStyle = col;
          ctx.globalAlpha = 0.65;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#E2E8F0';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(lbl, geo.mid.x, geo.mid.y, pillW - 12);
        }
        ctx.restore();
      }

      // 3. Nodes (all types)
      for (const n of sorted) {
        if (n.type === 'frame') continue;
        const x = Number(n.x || 0), y = Number(n.y || 0);
        const w = Math.max(24, Number(n.width || 220)), h = Math.max(24, Number(n.height || 120));
        const d = n.data || {};

        if (n.type === 'image') {
          const rad = d.rounded !== false ? 12 : 2;
          const aid = String(d.assetId || '').trim();
          const imgEl = hydratedImgs.get(aid || `node:${n.id}`);
          ctx.save();
          drawRoundedRect(x, y, w, h, rad);
          ctx.fillStyle = '#141720';
          ctx.fill();
          ctx.clip();
          if (imgEl && imgEl.naturalWidth > 0) {
            const ir = imgEl.naturalWidth / Math.max(1, imgEl.naturalHeight);
            const br = w / Math.max(1, h);
            let dw = w, dh = h, dx = x, dy = y;
            if (ir > br) { dh = w / ir; dy = y + (h - dh) * 0.5; }
            else { dw = h * ir; dx = x + (w - dw) * 0.5; }
            try { ctx.drawImage(imgEl, dx, dy, dw, dh); } catch {}
          } else {
            ctx.fillStyle = 'rgba(99, 102, 241, 0.16)';
            ctx.fillRect(x, y, w, h);
            ctx.fillStyle = '#A5B4FC';
            ctx.font = `500 12px ${SANS}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(d.name || _t('wb.type.image')), x + w * 0.5, y + h * 0.5, Math.max(20, w - 20));
          }
          ctx.restore();
          drawRoundedRect(x, y, w, h, rad);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.lineWidth = 1;
          ctx.stroke();
          continue;
        }

        if (n.type === 'sticky') {
          const pal = STICKY_PALETTES[d.color] || STICKY_PALETTES.amber;
          const [cTop, cBot] = parseLinearGradientHexPair(pal.bg);
          const grad = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
          grad.addColorStop(0, cTop);
          grad.addColorStop(1, cBot);
          ctx.save();
          drawRoundedRect(x, y, w, h, 12);
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.strokeStyle = pal.border;
          ctx.lineWidth = 1.25;
          ctx.stroke();
          ctx.clip();

          // Fold corner
          const fold = 18;
          ctx.beginPath();
          ctx.moveTo(x + w - fold, y);
          ctx.lineTo(x + w, y + fold);
          ctx.lineTo(x + w - fold, y + fold);
          ctx.closePath();
          ctx.fillStyle = pal.fold;
          ctx.fill();

          const padX = 14;
          let curY = y + 14;
          const innerW = Math.max(24, w - padX * 2);
          const fs = clamp(Number(d.fontSize || 14), 11, 28);
          const ta = d.textAlign || 'left';
          const textX = ta === 'center' ? x + w * 0.5 : ta === 'right' ? x + w - padX : x + padX;

          if (d.title) {
            ctx.font = `700 ${Math.min(20, fs + 1)}px ${SANS}`;
            ctx.fillStyle = pal.text;
            ctx.textAlign = ta;
            ctx.textBaseline = 'top';
            const titleLines = wrapCanvasLines(ctx, String(d.title), innerW, 2);
            for (const line of titleLines) {
              ctx.fillText(line, textX, curY, innerW);
              curY += (fs + 6);
            }
            curY += 2;
          }

          const atts = Array.isArray(d.attachments) ? d.attachments : [];
          const voices = Array.isArray(d.voiceClips) ? d.voiceClips : [];
          const attH = atts.length ? Math.min(72, Math.max(44, h * 0.34)) : 0;
          const voiceH = voices.length ? 26 : 0;
          const textAvailH = Math.max(20, (y + h - 12 - attH - voiceH) - curY);
          const lh = Math.round(fs * 1.48);
          const maxLines = Math.max(1, Math.floor(textAvailH / lh));

          if (d.text) {
            ctx.font = `400 ${fs}px ${SANS}`;
            ctx.fillStyle = pal.text;
            ctx.textAlign = ta;
            ctx.textBaseline = 'top';
            const lines = wrapCanvasLines(ctx, String(d.text), innerW, maxLines);
            for (const line of lines) {
              ctx.fillText(line, textX, curY, innerW);
              curY += lh;
            }
          }

          if (atts.length) {
            const imgTop = Math.min(y + h - 12 - voiceH - attH, Math.max(curY + 6, y + 36));
            const showCount = Math.min(atts.length, 3);
            const gap = 6;
            const tileW = (innerW - gap * (showCount - 1)) / showCount;
            const tileH = Math.max(28, Math.min(attH, (y + h - 10 - voiceH) - imgTop));
            for (let i = 0; i < showCount; i++) {
              const att = atts[i];
              const tx = x + padX + i * (tileW + gap);
              const imgEl = hydratedImgs.get(String(att?.assetId || '').trim());
              ctx.save();
              drawRoundedRect(tx, imgTop, tileW, tileH, 6);
              ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
              ctx.fill();
              ctx.clip();
              if (imgEl && imgEl.naturalWidth > 0) {
                const ir = imgEl.naturalWidth / Math.max(1, imgEl.naturalHeight);
                const tr = tileW / Math.max(1, tileH);
                let dw = tileW, dh = tileH, dx = tx, dy = imgTop;
                if (ir > tr) { dw = tileH * ir; dx = tx - (dw - tileW) * 0.5; }
                else { dh = tileW / ir; dy = imgTop - (dh - tileH) * 0.5; }
                try { ctx.drawImage(imgEl, dx, dy, dw, dh); } catch {}
              }
              ctx.restore();
            }
          }

          if (voices.length) {
            const vy = y + h - 28;
            drawRoundedRect(x + padX, vy, Math.min(innerW, 118), 20, 10);
            ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
            ctx.fill();
            ctx.fillStyle = pal.text;
            ctx.font = `500 11px ${SANS}`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            const sec = Math.max(1, Math.round(Number(voices[0]?.durationMs || 0) / 1000));
            ctx.fillText(`${_t('wb.voicePill', { sec })}${voices.length > 1 ? ` +${voices.length - 1}` : ''}`, x + padX + 8, vy + 10, Math.min(innerW, 118) - 12);
          }

          ctx.restore();
          continue;
        }

        if (n.type === 'shape') {
          const shape = d.shape || 'rounded';
          const fill = d.fill && d.fill !== 'transparent' ? d.fill : 'rgba(35, 42, 56, 0.72)';
          const stroke = d.stroke || '#60A5FA';
          const sw = Number(d.strokeWidth || 2);
          const dashed = d.strokeStyle === 'dashed';
          const tc = d.textColor || '#EDF2FA';
          const fs = clamp(Number(d.fontSize || 14), 11, 32);

          ctx.save();
          if (dashed) ctx.setLineDash([6, 4]);
          ctx.fillStyle = fill;
          ctx.strokeStyle = stroke;
          ctx.lineWidth = sw;
          if (shape === 'ellipse') {
            ctx.beginPath();
            ctx.ellipse(x + w * 0.5, y + h * 0.5, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else if (shape === 'diamond') {
            ctx.beginPath();
            ctx.moveTo(x + w * 0.5, y);
            ctx.lineTo(x + w, y + h * 0.5);
            ctx.lineTo(x + w * 0.5, y + h);
            ctx.lineTo(x, y + h * 0.5);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else {
            const rad = shape === 'pill' ? h * 0.5 : shape === 'rect' ? 3 : 12;
            drawRoundedRect(x, y, w, h, rad);
            ctx.fill();
            ctx.stroke();
          }
          ctx.setLineDash([]);

          if (d.text) {
            ctx.font = `600 ${fs}px ${SANS}`;
            ctx.fillStyle = tc;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const innerW = shape === 'diamond' ? Math.max(24, w * 0.58) : Math.max(24, w - 20);
            const lh = Math.round(fs * 1.35);
            const maxLines = Math.max(1, Math.floor((h - 14) / lh));
            const lines = wrapCanvasLines(ctx, String(d.text), innerW, maxLines);
            const startY = y + h * 0.5 - ((lines.length - 1) * lh) * 0.5;
            lines.forEach((line, idx) => {
              ctx.fillText(line, x + w * 0.5, startY + idx * lh, innerW);
            });
          }
          ctx.restore();
          continue;
        }

        if (n.type === 'text') {
          const fs = clamp(Number(d.fontSize || 18), 11, 64);
          const fw = d.fontWeight === 'bold' ? 700 : 400;
          const col = d.color || '#EDF2FA';
          const ta = d.align || 'left';
          ctx.save();
          ctx.font = `${fw} ${fs}px ${SANS}`;
          ctx.fillStyle = col;
          ctx.textAlign = ta;
          ctx.textBaseline = 'top';
          const tx = ta === 'center' ? x + w * 0.5 : ta === 'right' ? x + w - 4 : x + 4;
          const lh = Math.round(fs * 1.4);
          const lines = wrapCanvasLines(ctx, String(d.text || ''), Math.max(24, w - 8), 32);
          lines.forEach((line, idx) => {
            ctx.fillText(line, tx, y + 4 + idx * lh, Math.max(24, w - 8));
          });
          ctx.restore();
          continue;
        }

        if (n.type === 'markdown') {
          const headH = drawCardShell(x, y, w, h, d.accent || '#58A6FF', d.title || _t('wb.cardMarkdown'));
          ctx.save();
          drawRoundedRect(x, y, w, h, 12);
          ctx.clip();
          const cleaned = String(d.markdown || '')
            .replace(/^#{1,6}\s+/gm, '')
            .replace(/\*\*(.*?)\*\*/g, '$1')
            .replace(/`([^`]+)`/g, '$1');
          ctx.font = `400 13px ${SANS}`;
          ctx.fillStyle = '#CBD5E1';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          const lh = 20;
          const maxLines = Math.max(1, Math.floor((h - headH - 20) / lh));
          const lines = wrapCanvasLines(ctx, cleaned, w - 28, maxLines);
          lines.forEach((line, idx) => {
            ctx.fillText(line, x + 14, y + headH + 10 + idx * lh, w - 28);
          });
          ctx.restore();
          continue;
        }

        if (n.type === 'code') {
          const headH = drawCardShell(x, y, w, h, d.accent || '#38BDF8', d.title || _t('wb.cardCode'), d.language || '');
          ctx.save();
          drawRoundedRect(x, y, w, h, 12);
          ctx.clip();
          const boxX = x + 10, boxY = y + headH + 8, boxW = Math.max(20, w - 20), boxH = Math.max(20, h - headH - 18);
          drawRoundedRect(boxX, boxY, boxW, boxH, 8);
          ctx.fillStyle = '#11151E';
          ctx.fill();
          ctx.font = `400 12px ${MONO}`;
          ctx.fillStyle = '#E2E8F0';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          const lh = 17.5;
          const maxLines = Math.max(1, Math.floor((boxH - 14) / lh));
          const lines = wrapCanvasLines(ctx, String(d.code || ''), boxW - 16, maxLines);
          lines.forEach((line, idx) => {
            ctx.fillText(line, boxX + 8, boxY + 8 + idx * lh, boxW - 16);
          });
          ctx.restore();
          continue;
        }

        if (n.type === 'checklist') {
          const items = Array.isArray(d.items) ? d.items : [];
          const doneCount = items.filter((it) => it.done).length;
          const headH = drawCardShell(x, y, w, h, d.accent || '#34D399', d.title || _t('wb.cardChecklist'), `${doneCount}/${items.length}`);
          ctx.save();
          drawRoundedRect(x, y, w, h, 12);
          ctx.clip();
          let curY = y + headH + 12;
          const rowH = 24;
          for (const it of items) {
            if (curY + 14 > y + h - 8) break;
            const bx = x + 14, by = curY + 2;
            drawRoundedRect(bx, by, 14, 14, 4);
            if (it.done) {
              ctx.fillStyle = d.accent || '#34D399';
              ctx.fill();
              ctx.fillStyle = '#0F172A';
              ctx.font = `700 10px ${SANS}`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText('✓', bx + 7, by + 7.5);
            } else {
              ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
              ctx.lineWidth = 1.25;
              ctx.stroke();
            }
            const txt = String(it.text || '');
            ctx.font = `400 13px ${SANS}`;
            ctx.fillStyle = it.done ? '#64748B' : '#E2E8F0';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            const txtMaxW = Math.max(20, w - 46);
            ctx.fillText(txt, bx + 22, by + 7, txtMaxW);
            if (it.done) {
              const tw = Math.min(txtMaxW, ctx.measureText(txt).width);
              ctx.strokeStyle = '#64748B';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(bx + 22, by + 7);
              ctx.lineTo(bx + 22 + tw, by + 7);
              ctx.stroke();
            }
            curY += rowH;
          }
          ctx.restore();
          continue;
        }

        if (n.type === 'link') {
          let host = d.url || '';
          try { host = new URL(d.url).hostname; } catch {}
          const headH = drawCardShell(x, y, w, h, d.accent || '#38BDF8', d.title || host || _t('wb.cardLink'));
          ctx.save();
          drawRoundedRect(x, y, w, h, 12);
          ctx.clip();
          let curY = y + headH + 11;
          if (d.note) {
            ctx.font = `400 12.5px ${SANS}`;
            ctx.fillStyle = '#CBD5E1';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            const lines = wrapCanvasLines(ctx, String(d.note), w - 28, 3);
            for (const line of lines) {
              ctx.fillText(line, x + 14, curY, w - 28);
              curY += 18;
            }
            curY += 4;
          }
          if (d.url) {
            ctx.font = `400 11.5px ${MONO}`;
            ctx.fillStyle = '#60A5FA';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(`↗ ${String(d.url)}`, x + 14, curY, w - 28);
          }
          ctx.restore();
          continue;
        }

        if (n.type === 'note_ref') {
          const headH = drawCardShell(x, y, w, h, d.accent || '#F39A56', d.title || _t('wb.cardNoteRef'), _t('wb.cardNoteBadge'));
          ctx.save();
          drawRoundedRect(x, y, w, h, 12);
          ctx.clip();
          if (d.excerpt) {
            ctx.font = `400 12.5px ${SANS}`;
            ctx.fillStyle = '#CBD5E1';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            const lh = 19;
            const maxLines = Math.max(1, Math.floor((h - headH - 20) / lh));
            const lines = wrapCanvasLines(ctx, String(d.excerpt), w - 28, maxLines);
            lines.forEach((line, idx) => {
              ctx.fillText(line, x + 14, y + headH + 10 + idx * lh, w - 28);
            });
          }
          ctx.restore();
          continue;
        }

        if (n.type === 'table') {
          const headH = drawCardShell(x, y, w, h, d.accent || '#60A5FA', d.title || _t('wb.type.table'));
          const cols = Array.isArray(d.columns) ? d.columns : [];
          const rows = Array.isArray(d.rows) ? d.rows : [];
          ctx.save();
          drawRoundedRect(x, y, w, h, 12);
          ctx.clip();
          if (cols.length > 0) {
            const tx = x + 10, ty = y + headH + 8, tw = Math.max(40, w - 20);
            const colW = tw / cols.length;
            const rowH = 24;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
            ctx.fillRect(tx, ty, tw, rowH);
            ctx.font = `600 11.5px ${SANS}`;
            ctx.fillStyle = '#E2E8F0';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            cols.forEach((c, ci) => {
              ctx.fillText(String(c.name || ''), tx + ci * colW + 6, ty + rowH * 0.5, Math.max(12, colW - 10));
            });
            let ry = ty + rowH;
            ctx.font = `400 11.5px ${SANS}`;
            for (const r of rows) {
              if (ry + 14 > y + h - 8) break;
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(tx, ry);
              ctx.lineTo(tx + tw, ry);
              ctx.stroke();
              ctx.fillStyle = '#CBD5E1';
              cols.forEach((c, ci) => {
                ctx.fillText(String(r.cells?.[c.id] ?? ''), tx + ci * colW + 6, ry + rowH * 0.5, Math.max(12, colW - 10));
              });
              ry += rowH;
            }
          }
          ctx.restore();
          continue;
        }

        if (n.type === 'timeline') {
          const accent = d.accent || '#A78BFA';
          const headH = drawCardShell(x, y, w, h, accent, d.title || _t('wb.type.timeline'));
          const items = Array.isArray(d.items) ? d.items : [];
          ctx.save();
          drawRoundedRect(x, y, w, h, 12);
          ctx.clip();
          const railX = x + 20;
          let curY = y + headH + 16;
          if (items.length > 1) {
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(railX, curY);
            ctx.lineTo(railX, Math.min(y + h - 14, curY + (items.length - 1) * 40));
            ctx.stroke();
          }
          for (const it of items) {
            if (curY > y + h - 14) break;
            ctx.beginPath();
            ctx.arc(railX, curY, 4.5, 0, Math.PI * 2);
            ctx.fillStyle = it.color || accent;
            ctx.fill();
            ctx.font = `600 12.5px ${SANS}`;
            ctx.fillStyle = '#F1F5F9';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            const dateStr = String(it.date || '');
            const dateW = dateStr ? Math.min(82, ctx.measureText(dateStr).width + 10) : 0;
            ctx.fillText(String(it.title || ''), railX + 14, curY, Math.max(24, w - 48 - dateW));
            if (dateStr) {
              ctx.font = `400 11px ${MONO}`;
              ctx.fillStyle = '#94A3B8';
              ctx.textAlign = 'right';
              ctx.fillText(dateStr, x + w - 12, curY, dateW);
            }
            if (it.detail && curY + 18 < y + h - 8) {
              ctx.font = `400 11.5px ${SANS}`;
              ctx.fillStyle = '#94A3B8';
              ctx.textAlign = 'left';
              ctx.fillText(String(it.detail), railX + 14, curY + 16, Math.max(24, w - 46));
            }
            curY += it.detail ? 42 : 28;
          }
          ctx.restore();
          continue;
        }

        // Generic fallback card node
        const headTitle = d.title || d.name || nodeTypeLabel(n.type);
        const headH = drawCardShell(x, y, w, h, d.accent || '#94A3B8', headTitle);
        const bodyTxt = d.note || d.description || d.path || d.url || (Array.isArray(d.markers) ? _t('wb.mapMarkers', { n: d.markers.length }) : '');
        if (bodyTxt) {
          ctx.save();
          drawRoundedRect(x, y, w, h, 12);
          ctx.clip();
          ctx.font = `400 12.5px ${SANS}`;
          ctx.fillStyle = '#CBD5E1';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          const lines = wrapCanvasLines(ctx, String(bodyTxt), w - 28, Math.max(1, Math.floor((h - headH - 20) / 19)));
          lines.forEach((line, idx) => ctx.fillText(line, x + 14, y + headH + 10 + idx * 19, w - 28));
          ctx.restore();
        }
      }

      // 4. Freehand strokes on top
      for (const s of doc.strokes) {
        const pts = s.points || [];
        if (pts.length === 0) continue;
        ctx.save();
        ctx.strokeStyle = s.color || '#38BDF8';
        ctx.globalAlpha = s.tool === 'highlighter' ? (s.opacity || 0.36) : (s.opacity || 0.95);
        ctx.lineWidth = Math.max(1.5, Number(s.width || 3));
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        if (pts.length === 1) {
          ctx.lineTo(pts[0].x + 0.5, pts[0].y + 0.5);
        } else {
          for (let i = 1; i < pts.length - 1; i++) {
            const mx = (pts[i].x + pts[i + 1].x) * 0.5;
            const my = (pts[i].y + pts[i + 1].y) * 0.5;
            ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
          }
          const last = pts[pts.length - 1];
          ctx.lineTo(last.x, last.y);
        }
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();

      const blob = await canvasToPngBlob(canvas);
      if (!blob) {
        showToast(_t('wb.exportPngErr'));
        return null;
      }
      const title = wb?.title || _t('common.untitledBoard');
      const filename = sanitizeExportFilename(title, 'png');
      await deliverExportedBlob(blob, filename, 'image/png', title);
      showToast(_t('wb.exportPngOk', { w: outW, h: outH }));
      return { width: outW, height: outH, filename, blob };
    }

    async function exportBoardSvg() {
      const wb = state.whiteboards.get(ui.activeBoardId);
      const doc = normalizeDoc(ui.doc);
      const box = computeExportViewBox(doc, 48);
      const hydratedImgs = await collectHydratedImagesForDoc(doc);
      const dataUriByAsset = new Map();
      for (const [k, imgEl] of hydratedImgs.entries()) {
        if (imgEl) {
          const uri = imageElToDataUri(imgEl, 1200);
          if (uri) dataUriByAsset.set(k, uri);
        }
      }

      const SANS = '-apple-system, BlinkMacSystemFont, PingFang SC, Helvetica Neue, sans-serif';
      const MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

      let defs = '';
      if (doc.settings?.showGrid !== false) {
        defs += `<pattern id="wb-exp-grid" width="${GRID_STEP}" height="${GRID_STEP}" patternUnits="userSpaceOnUse">
          <circle cx="${GRID_STEP * 0.5}" cy="${GRID_STEP * 0.5}" r="1.15" fill="rgba(148,163,184,0.22)"/>
        </pattern>`;
      }

      // Sticky gradients
      for (const [k, pal] of Object.entries(STICKY_PALETTES)) {
        const [cTop, cBot] = parseLinearGradientHexPair(pal.bg);
        defs += `<linearGradient id="wb-sticky-grad-${k}" x1="0%" y1="0%" x2="35%" y2="100%">
          <stop offset="0%" stop-color="${cTop}"/>
          <stop offset="100%" stop-color="${cBot}"/>
        </linearGradient>`;
      }

      const sorted = doc.nodes.slice().sort((a, b) => {
        if ((a.type === 'frame') !== (b.type === 'frame')) return a.type === 'frame' ? -1 : 1;
        return Number(a.zIndex || 0) - Number(b.zIndex || 0);
      });

      let body = `<rect x="${box.vx}" y="${box.vy}" width="${box.vw}" height="${box.vh}" fill="#12161F"/>`;
      if (doc.settings?.showGrid !== false) {
        body += `<rect x="${box.vx}" y="${box.vy}" width="${box.vw}" height="${box.vh}" fill="url(#wb-exp-grid)"/>`;
      }

      // 1. Frames
      for (const n of sorted) {
        if (n.type !== 'frame') continue;
        const x = Number(n.x || 0), y = Number(n.y || 0);
        const w = Math.max(40, Number(n.width || 320)), h = Math.max(40, Number(n.height || 240));
        const d = n.data || {};
        const title = String(d.title || _t('wb.type.frame'));
        const pillW = Math.min(w - 24, Math.max(52, title.length * 12 + 20));
        body += `<g>
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${escXml(d.tint || 'rgba(148,163,184,0.06)')}" stroke="${escXml(d.border || 'rgba(148,163,184,0.28)')}" stroke-width="1.5"/>
          <rect x="${x + 12}" y="${y + 10}" width="${pillW}" height="24" rx="7" fill="rgba(18,22,31,0.78)" stroke="${escXml(d.border || 'rgba(148,163,184,0.34)')}" stroke-width="1"/>
          <text x="${x + 21}" y="${y + 22}" fill="${escXml(d.accent || '#94A3B8')}" font-family="${SANS}" font-size="12" font-weight="600" dominant-baseline="central">${escXml(title)}</text>
        </g>`;
      }

      // 2. Edges
      const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
      let edgeIdx = 0;
      for (const e of doc.edges) {
        const geo = buildEdgeSvgGeometry(e, nodeById);
        if (!geo) continue;
        edgeIdx += 1;
        const col = e.color || '#7FA6D8';
        const sw = Number(e.strokeWidth || 2);
        const mId = `wb-exp-arr-${edgeIdx}`;
        if (e.arrowEnd !== false) {
          defs += `<marker id="${mId}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
            <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="${escXml(col)}"/>
          </marker>`;
        }
        body += `<g>
          <path d="${geo.d}" fill="none" stroke="${escXml(col)}" stroke-width="${sw}" ${e.dashed ? 'stroke-dasharray="7 5"' : ''} ${e.arrowEnd !== false ? `marker-end="url(#${mId})"` : ''} stroke-linecap="round" stroke-linejoin="round"/>`;
        if (e.label) {
          const lbl = String(e.label);
          const pillW = Math.max(54, Math.min(180, lbl.length * 11 + 22));
          body += `<g transform="translate(${geo.mid.x},${geo.mid.y})">
            <rect x="${-pillW * 0.5}" y="-11" width="${pillW}" height="22" rx="6" fill="#181B22" stroke="${escXml(col)}" stroke-opacity="0.6" stroke-width="1"/>
            <text text-anchor="middle" dominant-baseline="central" fill="#E2E8F0" font-family="${SANS}" font-size="11.5">${escXml(lbl)}</text>
          </g>`;
        }
        body += `</g>`;
      }

      // Helper for SVG card node chrome
      let clipIdx = 0;
      const svgCardHeader = (x, y, w, h, accent, title, badge = '') => {
        clipIdx += 1;
        const cId = `wb-exp-clip-${clipIdx}`;
        defs += `<clipPath id="${cId}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12"/></clipPath>`;
        const badgeW = badge ? Math.min(86, badge.length * 7.5 + 14) : 0;
        const markup = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="#1B202C" stroke="rgba(255,255,255,0.12)" stroke-width="1.25"/>
          <g clip-path="url(#${cId})">
            <rect x="${x}" y="${y}" width="${w}" height="34" fill="rgba(255,255,255,0.035)"/>
            <line x1="${x}" y1="${y + 34}" x2="${x + w}" y2="${y + 34}" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
            <circle cx="${x + 15}" cy="${y + 17}" r="4" fill="${escXml(accent || '#58A6FF')}"/>
            <text x="${x + 26}" y="${y + 17}" fill="#F1F5F9" font-family="${SANS}" font-size="13" font-weight="600" dominant-baseline="central">${escXml(String(title || '').slice(0, 28))}</text>
            ${badge ? `<rect x="${x + w - badgeW - 10}" y="${y + 8}" width="${badgeW}" height="18" rx="6" fill="rgba(255,255,255,0.08)"/>
            <text x="${x + w - badgeW * 0.5 - 10}" y="${y + 17}" text-anchor="middle" dominant-baseline="central" fill="#AAB6C8" font-family="${MONO}" font-size="10.5">${escXml(badge)}</text>` : ''}`;
        return { markup, headH: 34 };
      };

      // 3. Nodes
      for (const n of sorted) {
        if (n.type === 'frame') continue;
        const x = Number(n.x || 0), y = Number(n.y || 0);
        const w = Math.max(24, Number(n.width || 220)), h = Math.max(24, Number(n.height || 120));
        const d = n.data || {};

        if (n.type === 'image') {
          const rad = d.rounded !== false ? 12 : 2;
          const aid = String(d.assetId || '').trim();
          const dataUri = dataUriByAsset.get(aid || `node:${n.id}`) || '';
          clipIdx += 1;
          const cId = `wb-exp-img-${clipIdx}`;
          defs += `<clipPath id="${cId}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rad}"/></clipPath>`;
          body += `<g>
            <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rad}" fill="#141720"/>
            ${dataUri
              ? `<image x="${x}" y="${y}" width="${w}" height="${h}" href="${dataUri}" preserveAspectRatio="xMidYMid meet" clip-path="url(#${cId})"/>`
              : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rad}" fill="rgba(99,102,241,0.16)"/><text x="${x + w * 0.5}" y="${y + h * 0.5}" text-anchor="middle" dominant-baseline="central" fill="#A5B4FC" font-family="${SANS}" font-size="12">${escXml(d.name || _t('wb.type.image'))}</text>`}
            <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rad}" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="1"/>
          </g>`;
          continue;
        }

        if (n.type === 'sticky') {
          const palKey = STICKY_PALETTES[d.color] ? d.color : 'amber';
          const pal = STICKY_PALETTES[palKey];
          const fs = clamp(Number(d.fontSize || 14), 11, 28);
          const ta = d.textAlign || 'left';
          const anchor = ta === 'center' ? 'middle' : ta === 'right' ? 'end' : 'start';
          const padX = 14;
          const textX = ta === 'center' ? x + w * 0.5 : ta === 'right' ? x + w - padX : x + padX;
          const innerW = Math.max(24, w - padX * 2);
          clipIdx += 1;
          const cId = `wb-exp-st-${clipIdx}`;
          defs += `<clipPath id="${cId}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12"/></clipPath>`;

          let inner = '';
          let curY = y + 14;
          if (d.title) {
            const tLines = wrapSvgLines(String(d.title), innerW, fs + 1, 2);
            for (const line of tLines) {
              inner += `<text x="${textX}" y="${curY + fs}" text-anchor="${anchor}" fill="${escXml(pal.text)}" font-family="${SANS}" font-size="${Math.min(20, fs + 1)}" font-weight="700">${escXml(line)}</text>`;
              curY += fs + 6;
            }
            curY += 2;
          }
          const atts = Array.isArray(d.attachments) ? d.attachments : [];
          const attH = atts.length ? Math.min(72, Math.max(44, h * 0.34)) : 0;
          const lh = Math.round(fs * 1.48);
          const maxLines = Math.max(1, Math.floor(Math.max(20, (y + h - 14 - attH) - curY) / lh));
          if (d.text) {
            const lines = wrapSvgLines(String(d.text), innerW, fs, maxLines);
            inner += `<text x="${textX}" y="${curY + fs}" text-anchor="${anchor}" fill="${escXml(pal.text)}" font-family="${SANS}" font-size="${fs}">`
              + lines.map((line, i) => `<tspan x="${textX}" dy="${i === 0 ? 0 : lh}">${escXml(line || ' ')}</tspan>`).join('')
              + `</text>`;
            curY += lines.length * lh;
          }
          if (atts.length) {
            const imgTop = Math.min(y + h - 12 - attH, Math.max(curY + 6, y + 36));
            const showCount = Math.min(atts.length, 3);
            const gap = 6;
            const tileW = (innerW - gap * (showCount - 1)) / showCount;
            const tileH = Math.max(28, Math.min(attH, (y + h - 10) - imgTop));
            for (let i = 0; i < showCount; i++) {
              const tx = x + padX + i * (tileW + gap);
              const uri = dataUriByAsset.get(String(atts[i]?.assetId || '').trim()) || '';
              if (uri) {
                clipIdx += 1;
                const acId = `wb-exp-att-${clipIdx}`;
                defs += `<clipPath id="${acId}"><rect x="${tx}" y="${imgTop}" width="${tileW}" height="${tileH}" rx="6"/></clipPath>`;
                inner += `<image x="${tx}" y="${imgTop}" width="${tileW}" height="${tileH}" href="${uri}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${acId})"/>`;
              } else {
                inner += `<rect x="${tx}" y="${imgTop}" width="${tileW}" height="${tileH}" rx="6" fill="rgba(0,0,0,0.25)"/>`;
              }
            }
          }
          body += `<g>
            <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="url(#wb-sticky-grad-${palKey})" stroke="${escXml(pal.border)}" stroke-width="1.25"/>
            <g clip-path="url(#${cId})">
              <polygon points="${x + w - 18},${y} ${x + w},${y + 18} ${x + w - 18},${y + 18}" fill="${escXml(pal.fold)}"/>
              ${inner}
            </g>
          </g>`;
          continue;
        }

        if (n.type === 'shape') {
          const shape = d.shape || 'rounded';
          const fill = d.fill && d.fill !== 'transparent' ? d.fill : 'rgba(35,42,56,0.72)';
          const stroke = d.stroke || '#60A5FA';
          const sw = Number(d.strokeWidth || 2);
          const dashed = d.strokeStyle === 'dashed' ? ' stroke-dasharray="6 4"' : '';
          const tc = d.textColor || '#EDF2FA';
          const fs = clamp(Number(d.fontSize || 14), 11, 32);

          let shapeEl = '';
          if (shape === 'ellipse') {
            shapeEl = `<ellipse cx="${x + w * 0.5}" cy="${y + h * 0.5}" rx="${w * 0.5}" ry="${h * 0.5}" fill="${escXml(fill)}" stroke="${escXml(stroke)}" stroke-width="${sw}"${dashed}/>`;
          } else if (shape === 'diamond') {
            shapeEl = `<polygon points="${x + w * 0.5},${y} ${x + w},${y + h * 0.5} ${x + w * 0.5},${y + h} ${x},${y + h * 0.5}" fill="${escXml(fill)}" stroke="${escXml(stroke)}" stroke-width="${sw}"${dashed}/>`;
          } else {
            const rad = shape === 'pill' ? h * 0.5 : shape === 'rect' ? 3 : 12;
            shapeEl = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rad}" fill="${escXml(fill)}" stroke="${escXml(stroke)}" stroke-width="${sw}"${dashed}/>`;
          }
          let txtEl = '';
          if (d.text) {
            const innerW = shape === 'diamond' ? Math.max(24, w * 0.58) : Math.max(24, w - 20);
            const lh = Math.round(fs * 1.35);
            const lines = wrapSvgLines(String(d.text), innerW, fs, Math.max(1, Math.floor((h - 14) / lh)));
            const startY = y + h * 0.5 - ((lines.length - 1) * lh) * 0.5;
            txtEl = `<text x="${x + w * 0.5}" y="${startY}" text-anchor="middle" dominant-baseline="central" fill="${escXml(tc)}" font-family="${SANS}" font-size="${fs}" font-weight="600">`
              + lines.map((line, i) => `<tspan x="${x + w * 0.5}" dy="${i === 0 ? 0 : lh}">${escXml(line || ' ')}</tspan>`).join('')
              + `</text>`;
          }
          body += `<g>${shapeEl}${txtEl}</g>`;
          continue;
        }

        if (n.type === 'text') {
          const fs = clamp(Number(d.fontSize || 18), 11, 64);
          const fw = d.fontWeight === 'bold' ? 700 : 400;
          const col = d.color || '#EDF2FA';
          const ta = d.align || 'left';
          const anchor = ta === 'center' ? 'middle' : ta === 'right' ? 'end' : 'start';
          const tx = ta === 'center' ? x + w * 0.5 : ta === 'right' ? x + w - 4 : x + 4;
          const lh = Math.round(fs * 1.4);
          const lines = wrapSvgLines(String(d.text || ''), Math.max(24, w - 8), fs, 32);
          body += `<text x="${tx}" y="${y + fs + 2}" text-anchor="${anchor}" fill="${escXml(col)}" font-family="${SANS}" font-size="${fs}" font-weight="${fw}">`
            + lines.map((line, i) => `<tspan x="${tx}" dy="${i === 0 ? 0 : lh}">${escXml(line || ' ')}</tspan>`).join('')
            + `</text>`;
          continue;
        }

        if (n.type === 'markdown') {
          const { markup, headH } = svgCardHeader(x, y, w, h, d.accent || '#58A6FF', d.title || _t('wb.cardMarkdown'));
          const cleaned = String(d.markdown || '').replace(/^#{1,6}\s+/gm, '').replace(/\*\*(.*?)\*\*/g, '$1');
          const lh = 20;
          const lines = wrapSvgLines(cleaned, w - 28, 13, Math.max(1, Math.floor((h - headH - 20) / lh)));
          body += `<g>${markup}<text x="${x + 14}" y="${y + headH + 22}" fill="#CBD5E1" font-family="${SANS}" font-size="13">`
            + lines.map((line, i) => `<tspan x="${x + 14}" dy="${i === 0 ? 0 : lh}">${escXml(line || ' ')}</tspan>`).join('')
            + `</text></g></g>`;
          continue;
        }

        if (n.type === 'code') {
          const { markup, headH } = svgCardHeader(x, y, w, h, d.accent || '#38BDF8', d.title || _t('wb.cardCode'), d.language || '');
          const boxX = x + 10, boxY = y + headH + 8, boxW = Math.max(20, w - 20), boxH = Math.max(20, h - headH - 18);
          const lh = 17.5;
          const lines = wrapSvgLines(String(d.code || ''), boxW - 16, 12, Math.max(1, Math.floor((boxH - 14) / lh)));
          body += `<g>${markup}<rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" rx="8" fill="#11151E"/>
            <text x="${boxX + 8}" y="${boxY + 19}" fill="#E2E8F0" font-family="${MONO}" font-size="12">`
            + lines.map((line, i) => `<tspan x="${boxX + 8}" dy="${i === 0 ? 0 : lh}">${escXml(line || ' ')}</tspan>`).join('')
            + `</text></g></g>`;
          continue;
        }

        if (n.type === 'checklist') {
          const items = Array.isArray(d.items) ? d.items : [];
          const doneCount = items.filter((it) => it.done).length;
          const accent = d.accent || '#34D399';
          const { markup, headH } = svgCardHeader(x, y, w, h, accent, d.title || _t('wb.cardChecklist'), `${doneCount}/${items.length}`);
          let rowsMarkup = '';
          let curY = y + headH + 12;
          for (const it of items) {
            if (curY + 14 > y + h - 8) break;
            const bx = x + 14, by = curY + 2;
            rowsMarkup += it.done
              ? `<rect x="${bx}" y="${by}" width="14" height="14" rx="4" fill="${escXml(accent)}"/><text x="${bx + 7}" y="${by + 7.5}" text-anchor="middle" dominant-baseline="central" fill="#0F172A" font-family="${SANS}" font-size="10" font-weight="700">✓</text>`
              : `<rect x="${bx}" y="${by}" width="14" height="14" rx="4" fill="none" stroke="rgba(148,163,184,0.55)" stroke-width="1.25"/>`;
            rowsMarkup += `<text x="${bx + 22}" y="${by + 7.5}" dominant-baseline="central" fill="${it.done ? '#64748B' : '#E2E8F0'}" ${it.done ? 'text-decoration="line-through"' : ''} font-family="${SANS}" font-size="13">${escXml(String(it.text || ''))}</text>`;
            curY += 24;
          }
          body += `<g>${markup}${rowsMarkup}</g></g>`;
          continue;
        }

        if (n.type === 'link') {
          let host = d.url || '';
          try { host = new URL(d.url).hostname; } catch {}
          const { markup, headH } = svgCardHeader(x, y, w, h, d.accent || '#38BDF8', d.title || host || _t('wb.cardLink'));
          let curY = y + headH + 22;
          let inner = '';
          if (d.note) {
            const lines = wrapSvgLines(String(d.note), w - 28, 12.5, 3);
            inner += `<text x="${x + 14}" y="${curY}" fill="#CBD5E1" font-family="${SANS}" font-size="12.5">`
              + lines.map((line, i) => `<tspan x="${x + 14}" dy="${i === 0 ? 0 : 18}">${escXml(line || ' ')}</tspan>`).join('')
              + `</text>`;
            curY += lines.length * 18 + 6;
          }
          if (d.url) {
            inner += `<text x="${x + 14}" y="${curY}" fill="#60A5FA" font-family="${MONO}" font-size="11.5">${escXml('↗ ' + String(d.url).slice(0, 48))}</text>`;
          }
          body += `<g>${markup}${inner}</g></g>`;
          continue;
        }

        if (n.type === 'note_ref') {
          const { markup, headH } = svgCardHeader(x, y, w, h, d.accent || '#F39A56', d.title || _t('wb.cardNoteRef'), _t('wb.cardNoteBadge'));
          let inner = '';
          if (d.excerpt) {
            const lines = wrapSvgLines(String(d.excerpt), w - 28, 12.5, Math.max(1, Math.floor((h - headH - 20) / 19)));
            inner = `<text x="${x + 14}" y="${y + headH + 22}" fill="#CBD5E1" font-family="${SANS}" font-size="12.5">`
              + lines.map((line, i) => `<tspan x="${x + 14}" dy="${i === 0 ? 0 : 19}">${escXml(line || ' ')}</tspan>`).join('')
              + `</text>`;
          }
          body += `<g>${markup}${inner}</g></g>`;
          continue;
        }

        if (n.type === 'table') {
          const { markup, headH } = svgCardHeader(x, y, w, h, d.accent || '#60A5FA', d.title || _t('wb.type.table'));
          const cols = Array.isArray(d.columns) ? d.columns : [];
          const rows = Array.isArray(d.rows) ? d.rows : [];
          let tbl = '';
          if (cols.length > 0) {
            const tx = x + 10, ty = y + headH + 8, tw = Math.max(40, w - 20);
            const colW = tw / cols.length;
            const rowH = 24;
            tbl += `<rect x="${tx}" y="${ty}" width="${tw}" height="${rowH}" fill="rgba(255,255,255,0.06)"/>`;
            cols.forEach((c, ci) => {
              tbl += `<text x="${tx + ci * colW + 6}" y="${ty + rowH * 0.5}" dominant-baseline="central" fill="#E2E8F0" font-family="${SANS}" font-size="11.5" font-weight="600">${escXml(c.name || '')}</text>`;
            });
            let ry = ty + rowH;
            for (const r of rows) {
              if (ry + 14 > y + h - 8) break;
              tbl += `<line x1="${tx}" y1="${ry}" x2="${tx + tw}" y2="${ry}" stroke="rgba(255,255,255,0.07)" stroke-width="1"/>`;
              cols.forEach((c, ci) => {
                tbl += `<text x="${tx + ci * colW + 6}" y="${ry + rowH * 0.5}" dominant-baseline="central" fill="#CBD5E1" font-family="${SANS}" font-size="11.5">${escXml(r.cells?.[c.id] ?? '')}</text>`;
              });
              ry += rowH;
            }
          }
          body += `<g>${markup}${tbl}</g></g>`;
          continue;
        }

        if (n.type === 'timeline') {
          const accent = d.accent || '#A78BFA';
          const { markup, headH } = svgCardHeader(x, y, w, h, accent, d.title || _t('wb.type.timeline'));
          const items = Array.isArray(d.items) ? d.items : [];
          const railX = x + 20;
          let curY = y + headH + 16;
          let tl = '';
          if (items.length > 1) {
            tl += `<line x1="${railX}" y1="${curY}" x2="${railX}" y2="${Math.min(y + h - 14, curY + (items.length - 1) * 40)}" stroke="rgba(148,163,184,0.28)" stroke-width="1.5"/>`;
          }
          for (const it of items) {
            if (curY > y + h - 14) break;
            tl += `<circle cx="${railX}" cy="${curY}" r="4.5" fill="${escXml(it.color || accent)}"/>
              <text x="${railX + 14}" y="${curY}" dominant-baseline="central" fill="#F1F5F9" font-family="${SANS}" font-size="12.5" font-weight="600">${escXml(it.title || '')}</text>`;
            if (it.date) {
              tl += `<text x="${x + w - 12}" y="${curY}" text-anchor="end" dominant-baseline="central" fill="#94A3B8" font-family="${MONO}" font-size="11">${escXml(it.date)}</text>`;
            }
            if (it.detail && curY + 18 < y + h - 8) {
              tl += `<text x="${railX + 14}" y="${curY + 16}" dominant-baseline="central" fill="#94A3B8" font-family="${SANS}" font-size="11.5">${escXml(it.detail)}</text>`;
            }
            curY += it.detail ? 42 : 28;
          }
          body += `<g>${markup}${tl}</g></g>`;
          continue;
        }

        const headTitle = d.title || d.name || nodeTypeLabel(n.type);
        const { markup, headH } = svgCardHeader(x, y, w, h, d.accent || '#94A3B8', headTitle);
        const bodyTxt = d.note || d.description || d.path || d.url || (Array.isArray(d.markers) ? _t('wb.mapMarkers', { n: d.markers.length }) : '');
        let inner = '';
        if (bodyTxt) {
          const lines = wrapSvgLines(String(bodyTxt), w - 28, 12.5, Math.max(1, Math.floor((h - headH - 20) / 19)));
          inner = `<text x="${x + 14}" y="${y + headH + 22}" fill="#CBD5E1" font-family="${SANS}" font-size="12.5">`
            + lines.map((line, i) => `<tspan x="${x + 14}" dy="${i === 0 ? 0 : 19}">${escXml(line || ' ')}</tspan>`).join('')
            + `</text>`;
        }
        body += `<g>${markup}${inner}</g></g>`;
      }

      // 4. Freehand strokes
      for (const s of doc.strokes) {
        const dPath = buildStrokePath(s.points);
        if (!dPath) continue;
        const opacity = s.tool === 'highlighter' ? (s.opacity || 0.36) : (s.opacity || 0.95);
        body += `<path d="${dPath}" fill="none" stroke="${escXml(s.color || '#38BDF8')}" stroke-opacity="${opacity}" stroke-width="${Math.max(1.5, Number(s.width || 3))}" stroke-linecap="round" stroke-linejoin="round"/>`;
      }

      const svgStr = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${box.vw}" height="${box.vh}" viewBox="${box.vx} ${box.vy} ${box.vw} ${box.vh}">\n<defs>${defs}</defs>\n${body}\n</svg>`;
      const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
      const title = wb?.title || _t('common.untitledBoard');
      const filename = sanitizeExportFilename(title, 'svg');
      await deliverExportedBlob(blob, filename, 'image/svg+xml', title);
      showToast(_t('wb.exportSvgOk'));
      return { width: box.vw, height: box.vh, filename, svg: svgStr };
    }

    function openCanvasMenu() {
      const wb = state.whiteboards.get(ui.activeBoardId);
      if (!wb) return;
      const isQuickSticky = wb.id === QUICK_STICKY_BOARD_ID || wb.kind === 'quick_sticky';
      const zoomPct = Math.round(ui.vp.zoom * 100);
      const actions = [
        { label: _t('wb.menuFitAll', { pct: zoomPct }), onclick: 'closeModal();RacoonWb.fitAll()' },
        { label: _t('wb.menuResetZoom'), onclick: 'closeModal();RacoonWb.resetZoom()' },
        { label: _t('wb.menuHighlighter'), onclick: "closeModal();RacoonWb.setTool('highlighter')" },
        { label: _t('wb.menuExportPng'), onclick: 'closeModal();RacoonWb.exportBoardPng(2)' },
        { label: _t('wb.menuExportSvg'), onclick: 'closeModal();RacoonWb.exportBoardSvg()' },
        { label: _t('wb.menuSnapshots'), onclick: 'closeModal();RacoonWb.openSnapshotsModal()' },
        { label: _t('sheet.newFromTemplate'), onclick: 'closeModal();RacoonWb.openTemplatesModal()' },
        { label: ui.doc.settings?.showGrid !== false ? _t('wb.menuHideGrid') : _t('wb.menuShowGrid'), onclick: 'closeModal();RacoonWb.toggleGrid()' },
      ];
      if (!isMobileView?.()) {
        actions.push({ label: ui.showMinimap ? _t('wb.menuHideMinimap') : _t('wb.menuShowMinimap'), onclick: 'closeModal();RacoonWb.toggleMinimap()' });
      }
      if (!isQuickSticky) {
        actions.push({ label: wb.pinned ? _t('wb.menuUnfav') : _t('wb.menuFav'), onclick: `closeModal();RacoonWb.toggleFavorite('${escJsAttr(wb.id)}')` });
        actions.push({ label: _t('wb.menuRename'), onclick: `closeModal();RacoonWb.promptRenameBoard('${escJsAttr(wb.id)}')` });
        actions.push({ label: _t('wb.menuDelete'), danger: true, onclick: `closeModal();RacoonWb.confirmDeleteBoard('${escJsAttr(wb.id)}')` });
      }
      if (typeof openActionSheet === 'function') {
        openActionSheet(wb.title || _t('common.untitledBoard'), _t('wb.menuCanvasSub', { nodes: ui.doc.nodes.length, edges: ui.doc.edges.length, pct: zoomPct }), actions);
      }
    }

    async function openBoard(id) {
      let wb = state.whiteboards.get(id);
      if (!wb) {
        if (id === QUICK_STICKY_BOARD_ID) {
          const now = Date.now();
          wb = { id: QUICK_STICKY_BOARD_ID, title: _t('wb.quickStickyTitle'), kind: 'quick_sticky', pinned: false, node_count: 0, thumbnail: '', viewport_json: JSON.stringify({ x: 120, y: 100, zoom: 1 }), doc_json: JSON.stringify(createEmptyDoc()), created_at: now, updated_at: now };
          state.whiteboards.set(id, wb);
        } else return;
      }
      ui.activeBoardId = id;
      ui.selectedNodeIds.clear();
      ui.selectedEdgeId = null;
      ui.tool = 'select';
      ui.undoStack = [];
      ui.redoStack = [];
      ui.pendingUndoBefore = null;
      if (wb.__r2_overflow_hash && !wb.doc_json) {
        const mount = getMountEl();
        if (mount) {
          mount.innerHTML = `<div class="wbg-layout"><section class="wbg-main"><div class="wbg-scroll">${
            typeof renderSyncingStageHtml === 'function'
              ? renderSyncingStageHtml(_t('nav.whiteboards'), { title: _t('wb.loadingBoard'), text: _t('wb.loadingR2Board'), pct: 38 })
              : `<div class="wbg-empty"><div class="wbg-empty-txt">${escHtml(_t('wb.loadingR2Board'))}</div></div>`
          }</div></section></div>`;
        }
        wb = await hydrateOverflowBoard(wb);
      }
      ui.doc = normalizeDoc(wb.doc_json);
      renderCanvasView();
      startBoardCollab(wb);
    }

    function closeBoard() {
      cancelStickyVoiceRecord(true);
      stopActiveAudio();
      // Synchronously generate a fresh thumbnail & snapshot from live ui.doc + hydrated images BEFORE unmounting canvas!
      if (ui.activeBoardId && state.whiteboards.has(ui.activeBoardId)) {
        const hadPendingSave = Boolean(ui.saveTimer) || ui.savingState === 'dirty';
        syncLocalBoardSnapshot(true);
        if (hadPendingSave) {
          clearTimeout(ui.saveTimer);
          ui.saveTimer = null;
          scheduleBoardSave(true);
        }
      }
      stopBoardCollab();
      ui.activeBoardId = null;
      ui.selectedNodeIds.clear();
      ui.selectedEdgeId = null;
      renderGallery();
    }

    async function createNewBoard() {
      const now = Date.now();
      const id = uid('wb');
      const docStr = JSON.stringify(createEmptyDoc());
      const vpStr = JSON.stringify({ x: 120, y: 100, zoom: 1 });
      const wb = { id, title: _t('common.untitledCanvas'), kind: 'normal', pinned: false, node_count: 0, thumbnail: '', viewport_json: vpStr, doc_json: docStr, created_at: now, updated_at: now };
      state.whiteboards.set(id, wb);
      updateCounts();
      void pushMutation('whiteboard', id, wb, false).catch(() => {});
      publishBoardIndexEvent?.({ id, op: 'upsert', title: wb.title, kind: 'board', pinned: false, node_count: 0, viewport_json: vpStr, doc_json: docStr, created_at: now, updated_at: now, ts: now });
      await openBoard(id);
    }

    function openTemplatesModal() {
      const cardsHtml = WB_TEMPLATES.map((tpl) => {
        const metaTxt = tpl.nodeCount === 0
          ? _t('wb.tpl.blank.title')
          : (tpl.edgeCount > 0 ? _t('wb.tplStatsBoth', { nodes: tpl.nodeCount, edges: tpl.edgeCount }) : _t('wb.tplStatsNodes', { nodes: tpl.nodeCount }));
        return `
          <button type="button" onclick="RacoonWb.createBoardFromTemplate('${escJsAttr(tpl.id)}')" style="display:flex;flex-direction:column;align-items:stretch;gap:7px;padding:11px;border-radius:12px;border:1px solid rgba(255,255,255,.09);background:rgba(255,255,255,.038);text-align:left;cursor:pointer;color:inherit;transition:background .15s ease,border-color .15s ease;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <span style="width:28px;height:28px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;font-size:14px;font-weight:700;background:${tpl.accent}24;color:${tpl.accent};border:0.5px solid ${tpl.accent}52;flex-shrink:0;">${escHtml(tpl.icon)}</span>
              <span style="padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:600;background:${tpl.accent}1C;color:${tpl.accent};border:0.5px solid ${tpl.accent}3D;white-space:nowrap;">${escHtml(_t(tpl.badgeKey))}</span>
            </div>
            <div style="font-size:13.5px;font-weight:600;color:#F5F8FD;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escHtml(_t(tpl.titleKey))}</div>
            <div style="font-size:11.5px;color:#94A3B8;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:32px;">${escHtml(_t(tpl.descKey))}</div>
            <div style="font-size:10.5px;color:#64748B;margin-top:auto;padding-top:2px;">${escHtml(metaTxt)}</div>
          </button>`;
      }).join('');

      openModal(`
        <div class="modal-title">${escHtml(_t('sheet.newFromTemplate'))}</div>
        <div style="font-size:12px;color:#8E8E93;margin-top:2px;">${escHtml(_t('wb.tplModalSub'))}</div>
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px;max-height:60vh;overflow-y:auto;padding-right:2px;">
          ${cardsHtml}
        </div>
        <div class="modal-foot">
          <button type="button" class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
        </div>
      `);
    }

    async function createBoardFromTemplate(templateId = 'blank') {
      const targetId = String(templateId || 'blank').trim();
      const tpl = WB_TEMPLATES.find((t) => t.id === targetId);
      if (!tpl) {
        showToast(_t('wb.tplNotFound'));
        return null;
      }
      closeModal();
      cancelStickyVoiceRecord(true);
      stopActiveAudio();
      if (ui.activeBoardId && state.whiteboards.has(ui.activeBoardId)) {
        const hadPendingSave = Boolean(ui.saveTimer) || ui.savingState === 'dirty';
        syncLocalBoardSnapshot(true);
        if (hadPendingSave) {
          clearTimeout(ui.saveTimer);
          ui.saveTimer = null;
          scheduleBoardSave(true);
        }
        stopBoardCollab();
      }

      const now = Date.now();
      const id = uid('wb');
      const doc = normalizeDoc(tpl.build());
      const docStr = JSON.stringify(doc);
      const vpStr = JSON.stringify({ x: 120, y: 100, zoom: 1 });
      const tplTitle = _t(tpl.titleKey);
      const title = tpl.id === 'blank' ? _t('common.untitledCanvas') : tplTitle;
      const thumb = doc.nodes.length > 0 ? generateCanvasThumbnail(doc, null) : '';
      const wb = {
        id,
        title,
        kind: 'normal',
        pinned: false,
        node_count: doc.nodes.length,
        thumbnail: thumb,
        viewport_json: vpStr,
        doc_json: docStr,
        created_at: now,
        updated_at: now,
      };
      state.whiteboards.set(id, wb);
      updateCounts();
      void pushMutation('whiteboard', id, wb, false).catch(() => {});
      publishBoardIndexEvent?.({
        id,
        op: 'upsert',
        title: wb.title,
        kind: 'board',
        pinned: false,
        node_count: wb.node_count,
        thumbnail: thumb && thumb.length <= 60_000 ? thumb : undefined,
        viewport_json: vpStr,
        doc_json: docStr.length <= 200_000 ? docStr : undefined,
        created_at: now,
        updated_at: now,
        ts: now,
      });
      await openBoard(id);
      fitContentToStage();
      requestAnimationFrame(() => fitContentToStage());
      showToast(tpl.id === 'blank' ? _t('wb.createdBlank') : _t('wb.createdFromTpl', { title: tplTitle }));
      return id;
    }

    async function toggleFavorite(id) {
      const wb = state.whiteboards.get(id);
      if (!wb || id === QUICK_STICKY_BOARD_ID) return;
      const now = Date.now();
      const next = { ...wb, pinned: !wb.pinned, updated_at: now };
      state.whiteboards.set(id, next);
      if (ui.activeBoardId === id) showToast(next.pinned ? _t('wb.favAdded') : _t('wb.favRemoved'));
      else renderGallery();
      publishBoardIndexEvent?.({ id, op: 'pin', pinned: next.pinned, updated_at: now, ts: now });
      try { await pushMutation('whiteboard', id, next, false); } catch (err) { showToast(err?.message || _t('wb.favFailed')); }
    }

    function promptRenameBoard(id) {
      const wb = state.whiteboards.get(id);
      if (!wb || id === QUICK_STICKY_BOARD_ID) return;
      openModal(`
        <div class="modal-title">${escHtml(_t('wb.menuRename'))}</div>
        <input id="wbRenameInp" class="r-inp" type="text" enterkeyhint="done" value="${escHtml(wb.title || '')}" />
        <div class="modal-foot">
          <button type="button" class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
          <button type="button" class="r-btn primary" onclick="RacoonWb.commitRenameBoard('${escJsAttr(id)}')">${escHtml(_t('common.save'))}</button>
        </div>
      `);
      setTimeout(() => { const el = document.getElementById('wbRenameInp'); el?.focus(); el?.select(); }, 50);
    }

    async function commitRenameBoard(id) {
      const wb = state.whiteboards.get(id);
      const nextTitle = (document.getElementById('wbRenameInp')?.value || '').trim();
      closeModal();
      if (!wb || !nextTitle) return;
      const now = Date.now();
      const next = { ...wb, title: nextTitle, updated_at: now };
      state.whiteboards.set(id, next);
      if (ui.activeBoardId === id) {
        const titleEl = document.getElementById('wbCanvasTitle');
        if (titleEl) titleEl.textContent = nextTitle;
        pushLocalDocToCollab(true);
      } else renderGallery();
      publishBoardIndexEvent?.({ id, op: 'rename', title: nextTitle, updated_at: now, ts: now });
      try { await pushMutation('whiteboard', id, next, false); } catch (err) { showToast(err?.message || _t('wb.renameFailed')); }
    }

    function openBoardMenu(id) {
      const wb = state.whiteboards.get(id);
      if (!wb) return;
      if (typeof openActionSheet === 'function') {
        const actions = [];
        if (isConflictCopyTitle(wb.title)) {
          actions.push({ label: _t('wb.menuConflictResolve'), onclick: `closeModal();RacoonWb.openConflictDiffModal('${escJsAttr(id)}')` });
        }
        actions.push(
          { label: _t('wb.menuRename'), onclick: `closeModal();RacoonWb.promptRenameBoard('${escJsAttr(id)}')` },
          { label: wb.pinned ? _t('wb.menuUnfav') : _t('wb.menuFav'), onclick: `closeModal();RacoonWb.toggleFavorite('${escJsAttr(id)}')` },
          { label: _t('wb.menuDelete'), danger: true, onclick: `closeModal();RacoonWb.confirmDeleteBoard('${escJsAttr(id)}')` }
        );
        openActionSheet(wb.title || _t('common.untitledBoard'), _t('wb.boardMenuSub', { n: Number(wb.node_count || 0), date: fmtRelDate(wb.updated_at) }), actions);
      }
    }

    function confirmDeleteBoard(id) {
      const wb = state.whiteboards.get(id);
      if (!wb || id === QUICK_STICKY_BOARD_ID) return;
      if (typeof openActionSheet === 'function') {
        openActionSheet(_t('wb.deleteBoardTitle'), _t('wb.deleteBoardSub', { title: wb.title || _t('common.untitledBoard') }), [
          { label: _t('common.confirmDelete'), danger: true, onclick: `RacoonWb.deleteBoardNow('${escJsAttr(id)}')` },
        ]);
      }
    }

    async function deleteBoardNow(id) {
      closeModal();
      const now = Date.now();
      try {
        await pushMutation('whiteboard', id, {}, true);
        state.whiteboards.delete(id);
        if (ui.activeBoardId === id) { stopBoardCollab(); ui.activeBoardId = null; }
        publishBoardIndexEvent?.({ id, op: 'delete', updated_at: now, ts: now });
        updateCounts();
        renderGallery();
        showToast(_t('wb.deletedBoard'));
      } catch (err) { showToast(err?.message || _t('common.deleteFailed')); }
    }

    function openQuickStickyComposer() {
      openModal(`
        <div class="modal-title">${escHtml(_t('sheet.newQuickSticky'))}</div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:10px;">${escHtml(_t('wb.qsModalSub'))}</div>
        <textarea id="quickStickyInp" class="r-txt" rows="5" placeholder="${escHtml(_t('wb.qsPlaceholder'))}"></textarea>
        <div class="modal-foot">
          <button type="button" class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
          <button type="button" class="r-btn primary" onclick="RacoonWb.saveQuickStickyFromWeb()">${escHtml(_t('common.encSave'))}</button>
        </div>
      `);
      setTimeout(() => document.getElementById('quickStickyInp')?.focus(), 60);
    }

    async function saveQuickStickyFromWeb() {
      const text = (document.getElementById('quickStickyInp')?.value || '').trim();
      if (!text) { showToast(_t('wb.qsEmptyToast')); return; }
      closeModal();
      const now = Date.now();
      let wb = state.whiteboards.get(QUICK_STICKY_BOARD_ID);
      if (wb?.__r2_overflow_hash && !wb.doc_json) wb = await hydrateOverflowBoard(wb);
      if (!wb) {
        wb = { id: QUICK_STICKY_BOARD_ID, title: _t('wb.quickStickyTitle'), kind: 'quick_sticky', pinned: false, node_count: 0, thumbnail: '', viewport_json: JSON.stringify({ x: 120, y: 100, zoom: 1 }), doc_json: JSON.stringify(createEmptyDoc()), created_at: now, updated_at: now };
      }
      const doc = normalizeDoc(wb.doc_json);
      const idx = doc.nodes.length;
      const maxZ = doc.nodes.reduce((m, n) => Math.max(m, Number(n.zIndex || 0)), 0);
      doc.nodes.push({
        id: uid('sticky'), type: 'sticky', x: 80 + (idx % 3) * 290, y: 80 + Math.floor(idx / 3) * 220,
        width: 260, height: 180, zIndex: maxZ + 1, data: { text, color: 'amber', fontSize: 14, attachments: [], voiceClips: [] },
      });
      const nextWb = { ...wb, doc_json: JSON.stringify(doc), node_count: doc.nodes.length, updated_at: now };
      try {
        await pushMutation('whiteboard', QUICK_STICKY_BOARD_ID, nextWb, false);
        state.whiteboards.set(QUICK_STICKY_BOARD_ID, nextWb);
        publishBoardIndexEvent?.({
          id: QUICK_STICKY_BOARD_ID,
          op: 'upsert',
          title: nextWb.title,
          kind: 'quick_sticky',
          pinned: false,
          node_count: nextWb.node_count,
          doc_json: nextWb.doc_json.length <= 200_000 ? nextWb.doc_json : undefined,
          updated_at: now,
          ts: now,
        });
        updateCounts();
        if (state.activeTab === 'whiteboards') {
          if (ui.activeBoardId === QUICK_STICKY_BOARD_ID) { ui.doc = doc; renderWorldContents(); pushLocalDocToCollab(true); }
          else renderGallery();
        }
        showToast(_t('wb.qsSavedToast'));
      } catch (err) { showToast(err?.message || _t('wb.qsSaveFailed')); }
    }

    // ==================== BATCH CLEANUP, CONFLICT DIFF & E2EE BOARD SNAPSHOTS ====================
    function getConflictCopies() {
      return Array.from(state.whiteboards.values()).filter(
        (b) => b && b.id !== QUICK_STICKY_BOARD_ID && b.kind !== 'quick_sticky' && isConflictCopyTitle(b.title)
      );
    }

    function findOriginalBoardForConflict(conflictWb) {
      const wb = typeof conflictWb === 'string' ? state.whiteboards.get(conflictWb) : conflictWb;
      if (!wb) return null;
      const baseTitle = stripConflictCopySuffix(wb.title);
      const baseLower = baseTitle.toLowerCase();
      const candidates = Array.from(state.whiteboards.values()).filter(
        (b) => b && b.id !== wb.id && b.id !== QUICK_STICKY_BOARD_ID && b.kind !== 'quick_sticky' && !isConflictCopyTitle(b.title)
      );
      if (!candidates.length || !baseTitle) return null;

      // 1. Exact title match (most recently updated if multiple)
      const exact = candidates
        .filter((b) => String(b.title || '').trim() === baseTitle)
        .sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0));
      if (exact.length) return exact[0];

      // 2. Case-insensitive exact match
      const ciExact = candidates
        .filter((b) => String(b.title || '').trim().toLowerCase() === baseLower)
        .sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0));
      if (ciExact.length) return ciExact[0];

      // 3. Best prefix / containment match
      let best = null;
      let bestScore = -Infinity;
      for (const b of candidates) {
        const t = String(b.title || '').trim().toLowerCase();
        if (!t) continue;
        if (t.startsWith(baseLower) || baseLower.startsWith(t)) {
          const lenDiff = Math.abs(t.length - baseLower.length);
          const score = 1000 - lenDiff * 10 + Number(b.updated_at || 0) / 1e13;
          if (score > bestScore) { bestScore = score; best = b; }
        }
      }
      return best;
    }

    async function openConflictDiffModal(conflictId) {
      let copyWb = state.whiteboards.get(conflictId);
      if (!copyWb) {
        showToast(_t('wb.conflictNotFound'));
        return;
      }
      if (copyWb.__r2_overflow_hash && !copyWb.doc_json) {
        copyWb = await hydrateOverflowBoard(copyWb);
      }
      let origWb = findOriginalBoardForConflict(copyWb);
      if (origWb && origWb.__r2_overflow_hash && !origWb.doc_json) {
        origWb = await hydrateOverflowBoard(origWb);
      }

      const diff = computeBoardDiffSummary(origWb ? origWb.doc_json : null, copyWb.doc_json);
      const formatDelta = (delta, changed) => {
        if (delta > 0) return `+${delta}`;
        if (delta < 0) return String(delta);
        return changed ? _t('wb.conflictAdjusted') : '0';
      };

      const changeRows = [];
      for (const item of diff.addedNodes) {
        changeRows.push({ kind: 'added', badge: _t('wb.badgeAdded'), badgeBg: 'rgba(16,185,129,.18)', badgeCol: '#6EE7B7', typeLabel: item.typeLabel, label: item.label, detail: '' });
      }
      for (const item of diff.changedNodes) {
        changeRows.push({ kind: 'changed', badge: _t('wb.badgeChanged'), badgeBg: 'rgba(245,158,11,.18)', badgeCol: '#FCD34D', typeLabel: item.typeLabel, label: item.label, detail: (item.reasons || []).join(' · ') });
      }
      for (const item of diff.removedNodes) {
        changeRows.push({ kind: 'removed', badge: _t('wb.badgeRemoved'), badgeBg: 'rgba(244,63,94,.18)', badgeCol: '#FDA4AF', typeLabel: item.typeLabel, label: item.label, detail: '' });
      }

      const shownRows = changeRows.slice(0, 20);
      const hiddenCount = Math.max(0, changeRows.length - shownRows.length);
      const edgeDeltaStr = formatDelta(diff.edgeDelta, diff.edgesChanged);
      const strokeDeltaStr = formatDelta(diff.strokeDelta, diff.strokesChanged);

      const copyTimeStr = typeof fmtDate === 'function' ? fmtDate(copyWb.updated_at) : fmtRelDate(copyWb.updated_at);
      const origTimeStr = origWb
        ? (typeof fmtDate === 'function' ? fmtDate(origWb.updated_at) : fmtRelDate(origWb.updated_at))
        : '';

      const listHtml = !origWb
        ? `<div style="padding:12px;border-radius:10px;background:rgba(245,158,11,.08);border:1px solid rgba(245,158,11,.24);color:#FDE68A;font-size:12px;line-height:1.5;">${escHtml(_t('wb.conflictOrigGoneDesc', { nodes: diff.copyNodeCount, edges: diff.copyEdgeCount, strokes: diff.copyStrokeCount }))}</div>`
        : diff.totalChanges === 0
        ? `<div style="padding:14px 12px;border-radius:10px;background:rgba(16,185,129,.09);border:1px solid rgba(16,185,129,.24);color:#A7F3D0;font-size:12.5px;text-align:center;">${escHtml(_t('wb.conflictIdentical'))}</div>`
        : shownRows.length === 0
        ? `<div style="padding:12px;border-radius:10px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);color:#CBD5E1;font-size:12px;text-align:center;">${escHtml(_t('wb.conflictEdgesOnly'))}</div>`
        : `<div style="max-height:210px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding-right:2px;">
            ${shownRows.map((row) => `
              <div style="display:flex;align-items:center;gap:8px;padding:7px 9px;border-radius:9px;background:rgba(255,255,255,.035);border:0.5px solid rgba(255,255,255,.07);">
                <span style="flex-shrink:0;padding:2px 6px;border-radius:6px;background:${row.badgeBg};color:${row.badgeCol};font-size:11px;font-weight:600;">${escHtml(row.badge)}</span>
                <span style="flex-shrink:0;padding:2px 6px;border-radius:6px;background:rgba(148,163,184,.12);color:#94A3B8;font-size:10.5px;">${escHtml(row.typeLabel)}</span>
                <div style="flex:1;min-width:0;">
                  <div style="font-size:12.5px;color:#F1F5F9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escHtml(row.label)}</div>
                  ${row.detail ? `<div style="font-size:11px;color:#94A3B8;margin-top:1px;">${escHtml(row.detail)}</div>` : ''}
                </div>
              </div>
            `).join('')}
            ${hiddenCount > 0 ? `<div style="font-size:11.5px;color:#8E8E93;text-align:center;padding:4px 0;">${escHtml(_t('wb.conflictHiddenMore', { n: hiddenCount }))}</div>` : ''}
          </div>`;

      openModal(`
        <div class="modal-title" style="display:flex;align-items:center;gap:8px;">
          <span>${escHtml(_t('wb.conflictModalTitle'))}</span>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div style="min-width:0;padding:10px 11px;border-radius:10px;background:rgba(251,191,36,.07);border:1px solid rgba(251,191,36,.24);">
            <div style="font-size:10.5px;font-weight:600;color:#FCD34D;margin-bottom:3px;">${escHtml(_t('wb.conflictCopyLbl'))}</div>
            <div style="font-size:12.5px;font-weight:600;color:#F8FAFC;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${escHtml(copyWb.title || '')}">${escHtml(copyWb.title || _t('common.untitledBoard'))}</div>
            <div style="font-size:11px;color:#94A3B8;margin-top:3px;">${escHtml(copyTimeStr)}</div>
            <div style="font-size:11px;color:#CBD5E1;margin-top:2px;">${escHtml(_t('wb.conflictStats', { nodes: diff.copyNodeCount, edges: diff.copyEdgeCount, strokes: diff.copyStrokeCount }))}</div>
          </div>
          <div style="min-width:0;padding:10px 11px;border-radius:10px;background:rgba(96,165,250,.07);border:1px solid rgba(96,165,250,.22);">
            <div style="font-size:10.5px;font-weight:600;color:#93C5FD;margin-bottom:3px;">${escHtml(_t('wb.conflictOrigLbl'))}</div>
            ${origWb
              ? `<div style="font-size:12.5px;font-weight:600;color:#F8FAFC;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${escHtml(origWb.title || '')}">${escHtml(origWb.title || _t('common.untitledBoard'))}</div>
                 <div style="font-size:11px;color:#94A3B8;margin-top:3px;">${escHtml(origTimeStr)}</div>
                 <div style="font-size:11px;color:#CBD5E1;margin-top:2px;">${escHtml(_t('wb.conflictStats', { nodes: diff.origNodeCount, edges: diff.origEdgeCount, strokes: diff.origStrokeCount }))}</div>`
              : `<div style="font-size:12.5px;font-weight:600;color:#94A3B8;">${escHtml(_t('wb.conflictOrigMissing'))}</div>
                 <div style="font-size:11px;color:#64748B;margin-top:3px;">${escHtml(_t('wb.conflictOrigMissingSub'))}</div>`}
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <span style="padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:600;background:rgba(16,185,129,.16);color:#6EE7B7;border:0.5px solid rgba(16,185,129,.34);">${escHtml(_t('wb.pillAdded', { n: diff.addedNodes.length }))}</span>
          <span style="padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:600;background:rgba(244,63,94,.16);color:#FDA4AF;border:0.5px solid rgba(244,63,94,.34);">${escHtml(_t('wb.pillRemoved', { n: diff.removedNodes.length }))}</span>
          <span style="padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:600;background:rgba(245,158,11,.16);color:#FCD34D;border:0.5px solid rgba(245,158,11,.34);">${escHtml(_t('wb.pillChanged', { n: diff.changedNodes.length }))}</span>
          <span style="padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:500;background:rgba(96,165,250,.14);color:#93C5FD;border:0.5px solid rgba(96,165,250,.28);">${escHtml(_t('wb.pillEdges', { delta: edgeDeltaStr }))}</span>
          <span style="padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:500;background:rgba(167,139,250,.14);color:#C4B5FD;border:0.5px solid rgba(167,139,250,.28);">${escHtml(_t('wb.pillStrokes', { delta: strokeDeltaStr }))}</span>
        </div>
        ${listHtml}
        <div class="modal-foot" style="flex-wrap:wrap;gap:8px;">
          <button type="button" class="r-btn" onclick="closeModal()">${escHtml(_t('common.close'))}</button>
          <button type="button" class="r-btn danger" onclick="RacoonWb.resolveConflictKeepOriginal('${escJsAttr(conflictId)}')">${escHtml(_t('wb.keepOrigDelCopy'))}</button>
          ${origWb ? `<button type="button" class="r-btn primary" onclick="RacoonWb.resolveConflictOverwriteOriginal('${escJsAttr(conflictId)}','${escJsAttr(origWb.id)}')">${escHtml(_t('wb.overwriteOrig'))}</button>` : ''}
        </div>
      `);
    }

    async function resolveConflictKeepOriginal(conflictId) {
      if (!conflictId || !state.whiteboards.has(conflictId)) {
        closeModal();
        return;
      }
      if (ui.activeBoardId === conflictId) {
        stopBoardCollab();
        ui.activeBoardId = null;
      }
      await deleteBoardIdsBatch([conflictId]);
    }

    async function resolveConflictOverwriteOriginal(conflictId, origId) {
      let copyWb = state.whiteboards.get(conflictId);
      const origWb = state.whiteboards.get(origId);
      if (!copyWb || !origWb) {
        closeModal();
        showToast(_t('wb.targetBoardMissing'));
        return;
      }
      if (copyWb.__r2_overflow_hash && !copyWb.doc_json) {
        copyWb = await hydrateOverflowBoard(copyWb);
      }
      const now = Date.now();
      const docStr = copyWb.doc_json || JSON.stringify(createEmptyDoc());
      const normDoc = normalizeDoc(docStr);
      const vpStr = copyWb.viewport_json || origWb.viewport_json || JSON.stringify({ x: 120, y: 100, zoom: 1 });
      const nodeCount = Number.isFinite(Number(copyWb.node_count)) ? Number(copyWb.node_count) : normDoc.nodes.length;
      const thumb = copyWb.thumbnail || generateCanvasThumbnail(normDoc, null) || origWb.thumbnail || '';

      const nextOrig = {
        ...origWb,
        doc_json: docStr,
        viewport_json: vpStr,
        node_count: nodeCount,
        thumbnail: thumb,
        updated_at: now,
      };
      delete nextOrig.__r2_overflow_hash;

      try {
        await pushMutation('whiteboard', origId, nextOrig, false);
        state.whiteboards.set(origId, nextOrig);
        publishBoardIndexEvent?.({
          id: origId,
          op: 'upsert',
          title: nextOrig.title || _t('common.untitledCanvas'),
          kind: nextOrig.kind || 'board',
          pinned: Boolean(nextOrig.pinned),
          node_count: nextOrig.node_count,
          thumbnail: nextOrig.thumbnail && nextOrig.thumbnail.length <= 60_000 ? nextOrig.thumbnail : undefined,
          viewport_json: vpStr,
          doc_json: docStr.length <= 200_000 ? docStr : undefined,
          created_at: nextOrig.created_at || now,
          updated_at: now,
          ts: now,
        });

        await pushMutation('whiteboard', conflictId, null, true);
        state.whiteboards.delete(conflictId);
        publishBoardIndexEvent?.({ id: conflictId, op: 'delete', updated_at: now, ts: now });

        if (ui.activeBoardId === conflictId) {
          stopBoardCollab();
          ui.activeBoardId = null;
        } else if (ui.activeBoardId === origId) {
          ui.doc = normDoc;
          renderWorldContents();
          pushLocalDocToCollab(true);
        }

        closeModal();
        updateCounts();
        if (!ui.activeBoardId) renderGallery();
        showToast(_t('wb.overwroteOrigToast'));
      } catch (err) {
        showToast(err?.message || _t('wb.overwriteFailed'));
      }
    }

    function toggleBatchMode() {
      ui.batchMode = !ui.batchMode;
      ui.batchSelectedIds.clear();
      renderGallery();
    }

    function toggleBatchSelect(id) {
      if (!id) return;
      if (ui.batchSelectedIds.has(id)) ui.batchSelectedIds.delete(id);
      else ui.batchSelectedIds.add(id);
      renderGallery();
    }

    function selectAllBatch() {
      const normal = Array.from(state.whiteboards.values()).filter((b) => b && b.id !== QUICK_STICKY_BOARD_ID && b.kind !== 'quick_sticky');
      if (ui.batchSelectedIds.size === normal.length) ui.batchSelectedIds.clear();
      else normal.forEach((b) => ui.batchSelectedIds.add(b.id));
      renderGallery();
    }

    async function deleteBoardIdsBatch(ids) {
      const clean = (ids || []).filter((id) => id && id !== QUICK_STICKY_BOARD_ID && state.whiteboards.has(id));
      if (!clean.length) return;
      closeModal();
      let deleted = 0;
      const now = Date.now();
      for (const id of clean) {
        try {
          await pushMutation('whiteboard', id, null, true);
          state.whiteboards.delete(id);
          publishBoardIndexEvent?.({ id, op: 'delete', updated_at: now, ts: now });
          deleted += 1;
        } catch {}
      }
      ui.batchSelectedIds.clear();
      ui.batchMode = false;
      updateCounts();
      renderGallery();
      showToast(_t('wb.batchDeletedToast', { n: deleted }));
    }

    function confirmBatchDelete() {
      const ids = Array.from(ui.batchSelectedIds);
      if (!ids.length) return;
      openModal(`
        <div class="modal-title">${escHtml(_t('wb.batchDelTitle', { n: ids.length }))}</div>
        <div class="modal-sub">${escHtml(_t('wb.batchDelSub', { n: ids.length }))}</div>
        <div class="modal-foot">
          <button type="button" class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
          <button type="button" class="r-btn danger" onclick="RacoonWb.executeBatchDelete()">${escHtml(_t('common.confirmDelete'))}</button>
        </div>
      `);
    }

    function cleanupConflictCopies() {
      const list = getConflictCopies();
      if (!list.length) { showToast(_t('wb.noConflictsToast')); return; }
      ui.batchSelectedIds = new Set(list.map((b) => b.id));
      const sep = _intlLocale().startsWith('en') ? ', ' : '、';
      const namesStr = list.slice(0, 4).map((b) => b.title).join(sep);
      const moreStr = list.length > 4 ? _t('wb.cleanConflictsMore') : '';
      openModal(`
        <div class="modal-title">${escHtml(_t('wb.cleanConflictsTitle', { n: list.length }))}</div>
        <div class="modal-sub">${escHtml(_t('wb.cleanConflictsSub', { list: namesStr, more: moreStr }))}</div>
        <div class="modal-foot">
          <button type="button" class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
          <button type="button" class="r-btn danger" onclick="RacoonWb.executeBatchDelete()">${escHtml(_t('wb.cleanNow'))}</button>
        </div>
      `);
    }

    function openSnapshotsModal() {
      const boardId = ui.activeBoardId;
      if (!boardId) return;
      const snaps = Array.from((state.wbSnapshots || new Map()).values())
        .filter((s) => s && s.board_id === boardId)
        .sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0));
      openModal(`
        <div class="modal-title">${escHtml(_t('wb.snapTitle'))}</div>
        <div class="modal-sub">${escHtml(_t('wb.snapSub'))}</div>
        <div style="display:flex;gap:8px;margin-top:8px;">
          <input id="wbSnapLblInp" class="r-inp" enterkeyhint="done" placeholder="${escHtml(_t('wb.snapPlaceholder'))}" style="flex:1;" />
          <button type="button" class="r-btn primary" onclick="RacoonWb.createBoardSnapshot()">${escHtml(_t('wb.snapSaveBtn'))}</button>
        </div>
        <div class="wbg-snap-list">
          ${snaps.length === 0
            ? `<div style="padding:20px 8px;text-align:center;color:#8E8E93;font-size:12.5px;">${escHtml(_t('wb.snapEmpty'))}</div>`
            : snaps.map((s) => `
              <div class="wbg-snap-row">
                <div class="wbg-snap-meta">
                  <div class="wbg-snap-lbl">${escHtml(s.label || _t('wb.snapManual'))}</div>
                  <div class="wbg-snap-sub">${escHtml(_t('wb.snapMeta', { date: fmtDate(s.created_at), nodes: Number(s.node_count || 0), strokes: Number(s.stroke_count || 0) }))}</div>
                </div>
                <div class="wbg-snap-acts">
                  <button type="button" class="r-btn sm primary" onclick="RacoonWb.restoreBoardSnapshot('${escJsAttr(s.id)}')">${escHtml(_t('wb.snapRestore'))}</button>
                  <button type="button" class="r-btn sm danger" onclick="RacoonWb.deleteBoardSnapshot('${escJsAttr(s.id)}')">${escHtml(_t('wb.snapDelShort'))}</button>
                </div>
              </div>
            `).join('')}
        </div>
        <div class="modal-foot"><button type="button" class="r-btn" onclick="closeModal()">${escHtml(_t('common.close'))}</button></div>
      `);
    }

    async function createBoardSnapshot() {
      const boardId = ui.activeBoardId;
      if (!boardId) return;
      const inp = document.getElementById('wbSnapLblInp');
      const label = (inp?.value || '').trim() || _t('wb.snapDefaultLabel', { time: new Date().toLocaleTimeString(_intlLocale(), { hour: '2-digit', minute: '2-digit' }) });
      const now = Date.now();
      const snapId = `wbsnap_${now}_${Math.random().toString(36).slice(2, 7)}`;
      const snap = {
        id: snapId,
        board_id: boardId,
        label,
        node_count: ui.doc.nodes.length,
        stroke_count: (ui.doc.strokes || []).length,
        doc_json: JSON.stringify(ui.doc),
        created_at: now,
      };
      try {
        await pushMutation('whiteboard_snapshot', snapId, snap, false);
        if (state.wbSnapshots) state.wbSnapshots.set(snapId, snap);
        showToast(_t('wb.snapSaved'));
        openSnapshotsModal();
      } catch (err) {
        showToast(err?.message || _t('wb.snapSaveFailed'));
      }
    }

    function restoreBoardSnapshot(snapId) {
      const snap = state.wbSnapshots?.get(snapId);
      if (!snap || snap.board_id !== ui.activeBoardId || !snap.doc_json) return;
      pushUndoSnapshot();
      ui.doc = normalizeDoc(snap.doc_json);
      ui.selectedNodeIds.clear();
      ui.selectedEdgeId = null;
      closeModal();
      renderWorldContents();
      updateContextHud();
      fitContentToStage();
      scheduleBoardSave(true);
      showToast(_t('wb.snapRestored', { label: snap.label || _t('wb.snapHistory') }));
    }

    async function deleteBoardSnapshot(snapId) {
      if (!snapId || !state.wbSnapshots?.has(snapId)) return;
      try {
        await pushMutation('whiteboard_snapshot', snapId, null, true);
        state.wbSnapshots.delete(snapId);
        showToast(_t('wb.snapDeleted'));
        openSnapshotsModal();
      } catch (err) {
        showToast(err?.message || _t('wb.snapDelFailed'));
      }
    }

    function render() {
      if (ui.activeBoardId && state.whiteboards.has(ui.activeBoardId)) {
        // Keep the live canvas mounted across temporary iOS WS reconnects so D1 pull NEVER resets viewport/gestures/toolbar!
        if (boardCollab.boardId === ui.activeBoardId && stageEl && stageEl.isConnected) {
          const wb = state.whiteboards.get(ui.activeBoardId);
          const titleEl = document.getElementById('wbCanvasTitle');
          if (titleEl) {
            const nextTitle = wb?.title || _t('common.untitledBoard');
            if (titleEl.textContent !== nextTitle) titleEl.textContent = nextTitle;
          }
          window.RacoonI18n?.applyDom?.(getMountEl());
          setSavingBadge(ui.savingState);
          renderCollabPill();
          updateContextHud();
          return;
        }
        const wb = state.whiteboards.get(ui.activeBoardId);
        if (ui.savingState === 'saved' && wb.doc_json) ui.doc = normalizeDoc(wb.doc_json);
        renderCanvasView();
      } else {
        ui.activeBoardId = null;
        renderGallery();
      }
    }

    return {
      render, openBoard, closeBoard, openQuickStickyBoard: () => openBoard(QUICK_STICKY_BOARD_ID),
      createNewBoard, openTemplatesModal, createBoardFromTemplate, getTemplates,
      toggleSidebar: () => { ui.sidebarOpen = !ui.sidebarOpen; renderGallery(); },
      getCategory: () => ui.category, getLayout: () => ui.layout,
      setCategory: (c) => { ui.category = c; renderGallery(); updateMobileHeader?.(); },
      setLayout: (l) => { ui.layout = l; renderGallery(); },
      onSearchInput: (v) => {
        ui.search = String(v || '');
        const shared = getSearchInputEl?.();
        if (shared) shared.value = ui.search;
        renderGallery();
        const inp = document.getElementById('wbgSearchInp');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      },
      setTool, undo, redo, openInsertMenu, openCanvasMenu, triggerImageUpload, triggerStickyPhotoUpload, retryAssetUpload,
      toggleStickyVoiceRecord, cancelStickyVoiceRecord, deleteStickyVoiceClip, toggleVoiceClipPlayback,
      addNode: addNodeAtCenter,
      setPenColor: (c) => { ui.penColor = c; updateContextHud(); },
      setPenWidth: (w) => { ui.penWidth = w; updateContextHud(); },
      editSelectedNode: () => {
        if (ui.selectedNodeIds.size !== 1) return;
        const n = ui.doc.nodes.find((x) => x.id === Array.from(ui.selectedNodeIds)[0]);
        if (n) openNodeEditorModal(n);
      },
      commitNodeEdit, deleteSelectedNodes, duplicateSelected, alignSelected, openSelectedNodeMore, reorderSelected, toggleSelectedLock,
      setSelectedColor: (k) => {
        if (ui.selectedNodeIds.size !== 1 || !STICKY_PALETTES[k]) return;
        const n = ui.doc.nodes.find((x) => x.id === Array.from(ui.selectedNodeIds)[0] && x.type === 'sticky');
        if (!n) return; pushUndoSnapshot(); n.data.color = k; renderWorldContents(); updateContextHud(); scheduleBoardSave();
      },
      setSelectedShapeSwatch: (idx) => {
        const s = SHAPE_SWATCHES[idx]; if (!s || ui.selectedNodeIds.size !== 1) return;
        const n = ui.doc.nodes.find((x) => x.id === Array.from(ui.selectedNodeIds)[0] && x.type === 'shape');
        if (!n) return; pushUndoSnapshot(); n.data.fill = s.fill; n.data.stroke = s.stroke; renderWorldContents(); updateContextHud(); scheduleBoardSave();
      },
      setSelectedShapeKind: (sk) => {
        if (ui.selectedNodeIds.size !== 1) return;
        const n = ui.doc.nodes.find((x) => x.id === Array.from(ui.selectedNodeIds)[0] && x.type === 'shape');
        if (!n) return; pushUndoSnapshot(); n.data.shape = sk; renderWorldContents(); scheduleBoardSave();
      },
      setSelectedTextColor: (c) => {
        if (ui.selectedNodeIds.size !== 1) return;
        const n = ui.doc.nodes.find((x) => x.id === Array.from(ui.selectedNodeIds)[0] && x.type === 'text');
        if (!n) return; pushUndoSnapshot(); n.data.color = c; renderWorldContents(); updateContextHud(); scheduleBoardSave();
      },
      setSelectedFramePalette: (idx) => {
        const p = FRAME_PALETTES[idx]; if (!p || ui.selectedNodeIds.size !== 1) return;
        const n = ui.doc.nodes.find((x) => x.id === Array.from(ui.selectedNodeIds)[0] && x.type === 'frame');
        if (!n) return; pushUndoSnapshot(); n.data.tint = p.tint; n.data.border = p.border; n.data.accent = p.accent; renderWorldContents(); updateContextHud(); scheduleBoardSave();
      },
      cycleEdgeStyle, toggleEdgeDashed, setEdgeColor, promptEdgeLabel, commitEdgeLabel, deleteSelectedEdge,
      toggleFavorite, promptRenameBoard, commitRenameBoard, openBoardMenu, confirmDeleteBoard, deleteBoardNow,
      openQuickStickyComposer, saveQuickStickyFromWeb,
      zoomIn: () => zoomByStep(1.22), zoomOut: () => zoomByStep(1 / 1.22),
      resetZoom: () => { if (!stageEl) return; const r = stageEl.getBoundingClientRect(); zoomAroundPoint(1, r.left + r.width * 0.5, r.top + r.height * 0.5); },
      fitAll: () => fitContentToStage(),
      toggleGrid: () => {
        pushUndoSnapshot();
        ui.doc.settings = { ...ui.doc.settings, showGrid: ui.doc.settings?.showGrid === false };
        applyViewportTransform();
        scheduleBoardSave();
      },
      toggleMinimap: () => {
        ui.showMinimap = !ui.showMinimap;
        document.getElementById('wbMinimapBox')?.classList.toggle('hidden', !ui.showMinimap);
        if (ui.showMinimap) scheduleMinimapDraw();
      },
      isInCanvas: () => Boolean(ui.activeBoardId),
      getActiveBoardId: () => ui.activeBoardId,
      isCollabSynced: () => Boolean(boardCollab.synced),
      onAssetMetaReady: (assetId) => {
        if (assetId && worldEl) void hydrateCanvasImages(worldEl, assetId);
      },
      onRemoteIndexSync: (deletedActiveId) => {
        if (deletedActiveId && ui.activeBoardId === deletedActiveId) {
          stopBoardCollab();
          ui.activeBoardId = null;
          ui.selectedNodeIds.clear();
          ui.selectedEdgeId = null;
          showToast(_t('wb.remoteDeletedBoard'));
          if (state.activeTab === 'whiteboards') renderGallery();
          return;
        }
        if (ui.activeBoardId && state.whiteboards.has(ui.activeBoardId)) {
          const wb = state.whiteboards.get(ui.activeBoardId);
          const titleEl = document.getElementById('wbCanvasTitle');
          if (titleEl && wb?.title && titleEl.textContent !== wb.title) titleEl.textContent = wb.title;
        } else if (state.activeTab === 'whiteboards') {
          renderGallery();
        }
      },
      onAppSuspend: () => {
        cancelStickyVoiceRecord(true);
        if (resetGestureFn) { try { resetGestureFn(); } catch {} }
      },
      onAppResume: (forceReconnect = false) => {
        if (resetGestureFn) { try { resetGestureFn(); } catch {} }
        if (ui.activeBoardId && stageEl && stageEl.isConnected) {
          updateToolButtons();
          updateUndoRedoButtons();
          updateContextHud();
          applyViewportTransform();
          scheduleMinimapDraw();
          boardCollab.session?.reconnectIfStale?.(Boolean(forceReconnect));
        }
      },
      getDebugState: () => ({
        activeBoardId: ui.activeBoardId,
        tool: ui.tool,
        selectedNodeIds: Array.from(ui.selectedNodeIds),
        selectedEdgeId: ui.selectedEdgeId,
        nodeCount: ui.doc.nodes.length,
        edgeCount: ui.doc.edges.length,
        strokeCount: ui.doc.strokes.length,
        strokeIds: ui.doc.strokes.map((s) => s.id),
        undoDepth: ui.undoStack.length,
        redoDepth: ui.redoStack.length,
        vp: { ...ui.vp },
        collabSynced: boardCollab.synced,
        collabObserverCount: boardCollab.unobserveFns.length,
        collabPeerCount: (boardCollab.peers || []).length,
        collabPeers: (boardCollab.peers || []).map((p) => ({ peerId: p.peerId, deviceName: p.deviceName, meta: p.meta })),
        ...(getGestureDebugFn ? getGestureDebugFn() : { activePointerCount: 0, gestureMode: null }),
      }),
      toggleBatchMode, toggleBatchSelect, selectAllBatch, confirmBatchDelete, cleanupConflictCopies,
      executeBatchDelete: () => deleteBoardIdsBatch(Array.from(ui.batchSelectedIds)),
      getConflictCount: () => getConflictCopies().length,
      exportBoardPng, exportBoardSvg,
      isConflictCopyTitle, findOriginalBoardForConflict, computeBoardDiffSummary,
      openConflictDiffModal, resolveConflictKeepOriginal, resolveConflictOverwriteOriginal,
      openSnapshotsModal, createBoardSnapshot, restoreBoardSnapshot, deleteBoardSnapshot,
      resetOnLock: () => {
        cancelStickyVoiceRecord(true);
        stopBoardCollab();
        destroyStageListeners(); stopActiveAudio(); clearTimeout(ui.saveTimer); ui.saveTimer = null;
        hydratedUrlByAsset.clear();
        for (const u of hydratedAudioUrlByAsset.values()) { try { URL.revokeObjectURL(u); } catch {} }
        hydratedAudioUrlByAsset.clear();
        ui.activeBoardId = null; ui.selectedNodeIds.clear(); ui.selectedEdgeId = null;
        ui.batchMode = false; ui.batchSelectedIds.clear();
        ui.undoStack = []; ui.redoStack = []; ui.pendingUndoBefore = null; ui.doc = createEmptyDoc();
        getAppViewEl()?.classList.remove('in-wb-canvas');
      },
    };
  }

  global.RacoonWbFactory = { createController };
})(window);
