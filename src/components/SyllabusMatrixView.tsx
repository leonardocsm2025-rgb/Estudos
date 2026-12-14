import React, { useMemo, useState } from 'react';
import { AlertCircle, Link2, PauseCircle, PlayCircle, Search } from 'lucide-react';
import {
  AUXILIARY_CODES,
  GROUP_BY_CODE,
  INGESTION_REPORT,
  NORMATIVE_ALERTS,
  TOPICS_BY_FRONT_ORDERED,
} from '../data/canonicalRegistry';
import { ALL_FRONT_IDS, FRONT_METADATA } from '../data/canonicalRules';
import type { FrontId, StudyFormat, UserStudyState } from '../types/study';

interface SyllabusMatrixViewProps {
  state: UserStudyState;
  onToggleFrontActive: (frontId: FrontId) => void;
  onToggleFrontPaused: (frontId: FrontId) => void;
  onChangeFrontFormat: (frontId: FrontId, format: StudyFormat) => void;
  onLaunchTopicSession: (topicId: string, frontId: FrontId) => void;
}

export const SyllabusMatrixView: React.FC<SyllabusMatrixViewProps> = ({
  state,
  onToggleFrontActive,
  onToggleFrontPaused,
  onChangeFrontFormat,
  onLaunchTopicSession,
}) => {
  const [selectedFront, setSelectedFront] = useState<FrontId>('direito_trabalho');
  const [searchTerm, setSearchTerm] = useState('');
  const [showNormativePanel, setShowNormativePanel] = useState(false);

  const rows = TOPICS_BY_FRONT_ORDERED[selectedFront] ?? [];

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.id.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.groupCode.toLowerCase().includes(q) ||
        r.localizacao.toLowerCase().includes(q),
    );
  }, [rows, searchTerm]);

  const frontMeta = FRONT_METADATA[selectedFront];
  const isFrontActive = state.activeFronts.includes(selectedFront);
  const frontCursor = state.frontCursors[selectedFront];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl font-semibold text-[#111827]">
            Edital verticalizado e sequência dos 452 pontos
          </h1>
          <p className="text-xs sm:text-sm text-[#4B5563]">
            Edital 01/2022 Cargo 101 + Retificação Informática · {INGESTION_REPORT.totals.uniqueTopicIds} pontos únicos ({INGESTION_REPORT.totals.frontViewRows} linhas nas 8 frentes devido a {INGESTION_REPORT.totals.sharedLinks} vínculos compartilhados entre Administrativo e Legislação) · {INGESTION_REPORT.totals.canonicalGroups} grupos canônicos.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNormativePanel((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-[#E5E7EB] bg-white text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] self-start"
        >
          <AlertCircle className="w-4 h-4 text-[#B45309]" />
          {showNormativePanel ? 'Ocultar alertas e auxiliares' : 'Alertas normativos e 8 auxiliares'}
        </button>
      </div>

      {showNormativePanel && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 bg-white border border-[#E5E7EB] rounded-lg p-6">
          <div className="space-y-3">
            <h2 className="font-serif text-lg font-semibold text-[#111827]">
              Alertas normativos ({NORMATIVE_ALERTS.length})
            </h2>
            <ul className="space-y-2 text-xs text-[#374151]">
              {NORMATIVE_ALERTS.map((a) => (
                <li key={a.pontos} className="border-b border-[#F1F5F9] pb-2">
                  <span className="font-mono font-semibold text-[#B45309]">{a.pontos}: </span>
                  <span>{a.descricao}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-3">
            <h2 className="font-serif text-lg font-semibold text-[#111827]">
              Códigos auxiliares de acervo ({AUXILIARY_CODES.length})
            </h2>
            <ul className="space-y-2 text-xs text-[#374151]">
              {AUXILIARY_CODES.map((aux) => (
                <li key={aux.id} className="border-b border-[#F1F5F9] pb-2">
                  <span className="font-mono font-semibold text-[#1E3A8A]">{aux.id}</span> ·{' '}
                  <strong>{aux.assunto}</strong> — {aux.uso}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Discipline Selector Tabs */}
      <div className="flex flex-wrap gap-2">
        {ALL_FRONT_IDS.map((fid) => {
          const m = FRONT_METADATA[fid];
          const active = fid === selectedFront;
          const inCycle = state.activeFronts.includes(fid);
          return (
            <button
              key={fid}
              type="button"
              onClick={() => setSelectedFront(fid)}
              className={`px-3.5 py-2 rounded border text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white'
                  : 'bg-white border-[#E5E7EB] text-[#111827] hover:bg-[#F1F5F9]'
              }`}
            >
              <span>{m.shortLabel}</span>
              <span className="ml-1.5 font-mono opacity-80 tabular-nums">
                ({m.editalPointsCount})
              </span>
              {!inCycle && <span className="ml-1 opacity-70">· fora do ciclo</span>}
            </button>
          );
        })}
      </div>

      {/* Front Control Bar */}
      <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif text-xl font-semibold text-[#111827]">
              {frontMeta.label}
            </h2>
            <span className="text-xs font-mono text-[#6B7280]">
              Cursor atual: {frontCursor.currentTopicId}
            </span>
          </div>
          <p className="text-xs text-[#4B5563]">
            Entrada segura: {frontMeta.entrySourceDetail}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onToggleFrontActive(selectedFront)}
            className={`px-3 py-1.5 rounded border text-xs font-medium ${
              isFrontActive
                ? 'border-[#1E3A8A] bg-[#EEF2FF] text-[#1E3A8A]'
                : 'border-[#E5E7EB] bg-white text-[#111827]'
            }`}
          >
            {isFrontActive ? 'No ciclo ativo' : 'Adicionar ao ciclo (1–8)'}
          </button>

          {isFrontActive && (
            <button
              type="button"
              onClick={() => onToggleFrontPaused(selectedFront)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#E5E7EB] bg-white text-xs text-[#111827] hover:bg-[#F1F5F9]"
            >
              {frontCursor.paused ? (
                <>
                  <PlayCircle className="w-3.5 h-3.5 text-[#15803D]" />
                  Retomar frente
                </>
              ) : (
                <>
                  <PauseCircle className="w-3.5 h-3.5 text-[#B45309]" />
                  Pausar sem punição
                </>
              )}
            </button>
          )}

          <select
            aria-label="Formato da frente"
            value={frontCursor.preferredFormat}
            onChange={(e) =>
              onChangeFrontFormat(selectedFront, e.target.value as StudyFormat)
            }
            className="px-2.5 py-1.5 rounded border border-[#E5E7EB] bg-white text-xs text-[#111827]"
          >
            <option value="pdf">Formato: PDF</option>
            <option value="video">Formato: Vídeo</option>
            <option value="misto">Formato: Misto</option>
          </select>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Filtrar por código (M072.02), título ou apostila (G28, H06)..."
          className="w-full pl-10 pr-4 py-2.5 rounded border border-[#E5E7EB] bg-white text-sm text-[#111827]"
        />
      </div>

      {/* Ordered Syllabus Table */}
      <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
        <div className="divide-y divide-[#E5E7EB]">
          {filteredRows.map((row) => {
            const prog = state.topicProgress[row.id];
            const group = GROUP_BY_CODE[row.groupCode];
            const statusText = prog?.retained
              ? 'Retido'
              : prog?.theoryStudied
                ? 'Estudado (aguardando retenção)'
                : prog?.theoryPartialPage
                  ? `Parcial (p. ${prog.theoryPartialPage})`
                  : 'Não iniciado';

            return (
              <div
                key={`${row.frontId}_${row.groupCode}_${row.id}`}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[#FAF9F6]"
              >
                <div className="space-y-1 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-[#1E3A8A]">
                      {row.id}
                    </span>
                    <span className="font-mono text-[#6B7280]">
                      · {row.groupCode} ({group?.title})
                    </span>
                    {row.isSharedLink && (
                      <span className="inline-flex items-center gap-1 text-[#6B7280] font-medium">
                        <Link2 className="w-3 h-3" />
                        Vínculo compartilhado com Administrativo (contado 1x no consolidado)
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-medium text-[#111827]">{row.title}</div>
                  <div className="text-xs text-[#4B5563]">
                    {row.localizacao || 'Localização conforme grupo canônico'}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right text-xs font-mono tabular-nums">
                    <div
                      className={
                        prog?.retained
                          ? 'text-[#15803D] font-semibold'
                          : prog?.theoryStudied
                            ? 'text-[#1E3A8A]'
                            : 'text-[#6B7280]'
                      }
                    >
                      {statusText}
                    </div>
                    {prog && prog.practiceCount > 0 && (
                      <div className="text-[#6B7280]">
                        {prog.correctCount}/{prog.practiceCount} questões
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onLaunchTopicSession(row.id, selectedFront)}
                    className="px-3 py-1.5 rounded border border-[#E5E7EB] bg-white text-xs font-medium text-[#111827] hover:bg-[#F1F5F9]"
                  >
                    Abrir ponto
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
