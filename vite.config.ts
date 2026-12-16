import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/** Files under public/ that the installed app needs offline (splash images are fetched by iOS at install time). */
function publicFiles(dir = 'public'): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== 'splash') out.push(...publicFiles(p));
    } else out.push(relative('public', p).replace(/\\/g, '/'));
  }
  return out;
}

/** Emits sw.js with the exact list of built files, versioned by their content hashes. */
function serviceWorker(): Plugin {
  return {
    name: 'river-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).filter((f) => f !== 'index.html' && !f.endsWith('.map'));
      const files = ['./', ...[...built, ...publicFiles()].sort().map((f) => `./${f}`)];
      const template = readFileSync('scripts/sw-template.js', 'utf8');
      // The version covers the file list, every built file's content and the worker's own code.
      const version = createHash('sha256')
        .update(template)
        .update(files.join('\n'))
        .update(Object.values(bundle).map((b) => ('code' in b ? b.code : String(b.source))).join(''))
        .digest('hex')
        .slice(0, 12);
      const source = template.replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(files, null, 2));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

// Relative base so the build works at https://<user>.github.io/poker/ and locally.
export default defineConfig({
  base: './',
  plugins: [react(), serviceWorker()],
  build: { target: 'es2020', sourcemap: false },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
} as never);
