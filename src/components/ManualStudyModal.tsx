import React, { useMemo, useState } from 'react';
import { PlusCircle, X } from 'lucide-react';
import { CANONICAL_TOPICS, TOPIC_BY_ID } from '../data/canonicalRegistry';
import { ALL_FRONT_IDS, FRONT_METADATA } from '../data/canonicalRules';
import { getTodaySaoPaulo } from '../engine/spacedRepetition';
import type { ConfidenceLevel, DiaryEventType, FrontId } from '../types/study';

interface ManualStudyModalProps {
  isOpen: boolean;
  defaultFrontId?: FrontId;
  onClose: () => void;
  onSubmit: (input: {
    type: Extract<DiaryEventType, 'simulado' | 'sessao' | 'tentativa' | 'revisao'>;
    dateStr: string;
    frontId: FrontId;
    topicId: string | null;
    netMinutes: number;
    questionsAttempted: number;
    questionsCorrect: number;
    confidence: ConfidenceLevel;
    markTheoryStudied: boolean;
    summary: string;
  }) => Promise<void>;
}

const EVENT_TYPE_OPTIONS: Array<{
  id: Extract<DiaryEventType, 'simulado' | 'sessao' | 'tentativa' | 'revisao'>;
  label: string;
  hint: string;
}> = [
  {
    id: 'simulado',
    label: 'Simulado completo / parcial',
    hint: 'Registra tempo, acertos e questões sem alterar a ordem automática das frentes.',
  },
  {
    id: 'sessao',
    label: 'Videoaula ou leitura avulsa',
    hint: 'Registra horas líquidas e, se quiser, marca a teoria do tópico como concluída.',
  },
  {
    id: 'tentativa',
    label: 'Bateria avulsa de questões',
    hint: 'Soma questões feitas, acertos e tempo ao tópico e às estatísticas semanais.',
  },
  {
    id: 'revisao',
    label: 'Revisão extra avulsa',
    hint: 'Registra revisão fora da fila principal mantendo o histórico real.',
  },
];

export const ManualStudyModal: React.FC<ManualStudyModalProps> = ({
  isOpen,
  defaultFrontId = 'direito_trabalho',
  onClose,
  onSubmit,
}) => {
  const [type, setType] = useState<
    Extract<DiaryEventType, 'simulado' | 'sessao' | 'tentativa' | 'revisao'>
  >('simulado');
  const [dateStr, setDateStr] = useState<string>(() => getTodaySaoPaulo());
  const [frontId, setFrontId] = useState<FrontId>(defaultFrontId);
  const [topicFilter, setTopicFilter] = useState('');
  const [topicId, setTopicId] = useState<string>('__GERAL__');
  const [netMinutes, setNetMinutes] = useState<number>(60);
  const [questionsAttempted, setQuestionsAttempted] = useState<number>(20);
  const [questionsCorrect, setQuestionsCorrect] = useState<number>(15);
  const [confidence, setConfidence] = useState<ConfidenceLevel>('seguro');
  const [markTheoryStudied, setMarkTheoryStudied] = useState<boolean>(false);
  const [summary, setSummary] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredTopics = useMemo(() => {
    const q = topicFilter.trim().toLowerCase();
    return CANONICAL_TOPICS.filter((t) => {
      const matchesFront = t.visibleFrontIds.includes(frontId);
      if (!q && !matchesFront) return false;
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.groupCode.toLowerCase().includes(q)
      );
    });
  }, [frontId, topicFilter]);

  if (!isOpen) return null;

  const selectedTopic = topicId !== '__GERAL__' ? TOPIC_BY_ID[topicId] : null;
  const activeTypeMeta = EVENT_TYPE_OPTIONS.find((opt) => opt.id === type)!;

  const handleFrontChange = (nextFront: FrontId) => {
    setFrontId(nextFront);
    if (type !== 'simulado') {
      const firstOfFront = CANONICAL_TOPICS.find((t) =>
        t.visibleFrontIds.includes(nextFront),
      );
      if (firstOfFront) {
        setTopicId(firstOfFront.id);
      }
    }
  };

  const handleTypeChange = (
    nextType: Extract<DiaryEventType, 'simulado' | 'sessao' | 'tentativa' | 'revisao'>,
  ) => {
    setType(nextType);
    if (nextType === 'sessao') {
      setQuestionsAttempted(0);
      setQuestionsCorrect(0);
      if (topicId === '__GERAL__') {
        const first = CANONICAL_TOPICS.find((t) => t.visibleFrontIds.includes(frontId));
        if (first) setTopicId(first.id);
      }
    } else if (nextType === 'simulado') {
      setMarkTheoryStudied(false);
      if (questionsAttempted === 0) {
        setQuestionsAttempted(30);
        setQuestionsCorrect(22);
      }
    } else {
      setMarkTheoryStudied(false);
      if (topicId === '__GERAL__') {
        const first = CANONICAL_TOPICS.find((t) => t.visibleFrontIds.includes(frontId));
        if (first) setTopicId(first.id);
      }
      if (questionsAttempted === 0) {
        setQuestionsAttempted(10);
        setQuestionsCorrect(8);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    if (netMinutes <= 0 && questionsAttempted <= 0) {
      setErrorMsg('Informe ao menos os minutos líquidos ou a quantidade de questões.');
      return;
    }

    if (type !== 'simulado' && topicId === '__GERAL__') {
      setErrorMsg('Selecione um tópico específico do edital para este tipo de registro.');
      return;
    }

    const safeAttempted = Math.max(0, Math.round(questionsAttempted));
    const safeCorrect = Math.max(0, Math.min(safeAttempted, Math.round(questionsCorrect)));

    setSubmitting(true);
    try {
      const autoTitle =
        summary.trim() ||
        `${activeTypeMeta.label}${selectedTopic ? ` · ${selectedTopic.id} (${selectedTopic.title})` : ` · ${FRONT_METADATA[frontId].label}`}`;

      await onSubmit({
        type,
        dateStr,
        frontId,
        topicId: selectedTopic ? selectedTopic.id : null,
        netMinutes: Math.max(0, Math.round(netMinutes)),
        questionsAttempted: safeAttempted,
        questionsCorrect: safeCorrect,
        confidence,
        markTheoryStudied: type === 'sessao' && Boolean(selectedTopic) && markTheoryStudied,
        summary: autoTitle,
      });
      setSummary('');
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível salvar o estudo avulso.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111827]/60 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-study-modal-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg w-full max-w-2xl shadow-lg overflow-hidden my-auto">
        <div className="px-6 py-4 bg-[#FAF9F6] dark:bg-slate-950 border-b border-[#E5E7EB] dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2
              id="manual-study-modal-title"
              className="font-serif text-xl font-semibold text-[#111827] dark:text-slate-100"
            >
              Registrar estudo manual avulso
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-slate-400 mt-0.5">
              Adiciona horas líquidas, questões e histórico real sem alterar os cursores do ciclo guiado.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-1.5 rounded border border-[#E5E7EB] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#4B5563] dark:text-slate-300 hover:text-[#111827] dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Type Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#374151] dark:text-slate-300">
              Tipo de registro
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {EVENT_TYPE_OPTIONS.map((opt) => {
                const active = type === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleTypeChange(opt.id)}
                    className={`p-3 rounded border text-left transition-colors ${
                      active
                        ? 'border-[#1E3A8A] dark:border-sky-500 bg-[#EFF6FF] dark:bg-sky-950/50 text-[#111827] dark:text-slate-100'
                        : 'border-[#E5E7EB] dark:border-slate-800 bg-white dark:bg-slate-950 text-[#4B5563] dark:text-slate-300 hover:bg-[#FAF9F6] dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#111827] dark:text-slate-100">{opt.label}</div>
                    <div className="text-[11px] text-[#6B7280] dark:text-slate-400 mt-0.5 leading-snug">
                      {opt.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-slate-300 mb-1">
                Data do estudo
              </label>
              <input
                type="date"
                value={dateStr}
                max={getTodaySaoPaulo()}
                onChange={(e) => setDateStr(e.target.value)}
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-[#111827] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-slate-300 mb-1">
                Disciplina / Frente principal
              </label>
              <select
                value={frontId}
                onChange={(e) => handleFrontChange(e.target.value as FrontId)}
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 text-xs text-[#111827] dark:text-slate-100 bg-white dark:bg-slate-950"
              >
                {ALL_FRONT_IDS.map((fid) => (
                  <option key={fid} value={fid}>
                    {FRONT_METADATA[fid].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Full 452-topic searchable selector */}
          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-medium text-[#374151] dark:text-slate-300">
                Ponto do edital ({filteredTopics.length} disponíveis)
              </label>
              <input
                type="text"
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
                placeholder="Filtrar por código (ex.: M067.01) ou assunto..."
                className="w-full sm:w-72 px-2.5 py-1.5 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#111827] dark:text-slate-100"
              />
            </div>
            <select
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
              className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 text-xs font-mono text-[#111827] dark:text-slate-100 bg-white dark:bg-slate-950"
            >
              {type === 'simulado' && (
                <option value="__GERAL__">
                  Geral / Simulado completo (várias disciplinas)
                </option>
              )}
              {filteredTopics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.id} · {t.title}
                </option>
              ))}
            </select>
          </div>

          {/* Metrics Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-slate-300 mb-1">
                Tempo líquido (min)
              </label>
              <input
                type="number"
                min={0}
                max={720}
                value={netMinutes}
                onChange={(e) => setNetMinutes(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums text-[#111827] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-slate-300 mb-1">
                Questões feitas
              </label>
              <input
                type="number"
                min={0}
                max={300}
                value={questionsAttempted}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value));
                  setQuestionsAttempted(val);
                  if (questionsCorrect > val) setQuestionsCorrect(val);
                }}
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums text-[#111827] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-slate-300 mb-1">
                Acertos
              </label>
              <input
                type="number"
                min={0}
                max={questionsAttempted}
                value={questionsCorrect}
                onChange={(e) =>
                  setQuestionsCorrect(
                    Math.max(0, Math.min(questionsAttempted, Number(e.target.value))),
                  )
                }
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums text-[#111827] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-slate-300 mb-1">
                Confiança
              </label>
              <select
                value={confidence}
                onChange={(e) => setConfidence(e.target.value as ConfidenceLevel)}
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 text-xs bg-white dark:bg-slate-950 text-[#111827] dark:text-slate-100"
              >
                <option value="seguro">Seguro</option>
                <option value="inseguro">Inseguro</option>
                <option value="consulta">Com consulta</option>
                <option value="erro">Erros / Lacuna</option>
              </select>
            </div>
          </div>

          {type === 'sessao' && selectedTopic && (
            <label className="flex items-start gap-2.5 p-3 rounded border border-[#E5E7EB] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-950 text-xs text-[#374151] dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={markTheoryStudied}
                onChange={(e) => setMarkTheoryStudied(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <strong>Marcar teoria deste ponto como concluída</strong> e agendar revisão inicial ("Mesma noite") para {selectedTopic.id}.
              </span>
            </label>
          )}

          <div>
            <label className="block text-xs font-medium text-[#374151] dark:text-slate-300 mb-1">
              Descrição / Observação (opcional)
            </label>
            <input
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Ex.: Simulado FUMARC 01, Videoaula 04 prof. Aragonê, Bateria QConcursos..."
              className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#111827] dark:text-slate-100"
            />
          </div>

          {errorMsg && (
            <div className="p-3 rounded bg-[#FEF2F2] dark:bg-red-950/60 border border-[#FECACA] dark:border-red-800 text-xs text-[#B91C1C] dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E7EB] dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded border border-[#E5E7EB] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#4B5563] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#172554] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              {submitting ? 'Salvando...' : 'Salvar no Diário'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
