// Builds the self-hosted TipTap/ProseMirror WYSIWYG + Yjs Collab bundle for Racoon Cloud Web/PWA,
// reusing the exact src/app/share/markdown-ast AST & incremental CRDT collab engine from Racoon Desktop.
const path = require('path');
const fs = require('fs');
const esbuild = require('esbuild');

const rootDir = path.resolve(__dirname, '..');
const entryFile = path.join(__dirname, 'web-wysiwyg-entry.ts');
const outFile = path.join(rootDir, 'cloud/web-shell/wysiwyg-md.bundle.js');

// Share the single window.Y runtime loaded by /yjs.bundle.js to avoid duplicate Yjs imports.
const shareWindowYjsPlugin = {
  name: 'share-window-yjs',
  setup(build) {
    build.onResolve({ filter: /^yjs$/ }, () => ({
      path: 'yjs',
      namespace: 'window-yjs',
    }));
    build.onLoad({ filter: /.*/, namespace: 'window-yjs' }, () => ({
      contents: 'module.exports = window.Y;',
      loader: 'js',
    }));
  },
};

esbuild.build({
  entryPoints: [entryFile],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020', 'safari15'],
  outfile: outFile,
  plugins: [shareWindowYjsPlugin],
}).then(() => {
  const kb = (fs.statSync(outFile).size / 1024).toFixed(1);
  console.log(`[build-web-wysiwyg] built ${outFile} (${kb} KB)`);
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
