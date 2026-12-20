import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { DiaryAndBackupView } from './components/DiaryAndBackupView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GuidedReviewView } from './components/GuidedReviewView';
import { GuidedSessionView } from './components/GuidedSessionView';
import { ManualStudyModal } from './components/ManualStudyModal';
import { MaterialsCatalogView } from './components/MaterialsCatalogView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingSetup } from './components/OnboardingSetup';
import { PracticeAndEssaysView } from './components/PracticeAndEssaysView';
import { StatisticsView } from './components/StatisticsView';
import { SyllabusMatrixView } from './components/SyllabusMatrixView';
import { TodayAutopilotView } from './components/TodayAutopilotView';
import { TopBar, type AppSection } from './components/TopBar';
import { TOPIC_BY_ID } from './data/canonicalRegistry';
import { FRONT_METADATA } from './data/canonicalRules';
import {
  buildCycleForActiveFronts,
  buildGuidedSessionPlan,
  isCommandAmbiguousForAi,
  parseCommandDeterministic,
} from './engine/autopilot';
import {
  addDoubtEntry,
  addErrorNotebookEntry,
  addEssayRecord,
  addHandbookRecord,
  addPdfHighlight,
  applyDiaryEvent,
  createSimpleEvent,
  createZeroState,
  removePdfHighlight,
  type ImportPreviewSummary,
} from './engine/diaryReducer';
import {
  addDaysSaoPaulo,
  getGuidedReviewQueue,
  getReviewStageLabel,
  getTodaySaoPaulo,
  nowSaoPauloIso,
} from './engine/spacedRepetition';
import { checkApiHealth, requestSessionParse } from './services/apiClient';
import {
  getInitialDriveMappings,
  hydrateCachedVolumeStatuses,
  scanGoogleDriveArquivosFolder,
} from './services/drivePdfService';
import {
  authorizeDriveOnly,
  deleteHighlightDoc,
  getInMemoryDriveToken,
  loadDoubtsCollection,
  loadEssaysCollection,
  loadHandbooksCollection,
  loadHighlightsCollection,
  loadMoreDiaryEventsPage,
  loadUserStudyState,
  saveDiaryEventTransaction,
  saveDoubtDoc,
  saveErrorNotebookDoc,
  saveEssayDoc,
  saveHandbookDoc,
  saveHighlightDoc,
  saveOnboardingTransaction,
  signInWithGoogleAndDrive,
  signOutAccount,
  subscribeAuthState,
  testFirestoreConnection,
  updateActiveFrontsAndCycle,
  updateErrorResolvedDoc,
  updateFrontCursorSettings,
} from './services/firebase';
import {
  clearPersistedSessionDraft,
  loadLocalHighlights,
  loadPersistedSessionDraft,
  loadThemePreference,
  saveLocalHighlights,
  saveThemePreference,
  type AppTheme,
} from './services/sessionStorage';
import type {
  ActiveSessionPlan,
  ConfidenceLevel,
  DiaryEventType,
  DoubtEntry,
  DriveFileMapping,
  ErrorNotebookEntry,
  EssayRecord,
  FrontId,
  GatekeeperResult,
  GeneratedHandbook,
  PdfHighlight,
  ReviewScheduleItem,
  StudyFormat,
  UserStudyState,
} from './types/study';

function MainApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [loadingUserState, setLoadingUserState] = useState(false);

  // Separate real zero state vs isolated Demo state
  const [realState, setRealState] = useState<UserStudyState>(() => createZeroState('real'));
  const [demoState, setDemoState] = useState<UserStudyState>(() => ({
    ...createZeroState('demo'),
    highlights: loadLocalHighlights('demo', null),
  }));
  const [mode, setMode] = useState<'real' | 'demo'>('real');
  const [theme, setTheme] = useState<AppTheme>(() => loadThemePreference());

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    saveThemePreference(theme);
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const activeState = mode === 'demo' ? demoState : realState;

  const setActiveState = useCallback(
    (updater: (prev: UserStudyState) => UserStudyState) => {
      if (mode === 'demo') {
        setDemoState(updater);
      } else {
        setRealState(updater);
      }
    },
    [mode],
  );

  const [section, setSection] = useState<AppSection>('hoje');
  const [activePlan, setActivePlan] = useState<ActiveSessionPlan | null>(null);
  const [activeGatekeeper, setActiveGatekeeper] = useState<GatekeeperResult | null>(null);
  const [restoredSessionNotice, setRestoredSessionNotice] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);

  // Google Drive integration state
  const [driveMappings, setDriveMappings] = useState<DriveFileMapping[]>(() =>
    getInitialDriveMappings(),
  );
  const [driveFolderNote, setDriveFolderNote] = useState(
    'Conecte sua conta Google para ler automaticamente os PDFs 06 e 08–19 na pasta Google Ai Studio/Arquivos.',
  );
  const [hasDriveToken, setHasDriveToken] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  // Lazy-loading & pagination controls for Firestore quota efficiency
  const [diaryCursor, setDiaryCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreDiaryEvents, setHasMoreDiaryEvents] = useState(false);
  const [loadingMoreDiary, setLoadingMoreDiary] = useState(false);
  const [handbooksLoaded, setHandbooksLoaded] = useState(false);
  const [essaysLoaded, setEssaysLoaded] = useState(false);
  const [doubtsLoaded, setDoubtsLoaded] = useState(false);

  const refreshDriveScan = useCallback(async (explicitToken?: string | null) => {
    const token = explicitToken ?? getInMemoryDriveToken();
    if (!token) return;
    setHasDriveToken(true);
    try {
      const scan = await scanGoogleDriveArquivosFolder(token);
      setDriveMappings(scan.mappings);
      setDriveFolderNote(scan.folderNote);
    } catch (err) {
      setDriveFolderNote(
        err instanceof Error
          ? err.message
          : 'Erro ao listar arquivos no Google Drive.',
      );
    }
  }, []);

  useEffect(() => {
    void testFirestoreConnection();
    void checkApiHealth()
      .then((h) => setGeminiConfigured(h.geminiConfigured))
      .catch(() => setGeminiConfigured(false));

    void hydrateCachedVolumeStatuses(getInitialDriveMappings())
      .then((hydrated) => {
        setDriveMappings((prev) =>
          prev.map((m) => {
            if (m.status === 'conectado') return m;
            const cached = hydrated.find((h) => h.volumeCode === m.volumeCode);
            return cached?.status === 'conectado' ? cached : m;
          }),
        );
      })
      .catch(() => {
        // CacheStorage unavailable in private iframe
      });

    const unsub = subscribeAuthState(async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setHandbooksLoaded(false);
      setEssaysLoaded(false);
      setDoubtsLoaded(false);
      setDiaryCursor(null);
      setHasMoreDiaryEvents(false);

      if (nextUser) {
        setMode('real');
        setLoadingUserState(true);
        try {
          const [loaded, remoteHighlights] = await Promise.all([
            loadUserStudyState(nextUser),
            loadHighlightsCollection(nextUser).catch(() => [] as PdfHighlight[]),
          ]);
          const localHighlights = loadLocalHighlights('real', nextUser.uid);
          const seenH = new Set(remoteHighlights.map((h) => h.id));
          const mergedHighlights = [
            ...remoteHighlights,
            ...localHighlights.filter((h) => !seenH.has(h.id)),
          ];
          setRealState({
            ...loaded.state,
            highlights: mergedHighlights,
          });
          setDiaryCursor(loaded.diaryCursor);
          setHasMoreDiaryEvents(loaded.hasMoreDiaryEvents);
          if (loaded.state.onboardingCompleted) {
            const savedDraft = loadPersistedSessionDraft('real', nextUser.uid);
            if (savedDraft && (savedDraft.plan || savedDraft.gatekeeper)) {
              setActivePlan(savedDraft.plan);
              setActiveGatekeeper(savedDraft.gatekeeper);
              setRestoredSessionNotice(true);
              setSection('sessao');
            }
          }
          const token = getInMemoryDriveToken();
          if (token) {
            await refreshDriveScan(token);
          }
        } catch (err) {
          setBannerMessage(
            err instanceof Error
              ? err.message
              : 'Não foi possível carregar o perfil no Firestore.',
          );
        } finally {
          setLoadingUserState(false);
        }
      } else {
        setHasDriveToken(false);
        setRealState({
          ...createZeroState('real'),
          highlights: loadLocalHighlights('real', null),
        });
        setRestoredSessionNotice(false);
      }
    });
    return unsub;
  }, [refreshDriveScan]);

  const handleSignIn = async () => {
    setAuthLoading(true);
    setBannerMessage(null);
    try {
      const { driveAccessToken } = await signInWithGoogleAndDrive();
      setMode('real');
      if (driveAccessToken) {
        await refreshDriveScan(driveAccessToken);
      }
    } catch (err) {
      setBannerMessage(
        err instanceof Error
          ? err.message
          : 'Falha ao autenticar com o Google.',
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAuthorizeDrive = async () => {
    setBannerMessage(null);
    try {
      const token = await authorizeDriveOnly();
      if (token) {
        await refreshDriveScan(token);
      }
    } catch (err) {
      setBannerMessage(
        err instanceof Error
          ? err.message
          : 'Autorização do Google Drive cancelada ou indisponível.',
      );
    }
  };

  const handleSignOut = async () => {
    clearPersistedSessionDraft('real', user?.uid ?? null);
    await signOutAccount();
    setHasDriveToken(false);
    setDriveMappings(getInitialDriveMappings());
    setActivePlan(null);
    setActiveGatekeeper(null);
    setRestoredSessionNotice(false);
    setSection('hoje');
  };

  const handleToggleDemo = () => {
    if (user) return;
    clearPersistedSessionDraft(mode, null);
    setActivePlan(null);
    setActiveGatekeeper(null);
    setRestoredSessionNotice(false);
    setSection('hoje');
    setMode((m) => (m === 'demo' ? 'real' : 'demo'));
  };

  const handleCancelSession = () => {
    clearPersistedSessionDraft(mode, user?.uid ?? null);
    setActivePlan(null);
    setActiveGatekeeper(null);
    setRestoredSessionNotice(false);
    setSection('hoje');
  };

  const handleCompleteOnboarding = async (config: {
    activeFronts: FrontId[];
    weeklyHoursTarget: number;
    formats: Record<FrontId, StudyFormat>;
  }) => {
    const nextCursors = { ...activeState.frontCursors };
    for (const fid of Object.keys(nextCursors) as FrontId[]) {
      nextCursors[fid] = {
        ...nextCursors[fid],
        preferredFormat: config.formats[fid] ?? nextCursors[fid].preferredFormat,
      };
    }

    const updated: UserStudyState = {
      ...activeState,
      onboardingCompleted: true,
      weeklyHoursTarget: config.weeklyHoursTarget,
      activeFronts: config.activeFronts,
      cycleOrder: buildCycleForActiveFronts(config.activeFronts),
      frontCursors: nextCursors,
    };

    setActiveState(() => updated);
    if (mode === 'real' && user) {
      await saveOnboardingTransaction(user, updated);
    }
  };

  const handleStartCommand = async (
    command: string,
    overrideFrontId?: FrontId,
  ) => {
    setBannerMessage(null);
    const parsed = parseCommandDeterministic(command, activeState.activeFronts);

    // Hybrid AI routing: use Gemini ONLY when the typed phrase is genuinely ambiguous
    if (
      geminiConfigured &&
      !overrideFrontId &&
      isCommandAmbiguousForAi(command, parsed)
    ) {
      try {
        const aiParsed = await requestSessionParse(command, activeState.activeFronts);
        if (aiParsed.minutes >= 5) parsed.minutes = aiParsed.minutes;
        if (aiParsed.requestedTarget) parsed.requestedTarget = aiParsed.requestedTarget;
        if (
          aiParsed.requestedFrontId &&
          activeState.activeFronts.includes(aiParsed.requestedFrontId as FrontId)
        ) {
          parsed.requestedFrontId = aiParsed.requestedFrontId as FrontId;
        }
      } catch {
        // Fallback smoothly to deterministic command parser
      }
    }

    const result = buildGuidedSessionPlan(activeState, {
      command,
      minutes: parsed.minutes,
      requestedFrontId: overrideFrontId ?? parsed.requestedFrontId,
      requestedTarget: parsed.requestedTarget,
    });

    setActiveGatekeeper(result.gatekeeper);
    setActivePlan(result.plan);
    setRestoredSessionNotice(false);
    setSection('sessao');
  };

  const commitEventWithSync = async (
    event: ReturnType<typeof createSimpleEvent>,
  ): Promise<{ nextState: UserStudyState; wasDuplicate: boolean }> => {
    const { nextState, wasDuplicate } = applyDiaryEvent(activeState, {
      ...event,
      syncStatus: mode === 'demo' ? 'demo_local' : user ? 'sincronizado' : 'pendente_envio',
    });

    if (wasDuplicate) {
      return { nextState: activeState, wasDuplicate: true };
    }

    let finalState = nextState;
    if (mode === 'real' && user) {
      try {
        const txRes = await saveDiaryEventTransaction(user, event, nextState);
        if (txRes.wasDuplicate) {
          return { nextState: activeState, wasDuplicate: true };
        }
      } catch (err) {
        // Keep safely in pendingEvents for retry without data loss
        finalState = {
          ...nextState,
          pendingEvents: [
            ...nextState.pendingEvents,
            { ...event, syncStatus: 'pendente_envio' },
          ],
        };
        setBannerMessage(
          err instanceof Error
            ? err.message
            : 'Evento salvo localmente na fila de reenvio.',
        );
      }
    } else if (mode === 'real' && !user) {
      finalState = {
        ...nextState,
        pendingEvents: [
          ...nextState.pendingEvents,
          { ...event, syncStatus: 'pendente_envio' },
        ],
      };
    }

    setActiveState(() => finalState);
    return { nextState: finalState, wasDuplicate: false };
  };

  const handleSubmitSessionClose = async (input: {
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
  }) => {
    if (!activePlan) {
      return { wasDuplicate: false, nextSummary: '' };
    }

    const event = createSimpleEvent({
      idempotencyKey: input.idempotencyKey,
      type: 'sessao',
      occurredAt: nowSaoPauloIso(),
      origin: 'sessao_guiada',
      frontId: activePlan.frontId,
      topicIds: [activePlan.topic.id],
      materialCode: activePlan.materialCode ?? undefined,
      originPage: input.originPage,
      physicalPage: input.physicalPage,
      partial: input.partial,
      resumeMarker: input.partial ? input.resumeNote : undefined,
      netMinutes: input.netMinutes,
      confidence: input.confidence,
      correctCount: input.questionsCorrect,
      totalAttempted: input.questionsAttempted,
      summary: input.summary,
      payload: {
        nextOriginPage: input.nextOriginPage ?? null,
        nextPhysicalPage: input.nextPhysicalPage ?? null,
        completedReadingMilestone: Boolean(input.completedReadingMilestone),
      },
    });

    const { nextState, wasDuplicate } = await commitEventWithSync(event);
    if (wasDuplicate) {
      return { wasDuplicate: true, nextSummary: '' };
    }

    clearPersistedSessionDraft(mode, user?.uid ?? null);
    setRestoredSessionNotice(false);

    const updatedCursor = nextState.frontCursors[activePlan.frontId];
    const nextSummary = input.partial
      ? `Próxima retomada salva em ${updatedCursor.currentTopicId}${updatedCursor.resumeOriginPage ? ` (p. ${updatedCursor.resumeOriginPage})` : ''}.`
      : `Próximo trecho da frente: ${updatedCursor.currentTopicId}${updatedCursor.resumeOriginPage ? ` (p. ${updatedCursor.resumeOriginPage})` : ''}. Revisão "Mesma noite" agendada.`;

    return { wasDuplicate: false, nextSummary };
  };

  const handlePassGateVerification = async (
    gatekeeper: GatekeeperResult,
    userAnswer: string,
  ) => {
    const firstMissing = gatekeeper.missingTopicIds[0];
    const topic = firstMissing ? TOPIC_BY_ID[firstMissing] : undefined;
    const key = `ver_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const event = createSimpleEvent({
      idempotencyKey: key,
      type: 'verificacao',
      occurredAt: nowSaoPauloIso(),
      origin: 'sessao_guiada',
      frontId: topic?.primaryFrontId,
      topicIds: gatekeeper.missingTopicIds,
      netMinutes: 10,
      confidence: 'seguro',
      summary: `Nivelamento de base aprovado para ${gatekeeper.missingTopicIds.join(', ')}: ${userAnswer.slice(0, 120)}`,
    });

    const { nextState } = await commitEventWithSync(event);

    // Immediately re-run the requested target against the updated state
    const retry = buildGuidedSessionPlan(nextState, {
      command: gatekeeper.requestedTarget,
      minutes: 45,
      requestedTarget: gatekeeper.requestedTarget,
    });
    setActiveGatekeeper(retry.gatekeeper);
    setActivePlan(retry.plan);
  };

  const handleStudyRemediationFirst = (gatekeeper: GatekeeperResult) => {
    const firstMissing = gatekeeper.missingTopicIds[0];
    const topic = firstMissing ? TOPIC_BY_ID[firstMissing] : undefined;
    const frontId = topic?.primaryFrontId ?? 'direito_trabalho';

    // Set cursor to remediation topic and launch session cleanly
    const updatedState: UserStudyState = {
      ...activeState,
      frontCursors: {
        ...activeState.frontCursors,
        [frontId]: {
          ...activeState.frontCursors[frontId],
          currentTopicId: firstMissing ?? activeState.frontCursors[frontId].currentTopicId,
        },
      },
    };
    setActiveState(() => updatedState);

    const res = buildGuidedSessionPlan(updatedState, {
      command: `Estudar base ${firstMissing ?? ''}`,
      minutes: 35,
      requestedFrontId: frontId,
      bypassGate: true,
    });
    setActiveGatekeeper(res.gatekeeper);
    setActivePlan(res.plan);
  };

  const handleRecordReview = async (input: {
    item: ReviewScheduleItem;
    confidence: ConfidenceLevel;
    correct: boolean;
    note: string;
  }) => {
    const key = `rev_${input.item.topicId.replace(/\./g, '_')}_${Date.now()}`;
    const topic = TOPIC_BY_ID[input.item.topicId];
    const event = createSimpleEvent({
      idempotencyKey: key,
      type: 'revisao',
      occurredAt: nowSaoPauloIso(),
      origin: 'revisao_guiada',
      frontId: topic?.primaryFrontId,
      topicIds: [input.item.topicId],
      netMinutes: 10,
      confidence: input.confidence,
      correctCount: input.correct ? 1 : 0,
      totalAttempted: 1,
      summary: `Revisão ${getReviewStageLabel(input.item.stage)} de ${input.item.topicId} (${input.confidence})${input.note ? `: ${input.note}` : ''}`,
    });

    const { nextState } = await commitEventWithSync(event);

    // If error, also register automatically in Error Notebook
    if (!input.correct || input.confidence === 'erro') {
      const today = getTodaySaoPaulo();
      const errEntry: ErrorNotebookEntry = {
        id: `err_${Date.now()}`,
        topicId: input.item.topicId,
        questionId: 'Revisão guiada',
        sourceRef: topic?.localizacao ?? input.item.topicId,
        cause: 'lacuna_base',
        summary: input.note || `Erro durante revisão (${getReviewStageLabel(input.item.stage)}) de ${input.item.topicId}.`,
        decisiveRule: 'Refazer questões variadas antes da próxima etapa.',
        resolved: false,
        createdAt: nowSaoPauloIso(),
        nextReviewDate: addDaysSaoPaulo(today, 2),
      };
      setActiveState((s) => addErrorNotebookEntry(s, errEntry));
      if (mode === 'real' && user) {
        await saveErrorNotebookDoc(user, errEntry);
      }
    }

    const updatedItem = nextState.reviewQueue[input.item.topicId];
    return {
      nextDueDate: updatedItem?.dueDate ?? getTodaySaoPaulo(),
      stageLabel: updatedItem ? getReviewStageLabel(updatedItem.stage) : 'D+2',
      needsVariedPractice: !input.correct || input.confidence !== 'seguro',
    };
  };

  const handleToggleFrontActive = async (frontId: FrontId) => {
    const exists = activeState.activeFronts.includes(frontId);
    let nextActive = [...activeState.activeFronts];
    if (exists) {
      if (nextActive.length <= 1) return;
      nextActive = nextActive.filter((f) => f !== frontId);
    } else {
      if (nextActive.length >= 8) return;
      nextActive.push(frontId);
    }
    const nextCycle = buildCycleForActiveFronts(nextActive);
    const updated: UserStudyState = {
      ...activeState,
      activeFronts: nextActive,
      cycleOrder: nextCycle,
    };
    setActiveState(() => updated);
    if (mode === 'real' && user) {
      await updateActiveFrontsAndCycle(user, nextActive, nextCycle);
    }
  };

  const handleToggleFrontPaused = async (frontId: FrontId) => {
    const cur = activeState.frontCursors[frontId];
    const nextPaused = !cur.paused;
    const updated: UserStudyState = {
      ...activeState,
      frontCursors: {
        ...activeState.frontCursors,
        [frontId]: { ...cur, paused: nextPaused },
      },
    };
    setActiveState(() => updated);
    if (mode === 'real' && user) {
      await updateFrontCursorSettings(user, frontId, { paused: nextPaused });
    }
  };

  const handleChangeFrontFormat = async (frontId: FrontId, format: StudyFormat) => {
    const cur = activeState.frontCursors[frontId];
    if (cur.preferredFormat === format) return;
    const updated: UserStudyState = {
      ...activeState,
      frontCursors: {
        ...activeState.frontCursors,
        [frontId]: { ...cur, preferredFormat: format },
      },
    };
    setActiveState(() => updated);
    if (mode === 'real' && user) {
      await updateFrontCursorSettings(user, frontId, { preferredFormat: format });
    }
  };

  const handleLaunchTopicSession = (topicId: string, frontId: FrontId) => {
    const tempState: UserStudyState = {
      ...activeState,
      frontCursors: {
        ...activeState.frontCursors,
        [frontId]: {
          ...activeState.frontCursors[frontId],
          currentTopicId: topicId,
        },
      },
    };
    const res = buildGuidedSessionPlan(tempState, {
      command: `Estudar ${topicId} em ${FRONT_METADATA[frontId].label}`,
      minutes: 45,
      requestedFrontId: frontId,
      requestedTarget: topicId,
    });
    if (res.gatekeeper.allowed) {
      setActiveState(() => tempState);
    }
    setActiveGatekeeper(res.gatekeeper);
    setActivePlan(res.plan);
    setRestoredSessionNotice(false);
    setSection('sessao');
  };

  const handleSaveErrorEntry = async (entry: ErrorNotebookEntry) => {
    setActiveState((s) => addErrorNotebookEntry(s, entry));
    if (mode === 'real' && user) {
      await saveErrorNotebookDoc(user, entry);
    }
  };

  const handleToggleErrorResolved = async (entry: ErrorNotebookEntry) => {
    const toggled: ErrorNotebookEntry = { ...entry, resolved: !entry.resolved };
    setActiveState((s) => ({
      ...s,
      errorNotebook: s.errorNotebook.map((e) => (e.id === entry.id ? toggled : e)),
    }));
    if (mode === 'real' && user) {
      await updateErrorResolvedDoc(user, entry.id, toggled.resolved);
    }
  };

  const handleSaveDoubt = async (doubt: DoubtEntry) => {
    setActiveState((s) => addDoubtEntry(s, doubt));
    if (mode === 'real' && user) {
      await saveDoubtDoc(user, doubt);
    }
  };

  const ensureHandbooksLoaded = useCallback(async () => {
    if (mode !== 'real' || !user || handbooksLoaded) return;
    setHandbooksLoaded(true);
    try {
      const list = await loadHandbooksCollection(user);
      setRealState((prev) => {
        const seen = new Set(prev.handbooks.map((h) => h.id));
        const merged = [...prev.handbooks, ...list.filter((h) => !seen.has(h.id))];
        return { ...prev, handbooks: merged };
      });
    } catch (err) {
      setHandbooksLoaded(false);
      setBannerMessage(
        err instanceof Error ? err.message : 'Erro ao carregar apostilas salvas.',
      );
    }
  }, [mode, user, handbooksLoaded]);

  const ensureEssaysLoaded = useCallback(async () => {
    if (mode !== 'real' || !user || essaysLoaded) return;
    setEssaysLoaded(true);
    try {
      const list = await loadEssaysCollection(user);
      setRealState((prev) => {
        const seen = new Set(prev.essays.map((e) => e.id));
        const merged = [...prev.essays, ...list.filter((e) => !seen.has(e.id))];
        return { ...prev, essays: merged };
      });
    } catch (err) {
      setEssaysLoaded(false);
      setBannerMessage(
        err instanceof Error ? err.message : 'Erro ao carregar histórico de redações.',
      );
    }
  }, [mode, user, essaysLoaded]);

  const ensureDoubtsLoaded = useCallback(async () => {
    if (mode !== 'real' || !user || doubtsLoaded) return;
    setDoubtsLoaded(true);
    try {
      const list = await loadDoubtsCollection(user);
      setRealState((prev) => {
        const seen = new Set(prev.doubts.map((d) => d.id));
        const merged = [...prev.doubts, ...list.filter((d) => !seen.has(d.id))];
        return { ...prev, doubts: merged };
      });
    } catch (err) {
      setDoubtsLoaded(false);
      setBannerMessage(
        err instanceof Error ? err.message : 'Erro ao carregar dúvidas salvas.',
      );
    }
  }, [mode, user, doubtsLoaded]);

  const handleLoadMoreDiaryEvents = useCallback(async () => {
    if (mode !== 'real' || !user || !diaryCursor || !hasMoreDiaryEvents || loadingMoreDiary) {
      return;
    }
    setLoadingMoreDiary(true);
    try {
      const page = await loadMoreDiaryEventsPage(user, diaryCursor, 50);
      setDiaryCursor(page.nextCursor);
      setHasMoreDiaryEvents(page.hasMore);
      setRealState((prev) => {
        const existingKeys = new Set(prev.processedIdempotencyKeys);
        const fresh = page.events.filter((ev) => !existingKeys.has(ev.idempotencyKey));
        return {
          ...prev,
          diaryEvents: [...prev.diaryEvents, ...fresh],
          processedIdempotencyKeys: [
            ...prev.processedIdempotencyKeys,
            ...fresh.map((f) => f.idempotencyKey),
          ],
        };
      });
    } catch (err) {
      setBannerMessage(
        err instanceof Error ? err.message : 'Erro ao carregar eventos anteriores do Diário.',
      );
    } finally {
      setLoadingMoreDiary(false);
    }
  }, [mode, user, diaryCursor, hasMoreDiaryEvents, loadingMoreDiary]);

  const ensureAllDiaryEventsLoaded = useCallback(async (): Promise<UserStudyState> => {
    if (mode !== 'real' || !user || !hasMoreDiaryEvents || !diaryCursor) {
      return activeState;
    }
    setLoadingMoreDiary(true);
    try {
      let cursor: QueryDocumentSnapshot<DocumentData> | null = diaryCursor;
      let more: boolean = hasMoreDiaryEvents;
      const collected: UserStudyState['diaryEvents'] = [];

      while (more && cursor) {
        const page = await loadMoreDiaryEventsPage(user, cursor, 100);
        collected.push(...page.events);
        cursor = page.nextCursor;
        more = page.hasMore;
      }

      setDiaryCursor(cursor);
      setHasMoreDiaryEvents(false);

      const existingKeys = new Set(activeState.processedIdempotencyKeys);
      const fresh = collected.filter((ev) => !existingKeys.has(ev.idempotencyKey));
      const mergedSnapshot: UserStudyState = {
        ...activeState,
        diaryEvents: [...activeState.diaryEvents, ...fresh],
        processedIdempotencyKeys: [
          ...activeState.processedIdempotencyKeys,
          ...fresh.map((f) => f.idempotencyKey),
        ],
      };
      setRealState(mergedSnapshot);
      return mergedSnapshot;
    } finally {
      setLoadingMoreDiary(false);
    }
  }, [mode, user, hasMoreDiaryEvents, diaryCursor, activeState]);

  const handleSaveEssay = async (essay: EssayRecord) => {
    setActiveState((s) => addEssayRecord(s, essay));
    if (mode === 'real' && user) {
      await saveEssayDoc(user, essay);
    }
    const ev = createSimpleEvent({
      idempotencyKey: `red_${essay.id}`,
      type: 'redacao',
      occurredAt: nowSaoPauloIso(),
      origin: 'redacao',
      frontId: 'redacao',
      topicIds: ['M132.02'],
      netMinutes: essay.durationMinutes,
      summary: `Redação v${essay.version} ("${essay.userTitle}") · ${essay.totalScore}/50 pts (estimativa app)`,
    });
    await commitEventWithSync(ev);
  };

  const handleSaveHandbook = async (handbook: GeneratedHandbook) => {
    setActiveState((s) => addHandbookRecord(s, handbook));
    if (mode === 'real' && user) {
      await saveHandbookDoc(user, handbook);
    }
  };

  const handleSaveHighlight = async (highlight: PdfHighlight) => {
    setActiveState((s) => {
      const next = addPdfHighlight(s, highlight);
      saveLocalHighlights(mode, user?.uid ?? null, next.highlights);
      return next;
    });
    if (mode === 'real' && user) {
      try {
        await saveHighlightDoc(user, highlight);
      } catch (err) {
        setBannerMessage(
          err instanceof Error
            ? `Grifo salvo localmente; erro na nuvem: ${err.message}`
            : 'Grifo salvo localmente neste navegador.',
        );
      }
    }
  };

  const handleDeleteHighlight = async (highlightId: string) => {
    setActiveState((s) => {
      const next = removePdfHighlight(s, highlightId);
      saveLocalHighlights(mode, user?.uid ?? null, next.highlights);
      return next;
    });
    if (mode === 'real' && user) {
      try {
        await deleteHighlightDoc(user, highlightId);
      } catch {
        // Keep local deletion smooth
      }
    }
  };

  const handleRecordPracticeBatch = async (input: {
    topicId: string;
    total: number;
    correct: number;
    note: string;
  }) => {
    const topic = TOPIC_BY_ID[input.topicId];
    const key = `prac_${input.topicId.replace(/\./g, '_')}_${Date.now()}`;
    const ev = createSimpleEvent({
      idempotencyKey: key,
      type: 'tentativa',
      occurredAt: nowSaoPauloIso(),
      origin: 'usuario',
      frontId: topic?.primaryFrontId,
      topicIds: [input.topicId],
      correctCount: input.correct,
      totalAttempted: input.total,
      confidence: input.correct / Math.max(1, input.total) >= 0.7 ? 'seguro' : 'inseguro',
      summary: `${input.note}: ${input.correct}/${input.total} acertos`,
    });
    await commitEventWithSync(ev);
  };

  const handleSubmitManualStudy = async (input: {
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
  }) => {
    const occurredAt =
      input.dateStr === getTodaySaoPaulo()
        ? nowSaoPauloIso()
        : `${input.dateStr}T15:00:00.000Z`;
    const key = `man_${input.type}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const ev = createSimpleEvent({
      idempotencyKey: key,
      type: input.type,
      occurredAt,
      origin: 'usuario',
      frontId: input.frontId,
      topicIds: input.topicId ? [input.topicId] : [],
      netMinutes: input.netMinutes,
      confidence: input.confidence,
      correctCount: input.questionsCorrect,
      totalAttempted: input.questionsAttempted,
      summary: input.summary,
      payload: {
        manualAvulso: true,
        markTheoryStudied: input.markTheoryStudied,
      },
    });
    await commitEventWithSync(ev);
  };

  const handleImportConfirm = async (preview: ImportPreviewSummary) => {
    let working = activeState;
    for (const ev of preview.newEvents) {
      const { nextState } = applyDiaryEvent(working, ev);
      working = nextState;
      if (mode === 'real' && user) {
        await saveDiaryEventTransaction(user, ev, nextState);
      }
    }
    setActiveState(() => working);
  };

  const handleRetryPendingSync = async () => {
    if (mode !== 'real' || !user || activeState.pendingEvents.length === 0) return;
    const remaining: typeof activeState.pendingEvents = [];
    for (const ev of activeState.pendingEvents) {
      try {
        await saveDiaryEventTransaction(user, ev, activeState);
      } catch {
        remaining.push(ev);
      }
    }
    setActiveState((s) => ({ ...s, pendingEvents: remaining }));
  };

  const handleLocalPdfLoaded = (volumeCode: string) => {
    setDriveMappings((prev) =>
      prev.map((m) =>
        m.volumeCode === volumeCode
          ? {
              ...m,
              driveFileName: `${m.expectedFileName} (local)`,
              status: 'conectado',
            }
          : m,
      ),
    );
  };

  const driveConnectedCount = driveMappings.filter(
    (m) => m.status === 'conectado',
  ).length;
  const dueReviewsCount = getGuidedReviewQueue(activeState).allDue.length;

  const initialFormats = Object.fromEntries(
    Object.entries(activeState.frontCursors).map(([k, v]) => [k, v.preferredFormat]),
  ) as Record<FrontId, StudyFormat>;

  return (
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0B1120] text-[#111827] dark:text-slate-100 flex flex-col pb-16 lg:pb-0 transition-colors">
      <TopBar
        activeSection={section}
        onNavigate={setSection}
        user={user}
        mode={mode}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        driveConnectedCount={driveConnectedCount}
        dueReviewsCount={dueReviewsCount}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onToggleDemo={handleToggleDemo}
        authLoading={authLoading}
      />

      <OfflineIndicator />

      {bannerMessage && (
        <div className="bg-[#FFFBEB] dark:bg-amber-950/60 border-b border-[#FCD34D] dark:border-amber-800 px-4 py-2 text-xs text-[#92400E] dark:text-amber-200 text-center">
          <span>{bannerMessage}</span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="ml-3 underline font-medium"
          >
            Dispensar
          </button>
        </div>
      )}

      <main className="flex-1">
        {!authReady || loadingUserState ? (
          <div className="max-w-3xl mx-auto px-6 py-20 text-center text-sm text-[#4B5563] dark:text-slate-400">
            Preparando sua base do Edital TRT-MG 2022...
          </div>
        ) : !activeState.onboardingCompleted ? (
          <OnboardingSetup
            initialFronts={activeState.activeFronts}
            initialHours={activeState.weeklyHoursTarget}
            initialFormats={initialFormats}
            mode={mode}
            onComplete={handleCompleteOnboarding}
          />
        ) : section === 'hoje' ? (
          <TodayAutopilotView
            state={activeState}
            hasDriveToken={hasDriveToken}
            driveConnectedCount={driveConnectedCount}
            geminiConfigured={geminiConfigured}
            onStartCommand={handleStartCommand}
            onNavigate={setSection}
            onAuthorizeDrive={handleAuthorizeDrive}
            onOpenManualStudy={() => setManualModalOpen(true)}
          />
        ) : section === 'sessao' ? (
          <GuidedSessionView
            state={activeState}
            storageUid={user?.uid ?? null}
            restoredNotice={restoredSessionNotice}
            plan={activePlan}
            gatekeeper={activeGatekeeper}
            driveMappings={driveMappings}
            hasDriveToken={hasDriveToken}
            onAuthorizeDrive={handleAuthorizeDrive}
            onLocalPdfLoaded={handleLocalPdfLoaded}
            onRecordReview={handleRecordReview}
            onSubmitSessionClose={handleSubmitSessionClose}
            onPassGateVerification={handlePassGateVerification}
            onStudyRemediationFirst={handleStudyRemediationFirst}
            onSaveHandbook={handleSaveHandbook}
            onSaveHighlight={handleSaveHighlight}
            onDeleteHighlight={handleDeleteHighlight}
            onRecordPracticeBatch={handleRecordPracticeBatch}
            onSaveErrorEntry={handleSaveErrorEntry}
            onEnsureHandbooksLoaded={ensureHandbooksLoaded}
            onCancelSession={handleCancelSession}
            onBackToToday={() => setSection('hoje')}
          />
        ) : section === 'revisoes' ? (
          <GuidedReviewView
            state={activeState}
            driveMappings={driveMappings}
            onRecordReview={handleRecordReview}
            onSaveHandbook={handleSaveHandbook}
            onEnsureHandbooksLoaded={ensureHandbooksLoaded}
          />
        ) : section === 'estatisticas' ? (
          <StatisticsView
            state={activeState}
            driveMappings={driveMappings}
            hasMoreEvents={hasMoreDiaryEvents}
            loadingMoreEvents={loadingMoreDiary}
            onEnsureAllEventsLoaded={ensureAllDiaryEventsLoaded}
            onLaunchTopicSession={handleLaunchTopicSession}
            onRecordPracticeBatch={handleRecordPracticeBatch}
            onSaveErrorEntry={handleSaveErrorEntry}
            onOpenManualStudy={() => setManualModalOpen(true)}
            onNavigate={setSection}
          />
        ) : section === 'edital' ? (
          <SyllabusMatrixView
            state={activeState}
            onToggleFrontActive={handleToggleFrontActive}
            onToggleFrontPaused={handleToggleFrontPaused}
            onChangeFrontFormat={handleChangeFrontFormat}
            onLaunchTopicSession={handleLaunchTopicSession}
          />
        ) : section === 'materiais' ? (
          <MaterialsCatalogView
            state={activeState}
            driveMappings={driveMappings}
            hasDriveToken={hasDriveToken}
            driveFolderNote={driveFolderNote}
            onAuthorizeDrive={handleAuthorizeDrive}
            onLocalPdfLoaded={handleLocalPdfLoaded}
            onSaveHandbook={handleSaveHandbook}
            onSaveHighlight={handleSaveHighlight}
            onDeleteHighlight={handleDeleteHighlight}
            onEnsureHandbooksLoaded={ensureHandbooksLoaded}
          />
        ) : section === 'pratica' ? (
          <PracticeAndEssaysView
            state={activeState}
            driveMappings={driveMappings}
            hasDriveToken={hasDriveToken}
            onAuthorizeDrive={handleAuthorizeDrive}
            onLocalPdfLoaded={handleLocalPdfLoaded}
            onSaveErrorEntry={handleSaveErrorEntry}
            onToggleErrorResolved={handleToggleErrorResolved}
            onSaveDoubt={handleSaveDoubt}
            onSaveEssay={handleSaveEssay}
            onSaveHighlight={handleSaveHighlight}
            onDeleteHighlight={handleDeleteHighlight}
            onRecordPracticeBatch={handleRecordPracticeBatch}
            onEnsureDoubtsLoaded={ensureDoubtsLoaded}
            onEnsureEssaysLoaded={ensureEssaysLoaded}
          />
        ) : (
          <DiaryAndBackupView
            state={activeState}
            hasMoreEvents={hasMoreDiaryEvents}
            loadingMoreEvents={loadingMoreDiary}
            onLoadMoreEvents={handleLoadMoreDiaryEvents}
            onEnsureAllEventsLoaded={ensureAllDiaryEventsLoaded}
            onImportConfirm={handleImportConfirm}
            onRetryPendingSync={handleRetryPendingSync}
            onOpenManualStudy={() => setManualModalOpen(true)}
          />
        )}
      </main>

      <ManualStudyModal
        isOpen={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        onSubmit={handleSubmitManualStudy}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
