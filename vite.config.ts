import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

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

export default defineConfig({
  // GitHub Pages serves the game from a sub-path, so every URL must be relative.
  base: './',
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  server: { watch: { ignored: ['**/.claude/**', '**/explore/**'] } },
  build: { outDir: 'dist', emptyOutDir: true },
});
