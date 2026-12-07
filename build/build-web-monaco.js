// Builds the self-hosted, Markdown-only Monaco Editor bundle for Racoon Cloud Web/PWA
// matching the exact monaco-editor version (0.52.0) and theme/metrics used by Racoon Desktop.
const path = require('path');
const esbuild = require('esbuild');

const rootDir = path.resolve(__dirname, '..');
const outFile = path.join(rootDir, 'cloud/web-shell/monaco-md.bundle.js');

esbuild.buildSync({
  stdin: {
    contents: `
      import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
      import "monaco-editor/esm/vs/editor/edcore.main";
      import "monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution";
      import { MenuRegistry } from "monaco-editor/esm/vs/platform/actions/common/actions";
      try {
        MenuRegistry && MenuRegistry._menuItems && MenuRegistry._menuItems.clear && MenuRegistry._menuItems.clear();
      } catch {}
      window.monaco = monaco;
    `,
    resolveDir: rootDir,
    loader: 'js',
  },
  bundle: true,
  minify: true,
  format: 'iife',
  loader: { '.ttf': 'empty' },
  outfile: outFile,
});

console.log('[build-web-monaco] built', outFile);
