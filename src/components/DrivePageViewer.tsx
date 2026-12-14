import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderSync,
  Loader2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  registerLocalVolumeBytes,
  renderPhysicalPageToCanvas,
} from '../services/drivePdfService';
import type { DriveFileMapping } from '../types/study';

interface DrivePageViewerProps {
  volumeCode: string | null;
  physicalPage: number | null;
  originPage?: number | null;
  materialCode?: string | null;
  targetEndPhysicalPage?: number | null;
  targetEndOriginPage?: number | null;
  rangeCaption?: string | null;
  onPageChange?: (physicalPage: number) => void;
  driveMappings: DriveFileMapping[];
  hasDriveToken: boolean;
  onAuthorizeDrive: () => void;
  onLocalPdfLoaded: (volumeCode: string) => void;
  onTextExtracted?: (text: string) => void;
}

export const DrivePageViewer: React.FC<DrivePageViewerProps> = ({
  volumeCode,
  physicalPage,
  originPage,
  materialCode,
  targetEndPhysicalPage,
  targetEndOriginPage,
  rangeCaption,
  onPageChange,
  driveMappings,
  hasDriveToken,
  onAuthorizeDrive,
  onLocalPdfLoaded,
  onTextExtracted,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [currentPhysicalPage, setCurrentPhysicalPage] = useState<number>(physicalPage ?? 1);
  const [totalPages, setTotalPages] = useState<number | null>(null);
  const [scale, setScale] = useState<number>(1.25);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState<string>('');
  const [showText, setShowText] = useState<boolean>(false);

  useEffect(() => {
    if (physicalPage && physicalPage >= 1) {
      setCurrentPhysicalPage(physicalPage);
    }
  }, [physicalPage, volumeCode]);

  const mapping = driveMappings.find((m) => m.volumeCode === volumeCode);
  const isAvailable = mapping?.status === 'conectado';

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

  if (!volumeCode) {
    return (
      <div className="p-4 rounded border border-[#E5E7EB] bg-[#F1F5F9] text-xs text-[#4B5563]">
        Este tópico utiliza vídeo-aula ou texto normativo externo sem volume PDF vinculado diretamente.
      </div>
    );
  }

  const goToPhysicalPage = (nextPage: number) => {
    const clamped = Math.max(1, nextPage);
    setCurrentPhysicalPage(clamped);
    onPageChange?.(clamped);
  };

  const relativeOriginPage =
    originPage && physicalPage
      ? Math.max(1, originPage + (currentPhysicalPage - physicalPage))
      : originPage ?? null;
  const reachedTargetEnd =
    Boolean(targetEndPhysicalPage) && currentPhysicalPage >= (targetEndPhysicalPage ?? 0);

  return (
    <div className="border border-[#E5E7EB] rounded-lg bg-white overflow-hidden">
      {/* Toolbar */}
      <div className="px-4 py-2.5 bg-[#F1F5F9] border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-[#111827] font-mono tabular-nums">
          Vol. {volumeCode}
          {materialCode ? ` · ${materialCode}` : ''}
          {relativeOriginPage ? ` · p. apostila ${relativeOriginPage}` : ''}
          {targetEndOriginPage ? ` (meta até p. ${targetEndOriginPage})` : ''}
          {` · p. física ${currentPhysicalPage}`}
          {totalPages ? ` / ${totalPages}` : ''}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={currentPhysicalPage <= 1 || !isAvailable}
            onClick={() => goToPhysicalPage(currentPhysicalPage - 1)}
            className="p-1.5 rounded border border-[#E5E7EB] bg-white text-[#111827] disabled:opacity-40 hover:bg-[#FAF9F6]"
            title="Página física anterior"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!isAvailable}
            onClick={() => goToPhysicalPage(currentPhysicalPage + 1)}
            className="p-1.5 rounded border border-[#E5E7EB] bg-white text-[#111827] disabled:opacity-40 hover:bg-[#FAF9F6]"
            title="Próxima página física"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.75, s - 0.2))}
            className="p-1.5 rounded border border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#FAF9F6]"
            title="Diminuir zoom"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.2, s + 0.2))}
            className="p-1.5 rounded border border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#FAF9F6]"
            title="Aumentar zoom"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          {extractedText && (
            <button
              type="button"
              onClick={() => setShowText((v) => !v)}
              className="px-2 py-1 rounded border border-[#E5E7EB] bg-white text-xs text-[#111827] hover:bg-[#FAF9F6] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              {showText ? 'Ocultar texto' : 'Ver texto extraído'}
            </button>
          )}
        </div>
      </div>

      {(rangeCaption || reachedTargetEnd) && (
        <div className="px-4 py-2 bg-[#FAF9F6] border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-2 text-xs">
          {rangeCaption && <span className="text-[#374151]">{rangeCaption}</span>}
          {reachedTargetEnd && (
            <span className="font-medium text-[#15803D]">
              Meta de leitura atingida — você pode avançar para a próxima etapa.
            </span>
          )}
        </div>
      )}

      {/* Viewer Body */}
      <div className="p-4 bg-[#FAF9F6] flex flex-col items-center justify-center min-h-[300px]">
        {!isAvailable ? (
          <div className="max-w-md text-center space-y-3 py-6">
            <p className="text-sm font-medium text-[#111827]">
              Leitor sob demanda pronto para o Volume {volumeCode}
            </p>
            <p className="text-xs text-[#4B5563] leading-relaxed">
              {hasDriveToken
                ? `O arquivo esperado (${mapping?.expectedFileName ?? `Vol. ${volumeCode}`}) não foi localizado na pasta Google Ai Studio/Arquivos.`
                : 'Conecte o Google Drive para abrir automaticamente esta página física da pasta Google Ai Studio/Arquivos.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={onAuthorizeDrive}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#172554]"
              >
                <FolderSync className="w-3.5 h-3.5" />
                {hasDriveToken ? 'Reescanear Google Drive' : 'Conectar Google Drive'}
              </button>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-[#E5E7EB] bg-white text-xs text-[#111827] cursor-pointer hover:bg-[#F1F5F9]">
                <Upload className="w-3.5 h-3.5" />
                <span>Carregar Vol. {volumeCode} local (opcional)</span>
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
          <div className="w-full flex flex-col items-center space-y-3">
            {loading && (
              <div className="inline-flex items-center gap-2 text-xs text-[#1E3A8A] py-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Carregando página física {currentPhysicalPage} do Volume {volumeCode}...</span>
              </div>
            )}
            {errorMsg && (
              <div className="p-3 rounded bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                {errorMsg}
              </div>
            )}
            <div className="w-full overflow-x-auto flex justify-center">
              <canvas
                ref={canvasRef}
                className="border border-[#E5E7EB] bg-white shadow-sm max-w-full h-auto"
              />
            </div>
            {showText && extractedText && (
              <div className="w-full p-4 rounded border border-[#E5E7EB] bg-white text-xs text-[#374151] leading-relaxed max-h-64 overflow-y-auto whitespace-pre-wrap">
                {extractedText}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
