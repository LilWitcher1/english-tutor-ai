import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(__dirname, '..');

const external = [
  'electron',
  'node:sqlite',
  'expo-constants',
  'expo-secure-store',
  'expo-file-system',
  'expo-sqlite',
  'expo-audio',
  'expo-speech',
  'react-native',
];

async function run() {
  await Promise.all([
    build({
      entryPoints: [path.join(desktopRoot, 'electron/main.ts')],
      outfile: path.join(desktopRoot, 'dist-electron/main.cjs'),
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node22',
      external,
      sourcemap: false,
    }),
    build({
      entryPoints: [path.join(desktopRoot, 'electron/preload.ts')],
      outfile: path.join(desktopRoot, 'dist-electron/preload.cjs'),
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node22',
      external: ['electron'],
      sourcemap: false,
    }),
  ]);
  console.log('Built dist-electron/main.cjs & dist-electron/preload.cjs');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
