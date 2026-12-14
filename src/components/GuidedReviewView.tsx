import React, { useState } from 'react';
import { CheckCircle2, Eye, HelpCircle, RotateCcw, ShieldCheck } from 'lucide-react';
import { TOPIC_BY_ID } from '../data/canonicalRegistry';
import { FRONT_METADATA } from '../data/canonicalRules';
import {
  formatDateBr,
  getGuidedReviewQueue,
  getReviewStageLabel,
} from '../engine/spacedRepetition';
import type { ConfidenceLevel, ReviewScheduleItem, UserStudyState } from '../types/study';

interface GuidedReviewViewProps {
  state: UserStudyState;
  onRecordReview: (input: {
    item: ReviewScheduleItem;
    confidence: ConfidenceLevel;
    correct: boolean;
    note: string;
  }) => Promise<{ nextDueDate: string; stageLabel: string; needsVariedPractice: boolean }>;
}

export const GuidedReviewView: React.FC<GuidedReviewViewProps> = ({
  state,
  onRecordReview,
}) => {
  const bucket = getGuidedReviewQueue(state);
  const currentCard = bucket.allDue[0] ?? null;

  const [revealed, setRevealed] = useState(false);
  const [note, setNote] = useState('');
  const [lastOutcomeMsg, setLastOutcomeMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="space-y-1">
        <h1 className="font-serif text-3xl font-semibold text-[#111827]">
          Revisão espaçada guiada
        </h1>
        <p className="text-sm text-[#4B5563]">
          Recordação ativa com gabarito oculto antes da tentativa. Erro reagenda em D+2, insegurança/consulta em D+3 e conclusão tardia preserva intervalo mínimo de +2 dias.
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
                  Explique em voz alta ou mentalmente os critérios principais, exceções e a aplicação em prova deste ponto antes de revelar a localização e gabarito-base.
                </div>

                {!revealed ? (
                  <button
                    type="button"
                    onClick={() => setRevealed(true)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#172554]"
                  >
                    <Eye className="w-4 h-4" />
                    Revelar fonte e resposta-base
                  </button>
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
                        className="flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-[#15803D] text-white text-xs font-medium hover:bg-[#166534]"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Seguro e acertei (avançar)
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleGrade('inseguro', true)}
                        className="flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-[#D97706] bg-[#FFFBEB] text-[#92400E] text-xs font-medium hover:bg-[#FEF3C7]"
                      >
                        <HelpCircle className="w-4 h-4" />
                        Inseguro / chute (+3 dias)
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleGrade('consulta', true)}
                        className="flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-[#E5E7EB] bg-[#F1F5F9] text-[#111827] text-xs font-medium hover:bg-[#E2E8F0]"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        Consultei material (+3 dias)
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleGrade('erro', false)}
                        className="flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C] text-xs font-medium hover:bg-[#FEE2E2]"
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
