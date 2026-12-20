import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  Eye,
  Loader2,
  RefreshCw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { TOPIC_BY_ID } from '../data/canonicalRegistry';
import { FRONT_METADATA } from '../data/canonicalRules';
import { addDaysSaoPaulo, getTodaySaoPaulo } from '../engine/spacedRepetition';
import {
  countCanonicalQuestionsForTopic,
  generateWeakSpotQuestionsForTopic,
  getHighlightsForTopic,
} from '../services/reviewSummaryHelper';
import { loadLocalGeneratedQuestions } from '../services/sessionStorage';
import type {
  DriveFileMapping,
  ErrorNotebookEntry,
  GeneratedWeakSpotQuestion,
  UserStudyState,
} from '../types/study';

interface WeakSpotQuestionLabProps {
  state: UserStudyState;
  topicId: string;
  driveMappings: DriveFileMapping[];
  reason?: string;
  onRecordPracticeBatch?: (input: {
    topicId: string;
    total: number;
    correct: number;
    note: string;
  }) => Promise<void>;
  onSaveErrorEntry?: (entry: ErrorNotebookEntry) => Promise<void>;
  compact?: boolean;
}

export const WeakSpotQuestionLab: React.FC<WeakSpotQuestionLabProps> = ({
  state,
  topicId,
  driveMappings,
  reason,
  onRecordPracticeBatch,
  onSaveErrorEntry,
  compact = false,
}) => {
  const topic = TOPIC_BY_ID[topicId];
  const frontMeta = topic ? FRONT_METADATA[topic.primaryFrontId] : null;
  const canonicalCount = useMemo(() => countCanonicalQuestionsForTopic(topicId), [topicId]);
  const topicHighlights = useMemo(
    () => getHighlightsForTopic(state, topicId),
    [state, topicId],
  );

  const [questions, setQuestions] = useState<GeneratedWeakSpotQuestion[]>(() => {
    const cached = loadLocalGeneratedQuestions();
    return cached[topicId] ?? [];
  });
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [loggedErrorIds, setLoggedErrorIds] = useState<Record<string, boolean>>({});

  // Sync cached questions when topicId changes
  React.useEffect(() => {
    const cached = loadLocalGeneratedQuestions();
    setQuestions(cached[topicId] ?? []);
    setSelectedAnswers({});
    setRevealedIds({});
    setErrorMsg(null);
    setSavedNotice(null);
  }, [topicId]);

  const handleGenerate = async (count = 3) => {
    if (loading) return;
    setLoading(true);
    setErrorMsg(null);
    setSavedNotice(null);
    try {
      const list = await generateWeakSpotQuestionsForTopic({
        state,
        topicId,
        driveMappings,
        reason:
          reason ??
          (canonicalCount === 0
            ? 'Tópico sem questões cadastradas no banco oficial'
            : 'Reforço direcionado em ponto fraco'),
        count,
      });
      setQuestions(list);
      setSelectedAnswers({});
      setRevealedIds({});
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível gerar questões inéditas agora.',
      );
    } finally {
      setLoading(false);
    }
  };

  const gradedCount = Object.keys(revealedIds).filter((id) => revealedIds[id]).length;
  const correctCount = questions.filter(
    (q) => revealedIds[q.id] && selectedAnswers[q.id] === q.correctLetter,
  ).length;

  const handleRegisterBatch = async () => {
    if (!onRecordPracticeBatch || gradedCount === 0) return;
    await onRecordPracticeBatch({
      topicId,
      total: gradedCount,
      correct: correctCount,
      note: `Questões inéditas IA (${topicId})`,
    });
    setSavedNotice(
      `Desempenho registrado no Diário: ${correctCount}/${gradedCount} acertos em ${topicId}.`,
    );
  };

  const handleLogToErrorNotebook = async (q: GeneratedWeakSpotQuestion) => {
    if (!onSaveErrorEntry || loggedErrorIds[q.id]) return;
    const today = getTodaySaoPaulo();
    await onSaveErrorEntry({
      id: `err_aiq_${Date.now()}`,
      topicId: q.topicId,
      questionId: q.id.slice(0, 32),
      sourceRef: `Questão inédita IA · ${q.legalBasis}`.slice(0, 190),
      cause: 'confusao_conceitual',
      summary: `Erro na questão inédita sobre ${topic?.title ?? q.topicId}: marcou ${selectedAnswers[q.id] ?? '—'}, gabarito ${q.correctLetter}.`,
      decisiveRule: q.explanation.slice(0, 400),
      resolved: false,
      createdAt: new Date().toISOString(),
      nextReviewDate: addDaysSaoPaulo(today, 2),
    });
    setLoggedErrorIds((prev) => ({ ...prev, [q.id]: true }));
  };

  return (
    <div
      className={`rounded-lg border border-[#E5E7EB] dark:border-slate-700 bg-white dark:bg-slate-900 ${
        compact ? 'p-4' : 'p-5 sm:p-6'
      } space-y-4`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span className="font-semibold text-[#1E3A8A] dark:text-sky-300">
              {topicId} · {frontMeta?.shortLabel ?? 'TRT-MG'}
            </span>
            <span className="text-[#6B7280] dark:text-slate-400">
              {canonicalCount === 0
                ? 'Sem questões existentes no banco oficial'
                : `${canonicalCount} questão(ões) no banco oficial`}
            </span>
            {topicHighlights.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[#B45309] dark:text-amber-300 font-medium">
                <BookMarked className="w-3 h-3" />
                {topicHighlights.length} grifo(s) no PDF usados como foco
              </span>
            )}
          </div>
          <h3 className="font-serif text-lg font-semibold text-[#111827] dark:text-slate-50">
            {canonicalCount === 0
              ? 'Gerador de Questões Inéditas (cobertura de lacuna no banco)'
              : 'Treino Inédito de Ponto Fraco (IA estilo FCC / TRT)'}
          </h3>
          <p className="text-xs text-[#4B5563] dark:text-slate-400">
            {canonicalCount === 0
              ? `O tópico "${topic?.title ?? topicId}" ainda não possui questões cadastradas no banco oficial. Gere uma bateria inédita fundamentada nos seus grifos e no edital.`
              : `Gere questões inéditas quando quiser reforço extra sobre "${topic?.title ?? topicId}" com foco nos seus erros e trechos grifados.`}
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void handleGenerate(3)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-[#1E3A8A] dark:bg-sky-600 text-white text-xs font-medium hover:bg-[#172554] dark:hover:bg-sky-500 disabled:opacity-60 whitespace-nowrap shrink-0 self-start"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : questions.length > 0 ? (
            <RefreshCw className="w-3.5 h-3.5" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" />
          )}
          {loading
            ? 'Elaborando questões...'
            : questions.length > 0
              ? 'Gerar nova bateria (3)'
              : 'Gerar 3 questões inéditas'}
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded bg-[#FEF2F2] dark:bg-red-950/50 border border-[#FECACA] dark:border-red-800 text-xs text-[#B91C1C] dark:text-red-300 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {questions.length > 0 && (
        <div className="space-y-4">
          {questions.map((q, idx) => {
            const chosen = selectedAnswers[q.id];
            const revealed = Boolean(revealedIds[q.id]);
            const isCorrect = revealed && chosen === q.correctLetter;

            return (
              <div
                key={q.id}
                className="p-4 rounded-lg border border-[#E5E7EB] dark:border-slate-700 bg-[#FAF9F6] dark:bg-slate-800/60 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#6B7280] dark:text-slate-400">
                  <span>
                    Questão Inédita {idx + 1} · Nível {q.difficulty === 'dificil' ? 'Difícil' : 'Médio'}
                    {q.groundedInHighlights ? ' · Ancorada nos seus grifos' : ''}
                  </span>
                  <span>Gabarito oculto até conferência</span>
                </div>

                <p className="text-sm text-[#111827] dark:text-slate-100 leading-relaxed font-medium">
                  {q.stem}
                </p>

                <div className="space-y-1.5">
                  {q.options.map((opt) => {
                    const isPicked = chosen === opt.letter;
                    const isRightOpt = revealed && opt.letter === q.correctLetter;
                    const isWrongPick = revealed && isPicked && opt.letter !== q.correctLetter;

                    let style =
                      'border-[#E5E7EB] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#1F2937] dark:text-slate-200 hover:bg-[#F1F5F9] dark:hover:bg-slate-800';
                    if (isRightOpt) {
                      style =
                        'border-[#15803D] bg-[#F0FDF4] dark:bg-emerald-950/50 text-[#166534] dark:text-emerald-200';
                    } else if (isWrongPick) {
                      style =
                        'border-[#DC2626] bg-[#FEF2F2] dark:bg-red-950/50 text-[#B91C1C] dark:text-red-200';
                    } else if (isPicked) {
                      style =
                        'border-[#1E3A8A] dark:border-sky-500 bg-[#EFF6FF] dark:bg-sky-950/40 text-[#1E3A8A] dark:text-sky-200';
                    }

                    return (
                      <button
                        key={opt.letter}
                        type="button"
                        disabled={revealed}
                        onClick={() =>
                          setSelectedAnswers((prev) => ({ ...prev, [q.id]: opt.letter }))
                        }
                        className={`w-full text-left px-3 py-2 rounded border text-xs sm:text-sm flex items-start gap-2.5 transition-colors ${style}`}
                      >
                        <span className="font-mono font-semibold shrink-0">{opt.letter})</span>
                        <span className="leading-relaxed">{opt.text}</span>
                      </button>
                    );
                  })}
                </div>

                {!revealed ? (
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-[#6B7280] dark:text-slate-400">
                      {chosen
                        ? `Alternativa ${chosen} marcada. Pronto para conferir.`
                        : 'Marque uma alternativa antes de revelar o gabarito.'}
                    </span>
                    <button
                      type="button"
                      disabled={!chosen}
                      onClick={() => setRevealedIds((prev) => ({ ...prev, [q.id]: true }))}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#1E3A8A] dark:bg-sky-600 text-white text-xs font-medium hover:bg-[#172554] dark:hover:bg-sky-500 disabled:opacity-40 whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Conferir gabarito
                    </button>
                  </div>
                ) : (
                  <div className="p-3.5 rounded bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-700 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div
                        className={`inline-flex items-center gap-1.5 font-semibold ${
                          isCorrect
                            ? 'text-[#15803D] dark:text-emerald-400'
                            : 'text-[#B91C1C] dark:text-red-400'
                        }`}
                      >
                        {isCorrect ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <XCircle className="w-4 h-4" />
                        )}
                        <span>
                          {isCorrect
                            ? `Acertou! Gabarito: ${q.correctLetter}`
                            : `Você marcou ${chosen} · Gabarito: ${q.correctLetter}`}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-[#6B7280] dark:text-slate-400">
                        Base: {q.legalBasis}
                      </span>
                    </div>

                    <p className="text-[#1F2937] dark:text-slate-200 leading-relaxed">
                      <strong>Regra decisiva:</strong> {q.explanation}
                    </p>

                    {q.optionNotes.length > 0 && (
                      <ul className="space-y-1 text-[#4B5563] dark:text-slate-300 border-t border-[#F1F5F9] dark:border-slate-800 pt-2">
                        {q.optionNotes.map((note, nIdx) => (
                          <li key={nIdx}>{note}</li>
                        ))}
                      </ul>
                    )}

                    {!isCorrect && onSaveErrorEntry && (
                      <div className="pt-1">
                        <button
                          type="button"
                          disabled={Boolean(loggedErrorIds[q.id])}
                          onClick={() => void handleLogToErrorNotebook(q)}
                          className="text-xs font-medium text-[#B91C1C] dark:text-red-300 hover:underline disabled:opacity-50"
                        >
                          {loggedErrorIds[q.id]
                            ? 'Salvo no Caderno de Erros (revisão em D+2)'
                            : '+ Enviar este erro para o Caderno de Erros'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {gradedCount > 0 && onRecordPracticeBatch && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E5E7EB] dark:border-slate-700">
              <div className="text-xs font-mono tabular-nums text-[#374151] dark:text-slate-300">
                Conferidas: {gradedCount}/{questions.length} · Acertos: {correctCount}/{gradedCount}
              </div>
              <button
                type="button"
                onClick={() => void handleRegisterBatch()}
                className="px-3.5 py-2 rounded bg-[#15803D] text-white text-xs font-medium hover:bg-[#166534] whitespace-nowrap"
              >
                Registrar desempenho no Diário
              </button>
            </div>
          )}

          {savedNotice && (
            <div className="p-3 rounded bg-[#F0FDF4] dark:bg-emerald-950/40 border border-[#BBF7D0] dark:border-emerald-800 text-xs text-[#166534] dark:text-emerald-200">
              {savedNotice}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
