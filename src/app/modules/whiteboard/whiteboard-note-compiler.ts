import {db} from '../../share/services/db.service';
import {i18nT} from '../../share/i18n';
import {HashUtil} from '../../share/utils/hash.util';
import {WhiteboardApi} from './whiteboard.api';
import {
  ChecklistNodeData,
  CodeNodeData,
  EmbedNodeData,
  FileNodeData,
  FrameNodeData,
  ImageNodeData,
  LinkNodeData,
  MapNodeData,
  MarkdownNodeData,
  NoteRefNodeData,
  ShapeNodeData,
  StickyNodeData,
  TableNodeData,
  TextNodeData,
  TimelineNodeData,
  WhiteboardNode,
} from './whiteboard.types';

export interface CompiledNoteResult {
  noteId: number;
  noteHash: string;
  title: string;
}

function sortNodesReadingOrder(nodes: WhiteboardNode[]): WhiteboardNode[] {
  return [...nodes].sort((a, b) => {
    // Frames come right before their contained children
    const ay = Math.round(a.y / 140);
    const by = Math.round(b.y / 140);
    if (ay !== by) return ay - by;
    return a.x - b.x;
  });
}

function inferTitle(nodes: WhiteboardNode[], fallback: string): string {
  const frame = nodes.find((n) => n.type === 'frame' && (n.data as FrameNodeData)?.title?.trim());
  if (frame) return (frame.data as FrameNodeData).title.trim();

  for (const n of nodes) {
    const d = n.data as any;
    const candidate =
      d?.title?.trim() ||
      (typeof d?.text === 'string'
        ? d.text
            .split(/\r?\n/)
            .map((s: string) => s.trim())
            .find((s: string) => !!s)
        : '');
    if (candidate) {
      return candidate.length > 28 ? `${candidate.slice(0, 28)}…` : candidate;
    }
  }
  return fallback || i18nT('whiteboard.boardDefaultName');
}

export async function compileNodesToRacoonNote(
  nodes: WhiteboardNode[],
  fallbackTitle: string,
  api: WhiteboardApi,
): Promise<CompiledNoteResult> {
  const ordered = sortNodesReadingOrder(nodes);
  const title = inferTitle(ordered, fallbackTitle);
  const sections: string[] = [];

  for (const n of ordered) {
    switch (n.type) {
      case 'frame': {
        const d = n.data as FrameNodeData;
        const t = d?.title?.trim();
        if (t) sections.push(`## ${t}`);
        break;
      }
      case 'sticky': {
        const d = n.data as StickyNodeData;
        const text = (d?.text || '').trim();
        const parts: string[] = [];
        if (text) parts.push(text);
        if (Array.isArray(d?.voiceClips) && d.voiceClips.length > 0) {
          parts.push(i18nT('whiteboard.compile.voiceClips', {count: d.voiceClips.length}));
        }
        if (Array.isArray(d?.attachments) && d.attachments.length > 0) {
          for (const att of d.attachments) {
            if (!att?.assetId) continue;
            try {
              const ocr = (await api.ocrAsset(att.assetId)).trim();
              if (ocr) {
                parts.push(
                  i18nT('whiteboard.compile.attachmentOcr', {
                    name: att.name || i18nT('whiteboard.compile.attachmentFallback'),
                    text: ocr.replace(/\n/g, '\n> '),
                  }),
                );
              }
            } catch {
              // ignore OCR failure for attachments
            }
          }
        }
        if (parts.length) sections.push(parts.join('\n\n'));
        break;
      }
      case 'text': {
        const d = n.data as TextNodeData;
        const t = (d?.text || '').trim();
        if (t) sections.push(d.fontWeight === 'bold' && d.fontSize >= 22 ? `### ${t}` : t);
        break;
      }
      case 'shape': {
        const d = n.data as ShapeNodeData;
        const t = (d?.text || '').trim();
        if (t) sections.push(`- ${t}`);
        break;
      }
      case 'markdown': {
        const d = n.data as MarkdownNodeData;
        const t = (d?.title || '').trim();
        const body = (d?.markdown || '').trim();
        if (t && body) sections.push(`### ${t}\n\n${body}`);
        else if (body) sections.push(body);
        else if (t) sections.push(`### ${t}`);
        break;
      }
      case 'checklist': {
        const d = n.data as ChecklistNodeData;
        const lines: string[] = [];
        if (d?.title?.trim()) lines.push(`### ${d.title.trim()}`);
        for (const it of d?.items || []) {
          if (it?.text?.trim()) {
            lines.push(`- [${it.done ? 'x' : ' '}] ${it.text.trim()}`);
          }
        }
        if (lines.length) sections.push(lines.join('\n'));
        break;
      }
      case 'code': {
        const d = n.data as CodeNodeData;
        const lang = (d?.language || '').trim();
        const code = (d?.code || '').trimEnd();
        const head = d?.title?.trim() ? `### ${d.title.trim()}\n\n` : '';
        if (code) sections.push(`${head}\`\`\`${lang}\n${code}\n\`\`\``);
        break;
      }
      case 'link': {
        const d = n.data as LinkNodeData;
        const url = (d?.url || '').trim();
        const label = (d?.title || url).trim();
        const note = (d?.note || '').trim();
        if (url) {
          sections.push(note ? `- [${label}](${url}) — ${note}` : `- [${label}](${url})`);
        }
        break;
      }
      case 'file': {
        const d = n.data as FileNodeData;
        const name = (d?.name || i18nT('whiteboard.widgetType.file')).trim();
        const path = (d?.path || '').trim();
        const note = (d?.note || '').trim();
        const detail = [path ? `\`${path}\`` : '', note].filter(Boolean).join(' — ');
        sections.push(detail ? `- 📎 **${name}** (${detail})` : `- 📎 **${name}**`);
        break;
      }
      case 'map': {
        const d = n.data as MapNodeData;
        const lines: string[] = [];
        lines.push(`### 🗺️ ${(d?.title || i18nT('whiteboard.widgetType.map')).trim()}`);
        if (Array.isArray(d?.center) && d.center.length === 2) {
          lines.push(
            i18nT('whiteboard.compile.mapCenter', {
              lng: d.center[0].toFixed(5),
              lat: d.center[1].toFixed(5),
              zoom: Math.round((d.zoom || 12) * 10) / 10,
            }),
          );
        }
        for (const mk of d?.markers || []) {
          const note = mk.note?.trim() ? ` — ${mk.note.trim()}` : '';
          lines.push(
            i18nT('whiteboard.compile.mapMarker', {
              title: mk.title || i18nT('whiteboard.map.toolMarker'),
              lng: mk.lng.toFixed(5),
              lat: mk.lat.toFixed(5),
              note,
            }),
          );
        }
        for (const pt of d?.paths || []) {
          const kindLabel = pt.kind === 'polygon' ? i18nT('whiteboard.map.area') : i18nT('whiteboard.map.route');
          lines.push(
            i18nT('whiteboard.compile.mapPath', {
              kind: kindLabel,
              title: pt.title || kindLabel,
              count: pt.points?.length || 0,
            }),
          );
        }
        sections.push(lines.join('\n'));
        break;
      }
      case 'table': {
        const d = n.data as TableNodeData;
        const cols = Array.isArray(d?.columns) ? d.columns : [];
        const rows = Array.isArray(d?.rows) ? d.rows : [];
        if (cols.length) {
          const lines: string[] = [];
          if (d?.title?.trim()) lines.push(`### ${d.title.trim()}`);
          const esc = (s: string) => String(s || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
          lines.push(`| ${cols.map((c) => esc(c.name || '')).join(' | ')} |`);
          lines.push(`| ${cols.map(() => '---').join(' | ')} |`);
          for (const r of rows) {
            const cells = cols.map((c) => {
              const raw = r.cells?.[c.id] || '';
              if (c.type === 'check') return raw === '1' || raw === 'true' ? '✓' : '';
              return esc(raw);
            });
            lines.push(`| ${cells.join(' | ')} |`);
          }
          sections.push(lines.join('\n'));
        }
        break;
      }
      case 'timeline': {
        const d = n.data as TimelineNodeData;
        const items = Array.isArray(d?.items) ? d.items : [];
        if (items.length || d?.title?.trim()) {
          const lines: string[] = [];
          if (d?.title?.trim()) lines.push(`### ${d.title.trim()}`);
          for (const it of items) {
            const mark = it.status === 'done' ? 'x' : ' ';
            const date = it.date?.trim() ? `**${it.date.trim()}** ` : '';
            const detail = it.detail?.trim() ? ` — ${it.detail.trim()}` : '';
            lines.push(`- [${mark}] ${date}${it.title || i18nT('whiteboard.untitledNode')}${detail}`);
          }
          sections.push(lines.join('\n'));
        }
        break;
      }
      case 'embed': {
        const d = n.data as EmbedNodeData;
        const url = (d?.url || '').trim();
        if (url) {
          const full = /^https?:\/\//i.test(url) ? url : `https://${url}`;
          sections.push(`- 🌐 [${(d?.title || url).trim()}](${full})`);
        }
        break;
      }
      case 'note_ref': {
        const d = n.data as NoteRefNodeData;
        const t = (d?.title || '').trim();
        const ex = (d?.excerpt || '').trim();
        if (t || ex) {
          sections.push(
            i18nT('whiteboard.compile.noteRef', {
              title: t || i18nT('whiteboard.untitledNote'),
              excerpt: ex ? `\n> ${ex}` : '',
            }),
          );
        }
        break;
      }
      case 'image': {
        const d = n.data as ImageNodeData;
        if (d?.assetId) {
          try {
            const ocr = (await api.ocrAsset(d.assetId)).trim();
            if (ocr) {
              sections.push(
                i18nT('whiteboard.compile.imageOcr', {
                  name: d.name || i18nT('whiteboard.widgetType.image'),
                  text: ocr.replace(/\n/g, '\n> '),
                }),
              );
            } else {
              sections.push(
                i18nT('whiteboard.compile.imagePlaceholder', {
                  name: d.name || i18nT('whiteboard.compile.imageFallback'),
                }),
              );
            }
          } catch {
            sections.push(
              i18nT('whiteboard.compile.imagePlaceholder', {
                name: d.name || i18nT('whiteboard.compile.imageFallback'),
              }),
            );
          }
        }
        break;
      }
    }
  }

  const content = sections.length
    ? sections.join('\n\n')
    : i18nT('whiteboard.compile.emptyBoardNote', {title: fallbackTitle || i18nT('whiteboard.untitled')});

  await db.ready();
  const now = Date.now();
  const hash = HashUtil.create();

  const created = await new Promise<CompiledNoteResult>((resolve, reject) => {
    try {
      db.add(
        'note',
        {
          title,
          content,
          createDate: now,
          updateDate: now,
          contentHash: '',
          hash,
        },
        (res) => {
          resolve({
            noteId: Number(res.id || 0),
            noteHash: res.hash || hash,
            title,
          });
        },
      );
    } catch (err) {
      reject(err);
    }
  });

  return created;
}
