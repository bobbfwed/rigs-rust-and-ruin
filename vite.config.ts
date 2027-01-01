import { defineConfig, type Plugin } from 'vite';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { precacheEntries, totalBytes } from './src/app/precache';

// Version label the game shows and compares when a player joins: "<package.json version>+<git SHA>".
// Two browsers may only play together on the same build, because each one runs the simulation itself.
function appVersion(): string {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
  try {
    const sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    return sha ? `${pkg.version}+${sha}` : 'dev';
  } catch {
    return 'dev';
  }
}

const APP_VERSION = appVersion();

function listFiles(dir: string, root = dir): { path: string; bytes: Uint8Array }[] {
  const out: { path: string; bytes: Uint8Array }[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p, root));
    else out.push({ path: relative(root, p), bytes: readFileSync(p) });
  }
  return out;
}

/**
 * Fills the placeholders in the copied public/sw.js: the app version (so every deploy changes the
 * worker and triggers the "Update ready" notice) and the list of every built file to store for
 * offline play, each with a content revision (see src/app/precache.ts).
 */
function serviceWorkerManifest(): Plugin {
  let outDir = 'dist';
  return {
    name: 'rrr-service-worker-manifest',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    writeBundle() {
      const swPath = join(outDir, 'sw.js');
      if (!existsSync(swPath)) return;
      // Every file in the build folder (the public folder is copied there before this runs).
      const entries = precacheEntries(listFiles(outDir));
      const files = entries.map((e) => [e.url, e.rev]);
      // eslint-disable-next-line no-console
      console.log(`service worker: ${entries.length} files, ${(totalBytes(entries) / 1024 / 1024).toFixed(2)} MB stored for offline play`);
      const versionToken = "'__APP_VERSION__'";
      const listToken = '/* __PRECACHE_LIST__ */ []';
      const source = readFileSync(swPath, 'utf8');
      if (!source.includes(versionToken) || !source.includes(listToken)) throw new Error('public/sw.js: build placeholders not found');
      writeFileSync(swPath, source.replace(versionToken, JSON.stringify(APP_VERSION)).replace(listToken, JSON.stringify(files)));
    },
  };
}

// Windows spells the drive 'c:' in some shells (VS Code) and 'C:' in others. A mix of the two breaks the
// build of a page with styles of its own, so the folder is always written with a capital letter.
const ROOT = fileURLToPath(new URL('.', import.meta.url)).replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const page = (name: string): string => resolve(ROOT, name);

export default defineConfig({
  root: ROOT,
  // GitHub Pages serves the game from a sub-path, so every URL must be relative.
  base: './',
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  plugins: [serviceWorkerManifest()],
  server: { watch: { ignored: ['**/.claude/**', '**/explore/**'] } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: page('index.html'),
        netCheck: page('net-check.html'),
        numbers: page('numbers.html'),
        // The simulation's test page, once it exists.
        ...(existsSync(page('sandbox.html')) ? { sandbox: page('sandbox.html') } : {}),
      },
    },
  },
});
