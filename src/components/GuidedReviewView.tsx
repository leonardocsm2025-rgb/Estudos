import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  HelpCircle,
  Highlighter,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { TOPIC_BY_ID } from '../data/canonicalRegistry';
import { FRONT_METADATA } from '../data/canonicalRules';
import {
  formatDateBr,
  getGuidedReviewQueue,
  getReviewStageLabel,
} from '../engine/spacedRepetition';
import {
  findSavedCondensedReview,
  generateAndSaveCondensedReview,
  getHighlightsForTopic,
} from '../services/reviewSummaryHelper';
import type {
  ConfidenceLevel,
  DriveFileMapping,
  GeneratedHandbook,
  ReviewScheduleItem,
  UserStudyState,
} from '../types/study';
import { MarkdownRenderer } from './MarkdownRenderer';

interface GuidedReviewViewProps {
  state: UserStudyState;
  driveMappings: DriveFileMapping[];
  onRecordReview: (input: {
    item: ReviewScheduleItem;
    confidence: ConfidenceLevel;
    correct: boolean;
    note: string;
  }) => Promise<{ nextDueDate: string; stageLabel: string; needsVariedPractice: boolean }>;
  onSaveHandbook?: (handbook: GeneratedHandbook) => Promise<void>;
  onEnsureHandbooksLoaded?: () => Promise<void>;
}

export const GuidedReviewView: React.FC<GuidedReviewViewProps> = ({
  state,
  driveMappings,
  onRecordReview,
  onSaveHandbook,
  onEnsureHandbooksLoaded,
}) => {
  const bucket = getGuidedReviewQueue(state);
  const currentCard = bucket.allDue[0] ?? null;

  const [revealed, setRevealed] = useState(false);
  const [note, setNote] = useState('');
  const [lastOutcomeMsg, setLastOutcomeMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [summaryLoading, setSummaryLoading] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [localGeneratedMap, setLocalGeneratedMap] = useState<
    Record<string, { markdownContent: string; createdAt: string; highlightsUsedCount?: number }>
  >({});

  useEffect(() => {
    void onEnsureHandbooksLoaded?.();
  }, [onEnsureHandbooksLoaded]);

  const savedSummary = currentCard
    ? localGeneratedMap[currentCard.topicId] ??
      findSavedCondensedReview(state, currentCard.topicId)
    : null;

  const currentHighlightsCount = currentCard
    ? getHighlightsForTopic(state, currentCard.topicId).length
    : 0;

  const handleGenerateSummary = async () => {
    if (!currentCard || summaryLoading) return;
    setSummaryLoading(true);
    setSummaryError(null);
    setStreamingText('');
    setRevealed(true);
    try {
      const res = await generateAndSaveCondensedReview({
        state,
        item: currentCard,
        driveMappings,
        onSaveHandbook,
        onStreamDelta: (acc) => setStreamingText(acc),
      });
      setLocalGeneratedMap((prev) => ({
        ...prev,
        [currentCard.topicId]: res,
      }));
      setStreamingText('');
    } catch (err) {
      setSummaryError(
        err instanceof Error
          ? err.message
          : 'Erro ao gerar síntese condensada 80/20.',
      );
    } finally {
      setSummaryLoading(false);
    }
  };

  const handleGrade = async (confidence: ConfidenceLevel, correct: boolean) => {
    if (!currentCard || saving) return;
    setSaving(true);
    try {
      const res = await onRecordReview({
        item: currentCard,
        confidence,
        correct,
        note,
      });
      setLastOutcomeMsg(
        `Revisão de ${currentCard.topicId} registrada. Próximo retorno: ${formatDateBr(res.nextDueDate)} (${res.stageLabel})${res.needsVariedPractice ? ' · Questão variada recomendada.' : ''}`,
      );
      setRevealed(false);
      setNote('');
      setStreamingText('');
      setSummaryError(null);
    } finally {
      setSaving(false);
    }
  };

  const displayedMarkdown = summaryLoading && streamingText
    ? streamingText
    : savedSummary?.markdownContent ?? '';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="space-y-1">
        <h1 className="font-serif text-3xl font-semibold text-[#111827] dark:text-slate-50">
          Revisão espaçada guiada & Síntese 80/20
        </h1>
        <p className="text-sm text-[#4B5563] dark:text-slate-400">
          Recordação ativa sem consulta prévia, com resumo de memorização 80/20 gerado por IA dando prioridade máxima aos seus grifos no PDF.
        </p>
      </div>

      {lastOutcomeMsg && (
        <div className="p-4 rounded bg-[#F0FDF4] dark:bg-emerald-950/40 border border-[#BBF7D0] dark:border-emerald-800 text-xs text-[#166534] dark:text-emerald-200">
          {lastOutcomeMsg}
        </div>
      )}

      {/* Active Recall Card */}
      {currentCard ? (
        <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-700 rounded-lg p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] dark:border-slate-800 pb-4">
            <div className="text-xs font-mono text-[#1E3A8A] dark:text-sky-300">
              {currentCard.topicId} · Etapa atual: {getReviewStageLabel(currentCard.stage)} · Previsto: {formatDateBr(currentCard.dueDate)}
            </div>
            <div className="text-xs font-mono tabular-nums text-[#6B7280] dark:text-slate-400">
              Na fila agora: {bucket.allDue.length} ({bucket.atrasadas.length} atrasada(s))
            </div>
          </div>

          {(() => {
            const topic = TOPIC_BY_ID[currentCard.topicId];
            const frontMeta = topic ? FRONT_METADATA[topic.primaryFrontId] : null;
            return (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280] dark:text-slate-400">
                  <span>
                    {frontMeta?.label} · {topic?.groupCode}
                  </span>
                  {currentHighlightsCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-[#B45309] dark:text-amber-300 font-medium">
                      <Highlighter className="w-3.5 h-3.5" />
                      {currentHighlightsCount} grifo(s) no PDF priorizados na síntese IA
                    </span>
                  )}
                </div>
                <h2 className="font-serif text-2xl font-semibold text-[#111827] dark:text-slate-50">
                  {topic?.title ?? currentCard.topicId}
                </h2>

                <div className="p-4 rounded bg-[#FAF9F6] dark:bg-slate-800/70 border border-[#E5E7EB] dark:border-slate-700 text-sm text-[#374151] dark:text-slate-200 leading-relaxed">
                  <strong>Desafio de recordação ativa (sem consultar ainda):</strong>{' '}
                  Explique em voz alta ou mentalmente os critérios principais, exceções e a aplicação em prova deste ponto antes de revelar a localização e a síntese 80/20.
                </div>

                {!revealed ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setRevealed(true)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-[#1E3A8A] dark:bg-sky-600 text-white text-sm font-medium hover:bg-[#172554] dark:hover:bg-sky-500 whitespace-nowrap shrink-0"
                    >
                      <Eye className="w-4 h-4" />
                      {savedSummary
                        ? 'Revelar fonte e síntese 80/20 salva'
                        : 'Revelar fonte e resposta-base'}
                    </button>

                    {!savedSummary && (
                      <button
                        type="button"
                        disabled={summaryLoading}
                        onClick={() => void handleGenerateSummary()}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded border border-[#E5E7EB] dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-800 text-xs sm:text-sm font-medium text-[#111827] dark:text-slate-100 hover:bg-[#E2E8F0] dark:hover:bg-slate-700 disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="w-4 h-4 text-[#1E3A8A] dark:text-sky-400" />
                        {summaryLoading
                          ? 'Gerando síntese 80/20...'
                          : currentHighlightsCount > 0
                            ? `Gerar síntese 80/20 com seus ${currentHighlightsCount} grifos`
                            : 'Gerar síntese mínima 80/20 (IA)'}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-5 pt-2">
                    <div className="p-4 rounded bg-[#F1F5F9] dark:bg-slate-800 border border-[#E5E7EB] dark:border-slate-700 space-y-2 text-xs text-[#111827] dark:text-slate-200">
                      <div>
                        <strong>Localização canônica:</strong> {topic?.localizacao || '—'}
                      </div>
                      <div>
                        <strong>Prática associada:</strong> {topic?.pratica || '—'}
                      </div>
                    </div>

                    {/* Condensed 80/20 AI Review Panel */}
                    <div className="p-5 rounded-lg border border-[#E5E7EB] dark:border-slate-700 bg-[#FAF9F6] dark:bg-slate-800/50 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-[#1E3A8A] dark:text-sky-300">
                            Síntese Condensada 80/20 & Âncoras de Memorização
                          </div>
                          <div className="text-[11px] text-[#6B7280] dark:text-slate-400">
                            {summaryLoading
                              ? 'Transmitindo síntese em tempo real...'
                              : savedSummary
                                ? `Salva em ${formatDateBr(savedSummary.createdAt)} · reaproveitada sem custo de IA`
                                : currentHighlightsCount > 0
                                  ? `Priorizará seus ${currentHighlightsCount} trecho(s) grifado(s) no PDF com tabelas e mnemônicos.`
                                  : 'Condensa núcleo essencial, tabela Regra × Exceção, mnemônicos e auto-checagem em 60s.'}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={summaryLoading}
                          onClick={() => void handleGenerateSummary()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-[#1E3A8A]/30 dark:border-sky-500/40 bg-white dark:bg-slate-900 text-xs font-medium text-[#1E3A8A] dark:text-sky-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 self-start sm:self-auto"
                        >
                          {savedSummary ? (
                            <RefreshCw className="w-3.5 h-3.5" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          {summaryLoading
                            ? 'Gerando síntese 80/20...'
                            : savedSummary
                              ? 'Atualizar síntese com IA'
                              : 'Gerar síntese 80/20 com IA'}
                        </button>
                      </div>

                      {summaryError && (
                        <div className="p-3 rounded bg-[#FEF2F2] dark:bg-red-950/50 border border-[#FECACA] dark:border-red-800 text-xs text-[#B91C1C] dark:text-red-300">
                          {summaryError}
                        </div>
                      )}

                      {displayedMarkdown && (
                        <div className="p-4 sm:p-5 rounded bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-700">
                          <MarkdownRenderer
                            content={displayedMarkdown}
                            titleForPrint={`Síntese 80/20 — ${currentCard.topicId}`}
                          />
                        </div>
                      )}
                    </div>

                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Nota breve desta revisão (opcional)..."
                      className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#111827] dark:text-slate-100"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleGrade('seguro', true)}
                        className="flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-[#15803D] text-white text-xs font-medium hover:bg-[#166534] whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Seguro e acertei (avançar)
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleGrade('inseguro', true)}
                        className="flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-[#D97706] bg-[#FFFBEB] dark:bg-amber-950/50 text-[#92400E] dark:text-amber-200 text-xs font-medium hover:bg-[#FEF3C7] dark:hover:bg-amber-900/60 whitespace-nowrap"
                      >
                        <HelpCircle className="w-4 h-4" />
                        Inseguro / chute (+3 dias)
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleGrade('consulta', true)}
                        className="flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-[#E5E7EB] dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-800 text-[#111827] dark:text-slate-100 text-xs font-medium hover:bg-[#E2E8F0] dark:hover:bg-slate-700 whitespace-nowrap"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        Consultei material (+3 dias)
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleGrade('erro', false)}
                        className="flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-[#DC2626] bg-[#FEF2F2] dark:bg-red-950/50 text-[#B91C1C] dark:text-red-200 text-xs font-medium hover:bg-[#FEE2E2] dark:hover:bg-red-900/60 whitespace-nowrap"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Errei (+2 dias e Caderno)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-700 rounded-lg p-8 text-center space-y-2">
          <h2 className="font-serif text-xl font-semibold text-[#111827] dark:text-slate-50">
            Nenhuma revisão pendente para hoje
          </h2>
          <p className="text-xs text-[#4B5563] dark:text-slate-400">
            As revisões surgem automaticamente assim que você conclui um ponto novo (Mesma noite → D+2 → D+7 → D+21 → D+45 → D+90).
          </p>
        </div>
      )}

      {/* Timeline Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-700 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#111827] dark:text-slate-100">
            Atrasadas ({bucket.atrasadas.length})
          </h3>
          {bucket.atrasadas.length === 0 ? (
            <p className="text-xs text-[#6B7280] dark:text-slate-400">Nenhuma revisão atrasada.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {bucket.atrasadas.map((item) => (
                <li key={item.topicId} className="border-b border-[#F1F5F9] dark:border-slate-800 pb-2">
                  <div className="font-mono font-medium text-[#B91C1C] dark:text-red-400">
                    {item.topicId} · {getReviewStageLabel(item.stage)}
                  </div>
                  <div className="text-[#4B5563] dark:text-slate-300">{TOPIC_BY_ID[item.topicId]?.title}</div>
                  <div className="text-[#6B7280] dark:text-slate-400 font-mono">Prevista: {formatDateBr(item.dueDate)}</div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-700 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#111827] dark:text-slate-100">
            Próximas agendadas ({bucket.proximas.length})
          </h3>
          {bucket.proximas.length === 0 ? (
            <p className="text-xs text-[#6B7280] dark:text-slate-400">Sem agendamentos futuros ainda.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {bucket.proximas.slice(0, 15).map((item) => (
                <li key={item.topicId} className="border-b border-[#F1F5F9] dark:border-slate-800 pb-2">
                  <div className="font-mono font-medium text-[#111827] dark:text-slate-100">
                    {item.topicId} · {getReviewStageLabel(item.stage)}
                  </div>
                  <div className="text-[#4B5563] dark:text-slate-300">{TOPIC_BY_ID[item.topicId]?.title}</div>
                  <div className="text-[#6B7280] dark:text-slate-400 font-mono">Data: {formatDateBr(item.dueDate)}</div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-700 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#111827] dark:text-slate-100">
            Ciclo concluído ({bucket.concluidas.length})
          </h3>
          {bucket.concluidas.length === 0 ? (
            <p className="text-xs text-[#6B7280] dark:text-slate-400">Nenhum ponto completou D+90 ainda.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {bucket.concluidas.map((item) => (
                <li key={item.topicId} className="border-b border-[#F1F5F9] dark:border-slate-800 pb-2">
                  <div className="font-mono font-medium text-[#15803D] dark:text-emerald-400">
                    {item.topicId} · Retido
                  </div>
                  <div className="text-[#4B5563] dark:text-slate-300">{TOPIC_BY_ID[item.topicId]?.title}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
