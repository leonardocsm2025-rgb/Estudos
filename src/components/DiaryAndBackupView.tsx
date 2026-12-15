import React, { useState } from 'react';
import { Download, FileDiff, PlusCircle, RefreshCw, Upload } from 'lucide-react';
import {
  compareNewEditalText,
  exportDiaryJson,
  exportDiaryJsonl,
  parseImportPayload,
  type ImportPreviewSummary,
} from '../engine/diaryReducer';
import { formatDateBr } from '../engine/spacedRepetition';
import type { UserStudyState } from '../types/study';

interface DiaryAndBackupViewProps {
  state: UserStudyState;
  hasMoreEvents?: boolean;
  loadingMoreEvents?: boolean;
  onLoadMoreEvents?: () => Promise<void>;
  onEnsureAllEventsLoaded?: () => Promise<UserStudyState>;
  onImportConfirm: (preview: ImportPreviewSummary) => Promise<void>;
  onRetryPendingSync: () => Promise<void>;
  onOpenManualStudy?: () => void;
}

export const DiaryAndBackupView: React.FC<DiaryAndBackupViewProps> = ({
  state,
  hasMoreEvents = false,
  loadingMoreEvents = false,
  onLoadMoreEvents,
  onEnsureAllEventsLoaded,
  onImportConfirm,
  onRetryPendingSync,
  onOpenManualStudy,
}) => {
  const [exporting, setExporting] = useState(false);
  const [importText, setImportText] = useState('');
  const [importPreview, setImportPreview] = useState<ImportPreviewSummary | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importMessage, setImportMessage] = useState<string | null>(null);

  const [newEditalText, setNewEditalText] = useState('');
  const [editalDiff, setEditalDiff] = useState<ReturnType<typeof compareNewEditalText> | null>(
    null,
  );

  const triggerDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setImportText(text);
    setImportError(null);
    try {
      const preview = parseImportPayload(text, state);
      setImportPreview(preview);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Arquivo inválido.');
      setImportPreview(null);
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview) return;
    await onImportConfirm(importPreview);
    setImportMessage(
      `Importação aplicada: ${importPreview.newEvents.length} evento(s) novo(s), ${importPreview.duplicateKeysCount} duplicidade(s) ignorada(s).`,
    );
    setImportPreview(null);
    setImportText('');
  };

  const handleCompareEdital = (e: React.FormEvent) => {
    e.preventDefault();
    if (newEditalText.trim().length < 20) return;
    setEditalDiff(compareNewEditalText(newEditalText, state));
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl font-semibold text-[#111827]">
            Diário de Bordo, Backup e Migração de Edital
          </h1>
          <p className="text-xs sm:text-sm text-[#4B5563]">
            Revisão de estado <span className="font-mono">v{state.stateRevision}</span> ·{' '}
            {state.diaryEvents.length} evento(s) registrados · {state.pendingEvents.length} pendente(s) de envio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenManualStudy && (
            <button
              type="button"
              onClick={onOpenManualStudy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#172554] whitespace-nowrap"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              Registrar estudo avulso
            </button>
          )}
          {state.pendingEvents.length > 0 && (
            <button
              type="button"
              onClick={onRetryPendingSync}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-[#FFFBEB] border border-[#D97706] text-xs font-medium text-[#92400E]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reenviar pendentes ({state.pendingEvents.length})
            </button>
          )}
          <button
            type="button"
            disabled={exporting}
            onClick={async () => {
              setExporting(true);
              try {
                const fullState = onEnsureAllEventsLoaded
                  ? await onEnsureAllEventsLoaded()
                  : state;
                triggerDownload(
                  exportDiaryJson(fullState),
                  'estudos_trt_4_1_diario.json',
                  'application/json',
                );
              } finally {
                setExporting(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-[#E5E7EB] bg-white text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Preparando...' : 'Exportar JSON'}
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={async () => {
              setExporting(true);
              try {
                const fullState = onEnsureAllEventsLoaded
                  ? await onEnsureAllEventsLoaded()
                  : state;
                triggerDownload(
                  exportDiaryJsonl(fullState),
                  'estudos_trt_4_1_eventos.jsonl',
                  'application/x-ndjson',
                );
              } finally {
                setExporting(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-[#E5E7EB] bg-white text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Preparando...' : 'Exportar JSONL'}
          </button>
        </div>
      </div>

      {/* Audit Log */}
      <section className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 bg-[#FAF9F6] border-b border-[#E5E7EB] font-serif text-lg font-semibold text-[#111827]">
          Linha do tempo auditável ({state.diaryEvents.length})
        </div>
        {state.diaryEvents.length === 0 ? (
          <div className="p-6 text-xs text-[#6B7280]">
            Nenhum evento registrado ainda no diário ativo.
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {state.diaryEvents.map((ev) => (
              <div
                key={ev.idempotencyKey}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="font-medium text-[#111827]">{ev.summary}</div>
                  <div className="font-mono text-[#6B7280]">
                    {ev.type.toUpperCase()} · {ev.topicIds.join(', ') || 'Geral'} · chave:{' '}
                    {ev.idempotencyKey}
                  </div>
                </div>
                <div className="font-mono text-[#4B5563] text-right shrink-0">
                  <div>{formatDateBr(ev.occurredAt)}</div>
                  <div>{ev.syncStatus}</div>
                </div>
              </div>
            ))}
            {hasMoreEvents && onLoadMoreEvents && (
              <div className="p-4 text-center bg-[#FAF9F6]">
                <button
                  type="button"
                  disabled={loadingMoreEvents}
                  onClick={() => void onLoadMoreEvents()}
                  className="px-4 py-2 rounded border border-[#E5E7EB] bg-white text-xs font-medium text-[#1E3A8A] hover:bg-[#F1F5F9] disabled:opacity-60"
                >
                  {loadingMoreEvents
                    ? 'Carregando registros anteriores...'
                    : 'Carregar registros anteriores'}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Import + New Edital Comparator */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#E5E7EB] rounded-lg p-6 space-y-4">
          <h2 className="font-serif text-xl font-semibold text-[#111827] flex items-center gap-2">
            <Upload className="w-4 h-4 text-[#1E3A8A]" />
            Importar backup (JSON ou JSONL)
          </h2>
          <p className="text-xs text-[#4B5563]">
            Chaves idempotentes já processadas são ignoradas automaticamente para impedir duplicação.
          </p>
          <input
            type="file"
            accept=".json,.jsonl,application/json"
            onChange={handleFileImport}
            className="text-xs text-[#4B5563]"
          />
          <textarea
            rows={4}
            value={importText}
            onChange={(e) => {
              setImportText(e.target.value);
              try {
                if (e.target.value.trim()) {
                  setImportPreview(parseImportPayload(e.target.value, state));
                  setImportError(null);
                }
              } catch (err) {
                setImportError(err instanceof Error ? err.message : 'Formato inválido.');
              }
            }}
            placeholder="Ou cole aqui o JSON / JSONL exportado..."
            className="w-full p-3 rounded border border-[#D1D5DB] font-mono text-xs"
          />
          {importError && (
            <div className="p-2.5 rounded bg-[#FEF2F2] text-xs text-[#B91C1C]">{importError}</div>
          )}
          {importMessage && (
            <div className="p-2.5 rounded bg-[#F0FDF4] text-xs text-[#166534]">{importMessage}</div>
          )}
          {importPreview && (
            <div className="p-3.5 rounded bg-[#FAF9F6] border border-[#E5E7EB] space-y-2 text-xs">
              <div>
                <strong>Prévia:</strong> {importPreview.newEvents.length} evento(s) novo(s) ·{' '}
                {importPreview.duplicateKeysCount} já existente(s).
              </div>
              <button
                type="button"
                onClick={handleConfirmImport}
                className="px-4 py-1.5 rounded bg-[#1E3A8A] text-white font-medium hover:bg-[#172554]"
              >
                Confirmar mesclagem segura
              </button>
            </div>
          )}
        </section>

        <section className="bg-white border border-[#E5E7EB] rounded-lg p-6 space-y-4">
          <h2 className="font-serif text-xl font-semibold text-[#111827] flex items-center gap-2">
            <FileDiff className="w-4 h-4 text-[#1E3A8A]" />
            Comparador de novo edital (migração sem apagar histórico)
          </h2>
          <p className="text-xs text-[#4B5563]">
            Cole o conteúdo programático de um novo edital para classificar tópicos em mantido, alterado, novo ou retirado preservando seus pontos já estudados.
          </p>
          <form onSubmit={handleCompareEdital} className="space-y-3">
            <textarea
              rows={4}
              value={newEditalText}
              onChange={(e) => setNewEditalText(e.target.value)}
              placeholder="Cole aqui os tópicos do novo edital..."
              className="w-full p-3 rounded border border-[#D1D5DB] text-xs"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#172554]"
            >
              Comparar com a base TRT-MG 2022 (452 pontos)
            </button>
          </form>

          {editalDiff && (
            <div className="space-y-3 pt-2">
              <div className="text-xs font-mono text-[#111827]">
                Mantidos: {editalDiff.summary.mantido} · Alterados: {editalDiff.summary.alterado} · Novos: {editalDiff.summary.novo} · Retirados: {editalDiff.summary.retirado}
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-[#F1F5F9] border border-[#E5E7EB] rounded text-xs">
                {editalDiff.rows.slice(0, 40).map((r) => (
                  <div key={r.topicId} className="p-2.5 flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-[#1E3A8A]">{r.topicId}</span> ·{' '}
                      <span>{r.title}</span>
                      <div className="text-[#6B7280]">{r.note}</div>
                    </div>
                    <span className="font-mono uppercase text-[10px] text-[#4B5563] shrink-0">
                      {r.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
