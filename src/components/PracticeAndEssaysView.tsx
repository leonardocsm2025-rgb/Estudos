import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  PenTool,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  CADERNO_101,
  CANONICAL_TOPICS,
  INCIDENCE_SERIES,
  LBI_ITEMS,
  QUESTION_RECORDS,
} from '../data/canonicalRegistry';
import { formatDateBr, getTodaySaoPaulo, addDaysSaoPaulo } from '../engine/spacedRepetition';
import { requestDoubtExplanation, requestEssayGrade } from '../services/apiClient';
import {
  countCanonicalQuestionsForTopic,
  getHighlightsForTopic,
  toHighlightPromptItems,
} from '../services/reviewSummaryHelper';
import type {
  DriveFileMapping,
  DoubtEntry,
  ErrorNotebookEntry,
  EssayRecord,
  FrontId,
  PdfHighlight,
  UserStudyState,
} from '../types/study';
import { DrivePageViewer } from './DrivePageViewer';
import { MarkdownRenderer } from './MarkdownRenderer';
import { WeakSpotQuestionLab } from './WeakSpotQuestionLab';

interface PracticeAndEssaysViewProps {
  state: UserStudyState;
  driveMappings: DriveFileMapping[];
  hasDriveToken: boolean;
  onAuthorizeDrive: () => void;
  onLocalPdfLoaded: (volumeCode: string) => void;
  onSaveErrorEntry: (entry: ErrorNotebookEntry) => Promise<void>;
  onToggleErrorResolved: (entry: ErrorNotebookEntry) => Promise<void>;
  onSaveDoubt: (doubt: DoubtEntry) => Promise<void>;
  onSaveEssay: (essay: EssayRecord) => Promise<void>;
  onSaveHighlight?: (highlight: PdfHighlight) => Promise<void>;
  onDeleteHighlight?: (highlightId: string) => Promise<void>;
  onRecordPracticeBatch: (input: {
    topicId: string;
    total: number;
    correct: number;
    note: string;
  }) => Promise<void>;
  onEnsureDoubtsLoaded?: () => Promise<void>;
  onEnsureEssaysLoaded?: () => Promise<void>;
}

type PracticeTab = 'banco' | 'ineditas_ia' | 'caderno101' | 'erros' | 'redacao';

export const PracticeAndEssaysView: React.FC<PracticeAndEssaysViewProps> = ({
  state,
  driveMappings,
  hasDriveToken,
  onAuthorizeDrive,
  onLocalPdfLoaded,
  onSaveErrorEntry,
  onToggleErrorResolved,
  onSaveDoubt,
  onSaveEssay,
  onSaveHighlight,
  onDeleteHighlight,
  onRecordPracticeBatch,
  onEnsureDoubtsLoaded,
  onEnsureEssaysLoaded,
}) => {
  const [tab, setTab] = useState<PracticeTab>('banco');
  const [search, setSearch] = useState('');
  const [showCadernoViewer, setShowCadernoViewer] = useState<number | null>(null);
  const [aiTopicFilterMode, setAiTopicFilterMode] = useState<'sem_banco' | 'todos'>('sem_banco');
  const [aiQuestionTopicId, setAiQuestionTopicId] = useState<string>(() => {
    const firstZero = CANONICAL_TOPICS.find((t) => countCanonicalQuestionsForTopic(t.id) === 0);
    return firstZero?.id ?? 'M067.01';
  });

  useEffect(() => {
    if (tab === 'erros') {
      void onEnsureDoubtsLoaded?.();
    } else if (tab === 'redacao') {
      void onEnsureEssaysLoaded?.();
    }
  }, [tab, onEnsureDoubtsLoaded, onEnsureEssaysLoaded]);

  // Quick batch practice form
  const [batchTopicId, setBatchTopicId] = useState('M067.01');
  const [batchTotal, setBatchTotal] = useState(5);
  const [batchCorrect, setBatchCorrect] = useState(4);
  const [batchSavedMsg, setBatchSavedMsg] = useState<string | null>(null);

  // Error notebook form
  const [errTopicId, setErrTopicId] = useState('M067.01');
  const [errQuestionId, setErrQuestionId] = useState('');
  const [errCause, setErrCause] = useState<ErrorNotebookEntry['cause']>('lacuna_base');
  const [errSummary, setErrSummary] = useState('');
  const [errRule, setErrRule] = useState('');

  // Doubt / Gemini explanation form
  const [doubtTopicId, setDoubtTopicId] = useState('M067.01');
  const [doubtText, setDoubtText] = useState('');
  const [doubtLoading, setDoubtLoading] = useState(false);
  const [doubtError, setDoubtError] = useState<string | null>(null);
  const [matchedSavedDoubt, setMatchedSavedDoubt] = useState<DoubtEntry | null>(null);

  // Essay workshop
  const [essayPrompt, setEssayPrompt] = useState(
    'O papel da Justiça do Trabalho na promoção da acessibilidade e do trabalho decente na era digital',
  );
  const [essayTitle, setEssayTitle] = useState('');
  const [essayBody, setEssayBody] = useState('');
  const [essayMinutes, setEssayMinutes] = useState(45);
  const [parentEssayId, setParentEssayId] = useState<string | null>(null);
  const [essayLoading, setEssayLoading] = useState(false);
  const [essayError, setEssayError] = useState<string | null>(null);

  const estimatedLines = useMemo(() => {
    if (!essayBody.trim()) return 0;
    const explicitLines = essayBody.split(/\r?\n/);
    return explicitLines.reduce(
      (acc, line) => acc + Math.max(1, Math.ceil(line.length / 68)),
      0,
    );
  }, [essayBody]);

  const filteredQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? QUESTION_RECORDS.filter(
          (r) =>
            r.id.toLowerCase().includes(q) ||
            r.bankLabel.toLowerCase().includes(q) ||
            r.groups.some((g) => g.toLowerCase().includes(q)) ||
            String(r.year).includes(q),
        )
      : QUESTION_RECORDS;
    return list.slice(0, 60);
  }, [search]);

  const handleBatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onRecordPracticeBatch({
      topicId: batchTopicId,
      total: batchTotal,
      correct: Math.min(batchTotal, batchCorrect),
      note: `Bateria de questões em ${batchTopicId}`,
    });
    setBatchSavedMsg(
      `Registrado: ${Math.min(batchTotal, batchCorrect)}/${batchTotal} acertos em ${batchTopicId}.`,
    );
  };

  const handleAddError = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!errSummary.trim()) return;
    const today = getTodaySaoPaulo();
    const entry: ErrorNotebookEntry = {
      id: `err_${Date.now()}`,
      topicId: errTopicId,
      questionId: errQuestionId.trim() || 'Manual',
      sourceRef: errTopicId,
      cause: errCause,
      summary: errSummary.trim(),
      decisiveRule: errRule.trim() || 'Revisar regra central antes da próxima bateria.',
      resolved: false,
      createdAt: new Date().toISOString(),
      nextReviewDate: addDaysSaoPaulo(today, 2),
    };
    await onSaveErrorEntry(entry);
    setErrSummary('');
    setErrRule('');
    setErrQuestionId('');
  };

  const handleAskDoubt = async (e?: React.FormEvent, forceRegenerate = false) => {
    e?.preventDefault();
    const cleaned = doubtText.trim();
    if (!cleaned || doubtLoading) return;

    const normalizedQuestion = cleaned.toLowerCase().replace(/\s+/g, ' ');
    const existingDoubt = state.doubts.find(
      (d) =>
        d.topicId === doubtTopicId &&
        d.question.trim().toLowerCase().replace(/\s+/g, ' ') === normalizedQuestion,
    );

    if (existingDoubt && !forceRegenerate) {
      setMatchedSavedDoubt(existingDoubt);
      setDoubtError(null);
      return;
    }

    setMatchedSavedDoubt(null);
    setDoubtLoading(true);
    setDoubtError(null);
    try {
      const topic = CANONICAL_TOPICS.find((t) => t.id === doubtTopicId);
      const topicHighlights = getHighlightsForTopic(state, doubtTopicId);
      const res = await requestDoubtExplanation({
        topicId: doubtTopicId,
        topicTitle: topic?.title ?? doubtTopicId,
        frontLabel: topic?.primaryFrontId ?? 'direito_trabalho',
        question: cleaned,
        sourceRef: topic?.localizacao ?? 'Edital TRT3',
        highlights: toHighlightPromptItems(topicHighlights),
      });
      const doubt: DoubtEntry = {
        id: `dbt_${Date.now()}`,
        topicId: doubtTopicId,
        frontId: (topic?.primaryFrontId ?? 'direito_trabalho') as FrontId,
        question: cleaned,
        sourceRef: topic?.localizacao ?? 'Edital TRT3',
        aiExplanation: res.explanation,
        resolved: false,
        createdAt: new Date().toISOString(),
      };
      await onSaveDoubt(doubt);
      setDoubtText('');
    } catch (err) {
      setDoubtError(
        err instanceof Error ? err.message : 'Erro ao consultar tutoria de dúvidas.',
      );
    } finally {
      setDoubtLoading(false);
    }
  };

  const handleSubmitEssay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (essayLoading) return;
    if (!essayTitle.trim() || essayBody.trim().length < 50) {
      setEssayError('Informe título e um texto dissertativo completo antes de corrigir.');
      return;
    }
    setEssayLoading(true);
    setEssayError(null);
    try {
      const graded = await requestEssayGrade({
        promptTitle: essayPrompt,
        userTitle: essayTitle.trim(),
        bodyText: essayBody.trim(),
        lineCount: Math.max(1, estimatedLines),
      });
      const prevVersion = parentEssayId
        ? state.essays.find((es) => es.id === parentEssayId)?.version ?? 1
        : 0;
      const record: EssayRecord = {
        id: `red_${Date.now()}`,
        topicId: 'M132.02',
        promptTitle: essayPrompt,
        userTitle: essayTitle.trim(),
        bodyText: essayBody.trim(),
        lineCount: Math.max(1, estimatedLines),
        durationMinutes: essayMinutes,
        version: prevVersion + 1,
        parentEssayId,
        scores: graded.scores,
        totalScore: graded.totalScore,
        feedback: graded.feedback,
        rewriteFocus: graded.rewriteFocus,
        isEstimatedByApp: true,
        createdAt: new Date().toISOString(),
      };
      await onSaveEssay(record);
      setParentEssayId(null);
    } catch (err) {
      setEssayError(err instanceof Error ? err.message : 'Erro ao corrigir redação.');
    } finally {
      setEssayLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="space-y-1">
        <h1 className="font-serif text-3xl font-semibold text-[#111827]">
          Questões, Caderno 101, Erros e Redação
        </h1>
        <p className="text-xs sm:text-sm text-[#4B5563]">
          2.615 questões mapeadas · Caderno 101 FUMARC (54 válidas + 6 anuladas preservadas) · 57 itens LBI · Oficina discursiva Edital 2022 p. 21 (50 pontos).
        </p>
      </div>

      {/* Subtabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5E7EB] dark:border-slate-700 pb-3">
        {[
          { id: 'banco', label: 'Banco (2.615) & LBI' },
          { id: 'ineditas_ia', label: 'Questões Inéditas (IA)' },
          { id: 'caderno101', label: 'Caderno 101 FUMARC (60 itens)' },
          { id: 'erros', label: 'Caderno de Erros & Dúvidas' },
          { id: 'redacao', label: 'Oficina de Redação (50 pts)' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as PracticeTab)}
            className={`px-3.5 py-1.5 rounded text-xs font-medium ${
              tab === t.id
                ? 'bg-[#1E3A8A] dark:bg-sky-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-700 text-[#111827] dark:text-slate-200 hover:bg-[#F1F5F9] dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1b: Conditional AI Weak-Spot / Missing-Bank Question Generator */}
      {tab === 'ineditas_ia' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-700 rounded-lg p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#111827] dark:text-slate-100">
                Escolha o tópico para gerar questões inéditas (prioridade para assuntos sem questões no banco)
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setAiTopicFilterMode('sem_banco');
                    const firstZero = CANONICAL_TOPICS.find(
                      (t) => countCanonicalQuestionsForTopic(t.id) === 0,
                    );
                    if (firstZero) setAiQuestionTopicId(firstZero.id);
                  }}
                  className={`px-2.5 py-1 rounded border ${
                    aiTopicFilterMode === 'sem_banco'
                      ? 'bg-[#1E3A8A] dark:bg-sky-600 text-white border-[#1E3A8A]'
                      : 'border-[#E5E7EB] dark:border-slate-700 text-[#374151] dark:text-slate-300'
                  }`}
                >
                  Sem questões no banco
                </button>
                <button
                  type="button"
                  onClick={() => setAiTopicFilterMode('todos')}
                  className={`px-2.5 py-1 rounded border ${
                    aiTopicFilterMode === 'todos'
                      ? 'bg-[#1E3A8A] dark:bg-sky-600 text-white border-[#1E3A8A]'
                      : 'border-[#E5E7EB] dark:border-slate-700 text-[#374151] dark:text-slate-300'
                  }`}
                >
                  Todos os 452 pontos
                </button>
              </div>
            </div>

            <select
              value={aiQuestionTopicId}
              onChange={(e) => setAiQuestionTopicId(e.target.value)}
              className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#111827] dark:text-slate-100"
            >
              {(aiTopicFilterMode === 'sem_banco'
                ? CANONICAL_TOPICS.filter((t) => countCanonicalQuestionsForTopic(t.id) === 0)
                : CANONICAL_TOPICS
              ).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.id} — {t.title} ({countCanonicalQuestionsForTopic(t.id)} no banco)
                </option>
              ))}
            </select>
          </div>

          <WeakSpotQuestionLab
            state={state}
            topicId={aiQuestionTopicId}
            driveMappings={driveMappings}
            onRecordPracticeBatch={onRecordPracticeBatch}
            onSaveErrorEntry={onSaveErrorEntry}
          />
        </div>
      )}

      {/* Tab 1: Question Index + Practice Registration + Incidence */}
      {tab === 'banco' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar ID da questão (Q...), banca (FUMARC, FCC), ano ou grupo (M072)..."
                className="w-full pl-10 pr-4 py-2.5 rounded border border-[#E5E7EB] bg-white text-sm text-[#111827]"
              />
            </div>

            <div className="bg-white border border-[#E5E7EB] rounded-lg divide-y divide-[#E5E7EB]">
              {filteredQuestions.map((q) => (
                <div key={q.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-mono font-semibold text-[#1E3A8A]">
                      {q.id} · {q.bankLabel} ({q.year || '—'})
                    </div>
                    <div className="text-[#4B5563]">
                      Grupos: {q.groups.join(', ')} · {q.originScope}
                    </div>
                  </div>
                  <div className="font-mono text-[#6B7280] shrink-0">
                    {q.volumeFile} · pp. {q.pages}
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-3">
              <h2 className="font-serif text-lg font-semibold text-[#111827]">
                Itens de Lei Brasileira de Inclusão (G01–G05 · {LBI_ITEMS.length} itens)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {LBI_ITEMS.slice(0, 12).map((item) => (
                  <div key={item.id} className="p-2.5 rounded bg-[#FAF9F6] border border-[#E5E7EB]">
                    <span className="font-mono font-semibold text-[#1E3A8A]">{item.id}</span> ·{' '}
                    {item.pdfCode} p. {item.originPage} (Vol. 18 p. {item.volume18Page}) · {item.banca} {item.year}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-6">
            {/* Register Practice Batch */}
            <form
              onSubmit={handleBatchSubmit}
              className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-4"
            >
              <h2 className="font-serif text-lg font-semibold text-[#111827]">
                Registrar bateria realizada
              </h2>
              <label className="block space-y-1 text-xs">
                <span className="text-[#6B7280]">Ponto do edital</span>
                <select
                  value={batchTopicId}
                  onChange={(e) => setBatchTopicId(e.target.value)}
                  className="w-full px-2.5 py-2 rounded border border-[#D1D5DB] bg-white text-xs text-[#111827]"
                >
                  {CANONICAL_TOPICS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.id} — {t.title.slice(0, 60)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="block space-y-1">
                  <span className="text-[#6B7280]">Total feitas</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={batchTotal}
                    onChange={(e) => setBatchTotal(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-2.5 py-1.5 rounded border border-[#D1D5DB] font-mono"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[#6B7280]">Acertos</span>
                  <input
                    type="number"
                    min={0}
                    max={batchTotal}
                    value={batchCorrect}
                    onChange={(e) => setBatchCorrect(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-2.5 py-1.5 rounded border border-[#D1D5DB] font-mono"
                  />
                </label>
              </div>
              <button
                type="submit"
                className="w-full py-2 rounded bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#172554]"
              >
                Registrar prática no Diário
              </button>
              {batchSavedMsg && (
                <div className="text-xs text-[#15803D]">{batchSavedMsg}</div>
              )}
            </form>

            {/* Incidence Series */}
            <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-3">
              <h2 className="font-serif text-lg font-semibold text-[#111827]">
                Séries de incidência ({INCIDENCE_SERIES.length})
              </h2>
              {INCIDENCE_SERIES.slice(0, 3).map((s) => (
                <div key={s.title} className="space-y-1.5 border-b border-[#F1F5F9] pb-3 last:border-0">
                  <div className="text-xs font-semibold text-[#111827]">{s.title}</div>
                  {s.rows.slice(0, 4).map((row) => (
                    <div key={row.tema} className="flex items-center justify-between text-xs text-[#4B5563]">
                      <span className="truncate pr-2">{row.tema}</span>
                      <span className="font-mono text-[#1E3A8A] shrink-0">{row.frequenciaBruta}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Caderno 101 FUMARC (60 items, 6 annulled explicitly excluded) */}
      {tab === 'caderno101' && (
        <div className="space-y-5">
          <div className="bg-[#FFFBEB] border border-[#FCD34D] rounded-lg p-4 text-xs text-[#92400E] flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>Caderno 101 (TRT-MG 2022 · FUMARC · Vol. 09 pp. 3–39):</strong>{' '}
              Dos 60 itens objetivos, os itens <strong>23, 41, 42, 45, 58 e 59</strong> foram anulados no gabarito definitivo e permanecem preservados com alerta explícito e <strong>excluídos de acertos e domínio</strong> (base válida: 54 questões).
            </div>
          </div>

          {showCadernoViewer && (
            <DrivePageViewer
              volumeCode="09"
              physicalPage={showCadernoViewer}
              originPage={showCadernoViewer}
              materialCode="Caderno 101"
              topicId="CADERNO_101"
              driveMappings={driveMappings}
              hasDriveToken={hasDriveToken}
              onAuthorizeDrive={onAuthorizeDrive}
              onLocalPdfLoaded={onLocalPdfLoaded}
              highlights={state.highlights}
              onSaveHighlight={onSaveHighlight}
              onDeleteHighlight={onDeleteHighlight}
            />
          )}

          <div className="bg-white border border-[#E5E7EB] rounded-lg divide-y divide-[#E5E7EB]">
            {CADERNO_101.map((item) => (
              <div
                key={item.id}
                className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                  item.isAnnulled ? 'bg-[#FEF2F2]/60' : 'bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-[#111827]">
                    Item {String(item.itemNumber).padStart(2, '0')}
                  </span>
                  <span className="font-mono text-[#1E3A8A]">· {item.topicId}</span>
                  <span className="text-[#6B7280]">· Vol. 09 p. física {item.volume09Page}</span>
                  {item.granEquivalentId && (
                    <span className="font-mono text-[#6B7280]">
                      · Equiv.: {item.granEquivalentId}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`font-mono ${
                      item.isAnnulled ? 'text-[#B91C1C] font-semibold' : 'text-[#15803D]'
                    }`}
                  >
                    {item.isAnnulled ? 'Anulada (excluída do domínio)' : item.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCadernoViewer(item.volume09Page)}
                    className="px-2.5 py-1 rounded border border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F1F5F9]"
                  >
                    Ver p. {item.volume09Page}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Error Notebook & Doubts */}
      {tab === 'erros' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Error Notebook */}
          <div className="space-y-4">
            <form
              onSubmit={handleAddError}
              className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-3"
            >
              <h2 className="font-serif text-lg font-semibold text-[#111827] flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-[#1E3A8A]" />
                Novo registro no Caderno de Erros
              </h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <select
                  value={errTopicId}
                  onChange={(e) => setErrTopicId(e.target.value)}
                  className="px-2.5 py-2 rounded border border-[#D1D5DB] bg-white"
                >
                  {CANONICAL_TOPICS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.id} — {t.title.slice(0, 40)}
                    </option>
                  ))}
                </select>
                <select
                  value={errCause}
                  onChange={(e) => setErrCause(e.target.value as ErrorNotebookEntry['cause'])}
                  className="px-2.5 py-2 rounded border border-[#D1D5DB] bg-white"
                >
                  <option value="lacuna_base">Lacuna de base</option>
                  <option value="leitura_apressada">Leitura apressada</option>
                  <option value="norma_desatualizada">Norma desatualizada</option>
                  <option value="pegadinha_banca">Pegadinha da banca</option>
                  <option value="confusao_conceitual">Confusão conceitual</option>
                </select>
              </div>
              <input
                type="text"
                value={errQuestionId}
                onChange={(e) => setErrQuestionId(e.target.value)}
                placeholder="ID da questão (opcional, ex.: Q3565630)"
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] text-xs"
              />
              <textarea
                rows={2}
                value={errSummary}
                onChange={(e) => setErrSummary(e.target.value)}
                placeholder="O que errei e por quê..."
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] text-xs"
              />
              <input
                type="text"
                value={errRule}
                onChange={(e) => setErrRule(e.target.value)}
                placeholder="Regra decisiva para não repetir..."
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#172554]"
              >
                <Plus className="w-3.5 h-3.5" />
                Salvar erro (revisão em D+2)
              </button>
            </form>

            <div className="bg-white border border-[#E5E7EB] rounded-lg divide-y divide-[#E5E7EB]">
              {state.errorNotebook.length === 0 ? (
                <div className="p-5 text-xs text-[#6B7280]">
                  Caderno de Erros limpo.
                </div>
              ) : (
                state.errorNotebook.map((entry) => (
                  <div key={entry.id} className="p-4 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-[#1E3A8A]">
                        {entry.topicId} · {entry.questionId} · {entry.cause}
                      </span>
                      <button
                        type="button"
                        onClick={() => onToggleErrorResolved(entry)}
                        className="text-xs font-medium text-[#15803D] hover:underline"
                      >
                        {entry.resolved ? 'Resolvido (reabrir)' : 'Marcar resolvido'}
                      </button>
                    </div>
                    <p className="text-[#111827]">{entry.summary}</p>
                    <p className="text-[#4B5563]">Regra: {entry.decisiveRule}</p>
                    <div className="text-[#6B7280] font-mono">
                      Próxima revisão: {formatDateBr(entry.nextReviewDate)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Doubts & Tutor */}
          <div className="space-y-4">
            <form
              onSubmit={handleAskDoubt}
              className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-3"
            >
              <h2 className="font-serif text-lg font-semibold text-[#111827] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#1E3A8A]" />
                Tirar dúvida fundamentada no edital
              </h2>
              <select
                value={doubtTopicId}
                onChange={(e) => setDoubtTopicId(e.target.value)}
                className="w-full px-2.5 py-2 rounded border border-[#D1D5DB] bg-white text-xs"
              >
                {CANONICAL_TOPICS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.id} — {t.title}
                  </option>
                ))}
              </select>
              {(() => {
                const topicSavedDoubts = state.doubts.filter((d) => d.topicId === doubtTopicId);
                if (topicSavedDoubts.length === 0) return null;
                return (
                  <div className="p-3 rounded bg-[#F8FAFC] border border-[#E5E7EB] space-y-2 text-xs">
                    <div className="font-semibold text-[#1E3A8A]">
                      {topicSavedDoubts.length} dúvida(s) já salva(s) para {doubtTopicId} (reaproveitadas sem gastar cota):
                    </div>
                    {topicSavedDoubts.slice(0, 2).map((d) => (
                      <div key={d.id} className="p-2.5 rounded bg-white border border-[#E5E7EB] space-y-1">
                        <div className="font-medium text-[#111827]">{d.question}</div>
                        <div className="text-[#4B5563] line-clamp-3 whitespace-pre-wrap">{d.aiExplanation}</div>
                        <button
                          type="button"
                          onClick={() => {
                            setDoubtText(d.question);
                            setMatchedSavedDoubt(d);
                          }}
                          className="text-[#1E3A8A] font-medium hover:underline"
                        >
                          Abrir resposta completa / refazer
                        </button>
                      </div>
                    ))}
                  </div>
                );
              })()}
              <textarea
                rows={3}
                value={doubtText}
                onChange={(e) => {
                  setDoubtText(e.target.value);
                  setMatchedSavedDoubt(null);
                }}
                placeholder="Escreva sua dúvida conceitual ou sobre alternativa..."
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] text-xs"
              />
              {matchedSavedDoubt && (
                <div className="p-3 rounded bg-[#F0FDF4] dark:bg-emerald-950/40 border border-[#BBF7D0] dark:border-emerald-800 space-y-2 text-xs text-[#166534] dark:text-emerald-200">
                  <div className="font-semibold">
                    Esta dúvida já foi respondida e salva em {matchedSavedDoubt.topicId} (reaproveitada sem gastar cota da IA):
                  </div>
                  <div className="bg-white dark:bg-slate-900 p-3 rounded border border-[#E5E7EB] dark:border-slate-700">
                    <MarkdownRenderer content={matchedSavedDoubt.aiExplanation} showActions={false} />
                  </div>
                  <button
                    type="button"
                    disabled={doubtLoading}
                    onClick={() => void handleAskDoubt(undefined, true)}
                    className="px-3 py-1.5 rounded border border-[#1E3A8A] dark:border-sky-500 text-[#1E3A8A] dark:text-sky-300 bg-white dark:bg-slate-900 font-medium hover:bg-[#F1F5F9] dark:hover:bg-slate-800"
                  >
                    Pedir nova resposta à IA mesmo assim
                  </button>
                </div>
              )}
              {doubtError && (
                <div className="p-2.5 rounded bg-[#FEF2F2] dark:bg-red-950/50 border border-[#FECACA] dark:border-red-800 text-xs text-[#B91C1C] dark:text-red-300">
                  {doubtError}
                </div>
              )}
              <button
                type="submit"
                disabled={doubtLoading}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#1E3A8A] dark:bg-sky-600 text-white text-xs font-medium hover:bg-[#172554] dark:hover:bg-sky-500 disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {doubtLoading ? 'Consultando tutoria...' : 'Explicar e salvar dúvida'}
              </button>
            </form>

            <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-700 rounded-lg divide-y divide-[#E5E7EB] dark:divide-slate-800">
              {state.doubts.map((d) => (
                <div key={d.id} className="p-4 space-y-2 text-xs">
                  <div className="font-mono font-semibold text-[#1E3A8A] dark:text-sky-300">{d.topicId}</div>
                  <div className="font-medium text-[#111827] dark:text-slate-100">{d.question}</div>
                  <MarkdownRenderer content={d.aiExplanation} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Essay Workshop */}
      {tab === 'redacao' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleSubmitEssay}
            className="lg:col-span-2 bg-white border border-[#E5E7EB] rounded-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#111827] flex items-center gap-2">
                  <PenTool className="w-4 h-4 text-[#1E3A8A]" />
                  Redação Dissertativo-Argumentativa
                </h2>
                <p className="text-xs text-[#6B7280]">
                  Edital 01/2022 p. 21 · 20 a 30 linhas · Título obrigatório · 50 pts (mín. 30).
                </p>
              </div>
              <div className="text-right font-mono text-xs tabular-nums">
                <div
                  className={
                    estimatedLines >= 20 && estimatedLines <= 30
                      ? 'text-[#15803D] font-semibold'
                      : 'text-[#B45309]'
                  }
                >
                  {estimatedLines} / 20–30 linhas
                </div>
              </div>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[#111827]">Proposta temática</span>
              <input
                type="text"
                value={essayPrompt}
                onChange={(e) => setEssayPrompt(e.target.value)}
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] text-sm"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="sm:col-span-2 block space-y-1">
                <span className="font-medium text-[#111827]">Título da sua redação</span>
                <input
                  type="text"
                  value={essayTitle}
                  onChange={(e) => setEssayTitle(e.target.value)}
                  placeholder="Título objetivo..."
                  className="w-full px-3 py-2 rounded border border-[#D1D5DB] text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-[#111827]">Tempo gasto (min)</span>
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={essayMinutes}
                  onChange={(e) => setEssayMinutes(Number(e.target.value) || 45)}
                  className="w-full px-3 py-2 rounded border border-[#D1D5DB] font-mono text-sm"
                />
              </label>
            </div>

            <textarea
              rows={14}
              value={essayBody}
              onChange={(e) => setEssayBody(e.target.value)}
              placeholder="Redija sua dissertação argumentativa (20 a 30 linhas estimadas)..."
              className="w-full p-4 rounded border border-[#D1D5DB] bg-[#FAF9F6] text-sm leading-relaxed text-[#111827]"
            />

            {essayError && (
              <div className="p-3 rounded bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                {essayError}
              </div>
            )}

            <button
              type="submit"
              disabled={essayLoading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#172554] disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              {essayLoading ? 'Avaliando pelos 4 critérios...' : 'Corrigir e registrar redação'}
            </button>
          </form>

          <div className="space-y-4">
            <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-2 text-xs">
              <h3 className="font-serif text-lg font-semibold text-[#111827]">
                Histórico e reescritas ({state.essays.length})
              </h3>
              <p className="text-[#6B7280]">
                As notas são estimativas formativas do aplicativo nos critérios 15 + 15 + 10 + 10.
              </p>
            </div>

            {state.essays.map((es) => (
              <div key={es.id} className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-[#1E3A8A]">
                    v{es.version} · {es.totalScore}/50 pts ({es.totalScore >= 30 ? 'Habilitada' : 'Abaixo de 30'})
                  </span>
                  <span className="font-mono text-[#6B7280]">{es.lineCount} linhas</span>
                </div>
                <div className="font-medium text-[#111827]">{es.userTitle}</div>
                <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px] text-[#4B5563]">
                  <div>Arg./Inf.: {es.scores.argumentacaoInformatividade}/15</div>
                  <div>Coer./Coesão: {es.scores.coerenciaCoesao}/15</div>
                  <div>Morfossintaxe: {es.scores.morfossintaxe}/10</div>
                  <div>Ort./Pont.: {es.scores.pontuacaoAcentuacaoOrtografia}/10</div>
                </div>
                <div className="pt-1">
                  <MarkdownRenderer content={es.feedback} showActions={false} />
                </div>
                <div className="p-2.5 rounded bg-[#F1F5F9] dark:bg-slate-800 text-[#111827] dark:text-slate-100">
                  <strong>Foco de reescrita:</strong> {es.rewriteFocus}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setParentEssayId(es.id);
                    setEssayPrompt(es.promptTitle);
                    setEssayTitle(es.userTitle);
                    setEssayBody(es.bodyText);
                  }}
                  className="text-[#1E3A8A] font-medium hover:underline"
                >
                  Criar versão reescrita (v{es.version + 1})
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
