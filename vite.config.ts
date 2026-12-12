import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';
import {nodePolyfills} from 'vite-plugin-node-polyfills';
import {
  buildA2aAgentCard,
  buildAgentsJson,
  buildMcpServerCard,
  buildOpenApiSpec,
} from './src/lib/aiDiscovery';
import {resolveIndexNowKey} from './src/lib/indexNow';
import {
  DEFAULT_CANONICAL_ORIGIN,
  buildCategoriesSitemapXml,
  buildDocsSitemapXml,
  buildFeedXml,
  buildInsightsSitemapXml,
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildPagesSitemapXml,
  buildRobotsTxt,
  buildSecurityTxt,
  buildSitemapIndexXml,
} from './src/lib/seoEngine';

const projectRoot = typeof import.meta.dirname !== 'undefined'
  ? import.meta.dirname
  : path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      nodePolyfills({
        include: ['buffer', 'process', 'events'],
        globals: {
          Buffer: true,
          process: true,
        },
      }),
      // Copies src/assets into dist/ and pre-emits static crawler/AI discovery
      // fallback artifacts so sitemaps, feeds, and manifests never fail on cold edge paths.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(projectRoot, 'dist');
          const srcAssets = path.resolve(projectRoot, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          if (fs.existsSync(distDir)) {
            const origin = process.env.SITE_ORIGIN || DEFAULT_CANONICAL_ORIGIN;
            const indexNowKey = resolveIndexNowKey(process.env.INDEXNOW_KEY);
            const staticDiscoveryFiles: Record<string, string> = {
              'robots.txt': buildRobotsTxt(origin),
              'sitemap.xml': buildSitemapIndexXml(origin, {
                hasListings: false,
                hasCreators: false,
                hasImages: false,
                hasInsights: true,
              }),
              'sitemap-pages.xml': buildPagesSitemapXml(origin),
              'sitemap-categories.xml': buildCategoriesSitemapXml(origin),
              'sitemap-docs.xml': buildDocsSitemapXml(origin),
              'sitemap-insights.xml': buildInsightsSitemapXml(origin),
              'feed.xml': buildFeedXml(origin, [], []),
              'llms.txt': buildLlmsTxt(origin),
              'llms-full.txt': buildLlmsFullTxt(origin),
              [`${indexNowKey}.txt`]: `${indexNowKey}\n`,
              '.well-known/security.txt': buildSecurityTxt(origin),
              '.well-known/mcp.json': JSON.stringify(buildMcpServerCard(origin), null, 2),
              '.well-known/agent-card.json': JSON.stringify(buildA2aAgentCard(origin), null, 2),
              'agents.json': JSON.stringify(buildAgentsJson(origin), null, 2),
              'openapi.json': JSON.stringify(buildOpenApiSpec(origin), null, 2),
            };
            for (const [relPath, contents] of Object.entries(staticDiscoveryFiles)) {
              const targetFile = path.resolve(distDir, relPath);
              fs.mkdirSync(path.dirname(targetFile), {recursive: true});
              fs.writeFileSync(targetFile, contents, 'utf8');
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(projectRoot, '.'),
        'cross-fetch': path.resolve(projectRoot, 'src/lib/crossFetchShim.ts'),
        'cross-fetch/polyfill': path.resolve(projectRoot, 'src/lib/crossFetchShim.ts'),
        'cross-fetch/dist/browser-ponyfill.js': path.resolve(projectRoot, 'src/lib/crossFetchShim.ts'),
        'whatwg-fetch': path.resolve(projectRoot, 'src/lib/crossFetchShim.ts'),
        'isomorphic-fetch': path.resolve(projectRoot, 'src/lib/crossFetchShim.ts'),
      },
    },
    optimizeDeps: {
      rolldownOptions: {
        plugins: [
          {
            name: 'native-fetch-shim',
            resolveId(source: string) {
              if (
                source === 'cross-fetch' ||
                source.startsWith('cross-fetch/') ||
                source === 'whatwg-fetch' ||
                source === 'isomorphic-fetch' ||
                source.endsWith('cross-fetch/dist/browser-ponyfill.js')
              ) {
                return path.resolve(projectRoot, 'src/lib/crossFetchShim.ts');
              }
              return null;
            },
          },
        ],
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
