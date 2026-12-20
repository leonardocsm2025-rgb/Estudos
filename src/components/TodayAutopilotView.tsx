import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  FolderSync,
  History,
  Play,
  PlusCircle,
  ShieldCheck,
} from 'lucide-react';
import { FRONT_METADATA } from '../data/canonicalRules';
import { computeEstudeiAnalytics } from '../engine/analytics';
import { computeConsolidatedMetrics, getNextEligibleFront } from '../engine/autopilot';
import { formatDateBr, getGuidedReviewQueue } from '../engine/spacedRepetition';
import type { FrontId, UserStudyState } from '../types/study';
import type { AppSection } from './TopBar';

interface TodayAutopilotViewProps {
  state: UserStudyState;
  hasDriveToken: boolean;
  driveConnectedCount: number;
  geminiConfigured: boolean;
  onStartCommand: (command: string, overrideFrontId?: FrontId) => void;
  onNavigate: (section: AppSection) => void;
  onAuthorizeDrive: () => void;
  onOpenManualStudy: () => void;
}

export const TodayAutopilotView: React.FC<TodayAutopilotViewProps> = ({
  state,
  hasDriveToken,
  driveConnectedCount,
  geminiConfigured,
  onStartCommand,
  onNavigate,
  onAuthorizeDrive,
  onOpenManualStudy,
}) => {
  const [commandInput, setCommandInput] = useState('Continuar. Tenho 55 minutos');
  const metrics = computeConsolidatedMetrics(state);
  const analytics = computeEstudeiAnalytics(state);
  const reviewQueue = getGuidedReviewQueue(state);
  const nextFront = getNextEligibleFront(state);
  const nextFrontMeta = FRONT_METADATA[nextFront];
  const nextCursor = state.frontCursors[nextFront];
  const hasAnyPartial = state.activeFronts.some((f) => {
    const c = state.frontCursors[f];
    const prog = c ? state.topicProgress[c.currentTopicId] : undefined;
    return Boolean(prog && prog.theoryPartialPage !== null);
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onStartCommand(commandInput.trim() || 'Continuar. Tenho 55 minutos');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Hero Autopilot Prompt */}
      <section className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280] dark:text-slate-400">
          <span>
            {state.mode === 'demo'
              ? 'Modo Demo Isolado · Nenhum dado grava na conta Google real'
              : 'Plano ativo · Edital TRT-MG 01/2022 + retificação Informática'}
          </span>
          <span className="font-mono tabular-nums">
            Meta semanal: {state.weeklyHoursTarget}h · {state.activeFronts.length} frentes ativas
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#111827] dark:text-slate-100 tracking-tight">
            {hasAnyPartial
              ? 'Retomar sessão em andamento ou iniciar novo bloco'
              : 'Entrar e estudar na ordem certa'}
          </h1>
          <p className="text-sm sm:text-base text-[#4B5563] dark:text-slate-400 max-w-[68ch] leading-relaxed">
            Diga quanto tempo tem ou informe um alvo. O sistema combina revisões devidas, cota mínima de questões e o próximo trecho validado por pré-requisitos.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder="Ex.: Continuar. Tenho 45 minutos · ou · Quero ir direto à p. 43 de G28"
            className="flex-1 px-4 py-3 rounded border border-[#D1D5DB] dark:border-slate-700 bg-[#FAF9F6] dark:bg-slate-950 text-sm text-[#111827] dark:text-slate-100 focus:outline-none focus:border-[#1E3A8A] dark:focus:border-sky-400"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#172554] transition-colors shrink-0"
          >
            <Play className="w-4 h-4" />
            Executar comando
          </button>
        </form>

        {/* Quick Time Chips (functional interactive buttons, not decorative pills) */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[#6B7280] dark:text-slate-400 mr-1">Atalhos rápidos:</span>
            {[
              { label: 'Sessão padrão (55 min)', cmd: 'Continuar. Tenho 55 minutos' },
              { label: 'Sessão média (45 min)', cmd: 'Continuar. Tenho 45 minutos' },
              { label: 'Sessão curta (25 min)', cmd: 'Continuar. Tenho 25 minutos' },
              { label: 'Testar bloqueio G28 p. 43', cmd: 'Quero ir direto à p. 43 de G28' },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setCommandInput(preset.cmd);
                  onStartCommand(preset.cmd);
                }}
                className="px-3 py-1.5 rounded border border-[#E5E7EB] dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-800 text-[#111827] dark:text-slate-100 hover:bg-[#E2E8F0] dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenManualStudy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#1E3A8A]/30 dark:border-sky-700 bg-white dark:bg-slate-900 text-[#1E3A8A] dark:text-sky-400 font-medium hover:bg-[#EFF6FF] dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Registrar estudo avulso
          </button>
        </div>
      </section>

      {/* Estudei Compact Summary Card (Consistency, Weekly Goal, Weak Spots) */}
      <section className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1">
          <div>
            <div className="text-xs text-[#6B7280] dark:text-slate-400">Constância ativa</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#111827] dark:text-slate-100">
              {analytics.currentStreakDays}{' '}
              <span className="text-xs font-normal text-[#6B7280] dark:text-slate-400">
                {analytics.currentStreakDays === 1 ? 'dia seguido' : 'dias seguidos'} · recorde {analytics.bestStreakDays}d
              </span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs text-[#6B7280] dark:text-slate-400">
              <span>Meta semanal</span>
              <span className="font-mono tabular-nums text-[#111827] dark:text-slate-100">
                {analytics.currentWeekHours.toFixed(1)}h / {analytics.weeklyTargetHours}h ({analytics.weeklyGoalPercent}%)
              </span>
            </div>
            <div className="mt-2 h-2 w-full rounded bg-[#F1F5F9] dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-[#1E3A8A] dark:bg-sky-500"
                style={{ width: `${Math.min(100, analytics.weeklyGoalPercent)}%` }}
              />
            </div>
          </div>

          <div>
            <div className="text-xs text-[#6B7280] dark:text-slate-400">Mapa de pontos fracos</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#111827] dark:text-slate-100">
              {analytics.weakSpotsMap.length}{' '}
              <span className="text-xs font-normal text-[#6B7280] dark:text-slate-400">
                tópico(s) · {analytics.criticalWeakCount} crítico(s)
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('estatisticas')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-[#E5E7EB] dark:border-slate-700 bg-[#FAF9F6] dark:bg-slate-800 text-xs font-medium text-[#111827] dark:text-slate-100 hover:bg-[#F1F5F9] dark:hover:bg-slate-700 whitespace-nowrap"
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-sky-400" />
            Ver Estatísticas
          </button>
        </div>
      </section>

      {/* Consolidated Zero-Contamination KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-5">
          <div className="text-xs text-[#6B7280] dark:text-slate-400">Pontos do edital concluídos</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#111827] dark:text-slate-100">
            {metrics.studiedTopicsCount}{' '}
            <span className="text-sm font-normal text-[#6B7280] dark:text-slate-400">
              / {metrics.totalUniqueTopics}
            </span>
          </div>
          <div className="mt-1 text-xs text-[#4B5563] dark:text-slate-400 font-mono tabular-nums">
            Retidos (D+7+): {metrics.retainedTopicsCount}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-5">
          <div className="text-xs text-[#6B7280] dark:text-slate-400">Sessões e tempo líquido</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#111827] dark:text-slate-100">
            {metrics.totalSessionsCount}{' '}
            <span className="text-sm font-normal text-[#6B7280] dark:text-slate-400">sessões</span>
          </div>
          <div className="mt-1 text-xs text-[#4B5563] dark:text-slate-400 font-mono tabular-nums">
            {metrics.totalNetMinutes} min acumulados
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-5">
          <div className="text-xs text-[#6B7280] dark:text-slate-400">Revisões devidas agora</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#111827] dark:text-slate-100">
            {metrics.dueReviewsCount}
          </div>
          <div className="mt-1 text-xs text-[#4B5563] dark:text-slate-400 font-mono tabular-nums">
            Atrasadas: {metrics.overdueReviewsCount} · Próximas: {reviewQueue.proximas.length}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-5">
          <div className="text-xs text-[#6B7280] dark:text-slate-400">Questões e acertos</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#111827] dark:text-slate-100">
            {metrics.totalQuestionsAttempted}{' '}
            <span className="text-sm font-normal text-[#6B7280] dark:text-slate-400">
              ({metrics.accuracyPercent}%)
            </span>
          </div>
          <div className="mt-1 text-xs text-[#4B5563] dark:text-slate-400 font-mono tabular-nums">
            Caderno de erros: {state.errorNotebook.filter((e) => !e.resolved).length} em aberto
          </div>
        </div>
      </section>

      {/* Main 2-Column Editorial Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Next Step & Active Front Cursors */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-xl font-semibold text-[#111827] dark:text-slate-100">
                Próxima frente indicada no ciclo
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('edital')}
                className="text-xs font-medium text-[#1E3A8A] dark:text-sky-400 hover:underline"
              >
                Ajustar frentes (1–8)
              </button>
            </div>

            <div className="p-4 rounded border border-[#E5E7EB] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-950 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#111827] dark:text-slate-100">
                  {nextFrontMeta.label}
                </span>
                <span className="text-xs font-mono text-[#1E3A8A] dark:text-sky-400">
                  Ponto atual: {nextCursor.currentTopicId}
                </span>
              </div>
              <p className="text-xs text-[#4B5563] dark:text-slate-400 leading-relaxed">
                {nextCursor.resumeNote
                  ? `Próximo ponto salvo: ${nextCursor.resumeNote}`
                  : nextFrontMeta.entrySummary}
              </p>
              <p className="text-xs text-[#6B7280] dark:text-slate-400 font-mono">
                Fonte: {nextFrontMeta.entrySourceDetail}
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() =>
                    onStartCommand(commandInput.trim() || 'Continuar. Tenho 55 minutos', nextFront)
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#172554]"
                >
                  <span>
                    {nextCursor.resumeNote ? 'Continuar deste ponto' : 'Abrir esta frente agora'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Active Front Cursors Table */}
            <div className="space-y-2 pt-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] dark:text-slate-400">
                Frentes ativas no seu ciclo
              </h3>
              <div className="divide-y divide-[#E5E7EB] dark:divide-slate-800 border border-[#E5E7EB] dark:border-slate-800 rounded">
                {state.activeFronts.map((fid) => {
                  const meta = FRONT_METADATA[fid];
                  const cursor = state.frontCursors[fid];
                  const fMetrics = metrics.byFront[fid];
                  return (
                    <div
                      key={fid}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white dark:bg-slate-900"
                    >
                      <div className="space-y-0.5">
                        <div className="text-sm font-medium text-[#111827] dark:text-slate-100">
                          {meta.label}
                          {cursor.paused && (
                            <span className="ml-2 text-xs text-[#B45309] dark:text-amber-400 font-normal">
                              (Pausada)
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#6B7280] dark:text-slate-400 font-mono tabular-nums">
                          Cursor: {cursor.currentTopicId} · Formato: {cursor.preferredFormat.toUpperCase()} · Estudados: {fMetrics.studiedCount}/{fMetrics.totalRows}
                          {cursor.resumeNote ? ` · Parcial: ${cursor.resumeNote}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onStartCommand(commandInput.trim() || 'Continuar. Tenho 55 minutos', fid)
                        }
                        className="px-3 py-1.5 rounded border border-[#E5E7EB] dark:border-slate-700 text-xs font-medium text-[#111827] dark:text-slate-100 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 self-start sm:self-auto shrink-0"
                      >
                        Estudar esta frente
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right Col: Radar + Drive Status + Preserved Historical Card */}
        <div className="space-y-6">
          {/* Zero Blind Spots Radar */}
          <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-5 space-y-4">
            <h2 className="font-serif text-lg font-semibold text-[#111827] dark:text-slate-100">
              Radar sem pontos cegos
            </h2>
            <ul className="space-y-2.5 text-xs">
              <li className="flex items-start gap-2">
                {metrics.radar.revisoesEmDia ? (
                  <CheckCircle2 className="w-4 h-4 text-[#15803D] dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <Clock className="w-4 h-4 text-[#B45309] dark:text-amber-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-medium text-[#111827] dark:text-slate-100">
                    {metrics.radar.revisoesEmDia
                      ? 'Revisões em dia'
                      : `${metrics.overdueReviewsCount} revisão(ões) em atraso`}
                  </div>
                  <div className="text-[#6B7280] dark:text-slate-400">
                    Escala: Mesma noite → D+2 → D+7 → D+21 → D+45 → D+90
                  </div>
                </div>
              </li>

              <li className="flex items-start gap-2">
                {metrics.radar.cotaQuestoesOk ? (
                  <CheckCircle2 className="w-4 h-4 text-[#15803D] dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-[#B45309] dark:text-amber-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-medium text-[#111827] dark:text-slate-100">
                    {metrics.radar.cotaQuestoesOk
                      ? 'Cota mínima de questões em ordem'
                      : 'Há ponto estudado aguardando cota de questões'}
                  </div>
                  <div className="text-[#6B7280] dark:text-slate-400">
                    Mínimo de 3 a 5 questões sem gabarito antes de considerar retido.
                  </div>
                </div>
              </li>

              <li className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-[#1E3A8A] dark:text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium text-[#111827] dark:text-slate-100">
                    Pré-requisitos e ordem pedagógica ativos
                  </div>
                  <div className="text-[#6B7280] dark:text-slate-400">
                    Bloqueia saltos avançados (ex.: G28 p. 43, Crase, Execução) sem base.
                  </div>
                </div>
              </li>

              <li className="flex items-start gap-2">
                <FolderSync className="w-4 h-4 text-[#1E3A8A] dark:text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium text-[#111827] dark:text-slate-100">
                    PDFs no Google Drive: {driveConnectedCount}/13 mapeados
                  </div>
                  <div className="text-[#6B7280] dark:text-slate-400">
                    {hasDriveToken
                      ? 'Leitura sob demanda habilitada na pasta Arquivos.'
                      : 'Autorize com sua conta Google para ler os volumes 06 e 08–19.'}
                  </div>
                  {!hasDriveToken && (
                    <button
                      type="button"
                      onClick={onAuthorizeDrive}
                      className="mt-1.5 text-[#1E3A8A] dark:text-sky-400 font-medium hover:underline"
                    >
                      Conectar Google Drive agora
                    </button>
                  )}
                </div>
              </li>
            </ul>

            {!geminiConfigured && (
              <div className="p-3 rounded bg-[#F1F5F9] dark:bg-slate-800 text-xs text-[#4B5563] dark:text-slate-300">
                Tutoria IA aguardando configuração de segredo no servidor; o planejador, pré-requisitos, questões e revisões funcionam normalmente.
              </div>
            )}
          </div>

          {/* Separated Preserved Historical Record (never mixed into active mastery) */}
          <div className="bg-[#F1F5F9] dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#111827] dark:text-slate-100">
              <History className="w-4 h-4 text-[#4B5563] dark:text-slate-400" />
              <span>Registro histórico anterior (apenas referência)</span>
            </div>
            <div className="space-y-2.5">
              {state.historicalNotes.map((h) => (
                <div key={h.id} className="text-xs text-[#4B5563] dark:text-slate-400 leading-relaxed">
                  <div className="font-medium text-[#111827] dark:text-slate-100">
                    {h.id} · {h.label}
                  </div>
                  <p className="mt-0.5">{h.detail}</p>
                </div>
              ))}
            </div>
            <div className="text-[11px] text-[#6B7280] dark:text-slate-400 pt-1 border-t border-[#E5E7EB] dark:border-slate-800">
              Excluído integralmente de desbloqueios, acertos e revisões. Útil apenas como memória documental.
            </div>
          </div>

          {/* Recent Diary Activity Preview */}
          <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-lg font-semibold text-[#111827] dark:text-slate-100">
                Últimos registros
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('diario')}
                className="text-xs text-[#1E3A8A] dark:text-sky-400 hover:underline"
              >
                Ver diário completo
              </button>
            </div>
            {state.diaryEvents.length === 0 ? (
              <p className="text-xs text-[#6B7280] dark:text-slate-400">
                Nenhuma sessão registrada ainda. Você está iniciando do zero absoluto.
              </p>
            ) : (
              <ul className="space-y-2 text-xs">
                {state.diaryEvents.slice(0, 4).map((ev) => (
                  <li key={ev.idempotencyKey} className="border-b border-[#F1F5F9] dark:border-slate-800 pb-2 last:border-0">
                    <div className="font-medium text-[#111827] dark:text-slate-100">{ev.summary}</div>
                    <div className="text-[#6B7280] dark:text-slate-400 font-mono tabular-nums mt-0.5">
                      {formatDateBr(ev.occurredAt)} · {ev.netMinutes ?? 0} min · {ev.partial ? 'Parcial' : 'Concluído'}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
