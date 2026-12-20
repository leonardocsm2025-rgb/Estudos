import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  ArrowLeft,
  ArrowRight,
  BookMarked,
  CheckCircle2,
  Clock,
  Columns2,
  Eye,
  Highlighter,
  Lock,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  TOPIC_BY_ID,
  VIDEO_BY_CODE,
  calculatePhysicalPage,
  extractOriginPageFromPhysical,
} from '../data/canonicalRegistry';
import { FRONT_METADATA } from '../data/canonicalRules';
import { formatDateBr, getReviewStageLabel } from '../engine/spacedRepetition';
import { requestBaseBridgeLesson } from '../services/apiClient';
import {
  extractPhysicalPagesText,
  slicePhysicalPagesBase64,
} from '../services/drivePdfService';
import {
  countCanonicalQuestionsForTopic,
  findSavedCondensedReview,
  generateAndSaveCondensedReview,
  getHighlightsForTopic,
} from '../services/reviewSummaryHelper';
import {
  clearPersistedSessionDraft,
  loadLocalBaseBridgeCache,
  loadPersistedSessionDraft,
  saveLocalBaseBridgeEntry,
  savePersistedSessionDraft,
  type SessionStage,
} from '../services/sessionStorage';
import type {
  ActiveSessionPlan,
  ConfidenceLevel,
  DriveFileMapping,
  ErrorNotebookEntry,
  GatekeeperResult,
  GeneratedHandbook,
  PdfHighlight,
  ReviewScheduleItem,
  UserStudyState,
} from '../types/study';
import { DrivePageViewer } from './DrivePageViewer';
import { MarkdownRenderer } from './MarkdownRenderer';
import { WeakSpotQuestionLab } from './WeakSpotQuestionLab';

interface GuidedSessionViewProps {
  state: UserStudyState;
  storageUid?: string | null;
  restoredNotice?: boolean;
  plan: ActiveSessionPlan | null;
  gatekeeper: GatekeeperResult | null;
  driveMappings: DriveFileMapping[];
  hasDriveToken: boolean;
  onAuthorizeDrive: () => void;
  onLocalPdfLoaded: (volumeCode: string) => void;
  onRecordReview?: (input: {
    item: ReviewScheduleItem;
    confidence: ConfidenceLevel;
    correct: boolean;
    note: string;
  }) => Promise<{
    nextDueDate: string;
    stageLabel: string;
    needsVariedPractice: boolean;
  }>;
  onSubmitSessionClose: (input: {
    idempotencyKey: string;
    partial: boolean;
    completedReadingMilestone?: boolean;
    netMinutes: number;
    originPage: number | null;
    physicalPage: number | null;
    nextOriginPage?: number | null;
    nextPhysicalPage?: number | null;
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
  onSaveHandbook?: (handbook: GeneratedHandbook) => Promise<void>;
  onSaveHighlight?: (highlight: PdfHighlight) => Promise<void>;
  onDeleteHighlight?: (highlightId: string) => Promise<void>;
  onRecordPracticeBatch?: (input: {
    topicId: string;
    total: number;
    correct: number;
    note: string;
  }) => Promise<void>;
  onSaveErrorEntry?: (entry: ErrorNotebookEntry) => Promise<void>;
  onEnsureHandbooksLoaded?: () => Promise<void>;
  onCancelSession?: () => void;
  onBackToToday: () => void;
}

export const GuidedSessionView: React.FC<GuidedSessionViewProps> = ({
  state,
  storageUid,
  restoredNotice = false,
  plan,
  gatekeeper,
  driveMappings,
  hasDriveToken,
  onAuthorizeDrive,
  onLocalPdfLoaded,
  onRecordReview,
  onSubmitSessionClose,
  onPassGateVerification,
  onStudyRemediationFirst,
  onSaveHandbook,
  onSaveHighlight,
  onDeleteHighlight,
  onRecordPracticeBatch,
  onSaveErrorEntry,
  onEnsureHandbooksLoaded,
  onCancelSession,
  onBackToToday,
}) => {
  const initialDraft = useMemo(() => {
    const saved = loadPersistedSessionDraft(state.mode, storageUid);
    if (saved && plan && saved.planIdempotencyKey === plan.idempotencyKey) {
      return saved;
    }
    return null;
  }, [state.mode, storageUid, plan?.idempotencyKey]);

  // Stopwatch state with full localStorage recovery against F5 / tab close
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(
    () => initialDraft?.elapsedSeconds ?? 0,
  );
  const [running, setRunning] = useState<boolean>(() => initialDraft?.running ?? false);

  // Interactive step-by-step stage state
  const [currentStage, setCurrentStage] = useState<SessionStage>(
    () =>
      initialDraft?.currentStage ??
      (plan?.dueReviewsIncluded.length
        ? 'revisao'
        : plan?.readingRange || plan?.sessionMode !== 'revisao_e_pratica'
          ? 'leitura'
          : 'questoes'),
  );
  const [completedStages, setCompletedStages] = useState<Partial<Record<SessionStage, boolean>>>(
    () => initialDraft?.completedStages ?? {},
  );
  const [closeAsEarlyStop, setCloseAsEarlyStop] = useState<boolean>(
    () => initialDraft?.closeAsEarlyStop ?? false,
  );

  // Synced viewer location within session
  const [viewerPhysicalPage, setViewerPhysicalPage] = useState<number | null>(
    plan?.readingRange?.startPhysicalPage ?? plan?.physicalPage ?? null,
  );
  const [viewerOriginPage, setViewerOriginPage] = useState<number | null>(
    plan?.readingRange?.startOriginPage ?? plan?.originPage ?? null,
  );
  const [currentScrolledPhysical, setCurrentScrolledPhysical] = useState<number | null>(
    plan?.readingRange?.startPhysicalPage ?? plan?.physicalPage ?? null,
  );

  // Review step local state + 80/20 condensed AI summaries
  const [revealedReviewIds, setRevealedReviewIds] = useState<Record<string, boolean>>(
    () => initialDraft?.revealedReviewIds ?? {},
  );
  const [recordedReviewStatus, setRecordedReviewStatus] = useState<Record<string, string>>(
    () => initialDraft?.recordedReviewStatus ?? {},
  );
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>(
    () => initialDraft?.reviewNotes ?? {},
  );
  const [rev8020LoadingMap, setRev8020LoadingMap] = useState<Record<string, boolean>>({});
  const [rev8020StreamMap, setRev8020StreamMap] = useState<Record<string, string>>({});
  const [rev8020ErrorMap, setRev8020ErrorMap] = useState<Record<string, string>>({});
  const [rev8020LocalMap, setRev8020LocalMap] = useState<
    Record<string, { markdownContent: string; createdAt: string; highlightsUsedCount?: number }>
  >({});

  // Split-pane focus mode & quick 80/20 summary from PDF highlights during reading
  const [splitFocus, setSplitFocus] = useState<boolean>(true);
  const [sessionRevLoading, setSessionRevLoading] = useState<boolean>(false);
  const [sessionRevStream, setSessionRevStream] = useState<string>('');
  const [sessionRevError, setSessionRevError] = useState<string | null>(null);
  const [showWeakSpotLab, setShowWeakSpotLab] = useState<boolean>(false);

  // Practice step local state
  const [showAnswerKey, setShowAnswerKey] = useState<boolean>(
    () => initialDraft?.showAnswerKey ?? false,
  );
  const [revealedQuestions, setRevealedQuestions] = useState<Record<string, boolean>>(
    () => initialDraft?.revealedQuestions ?? {},
  );

  // Editable closing fields
  const [netMinutesInput, setNetMinutesInput] = useState<number>(
    () => initialDraft?.netMinutesInput ?? plan?.requestedMinutes ?? 55,
  );
  const [originPageInput, setOriginPageInput] = useState<string>(() =>
    initialDraft?.originPageInput ??
    (plan?.readingRange
      ? String(plan.readingRange.endOriginPage)
      : plan?.originPage
        ? String(plan.originPage)
        : ''),
  );
  const [questionsAttempted, setQuestionsAttempted] = useState<number>(
    () => initialDraft?.questionsAttempted ?? plan?.practicePlan?.questionsCount ?? 0,
  );
  const [questionsCorrect, setQuestionsCorrect] = useState<number>(
    () => initialDraft?.questionsCorrect ?? plan?.practicePlan?.questionsCount ?? 0,
  );
  const [confidence, setConfidence] = useState<ConfidenceLevel>(
    () => initialDraft?.confidence ?? 'seguro',
  );
  const [resumeNote, setResumeNote] = useState<string>(
    () => initialDraft?.resumeNote ?? plan?.resumeNote ?? '',
  );
  const [closeStatus, setCloseStatus] = useState<{
    done: boolean;
    wasDuplicate: boolean;
    message: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Gatekeeper bridge lesson & verification (cached in localStorage + Firestore handbooks)
  const [bridgeCache, setBridgeCache] = useState<Record<string, string>>(() =>
    loadLocalBaseBridgeCache(),
  );
  const [bridgeMarkdown, setBridgeMarkdown] = useState<string | null>(null);
  const [bridgeLoading, setBridgeLoading] = useState(false);
  const [bridgeError, setBridgeError] = useState<string | null>(null);
  const [verificationAnswer, setVerificationAnswer] = useState('');

  const hydratedKeyRef = useRef<string | null>(
    initialDraft ? initialDraft.planIdempotencyKey : null,
  );

  const stages = useMemo(() => {
    if (!plan) return [] as { id: SessionStage; label: string; detail: string }[];
    const list: { id: SessionStage; label: string; detail: string }[] = [];
    if (plan.dueReviewsIncluded.length > 0) {
      list.push({
        id: 'revisao',
        label: 'Revisão devida',
        detail: `${plan.dueReviewsIncluded.length} ponto${plan.dueReviewsIncluded.length > 1 ? 's' : ''} · ${plan.reviewBudgetMinutes} min`,
      });
    }
    if (plan.readingRange || plan.sessionMode !== 'revisao_e_pratica') {
      list.push({
        id: 'leitura',
        label: plan.format === 'video' ? 'Aula guiada' : 'Leitura guiada',
        detail: plan.readingRange
          ? `pp. ${plan.readingRange.startOriginPage}–${plan.readingRange.endOriginPage} · ${plan.readingRange.minutes} min`
          : `${Math.max(5, plan.requestedMinutes - plan.reviewBudgetMinutes - (plan.practicePlan?.minutes ?? 0))} min`,
      });
    }
    if (plan.practicePlan && plan.practicePlan.questionsCount > 0) {
      list.push({
        id: 'questoes',
        label: 'Questões',
        detail: `${plan.practicePlan.questionsCount} questões · ${plan.practicePlan.minutes} min`,
      });
    }
    list.push({
      id: 'fechamento',
      label: 'Fechamento',
      detail: 'Salvar diário',
    });
    return list;
  }, [plan]);

  // Reset ONLY when plan?.idempotencyKey changes to a genuinely new key (never wipe restored F5 draft)
  useEffect(() => {
    if (!plan) return;
    if (hydratedKeyRef.current === plan.idempotencyKey) {
      return;
    }

    const saved = loadPersistedSessionDraft(state.mode, storageUid);
    if (saved && saved.planIdempotencyKey === plan.idempotencyKey) {
      hydratedKeyRef.current = plan.idempotencyKey;
      setElapsedSeconds(saved.elapsedSeconds);
      setRunning(saved.running);
      setCurrentStage(saved.currentStage);
      setCompletedStages(saved.completedStages);
      setCloseAsEarlyStop(saved.closeAsEarlyStop);
      setNetMinutesInput(saved.netMinutesInput);
      setOriginPageInput(saved.originPageInput);
      setQuestionsAttempted(saved.questionsAttempted);
      setQuestionsCorrect(saved.questionsCorrect);
      setConfidence(saved.confidence);
      setResumeNote(saved.resumeNote);
      setShowAnswerKey(saved.showAnswerKey);
      setRevealedReviewIds(saved.revealedReviewIds);
      setReviewNotes(saved.reviewNotes);
      setRecordedReviewStatus(saved.recordedReviewStatus);
      setRevealedQuestions(saved.revealedQuestions);
      return;
    }

    hydratedKeyRef.current = plan.idempotencyKey;
    const startPhys = plan.readingRange?.startPhysicalPage ?? plan.physicalPage ?? null;
    const startOrig = plan.readingRange?.startOriginPage ?? plan.originPage ?? null;
    setNetMinutesInput(plan.requestedMinutes);
    setOriginPageInput(
      plan.readingRange
        ? String(plan.readingRange.endOriginPage)
        : plan.originPage
          ? String(plan.originPage)
          : '',
    );
    const qTarget = plan.practicePlan?.questionsCount ?? 0;
    setQuestionsAttempted(qTarget);
    setQuestionsCorrect(qTarget);
    setConfidence('seguro');
    setResumeNote(plan.resumeNote ?? '');
    setCloseStatus(null);
    setElapsedSeconds(0);
    setRunning(false);
    setCloseAsEarlyStop(false);
    setCompletedStages({});
    setShowAnswerKey(false);
    setRevealedQuestions({});
    setRevealedReviewIds({});
    setRecordedReviewStatus({});
    setReviewNotes({});
    setViewerPhysicalPage(startPhys);
    setViewerOriginPage(startOrig);
    setCurrentScrolledPhysical(startPhys);
    setCurrentStage(
      plan.dueReviewsIncluded.length > 0
        ? 'revisao'
        : plan.readingRange || plan.sessionMode !== 'revisao_e_pratica'
          ? 'leitura'
          : plan.practicePlan && plan.practicePlan.questionsCount > 0
            ? 'questoes'
            : 'fechamento',
    );
  }, [plan, state.mode, storageUid]);

  // Persist active session state in localStorage (no Firestore writes)
  useEffect(() => {
    if (!plan && !gatekeeper) return;
    if (closeStatus?.done && !closeStatus.wasDuplicate) return;
    savePersistedSessionDraft(state.mode, storageUid, {
      planIdempotencyKey: plan?.idempotencyKey ?? `gate_${gatekeeper?.requestedTarget ?? ''}`,
      savedAt: Date.now(),
      lastTickAt: Date.now(),
      section: 'sessao',
      plan,
      gatekeeper,
      currentStage,
      completedStages,
      closeAsEarlyStop,
      elapsedSeconds,
      running,
      netMinutesInput,
      originPageInput,
      questionsAttempted,
      questionsCorrect,
      confidence,
      resumeNote,
      showAnswerKey,
      revealedReviewIds,
      reviewNotes,
      recordedReviewStatus,
      revealedQuestions,
    });
  }, [
    state.mode,
    storageUid,
    plan,
    gatekeeper,
    currentStage,
    completedStages,
    closeAsEarlyStop,
    elapsedSeconds,
    running,
    netMinutesInput,
    originPageInput,
    questionsAttempted,
    questionsCorrect,
    confidence,
    resumeNote,
    showAnswerKey,
    revealedReviewIds,
    reviewNotes,
    recordedReviewStatus,
    revealedQuestions,
    closeStatus,
  ]);

  useEffect(() => {
    if (currentStage === 'revisao' || (gatekeeper && !gatekeeper.allowed)) {
      void onEnsureHandbooksLoaded?.();
    }
  }, [currentStage, gatekeeper, onEnsureHandbooksLoaded]);

  const bridgeCacheKey = gatekeeper
    ? gatekeeper.missingTopicIds.join(',') || gatekeeper.requestedTarget
    : '';

  useEffect(() => {
    const firstMissing = gatekeeper?.missingTopicIds[0];
    const firestoreBridge = firstMissing
      ? state.handbooks.find((h) => h.id.startsWith('base_') && h.topicId === firstMissing)
          ?.markdownContent
      : undefined;
    const cached = (bridgeCacheKey ? bridgeCache[bridgeCacheKey] : undefined) ?? firestoreBridge ?? null;
    setBridgeMarkdown(cached);
    setBridgeError(null);
    setVerificationAnswer('');
  }, [gatekeeper?.requestedTarget, gatekeeper?.missingTopicIds, bridgeCacheKey, bridgeCache, state.handbooks]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  // Keyboard shortcuts during guided session: Space (stopwatch) and F (split-pane focus)
  useEffect(() => {
    if (!plan) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setRunning((r) => !r);
      } else if (
        (e.key === 'f' || e.key === 'F') &&
        (currentStage === 'leitura' || currentStage === 'questoes')
      ) {
        e.preventDefault();
        setSplitFocus((s) => !s);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [plan, currentStage]);

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // --- VIEW 1: PREREQUISITE BLOCKER ---
  if (gatekeeper && !gatekeeper.allowed) {
    const handleGenerateBridge = async (forceRegenerate = false) => {
      if (bridgeLoading) return;
      if (!forceRegenerate && bridgeCacheKey && bridgeCache[bridgeCacheKey]) {
        setBridgeMarkdown(bridgeCache[bridgeCacheKey]);
        return;
      }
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
            if (excerptText.trim().length < 300) {
              pdfSliceBase64 = await slicePhysicalPagesBase64(
                gatekeeper.priorVolumeCode,
                gatekeeper.priorVolumePage,
                gatekeeper.priorVolumePage + 2,
                driveMappings,
              );
            }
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
        if (bridgeCacheKey) {
          saveLocalBaseBridgeEntry(bridgeCacheKey, res.lessonMarkdown);
          setBridgeCache((prev) => ({ ...prev, [bridgeCacheKey]: res.lessonMarkdown }));
        }
        if (onSaveHandbook && gatekeeper.missingTopicIds[0]) {
          const baseTopicId = gatekeeper.missingTopicIds[0];
          await onSaveHandbook({
            id: `base_${baseTopicId.replace(/[^a-zA-Z0-9_]/g, '_')}_${Date.now()}`,
            topicId: baseTopicId,
            title: `Nivelamento de Base — ${baseTopicId} (${gatekeeper.requestedTarget})`.slice(0, 290),
            sourcesUsed: [gatekeeper.remediationSource || 'Base canônica TRT3'],
            gapsFound: [],
            markdownContent: res.lessonMarkdown,
            createdAt: new Date().toISOString(),
          });
        }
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
        <div className="bg-white dark:bg-slate-900 border border-[#D97706] rounded-lg p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded bg-[#FFFBEB] dark:bg-amber-950/60 border border-[#FCD34D] dark:border-amber-800 text-[#B45309] dark:text-amber-300 shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="text-xs font-mono uppercase tracking-wider text-[#B45309] dark:text-amber-300">
                Bloqueio pedagógico de pré-requisito
              </div>
              <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#111827] dark:text-slate-100">
                {gatekeeper.remediationTitle}
              </h1>
              <p className="text-sm text-[#4B5563] dark:text-slate-400">
                Alvo solicitado: <span className="font-medium text-[#111827] dark:text-slate-100">{gatekeeper.requestedTarget}</span>
              </p>
            </div>
          </div>

          <div className="p-4 rounded bg-[#FAF9F6] dark:bg-slate-950 border border-[#E5E7EB] dark:border-slate-800 space-y-3 text-sm">
            <p className="text-[#111827] dark:text-slate-100 leading-relaxed">
              {gatekeeper.remediationInstruction}
            </p>
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[#6B7280] dark:text-slate-400">
                Pré-requisitos ausentes ({gatekeeper.missingTopicIds.join(', ')}):
              </div>
              <ul className="list-disc pl-5 text-xs text-[#374151] dark:text-slate-300 space-y-1">
                {gatekeeper.missingConcepts.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
            <div className="text-xs font-mono text-[#1E3A8A] dark:text-sky-400">
              Trecho anterior recomendado: {gatekeeper.remediationSource}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onStudyRemediationFirst(gatekeeper)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-[#1E3A8A] text-white text-xs sm:text-sm font-medium hover:bg-[#172554] whitespace-nowrap shrink-0"
            >
              <BookMarked className="w-4 h-4" />
              Estudar primeiro o trecho de base ({gatekeeper.missingTopicIds[0] ?? 'início'})
            </button>

            <button
              type="button"
              disabled={bridgeLoading}
              onClick={() => void handleGenerateBridge(Boolean(bridgeMarkdown))}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded border border-[#E5E7EB] dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-800 text-xs sm:text-sm font-medium text-[#111827] dark:text-slate-100 hover:bg-[#E2E8F0] dark:hover:bg-slate-700 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4 text-[#1E3A8A] dark:text-sky-400" />
              {bridgeLoading
                ? 'Gerando bloco curto de base...'
                : bridgeMarkdown
                  ? 'Gerar nova explicação de base'
                  : 'Explicar a base em um bloco curto'}
            </button>

            <button
              type="button"
              onClick={onBackToToday}
              className="px-3 py-2 text-xs text-[#6B7280] dark:text-slate-400 hover:text-[#111827] dark:hover:text-slate-100 whitespace-nowrap shrink-0"
            >
              Voltar para Hoje
            </button>
          </div>

          {bridgeError && (
            <div className="p-3 rounded bg-[#FEF2F2] dark:bg-red-950/60 border border-[#FECACA] dark:border-red-800 text-xs text-[#B91C1C] dark:text-red-300">
              {bridgeError}
            </div>
          )}

          {bridgeMarkdown && (
            <div className="p-5 rounded border border-[#E5E7EB] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-950 space-y-2">
              <MarkdownRenderer
                content={bridgeMarkdown}
                titleForPrint="Bloco curto de nivelamento (reaproveitado nesta sessão)"
              />
            </div>
          )}

          {gatekeeper.priorVolumeCode && gatekeeper.priorVolumePage && (
            <div className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] dark:text-slate-400">
                Visualização do trecho anterior no Drive
              </h2>
              <DrivePageViewer
                volumeCode={gatekeeper.priorVolumeCode}
                physicalPage={gatekeeper.priorVolumePage}
                originPage={gatekeeper.priorOriginPage}
                topicId={gatekeeper.missingTopicIds[0] ?? null}
                driveMappings={driveMappings}
                hasDriveToken={hasDriveToken}
                onAuthorizeDrive={onAuthorizeDrive}
                onLocalPdfLoaded={onLocalPdfLoaded}
                highlights={state.highlights}
                onSaveHighlight={onSaveHighlight}
                onDeleteHighlight={onDeleteHighlight}
              />
            </div>
          )}

          <div className="border-t border-[#E5E7EB] dark:border-slate-800 pt-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-slate-100 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#1E3A8A] dark:text-sky-400" />
              Checagem rápida de base para desbloqueio
            </h2>
            <p className="text-xs text-[#4B5563] dark:text-slate-400">
              {gatekeeper.verificationPrompt}
            </p>
            <textarea
              rows={3}
              value={verificationAnswer}
              onChange={(e) => setVerificationAnswer(e.target.value)}
              placeholder="Escreva sua resposta demonstrando compreensão do conceito de base (mín. 20 caracteres)..."
              className="w-full p-3 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#111827] dark:text-slate-100"
            />
            <button
              type="button"
              disabled={verificationAnswer.trim().length < 20}
              onClick={() => onPassGateVerification(gatekeeper, verificationAnswer)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#15803D] text-white text-xs font-medium hover:bg-[#166534] disabled:opacity-50 whitespace-nowrap shrink-0"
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
        <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-8 text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-[#111827] dark:text-slate-100">
            Nenhuma sessão ativa aberta no momento
          </h1>
          <p className="text-sm text-[#4B5563] dark:text-slate-400 max-w-md mx-auto">
            Volte à tela Hoje e digite seu tempo disponível (por exemplo, "Continuar. Tenho 55 minutos") ou escolha um ponto do edital.
          </p>
          <button
            type="button"
            onClick={onBackToToday}
            className="px-4 py-2 rounded bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#172554] whitespace-nowrap shrink-0"
          >
            Ir para Hoje
          </button>
        </div>
      </div>
    );
  }

  // --- VIEW 3: ACTIVE STEP-BY-STEP GUIDED SESSION ---
  const parsedOrigin = originPageInput.trim() ? Number(originPageInput) : null;
  const computedPhysicalPage =
    plan.materialCode && parsedOrigin
      ? calculatePhysicalPage(plan.materialCode, parsedOrigin)
      : plan.physicalPage;
  const nextUnreadOriginPage = parsedOrigin ? parsedOrigin + 1 : null;
  const nextUnreadPhysicalPage =
    plan.materialCode && nextUnreadOriginPage
      ? calculatePhysicalPage(plan.materialCode, nextUnreadOriginPage)
      : null;

  const frontMeta = FRONT_METADATA[plan.frontId];
  const hasPracticeStage = Boolean(plan.practicePlan && plan.practicePlan.questionsCount > 0);
  const isPreparatoryReadingOnly =
    plan.sessionMode === 'leitura_preparatoria' &&
    Boolean(plan.readingRange) &&
    !hasPracticeStage;

  const advanceToStage = (nextStage: SessionStage, markDone?: SessionStage) => {
    if (markDone) {
      setCompletedStages((prev) => ({ ...prev, [markDone]: true }));
    }
    setCurrentStage(nextStage);

    if (nextStage === 'leitura' && plan.readingRange) {
      setViewerPhysicalPage(plan.readingRange.startPhysicalPage ?? plan.physicalPage);
      setViewerOriginPage(plan.readingRange.startOriginPage);
    }
    if (nextStage === 'questoes' && plan.practicePlan?.targetPhysicalPage) {
      setViewerPhysicalPage(plan.practicePlan.targetPhysicalPage);
      setViewerOriginPage(plan.practicePlan.targetOriginPage);
    }
  };

  const handleStopEarlyClick = () => {
    let detectedOrigin = parsedOrigin;
    if (plan.materialCode && currentScrolledPhysical) {
      const fromPhys = extractOriginPageFromPhysical(plan.materialCode, currentScrolledPhysical);
      if (fromPhys) detectedOrigin = fromPhys;
    }
    if (detectedOrigin) {
      setOriginPageInput(String(detectedOrigin));
    }
    setCloseAsEarlyStop(true);
    setCurrentStage('fechamento');
  };

  const handleAction = async (earlyPartial: boolean) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const effectiveMins =
        netMinutesInput > 0
          ? netMinutesInput
          : Math.max(1, Math.round(elapsedSeconds / 60) || 10);

      const reachedEndOfTheory =
        Boolean(plan.readingRange) &&
        parsedOrigin !== null &&
        parsedOrigin >= (plan.readingRange?.theoryEndOriginPage ?? 9999);

      const isMilestoneOnly =
        !earlyPartial &&
        isPreparatoryReadingOnly &&
        (!reachedEndOfTheory || questionsAttempted === 0);

      const storeAsPartial = earlyPartial || isMilestoneOnly;

      const summaryText = earlyPartial
        ? `Parada parcial em ${frontMeta.shortLabel} (${plan.topic.id}) · concluiu até p. ${parsedOrigin ?? '—'} (${effectiveMins} min)`
        : isMilestoneOnly
          ? `Leitura preparatória em ${frontMeta.shortLabel} (${plan.topic.id}) · leu até p. ${parsedOrigin ?? '—'} (${effectiveMins} min)`
          : `Sessão concluída em ${frontMeta.shortLabel} (${plan.topic.id}) · ${effectiveMins} min · ${questionsCorrect}/${questionsAttempted} questões`;

      const res = await onSubmitSessionClose({
        idempotencyKey: earlyPartial
          ? `${plan.idempotencyKey}_parcial`
          : plan.idempotencyKey,
        partial: storeAsPartial,
        completedReadingMilestone: isMilestoneOnly,
        netMinutes: effectiveMins,
        originPage: parsedOrigin,
        physicalPage: computedPhysicalPage,
        nextOriginPage: nextUnreadOriginPage,
        nextPhysicalPage: nextUnreadPhysicalPage,
        questionsAttempted: earlyPartial || isMilestoneOnly ? 0 : questionsAttempted,
        questionsCorrect:
          earlyPartial || isMilestoneOnly
            ? 0
            : Math.min(questionsAttempted, questionsCorrect),
        confidence,
        resumeNote:
          resumeNote.trim() ||
          (nextUnreadOriginPage
            ? `Leu até p. ${parsedOrigin} de ${plan.materialCode ?? plan.topic.id}; retomar na p. ${nextUnreadOriginPage}`
            : `Parou na p. ${parsedOrigin ?? plan.originPage ?? 1} de ${plan.materialCode ?? plan.topic.id}`),
        summary: summaryText,
      });

      setCloseStatus({
        done: true,
        wasDuplicate: res.wasDuplicate,
        message: res.wasDuplicate
          ? `Fechamento ignorado: a chave ${plan.idempotencyKey} já foi registrada no Diário (idempotência garantida).`
          : `${summaryText}. ${res.nextSummary}`,
      });
      setCompletedStages((prev) => ({ ...prev, fechamento: true }));
      setRunning(false);
      if (!res.wasDuplicate) {
        clearPersistedSessionDraft(state.mode, storageUid);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const activeVideo = plan.videoCode ? VIDEO_BY_CODE[plan.videoCode] : undefined;
  const currentTopicHighlights = getHighlightsForTopic(state, plan.topic.id, plan.materialCode);
  const currentTopicCanonicalCount = countCanonicalQuestionsForTopic(plan.topic.id);
  const currentTopicSavedRev =
    rev8020LocalMap[plan.topic.id] ?? findSavedCondensedReview(state, plan.topic.id);

  const handleGenerateSessionSummary = async () => {
    if (sessionRevLoading) return;
    setSessionRevLoading(true);
    setSessionRevError(null);
    setSessionRevStream('');
    try {
      const res = await generateAndSaveCondensedReview({
        state,
        topicId: plan.topic.id,
        stageLabelOverride: 'Resumo 80/20 da Sessão (Grifos Priorizados)',
        driveMappings,
        onSaveHandbook,
        onStreamDelta: (acc) => setSessionRevStream(acc),
      });
      setRev8020LocalMap((p) => ({ ...p, [plan.topic.id]: res }));
      setSessionRevStream('');
    } catch (err) {
      setSessionRevError(
        err instanceof Error ? err.message : 'Erro ao gerar resumo 80/20.',
      );
    } finally {
      setSessionRevLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {restoredNotice && (
        <div className="px-4 py-2.5 rounded bg-[#F0FDF4] dark:bg-emerald-950/50 border border-[#BBF7D0] dark:border-emerald-800 text-xs text-[#166534] dark:text-emerald-300 flex flex-wrap items-center justify-between gap-2">
          <span>Sessão e cronômetro em andamento restaurados automaticamente após atualização da página.</span>
          {onCancelSession && (
            <button
              type="button"
              onClick={() => {
                clearPersistedSessionDraft(state.mode, storageUid);
                onCancelSession();
              }}
              className="underline font-medium whitespace-nowrap"
            >
              Encerrar rascunho e voltar para Hoje
            </button>
          )}
        </div>
      )}

      {/* Session Header + Page Clarity + Live Stopwatch + Shortcuts */}
      <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-6 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-xs font-mono text-[#1E3A8A] dark:text-sky-400">
              {frontMeta.label} · {plan.topic.id} · {plan.group?.code} · Orçamento {plan.requestedMinutes} min
              {plan.isPartialResume ? ' · RETOMADA PARCIAL' : ''}
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#111827] dark:text-slate-100 text-balance">
              {plan.topic.title}
            </h1>
            <div className="text-xs text-[#4B5563] dark:text-slate-400">
              {plan.readingRange ? (
                <span>
                  <strong className="text-[#111827] dark:text-slate-100">
                    {plan.materialCode} · Leia da p. {plan.readingRange.startOriginPage} até a p. {plan.readingRange.endOriginPage}
                  </strong>{' '}
                  (pp. físicas {plan.readingRange.startPhysicalPage ?? '—'}–{plan.readingRange.endPhysicalPage ?? '—'} do Vol. {plan.volumeCode})
                  {' · '}
                  {plan.readingRange.rationaleText}
                </span>
              ) : (
                <span>{plan.sourceLabel}</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
            <div className="flex items-center gap-3 bg-[#FAF9F6] dark:bg-slate-950 border border-[#E5E7EB] dark:border-slate-800 rounded-lg px-4 py-2.5">
              <Clock className="w-4 h-4 text-[#1E3A8A] dark:text-sky-400" />
              <div className="font-mono text-2xl font-semibold tabular-nums text-[#111827] dark:text-slate-100">
                {formatTimer(elapsedSeconds)}
              </div>
              <button
                type="button"
                onClick={() => setRunning((r) => !r)}
                title="Atalho: Espaço"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#172554] whitespace-nowrap shrink-0"
              >
                {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {running ? 'Pausar' : 'Iniciar'}
              </button>
            </div>

            {(currentStage === 'leitura' || currentStage === 'questoes') && (
              <button
                type="button"
                onClick={() => setSplitFocus((s) => !s)}
                title="Alternar tela dividida (Atalho: F)"
                className={`hidden xl:inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
                  splitFocus
                    ? 'bg-[#1E3A8A]/10 dark:bg-sky-950/60 border-[#1E3A8A]/40 dark:border-sky-700 text-[#1E3A8A] dark:text-sky-300'
                    : 'bg-white dark:bg-slate-900 border-[#E5E7EB] dark:border-slate-700 text-[#374151] dark:text-slate-300 hover:bg-[#F1F5F9] dark:hover:bg-slate-800'
                }`}
              >
                {splitFocus ? <Maximize2 className="w-3.5 h-3.5" /> : <Columns2 className="w-3.5 h-3.5" />}
                {splitFocus ? 'Expandir PDF (F)' : 'Lado a lado (F)'}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B7280] dark:text-slate-400">
          {plan.readingRange ? (
            <div className="px-3.5 py-2 rounded bg-[#FAF9F6] dark:bg-slate-950 border border-[#E5E7EB] dark:border-slate-800 text-xs text-[#4B5563] dark:text-slate-300 flex-1">
              {plan.readingRange.physicalExplanation}
            </div>
          ) : <span />}
          <span className="hidden lg:inline font-mono">
            Atalhos: ←/→ página · Espaço cronômetro · F tela dividida
          </span>
        </div>

        {/* Interactive Step-by-Step Progress Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-[#E5E7EB] dark:border-slate-800">
          {stages.map((st, idx) => {
            const isActive = currentStage === st.id;
            const isDone = Boolean(completedStages[st.id]);
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  setCloseAsEarlyStop(false);
                  advanceToStage(st.id);
                }}
                className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                  isActive
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                    : isDone
                      ? 'bg-[#F0FDF4] dark:bg-emerald-950/50 text-[#166534] dark:text-emerald-300 border-[#BBF7D0] dark:border-emerald-800'
                      : 'bg-[#FAF9F6] dark:bg-slate-950 text-[#111827] dark:text-slate-100 border-[#E5E7EB] dark:border-slate-800 hover:bg-[#F1F5F9] dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums opacity-90">
                  <span>Etapa {idx + 1}</span>
                  <span>{isDone ? 'Concluída' : isActive ? 'Atual' : 'A seguir'}</span>
                </div>
                <div className="text-sm font-semibold mt-0.5 truncate">{st.label}</div>
                <div className={`text-xs mt-0.5 truncate ${isActive ? 'text-white/90' : 'text-[#6B7280] dark:text-slate-400'}`}>
                  {st.detail}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* STEP 1: REVISÃO DEVIDA */}
      {currentStage === 'revisao' && (
        <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E5E7EB] dark:border-slate-800 pb-4">
            <div>
              <div className="text-xs font-mono text-[#1E3A8A] dark:text-sky-400">
                Etapa 1 · Recordação ativa · {plan.reviewBudgetMinutes} min reservados (~5 min por ponto)
              </div>
              <h2 className="font-serif text-xl font-semibold text-[#111827] dark:text-slate-100 mt-0.5">
                O que fazer agora: revisar pontos devidos antes da leitura nova
              </h2>
            </div>
          </div>

          <div className="space-y-4">
            {plan.dueReviewsIncluded.map((item) => {
              const t = TOPIC_BY_ID[item.topicId];
              const isRevealed = Boolean(revealedReviewIds[item.topicId]);
              const savedNote = recordedReviewStatus[item.topicId];
              const savedRev8020 =
                rev8020LocalMap[item.topicId] ?? findSavedCondensedReview(state, item.topicId);
              const streamingText = rev8020StreamMap[item.topicId] ?? '';
              const isRevLoading = Boolean(rev8020LoadingMap[item.topicId]);
              const revError = rev8020ErrorMap[item.topicId];
              const itemHighlightsCount = getHighlightsForTopic(state, item.topicId).length;

              const handleRunRev8020 = async () => {
                if (isRevLoading) return;
                setRev8020LoadingMap((p) => ({ ...p, [item.topicId]: true }));
                setRev8020ErrorMap((p) => ({ ...p, [item.topicId]: '' }));
                setRev8020StreamMap((p) => ({ ...p, [item.topicId]: '' }));
                setRevealedReviewIds((p) => ({ ...p, [item.topicId]: true }));
                try {
                  const res = await generateAndSaveCondensedReview({
                    state,
                    item,
                    driveMappings,
                    onSaveHandbook,
                    onStreamDelta: (acc) =>
                      setRev8020StreamMap((p) => ({ ...p, [item.topicId]: acc })),
                  });
                  setRev8020LocalMap((p) => ({ ...p, [item.topicId]: res }));
                  setRev8020StreamMap((p) => ({ ...p, [item.topicId]: '' }));
                } catch (err) {
                  setRev8020ErrorMap((p) => ({
                    ...p,
                    [item.topicId]:
                      err instanceof Error
                        ? err.message
                        : 'Erro ao gerar síntese 80/20.',
                  }));
                } finally {
                  setRev8020LoadingMap((p) => ({ ...p, [item.topicId]: false }));
                }
              };

              return (
                <div key={item.topicId} className="p-4 rounded-lg border border-[#E5E7EB] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-950 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#6B7280] dark:text-slate-400">
                        <span>{item.topicId} · {getReviewStageLabel(item.stage)} · Vencimento {item.dueDate}</span>
                        {itemHighlightsCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FEF3C7] dark:bg-amber-900/50 text-[#92400E] dark:text-amber-200 text-[10px]">
                            <Highlighter className="w-3 h-3" />
                            {itemHighlightsCount} grifo(s) priorizados
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-semibold text-[#111827] dark:text-slate-100 mt-0.5">
                        {t?.title ?? item.topicId}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedReviewIds((prev) => ({
                            ...prev,
                            [item.topicId]: !prev[item.topicId],
                          }))
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#E5E7EB] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#111827] dark:text-slate-100 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {isRevealed
                          ? 'Ocultar fonte e síntese'
                          : savedRev8020
                            ? 'Ver fonte e síntese 80/20 salva'
                            : 'Conferir fonte'}
                      </button>

                      <button
                        type="button"
                        disabled={isRevLoading}
                        onClick={() => void handleRunRev8020()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#1E3A8A]/30 dark:border-sky-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#1E3A8A] dark:text-sky-400 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        {savedRev8020 ? (
                          <RefreshCw className={`w-3.5 h-3.5 ${isRevLoading ? 'animate-spin' : ''}`} />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        {isRevLoading
                          ? 'Gerando 80/20...'
                          : savedRev8020
                            ? 'Refazer síntese 80/20'
                            : 'Gerar síntese 80/20 (IA)'}
                      </button>
                    </div>
                  </div>

                  {revError && (
                    <div className="p-2.5 rounded bg-[#FEF2F2] dark:bg-red-950/60 border border-[#FECACA] dark:border-red-800 text-xs text-[#B91C1C] dark:text-red-300">
                      {revError}
                    </div>
                  )}

                  {isRevealed && (
                    <div className="space-y-2.5">
                      <div className="p-3 rounded bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 text-xs text-[#374151] dark:text-slate-300">
                        Referência canônica: {t?.localizacao || 'Consultar caderno de anotações'} · Prática: {t?.pratica || '3 questões'}
                      </div>
                      {(streamingText || savedRev8020) && (
                        <div className="p-4 rounded bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 space-y-2">
                          <div className="text-[11px] font-mono text-[#1E3A8A] dark:text-sky-400">
                            {streamingText
                              ? 'Gerando síntese mínima 80/20 em tempo real...'
                              : `Síntese Mínima 80/20 (salva em ${formatDateBr(savedRev8020!.createdAt)})`}
                          </div>
                          <MarkdownRenderer
                            content={streamingText || savedRev8020!.markdownContent}
                            titleForPrint={`Síntese 80/20 — ${item.topicId}`}
                            className="text-xs"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <input
                    type="text"
                    value={reviewNotes[item.topicId] ?? ''}
                    onChange={(e) =>
                      setReviewNotes((prev) => ({ ...prev, [item.topicId]: e.target.value }))
                    }
                    placeholder="Anote rapidamente a regra principal que lembrou de cabeça..."
                    className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#111827] dark:text-slate-100"
                  />

                  {savedNote ? (
                    <div className="text-xs font-medium text-[#15803D] dark:text-emerald-400">{savedNote}</div>
                  ) : onRecordReview ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await onRecordReview({
                            item,
                            confidence: 'seguro',
                            correct: true,
                            note: reviewNotes[item.topicId] ?? '',
                          });
                          setRecordedReviewStatus((p) => ({
                            ...p,
                            [item.topicId]: `Registrado com segurança · próxima revisão ${res.stageLabel} em ${res.nextDueDate}.`,
                          }));
                        }}
                        className="px-3 py-1.5 rounded bg-[#15803D] text-white text-xs font-medium hover:bg-[#166534] whitespace-nowrap shrink-0"
                      >
                        Lembrei com segurança
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await onRecordReview({
                            item,
                            confidence: 'inseguro',
                            correct: true,
                            note: reviewNotes[item.topicId] ?? '',
                          });
                          setRecordedReviewStatus((p) => ({
                            ...p,
                            [item.topicId]: `Reforço agendado para ${res.nextDueDate} (${res.stageLabel}).`,
                          }));
                        }}
                        className="px-3 py-1.5 rounded border border-[#D97706] bg-[#FFFBEB] dark:bg-amber-950/60 text-[#B45309] dark:text-amber-300 text-xs font-medium hover:bg-[#FEF3C7] dark:hover:bg-amber-900/50 whitespace-nowrap shrink-0"
                      >
                        Lembrei com dúvida (D+3)
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await onRecordReview({
                            item,
                            confidence: 'erro',
                            correct: false,
                            note: reviewNotes[item.topicId] ?? '',
                          });
                          setRecordedReviewStatus((p) => ({
                            ...p,
                            [item.topicId]: `Erro enviado ao Caderno de Erros · reforço em ${res.nextDueDate}.`,
                          }));
                        }}
                        className="px-3 py-1.5 rounded border border-[#DC2626] bg-[#FEF2F2] dark:bg-red-950/60 text-[#B91C1C] dark:text-red-300 text-xs font-medium hover:bg-[#FEE2E2] dark:hover:bg-red-900/50 whitespace-nowrap shrink-0"
                      >
                        Não lembrei (D+2)
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="flex justify-end pt-2 border-t border-[#E5E7EB] dark:border-slate-800">
            <button
              type="button"
              onClick={() =>
                advanceToStage(
                  stages.find((s) => s.id === 'leitura')
                    ? 'leitura'
                    : hasPracticeStage
                      ? 'questoes'
                      : 'fechamento',
                  'revisao',
                )
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#172554] whitespace-nowrap shrink-0"
            >
              Concluir revisão e avançar
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: LEITURA GUIADA (with Split-Pane Focus Mode on desktop) */}
      {currentStage === 'leitura' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-5 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs font-mono text-[#1E3A8A] dark:text-sky-400">
                  {plan.readingRange
                    ? `Etapa de Leitura · ${plan.readingRange.pagesCount} pág${plan.readingRange.pagesCount > 1 ? 's' : ''} × 5 min = ${plan.readingRange.minutes} min`
                    : `Etapa de Estudo Guiado (${plan.format})`}
                </div>
                <h2 className="font-serif text-xl font-semibold text-[#111827] dark:text-slate-100">
                  {plan.readingRange
                    ? `O que fazer agora: leia da p. ${plan.readingRange.startOriginPage} até a p. ${plan.readingRange.endOriginPage} de ${plan.materialCode}`
                    : `Estudar aula ${plan.videoCode ?? plan.topic.id}: ${plan.topic.title}`}
                </h2>
                {plan.readingRange && (
                  <p className="text-xs text-[#4B5563] dark:text-slate-400">
                    Assunto do trecho: <span className="font-medium text-[#111827] dark:text-slate-100">{plan.readingRange.sectionTitle}</span>
                    {' · '}
                    Progresso teórico da apostila: até p. {plan.readingRange.endOriginPage} de {plan.readingRange.theoryEndOriginPage}
                  </p>
                )}
              </div>

              {plan.readingRange && (
                <div className="px-3.5 py-2 rounded bg-[#F1F5F9] dark:bg-slate-800 border border-[#E5E7EB] dark:border-slate-700 text-xs font-mono tabular-nums text-[#111827] dark:text-slate-100 shrink-0">
                  Vol. {plan.volumeCode} · pp. físicas {plan.readingRange.startPhysicalPage ?? '—'}–{plan.readingRange.endPhysicalPage ?? '—'}
                </div>
              )}
            </div>

            {isPreparatoryReadingOnly && plan.practicePlan?.reasonIfSkipped && (
              <div className="p-3.5 rounded bg-[#FFFBEB] dark:bg-amber-950/60 border border-[#FCD34D] dark:border-amber-800 text-xs text-[#92400E] dark:text-amber-200 leading-relaxed">
                <strong>Bloco de leitura preparatória (sem questões nesta sessão):</strong> {plan.practicePlan.reasonIfSkipped}
              </div>
            )}

            {plan.format === 'video' && activeVideo && (
              <div className="p-3.5 rounded bg-[#FAF9F6] dark:bg-slate-950 border border-[#E5E7EB] dark:border-slate-800 text-xs text-[#111827] dark:text-slate-100 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Vídeo-aula indicada: <strong>{activeVideo.code}</strong> · {activeVideo.title} ({activeVideo.duration})
                </span>
                {activeVideo.url && (
                  <a
                    href={activeVideo.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#1E3A8A] dark:text-sky-400 underline font-medium"
                  >
                    Abrir aula no Gran
                  </a>
                )}
              </div>
            )}
          </div>

          <div
            className={
              splitFocus
                ? 'grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start'
                : 'space-y-5'
            }
          >
            <DrivePageViewer
              volumeCode={plan.volumeCode}
              physicalPage={viewerPhysicalPage}
              originPage={viewerOriginPage}
              materialCode={plan.materialCode}
              topicId={plan.topic.id}
              targetEndPhysicalPage={plan.readingRange?.endPhysicalPage ?? null}
              targetEndOriginPage={plan.readingRange?.endOriginPage ?? null}
              rangeCaption={
                plan.readingRange
                  ? `Meta de leitura deste bloco: ${plan.materialCode} da p. ${plan.readingRange.startOriginPage} até p. ${plan.readingRange.endOriginPage} (pp. físicas ${plan.readingRange.startPhysicalPage ?? '—'}–${plan.readingRange.endPhysicalPage ?? '—'})`
                  : null
              }
              onPageChange={(phys) => setCurrentScrolledPhysical(phys)}
              driveMappings={driveMappings}
              hasDriveToken={hasDriveToken}
              onAuthorizeDrive={onAuthorizeDrive}
              onLocalPdfLoaded={onLocalPdfLoaded}
              highlights={state.highlights}
              onSaveHighlight={onSaveHighlight}
              onDeleteHighlight={onDeleteHighlight}
              enableKeyboardNav={true}
            />

            {/* Side Focus Companion: Highlights & Quick 80/20 AI Summary */}
            <aside className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-4 space-y-4 xl:sticky xl:top-20">
              <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#111827] dark:text-slate-100">
                  <Highlighter className="w-4 h-4 text-[#D97706] dark:text-amber-400" />
                  <span>Grifos & Síntese 80/20</span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-[#6B7280] dark:text-slate-400">
                  {currentTopicHighlights.length} grifo{currentTopicHighlights.length === 1 ? '' : 's'}
                </span>
              </div>

              <p className="text-xs text-[#4B5563] dark:text-slate-400 leading-relaxed">
                Use o botão <strong>Grifar trecho</strong> no leitor ao lado para marcar regras-chave, exceções e prazos. A IA prioriza seus grifos ao montar o resumo de memorização.
              </p>

              {currentTopicHighlights.length > 0 && (
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {currentTopicHighlights.slice(0, 6).map((h) => (
                    <div
                      key={h.id}
                      className="p-2.5 rounded border border-[#E5E7EB] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-950 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono text-[#6B7280] dark:text-slate-400">
                        <span>{h.tag === 'excecao' ? 'Exceção' : h.tag === 'prazo_artigo' ? 'Prazo / Artigo' : 'Regra-chave'}</span>
                        <span>p. {h.originPage ?? h.physicalPage}</span>
                      </div>
                      <p className="text-[#111827] dark:text-slate-200 line-clamp-3">“{h.quote}”</p>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={sessionRevLoading}
                onClick={() => void handleGenerateSessionSummary()}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded bg-[#1E3A8A] text-white text-xs font-medium hover:bg-[#172554] disabled:opacity-60"
              >
                {sessionRevLoading ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {sessionRevLoading
                  ? 'Condensando matéria...'
                  : currentTopicHighlights.length > 0
                    ? `Gerar resumo 80/20 (${currentTopicHighlights.length} grifos)`
                    : 'Gerar resumo 80/20 deste ponto'}
              </button>

              {sessionRevError && (
                <div className="p-2.5 rounded bg-[#FEF2F2] dark:bg-red-950/60 border border-[#FECACA] dark:border-red-800 text-xs text-[#B91C1C] dark:text-red-300">
                  {sessionRevError}
                </div>
              )}

              {(sessionRevStream || currentTopicSavedRev) && (
                <div className="p-3 rounded border border-[#E5E7EB] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-950 max-h-80 overflow-y-auto">
                  <MarkdownRenderer
                    content={sessionRevStream || currentTopicSavedRev!.markdownContent}
                    titleForPrint={`Resumo 80/20 — ${plan.topic.id}`}
                    className="text-xs"
                  />
                </div>
              )}
            </aside>
          </div>

          {/* Step Advance Action Bar */}
          <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleStopEarlyClick}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-[#E5E7EB] dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-800 text-xs font-medium text-[#111827] dark:text-slate-100 hover:bg-[#E2E8F0] dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <AlertOctagon className="w-4 h-4 text-[#B45309] dark:text-amber-400" />
              Precisei parar antes (salvar página atual)
            </button>

            <button
              type="button"
              onClick={() => {
                if (plan.readingRange) {
                  setOriginPageInput(String(plan.readingRange.endOriginPage));
                }
                setCloseAsEarlyStop(false);
                advanceToStage(hasPracticeStage ? 'questoes' : 'fechamento', 'leitura');
              }}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#172554] whitespace-nowrap shrink-0"
            >
              {hasPracticeStage
                ? plan.readingRange
                  ? `Concluí até a p. ${plan.readingRange.endOriginPage} — Ir para Questões (${plan.practicePlan!.questionsCount})`
                  : `Concluí a aula — Ir para Questões (${plan.practicePlan!.questionsCount})`
                : plan.readingRange
                  ? `Concluí a leitura até a p. ${plan.readingRange.endOriginPage} — Registrar sessão`
                  : 'Concluí o estudo — Ir para Fechamento'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: QUESTÕES DE FIXAÇÃO */}
      {currentStage === 'questoes' && plan.practicePlan && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-mono text-[#1E3A8A] dark:text-sky-400">
                  Etapa de Questões · {plan.practicePlan.questionsCount} questões × 5 min = {plan.practicePlan.minutes} min
                </div>
                <h2 className="font-serif text-xl font-semibold text-[#111827] dark:text-slate-100 mt-0.5">
                  O que fazer agora: resolver {plan.practicePlan.questionsCount} questões sem olhar o gabarito
                </h2>
                <p className="text-xs text-[#4B5563] dark:text-slate-400 mt-1">
                  {plan.practicePlan.targetPhysicalPage
                    ? `Na apostila ${plan.materialCode}, a bateria de questões começa na p. ${plan.practicePlan.targetOriginPage} (p. física ${plan.practicePlan.targetPhysicalPage} do Vol. ${plan.volumeCode}).`
                    : `Resolva ${plan.practicePlan.questionsCount} questões de ${plan.group?.code} no banco abaixo antes de abrir o gabarito.`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {plan.practicePlan.targetPhysicalPage && (
                  <button
                    type="button"
                    onClick={() => {
                      setViewerPhysicalPage(plan.practicePlan!.targetPhysicalPage);
                      setViewerOriginPage(plan.practicePlan!.targetOriginPage);
                    }}
                    className="px-3 py-2 rounded border border-[#E5E7EB] dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-800 text-xs font-medium text-[#111827] dark:text-slate-100 hover:bg-[#E2E8F0] dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    Ir para p. {plan.practicePlan.targetOriginPage} das questões
                  </button>
                )}

                {plan.practicePlan.answersPhysicalPage && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextReveal = !showAnswerKey;
                      setShowAnswerKey(nextReveal);
                      if (nextReveal && plan.practicePlan?.answersPhysicalPage) {
                        setViewerPhysicalPage(plan.practicePlan.answersPhysicalPage);
                      }
                    }}
                    className="px-3 py-2 rounded border border-[#D97706] bg-[#FFFBEB] dark:bg-amber-950/60 text-xs font-medium text-[#B45309] dark:text-amber-300 hover:bg-[#FEF3C7] dark:hover:bg-amber-900/50 whitespace-nowrap shrink-0"
                  >
                    {showAnswerKey
                      ? 'Ocultar gabarito'
                      : `Revelar gabarito (p. física ${plan.practicePlan.answersPhysicalPage})`}
                  </button>
                )}

                {currentTopicCanonicalCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowWeakSpotLab((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-[#1E3A8A]/30 dark:border-sky-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#1E3A8A] dark:text-sky-400 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {showWeakSpotLab ? 'Ocultar gerador IA' : 'Gerar inéditas (IA)'}
                  </button>
                )}
              </div>
            </div>

            {showAnswerKey && plan.practicePlan.answersPhysicalPage && (
              <div className="p-3 rounded bg-[#F0FDF4] dark:bg-emerald-950/50 border border-[#BBF7D0] dark:border-emerald-800 text-xs text-[#166534] dark:text-emerald-300">
                Gabarito aberto no leitor abaixo (Vol. {plan.volumeCode} · p. física {plan.practicePlan.answersPhysicalPage}). Confira questão por questão e registre seus acertos abaixo.
              </div>
            )}

            {/* Quick performance capture inside Practice Step */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#E5E7EB] dark:border-slate-800 text-xs">
              <label className="block space-y-1">
                <span className="font-medium text-[#111827] dark:text-slate-100">Questões resolvidas</span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={questionsAttempted}
                  onChange={(e) => setQuestionsAttempted(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums text-sm text-[#111827] dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-[#111827] dark:text-slate-100">Acertos</span>
                <input
                  type="number"
                  min={0}
                  max={questionsAttempted}
                  value={questionsCorrect}
                  onChange={(e) => setQuestionsCorrect(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums text-sm text-[#111827] dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-[#111827] dark:text-slate-100">Segurança na execução</span>
                <select
                  value={confidence}
                  onChange={(e) => setConfidence(e.target.value as ConfidenceLevel)}
                  className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#111827] dark:text-slate-100"
                >
                  <option value="seguro">Seguro</option>
                  <option value="inseguro">Inseguro / chute (D+3)</option>
                  <option value="erro">Errei / lacuna (D+2)</option>
                  <option value="consulta">Com consulta (D+3)</option>
                </select>
              </label>
            </div>
          </div>

          {/* Conditional AI Weak-Spot Question Generator when topic has 0 bank questions OR user toggled */}
          {(currentTopicCanonicalCount === 0 || showWeakSpotLab) && (
            <WeakSpotQuestionLab
              state={state}
              topicId={plan.topic.id}
              driveMappings={driveMappings}
              reason={
                currentTopicCanonicalCount === 0
                  ? 'Este ponto não possui questões no banco oficial — gere questões inéditas FCC com foco nos seus grifos.'
                  : 'Reforço sob demanda em questões inéditas estilo FCC/TRT-MG.'
              }
              onRecordPracticeBatch={onRecordPracticeBatch}
              onSaveErrorEntry={onSaveErrorEntry}
            />
          )}

          {plan.volumeCode && (
            <DrivePageViewer
              volumeCode={plan.volumeCode}
              physicalPage={viewerPhysicalPage}
              originPage={viewerOriginPage}
              materialCode={plan.materialCode}
              topicId={plan.topic.id}
              rangeCaption={
                showAnswerKey && plan.practicePlan.answersPhysicalPage
                  ? `Gabarito de ${plan.materialCode} · p. física ${plan.practicePlan.answersPhysicalPage} (Vol. ${plan.volumeCode})`
                  : plan.practicePlan.targetPhysicalPage
                    ? `Questões de ${plan.materialCode} · p. ${plan.practicePlan.targetOriginPage} (p. física ${plan.practicePlan.targetPhysicalPage})`
                    : null
              }
              driveMappings={driveMappings}
              hasDriveToken={hasDriveToken}
              onAuthorizeDrive={onAuthorizeDrive}
              onLocalPdfLoaded={onLocalPdfLoaded}
              highlights={state.highlights}
              onSaveHighlight={onSaveHighlight}
              onDeleteHighlight={onDeleteHighlight}
              enableKeyboardNav={true}
            />
          )}

          {/* Canonical Question Bank Locators */}
          {plan.recommendedQuestions.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-lg font-semibold text-[#111827] dark:text-slate-100">
                  Questões do banco oficial ({plan.group?.code})
                </h3>
                <span className="text-xs text-[#6B7280] dark:text-slate-400">
                  Localizador oculto até tentativa
                </span>
              </div>
              <div className="divide-y divide-[#E5E7EB] dark:divide-slate-800 border border-[#E5E7EB] dark:border-slate-800 rounded">
                {plan.recommendedQuestions.map((q) => {
                  const revealed = Boolean(revealedQuestions[q.id]);
                  return (
                    <div key={q.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="space-y-0.5">
                        <div className="font-mono font-medium text-[#111827] dark:text-slate-100">
                          {q.id} · {q.bankLabel} ({q.year || '—'})
                        </div>
                        <div className="text-[#4B5563] dark:text-slate-400">
                          {revealed
                            ? `Localização completa: ${q.volumeFile} · pp. ${q.pages} (${q.originScope})`
                            : 'Resolva primeiro no caderno ou na apostila antes de abrir o localizador comentado.'}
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
                        className="px-3 py-1.5 rounded border border-[#E5E7EB] dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-800 text-[#111827] dark:text-slate-100 hover:bg-[#E2E8F0] dark:hover:bg-slate-700 whitespace-nowrap shrink-0 self-start sm:self-auto"
                      >
                        {revealed ? 'Ocultar localizador' : 'Abrir localizador no banco'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => advanceToStage('leitura')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-[#E5E7EB] dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-800 text-xs font-medium text-[#111827] dark:text-slate-100 hover:bg-[#E2E8F0] dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar para Leitura
            </button>

            <button
              type="button"
              onClick={() => advanceToStage('fechamento', 'questoes')}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#172554] whitespace-nowrap shrink-0"
            >
              Concluí as questões — Ir para Fechamento
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: FECHAMENTO REAL DA SESSÃO */}
      {currentStage === 'fechamento' && (
        <div className="max-w-3xl mx-auto bg-white dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 rounded-lg p-6 sm:p-8 space-y-5">
          <div className="border-b border-[#E5E7EB] dark:border-slate-800 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-2xl font-semibold text-[#111827] dark:text-slate-100">
                {closeAsEarlyStop ? 'Salvar parada parcial' : 'Fechamento real da sessão'}
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-slate-400 mt-1">
                Confirme a última página concluída para que a próxima sessão comece exatamente da página seguinte.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCloseAsEarlyStop(false);
                advanceToStage(hasPracticeStage ? 'questoes' : 'leitura');
              }}
              className="inline-flex items-center gap-1.5 text-xs text-[#1E3A8A] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 self-start"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar etapa
            </button>
          </div>

          {closeAsEarlyStop && (
            <div className="p-3.5 rounded bg-[#FFFBEB] dark:bg-amber-950/60 border border-[#FCD34D] dark:border-amber-800 text-xs text-[#92400E] dark:text-amber-200">
              Parada parcial selecionada: informe até qual página você concluiu. Na próxima sessão, o sistema retomará diretamente deste ponto sem avançar o tópico.
            </div>
          )}

          {!closeAsEarlyStop && isPreparatoryReadingOnly && (
            <div className="p-3.5 rounded bg-[#F1F5F9] dark:bg-slate-800 border border-[#E5E7EB] dark:border-slate-700 text-xs text-[#374151] dark:text-slate-200">
              Bloco de leitura preparatória concluído: sua próxima sessão nesta matéria retomará exatamente na{' '}
              <strong>p. {nextUnreadOriginPage ?? 'seguinte'}</strong> para finalizar a base teórica antes das questões.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="block space-y-1">
              <span className="font-medium text-[#111827] dark:text-slate-100">Tempo líquido estudado (minutos)</span>
              <input
                type="number"
                min={1}
                max={300}
                value={netMinutesInput}
                onChange={(e) => setNetMinutesInput(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums text-sm text-[#111827] dark:text-slate-100"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-medium text-[#111827] dark:text-slate-100">
                Última página concluída ({plan.materialCode ?? 'apostila'})
              </span>
              <input
                type="number"
                min={1}
                value={originPageInput}
                onChange={(e) => setOriginPageInput(e.target.value)}
                placeholder="Ex.: 12"
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums text-sm text-[#111827] dark:text-slate-100"
              />
            </label>

            <div className="p-3 rounded border border-[#E5E7EB] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-950 space-y-0.5">
              <span className="text-[#6B7280] dark:text-slate-400 block">Página física correspondente (Vol. {plan.volumeCode ?? '—'})</span>
              <span className="font-mono tabular-nums text-sm font-semibold text-[#111827] dark:text-slate-100">
                {computedPhysicalPage ?? '—'}
              </span>
            </div>

            <div className="p-3 rounded border border-[#E5E7EB] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-950 space-y-0.5">
              <span className="text-[#6B7280] dark:text-slate-400 block">Próxima página não lida</span>
              <span className="font-mono tabular-nums text-sm font-semibold text-[#1E3A8A] dark:text-sky-400">
                {nextUnreadOriginPage
                  ? `p. ${nextUnreadOriginPage}${nextUnreadPhysicalPage ? ` (física ${nextUnreadPhysicalPage})` : ''}`
                  : 'Próximo tópico'}
              </span>
            </div>

            {!closeAsEarlyStop && !isPreparatoryReadingOnly && (
              <>
                <label className="block space-y-1">
                  <span className="font-medium text-[#111827] dark:text-slate-100">Questões resolvidas</span>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={questionsAttempted}
                    onChange={(e) => setQuestionsAttempted(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums text-sm text-[#111827] dark:text-slate-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-[#111827] dark:text-slate-100">Acertos</span>
                  <input
                    type="number"
                    min={0}
                    max={questionsAttempted}
                    value={questionsCorrect}
                    onChange={(e) => setQuestionsCorrect(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums text-sm text-[#111827] dark:text-slate-100"
                  />
                </label>
              </>
            )}

            <label className="block space-y-1 sm:col-span-2">
              <span className="font-medium text-[#111827] dark:text-slate-100">Segurança na execução</span>
              <select
                value={confidence}
                onChange={(e) => setConfidence(e.target.value as ConfidenceLevel)}
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#111827] dark:text-slate-100"
              >
                <option value="seguro">Seguro (agenda Mesma Noite / próxima etapa)</option>
                <option value="inseguro">Inseguro / chute (reforço em D+3)</option>
                <option value="erro">Errei (reforço D+2 + Caderno de Erros)</option>
                <option value="consulta">Com consulta (reforço D+3)</option>
              </select>
            </label>

            <label className="block space-y-1 sm:col-span-2">
              <span className="font-medium text-[#111827] dark:text-slate-100">Marcador de retomada / observação</span>
              <input
                type="text"
                value={resumeNote}
                onChange={(e) => setResumeNote(e.target.value)}
                placeholder="Ex.: Concluí 1.1 Introdução até p. 12; continuar de 1.2 Fontes"
                className="w-full px-3 py-2 rounded border border-[#D1D5DB] dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#111827] dark:text-slate-100"
              />
            </label>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            {closeAsEarlyStop ? (
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleAction(true)}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-[#B45309] text-white text-sm font-medium hover:bg-[#92400E] disabled:opacity-50 whitespace-nowrap"
              >
                <AlertOctagon className="w-4 h-4" />
                Salvar parada parcial (retomar do mesmo ponto)
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleAction(false)}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#172554] disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="w-4 h-4" />
                  {isPreparatoryReadingOnly
                    ? `Registrar leitura até p. ${parsedOrigin ?? '—'}`
                    : 'Registrar sessão concluída'}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleAction(true)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-[#E5E7EB] dark:border-slate-700 bg-[#F1F5F9] dark:bg-slate-800 text-xs font-medium text-[#111827] dark:text-slate-100 hover:bg-[#E2E8F0] dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <AlertOctagon className="w-3.5 h-3.5 text-[#B45309] dark:text-amber-400" />
                  Salvar como parada parcial
                </button>
              </>
            )}
          </div>

          {closeStatus && (
            <div
              className={`p-4 rounded border text-xs leading-relaxed space-y-3 ${
                closeStatus.wasDuplicate
                  ? 'bg-[#FFFBEB] dark:bg-amber-950/60 border-[#FCD34D] dark:border-amber-800 text-[#92400E] dark:text-amber-200'
                  : 'bg-[#F0FDF4] dark:bg-emerald-950/50 border-[#BBF7D0] dark:border-emerald-800 text-[#166534] dark:text-emerald-300'
              }`}
            >
              <div>
                <div className="font-semibold mb-1">
                  {closeStatus.wasDuplicate ? 'Reenvio idempotente bloqueado' : 'Diário atualizado'}
                </div>
                <p>{closeStatus.message}</p>
              </div>
              {!closeStatus.wasDuplicate && (
                <button
                  type="button"
                  onClick={onBackToToday}
                  className="px-3.5 py-2 rounded bg-[#15803D] text-white text-xs font-medium hover:bg-[#166534] whitespace-nowrap"
                >
                  Voltar para Hoje e ver próximo passo
                </button>
              )}
            </div>
          )}

          {state.mode === 'demo' && (
            <p className="text-[11px] text-[#6B7280] dark:text-slate-400">
              Em Modo Demo, as gravações simulam a transação completa sem alterar sua conta Google real.
            </p>
          )}
        </div>
      )}
    </div>
  );
};

