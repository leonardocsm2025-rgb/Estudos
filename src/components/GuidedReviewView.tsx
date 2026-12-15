import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  HelpCircle,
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
} from '../services/reviewSummaryHelper';
import type {
  ConfidenceLevel,
  DriveFileMapping,
  GeneratedHandbook,
  ReviewScheduleItem,
  UserStudyState,
} from '../types/study';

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
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [localGeneratedMap, setLocalGeneratedMap] = useState<
    Record<string, { markdownContent: string; createdAt: string }>
  >({});

  useEffect(() => {
    void onEnsureHandbooksLoaded?.();
  }, [onEnsureHandbooksLoaded]);

  const savedSummary = currentCard
    ? localGeneratedMap[currentCard.topicId] ??
      findSavedCondensedReview(state, currentCard.topicId)
    : null;

  const handleGenerateSummary = async () => {
    if (!currentCard || summaryLoading) return;
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const res = await generateAndSaveCondensedReview({
        state,
        item: currentCard,
        driveMappings,
        onSaveHandbook,
      });
      setLocalGeneratedMap((prev) => ({
        ...prev,
        [currentCard.topicId]: res,
      }));
      setRevealed(true);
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
      setSummaryError(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="space-y-1">
        <h1 className="font-serif text-3xl font-semibold text-[#111827]">
          Revisão espaçada guiada & Síntese 80/20
        </h1>
        <p className="text-sm text-[#4B5563]">
          Recordação ativa sem consulta prévia, acompanhada da teoria mínima condensada por IA (80/20) para fixar o que resolve a maior parte das questões.
        </p>
      </div>

      {lastOutcomeMsg && (
        <div className="p-4 rounded bg-[#F0FDF4] border border-[#BBF7D0] text-xs text-[#166534]">
          {lastOutcomeMsg}
        </div>
      )}

      {/* Active Recall Card */}
      {currentCard ? (
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-4">
            <div className="text-xs font-mono text-[#1E3A8A]">
              {currentCard.topicId} · Etapa atual: {getReviewStageLabel(currentCard.stage)} · Previsto: {formatDateBr(currentCard.dueDate)}
            </div>
            <div className="text-xs font-mono tabular-nums text-[#6B7280]">
              Na fila agora: {bucket.allDue.length} ({bucket.atrasadas.length} atrasada(s))
            </div>
          </div>

          {(() => {
            const topic = TOPIC_BY_ID[currentCard.topicId];
            const frontMeta = topic ? FRONT_METADATA[topic.primaryFrontId] : null;
            return (
              <div className="space-y-4">
                <div className="text-xs text-[#6B7280]">
                  {frontMeta?.label} · {topic?.groupCode}
                </div>
                <h2 className="font-serif text-2xl font-semibold text-[#111827]">
                  {topic?.title ?? currentCard.topicId}
                </h2>

                <div className="p-4 rounded bg-[#FAF9F6] border border-[#E5E7EB] text-sm text-[#374151] leading-relaxed">
                  <strong>Desafio de recordação ativa (sem consultar ainda):</strong>{' '}
                  Explique em voz alta ou mentalmente os critérios principais, exceções e a aplicação em prova deste ponto antes de revelar a localização e a síntese 80/20.
                </div>

                {!revealed ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setRevealed(true)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#172554] whitespace-nowrap shrink-0"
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
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded border border-[#E5E7EB] bg-[#F1F5F9] text-xs sm:text-sm font-medium text-[#111827] hover:bg-[#E2E8F0] disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="w-4 h-4 text-[#1E3A8A]" />
                        {summaryLoading
                          ? 'Gerando síntese 80/20...'
                          : 'Gerar síntese mínima 80/20 (IA)'}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-5 pt-2">
                    <div className="p-4 rounded bg-[#F1F5F9] border border-[#E5E7EB] space-y-2 text-xs text-[#111827]">
                      <div>
                        <strong>Localização canônica:</strong> {topic?.localizacao || '—'}
                      </div>
                      <div>
                        <strong>Prática associada:</strong> {topic?.pratica || '—'}
                      </div>
                    </div>

                    {/* Condensed 80/20 AI Review Panel */}
                    <div className="p-5 rounded-lg border border-[#E5E7EB] bg-[#FAF9F6] space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-[#1E3A8A]">
                            Síntese Condensada 80/20 (Teoria Mínima de Prova)
                          </div>
                          <div className="text-[11px] text-[#6B7280]">
                            {savedSummary
                              ? `Salva em ${formatDateBr(savedSummary.createdAt)} · reaproveitada sem custo de IA`
                              : 'Condensa núcleo essencial, exceções, armadilhas de banca e auto-checagem em 60s.'}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={summaryLoading}
                          onClick={() => void handleGenerateSummary()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-[#1E3A8A]/30 bg-white text-xs font-medium text-[#1E3A8A] hover:bg-[#F1F5F9] disabled:opacity-60 whitespace-nowrap shrink-0 self-start sm:self-auto"
                        >
                          {savedSummary ? (
                            <RefreshCw className="w-3.5 h-3.5" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          {summaryLoading
                            ? 'Gerando síntese 80/20...'
                            : savedSummary
                              ? 'Refazer síntese 80/20 com IA'
                              : 'Gerar síntese 80/20 com IA'}
                        </button>
                      </div>

                      {summaryError && (
                        <div className="p-3 rounded bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                          {summaryError}
                        </div>
                      )}

                      {savedSummary && (
                        <div className="p-4 rounded bg-white border border-[#E5E7EB] text-sm text-[#111827] leading-relaxed whitespace-pre-wrap max-w-[72ch]">
                          {savedSummary.markdownContent}
                        </div>
                      )}
                    </div>

                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Nota breve desta revisão (opcional)..."
                      className="w-full px-3 py-2 rounded border border-[#D1D5DB] text-xs text-[#111827]"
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
                        className="flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-[#D97706] bg-[#FFFBEB] text-[#92400E] text-xs font-medium hover:bg-[#FEF3C7] whitespace-nowrap"
                      >
                        <HelpCircle className="w-4 h-4" />
                        Inseguro / chute (+3 dias)
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleGrade('consulta', true)}
                        className="flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-[#E5E7EB] bg-[#F1F5F9] text-[#111827] text-xs font-medium hover:bg-[#E2E8F0] whitespace-nowrap"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        Consultei material (+3 dias)
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleGrade('erro', false)}
                        className="flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C] text-xs font-medium hover:bg-[#FEE2E2] whitespace-nowrap"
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
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-8 text-center space-y-2">
          <h2 className="font-serif text-xl font-semibold text-[#111827]">
            Nenhuma revisão pendente para hoje
          </h2>
          <p className="text-xs text-[#4B5563]">
            As revisões surgem automaticamente assim que você conclui um ponto novo (Mesma noite → D+2 → D+7 → D+21 → D+45 → D+90).
          </p>
        </div>
      )}

      {/* Timeline Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#111827]">
            Atrasadas ({bucket.atrasadas.length})
          </h3>
          {bucket.atrasadas.length === 0 ? (
            <p className="text-xs text-[#6B7280]">Nenhuma revisão atrasada.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {bucket.atrasadas.map((item) => (
                <li key={item.topicId} className="border-b border-[#F1F5F9] pb-2">
                  <div className="font-mono font-medium text-[#B91C1C]">
                    {item.topicId} · {getReviewStageLabel(item.stage)}
                  </div>
                  <div className="text-[#4B5563]">{TOPIC_BY_ID[item.topicId]?.title}</div>
                  <div className="text-[#6B7280] font-mono">Prevista: {formatDateBr(item.dueDate)}</div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#111827]">
            Próximas agendadas ({bucket.proximas.length})
          </h3>
          {bucket.proximas.length === 0 ? (
            <p className="text-xs text-[#6B7280]">Sem agendamentos futuros ainda.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {bucket.proximas.slice(0, 15).map((item) => (
                <li key={item.topicId} className="border-b border-[#F1F5F9] pb-2">
                  <div className="font-mono font-medium text-[#111827]">
                    {item.topicId} · {getReviewStageLabel(item.stage)}
                  </div>
                  <div className="text-[#4B5563]">{TOPIC_BY_ID[item.topicId]?.title}</div>
                  <div className="text-[#6B7280] font-mono">Data: {formatDateBr(item.dueDate)}</div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#111827]">
            Ciclo concluído ({bucket.concluidas.length})
          </h3>
          {bucket.concluidas.length === 0 ? (
            <p className="text-xs text-[#6B7280]">Nenhum ponto completou D+90 ainda.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {bucket.concluidas.map((item) => (
                <li key={item.topicId} className="border-b border-[#F1F5F9] pb-2">
                  <div className="font-mono font-medium text-[#15803D]">
                    {item.topicId} · Retido
                  </div>
                  <div className="text-[#4B5563]">{TOPIC_BY_ID[item.topicId]?.title}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
