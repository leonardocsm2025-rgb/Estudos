import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  BookMarked,
  CheckCircle2,
  Clock,
  Lock,
  Pause,
  Play,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { calculatePhysicalPage } from '../data/canonicalRegistry';
import { FRONT_METADATA } from '../data/canonicalRules';
import { requestBaseBridgeLesson } from '../services/apiClient';
import {
  extractPhysicalPagesText,
  slicePhysicalPagesBase64,
} from '../services/drivePdfService';
import type {
  ActiveSessionPlan,
  ConfidenceLevel,
  DriveFileMapping,
  GatekeeperResult,
  UserStudyState,
} from '../types/study';
import { DrivePageViewer } from './DrivePageViewer';

interface GuidedSessionViewProps {
  state: UserStudyState;
  plan: ActiveSessionPlan | null;
  gatekeeper: GatekeeperResult | null;
  driveMappings: DriveFileMapping[];
  hasDriveToken: boolean;
  onAuthorizeDrive: () => void;
  onLocalPdfLoaded: (volumeCode: string) => void;
  onSubmitSessionClose: (input: {
    idempotencyKey: string;
    partial: boolean;
    netMinutes: number;
    originPage: number | null;
    physicalPage: number | null;
    questionsAttempted: number;
    questionsCorrect: number;
    confidence: ConfidenceLevel;
    resumeNote: string;
    summary: string;
  }) => Promise<{ wasDuplicate: boolean; nextSummary: string }>;
  onPassGateVerification: (
    gatekeeper: GatekeeperResult,
    userAnswer: string,
  ) => Promise<void>;
  onStudyRemediationFirst: (gatekeeper: GatekeeperResult) => void;
  onBackToToday: () => void;
}

export const GuidedSessionView: React.FC<GuidedSessionViewProps> = ({
  state,
  plan,
  gatekeeper,
  driveMappings,
  hasDriveToken,
  onAuthorizeDrive,
  onLocalPdfLoaded,
  onSubmitSessionClose,
  onPassGateVerification,
  onStudyRemediationFirst,
  onBackToToday,
}) => {
  // Stopwatch state
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [running, setRunning] = useState(false);

  // Editable closing fields (initialized when plan changes)
  const [netMinutesInput, setNetMinutesInput] = useState<number>(plan?.requestedMinutes ?? 45);
  const [originPageInput, setOriginPageInput] = useState<string>(
    plan?.originPage ? String(plan.originPage) : '',
  );
  const [questionsAttempted, setQuestionsAttempted] = useState<number>(3);
  const [questionsCorrect, setQuestionsCorrect] = useState<number>(3);
  const [confidence, setConfidence] = useState<ConfidenceLevel>('seguro');
  const [resumeNote, setResumeNote] = useState<string>('');
  const [closeStatus, setCloseStatus] = useState<{
    done: boolean;
    wasDuplicate: boolean;
    message: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Hidden answer key toggle inside session practice
  const [revealedQuestions, setRevealedQuestions] = useState<Record<string, boolean>>({});

  // Gatekeeper bridge lesson & verification
  const [bridgeMarkdown, setBridgeMarkdown] = useState<string | null>(null);
  const [bridgeLoading, setBridgeLoading] = useState(false);
  const [bridgeError, setBridgeError] = useState<string | null>(null);
  const [verificationAnswer, setVerificationAnswer] = useState('');

  useEffect(() => {
    if (plan) {
      setNetMinutesInput(plan.requestedMinutes);
      setOriginPageInput(plan.originPage ? String(plan.originPage) : '');
      setQuestionsAttempted(plan.minPracticeTarget);
      setQuestionsCorrect(plan.minPracticeTarget);
      setConfidence('seguro');
      setResumeNote(plan.resumeNote ?? '');
      setCloseStatus(null);
      setElapsedSeconds(0);
      setRunning(false);
    }
  }, [plan?.idempotencyKey]);

  useEffect(() => {
    setBridgeMarkdown(null);
    setBridgeError(null);
    setVerificationAnswer('');
  }, [gatekeeper?.requestedTarget]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // --- VIEW 1: PREREQUISITE BLOCKER ---
  if (gatekeeper && !gatekeeper.allowed) {
    const handleGenerateBridge = async () => {
      setBridgeLoading(true);
      setBridgeError(null);
      try {
        let excerptText = '';
        let pdfSliceBase64: string | null = null;
        if (gatekeeper.priorVolumeCode && gatekeeper.priorVolumePage) {
          const mapping = driveMappings.find(
            (m) => m.volumeCode === gatekeeper.priorVolumeCode,
          );
          if (mapping?.status === 'conectado') {
            excerptText = await extractPhysicalPagesText(
              gatekeeper.priorVolumeCode,
              gatekeeper.priorVolumePage,
              gatekeeper.priorVolumePage + 3,
              driveMappings,
            ).catch(() => '');
            pdfSliceBase64 = await slicePhysicalPagesBase64(
              gatekeeper.priorVolumeCode,
              gatekeeper.priorVolumePage,
              gatekeeper.priorVolumePage + 2,
              driveMappings,
            );
          }
        }

        const res = await requestBaseBridgeLesson({
          topicId: gatekeeper.missingTopicIds[0] ?? 'BASE',
          topicTitle: gatekeeper.requestedTarget,
          missingConcepts: gatekeeper.missingConcepts,
          remediationSource: gatekeeper.remediationSource,
          remediationInstruction: gatekeeper.remediationInstruction,
          verificationPrompt: gatekeeper.verificationPrompt,
          excerptText,
          pdfSliceBase64,
        });
        setBridgeMarkdown(res.lessonMarkdown);
      } catch (err) {
        setBridgeError(
          err instanceof Error
            ? err.message
            : 'Erro ao gerar bloco de base.',
        );
      } finally {
        setBridgeLoading(false);
      }
    };

    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="bg-white border border-[#D97706] rounded-lg p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded bg-[#FFFBEB] border border-[#FCD34D] text-[#B45309] shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="text-xs font-mono uppercase tracking-wider text-[#B45309]">
                Bloqueio pedagógico de pré-requisito
              </div>
              <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#111827]">
                {gatekeeper.remediationTitle}
              </h1>
              <p className="text-sm text-[#4B5563]">
                Alvo solicitado: <span className="font-medium text-[#111827]">{gatekeeper.requestedTarget}</span>
              </p>
            </div>
          </div>

          <div className="p-4 rounded bg-[#FAF9F6] border border-[#E5E7EB] space-y-3 text-sm">
            <p className="text-[#111827] leading-relaxed">
              {gatekeeper.remediationInstruction}
            </p>
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[#6B7280]">
                Pré-requisitos ausentes ({gatekeeper.missingTopicIds.join(', ')}):
              </div>
              <ul className="list-disc pl-5 text-xs text-[#374151] space-y-1">
                {gatekeeper.missingConcepts.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
            <div className="text-xs font-mono text-[#1E3A8A]">
              Trecho anterior recomendado: {gatekeeper.remediationSource}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onStudyRemediationFirst(gatekeeper)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-[#1E3A8A] text-white text-xs sm:text-sm font-medium hover:bg-[#172554]"
            >
              <BookMarked className="w-4 h-4" />
              Estudar primeiro o trecho de base ({gatekeeper.missingTopicIds[0] ?? 'início'})
            </button>

            <button
              type="button"
              disabled={bridgeLoading}
              onClick={handleGenerateBridge}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded border border-[#E5E7EB] bg-[#F1F5F9] text-xs sm:text-sm font-medium text-[#111827] hover:bg-[#E2E8F0] disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4 text-[#1E3A8A]" />
              {bridgeLoading ? 'Gerando bloco curto de base...' : 'Explicar a base em um bloco curto'}
            </button>

            <button
              type="button"
              onClick={onBackToToday}
              className="px-3 py-2 text-xs text-[#6B7280] hover:text-[#111827]"
            >
              Voltar para Hoje
            </button>
          </div>

          {bridgeError && (
            <div className="p-3 rounded bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
              {bridgeError}
            </div>
          )}

          {bridgeMarkdown && (
            <div className="p-5 rounded border border-[#E5E7EB] bg-[#FAF9F6] space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#1E3A8A]">
                Bloco curto de nivelamento
              </div>
              <div className="text-sm text-[#111827] leading-relaxed whitespace-pre-wrap max-w-[68ch]">
                {bridgeMarkdown}
              </div>
            </div>
          )}

          {/* Drive Viewer on Prior Section */}
          {gatekeeper.priorVolumeCode && gatekeeper.priorVolumePage && (
            <div className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
                Visualização do trecho anterior no Drive
              </h2>
              <DrivePageViewer
                volumeCode={gatekeeper.priorVolumeCode}
                physicalPage={gatekeeper.priorVolumePage}
                originPage={gatekeeper.priorOriginPage}
                driveMappings={driveMappings}
                hasDriveToken={hasDriveToken}
                onAuthorizeDrive={onAuthorizeDrive}
                onLocalPdfLoaded={onLocalPdfLoaded}
              />
            </div>
          )}

          {/* Verification Check to Unlock */}
          <div className="border-t border-[#E5E7EB] pt-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#111827] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#1E3A8A]" />
              Checagem rápida de base para desbloqueio
            </h2>
            <p className="text-xs text-[#4B5563]">
              {gatekeeper.verificationPrompt}
            </p>
            <textarea
              rows={3}
              value={verificationAnswer}
              onChange={(e) => setVerificationAnswer(e.target.value)}
              placeholder="Escreva sua resposta demonstrando compreensão do conceito de base (mín. 20 caracteres)..."
              className="w-full p-3 rounded border border-[#D1D5DB] bg-white text-sm text-[#111827]"
            />
            <button
              type="button"
              disabled={verificationAnswer.trim().length < 20}
              onClick={() => onPassGateVerification(gatekeeper, verificationAnswer)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#15803D] text-white text-xs font-medium hover:bg-[#166534] disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              Registrar compreensão da base e liberar
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- VIEW 2: NO ACTIVE SESSION YET ---
  if (!plan) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-8 text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-[#111827]">
            Nenhuma sessão ativa aberta no momento
          </h1>
          <p className="text-sm text-[#4B5563] max-w-md mx-auto">
            Volte à tela Hoje e digite seu tempo disponível (por exemplo, "Continuar. Tenho 45 minutos") ou escolha um ponto do edital.
          </p>
          <button
            type="button"
            onClick={onBackToToday}
            className="px-4 py-2 rounded bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#172554]"
          >
            Ir para Hoje
          </button>
        </div>
      </div>
    );
  }

  // --- VIEW 3: ACTIVE GUIDED SESSION ---
  const parsedOrigin = originPageInput.trim() ? Number(originPageInput) : null;
  const computedPhysicalPage =
    plan.materialCode && parsedOrigin
      ? calculatePhysicalPage(plan.materialCode, parsedOrigin)
      : plan.physicalPage;

  const frontMeta = FRONT_METADATA[plan.frontId];

  const handleAction = async (partial: boolean) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const effectiveMins =
        netMinutesInput > 0
          ? netMinutesInput
          : Math.max(1, Math.round(elapsedSeconds / 60) || 10);

      const summaryText = partial
        ? `Sessão parcial em ${frontMeta.shortLabel} (${plan.topic.id}) · parou na p. ${parsedOrigin ?? '—'} (${effectiveMins} min)`
        : `Sessão concluída em ${frontMeta.shortLabel} (${plan.topic.id}) · ${effectiveMins} min · ${questionsCorrect}/${questionsAttempted} questões`;

      const res = await onSubmitSessionClose({
        idempotencyKey: partial ? `${plan.idempotencyKey}_parcial` : plan.idempotencyKey,
        partial,
        netMinutes: effectiveMins,
        originPage: parsedOrigin,
        physicalPage: computedPhysicalPage,
        questionsAttempted: partial ? 0 : questionsAttempted,
        questionsCorrect: partial ? 0 : Math.min(questionsAttempted, questionsCorrect),
        confidence,
        resumeNote: resumeNote.trim() || `Parou na p. ${parsedOrigin ?? plan.originPage ?? 1} de ${plan.materialCode ?? plan.topic.id}`,
        summary: summaryText,
      });

      setCloseStatus({
        done: true,
        wasDuplicate: res.wasDuplicate,
        message: res.wasDuplicate
          ? `Fechamento ignorado: a chave ${plan.idempotencyKey} já foi registrada no Diário (idempotência garantida).`
          : `${summaryText}. ${res.nextSummary}`,
      });
      setRunning(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Session Header + Stopwatch */}
      <div className="bg-white border border-[#E5E7EB] rounded-lg p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-mono text-[#1E3A8A]">
            {frontMeta.label} · {plan.topic.id} · {plan.group?.code}
            {plan.isPartialResume ? ' · RETOMADA PARCIAL' : ''}
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#111827]">
            {plan.topic.title}
          </h1>
          <p className="text-xs text-[#4B5563]">
            {plan.sourceLabel}
          </p>
          {plan.resumeNote && (
            <p className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FCD34D] rounded px-2.5 py-1 inline-block mt-1">
              Retomando exatamente de onde parou: {plan.resumeNote}
            </p>
          )}
        </div>

        {/* Live Timer Control */}
        <div className="flex items-center gap-3 shrink-0 bg-[#FAF9F6] border border-[#E5E7EB] rounded-lg px-4 py-3">
          <Clock className="w-4 h-4 text-[#1E3A8A]" />
          <div className="font-mono text-2xl font-semibold tabular-nums text-[#111827]">
            {formatTimer(elapsedSeconds)}
          </div>
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#172554]"
          >
            {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {running ? 'Pausar' : 'Iniciar'}
          </button>
        </div>
      </div>

      {/* Session Blocks Plan */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {plan.blocks.map((blk, i) => (
          <div key={blk.title} className="bg-white border border-[#E5E7EB] rounded-lg p-4 space-y-1">
            <div className="flex items-center justify-between text-xs font-mono text-[#6B7280]">
              <span>Bloco {i + 1}</span>
              <span className="tabular-nums">{blk.minutes} min</span>
            </div>
            <div className="text-sm font-semibold text-[#111827]">{blk.title}</div>
            <p className="text-xs text-[#4B5563] leading-relaxed">{blk.description}</p>
          </div>
        ))}
      </div>

      {/* Main Content + Closing Form */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Drive Page Viewer + Practice */}
        <div className="lg:col-span-2 space-y-6">
          <DrivePageViewer
            volumeCode={plan.volumeCode}
            physicalPage={computedPhysicalPage}
            originPage={parsedOrigin}
            materialCode={plan.materialCode}
            driveMappings={driveMappings}
            hasDriveToken={hasDriveToken}
            onAuthorizeDrive={onAuthorizeDrive}
            onLocalPdfLoaded={onLocalPdfLoaded}
          />

          {/* Recommended Questions with Hidden Gabarito */}
          <div className="bg-white border border-[#E5E7EB] rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-semibold text-[#111827]">
                Questões vinculadas ({plan.group?.code})
              </h2>
              <span className="text-xs text-[#6B7280]">
                Localizador sem gabarito antes da tentativa
              </span>
            </div>

            {plan.recommendedQuestions.length === 0 ? (
              <p className="text-xs text-[#4B5563]">
                {plan.topic.pratica || 'Consulte a bateria de questões ao final da apostila.'}
              </p>
            ) : (
              <div className="divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded">
                {plan.recommendedQuestions.map((q) => {
                  const revealed = Boolean(revealedQuestions[q.id]);
                  return (
                    <div key={q.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="space-y-0.5">
                        <div className="font-mono font-medium text-[#111827]">
                          {q.id} · {q.bankLabel} ({q.year || '—'})
                        </div>
                        <div className="text-[#4B5563]">
                          {revealed
                            ? `Localização completa: ${q.volumeFile} · pp. ${q.pages} (${q.originScope})`
                            : 'Tente resolver no caderno antes de abrir o localizador comentado.'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedQuestions((prev) => ({
                            ...prev,
                            [q.id]: !prev[q.id],
                          }))
                        }
                        className="px-3 py-1.5 rounded border border-[#E5E7EB] bg-[#F1F5F9] text-[#111827] hover:bg-[#E2E8F0] shrink-0 self-start sm:self-auto"
                      >
                        {revealed ? 'Ocultar localizador' : 'Abrir localizador no banco'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Col: Editable Idempotent Closing Form */}
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-6 space-y-5 h-fit">
          <div className="border-b border-[#E5E7EB] pb-3">
            <h2 className="font-serif text-xl font-semibold text-[#111827]">
              Fechamento real da sessão
            </h2>
            <p className="text-xs text-[#6B7280] mt-1">
              Ajuste o que você realmente concluiu. Chave idempotente: <span className="font-mono">{plan.idempotencyKey}</span>
            </p>
          </div>

          <div className="space-y-4 text-xs">
            <label className="block space-y-1">
              <span className="font-medium text-[#111827]">Tempo líquido estudado (minutos)</span>
              <input
                type="number"
                min={1}
                max={300}
                value={netMinutesInput}
                onChange={(e) => setNetMinutesInput(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] font-mono tabular-nums text-sm text-[#111827]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-medium text-[#111827]">Página da parte (origem)</span>
                <input
                  type="number"
                  min={1}
                  value={originPageInput}
                  onChange={(e) => setOriginPageInput(e.target.value)}
                  placeholder="Ex.: 8"
                  className="w-full px-3 py-2 rounded border border-[#D1D5DB] font-mono tabular-nums text-sm text-[#111827]"
                />
              </label>
              <div className="space-y-1">
                <span className="font-medium text-[#111827] block">Página física (Vol. {plan.volumeCode ?? '—'})</span>
                <div className="px-3 py-2 rounded border border-[#E5E7EB] bg-[#F1F5F9] font-mono tabular-nums text-sm text-[#1E3A8A]">
                  {computedPhysicalPage ?? '—'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-medium text-[#111827]">Questões resolvidas</span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={questionsAttempted}
                  onChange={(e) => setQuestionsAttempted(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded border border-[#D1D5DB] font-mono tabular-nums text-sm text-[#111827]"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-[#111827]">Acertos</span>
                <input
                  type="number"
                  min={0}
                  max={questionsAttempted}
                  value={questionsCorrect}
                  onChange={(e) => setQuestionsCorrect(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded border border-[#D1D5DB] font-mono tabular-nums text-sm text-[#111827]"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-medium text-[#111827]">Segurança na execução</span>
              <select
                value={confidence}
                onChange={(e) => setConfidence(e.target.value as ConfidenceLevel)}
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] bg-white text-sm text-[#111827]"
              >
                <option value="seguro">Seguro (agenda Mesma Noite / próxima etapa)</option>
                <option value="inseguro">Inseguro / chute (reforço em D+3)</option>
                <option value="erro">Errei (reforço D+2 + Caderno de Erros)</option>
                <option value="consulta">Com consulta (reforço D+3)</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="font-medium text-[#111827]">Marcador de retomada / observação</span>
              <input
                type="text"
                value={resumeNote}
                onChange={(e) => setResumeNote(e.target.value)}
                placeholder="Ex.: Parei aos 10 min na p. 8 (G27)"
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] text-sm text-[#111827]"
              />
            </label>
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleAction(false)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#172554] disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              Registrar sessão concluída
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleAction(true)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded border border-[#E5E7EB] bg-[#F1F5F9] text-xs font-medium text-[#111827] hover:bg-[#E2E8F0] disabled:opacity-50"
            >
              <AlertOctagon className="w-3.5 h-3.5 text-[#B45309]" />
              Salvar parada parcial (retomar do mesmo ponto)
            </button>
          </div>

          {closeStatus && (
            <div
              className={`p-3.5 rounded border text-xs leading-relaxed ${
                closeStatus.wasDuplicate
                  ? 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
                  : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
              }`}
            >
              <div className="font-semibold mb-1">
                {closeStatus.wasDuplicate ? 'Reenvio idempotente bloqueado' : 'Diário atualizado'}
              </div>
              <p>{closeStatus.message}</p>
            </div>
          )}

          {state.mode === 'demo' && (
            <p className="text-[11px] text-[#6B7280]">
              Em Modo Demo, as gravações simulam a transação completa sem alterar sua conta Google real.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
