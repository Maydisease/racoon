import type {MonacoNamespace} from '../utils/monaco-loader';
import type {MonacoThemeSpec, ThemeManifest} from './theme.manifest';
import {themeRegistry} from './theme.registry';

// Monaco uses one palette per document, including diff editors. Keep the lazy import.
let editorApi: MonacoNamespace['editor'] | undefined;
let darkTheme = 'vs-dark';
const definedThemes = new Set<string>();

function ensureMonacoTheme(spec: MonacoThemeSpec) {
  if (!editorApi || definedThemes.has(spec.name)) return;
  editorApi.defineTheme(spec.name, {
    base: spec.base,
    inherit: spec.inherit,
    rules: spec.rules.map(r => ({...r})),
    colors: {...spec.colors},
  });
  definedThemes.add(spec.name);
}

export function editorTheme(monaco: MonacoNamespace, dark: string): string {
  editorApi = monaco.editor;
  darkTheme = dark;
  const activeId = document.documentElement.dataset['theme'] ?? '';
  const active = themeRegistry.resolve(activeId, true);
  if (active.monaco) {
    ensureMonacoTheme(active.monaco);
    return active.monaco.name;
  }
  return active.scheme === 'light' ? 'vs' : dark;
}

export function updateMonacoTheme(theme: ThemeManifest) {
  if (!editorApi) return;
  if (theme.monaco) {
    ensureMonacoTheme(theme.monaco);
    editorApi.setTheme(theme.monaco.name);
  } else {
    editorApi.setTheme(theme.scheme === 'light' ? 'vs' : darkTheme);
  }
}
