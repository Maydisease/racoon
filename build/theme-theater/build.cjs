// node build/theme-theater/build.cjs [output directory]
// The player and painters work from file://, with no server, fetches or MP4s.
// If masters or concept boards exist, include stills in the index and reference
// dialog. Neither is passed to the scene renderer.
const path = require('node:path');
const fs = require('node:fs');
const {spawnSync} = require('node:child_process');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '../..');
const dist = path.resolve(process.argv[2] || path.join(root, 'src-tauri/target/release/bundle/anime-feature'));
fs.mkdirSync(dist, {recursive: true});

const samples = {
  eclipse: [3, 60, 101, 155, 193, 250, 300, 330, 390, 445, 491, 545, 566],
  eva: [7, 56, 108, 150, 207, 254, 303, 341, 384, 444, 484, 530, 569],
};

function compile(entry, globalName) {
  return esbuild.buildSync({
    entryPoints: [entry], format: 'iife', bundle: true, write: false, target: 'es2022',
    minify: true, globalName, legalComments: 'none', define: {'import.meta.url': 'location.href'},
  }).outputFiles[0].text;
}

function film(id) {
  const base = path.join(root, 'src/app/share/theme/skins', id);
  const worker = kind => JSON.stringify(compile(path.join(base, kind + '.worker.ts')));
  return `function() {
    function Worker(script) {
      const feature = script.pathname.endsWith('/feature.worker');
      return createWorker('${id}/' + (feature ? 'feature' : 'scene'), feature ? ${worker('feature')} : ${worker('scene')});
    }
    ${compile(path.join(base, 'film.ts'), 'art')}
    return art.film;
  }`;
}

function stills(id) {
  const board = path.join(dist, 'concepts', id + '.png');
  const file = path.join(dist, id + '.mp4');
  const result = {board: fs.existsSync(board) ? 'data:image/png;base64,' + fs.readFileSync(board, 'base64') : ''};
  if (!fs.existsSync(file)) return result;
  result.index = [];
  for (const time of samples[id]) {
    const {status, stdout} = spawnSync('ffmpeg', [
      '-nostdin', '-loglevel', 'error', '-ss', String(time), '-i', file, '-an',
      '-frames:v', '1', '-vf', 'scale=384:240:flags=lanczos', '-q:v', '3', '-f', 'mjpeg', '-',
    ]);
    if (status !== 0 || !stdout.length) {
      delete result.index;
      break;
    }
    result.index.push('data:image/jpeg;base64,' + stdout.toString('base64'));
  }
  return result;
}

const films = Object.keys(samples);
const boot = fs.readFileSync(path.join(__dirname, 'player.js'), 'utf8')
  .replace('/* films */', () => films.map(id => id + ':' + film(id)).join(',\n'))
  .replace('/* stills */', () => films.map(id => id + ':' + JSON.stringify(stills(id))).join(',\n'));
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
  .replace('/* player */', () => boot.replace(/<\/script/gi, '<\\/script'));
const output = path.join(dist, 'preview.html');
fs.writeFileSync(output, html);
console.log(output, Buffer.byteLength(html), 'bytes');
