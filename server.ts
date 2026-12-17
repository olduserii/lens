import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPGRADED_DIR = path.resolve(__dirname, 'lens-ios-upgraded');
const PORT = Number(process.env.PORT || 3000);

interface RedirectHop {
  url: string;
  status: number;
  location: string;
  server: string;
  cdn: string;
}

interface ExtractedAsset {
  kind: 'script' | 'stylesheet' | 'iframe' | 'media' | 'manifest' | 'icon' | 'link';
  url: string;
  host: string;
  sameOrigin: boolean;
}

function detectCDN(headers: Headers, urlString: string): string {
  const server = (headers.get('server') || '').toLowerCase();
  const via = (headers.get('via') || '').toLowerCase();
  if (headers.get('cf-ray') || server.includes('cloudflare')) return 'Cloudflare';
  if (headers.get('x-amz-cf-id') || headers.get('x-amz-cf-pop') || via.includes('cloudfront')) return 'AWS CloudFront';
  if (headers.get('x-fastly-request-id') || (headers.get('x-served-by') || '').toLowerCase().includes('cache')) return 'Fastly';
  if (headers.get('x-akamai-transformed') || server.includes('akamai')) return 'Akamai';
  if (headers.get('x-goog-generation') || via.includes('google')) return 'Google Cloud CDN';
  if (server.includes('bunnycdn')) return 'BunnyCDN';
  try {
    const host = new URL(urlString).host.toLowerCase();
    if (host.includes('telesco.pe') || host.includes('telegram.org')) return 'Telegram CDN';
    if (host.includes('cloudfront.net')) return 'AWS CloudFront';
    if (host.includes('jsdelivr.net')) return 'jsDelivr';
    if (host.includes('unpkg.com')) return 'unpkg';
  } catch {
    // ignore
  }
  const rawServer = headers.get('server');
  return rawServer ? `Origin (${rawServer.slice(0, 28)})` : 'Origin Server';
}

function isBlockedPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h === '0.0.0.0' || h === '::1' || h === '[::1]' || h.endsWith('.local')) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^169\.254\./.test(h) || /^192\.168\./.test(h)) {
    return true;
  }
  const match172 = h.match(/^172\.(\d+)\./);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function extractAssets(html: string, baseURL: string): ExtractedAsset[] {
  const assets: ExtractedAsset[] = [];
  const seen = new Set<string>();
  let baseOrigin = '';
  try {
    baseOrigin = new URL(baseURL).origin;
  } catch {
    return assets;
  }

  const pushAsset = (kind: ExtractedAsset['kind'], raw: string) => {
    if (!raw || raw.startsWith('data:') || raw.startsWith('javascript:') || raw.startsWith('#')) return;
    try {
      const resolved = new URL(raw, baseURL);
      if (!/^https?:$/i.test(resolved.protocol)) return;
      const clean = resolved.toString();
      const key = `${kind}:${clean}`;
      if (seen.has(key)) return;
      seen.add(key);
      assets.push({
        kind,
        url: clean,
        host: resolved.host,
        sameOrigin: resolved.origin === baseOrigin,
      });
    } catch {
      // ignore malformed URL
    }
  };

  const patterns: Array<[ExtractedAsset['kind'], RegExp]> = [
    ['script', /<script[^>]+src=["']([^"']+)["']/gi],
    ['stylesheet', /<link[^>]+rel=["'][^"']*stylesheet[^"']*["'][^>]+href=["']([^"']+)["']/gi],
    ['manifest', /<link[^>]+rel=["'][^"']*manifest[^"']*["'][^>]+href=["']([^"']+)["']/gi],
    ['icon', /<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]+href=["']([^"']+)["']/gi],
    ['iframe', /<iframe[^>]+src=["']([^"']+)["']/gi],
    ['media', /<(?:video|audio|source)[^>]+src=["']([^"']+)["']/gi],
  ];

  for (const [kind, regex] of patterns) {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null && assets.length < 120) {
      pushAsset(kind, m[1]);
    }
  }

  return assets;
}

function collectFilesRecursively(dir: string, baseDir: string, out: Array<{ relPath: string; fullPath: string; size: number }>): void {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.DS_Store')) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursively(fullPath, baseDir, out);
    } else if (entry.isFile()) {
      const stat = fs.statSync(fullPath);
      out.push({
        relPath: path.relative(baseDir, fullPath).replaceAll(path.sep, '/'),
        fullPath,
        size: stat.size,
      });
    }
  }
}

const KEY_CODE_PATHS = new Set([
  'Lens/Preferences.swift',
  'Lens/Browser.swift',
  'Lens/Downloads.swift',
  'Lens/GameFiles.swift',
  'Lens/Documents.swift',
  'Lens/LensApp.swift',
  'Lens/MemoryManager.swift',
  'Lens/StreamingZip.swift',
  'Lens/SessionStore.swift',
  'Lens/OriginGraph.swift',
  'Lens/Capture.js',
  'Lens/Tools/SourceTracer.js',
  'Lens/Tools/Traffic.js',
  'Lens/Tools/GameLog.js',
  'Lens.xcodeproj/project.pbxproj',
  'tests/PreferencesTest.swift',
  '.github/workflows/unsigned.yml',
  'scripts/ipa.sh',
]);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/lens/files', (_req, res) => {
    try {
      const all: Array<{ relPath: string; fullPath: string; size: number }> = [];
      collectFilesRecursively(UPGRADED_DIR, UPGRADED_DIR, all);
      const files = all
        .filter((f) => KEY_CODE_PATHS.has(f.relPath))
        .map((f) => ({
          path: f.relPath,
          size: f.size,
          content: fs.readFileSync(f.fullPath, 'utf8'),
        }))
        .sort((a, b) => a.path.localeCompare(b.path));

      res.json({
        totalProjectFiles: all.length,
        files,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to read upgraded files' });
    }
  });

  app.get('/api/lens/download-zip', async (_req, res) => {
    try {
      if (!fs.existsSync(UPGRADED_DIR)) {
        res.status(404).json({ error: 'Upgraded project directory not found' });
        return;
      }
      const zip = new JSZip();
      const all: Array<{ relPath: string; fullPath: string; size: number }> = [];
      collectFilesRecursively(UPGRADED_DIR, UPGRADED_DIR, all);

      for (const file of all) {
        const buffer = fs.readFileSync(file.fullPath);
        zip.file(`lens-ios/${file.relPath}`, buffer);
      }

      const archiveBuffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="lens-ios-v2.3-upgraded.zip"');
      res.setHeader('Content-Length', String(archiveBuffer.length));
      res.send(archiveBuffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'ZIP generation failed' });
    }
  });

  app.post('/api/inspect-url', async (req, res) => {
    const rawInput = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawInput) {
      res.status(400).json({ error: 'Укажите URL для проверки.' });
      return;
    }

    const normalized = /^https?:\/\//i.test(rawInput) ? rawInput : `https://${rawInput}`;
    let currentURL: URL;
    try {
      currentURL = new URL(normalized);
    } catch {
      res.status(400).json({ error: 'Некорректный формат URL.' });
      return;
    }

    if (!['http:', 'https:'].includes(currentURL.protocol) || isBlockedPrivateHost(currentURL.hostname)) {
      res.status(400).json({ error: 'Разрешены только публичные HTTP/HTTPS адреса.' });
      return;
    }

    const redirects: RedirectHop[] = [];
    let finalResponse: Response | null = null;
    let activeUrl = currentURL.toString();

    try {
      for (let hop = 0; hop < 8; hop += 1) {
        const parsedHop = new URL(activeUrl);
        if (isBlockedPrivateHost(parsedHop.hostname)) {
          res.status(400).json({ error: 'Перенаправление на локальный адрес остановлено.' });
          return;
        }
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 9000);
        const resp = await fetch(activeUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          },
        });
        clearTimeout(timeout);

        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get('location') || '';
          redirects.push({
            url: activeUrl,
            status: resp.status,
            location: loc,
            server: resp.headers.get('server') || '',
            cdn: detectCDN(resp.headers, activeUrl),
          });
          if (!loc) {
            finalResponse = resp;
            break;
          }
          activeUrl = new URL(loc, activeUrl).toString();
          continue;
        }
        finalResponse = resp;
        break;
      }

      if (!finalResponse) {
        res.status(502).json({ error: 'Не удалось получить ответ от сервера.' });
        return;
      }

      const contentType = finalResponse.headers.get('content-type') || 'application/octet-stream';
      const contentLength = Number(finalResponse.headers.get('content-length')) || null;
      const cdnProvider = detectCDN(finalResponse.headers, activeUrl);
      const headerEntries: Record<string, string> = {};
      for (const key of [
        'server',
        'content-type',
        'content-length',
        'content-disposition',
        'cache-control',
        'cf-ray',
        'x-cache',
        'x-amz-cf-id',
        'set-cookie',
        'strict-transport-security',
      ]) {
        const val = finalResponse.headers.get(key);
        if (val) headerEntries[key] = key === 'set-cookie' ? `${val.split(',').length} cookie(s) received` : val;
      }

      let title = new URL(activeUrl).host;
      let assets: ExtractedAsset[] = [];
      let isHTML = /html|xml/i.test(contentType);

      if (isHTML) {
        const text = (await finalResponse.text()).slice(0, 450_000);
        const titleMatch = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        if (titleMatch?.[1]) {
          title = titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 120);
        }
        assets = extractAssets(text, activeUrl);
      } else {
        await finalResponse.body?.cancel();
      }

      res.json({
        requestedUrl: currentURL.toString(),
        finalUrl: activeUrl,
        status: finalResponse.status,
        title,
        contentType,
        contentLength,
        cdnProvider,
        headers: headerEntries,
        redirects,
        assets,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? `Ошибка запроса: ${err.message}` : 'Сетевой запрос не выполнен.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lens Workbench listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
