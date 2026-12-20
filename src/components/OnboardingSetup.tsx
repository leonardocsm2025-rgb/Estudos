import React, { useState } from 'react';
import { Check, Compass, ShieldCheck } from 'lucide-react';
import {
  ALL_FRONT_IDS,
  DEFAULT_FIVE_FRONTS,
  FRONT_METADATA,
} from '../data/canonicalRules';
import type { FrontId, StudyFormat } from '../types/study';

interface OnboardingSetupProps {
  initialFronts: FrontId[];
  initialHours: number;
  initialFormats: Record<FrontId, StudyFormat>;
  mode: 'real' | 'demo';
  onComplete: (config: {
    activeFronts: FrontId[];
    weeklyHoursTarget: number;
    formats: Record<FrontId, StudyFormat>;
  }) => void;
}

export const OnboardingSetup: React.FC<OnboardingSetupProps> = ({
  initialFronts,
  initialHours,
  initialFormats,
  mode,
  onComplete,
}) => {
  const [selectedFronts, setSelectedFronts] = useState<FrontId[]>(
    initialFronts.length >= 1 ? initialFronts : DEFAULT_FIVE_FRONTS,
  );
  const [weeklyHours, setWeeklyHours] = useState<number>(initialHours || 10);
  const [formats, setFormats] = useState<Record<FrontId, StudyFormat>>(initialFormats);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const toggleFront = (frontId: FrontId) => {
    setErrorMsg(null);
    setSelectedFronts((prev) => {
      if (prev.includes(frontId)) {
        if (prev.length <= 1) {
          setErrorMsg('Mantenha ao menos 1 frente ativa no ciclo.');
          return prev;
        }
        return prev.filter((f) => f !== frontId);
      }
      if (prev.length >= 8) return prev;
      return [...prev, frontId];
    });
  };

  const applyDefaultFive = () => {
    setSelectedFronts([...DEFAULT_FIVE_FRONTS]);
    setWeeklyHours(10);
    setErrorMsg(null);
  };

  const applyAllEight = () => {
    setSelectedFronts([...ALL_FRONT_IDS]);
    setErrorMsg(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFronts.length < 1 || selectedFronts.length > 8) {
      setErrorMsg('Escolha entre 1 e 8 frentes ativas para iniciar.');
      return;
    }
    onComplete({
      activeFronts: selectedFronts,
      weeklyHoursTarget: Math.max(1, Math.min(80, weeklyHours)),
      formats,
    });
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-6 sm:p-10 shadow-sm space-y-8">
        <div className="space-y-3 border-b border-[#E5E7EB] dark:border-slate-800 pb-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280] dark:text-slate-400">
            <span>
              TRT da 3ª Região · Técnico Judiciário – Área Administrativa (Cargo 101)
            </span>
            <span className="font-mono">
              {mode === 'demo' ? 'AMBIENTE DEMO ISOLADO' : 'INÍCIO DO ZERO (0/452 PONTOS)'}
            </span>
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#111827] dark:text-slate-100 tracking-tight">
            Configure seu ciclo de estudos
          </h1>
          <p className="text-sm sm:text-base text-[#4B5563] dark:text-slate-400 max-w-[68ch] leading-relaxed">
            Você começa do zero em todas as disciplinas, com pré-requisitos ativos e revisões espaçadas automáticas.
            Escolha de 1 a 8 frentes ativas para iniciar. Você poderá ativar, pausar ou alternar qualquer frente a qualquer momento sem perder o ponto onde parou.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-8">
          {/* Quick Presets */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#111827] dark:text-slate-100">
                1. Escolha de 1 a 8 frentes ({selectedFronts.length} selecionada{selectedFronts.length > 1 ? 's' : ''})
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-slate-400">
                Matemática e Raciocínio Lógico não integram o Edital 01/2022 + retificação e permanecem fora.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={applyDefaultFive}
                className="px-3 py-1.5 rounded border border-[#E5E7EB] dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-800 text-xs font-medium text-[#111827] dark:text-slate-100 hover:bg-[#E2E8F0] dark:hover:bg-slate-700"
              >
                Padrão recomendado (5 frentes · 10h)
              </button>
              <button
                type="button"
                onClick={applyAllEight}
                className="px-3 py-1.5 rounded border border-[#E5E7EB] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#4B5563] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800"
              >
                Selecionar todas (8)
              </button>
            </div>
          </div>

          {/* 8 Front Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {ALL_FRONT_IDS.map((fid) => {
              const meta = FRONT_METADATA[fid];
              const isSelected = selectedFronts.includes(fid);
              const fmt = formats[fid] ?? 'pdf';
              return (
                <div
                  key={fid}
                  className={`rounded-lg border p-4 transition-colors ${
                    isSelected
                      ? 'border-[#1E3A8A] dark:border-sky-500 bg-[#F8FAFC] dark:bg-sky-950/30'
                      : 'border-[#E5E7EB] dark:border-slate-800 bg-white dark:bg-slate-950 opacity-80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => toggleFront(fid)}
                      className="flex items-start gap-3 text-left flex-1"
                    >
                      <span
                        className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white'
                            : 'border-[#9CA3AF] dark:border-slate-600 bg-white dark:bg-slate-900'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5" />}
                      </span>
                      <div>
                        <div className="text-sm font-semibold text-[#111827] dark:text-slate-100">
                          {meta.label}
                        </div>
                        <div className="text-xs text-[#6B7280] dark:text-slate-400 font-mono tabular-nums mt-0.5">
                          {meta.editalPointsCount} pontos · Entrada: {meta.entryMaterialCode}
                        </div>
                      </div>
                    </button>

                    {isSelected && (
                      <select
                        aria-label={`Formato preferido para ${meta.label}`}
                        value={fmt}
                        onChange={(e) =>
                          setFormats((prev) => ({
                            ...prev,
                            [fid]: e.target.value as StudyFormat,
                          }))
                        }
                        className="text-xs border border-[#E5E7EB] dark:border-slate-700 rounded bg-white dark:bg-slate-900 px-2 py-1 text-[#111827] dark:text-slate-100"
                      >
                        <option value="pdf">PDF</option>
                        <option value="video">Vídeo</option>
                        <option value="misto">Misto</option>
                      </select>
                    )}
                  </div>
                  <p className="mt-2.5 text-xs text-[#4B5563] dark:text-slate-400 leading-relaxed">
                    {meta.entrySourceDetail}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Weekly Hours */}
          <div className="border-t border-[#E5E7EB] dark:border-slate-800 pt-6 space-y-3">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-slate-100">
              2. Meta semanal de horas líquidas
            </h2>
            <div className="flex flex-wrap items-center gap-2.5">
              {[5, 10, 15, 20].map((hrs) => (
                <button
                  key={hrs}
                  type="button"
                  onClick={() => setWeeklyHours(hrs)}
                  className={`px-4 py-2 rounded border text-sm font-mono tabular-nums transition-colors ${
                    weeklyHours === hrs
                      ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                      : 'border-[#E5E7EB] dark:border-slate-700 bg-white dark:bg-slate-950 text-[#111827] dark:text-slate-100 hover:bg-[#F1F5F9] dark:hover:bg-slate-800'
                  }`}
                >
                  {hrs}h / semana
                </button>
              ))}
              <label className="inline-flex items-center gap-2 text-xs text-[#4B5563] dark:text-slate-400 ml-2">
                <span>Personalizada:</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={weeklyHours}
                  onChange={(e) => setWeeklyHours(Number(e.target.value) || 10)}
                  className="w-20 px-2.5 py-1.5 border border-[#E5E7EB] dark:border-slate-700 rounded bg-white dark:bg-slate-950 text-sm font-mono tabular-nums text-[#111827] dark:text-slate-100"
                />
                <span>h</span>
              </label>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded bg-[#FEF2F2] dark:bg-red-950/60 border border-[#FECACA] dark:border-red-800 text-xs text-[#B91C1C] dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <div className="border-t border-[#E5E7EB] dark:border-slate-800 pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-2 text-xs text-[#4B5563] dark:text-slate-400">
              <ShieldCheck className="w-4 h-4 text-[#1E3A8A] dark:text-sky-400 shrink-0 mt-0.5" />
              <span>
                Nenhum progresso antigo (como 28/30 em LP) será misturado às suas metas. Tudo inicia limpo e auditável.
              </span>
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#172554] transition-colors shrink-0"
            >
              <Compass className="w-4 h-4" />
              Iniciar do zero com este ciclo
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
