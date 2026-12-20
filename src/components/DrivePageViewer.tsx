import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderSync,
  Highlighter,
  Loader2,
  Moon,
  Plus,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  registerLocalVolumeBytes,
  renderPhysicalPageToCanvas,
} from '../services/drivePdfService';
import type {
  DriveFileMapping,
  HighlightTag,
  PdfHighlight,
} from '../types/study';

interface DrivePageViewerProps {
  volumeCode: string | null;
  physicalPage: number | null;
  originPage?: number | null;
  materialCode?: string | null;
  topicId?: string | null;
  targetEndPhysicalPage?: number | null;
  targetEndOriginPage?: number | null;
  rangeCaption?: string | null;
  onPageChange?: (physicalPage: number) => void;
  driveMappings: DriveFileMapping[];
  hasDriveToken: boolean;
  onAuthorizeDrive: () => void;
  onLocalPdfLoaded: (volumeCode: string) => void;
  onTextExtracted?: (text: string) => void;
  highlights?: PdfHighlight[];
  onSaveHighlight?: (highlight: PdfHighlight) => Promise<void>;
  onDeleteHighlight?: (highlightId: string) => Promise<void>;
  enableKeyboardNav?: boolean;
}

type PdfVisualFilter = 'normal' | 'sepia' | 'night';

const TAG_META: Record<
  HighlightTag,
  { label: string; badgeClass: string; buttonClass: string }
> = {
  regra_chave: {
    label: 'Regra-chave',
    badgeClass:
      'bg-[#FEF3C7] dark:bg-amber-900/50 border-[#F59E0B]/50 text-[#92400E] dark:text-amber-200',
    buttonClass: 'border-[#F59E0B] bg-[#FFFBEB] dark:bg-amber-950/60 text-[#92400E] dark:text-amber-200',
  },
  excecao: {
    label: 'Exceção',
    badgeClass:
      'bg-[#FEE2E2] dark:bg-rose-900/50 border-[#EF4444]/50 text-[#991B1B] dark:text-rose-200',
    buttonClass: 'border-[#EF4444] bg-[#FEF2F2] dark:bg-rose-950/60 text-[#991B1B] dark:text-rose-200',
  },
  prazo_artigo: {
    label: 'Prazo / Artigo',
    badgeClass:
      'bg-[#DBEAFE] dark:bg-sky-900/50 border-[#3B82F6]/50 text-[#1E3A8A] dark:text-sky-200',
    buttonClass: 'border-[#3B82F6] bg-[#EFF6FF] dark:bg-sky-950/60 text-[#1E3A8A] dark:text-sky-200',
  },
};

function splitIntoHighlightableChunks(text: string): string[] {
  if (!text.trim()) return [];
  // Split cleanly into readable sentences / legal clauses between 30 and 380 chars
  const rawParts = text
    .split(/(?<=[.;:?!])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9])/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 20);

  const merged: string[] = [];
  let current = '';
  for (const part of rawParts) {
    if ((current + ' ' + part).trim().length <= 260) {
      current = (current + ' ' + part).trim();
    } else {
      if (current) merged.push(current);
      current = part.slice(0, 480);
    }
  }
  if (current) merged.push(current);
  return merged.slice(0, 35);
}

export const DrivePageViewer: React.FC<DrivePageViewerProps> = ({
  volumeCode,
  physicalPage,
  originPage,
  materialCode,
  topicId,
  targetEndPhysicalPage,
  targetEndOriginPage,
  rangeCaption,
  onPageChange,
  driveMappings,
  hasDriveToken,
  onAuthorizeDrive,
  onLocalPdfLoaded,
  onTextExtracted,
  highlights = [],
  onSaveHighlight,
  onDeleteHighlight,
  enableKeyboardNav = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [currentPhysicalPage, setCurrentPhysicalPage] = useState<number>(physicalPage ?? 1);
  const [totalPages, setTotalPages] = useState<number | null>(null);
  const [scale, setScale] = useState<number>(1.25);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState<string>('');
  const [showHighlightStudio, setShowHighlightStudio] = useState<boolean>(false);
  const [pdfFilter, setPdfFilter] = useState<PdfVisualFilter>('normal');

  // Highlight editor state
  const [draftQuote, setDraftQuote] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [draftTag, setDraftTag] = useState<HighlightTag>('regra_chave');
  const [savingHighlight, setSavingHighlight] = useState(false);

  useEffect(() => {
    if (physicalPage && physicalPage >= 1) {
      setCurrentPhysicalPage(physicalPage);
    }
  }, [physicalPage, volumeCode]);

  const mapping = driveMappings.find((m) => m.volumeCode === volumeCode);
  const isAvailable = mapping?.status === 'conectado';

  const goToPhysicalPage = (nextPage: number) => {
    const clamped = Math.max(1, totalPages ? Math.min(totalPages, nextPage) : nextPage);
    setCurrentPhysicalPage(clamped);
    onPageChange?.(clamped);
  };

  // Optional keyboard shortcuts (ArrowLeft / ArrowRight) when not typing in an input
  useEffect(() => {
    if (!enableKeyboardNav || !isAvailable) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToPhysicalPage(currentPhysicalPage - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToPhysicalPage(currentPhysicalPage + 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enableKeyboardNav, isAvailable, currentPhysicalPage, totalPages]);

  useEffect(() => {
    let cancelled = false;
    async function loadAndRender() {
      if (!volumeCode || !isAvailable || !canvasRef.current) return;
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await renderPhysicalPageToCanvas(
          volumeCode,
          currentPhysicalPage,
          canvasRef.current,
          driveMappings,
          scale,
        );
        if (cancelled) return;
        setTotalPages(res.totalPages);
        setExtractedText(res.extractedText);
        onTextExtracted?.(res.extractedText);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Não foi possível renderizar esta página física.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadAndRender();
    return () => {
      cancelled = true;
    };
  }, [volumeCode, currentPhysicalPage, scale, isAvailable, driveMappings, onTextExtracted]);

  const handleLocalUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !volumeCode) return;
    const buf = await file.arrayBuffer();
    registerLocalVolumeBytes(volumeCode, new Uint8Array(buf));
    onLocalPdfLoaded(volumeCode);
  };

  const chunks = useMemo(() => splitIntoHighlightableChunks(extractedText), [extractedText]);

  const relativeOriginPage =
    originPage && physicalPage
      ? Math.max(1, originPage + (currentPhysicalPage - physicalPage))
      : originPage ?? null;

  const pageHighlights = useMemo(
    () =>
      highlights.filter(
        (h) =>
          h.volumeCode === volumeCode &&
          (h.physicalPage === currentPhysicalPage || (topicId && h.topicId === topicId)),
      ),
    [highlights, volumeCode, currentPhysicalPage, topicId],
  );

  const currentPageHighlightsCount = useMemo(
    () =>
      highlights.filter(
        (h) => h.volumeCode === volumeCode && h.physicalPage === currentPhysicalPage,
      ).length,
    [highlights, volumeCode, currentPhysicalPage],
  );

  const handleCaptureSelection = () => {
    const sel = window.getSelection()?.toString().trim();
    if (sel && sel.length >= 6) {
      setDraftQuote(sel.slice(0, 1200));
    }
  };

  const handleSaveNewHighlight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveHighlight || !volumeCode || draftQuote.trim().length < 4 || savingHighlight) return;
    setSavingHighlight(true);
    try {
      const hl: PdfHighlight = {
        id: `hl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        topicId: topicId || 'GERAL',
        materialCode: materialCode ?? null,
        volumeCode,
        originPage: relativeOriginPage,
        physicalPage: currentPhysicalPage,
        quote: draftQuote.trim().slice(0, 1400),
        note: draftNote.trim().slice(0, 480),
        tag: draftTag,
        createdAt: new Date().toISOString(),
      };
      await onSaveHighlight(hl);
      setDraftQuote('');
      setDraftNote('');
    } finally {
      setSavingHighlight(false);
    }
  };

  const cyclePdfFilter = () => {
    setPdfFilter((prev) =>
      prev === 'normal' ? 'sepia' : prev === 'sepia' ? 'night' : 'normal',
    );
  };

  if (!volumeCode) {
    return (
      <div className="p-4 rounded border border-[#E5E7EB] dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-800 text-xs text-[#4B5563] dark:text-slate-300">
        Este tópico utiliza vídeo-aula ou texto normativo externo sem volume PDF vinculado diretamente.
      </div>
    );
  }

  const reachedTargetEnd =
    Boolean(targetEndPhysicalPage) && currentPhysicalPage >= (targetEndPhysicalPage ?? 0);

  const canvasFilterStyle: React.CSSProperties =
    pdfFilter === 'sepia'
      ? { filter: 'sepia(0.28) brightness(0.95) contrast(1.02)' }
      : pdfFilter === 'night'
        ? { filter: 'invert(0.88) hue-rotate(180deg) contrast(0.94)' }
        : {};

  return (
    <div className="border border-[#E5E7EB] dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 overflow-hidden">
      {/* Toolbar */}
      <div className="px-3 sm:px-4 py-2.5 bg-[#F1F5F9] dark:bg-slate-800 border-b border-[#E5E7EB] dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-[#111827] dark:text-slate-100 font-mono tabular-nums">
          Vol. {volumeCode}
          {materialCode ? ` · ${materialCode}` : ''}
          {relativeOriginPage ? ` · p. apostila ${relativeOriginPage}` : ''}
          {targetEndOriginPage ? ` (meta p. ${targetEndOriginPage})` : ''}
          {` · p. física ${currentPhysicalPage}`}
          {totalPages ? ` / ${totalPages}` : ''}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={currentPhysicalPage <= 1 || !isAvailable}
            onClick={() => goToPhysicalPage(currentPhysicalPage - 1)}
            className="p-1.5 rounded border border-[#E5E7EB] dark:border-slate-600 bg-white dark:bg-slate-900 text-[#111827] dark:text-slate-100 disabled:opacity-40 hover:bg-[#FAF9F6] dark:hover:bg-slate-700"
            title="Página física anterior (seta ←)"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!isAvailable}
            onClick={() => goToPhysicalPage(currentPhysicalPage + 1)}
            className="p-1.5 rounded border border-[#E5E7EB] dark:border-slate-600 bg-white dark:bg-slate-900 text-[#111827] dark:text-slate-100 disabled:opacity-40 hover:bg-[#FAF9F6] dark:hover:bg-slate-700"
            title="Próxima página física (seta →)"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.75, s - 0.2))}
            className="p-1.5 rounded border border-[#E5E7EB] dark:border-slate-600 bg-white dark:bg-slate-900 text-[#111827] dark:text-slate-100 hover:bg-[#FAF9F6] dark:hover:bg-slate-700"
            title="Diminuir zoom"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.2, s + 0.2))}
            className="p-1.5 rounded border border-[#E5E7EB] dark:border-slate-600 bg-white dark:bg-slate-900 text-[#111827] dark:text-slate-100 hover:bg-[#FAF9F6] dark:hover:bg-slate-700"
            title="Aumentar zoom"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={cyclePdfFilter}
            className={`px-2 py-1 rounded border text-xs inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
              pdfFilter !== 'normal'
                ? 'border-[#1E3A8A] dark:border-sky-500 bg-[#EFF6FF] dark:bg-sky-950/60 text-[#1E3A8A] dark:text-sky-200'
                : 'border-[#E5E7EB] dark:border-slate-600 bg-white dark:bg-slate-900 text-[#111827] dark:text-slate-100 hover:bg-[#FAF9F6] dark:hover:bg-slate-700'
            }`}
            title="Alternar filtro visual do PDF para leitura noturna"
          >
            <Moon className="w-3.5 h-3.5" />
            <span>
              {pdfFilter === 'normal'
                ? 'Papel'
                : pdfFilter === 'sepia'
                  ? 'Sépia'
                  : 'Noturno'}
            </span>
          </button>

          {onSaveHighlight && (
            <button
              type="button"
              onClick={() => setShowHighlightStudio((v) => !v)}
              className={`px-2.5 py-1 rounded border text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                showHighlightStudio
                  ? 'border-[#D97706] bg-[#FEF3C7] dark:bg-amber-900/60 text-[#92400E] dark:text-amber-100'
                  : 'border-[#E5E7EB] dark:border-slate-600 bg-white dark:bg-slate-900 text-[#111827] dark:text-slate-100 hover:bg-[#FAF9F6] dark:hover:bg-slate-700'
              }`}
            >
              <Highlighter className="w-3.5 h-3.5 text-[#D97706] dark:text-amber-400" />
              <span>
                Grifar PDF{currentPageHighlightsCount > 0 ? ` (${currentPageHighlightsCount})` : ''}
              </span>
            </button>
          )}
        </div>
      </div>

      {(rangeCaption || reachedTargetEnd) && (
        <div className="px-4 py-2 bg-[#FAF9F6] dark:bg-slate-900/80 border-b border-[#E5E7EB] dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs">
          {rangeCaption && <span className="text-[#374151] dark:text-slate-300">{rangeCaption}</span>}
          {reachedTargetEnd && (
            <span className="font-medium text-[#15803D] dark:text-emerald-400">
              Meta de leitura atingida — você pode avançar para a próxima etapa.
            </span>
          )}
        </div>
      )}

      {/* Viewer Body */}
      <div className="p-4 bg-[#FAF9F6] dark:bg-slate-950 flex flex-col items-center justify-center min-h-[300px]">
        {!isAvailable ? (
          <div className="max-w-md text-center space-y-3 py-6">
            <p className="text-sm font-medium text-[#111827] dark:text-slate-100">
              Leitor sob demanda pronto para o Volume {volumeCode}
            </p>
            <p className="text-xs text-[#4B5563] dark:text-slate-400 leading-relaxed">
              {hasDriveToken
                ? `O arquivo esperado (${mapping?.expectedFileName ?? `Vol. ${volumeCode}`}) não foi localizado na pasta Google Ai Studio/Arquivos.`
                : 'Conecte o Google Drive para abrir automaticamente esta página física da pasta Google Ai Studio/Arquivos.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={onAuthorizeDrive}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-[#1E3A8A] dark:bg-sky-600 text-white text-xs font-medium hover:bg-[#172554] dark:hover:bg-sky-500"
              >
                <FolderSync className="w-3.5 h-3.5" />
                {hasDriveToken ? 'Reescanear Google Drive' : 'Conectar Google Drive'}
              </button>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-[#E5E7EB] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#111827] dark:text-slate-100 cursor-pointer hover:bg-[#F1F5F9] dark:hover:bg-slate-800">
                <Upload className="w-3.5 h-3.5" />
                <span>Carregar Vol. {volumeCode} local (salvo offline)</span>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={handleLocalUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        ) : (
          <div className="w-full flex flex-col items-center space-y-4">
            {loading && (
              <div className="inline-flex items-center gap-2 text-xs text-[#1E3A8A] dark:text-sky-300 py-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Carregando página física {currentPhysicalPage} do Volume {volumeCode}...</span>
              </div>
            )}
            {errorMsg && (
              <div className="p-3 rounded bg-[#FEF2F2] dark:bg-red-950/50 border border-[#FECACA] dark:border-red-800 text-xs text-[#B91C1C] dark:text-red-300">
                {errorMsg}
              </div>
            )}
            <div className="w-full overflow-x-auto flex justify-center">
              <canvas
                ref={canvasRef}
                style={canvasFilterStyle}
                className="border border-[#E5E7EB] dark:border-slate-700 bg-white shadow-sm max-w-full h-auto rounded-sm transition-all"
              />
            </div>

            {/* Interactive Highlighting Studio */}
            {showHighlightStudio && onSaveHighlight && (
              <div className="w-full rounded-lg border border-[#F59E0B]/50 dark:border-amber-700/70 bg-white dark:bg-slate-900 p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E5E7EB] dark:border-slate-800 pb-3">
                  <div>
                    <div className="text-xs font-semibold text-[#92400E] dark:text-amber-300 flex items-center gap-1.5">
                      <Highlighter className="w-3.5 h-3.5" />
                      Grifar trechos desta página (prioridade máxima nos resumos e revisões IA)
                    </div>
                    <p className="text-[11px] text-[#6B7280] dark:text-slate-400 mt-0.5">
                      Clique em qualquer trecho extraído abaixo ou selecione/digite a frase-chave para marcar.
                    </p>
                  </div>
                </div>

                {chunks.length > 0 && (
                  <div
                    onMouseUp={handleCaptureSelection}
                    className="space-y-1.5 max-h-52 overflow-y-auto pr-1"
                  >
                    <div className="text-[11px] font-mono uppercase tracking-wide text-[#6B7280] dark:text-slate-400 flex items-center gap-1">
                      <FileText className="w-3 h-3" />
                      Texto da página (clique no bloco para copiar para o grifo):
                    </div>
                    {chunks.map((chunk, idx) => {
                      const alreadySaved = pageHighlights.some(
                        (h) => h.quote.includes(chunk.slice(0, 40)),
                      );
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setDraftQuote(chunk)}
                          className={`w-full text-left p-2.5 rounded border text-xs leading-relaxed transition-colors ${
                            alreadySaved
                              ? 'bg-[#FEF3C7]/70 dark:bg-amber-900/30 border-[#F59E0B]/60 text-[#111827] dark:text-amber-100'
                              : 'bg-[#FAF9F6] dark:bg-slate-800/70 border-[#E5E7EB] dark:border-slate-700 text-[#374151] dark:text-slate-200 hover:bg-[#FEF9C3] dark:hover:bg-amber-950/40'
                          }`}
                        >
                          {chunk}
                        </button>
                      );
                    })}
                  </div>
                )}

                <form onSubmit={handleSaveNewHighlight} className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-[#374151] dark:text-slate-300">
                      Etiqueta:
                    </span>
                    {(['regra_chave', 'excecao', 'prazo_artigo'] as HighlightTag[]).map((tagKey) => (
                      <button
                        key={tagKey}
                        type="button"
                        onClick={() => setDraftTag(tagKey)}
                        className={`px-2.5 py-1 rounded border text-xs font-medium transition-colors ${
                          draftTag === tagKey
                            ? TAG_META[tagKey].buttonClass
                            : 'border-[#E5E7EB] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#4B5563] dark:text-slate-300'
                        }`}
                      >
                        {TAG_META[tagKey].label}
                      </button>
                    ))}
                  </div>

                  <textarea
                    rows={3}
                    value={draftQuote}
                    onChange={(e) => setDraftQuote(e.target.value)}
                    placeholder="Trecho grifado da página (clique num bloco acima ou cole/digite aqui)..."
                    className="w-full p-2.5 rounded border border-[#D1D5DB] dark:border-slate-700 bg-[#FAF9F6] dark:bg-slate-950 text-xs text-[#111827] dark:text-slate-100"
                  />

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={draftNote}
                      onChange={(e) => setDraftNote(e.target.value)}
                      placeholder="Nota pessoal curta (opcional, ex.: cai muito em pegadinha)..."
                      className="flex-1 px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#111827] dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={savingHighlight || draftQuote.trim().length < 4}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-[#D97706] text-white text-xs font-medium hover:bg-[#B45309] disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {savingHighlight ? 'Salvando...' : 'Salvar grifo'}
                    </button>
                  </div>
                </form>

                {pageHighlights.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[#E5E7EB] dark:border-slate-800">
                    <div className="text-xs font-semibold text-[#111827] dark:text-slate-100">
                      Grifos salvos neste assunto / página ({pageHighlights.length})
                    </div>
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {pageHighlights.map((hl) => (
                        <div
                          key={hl.id}
                          className="p-2.5 rounded border border-[#E5E7EB] dark:border-slate-700 bg-[#FAF9F6] dark:bg-slate-800/70 flex items-start justify-between gap-2 text-xs"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${TAG_META[hl.tag].badgeClass}`}
                              >
                                {TAG_META[hl.tag].label}
                              </span>
                              <span className="font-mono text-[11px] text-[#6B7280] dark:text-slate-400">
                                {hl.materialCode ?? `Vol. ${hl.volumeCode}`} · p.{' '}
                                {hl.originPage ?? hl.physicalPage}
                              </span>
                            </div>
                            <p className="text-[#111827] dark:text-slate-100 leading-relaxed">
                              “{hl.quote}”
                            </p>
                            {hl.note && (
                              <p className="text-[#4B5563] dark:text-slate-400 italic">
                                Nota: {hl.note}
                              </p>
                            )}
                          </div>
                          {onDeleteHighlight && (
                            <button
                              type="button"
                              onClick={() => void onDeleteHighlight(hl.id)}
                              title="Remover grifo"
                              className="p-1 text-[#6B7280] hover:text-[#DC2626] dark:text-slate-400 dark:hover:text-red-400 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
