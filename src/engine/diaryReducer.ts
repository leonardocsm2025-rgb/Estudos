import {
  CANONICAL_TOPICS,
  MATERIAL_BY_CODE,
  TOPIC_BY_ID,
  TOPICS_BY_FRONT_ORDERED,
  calculatePhysicalPage,
} from '../data/canonicalRegistry';
import {
  ALL_FRONT_IDS,
  DEFAULT_FIVE_FRONTS,
  FRONT_METADATA,
  HISTORICAL_PRESERVED_RECORDS,
} from '../data/canonicalRules';
import type {
  DiaryEvent,
  DoubtEntry,
  ErrorNotebookEntry,
  EssayRecord,
  FrontCursor,
  FrontId,
  GeneratedHandbook,
  PdfHighlight,
  TopicProgress,
  UserStudyState,
} from '../types/study';
import {
  buildCycleForActiveFronts,
  getTheoryEndOriginPage,
  resolveMaterialCodeForTopic,
} from './autopilot';
import {
  applyReviewOutcome,
  computeTopicRetained,
  getTodaySaoPaulo,
  nowSaoPauloIso,
  scheduleInitialReview,
} from './spacedRepetition';

export const SCHEMA_VERSION = '4.0.0';

export function createInitialFrontCursor(frontId: FrontId): FrontCursor {
  const firstRow = TOPICS_BY_FRONT_ORDERED[frontId]?.[0];
  const meta = FRONT_METADATA[frontId];
  return {
    frontId,
    groupIndex: 0,
    topicIndexInGroup: 0,
    currentTopicId: firstRow?.id ?? 'M067.01',
    preferredFormat: frontId === 'direito_constitucional' ? 'video' : 'pdf',
    paused: false,
    lastMaterialCode: meta.entryMaterialCode,
    resumeOriginPage: null,
    resumePhysicalPage: null,
    resumeVideoCode: null,
    resumeVideoMinute: null,
    resumeNote: null,
  };
}

export function createZeroState(mode: 'real' | 'demo' = 'real'): UserStudyState {
  const frontCursors = {} as Record<FrontId, FrontCursor>;
  for (const fid of ALL_FRONT_IDS) {
    frontCursors[fid] = createInitialFrontCursor(fid);
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    stateRevision: 0,
    lastEventId: null,
    mode,
    onboardingCompleted: false,
    weeklyHoursTarget: 10,
    activeFronts: [...DEFAULT_FIVE_FRONTS],
    cycleOrder: buildCycleForActiveFronts(DEFAULT_FIVE_FRONTS),
    cycleTurnIndex: 0,
    totalSessionsCount: 0,
    totalNetMinutes: 0,
    frontCursors,
    topicProgress: {},
    reviewQueue: {},
    errorNotebook: [],
    doubts: [],
    essays: [],
    handbooks: [],
    highlights: [],
    diaryEvents: [],
    pendingEvents: [],
    processedIdempotencyKeys: [],
    historicalNotes: HISTORICAL_PRESERVED_RECORDS,
    activeEditalMigration: null,
  };
}

function advanceCursorToNextTopic(
  cursor: FrontCursor,
  completedTopicId: string,
  options?: {
    lastMaterialCode?: string | null;
    nextOriginPage?: number | null;
    nextPhysicalPage?: number | null;
  },
): FrontCursor {
  const ordered = TOPICS_BY_FRONT_ORDERED[cursor.frontId] ?? [];
  const idx = ordered.findIndex((r) => r.id === completedTopicId);
  const nextRow = idx >= 0 && idx + 1 < ordered.length ? ordered[idx + 1] : ordered[idx] ?? ordered[0];
  const nextTopic = nextRow ? TOPIC_BY_ID[nextRow.id] : undefined;
  const nextMatCode = nextTopic
    ? resolveMaterialCodeForTopic(nextTopic, cursor.frontId)
    : options?.lastMaterialCode ?? cursor.lastMaterialCode;

  const sameMaterial =
    Boolean(options?.lastMaterialCode) &&
    Boolean(nextMatCode) &&
    options?.lastMaterialCode === nextMatCode;

  const mat = nextMatCode ? MATERIAL_BY_CODE[nextMatCode] : undefined;
  const withinTheoryBounds =
    sameMaterial &&
    typeof options?.nextOriginPage === 'number' &&
    (!mat || options.nextOriginPage <= getTheoryEndOriginPage(mat));

  return {
    ...cursor,
    currentTopicId: nextRow?.id ?? cursor.currentTopicId,
    lastMaterialCode: nextMatCode ?? cursor.lastMaterialCode,
    resumeOriginPage: withinTheoryBounds ? options!.nextOriginPage! : null,
    resumePhysicalPage: withinTheoryBounds
      ? options!.nextPhysicalPage ??
        (nextMatCode ? calculatePhysicalPage(nextMatCode, options!.nextOriginPage!) : null)
      : null,
    resumeVideoCode: null,
    resumeVideoMinute: null,
    resumeNote: withinTheoryBounds
      ? `Continuação em ${nextMatCode} a partir da p. ${options!.nextOriginPage}`
      : null,
  };
}

function ensureTopicProgress(
  map: Record<string, TopicProgress>,
  topicId: string,
): TopicProgress {
  return (
    map[topicId] ?? {
      topicId,
      theoryStudied: false,
      theoryPartialPage: null,
      theoryPartialMinute: null,
      lastMaterialCode: null,
      lastOriginPage: null,
      lastPhysicalPage: null,
      practiceCount: 0,
      correctCount: 0,
      insecureCount: 0,
      errorCount: 0,
      retentionEvidences: 0,
      retained: false,
      netMinutes: 0,
      lastStudiedAt: null,
      sourcePending: false,
    }
  );
}

export function applyDiaryEvent(
  state: UserStudyState,
  event: DiaryEvent,
): { nextState: UserStudyState; wasDuplicate: boolean } {
  if (
    state.processedIdempotencyKeys.includes(event.idempotencyKey) ||
    state.diaryEvents.some((e) => e.idempotencyKey === event.idempotencyKey)
  ) {
    return { nextState: state, wasDuplicate: true };
  }

  const todayStr = getTodaySaoPaulo();
  const nextTopicProgress = { ...state.topicProgress };
  const nextReviewQueue = { ...state.reviewQueue };
  const nextFrontCursors = { ...state.frontCursors };
  let nextCycleTurnIndex = state.cycleTurnIndex;

  const isPartial = Boolean(event.partial);
  const payload = (event.payload ?? {}) as {
    nextOriginPage?: number | null;
    nextPhysicalPage?: number | null;
    completedReadingMilestone?: boolean;
    manualAvulso?: boolean;
    markTheoryStudied?: boolean;
  };
  const completedReadingMilestone = Boolean(payload.completedReadingMilestone);
  const isManualAvulso = Boolean(payload.manualAvulso) || event.origin === 'usuario';

  for (const topicId of event.topicIds) {
    if (!TOPIC_BY_ID[topicId]) continue;
    const prev = ensureTopicProgress(nextTopicProgress, topicId);
    const addAttempt = event.totalAttempted ?? 0;
    const addCorrect = event.correctCount ?? 0;
    const addError = Math.max(0, addAttempt - addCorrect);
    const addInsecure = event.confidence === 'inseguro' || event.confidence === 'consulta' ? 1 : 0;

    const theoryCompletedNow =
      (event.type === 'sessao' && !isPartial && (!isManualAvulso || Boolean(payload.markTheoryStudied))) ||
      event.type === 'verificacao';

    let updatedProg: TopicProgress = {
      ...prev,
      theoryStudied: prev.theoryStudied || theoryCompletedNow,
      theoryPartialPage:
        isPartial && !completedReadingMilestone
          ? event.originPage ?? prev.theoryPartialPage
          : isManualAvulso
            ? prev.theoryPartialPage
            : null,
      theoryPartialMinute:
        isPartial && !completedReadingMilestone
          ? event.netMinutes ?? prev.theoryPartialMinute
          : isManualAvulso
            ? prev.theoryPartialMinute
            : null,
      lastMaterialCode: event.materialCode ?? prev.lastMaterialCode,
      lastOriginPage: event.originPage ?? prev.lastOriginPage,
      lastPhysicalPage: event.physicalPage ?? prev.lastPhysicalPage,
      practiceCount: prev.practiceCount + addAttempt,
      correctCount: prev.correctCount + addCorrect,
      insecureCount: prev.insecureCount + addInsecure,
      errorCount: prev.errorCount + addError,
      netMinutes: prev.netMinutes + (event.netMinutes ?? 0),
      lastStudiedAt: event.occurredAt,
    };

    // Schedule Mesma Noite review when a topic completes theory for the first time
    if (updatedProg.theoryStudied && !nextReviewQueue[topicId]) {
      nextReviewQueue[topicId] = scheduleInitialReview(topicId, event.occurredAt, todayStr);
    }

    // Apply spaced repetition outcome when event is a review
    if (event.type === 'revisao' && nextReviewQueue[topicId]) {
      const outcome = applyReviewOutcome(
        nextReviewQueue[topicId],
        {
          confidence: event.confidence ?? 'seguro',
          correct: (event.correctCount ?? 1) > 0 && event.confidence !== 'erro',
          note: event.summary,
        },
        todayStr,
        event.occurredAt,
      );
      nextReviewQueue[topicId] = outcome.updated;
      updatedProg = {
        ...updatedProg,
        retentionEvidences: outcome.updated.history.filter(
          (h) => h.correct && h.confidence === 'seguro',
        ).length,
      };
    }

    updatedProg.retained = computeTopicRetained(updatedProg, nextReviewQueue[topicId]);
    nextTopicProgress[topicId] = updatedProg;
  }

  // Update front cursor cleanly ONLY for guided sessions (manual avulso logs preserve sequential cursors)
  if (!isManualAvulso && event.frontId && nextFrontCursors[event.frontId]) {
    const currentCursor = nextFrontCursors[event.frontId];
    const primaryTopicId = event.topicIds[0] ?? currentCursor.currentTopicId;
    if (event.type === 'sessao') {
      const matCode = event.materialCode ?? currentCursor.lastMaterialCode;
      const explicitNextOrigin =
        typeof payload.nextOriginPage === 'number' ? payload.nextOriginPage : null;
      const explicitNextPhysical =
        typeof payload.nextPhysicalPage === 'number'
          ? payload.nextPhysicalPage
          : matCode && explicitNextOrigin
            ? calculatePhysicalPage(matCode, explicitNextOrigin)
            : null;

      if (isPartial) {
        nextFrontCursors[event.frontId] = {
          ...currentCursor,
          currentTopicId: primaryTopicId,
          lastMaterialCode: matCode,
          resumeOriginPage: explicitNextOrigin ?? event.originPage ?? currentCursor.resumeOriginPage,
          resumePhysicalPage:
            explicitNextPhysical ?? event.physicalPage ?? currentCursor.resumePhysicalPage,
          resumeNote: event.resumeMarker ?? event.summary,
        };
        if (completedReadingMilestone) {
          nextCycleTurnIndex = (state.cycleTurnIndex + 1) % Math.max(1, state.cycleOrder.length);
        }
      } else {
        nextFrontCursors[event.frontId] = advanceCursorToNextTopic(
          {
            ...currentCursor,
            lastMaterialCode: matCode,
          },
          primaryTopicId,
          {
            lastMaterialCode: matCode,
            nextOriginPage: explicitNextOrigin,
            nextPhysicalPage: explicitNextPhysical,
          },
        );
        nextCycleTurnIndex = (state.cycleTurnIndex + 1) % Math.max(1, state.cycleOrder.length);
      }
    }
  }

  const prevSessionsCount = Math.max(
    state.totalSessionsCount ?? 0,
    state.diaryEvents.filter((e) => e.type === 'sessao').length,
  );
  const prevNetMinutes = Math.max(
    state.totalNetMinutes ?? 0,
    state.diaryEvents.reduce((acc, e) => acc + (e.netMinutes ?? 0), 0),
  );

  const nextState: UserStudyState = {
    ...state,
    stateRevision: state.stateRevision + 1,
    lastEventId: event.id,
    cycleTurnIndex: nextCycleTurnIndex,
    totalSessionsCount:
      prevSessionsCount + (event.type === 'sessao' || event.type === 'simulado' ? 1 : 0),
    totalNetMinutes: prevNetMinutes + Math.max(0, event.netMinutes ?? 0),
    frontCursors: nextFrontCursors,
    topicProgress: nextTopicProgress,
    reviewQueue: nextReviewQueue,
    diaryEvents: [event, ...state.diaryEvents],
    processedIdempotencyKeys: [...state.processedIdempotencyKeys, event.idempotencyKey],
  };

  return { nextState, wasDuplicate: false };
}

export function createSimpleEvent(
  partial: Omit<DiaryEvent, 'id' | 'schemaVersion' | 'recordedAt' | 'syncStatus'> & {
    id?: string;
    syncStatus?: DiaryEvent['syncStatus'];
  },
): DiaryEvent {
  const id = partial.id ?? partial.idempotencyKey;
  return {
    ...partial,
    id,
    schemaVersion: SCHEMA_VERSION,
    recordedAt: nowSaoPauloIso(),
    syncStatus: partial.syncStatus ?? 'sincronizado',
  };
}

export function addErrorNotebookEntry(
  state: UserStudyState,
  entry: ErrorNotebookEntry,
): UserStudyState {
  return {
    ...state,
    errorNotebook: [entry, ...state.errorNotebook],
  };
}

export function addDoubtEntry(state: UserStudyState, doubt: DoubtEntry): UserStudyState {
  return {
    ...state,
    doubts: [doubt, ...state.doubts],
  };
}

export function addEssayRecord(state: UserStudyState, essay: EssayRecord): UserStudyState {
  return {
    ...state,
    essays: [essay, ...state.essays],
  };
}

export function addHandbookRecord(
  state: UserStudyState,
  handbook: GeneratedHandbook,
): UserStudyState {
  return {
    ...state,
    handbooks: [handbook, ...state.handbooks],
  };
}

export function addPdfHighlight(
  state: UserStudyState,
  highlight: PdfHighlight,
): UserStudyState {
  const existingIdx = state.highlights.findIndex((h) => h.id === highlight.id);
  if (existingIdx >= 0) {
    const next = [...state.highlights];
    next[existingIdx] = highlight;
    return { ...state, highlights: next };
  }
  return {
    ...state,
    highlights: [highlight, ...state.highlights],
  };
}

export function removePdfHighlight(
  state: UserStudyState,
  highlightId: string,
): UserStudyState {
  return {
    ...state,
    highlights: state.highlights.filter((h) => h.id !== highlightId),
  };
}

export function exportDiaryJson(state: UserStudyState): string {
  return JSON.stringify(
    {
      exportedAt: nowSaoPauloIso(),
      schemaVersion: SCHEMA_VERSION,
      stateRevision: state.stateRevision,
      state,
    },
    null,
    2,
  );
}

export function exportDiaryJsonl(state: UserStudyState): string {
  const lines = state.diaryEvents
    .slice()
    .reverse()
    .map((ev) => JSON.stringify(ev));
  return lines.join('\n');
}

export interface ImportPreviewSummary {
  newEvents: DiaryEvent[];
  duplicateKeysCount: number;
  importedStateSnapshot: UserStudyState | null;
}

export function parseImportPayload(
  rawText: string,
  currentState: UserStudyState,
): ImportPreviewSummary {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Conteúdo de importação vazio.');
  }

  const existingKeys = new Set(currentState.processedIdempotencyKeys);

  // Check JSON snapshot first
  if (trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as {
      state?: UserStudyState;
      diaryEvents?: DiaryEvent[];
    };
    const snap = parsed.state ?? (parsed.diaryEvents ? (parsed as unknown as UserStudyState) : null);
    if (!snap || !Array.isArray(snap.diaryEvents)) {
      throw new Error('JSON inválido: esperado objeto de backup do Diário Estudos TRT 5.0.');
    }
    const newEvents = snap.diaryEvents.filter((e) => !existingKeys.has(e.idempotencyKey));
    return {
      newEvents,
      duplicateKeysCount: snap.diaryEvents.length - newEvents.length,
      importedStateSnapshot: snap,
    };
  }

  // Otherwise JSONL lines
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const events: DiaryEvent[] = lines.map((line) => JSON.parse(line) as DiaryEvent);
  const newEvents = events.filter((e) => !existingKeys.has(e.idempotencyKey));
  return {
    newEvents,
    duplicateKeysCount: events.length - newEvents.length,
    importedStateSnapshot: null,
  };
}

export interface EditalDiffRow {
  topicId: string;
  title: string;
  status: 'mantido' | 'ampliado' | 'reduzido' | 'alterado' | 'novo' | 'retirado';
  note: string;
}

export function compareNewEditalText(
  newEditalText: string,
  state: UserStudyState,
): {
  summary: {
    mantido: number;
    ampliado: number;
    reduzido: number;
    alterado: number;
    novo: number;
    retirado: number;
  };
  rows: EditalDiffRow[];
} {
  const normalized = newEditalText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const rows: EditalDiffRow[] = [];
  const counts = {
    mantido: 0,
    ampliado: 0,
    reduzido: 0,
    alterado: 0,
    novo: 0,
    retirado: 0,
  };

  for (const topic of CANONICAL_TOPICS) {
    const cleanTitle = topic.title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const tokens = cleanTitle
      .split(/[\s,.;:()/–-]+/)
      .filter((t) => t.length >= 5);

    const matchedTokens = tokens.filter((t) => normalized.includes(t));
    const ratio = tokens.length > 0 ? matchedTokens.length / tokens.length : 0;

    let status: EditalDiffRow['status'] = 'retirado';
    let note = 'Não localizado literalmente no texto colado.';

    if (ratio >= 0.65) {
      status = 'mantido';
      note = state.topicProgress[topic.id]?.theoryStudied
        ? 'Histórico preservado integralmente.'
        : 'Mantido no novo edital.';
    } else if (ratio >= 0.3) {
      status = 'alterado';
      note = 'Termos parcialmente correspondentes; recomenda-se conferência.';
    }

    counts[status]++;
    rows.push({
      topicId: topic.id,
      title: topic.title,
      status,
      note,
    });
  }

  // Detect extra candidate lines not matching canonical topics
  const lines = newEditalText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 18);

  let detectedNew = 0;
  for (const line of lines.slice(0, 120)) {
    const cleanLine = line
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const matchesAny = CANONICAL_TOPICS.some((t) => {
      const words = t.title
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .split(/\s+/)
        .filter((w) => w.length >= 5);
      return words.some((w) => cleanLine.includes(w));
    });
    if (!matchesAny) {
      detectedNew++;
      counts.novo++;
      rows.unshift({
        topicId: `NOVO-${detectedNew}`,
        title: line.slice(0, 140),
        status: 'novo',
        note: 'Tópico candidato novo sem correspondência na base 2022.',
      });
    }
  }

  return { summary: counts, rows: rows.slice(0, 180) };
}
