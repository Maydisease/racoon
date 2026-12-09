// Builds the self-hosted, Markdown-only Monaco Editor bundle for Racoon Cloud Web/PWA
// matching the exact monaco-editor version (0.52.0) and theme/metrics used by Racoon Desktop.
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const rootDir = path.resolve(__dirname, '..');
const outFile = path.join(rootDir, 'cloud/web-shell/monaco-md.bundle.js');

// Patch Monaco 0.52.0 BrowserClipboardService.installWebKitWriteTextWorkaround:
// On every body click under Safari/iOS WebKit UA (incl. Chrome DevTools iPhone mode),
// cancelling the previous DeferredPromise rejects with CancellationError ("Canceled"),
// which Monaco's catch handler failed to filter and spammed `ERR Canceled: Canceled`.
const patchWebKitClipboardPlugin = {
  name: 'patch-webkit-clipboard-canceled',
  setup(build) {
    build.onLoad({ filter: /vs\/platform\/clipboard\/browser\/clipboardService\.js$/ }, (args) => {
      let src = fs.readFileSync(args.path, 'utf8');
      const target = `if (!(err instanceof Error) || err.name !== 'NotAllowedError' || !currentWritePromise.isRejected) {\n                    this.logService.error(err);\n                }`;
      const replacement = `if (currentWritePromise.isRejected || (err instanceof Error && (err.name === 'NotAllowedError' || err.name === 'Canceled'))) {\n                    return;\n                }\n                this.logService.error(err);`;
      if (!src.includes(target)) {
        throw new Error('[build-web-monaco] Expected clipboardService.js catch block not found');
      }
      src = src.replace(target, replacement);
      return { contents: src, loader: 'js' };
    });
  },
};

esbuild.build({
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
  plugins: [patchWebKitClipboardPlugin],
  loader: { '.ttf': 'empty' },
  outfile: outFile,
}).then(() => {
  console.log('[build-web-monaco] built', outFile);
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
