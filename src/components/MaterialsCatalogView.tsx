import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpenCheck,
  Calculator,
  FileWarning,
  FolderSync,
  Search,
  Sparkles,
  Upload,
  Video,
} from 'lucide-react';
import {
  CANONICAL_TOPICS,
  MATERIALS_CATALOG,
  VIDEO_LESSONS,
  WEEKLY_GUIDES,
  calculatePhysicalPage,
} from '../data/canonicalRegistry';
import { EXTERNAL_VOLUMES } from '../data/canonicalRules';
import { requestHandbookMethod06 } from '../services/apiClient';
import {
  extractPhysicalPagesText,
  registerLocalVolumeBytes,
  slicePhysicalPagesBase64,
} from '../services/drivePdfService';
import {
  getHighlightsForTopic,
  toHighlightPromptItems,
} from '../services/reviewSummaryHelper';
import type {
  DriveFileMapping,
  GeneratedHandbook,
  PdfHighlight,
  UserStudyState,
} from '../types/study';
import { DrivePageViewer } from './DrivePageViewer';
import { MarkdownRenderer } from './MarkdownRenderer';

interface MaterialsCatalogViewProps {
  state: UserStudyState;
  driveMappings: DriveFileMapping[];
  hasDriveToken: boolean;
  driveFolderNote: string;
  onAuthorizeDrive: () => void;
  onLocalPdfLoaded: (volumeCode: string) => void;
  onSaveHandbook: (handbook: GeneratedHandbook) => Promise<void>;
  onSaveHighlight?: (highlight: PdfHighlight) => Promise<void>;
  onDeleteHighlight?: (highlightId: string) => Promise<void>;
  onEnsureHandbooksLoaded?: () => Promise<void>;
}

type CatalogTab = 'drive' | 'materiais' | 'guias' | 'videos' | 'apostila06';

export const MaterialsCatalogView: React.FC<MaterialsCatalogViewProps> = ({
  state,
  driveMappings,
  hasDriveToken,
  driveFolderNote,
  onAuthorizeDrive,
  onLocalPdfLoaded,
  onSaveHandbook,
  onSaveHighlight,
  onDeleteHighlight,
  onEnsureHandbooksLoaded,
}) => {
  const [tab, setTab] = useState<CatalogTab>('drive');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (tab === 'apostila06') {
      void onEnsureHandbooksLoaded?.();
    }
  }, [tab, onEnsureHandbooksLoaded]);

  // Physical Page Calculator state (defaulting to G27 p. 7 -> Vol. 19 p. 1187)
  const [calcCode, setCalcCode] = useState('G27');
  const [calcOriginPage, setCalcOriginPage] = useState(7);
  const [viewerTarget, setViewerTarget] = useState<{
    volumeCode: string;
    physicalPage: number;
    originPage: number;
    materialCode: string;
  } | null>(null);

  // Method 06 handbook generator
  const [selectedTopicId, setSelectedTopicId] = useState('M067.01');
  const [handbookTopicFilter, setHandbookTopicFilter] = useState('');
  const [handbookLoading, setHandbookLoading] = useState(false);
  const [handbookError, setHandbookError] = useState<string | null>(null);

  const calcMat = MATERIALS_CATALOG.find((m) => m.code === calcCode);
  const calcPhysical = calculatePhysicalPage(calcCode, calcOriginPage);

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return MATERIALS_CATALOG;
    return MATERIALS_CATALOG.filter(
      (m) =>
        m.code.toLowerCase().includes(q) ||
        m.title.toLowerCase().includes(q) ||
        m.groups.some((g) => g.toLowerCase().includes(q)),
    );
  }, [search]);

  const filteredVideos = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? VIDEO_LESSONS.filter(
          (v) =>
            v.code.toLowerCase().includes(q) ||
            v.title.toLowerCase().includes(q) ||
            v.professor.toLowerCase().includes(q) ||
            v.groups.some((g) => g.toLowerCase().includes(q)),
        )
      : VIDEO_LESSONS;
    return list.slice(0, 80);
  }, [search]);

  const handleLocalUpload = async (
    volumeCode: string,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    registerLocalVolumeBytes(volumeCode, new Uint8Array(buf));
    onLocalPdfLoaded(volumeCode);
  };

  const method06Handbooks = useMemo(
    () =>
      state.handbooks.filter(
        (h) => !h.id.startsWith('rev8020_') && !h.id.startsWith('base_'),
      ),
    [state.handbooks],
  );

  const filteredHandbookTopics = useMemo(() => {
    const q = handbookTopicFilter.trim().toLowerCase();
    if (!q) return CANONICAL_TOPICS;
    return CANONICAL_TOPICS.filter(
      (t) =>
        t.id.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.groupCode.toLowerCase().includes(q),
    );
  }, [handbookTopicFilter]);

  const existingHandbookForTopic = useMemo(
    () => method06Handbooks.find((h) => h.topicId === selectedTopicId) ?? null,
    [method06Handbooks, selectedTopicId],
  );

  const handleGenerateHandbook = async () => {
    if (handbookLoading) return;
    const topic = CANONICAL_TOPICS.find((t) => t.id === selectedTopicId);
    if (!topic) return;
    setHandbookLoading(true);
    setHandbookError(null);
    try {
      const matMatch = topic.localizacao.match(/\b([GSH]\d{2})\b(?:\s*p\.?\s*(\d{1,4}))?/i);
      const matCode = matMatch?.[1]?.toUpperCase();
      const mat = matCode ? MATERIALS_CATALOG.find((m) => m.code === matCode) : undefined;
      const originPage = matMatch?.[2] ? Number(matMatch[2]) : mat?.originStartPage ?? null;
      const physicalPage =
        mat && originPage ? mat.volumeStartPage + originPage - 1 : mat?.volumeStartPage ?? null;

      let excerptText = '';
      let pdfSliceBase64: string | null = null;
      const missingSources: string[] = [];

      if (mat && physicalPage) {
        const mapping = driveMappings.find((m) => m.volumeCode === mat.volumeNumber);
        if (mapping?.status === 'conectado') {
          excerptText = await extractPhysicalPagesText(
            mat.volumeNumber,
            physicalPage,
            physicalPage + 4,
            driveMappings,
          ).catch(() => '');
          // Only attach multimodal PDF slice when extracted text is absent/scanned
          if (excerptText.trim().length < 300) {
            pdfSliceBase64 = await slicePhysicalPagesBase64(
              mat.volumeNumber,
              physicalPage,
              physicalPage + 3,
              driveMappings,
            );
          }
        } else {
          missingSources.push(`PDF Vol. ${mat.volumeNumber} (${mat.code}) não carregado no momento.`);
        }
      } else {
        missingSources.push('Trecho depende de consulta ao vídeo ou norma oficial.');
      }

      const topicHighlights = getHighlightsForTopic(state, topic.id, matCode ?? null);
      const res = await requestHandbookMethod06({
        topicId: topic.id,
        topicTitle: topic.title,
        frontLabel: topic.primaryFrontId,
        sourcesDesc: topic.localizacao || 'Conforme edital verticalizado TRT3',
        excerptText,
        pdfSliceBase64,
        missingSources,
        highlights: toHighlightPromptItems(topicHighlights),
      });

      const hb: GeneratedHandbook = {
        id: `hb_${Date.now()}`,
        topicId: topic.id,
        title: `Apostila Método 06 — ${topic.id} (${topic.title})`,
        sourcesUsed: [
          ...(topicHighlights.length > 0
            ? [`${topicHighlights.length} grifo(s) do aluno no PDF`]
            : []),
          topic.localizacao || 'Base canônica TRT3',
        ],
        gapsFound: missingSources,
        markdownContent: res.markdownContent,
        createdAt: new Date().toISOString(),
      };
      await onSaveHandbook(hb);
    } catch (err) {
      setHandbookError(
        err instanceof Error ? err.message : 'Erro ao gerar apostila Método 06.',
      );
    } finally {
      setHandbookLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl font-semibold text-[#111827]">
            Materiais, Google Drive e Localizador Físico
          </h1>
          <p className="text-xs sm:text-sm text-[#4B5563]">
            Pasta <span className="font-mono">Google Ai Studio/Arquivos</span> (volumes 06 e 08–19) · 90 apostilas G/S/H · 12 guias H01–H12 · 473 videoaulas V001–V473.
          </p>
        </div>

        <button
          type="button"
          onClick={onAuthorizeDrive}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-[#1E3A8A] text-white text-xs sm:text-sm font-medium hover:bg-[#172554] self-start"
        >
          <FolderSync className="w-4 h-4" />
          {hasDriveToken ? 'Reescanear Google Drive' : 'Conectar Google Drive (somente leitura)'}
        </button>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5E7EB] pb-3">
        {[
          { id: 'drive', label: 'Volumes no Drive (06 e 08–19)' },
          { id: 'materiais', label: 'Materiais G/S/H (90)' },
          { id: 'guias', label: 'Guias Semanais (12)' },
          { id: 'videos', label: 'Videoaulas (473)' },
          { id: 'apostila06', label: 'Apostila sob Pedido (Método 06)' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as CatalogTab)}
            className={`px-3.5 py-1.5 rounded text-xs font-medium ${
              tab === t.id
                ? 'bg-[#1E3A8A] text-white'
                : 'bg-white border border-[#E5E7EB] text-[#111827] hover:bg-[#F1F5F9]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Physical Page Calculator */}
      <section className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#111827]">
          <Calculator className="w-4 h-4 text-[#1E3A8A]" />
          <span>Calculadora de página física (`p_física = início_no_volume + p_origem - 1`)</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <label className="sm:col-span-2 block space-y-1 text-xs">
            <span className="text-[#6B7280]">Material (G/S/H)</span>
            <select
              value={calcCode}
              onChange={(e) => {
                const nextCode = e.target.value;
                setCalcCode(nextCode);
                const m = MATERIALS_CATALOG.find((item) => item.code === nextCode);
                if (m) setCalcOriginPage(m.originStartPage);
              }}
              className="w-full px-3 py-2 rounded border border-[#D1D5DB] bg-white text-sm text-[#111827]"
            >
              {MATERIALS_CATALOG.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.code} · Vol. {m.volumeNumber} · {m.title}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-xs">
            <span className="text-[#6B7280]">Página da parte (origem)</span>
            <input
              type="number"
              min={1}
              value={calcOriginPage}
              onChange={(e) => setCalcOriginPage(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-3 py-2 rounded border border-[#D1D5DB] font-mono tabular-nums text-sm text-[#111827]"
            />
          </label>

          <div className="flex items-center gap-2">
            <div className="flex-1 px-3 py-2 rounded bg-[#F1F5F9] border border-[#E5E7EB] text-xs font-mono tabular-nums">
              Vol. {calcMat?.volumeNumber ?? '—'} · p. física{' '}
              <strong className="text-[#1E3A8A]">{calcPhysical ?? '—'}</strong>
            </div>
            {calcMat && calcPhysical && (
              <button
                type="button"
                onClick={() =>
                  setViewerTarget({
                    volumeCode: calcMat.volumeNumber,
                    physicalPage: calcPhysical,
                    originPage: calcOriginPage,
                    materialCode: calcMat.code,
                  })
                }
                className="px-3 py-2 rounded bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#172554] shrink-0"
              >
                Abrir pág.
              </button>
            )}
          </div>
        </div>

        <p className="text-xs text-[#6B7280]">
          Referências de prova: <strong>G27 p. 7</strong> → Vol. 19 p. física <strong>1187</strong> ·{' '}
          <strong>H06 p. 27</strong> → Vol. 19 p. física <strong>197</strong> (Windows 10 principal; <strong>G21 Vol. 17</strong> é apoio comparativo de Windows 11).
        </p>
      </section>

      {viewerTarget && (
        <DrivePageViewer
          volumeCode={viewerTarget.volumeCode}
          physicalPage={viewerTarget.physicalPage}
          originPage={viewerTarget.originPage}
          materialCode={viewerTarget.materialCode}
          topicId={selectedTopicId}
          driveMappings={driveMappings}
          hasDriveToken={hasDriveToken}
          onAuthorizeDrive={onAuthorizeDrive}
          onLocalPdfLoaded={onLocalPdfLoaded}
          highlights={state.highlights}
          onSaveHighlight={onSaveHighlight}
          onDeleteHighlight={onDeleteHighlight}
        />
      )}

      {/* Tab 1: Drive Files Status */}
      {tab === 'drive' && (
        <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 bg-[#FAF9F6] border-b border-[#E5E7EB] text-xs text-[#4B5563]">
            {driveFolderNote}
          </div>
          <div className="divide-y divide-[#E5E7EB]">
            {EXTERNAL_VOLUMES.map((vol) => {
              const map = driveMappings.find((m) => m.volumeCode === vol.volumeCode);
              const connected = map?.status === 'conectado';
              return (
                <div
                  key={vol.volumeCode}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-[#1E3A8A]">
                        Vol. {vol.volumeCode}
                      </span>
                      <span className="font-medium text-[#111827]">{vol.fileName}</span>
                      <span className="font-mono text-[#6B7280] tabular-nums">
                        · {vol.physicalPages} pp. físicas
                      </span>
                      {(vol.exceedsGeminiPages || vol.exceedsGeminiSize) && (
                        <span className="inline-flex items-center gap-1 text-[#92400E] font-medium">
                          <FileWarning className="w-3.5 h-3.5" />
                          Leitura por recorte de página sob demanda
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#4B5563]">{vol.role}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-xs font-mono ${
                        connected ? 'text-[#15803D] font-semibold' : 'text-[#6B7280]'
                      }`}
                    >
                      {connected
                        ? 'Conectado'
                        : map?.status === 'nao_encontrado'
                          ? 'Não localizado na pasta'
                          : 'Aguardando Drive'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setViewerTarget({
                          volumeCode: vol.volumeCode,
                          physicalPage: 1,
                          originPage: 1,
                          materialCode: `Vol.${vol.volumeCode}`,
                        })
                      }
                      className="px-2.5 py-1.5 rounded border border-[#E5E7EB] bg-white text-xs text-[#111827] hover:bg-[#F1F5F9]"
                    >
                      Abrir Vol.
                    </button>
                    <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#E5E7EB] bg-[#F1F5F9] text-xs text-[#111827] cursor-pointer hover:bg-[#E2E8F0]">
                      <Upload className="w-3 h-3" />
                      <span>Local</span>
                      <input
                        type="file"
                        accept="application/pdf"
                        onChange={(e) => handleLocalUpload(vol.volumeCode, e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Search bar for Materials / Videos */}
      {(tab === 'materiais' || tab === 'videos') && (
        <div className="relative">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por código (G27, H06, V077), título, professor ou grupo (M072)..."
            className="w-full pl-10 pr-4 py-2.5 rounded border border-[#E5E7EB] bg-white text-sm text-[#111827]"
          />
        </div>
      )}

      {/* Tab 2: 90 G/S/H Materials */}
      {tab === 'materiais' && (
        <div className="bg-white border border-[#E5E7EB] rounded-lg divide-y divide-[#E5E7EB]">
          {filteredMaterials.map((m) => (
            <div
              key={m.code}
              className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="text-xs font-mono text-[#1E3A8A]">
                  {m.code} · Vol. {m.volumeNumber} · pp. origem {m.originStartPage}–{m.originEndPage} · pp. físicas {m.volumeStartPage}–{m.volumeEndPage}
                </div>
                <div className="text-sm font-medium text-[#111827]">{m.title}</div>
                <div className="text-xs text-[#4B5563]">
                  Grupos: {m.groups.join(', ') || 'Transversal'} · {m.summary}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setViewerTarget({
                    volumeCode: m.volumeNumber,
                    physicalPage: m.volumeStartPage,
                    originPage: m.originStartPage,
                    materialCode: m.code,
                  })
                }
                className="px-3 py-1.5 rounded border border-[#E5E7EB] bg-white text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] self-start shrink-0"
              >
                Abrir p. física {m.volumeStartPage}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Tab 3: Weekly Guides H01-H12 */}
      {tab === 'guias' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {WEEKLY_GUIDES.map((g) => (
            <div key={g.code} className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-3">
              <div className="font-serif text-lg font-semibold text-[#111827]">
                {g.code} — {g.title}
              </div>
              <div className="divide-y divide-[#F1F5F9] text-xs">
                {g.entries.map((entry, idx) => (
                  <div key={`${g.code}_${idx}`} className="py-2 flex items-start justify-between gap-2">
                    <div>
                      <div className="font-medium text-[#111827]">
                        {entry.subject} · Aulas {entry.lessonNumbers}
                      </div>
                      <div className="text-[#4B5563]">
                        {entry.groups.join(', ')} · {entry.application}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setViewerTarget({
                          volumeCode: '19',
                          physicalPage: entry.volumePage,
                          originPage: entry.volumePage,
                          materialCode: g.code,
                        })
                      }
                      className="font-mono text-[#1E3A8A] hover:underline shrink-0"
                    >
                      p. {entry.volumePage}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 4: 473 Video Lessons */}
      {tab === 'videos' && (
        <div className="bg-white border border-[#E5E7EB] rounded-lg divide-y divide-[#E5E7EB]">
          {filteredVideos.map((v) => (
            <div key={v.code} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-xs font-mono text-[#1E3A8A] flex items-center gap-1.5">
                  <Video className="w-3.5 h-3.5" />
                  <span>
                    {v.code} · {v.frontLabel} · {v.duration} · {v.professor}
                  </span>
                </div>
                <div className="text-sm font-medium text-[#111827]">{v.title}</div>
                <div className="text-xs text-[#6B7280]">
                  Grupos: {v.groups.join(', ') || '—'} · {v.trackTopic}
                </div>
              </div>
              {v.url && (
                <a
                  href={v.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-[#1E3A8A] hover:underline shrink-0"
                >
                  Link da aula
                </a>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Tab 5: Method 06 On-Demand Handbook */}
      {tab === 'apostila06' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E5E7EB] rounded-lg p-6 space-y-4">
            <div className="flex items-center gap-2">
              <BookOpenCheck className="w-5 h-5 text-[#1E3A8A]" />
              <h2 className="font-serif text-xl font-semibold text-[#111827]">
                Gerar apostila estruturada (Método 06)
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-[#4B5563]">
              Seleciona o trecho exato no Drive quando disponível, aplica as 7 seções canônicas do Método 06 e declara lacunas de fonte sem inventar conteúdo.
            </p>
            <input
              type="text"
              value={handbookTopicFilter}
              onChange={(e) => setHandbookTopicFilter(e.target.value)}
              placeholder="Filtrar entre os 452 pontos do edital (código M... ou palavra-chave)..."
              className="w-full px-3 py-2 rounded border border-[#E5E7EB] bg-[#FAF9F6] text-xs text-[#111827]"
            />
            <div className="flex flex-col sm:flex-row gap-3">
              <select
                value={selectedTopicId}
                onChange={(e) => setSelectedTopicId(e.target.value)}
                className="flex-1 px-3 py-2 rounded border border-[#D1D5DB] bg-white text-sm text-[#111827]"
              >
                {filteredHandbookTopics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.id} — {t.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={handbookLoading}
                onClick={handleGenerateHandbook}
                className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#172554] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-4 h-4" />
                {handbookLoading
                  ? 'Gerando apostila...'
                  : existingHandbookForTopic
                    ? 'Gerar nova versão com a IA'
                    : 'Gerar apostila sob pedido'}
              </button>
            </div>
            {existingHandbookForTopic && (
              <div className="p-3 rounded bg-[#F0FDF4] border border-[#BBF7D0] text-xs text-[#166534]">
                Já existe uma apostila salva para <strong>{selectedTopicId}</strong> logo abaixo (reaproveitada sem gastar cota da IA). Clique no botão acima apenas se desejar gerar uma nova versão.
              </div>
            )}
            {handbookError && (
              <div className="p-3 rounded bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                {handbookError}
              </div>
            )}
          </div>

          {method06Handbooks.map((hb) => (
            <div key={hb.id} className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-700 rounded-lg p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] dark:border-slate-800 pb-3">
                <h3 className="font-serif text-lg font-semibold text-[#111827] dark:text-slate-50">{hb.title}</h3>
                <span className="text-xs font-mono text-[#6B7280] dark:text-slate-400">{hb.topicId}</span>
              </div>
              {hb.gapsFound.length > 0 && (
                <div className="p-3 rounded bg-[#FFFBEB] dark:bg-amber-950/50 border border-[#FCD34D] dark:border-amber-800 text-xs text-[#92400E] dark:text-amber-200">
                  Lacunas registradas: {hb.gapsFound.join(' · ')}
                </div>
              )}
              <MarkdownRenderer content={hb.markdownContent} titleForPrint={hb.title} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
