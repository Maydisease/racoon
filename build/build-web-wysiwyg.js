// Builds the shared CommonMark/GFM AST + Lowlight bundle (md-ast.bundle.js) and the
// TipTap/ProseMirror WYSIWYG + Yjs Collab bundle (wysiwyg-md.bundle.js) for Racoon Cloud Web/PWA.
// Both Reading Preview and WYSIWYG share the exact src/app/share/markdown-ast/md-to-pm.ts parser
// and lowlight instance via window.RacoonMdAst with zero duplicated bytes.
const path = require('path');
const fs = require('fs');
const esbuild = require('esbuild');

const rootDir = path.resolve(__dirname, '..');
const mdAstEntry = path.join(__dirname, 'web-md-ast-entry.ts');
const mdAstOut = path.join(rootDir, 'cloud/web-shell/md-ast.bundle.js');
const wysiwygEntry = path.join(__dirname, 'web-wysiwyg-entry.ts');
const wysiwygOut = path.join(rootDir, 'cloud/web-shell/wysiwyg-md.bundle.js');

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

// Share window.RacoonMdAst (remark-parse + remark-gfm + md-to-pm + lowlight) loaded by /md-ast.bundle.js
// so WYSIWYG never duplicates the Markdown parser or highlight.js grammars.
const shareWindowMdAstPlugin = {
  name: 'share-window-md-ast',
  setup(build) {
    build.onResolve({ filter: /^lowlight$/ }, () => ({
      path: 'lowlight',
      namespace: 'window-lowlight',
    }));
    build.onLoad({ filter: /.*/, namespace: 'window-lowlight' }, () => ({
      contents: 'module.exports = { common: {}, createLowlight: () => window.RacoonMdAst.lowlight };',
      loader: 'js',
    }));
    build.onResolve({ filter: /(^|\/)md-to-pm(\.ts)?$/ }, () => ({
      path: 'md-to-pm',
      namespace: 'window-md-to-pm',
    }));
    build.onLoad({ filter: /.*/, namespace: 'window-md-to-pm' }, () => ({
      contents: 'module.exports = { markdownToPmJson: window.RacoonMdAst.markdownToPmJson, extractTocFromPmJson: window.RacoonMdAst.extractTocFromPmJson };',
      loader: 'js',
    }));
  },
};

async function main() {
  await esbuild.build({
    entryPoints: [mdAstEntry],
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2020', 'safari15'],
    outfile: mdAstOut,
  });
  const astKb = (fs.statSync(mdAstOut).size / 1024).toFixed(1);
  console.log(`[build-web-wysiwyg] built ${mdAstOut} (${astKb} KB)`);

  await esbuild.build({
    entryPoints: [wysiwygEntry],
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2020', 'safari15'],
    outfile: wysiwygOut,
    plugins: [shareWindowYjsPlugin, shareWindowMdAstPlugin],
  });
  const wysKb = (fs.statSync(wysiwygOut).size / 1024).toFixed(1);
  console.log(`[build-web-wysiwyg] built ${wysiwygOut} (${wysKb} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
