import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AssetPack } from '@assetpack/core';
import { defineConfig, type Plugin, type ResolvedConfig } from 'vite';
import { createAssetPackConfig } from './assetpack.config.mjs';
import { compactAtlasPlugin } from './atlas-transport.mjs';

const SKIP_ASSETPACK_ENV = 'SKIP_ASSETPACK';
const CONFIG_DIR = path.dirname(fileURLToPath(import.meta.url));

function shouldSkipAssetPack(): boolean {
  return process.env[SKIP_ASSETPACK_ENV] === '1';
}

function assetPackVitePlugin(): Plugin {
  let mode: ResolvedConfig['command'] = 'serve';
  let watcher: AssetPack | null = null;

  return {
    name: 'smash-assetpack-pipeline',
    configResolved(config) {
      mode = config.command;
    },
    async buildStart() {
      if (shouldSkipAssetPack()) {
        console.info(`[assetpack] skipped via ${SKIP_ASSETPACK_ENV}=1`);
        return;
      }

      const outputDir = path.resolve(CONFIG_DIR, 'public', 'assets');
      const config = createAssetPackConfig(outputDir);

      if (mode === 'serve') {
        if (watcher !== null) {
          return;
        }
        watcher = new AssetPack(config);
        await watcher.watch();
        return;
      }

      await new AssetPack(config).run();
    },
    async buildEnd() {
      if (watcher !== null) {
        await watcher.stop();
        watcher = null;
      }
    },
  };
}

// The loader's file list names every file from the site root, so it has to follow the game into a folder.
function basedManifestPlugin(): Plugin {
  let base = '/';
  return {
    name: 'smash-based-asset-manifest',
    apply: 'build',
    configResolved(config) { base = config.base; },
    async writeBundle({ dir }) {
      if (base === '/' || !dir) return;
      const file = path.join(dir, 'assets', 'manifest.json');
      await writeFile(file, (await readFile(file, 'utf8')).replaceAll('"/assets/', `"${base}assets/`));
    },
  };
}

export default defineConfig({
  // Where the game sits on its site, such as /hands/. Needs a slash at both ends.
  base: process.env.SMASH_BASE ?? '/',
  envDir: process.env.SMASH_ENV_DIR,
  publicDir: process.env.SMASH_PUBLIC_DIR,
  plugins: [assetPackVitePlugin(), compactAtlasPlugin(), basedManifestPlugin()],
  server: {
    port: 5173,
    proxy: {
      '/socket.io': {
        target: 'http://localhost:3001',
        ws: true,
      },
    },
  },
  build: {
    target: 'esnext',
    outDir: process.env.SMASH_BUILD_OUT_DIR,
  },
});

