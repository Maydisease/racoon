import type {MonacoNamespace} from '../utils/monaco-loader';

// Monaco uses one palette per document, including diff editors. Keep the lazy import.
let editorApi: MonacoNamespace['editor'] | undefined;
let darkTheme = 'vs-dark';

export function editorTheme(monaco: MonacoNamespace, dark: string): string {
  if (!editorApi) {
    editorApi = monaco.editor;
    editorApi.defineTheme('racoon-snow', {
      base: 'vs', inherit: true,
      rules: [
        {token: 'string', foreground: '925033'},
        {token: 'string.key.json', foreground: '246550'},
        {token: 'keyword', foreground: '345F87'},
        {token: 'number', foreground: '345F87'},
      ],
      colors: {
        'editor.background': '#FBFDFC',
        'editor.foreground': '#202E2A',
        'editorGutter.background': '#FBFDFC',
        'editor.lineHighlightBackground': '#F1F4ED',
        'editor.lineHighlightBorder': '#00000000',
        'editorLineNumber.foreground': '#69776C',
        'editor.selectionBackground': '#C7DECF',
        'editorCursor.foreground': '#306853',
        'scrollbar.shadow': '#00000000',
      },
    });
  }
  darkTheme = dark;
  return document.documentElement.dataset['scheme'] === 'light' ? 'racoon-snow' : dark;
}

export function updateMonacoTheme(light: boolean) {
  editorApi?.setTheme(light ? 'racoon-snow' : darkTheme);
}
