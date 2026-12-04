import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const APK_DIR = path.join(REPO_ROOT, 'dist-apk');
const BASE_PORT = parsePort(process.env.APK_PORT || parsePortArg(process.argv.slice(2))) ?? 8088;
const MAX_PORT = 8098;
const MAX_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB

const EXCLUDED_EXACT_NAMES = new Set(['desktop.ini', 'thumbs.db']);
const EXCLUDED_EXTENSIONS = new Set(['.tmp', '.bat', '.cmd', '.ps1', '.lnk']);

const MIME_TYPES = {
  '.apk': 'application/vnd.android.package-archive',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.exe': 'application/vnd.microsoft.portable-executable',
  '.msi': 'application/x-msi',
};

function parsePort(value) {
  if (!value) return null;
  const num = Number.parseInt(String(value), 10);
  return Number.isFinite(num) && num >= 1 && num <= 65535 ? num : null;
}

function parsePortArg(args) {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg.startsWith('--port=')) return arg.slice('--port='.length);
    if (arg === '--port' && i + 1 < args.length) return args[i + 1];
  }
  return null;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isLocalhostRequest(req) {
  const addr = req.socket?.remoteAddress ?? '';
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function isPrivateLanRequest(req) {
  if (isLocalhostRequest(req)) return true;
  const raw = req.socket?.remoteAddress ?? '';
  const addr = raw.startsWith('::ffff:') ? raw.slice(7) : raw;
  if (addr.startsWith('192.168.') || addr.startsWith('10.')) return true;
  const parts = addr.split('.');
  if (parts.length === 4 && parts[0] === '172') {
    const second = Number.parseInt(parts[1], 10);
    if (second >= 16 && second <= 31) return true;
  }
  const lower = raw.toLowerCase();
  return lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd');
}

function isSharedFile(name) {
  if (!name || name.startsWith('.')) return false;
  const lower = name.toLowerCase();
  if (EXCLUDED_EXACT_NAMES.has(lower)) return false;
  const ext = path.extname(lower);
  if (EXCLUDED_EXTENSIONS.has(ext)) return false;
  return true;
}

function getMimeType(name) {
  const ext = path.extname(name).toLowerCase();
  return MIME_TYPES[ext] ?? 'application/octet-stream';
}

function formatSizeLabel(sizeBytes) {
  if (sizeBytes < 1024 * 1024) {
    return `${Math.max(0.1, sizeBytes / 1024).toFixed(1)} KB`;
  }
  return `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`;
}

function scoreInterface(name, address) {
  const lower = name.toLowerCase();
  const isVirtual =
    address.startsWith('192.168.56.') ||
    lower.includes('vethernet') ||
    lower.includes('virtualbox') ||
    lower.includes('vbox') ||
    lower.includes('wsl') ||
    lower.includes('docker') ||
    lower.includes('hyper-v') ||
    lower.includes('vmware') ||
    lower.includes('loopback');

  if (isVirtual) return 100;
  if (lower.includes('wi-fi') || lower.includes('wifi') || lower.includes('wlan')) return 0;
  if (lower.includes('ethernet')) return 10;
  return 25;
}

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const found = [];
  for (const [name, entries] of Object.entries(nets)) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        found.push({
          name,
          address: entry.address,
          score: scoreInterface(name, entry.address),
        });
      }
    }
  }
  found.sort((a, b) => a.score - a.score || a.address.localeCompare(b.address));
  return found;
}

function listSharedFiles() {
  fs.mkdirSync(APK_DIR, { recursive: true });
  const entries = fs.readdirSync(APK_DIR, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!isSharedFile(entry.name)) continue;
    const fullPath = path.join(APK_DIR, entry.name);
    const stat = fs.statSync(fullPath);
    const extRaw = path.extname(entry.name).replace(/^\./, '').toUpperCase();
    const isApk = entry.name.toLowerCase().endsWith('.apk');
    files.push({
      name: entry.name,
      ext: extRaw || 'FILE',
      sizeBytes: stat.size,
      sizeMb: Number((stat.size / (1024 * 1024)).toFixed(2)),
      updatedAt: stat.mtime.toISOString(),
      mtimeMs: stat.mtimeMs,
      isApk,
      downloadUrl: `/download/${encodeURIComponent(entry.name)}`,
    });
  }

  files.sort((a, b) => b.mtimeMs - a.mtimeMs || a.name.localeCompare(b.name));
  return files.map(({ mtimeMs: _mtimeMs, ...rest }) => rest);
}

function listApkFiles() {
  return listSharedFiles().filter((f) => f.isApk);
}

function resolveSafeFilePath(rawName) {
  let decoded;
  try {
    decoded = decodeURIComponent(rawName);
  } catch {
    return null;
  }

  if (
    !decoded ||
    decoded.includes('/') ||
    decoded.includes('\\') ||
    path.basename(decoded) !== decoded ||
    !isSharedFile(decoded)
  ) {
    return null;
  }

  const resolved = path.resolve(APK_DIR, decoded);
  const rootWithSep = APK_DIR.endsWith(path.sep) ? APK_DIR : APK_DIR + path.sep;
  if (!resolved.startsWith(rootWithSep)) {
    return null;
  }
  return { filePath: resolved, safeName: decoded };
}

function sanitizeUploadFilename(rawName) {
  const base = path.basename(String(rawName || '').trim());
  const cleaned = base.replace(/[^a-zA-Z0-9._ -]/g, '_').trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return `archivo-${Date.now()}.bin`;
  }
  if (!isSharedFile(cleaned)) {
    return null;
  }
  return cleaned;
}

function resolveUniqueTargetName(fileName) {
  if (!fs.existsSync(path.join(APK_DIR, fileName))) {
    return fileName;
  }
  const ext = path.extname(fileName);
  const stem = fileName.slice(0, fileName.length - ext.length);
  let counter = 2;
  while (fs.existsSync(path.join(APK_DIR, `${stem} (${counter})${ext}`))) {
    counter += 1;
  }
  return `${stem} (${counter})${ext}`;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function streamSharedFile(req, res, filePath, safeName) {
  let stat;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Archivo no encontrado.');
      return;
    }
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Archivo no encontrado.');
    return;
  }

  const asciiName = safeName.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '');
  res.writeHead(200, {
    'Content-Type': getMimeType(safeName),
    'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
    'Content-Length': stat.size,
    'Cache-Control': 'no-store',
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Error al leer el archivo.');
  });
  stream.pipe(res);
}

function handleUpload(req, res, url) {
  if (!isPrivateLanRequest(req)) {
    sendJson(res, 403, { error: 'Solo permitido desde tu red local Wi-Fi o este ordenador.' });
    return;
  }

  const contentLength = Number.parseInt(req.headers['content-length'] ?? '0', 10);
  if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES) {
    sendJson(res, 413, { error: 'El archivo supera el límite de 1 GB.' });
    req.resume();
    return;
  }

  const sanitizedName = sanitizeUploadFilename(url.searchParams.get('name'));
  if (!sanitizedName) {
    sendJson(res, 400, { error: 'Tipo de archivo no permitido por seguridad.' });
    req.resume();
    return;
  }

  fs.mkdirSync(APK_DIR, { recursive: true });
  const tmpPath = path.join(APK_DIR, `.upload-${Date.now()}-${Math.random().toString(36).slice(2)}.tmp`);

  let received = 0;
  let aborted = false;
  const out = fs.createWriteStream(tmpPath);

  const cleanupTmp = () => {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
  };

  req.on('data', (chunk) => {
    if (aborted) return;
    received += chunk.length;
    if (received > MAX_UPLOAD_BYTES) {
      aborted = true;
      req.pause();
      out.destroy();
      cleanupTmp();
      if (!res.headersSent) {
        sendJson(res, 413, { error: 'El archivo supera el límite de 1 GB.' });
      }
      req.resume();
    }
  });

  req.on('aborted', () => {
    aborted = true;
    out.destroy();
    cleanupTmp();
  });

  out.on('error', () => {
    aborted = true;
    cleanupTmp();
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'No se pudo guardar el archivo.' });
    }
  });

  out.on('finish', () => {
    if (aborted) return;
    if (received === 0) {
      cleanupTmp();
      sendJson(res, 400, { error: 'Archivo vacío.' });
      return;
    }
    try {
      const finalName = resolveUniqueTargetName(sanitizedName);
      const targetPath = path.join(APK_DIR, finalName);
      fs.renameSync(tmpPath, targetPath);
      sendJson(res, 200, {
        ok: true,
        name: finalName,
        sizeBytes: received,
        downloadUrl: `/download/${encodeURIComponent(finalName)}`,
      });
    } catch {
      cleanupTmp();
      sendJson(res, 500, { error: 'Error al finalizar la subida del archivo.' });
    }
  });

  req.pipe(out);
}

function handleDeleteFile(req, res, rawName) {
  if (!isLocalhostRequest(req)) {
    sendJson(res, 403, { error: 'Solo permitido desde este ordenador (localhost).' });
    return;
  }

  const target = resolveSafeFilePath(rawName);
  if (!target) {
    sendJson(res, 400, { error: 'Nombre de archivo no válido.' });
    return;
  }

  try {
    if (!fs.existsSync(target.filePath)) {
      sendJson(res, 404, { error: 'Archivo no encontrado.' });
      return;
    }
    fs.unlinkSync(target.filePath);
    sendJson(res, 200, { ok: true, deleted: target.safeName });
  } catch {
    sendJson(res, 500, { error: 'No se pudo eliminar el archivo.' });
  }
}

function renderHtmlPage({ port, files, apks, lanAddresses, isLocal }) {
  const urls = lanAddresses.map((entry) => ({
    ...entry,
    url: `http://${entry.address}:${port}`,
  }));
  const primaryUrl = urls[0]?.url ?? `http://localhost:${port}`;
  const latestApk = apks[0] ?? null;

  const filesHtml =
    files.length === 0
      ? `<div class="empty">
          <p>Aún no hay archivos en <code>dist-apk/</code>.</p>
          <p class="muted">Sube archivos desde tu móvil o desde este ordenador usando el recuadro de abajo.</p>
        </div>`
      : files
          .map((file, index) => {
            const formattedDate = new Date(file.updatedAt).toLocaleString('es-ES', {
              dateStyle: 'medium',
              timeStyle: 'short',
            });
            const removeBtn = isLocal
              ? `<button class="btn btn-danger" type="button" data-delete="${escapeHtml(file.name)}">Quitar</button>`
              : '';
            return `<article class="file-card">
              <div class="file-meta">
                <div class="file-title-row">
                  <span class="ext-badge ${file.isApk ? 'ext-apk' : ''}">${escapeHtml(file.ext)}</span>
                  <strong>${escapeHtml(file.name)}</strong>
                  ${index === 0 ? '<span class="badge">Más reciente</span>' : ''}
                </div>
                <div class="file-sub">${formatSizeLabel(file.sizeBytes)} · ${escapeHtml(formattedDate)}</div>
              </div>
              <div class="file-actions">
                <a class="btn btn-primary" href="${escapeHtml(file.downloadUrl)}">
                  Descargar
                </a>
                ${removeBtn}
              </div>
            </article>`;
          })
          .join('\n');

  const altIpsHtml =
    urls.length > 1
      ? `<div class="alt-ips">Otras interfaces de red: ${urls
          .slice(1)
          .map((u) => `<code>${escapeHtml(u.url)}</code> (${escapeHtml(u.name)})`)
          .join(' · ')}</div>`
      : '';

  const uploadCardHtml = `<section class="card">
      <h2>Subir archivos al PC ${isLocal ? '(desde este ordenador)' : '(desde tu móvil o tablet)'}</h2>
      <p class="muted">Envía fotos, vídeos, PDFs, APKs, ZIP o cualquier archivo directamente a <code>dist-apk/</code>. Si el nombre ya existe, se guarda con <code>(2)</code> para no sobrescribir nada.</p>
      <label id="dropZone" class="drop-zone">
        <input id="fileInput" type="file" multiple />
        <span class="btn btn-primary" style="justify-self:center;">Elegir archivos del dispositivo</span>
        <span class="drop-title">o arrástralos aquí</span>
        <span id="uploadStatus" class="muted">Cualquier tipo · Máximo 1 GB por archivo</span>
        <div id="progressWrap" class="progress-wrap" hidden>
          <div id="progressBar" class="progress-bar"></div>
        </div>
      </label>
    </section>`;

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Red Local Wi-Fi · Compartir Archivos y APKs</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0B0C10;
      --surface1: #111319;
      --surface2: #181A22;
      --border: rgba(255, 255, 255, 0.1);
      --text: #F3F4F6;
      --muted: #9CA3AF;
      --accent: #818CF8;
      --accent-soft: rgba(129, 140, 248, 0.16);
      --success: #34D399;
      --success-soft: rgba(52, 211, 153, 0.16);
      --danger: #F87171;
      --danger-soft: rgba(248, 113, 113, 0.15);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.45;
      padding: 20px 14px 40px;
    }
    .wrap {
      max-width: 720px;
      margin: 0 auto;
      display: grid;
      gap: 14px;
    }
    .card {
      background: var(--surface1);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 18px;
      display: grid;
      gap: 12px;
    }
    h1 { margin: 0; font-size: 1.35rem; letter-spacing: -0.02em; }
    h2 { margin: 0; font-size: 1.05rem; }
    p { margin: 0; }
    .muted { color: var(--muted); font-size: 0.9rem; }
    .url-box {
      background: var(--surface2);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .url-code {
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 1rem;
      color: var(--accent);
      word-break: break-all;
    }
    .alt-ips { color: var(--muted); font-size: 0.8rem; word-break: break-word; }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      border-radius: 10px;
      padding: 10px 15px;
      font-weight: 700;
      font-size: 0.9rem;
      text-decoration: none;
      cursor: pointer;
      border: 1px solid transparent;
    }
    .btn-primary {
      background: var(--accent);
      color: #0B0C10;
    }
    .btn-success {
      background: var(--success);
      color: #0B0C10;
    }
    .btn-secondary {
      background: var(--surface2);
      border-color: var(--border);
      color: var(--text);
    }
    .btn-danger {
      background: var(--danger-soft);
      border-color: rgba(248, 113, 113, 0.35);
      color: var(--danger);
      padding: 10px 12px;
    }
    .file-list { display: grid; gap: 10px; }
    .file-card {
      background: var(--surface2);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .file-meta { display: grid; gap: 4px; min-width: 0; flex: 1 1 240px; }
    .file-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; word-break: break-word; }
    .file-sub { color: var(--muted); font-size: 0.85rem; }
    .file-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .ext-badge {
      background: var(--accent-soft);
      color: var(--accent);
      border-radius: 6px;
      padding: 2px 7px;
      font-size: 0.72rem;
      font-weight: 800;
      letter-spacing: 0.03em;
    }
    .ext-badge.ext-apk {
      background: var(--success-soft);
      color: var(--success);
    }
    .badge {
      background: var(--success-soft);
      color: var(--success);
      border-radius: 999px;
      padding: 2px 9px;
      font-size: 0.75rem;
      font-weight: 700;
    }
    .empty {
      background: var(--surface2);
      border: 1px dashed var(--border);
      border-radius: 12px;
      padding: 16px;
      display: grid;
      gap: 6px;
    }
    .drop-zone {
      background: var(--surface2);
      border: 2px dashed rgba(129, 140, 248, 0.45);
      border-radius: 12px;
      padding: 20px;
      text-align: center;
      display: grid;
      gap: 6px;
      cursor: pointer;
    }
    .drop-zone.drag { border-color: var(--success); background: var(--success-soft); }
    .drop-zone input { display: none; }
    .drop-title { font-weight: 600; font-size: 0.9rem; }
    .progress-wrap {
      width: 100%;
      height: 8px;
      background: rgba(255, 255, 255, 0.08);
      border-radius: 999px;
      overflow: hidden;
      margin-top: 4px;
    }
    .progress-bar {
      width: 0%;
      height: 100%;
      background: var(--success);
      border-radius: 999px;
      transition: width 0.12s linear;
    }
    ol.steps {
      margin: 0;
      padding-left: 20px;
      display: grid;
      gap: 6px;
      color: var(--muted);
      font-size: 0.92rem;
    }
    code {
      background: rgba(255, 255, 255, 0.08);
      padding: 2px 6px;
      border-radius: 6px;
      font-size: 0.86em;
    }
  </style>
</head>
<body>
  <main class="wrap">
    <section class="card">
      <h1>Red Local Wi-Fi · Compartir Archivos y APKs</h1>
      <p class="muted">Abre esta dirección desde Chrome o cualquier navegador del móvil conectado al mismo Wi-Fi:</p>
      <div class="url-box">
        <span id="wifiUrl" class="url-code">${escapeHtml(primaryUrl)}</span>
        <button id="copyBtn" class="btn btn-secondary" type="button">Copiar enlace</button>
      </div>
      ${altIpsHtml}
      ${
        latestApk
          ? `<a class="btn btn-success" href="/latest.apk">Descargar última APK (${escapeHtml(latestApk.name)} · ${latestApk.sizeMb.toFixed(2)} MB)</a>`
          : ''
      }
    </section>

    <section class="card">
      <h2>Archivos compartidos en <code>dist-apk/</code> (${files.length})</h2>
      <div class="file-list">${filesHtml}</div>
    </section>

    ${uploadCardHtml}

    <section class="card">
      <h2>Cómo instalar una APK en Android</h2>
      <ol class="steps">
        <li>Pulsa <strong>Descargar</strong> desde el navegador de tu teléfono Android.</li>
        <li>Si es un archivo <code>.apk</code>, al abrirlo acepta <strong>Permitir instalar aplicaciones desconocidas</strong> para tu navegador.</li>
        <li>Confirma <strong>Instalar</strong> y abre <strong>English Tutor AI</strong>.</li>
      </ol>
    </section>
  </main>

  <script>
    const copyBtn = document.getElementById('copyBtn');
    const wifiUrl = document.getElementById('wifiUrl')?.textContent?.trim() || '';
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(wifiUrl);
          copyBtn.textContent = '¡Copiado!';
          setTimeout(() => { copyBtn.textContent = 'Copiar enlace'; }, 1800);
        } catch {
          copyBtn.textContent = wifiUrl;
        }
      });
    }

    const dropZone = document.getElementById('dropZone');
    const fileInput = document.getElementById('fileInput');
    const uploadStatus = document.getElementById('uploadStatus');
    const progressWrap = document.getElementById('progressWrap');
    const progressBar = document.getElementById('progressBar');

    function uploadSingleFile(file, index, total) {
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/upload?name=' + encodeURIComponent(file.name), true);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');

        xhr.upload.onprogress = (e) => {
          if (!e.lengthComputable) return;
          const pct = Math.min(100, Math.round((e.loaded / e.total) * 100));
          const loadedMb = (e.loaded / (1024 * 1024)).toFixed(1);
          const totalMb = (e.total / (1024 * 1024)).toFixed(1);
          if (progressWrap && progressBar) {
            progressWrap.hidden = false;
            progressBar.style.width = pct + '%';
          }
          uploadStatus.textContent =
            'Subiendo (' + (index + 1) + '/' + total + '): ' + file.name + ' · ' + pct + '% (' + loadedMb + '/' + totalMb + ' MB)';
        };

        xhr.onload = () => {
          let data = {};
          try { data = JSON.parse(xhr.responseText || '{}'); } catch {}
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(data);
          } else {
            reject(new Error(data.error || ('Error al subir ' + file.name)));
          }
        };

        xhr.onerror = () => reject(new Error('Error de red al subir ' + file.name));
        xhr.onabort = () => reject(new Error('Subida cancelada'));
        xhr.send(file);
      });
    }

    async function uploadFiles(fileList) {
      const items = Array.from(fileList || []);
      if (items.length === 0) return;
      try {
        for (let i = 0; i < items.length; i += 1) {
          const file = items[i];
          if (progressWrap && progressBar) {
            progressWrap.hidden = false;
            progressBar.style.width = '0%';
          }
          uploadStatus.textContent = 'Subiendo (' + (i + 1) + '/' + items.length + '): ' + file.name + '...';
          await uploadSingleFile(file, i, items.length);
        }
        if (progressBar) progressBar.style.width = '100%';
        uploadStatus.textContent = '¡Subida completada! Recargando...';
        window.location.reload();
      } catch (err) {
        uploadStatus.textContent = err instanceof Error ? err.message : 'Error al subir';
      }
    }
    if (fileInput && dropZone) {
      fileInput.addEventListener('change', () => uploadFiles(fileInput.files));
      dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('drag'); });
      dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag'));
      dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('drag');
        uploadFiles(e.dataTransfer?.files);
      });
    }

    document.querySelectorAll('[data-delete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const name = btn.getAttribute('data-delete');
        if (!name) return;
        btn.disabled = true;
        btn.textContent = 'Quitando...';
        try {
          const res = await fetch('/api/files/' + encodeURIComponent(name), { method: 'DELETE' });
          if (res.ok) {
            window.location.reload();
            return;
          }
        } catch {
          // ignore
        }
        btn.disabled = false;
        btn.textContent = 'Quitar';
      });
    });
  </script>
</body>
</html>`;
}

function createRequestHandler(boundPort) {
  return (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    if (req.method === 'POST' && pathname === '/upload') {
      handleUpload(req, res, url);
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/files/')) {
      const rawName = pathname.slice('/api/files/'.length);
      handleDeleteFile(req, res, rawName);
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/api/status') {
      const lanAddresses = getLanAddresses();
      const primaryIp = lanAddresses[0]?.address ?? '127.0.0.1';
      const files = listSharedFiles();
      const apks = files.filter((f) => f.isApk);
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end();
        return;
      }
      sendJson(res, 200, {
        running: true,
        pid: process.pid,
        port: boundPort,
        primaryUrl: `http://${primaryIp}:${boundPort}`,
        localUrl: `http://localhost:${boundPort}`,
        fileCount: files.length,
        apkCount: apks.length,
      });
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/api/files') {
      const lanAddresses = getLanAddresses();
      const urls = lanAddresses.map((entry) => ({
        interface: entry.name,
        address: entry.address,
        url: `http://${entry.address}:${boundPort}`,
      }));
      const files = listSharedFiles();
      const apks = files.filter((f) => f.isApk);
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end();
        return;
      }
      sendJson(res, 200, { port: boundPort, urls, files, apks });
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/api/apks') {
      const lanAddresses = getLanAddresses();
      const urls = lanAddresses.map((entry) => ({
        interface: entry.name,
        address: entry.address,
        url: `http://${entry.address}:${boundPort}`,
      }));
      const apks = listApkFiles();
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end();
        return;
      }
      sendJson(res, 200, { port: boundPort, urls, apks });
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/latest.apk') {
      const apks = listApkFiles();
      if (apks.length === 0) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('No hay ningún APK en dist-apk.');
        return;
      }
      const target = resolveSafeFilePath(encodeURIComponent(apks[0].name));
      if (!target) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('APK no encontrado.');
        return;
      }
      streamSharedFile(req, res, target.filePath, target.safeName);
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/download/')) {
      const rawName = pathname.slice('/download/'.length);
      const target = resolveSafeFilePath(rawName);
      if (!target) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Nombre de archivo no válido.');
        return;
      }
      streamSharedFile(req, res, target.filePath, target.safeName);
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/') {
      const lanAddresses = getLanAddresses();
      const files = listSharedFiles();
      const apks = files.filter((f) => f.isApk);
      const html = renderHtmlPage({
        port: boundPort,
        files,
        apks,
        lanAddresses,
        isLocal: isLocalhostRequest(req),
      });
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': Buffer.byteLength(html),
        'Cache-Control': 'no-store',
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      res.end(html);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Ruta no encontrada.');
  };
}

function listenWithFallback(portToTry) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(createRequestHandler(portToTry));
    server.once('error', (err) => {
      if (err && err.code === 'EADDRINUSE' && portToTry < MAX_PORT) {
        resolve(listenWithFallback(portToTry + 1));
        return;
      }
      reject(err);
    });
    server.listen(portToTry, '0.0.0.0', () => {
      resolve({ server, port: portToTry });
    });
  });
}

async function main() {
  fs.mkdirSync(APK_DIR, { recursive: true });
  const { port } = await listenWithFallback(BASE_PORT);
  const lanAddresses = getLanAddresses();
  const primaryIp = lanAddresses[0]?.address ?? '127.0.0.1';
  const primaryUrl = `http://${primaryIp}:${port}`;
  const files = listSharedFiles();
  const apks = files.filter((f) => f.isApk);

  console.log('');
  console.log('==============================================================');
  console.log(' Red Local Wi-Fi · Compartir Archivos y APKs');
  console.log('==============================================================');
  console.log(` Carpeta compartida        : ${APK_DIR}`);
  console.log(` Archivos listos           : ${files.length} (${apks.length} APK)`);
  console.log(` Subir/descargar (móvil)   : ${primaryUrl}`);
  if (apks.length > 0) {
    console.log(` Última APK                : ${primaryUrl}/latest.apk`);
  }
  console.log(` Panel local (quitar/subir): http://localhost:${port}`);
  if (lanAddresses.length > 1) {
    console.log(' Otras IPs LAN     :');
    for (const extra of lanAddresses.slice(1)) {
      console.log(`   - http://${extra.address}:${port} (${extra.name})`);
    }
  }
  console.log('==============================================================');
  console.log(' Pulsa Ctrl+C o usa el acceso directo ON-OFF para detener.');
  console.log('');
}

main().catch((err) => {
  console.error('[LAN] Error al iniciar:', err);
  process.exit(1);
});
