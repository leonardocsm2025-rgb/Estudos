import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calendar,
  Flame,
  PlusCircle,
  Target,
} from 'lucide-react';
import { ALL_FRONT_IDS, FRONT_METADATA } from '../data/canonicalRules';
import { computeEstudeiAnalytics, type DailyConsistencyCell } from '../engine/analytics';
import { computeConsolidatedMetrics } from '../engine/autopilot';
import { formatDateBr } from '../engine/spacedRepetition';
import type { FrontId, UserStudyState } from '../types/study';
import type { AppSection } from './TopBar';

interface StatisticsViewProps {
  state: UserStudyState;
  hasMoreEvents?: boolean;
  loadingMoreEvents?: boolean;
  onEnsureAllEventsLoaded?: () => Promise<UserStudyState>;
  onLaunchTopicSession: (topicId: string, frontId: FrontId) => void;
  onOpenManualStudy: () => void;
  onNavigate: (section: AppSection) => void;
}

const LEVEL_COLOR_CLASS: Record<DailyConsistencyCell['level'], string> = {
  0: 'bg-[#F1F5F9] border-[#E5E7EB]',
  1: 'bg-[#DBEAFE] border-[#BFDBFE]',
  2: 'bg-[#93C5FD] border-[#60A5FA]',
  3: 'bg-[#2563EB] border-[#1D4ED8]',
  4: 'bg-[#1E3A8A] border-[#172554]',
};

const SEVERITY_LABEL: Record<'critico' | 'atencao' | 'reforco', string> = {
  critico: 'Crítico',
  atencao: 'Atenção',
  reforco: 'Reforço',
};

const SEVERITY_STYLE: Record<'critico' | 'atencao' | 'reforco', string> = {
  critico: 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]',
  atencao: 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]',
  reforco: 'bg-[#F1F5F9] border-[#CBD5E1] text-[#334155]',
};

export const StatisticsView: React.FC<StatisticsViewProps> = ({
  state,
  hasMoreEvents = false,
  loadingMoreEvents = false,
  onEnsureAllEventsLoaded,
  onLaunchTopicSession,
  onOpenManualStudy,
  onNavigate,
}) => {
  const [selectedDay, setSelectedDay] = useState<DailyConsistencyCell | null>(null);
  const [frontFilter, setFrontFilter] = useState<'all' | FrontId>('all');
  const [severityFilter, setSeverityFilter] = useState<'todos' | 'critico' | 'atencao' | 'reforco'>('todos');

  useEffect(() => {
    if (hasMoreEvents && onEnsureAllEventsLoaded) {
      void onEnsureAllEventsLoaded();
    }
  }, [hasMoreEvents, onEnsureAllEventsLoaded]);

  const analytics = useMemo(() => computeEstudeiAnalytics(state), [state]);
  const consolidated = useMemo(() => computeConsolidatedMetrics(state), [state]);

  const activeDay = selectedDay ?? analytics.dailyCells[analytics.dailyCells.length - 1] ?? null;

  const filteredWeakSpots = useMemo(() => {
    return analytics.weakSpotsMap.filter((item) => {
      if (frontFilter !== 'all' && item.frontId !== frontFilter) return false;
      if (severityFilter !== 'todos' && item.severity !== severityFilter) return false;
      return true;
    });
  }, [analytics.weakSpotsMap, frontFilter, severityFilter]);

  const chartMaxHours = useMemo(() => {
    const maxWeek = Math.max(...analytics.weeklyTrend.map((w) => w.netHours), 0);
    return Math.max(analytics.weeklyTargetHours * 1.15, maxWeek * 1.15, 4);
  }, [analytics.weeklyTrend, analytics.weeklyTargetHours]);

  // Split 84 days into 12 columns of 7 days for Monday-aligned calendar grid
  const weeksColumns = useMemo(() => {
    const cols: DailyConsistencyCell[][] = [];
    for (let i = 0; i < analytics.dailyCells.length; i += 7) {
      cols.push(analytics.dailyCells.slice(i, i + 7));
    }
    return cols;
  }, [analytics.dailyCells]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-serif text-3xl font-semibold text-[#111827]">
            Estatísticas, Constância e Pontos Fracos
          </h1>
          <p className="text-sm text-[#4B5563]">
            Painel de ritmo semanal, sequência de dias ativos, desempenho por disciplina e mapa real de defasagens (sem registros históricos contaminados).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {loadingMoreEvents && (
            <span className="text-xs font-mono text-[#6B7280] mr-2">
              Sincronizando histórico completo...
            </span>
          )}
          <button
            type="button"
            onClick={onOpenManualStudy}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#172554] whitespace-nowrap shrink-0"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Registrar estudo avulso
          </button>
        </div>
      </div>

      {state.diaryEvents.length === 0 && (
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-[#111827]">
              Nenhum registro contabilizado ainda
            </div>
            <p className="text-xs text-[#4B5563]">
              Inicie uma sessão guiada em Hoje ou registre um simulado/estudo manual avulso para preencher sua constância e o mapa de pontos fracos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('hoje')}
              className="px-3.5 py-2 rounded border border-[#E5E7EB] bg-[#FAF9F6] text-xs font-medium text-[#111827] hover:bg-[#F1F5F9] whitespace-nowrap"
            >
              Ir para Hoje
            </button>
            <button
              type="button"
              onClick={onOpenManualStudy}
              className="px-3.5 py-2 rounded bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#172554] whitespace-nowrap"
            >
              Registrar estudo avulso
            </button>
          </div>
        </div>
      )}

      {/* 4-Card KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span>Sequência atual</span>
            <Flame className="w-4 h-4 text-[#1E3A8A]" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#111827]">
            {analytics.currentStreakDays}{' '}
            <span className="text-sm font-normal text-[#6B7280]">
              {analytics.currentStreakDays === 1 ? 'dia' : 'dias'}
            </span>
          </div>
          <div className="mt-1 text-xs text-[#4B5563] font-mono tabular-nums">
            Recorde: {analytics.bestStreakDays}d · Últimos 30d: {analytics.activeDaysLast30}d
          </div>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span>Horas na semana</span>
            <Target className="w-4 h-4 text-[#1E3A8A]" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#111827]">
            {analytics.currentWeekHours.toFixed(1)}h{' '}
            <span className="text-sm font-normal text-[#6B7280]">
              / {analytics.weeklyTargetHours}h ({analytics.weeklyGoalPercent}%)
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded bg-[#F1F5F9] overflow-hidden">
            <div
              className="h-full bg-[#1E3A8A]"
              style={{ width: `${Math.min(100, analytics.weeklyGoalPercent)}%` }}
            />
          </div>
          <div className="mt-1.5 text-xs text-[#4B5563] font-mono tabular-nums">
            {analytics.remainingMinutesToGoal === 0
              ? 'Meta semanal atingida'
              : `Faltam ${analytics.remainingMinutesToGoal} min para a meta`}
          </div>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span>Precisão global</span>
            <BarChart3 className="w-4 h-4 text-[#1E3A8A]" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#111827]">
            {consolidated.accuracyPercent}%
          </div>
          <div className="mt-1 text-xs text-[#4B5563] font-mono tabular-nums">
            {consolidated.totalQuestionsCorrect}/{consolidated.totalQuestionsAttempted} acertos acumulados
          </div>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span>Pontos fracos mapeados</span>
            <AlertTriangle className="w-4 h-4 text-[#B45309]" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#111827]">
            {analytics.weakSpotsMap.length}
          </div>
          <div className="mt-1 text-xs text-[#4B5563] font-mono tabular-nums">
            Críticos: {analytics.criticalWeakCount} · Erros em aberto:{' '}
            {state.errorNotebook.filter((e) => !e.resolved).length}
          </div>
        </div>
      </section>

      {/* Consistency Heatmap + Weekly Hours Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Daily Consistency Grid (84 days) */}
        <section className="bg-white border border-[#E5E7EB] rounded-lg p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-serif text-xl font-semibold text-[#111827] flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#1E3A8A]" />
                Constância diária (últimos 84 dias)
              </h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Clique em qualquer dia para inspecionar minutos líquidos, sessões e acertos.
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-[#4B5563] shrink-0">
              {analytics.totalActiveDays} dia(s) ativo(s)
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="inline-flex gap-1.5 min-w-max">
              {weeksColumns.map((col, colIdx) => (
                <div key={colIdx} className="grid grid-rows-7 gap-1.5">
                  {col.map((cell) => {
                    const isSelected = activeDay?.date === cell.date;
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        onClick={() => setSelectedDay(cell)}
                        onMouseEnter={() => setSelectedDay(cell)}
                        title={`${formatDateBr(cell.date)}: ${cell.netMinutes} min · ${cell.sessionsCount} registro(s)`}
                        className={`w-4 h-4 sm:w-5 sm:h-5 rounded-[3px] border transition-transform ${
                          LEVEL_COLOR_CLASS[cell.level]
                        } ${isSelected ? 'ring-2 ring-[#111827] ring-offset-1' : ''}`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Legend & Selected Day Detail */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#F1F5F9] text-xs">
            <div className="text-[#374151] font-mono tabular-nums">
              {activeDay ? (
                <span>
                  <strong>{formatDateBr(activeDay.date)}</strong> · {activeDay.netMinutes} min ·{' '}
                  {activeDay.sessionsCount} sessão(ões) · {activeDay.questionsCorrect}/
                  {activeDay.questionsAttempted} questões
                </span>
              ) : (
                'Selecione um dia no calendário'
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-[#6B7280] shrink-0">
              <span>0m</span>
              <span className="w-3 h-3 rounded-[2px] border bg-[#F1F5F9] border-[#E5E7EB]" />
              <span className="w-3 h-3 rounded-[2px] border bg-[#DBEAFE] border-[#BFDBFE]" />
              <span className="w-3 h-3 rounded-[2px] border bg-[#93C5FD] border-[#60A5FA]" />
              <span className="w-3 h-3 rounded-[2px] border bg-[#2563EB] border-[#1D4ED8]" />
              <span className="w-3 h-3 rounded-[2px] border bg-[#1E3A8A] border-[#172554]" />
              <span>120m+</span>
            </div>
          </div>
        </section>

        {/* Weekly Net Hours vs Target Bar Chart */}
        <section className="bg-white border border-[#E5E7EB] rounded-lg p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-serif text-xl font-semibold text-[#111827]">
                Horas líquidas semanais vs. meta ({analytics.weeklyTargetHours}h)
              </h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Últimas 8 semanas agrupadas de segunda a domingo (horário de Brasília).
              </p>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox="0 0 560 190"
              className="w-full h-48 min-w-[400px]"
              role="img"
              aria-label="Gráfico de horas líquidas semanais"
            >
              {/* Target dashed line */}
              {(() => {
                const plotTop = 18;
                const plotBottom = 152;
                const plotHeight = plotBottom - plotTop;
                const targetY =
                  plotBottom - (analytics.weeklyTargetHours / chartMaxHours) * plotHeight;
                return (
                  <g>
                    <line
                      x1={32}
                      y1={targetY}
                      x2={548}
                      y2={targetY}
                      stroke="#B45309"
                      strokeDasharray="4 4"
                      strokeWidth={1.25}
                    />
                    <text
                      x={548}
                      y={Math.max(12, targetY - 5)}
                      textAnchor="end"
                      fill="#B45309"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      Meta {analytics.weeklyTargetHours}h
                    </text>

                    {/* Baseline */}
                    <line
                      x1={32}
                      y1={plotBottom}
                      x2={548}
                      y2={plotBottom}
                      stroke="#E5E7EB"
                      strokeWidth={1}
                    />

                    {analytics.weeklyTrend.map((wk, idx) => {
                      const colWidth = (548 - 32) / analytics.weeklyTrend.length;
                      const barW = Math.min(36, colWidth * 0.56);
                      const barX = 32 + idx * colWidth + (colWidth - barW) / 2;
                      const barH = Math.max(
                        wk.netMinutes > 0 ? 4 : 0,
                        (wk.netHours / chartMaxHours) * plotHeight,
                      );
                      const barY = plotBottom - barH;
                      const metGoal = wk.netHours >= wk.targetHours;
                      return (
                        <g key={wk.weekStart}>
                          <rect
                            x={barX}
                            y={barY}
                            width={barW}
                            height={barH}
                            rx={3}
                            fill={metGoal ? '#15803D' : '#1E3A8A'}
                          />
                          <text
                            x={barX + barW / 2}
                            y={Math.max(12, barY - 4)}
                            textAnchor="middle"
                            fill="#374151"
                            fontSize="10"
                            fontFamily="IBM Plex Mono, monospace"
                          >
                            {wk.netHours.toFixed(1)}h
                          </text>
                          <text
                            x={barX + barW / 2}
                            y={plotBottom + 16}
                            textAnchor="middle"
                            fill="#6B7280"
                            fontSize="10"
                            fontFamily="IBM Plex Mono, monospace"
                          >
                            {wk.weekLabel}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                );
              })()}
            </svg>
          </div>
        </section>
      </div>

      {/* Discipline Performance Table (8 Fronts) */}
      <section className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden">
        <div className="px-6 py-4 bg-[#FAF9F6] border-b border-[#E5E7EB]">
          <h2 className="font-serif text-xl font-semibold text-[#111827]">
            Desempenho por disciplina (8 frentes do edital)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] text-[#6B7280] bg-[#FAF9F6]/60">
                <th className="py-3 px-4 font-medium">Disciplina</th>
                <th className="py-3 px-4 font-medium text-right">Horas líquidas</th>
                <th className="py-3 px-4 font-medium text-right">Pontos estudados</th>
                <th className="py-3 px-4 font-medium text-right">Questões</th>
                <th className="py-3 px-4 font-medium text-right">Acerto</th>
                <th className="py-3 px-4 font-medium text-right">Erros em aberto</th>
                <th className="py-3 px-4 font-medium text-right">Revisões pendentes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {analytics.frontStats.map((row) => (
                <tr key={row.frontId} className="hover:bg-[#FAF9F6]">
                  <td className="py-3 px-4 font-medium text-[#111827]">{row.label}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#374151]">
                    {row.netHours.toFixed(1)}h ({row.netMinutes}m)
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#374151]">
                    {row.studiedCount}/{row.totalTopics}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#374151]">
                    {row.correctCount}/{row.practiceCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">
                    {row.practiceCount > 0 ? (
                      <span
                        className={
                          row.accuracyPercent < 60
                            ? 'text-[#B91C1C]'
                            : row.accuracyPercent < 75
                              ? 'text-[#B45309]'
                              : 'text-[#15803D]'
                        }
                      >
                        {row.accuracyPercent}%
                      </span>
                    ) : (
                      <span className="text-[#9CA3AF]">—</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#374151]">
                    {row.unresolvedErrorsCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#374151]">
                    {row.dueReviewsCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Weak Spots Map (Estudei / Gran) */}
      <section className="bg-white border border-[#E5E7EB] rounded-lg p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-serif text-xl font-semibold text-[#111827]">
              Mapa de pontos fracos e defasagens prioritárias
            </h2>
            <p className="text-xs text-[#4B5563] mt-0.5">
              Classificado automaticamente por erros em aberto no Caderno, taxa de acerto abaixo de 75%, insegurança na recordação e revisões em atraso.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={frontFilter}
              onChange={(e) => setFrontFilter(e.target.value as 'all' | FrontId)}
              className="px-3 py-1.5 rounded border border-[#D1D5DB] text-xs bg-white text-[#111827]"
            >
              <option value="all">Todas as disciplinas</option>
              {ALL_FRONT_IDS.map((fid) => (
                <option key={fid} value={fid}>
                  {FRONT_METADATA[fid].label}
                </option>
              ))}
            </select>

            <select
              value={severityFilter}
              onChange={(e) =>
                setSeverityFilter(
                  e.target.value as 'todos' | 'critico' | 'atencao' | 'reforco',
                )
              }
              className="px-3 py-1.5 rounded border border-[#D1D5DB] text-xs bg-white text-[#111827]"
            >
              <option value="todos">Todas as prioridades</option>
              <option value="critico">Prioridade: Crítico</option>
              <option value="atencao">Prioridade: Atenção</option>
              <option value="reforco">Prioridade: Reforço</option>
            </select>
          </div>
        </div>

        {filteredWeakSpots.length === 0 ? (
          <div className="p-6 rounded border border-[#E5E7EB] bg-[#FAF9F6] text-xs text-[#4B5563]">
            Nenhuma defasagem identificada com estes filtros até o momento. Conforme você fizer questões, simulados e revisões, eventuais pontos frágeis aparecerão aqui com ação direta de estudo.
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded">
            {filteredWeakSpots.map((item) => (
              <div
                key={item.topicId}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white hover:bg-[#FAF9F6]"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold uppercase tracking-wide ${
                        SEVERITY_STYLE[item.severity]
                      }`}
                    >
                      {SEVERITY_LABEL[item.severity]}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#1E3A8A]">
                      {item.topicId}
                    </span>
                    <span className="text-xs text-[#6B7280]">{item.frontLabel}</span>
                  </div>
                  <div className="text-sm font-medium text-[#111827]">{item.title}</div>
                  <div className="text-xs text-[#4B5563] font-mono tabular-nums">
                    Motivo: {item.reasonLabel}
                    {item.practiceCount > 0
                      ? ` · Desempenho: ${item.correctCount}/${item.practiceCount} (${item.accuracyPercent}%)`
                      : ''}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onLaunchTopicSession(item.topicId, item.frontId)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#172554] whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <span>Estudar / Revisar</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
