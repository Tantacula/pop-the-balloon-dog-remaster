// The site contains the browser runtime and level editor only. Keep the
// manifest independent of the working directory and of untracked files.
import {copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Script} from 'node:vm';

const script = fileURLToPath(import.meta.url);
const root = dirname(script);
const range = (first, last) => Array.from({length: last - first + 1}, (_, i) => first + i);
export const webFiles = [
  'index.html', 'pop.css', 'pop.js', 'gameData.js', 'music.js', 'meshes.js',
  'poses.js', 'scene.js', 'sound.js', 'puzzle.js', 'controls.js', 'level-file.js', 'Jester.ttf',
  'editor.html', 'editor.css', 'editor-text.js', 'editor.js', 'ui/palette.png',
  ...[68, ...range(401, 410), ...range(503, 505), ...range(514, 519)].map(n => 'ui/' + n + '.png')
];

export function build() {
  const source = join(root, 'HTML'), target = join(root, 'dist');
  for (const dir of [source, join(source, 'ui')]) {
    if (!lstatSync(dir).isDirectory()) throw Error('Expected directory ' + dir);
  }
  for (const name of webFiles) {
    const file = join(source, name), stat = lstatSync(file);
    if (!stat.isFile() || !stat.size) throw Error('Invalid asset ' + name);
    if (!readdirSync(dirname(file)).includes(name.split('/').at(-1))) throw Error('Incorrect case for ' + name);
    if (name.endsWith('.js')) new Script(readFileSync(file, 'utf8'), {filename: name});
    if (/\.(html|css)$/.test(name)) {
      const text = readFileSync(file, 'utf8');
      for (const [, ref] of text.matchAll(/(?:\b(?:src|href)=["']|url\(["']?)([^"')?#\s]+)/gi)) {
        if (!webFiles.includes(ref)) throw Error('Missing local asset ' + ref + ' in ' + name);
      }
    }
  }
  // Fail closed on stray content instead of deleting it or deploying it.
  for (const sub of ['', 'ui']) {
    const dir = join(target, sub);
    if (!existsSync(dir)) continue;
    if (!lstatSync(dir).isDirectory()) throw Error('Expected directory ' + dir);
    for (const entry of readdirSync(dir, {withFileTypes: true})) {
      if (!sub && entry.name === 'ui' && entry.isDirectory()) continue;
      const name = sub ? sub + '/' + entry.name : entry.name;
      if (!entry.isFile() || !(webFiles.includes(name) || name === '.nojekyll')) {
        throw Error('Unexpected output in dist/' + name);
      }
    }
  }
  mkdirSync(join(target, 'ui'), {recursive: true});
  for (const name of webFiles) copyFileSync(join(source, name), join(target, name));
  writeFileSync(join(target, '.nojekyll'), '');
  console.log('Built ' + webFiles.length + ' web files in dist/');
}
if (process.argv[1] && resolve(process.argv[1]) === script) build();
