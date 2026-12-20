import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { EXTERNAL_VOLUMES } from '../data/canonicalRules';
import type { DriveFileMapping } from '../types/study';
import { getInMemoryDriveToken } from './firebase';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

// In-memory PDF binary & parsed document cache per volume code
const volumeBytesCache = new Map<string, Uint8Array>();
const pdfDocCache = new Map<string, pdfjsLib.PDFDocumentProxy>();

interface DriveFileEntry {
  id: string;
  name: string;
  size?: string;
  mimeType?: string;
}

export function getInitialDriveMappings(): DriveFileMapping[] {
  return EXTERNAL_VOLUMES.map((vol) => ({
    volumeCode: vol.volumeCode,
    expectedFileName: vol.fileName,
    driveFileId: null,
    driveFileName: null,
    fileSizeBytes: null,
    status: volumeBytesCache.has(vol.volumeCode) ? 'conectado' : 'aguardando_autorizacao',
  }));
}

async function driveFetchJson<T>(url: string, token: string): Promise<T> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Erro ao consultar Google Drive (${res.status}): ${errText.slice(0, 220)}`);
  }
  return (await res.json()) as T;
}

function matchVolumeCode(fileName: string): string | null {
  const clean = fileName.trim();
  const prefixMatch = clean.match(/^(06|0[89]|1[0-9])(?:[_\s-]|$)/);
  if (prefixMatch) return prefixMatch[1];

  const byExact = EXTERNAL_VOLUMES.find(
    (v) => v.fileName.toLowerCase() === clean.toLowerCase(),
  );
  if (byExact) return byExact.volumeCode;

  return null;
}

export async function scanGoogleDriveArquivosFolder(
  explicitToken?: string | null,
): Promise<{
  mappings: DriveFileMapping[];
  folderFound: boolean;
  folderNote: string;
}> {
  const token = explicitToken ?? getInMemoryDriveToken();
  if (!token) {
    return {
      mappings: getInitialDriveMappings(),
      folderFound: false,
      folderNote: 'Autorize o Google Drive (escopo somente leitura) para ler automaticamente a pasta Google Ai Studio/Arquivos.',
    };
  }

  // Step 1: Locate "Google Ai Studio" folder (case-insensitive via listing folders)
  const parentQuery = encodeURIComponent(
    "mimeType = 'application/vnd.google-apps.folder' and trashed = false",
  );
  const foldersRes = await driveFetchJson<{ files: DriveFileEntry[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${parentQuery}&fields=files(id,name)&pageSize=100`,
    token,
  );

  const folders = foldersRes.files ?? [];
  const aiStudioFolder = folders.find(
    (f) => f.name.trim().toLowerCase() === 'google ai studio',
  );
  const arquivosCandidates = folders.filter(
    (f) => f.name.trim().toLowerCase() === 'arquivos',
  );

  let targetFolderId: string | null = null;
  let folderNote = '';

  if (aiStudioFolder) {
    const childQuery = encodeURIComponent(
      `'${aiStudioFolder.id}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    );
    const childRes = await driveFetchJson<{ files: DriveFileEntry[] }>(
      `https://www.googleapis.com/drive/v3/files?q=${childQuery}&fields=files(id,name)&pageSize=30`,
      token,
    );
    const exactArquivos = (childRes.files ?? []).find(
      (f) => f.name.trim().toLowerCase() === 'arquivos',
    );
    if (exactArquivos) {
      targetFolderId = exactArquivos.id;
      folderNote = 'Pasta Google Ai Studio/Arquivos localizada no Drive.';
    }
  }

  if (!targetFolderId && arquivosCandidates.length > 0) {
    targetFolderId = arquivosCandidates[0].id;
    folderNote = 'Pasta Arquivos localizada no Google Drive.';
  }

  let pdfFiles: DriveFileEntry[] = [];
  if (targetFolderId) {
    const filesQuery = encodeURIComponent(
      `'${targetFolderId}' in parents and trashed = false`,
    );
    const listRes = await driveFetchJson<{ files: DriveFileEntry[] }>(
      `https://www.googleapis.com/drive/v3/files?q=${filesQuery}&fields=files(id,name,size,mimeType)&pageSize=100`,
      token,
    );
    pdfFiles = listRes.files ?? [];
  } else {
    // Fallback: search PDF files by volume prefix across user's Drive
    const fallbackQuery = encodeURIComponent(
      "mimeType = 'application/pdf' and trashed = false",
    );
    const listRes = await driveFetchJson<{ files: DriveFileEntry[] }>(
      `https://www.googleapis.com/drive/v3/files?q=${fallbackQuery}&fields=files(id,name,size,mimeType)&pageSize=100`,
      token,
    );
    pdfFiles = listRes.files ?? [];
    folderNote = 'Busca direta por PDFs 06 e 08–19 no Google Drive.';
  }

  const matchedByVol = new Map<string, DriveFileEntry>();
  for (const file of pdfFiles) {
    const vol = matchVolumeCode(file.name);
    if (vol && !matchedByVol.has(vol)) {
      matchedByVol.set(vol, file);
    }
  }

  const mappings: DriveFileMapping[] = EXTERNAL_VOLUMES.map((vol) => {
    const found = matchedByVol.get(vol.volumeCode);
    const hasLocal = volumeBytesCache.has(vol.volumeCode);
    if (found) {
      return {
        volumeCode: vol.volumeCode,
        expectedFileName: vol.fileName,
        driveFileId: found.id,
        driveFileName: found.name,
        fileSizeBytes: found.size ? Number(found.size) : null,
        status: 'conectado',
      };
    }
    return {
      volumeCode: vol.volumeCode,
      expectedFileName: vol.fileName,
      driveFileId: null,
      driveFileName: hasLocal ? `${vol.fileName} (local)` : null,
      fileSizeBytes: hasLocal ? volumeBytesCache.get(vol.volumeCode)?.byteLength ?? null : null,
      status: hasLocal ? 'conectado' : 'nao_encontrado',
    };
  });

  return {
    mappings,
    folderFound: Boolean(targetFolderId) || matchedByVol.size > 0,
    folderNote,
  };
}

export function registerLocalVolumeBytes(volumeCode: string, bytes: Uint8Array): void {
  volumeBytesCache.set(volumeCode, bytes);
  pdfDocCache.delete(volumeCode);
  if (typeof window !== 'undefined' && 'caches' in window) {
    void caches
      .open('estudos-trt-pdf-cache-v1')
      .then((cache) => {
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        return cache.put(
          `/volume-${volumeCode}.pdf`,
          new Response(copy, {
            headers: { 'Content-Type': 'application/pdf' },
          }),
        );
      })
      .catch(() => {
        // Ignore storage quota issues
      });
  }
}

export async function hydrateCachedVolumeStatuses(
  mappings: DriveFileMapping[],
): Promise<DriveFileMapping[]> {
  if (typeof window === 'undefined' || !('caches' in window)) return mappings;
  try {
    const cache = await caches.open('estudos-trt-pdf-cache-v1');
    const updated = await Promise.all(
      mappings.map(async (m) => {
        if (m.status === 'conectado') return m;
        const hit = await cache.match(`/volume-${m.volumeCode}.pdf`);
        if (hit) {
          return {
            ...m,
            driveFileName: m.driveFileName ?? `${m.expectedFileName} (cache offline)`,
            status: 'conectado' as const,
          };
        }
        return m;
      }),
    );
    return updated;
  } catch {
    return mappings;
  }
}

export async function ensureVolumeBytes(
  volumeCode: string,
  mappings: DriveFileMapping[],
): Promise<Uint8Array> {
  const cached = volumeBytesCache.get(volumeCode);
  if (cached) return cached;

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await caches.open('estudos-trt-pdf-cache-v1');
      const response = await cache.match(`/volume-${volumeCode}.pdf`);
      if (response) {
        const buf = await response.arrayBuffer();
        const bytes = new Uint8Array(buf);
        volumeBytesCache.set(volumeCode, bytes);
        return bytes;
      }
    } catch {
      // Fallback
    }
  }

  const mapping = mappings.find((m) => m.volumeCode === volumeCode);
  const token = getInMemoryDriveToken();

  if (!mapping?.driveFileId || !token) {
    throw new Error(
      `Volume ${volumeCode} ainda não está acessível. Conecte o Google Drive com sua conta Google ou carregue o PDF localmente se estiver sem rede.`,
    );
  }

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${mapping.driveFileId}?alt=media`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  if (!res.ok) {
    throw new Error(`Falha ao baixar volume ${volumeCode} do Google Drive (HTTP ${res.status}).`);
  }

  const buf = await res.arrayBuffer();
  const bytes = new Uint8Array(buf);
  volumeBytesCache.set(volumeCode, bytes);

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await caches.open('estudos-trt-pdf-cache-v1');
      const cacheResp = new Response(bytes, {
        headers: { 'Content-Type': 'application/pdf' },
      });
      await cache.put(`/volume-${volumeCode}.pdf`, cacheResp);
    } catch {
      // Ignore
    }
  }

  return bytes;
}

async function getPdfJsDocument(
  volumeCode: string,
  mappings: DriveFileMapping[],
): Promise<pdfjsLib.PDFDocumentProxy> {
  const existing = pdfDocCache.get(volumeCode);
  if (existing) return existing;

  const bytes = await ensureVolumeBytes(volumeCode, mappings);
  // Copy buffer because pdfjs transfers ArrayBuffer to worker
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const loadingTask = pdfjsLib.getDocument({ data: copy });
  const doc = await loadingTask.promise;
  pdfDocCache.set(volumeCode, doc);
  return doc;
}

export async function renderPhysicalPageToCanvas(
  volumeCode: string,
  physicalPage: number,
  canvas: HTMLCanvasElement,
  mappings: DriveFileMapping[],
  scale = 1.35,
): Promise<{ totalPages: number; extractedText: string }> {
  const doc = await getPdfJsDocument(volumeCode, mappings);
  const clampedPage = Math.max(1, Math.min(doc.numPages, physicalPage));
  const page = await doc.getPage(clampedPage);
  const viewport = page.getViewport({ scale });

  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Contexto canvas indisponível.');

  await page.render({ canvasContext: ctx, viewport, canvas }).promise;

  const textContent = await page.getTextContent();
  const extractedText = textContent.items
    .map((item) => ('str' in item ? item.str : ''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    totalPages: doc.numPages,
    extractedText,
  };
}

export async function extractPhysicalPagesText(
  volumeCode: string,
  startPage: number,
  endPage: number,
  mappings: DriveFileMapping[],
): Promise<string> {
  const doc = await getPdfJsDocument(volumeCode, mappings);
  const s = Math.max(1, Math.min(doc.numPages, startPage));
  const e = Math.max(s, Math.min(doc.numPages, endPage));
  const chunks: string[] = [];

  for (let p = s; p <= e; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const txt = tc.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (txt) {
      chunks.push(`[Vol. ${volumeCode} · p. física ${p}]\n${txt}`);
    }
  }
  return chunks.join('\n\n');
}

export async function slicePhysicalPagesBase64(
  volumeCode: string,
  startPage: number,
  endPage: number,
  mappings: DriveFileMapping[],
): Promise<string | null> {
  try {
    const bytes = await ensureVolumeBytes(volumeCode, mappings);
    const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const total = srcDoc.getPageCount();
    const s = Math.max(1, Math.min(total, startPage));
    const e = Math.max(s, Math.min(total, Math.min(s + 5, endPage))); // max 6 pages per Gemini slice

    const outDoc = await PDFDocument.create();
    const indices: number[] = [];
    for (let p = s; p <= e; p++) indices.push(p - 1);
    const copied = await outDoc.copyPages(srcDoc, indices);
    copied.forEach((p) => outDoc.addPage(p));
    const saved = await outDoc.save();

    // Base64 encode safely in browser
    let binary = '';
    const len = saved.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(saved[i]);
    }
    return btoa(binary);
  } catch {
    return null;
  }
}
