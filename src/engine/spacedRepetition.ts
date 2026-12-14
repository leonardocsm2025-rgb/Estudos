import { REVIEW_STAGE_DAYS, REVIEW_STAGE_LABELS, TIMEZONE } from '../data/canonicalRules';
import type {
  ConfidenceLevel,
  FrontId,
  ReviewHistoryEntry,
  ReviewScheduleItem,
  ReviewStage,
  TopicProgress,
  UserStudyState,
} from '../types/study';
import { TOPIC_BY_ID } from '../data/canonicalRegistry';

export const STAGE_SEQUENCE: ReviewStage[] = [
  'mesma_noite',
  'd2',
  'd7',
  'd21',
  'd45',
  'd90',
];

export function getTodaySaoPaulo(referenceDate = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(referenceDate);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function nowSaoPauloIso(referenceDate = new Date()): string {
  return referenceDate.toISOString();
}

export function addDaysSaoPaulo(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = Date.UTC(y, (m || 1) - 1, d || 1);
  const next = new Date(utc + days * 86400000);
  const ny = next.getUTCFullYear();
  const nm = String(next.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(next.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function diffDaysSaoPaulo(fromDateStr: string, toDateStr: string): number {
  const [y1, m1, d1] = fromDateStr.split('-').map(Number);
  const [y2, m2, d2] = toDateStr.split('-').map(Number);
  const t1 = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const t2 = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((t2 - t1) / 86400000);
}

export function formatDateBr(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const base = dateStr.slice(0, 10);
  const [y, m, d] = base.split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

export function scheduleInitialReview(
  topicId: string,
  learnedAtIso: string,
  todayStr = getTodaySaoPaulo(),
): ReviewScheduleItem {
  return {
    topicId,
    stage: 'mesma_noite',
    dueDate: todayStr,
    originalDueDate: todayStr,
    learnedAt: learnedAtIso,
    lastReviewedAt: null,
    intervalDays: 0,
    status: 'pendente',
    lastConfidence: null,
    history: [],
  };
}

export function applyReviewOutcome(
  existing: ReviewScheduleItem,
  outcome: {
    confidence: ConfidenceLevel;
    correct: boolean;
    note?: string;
  },
  todayStr = getTodaySaoPaulo(),
  nowIso = nowSaoPauloIso(),
): {
  updated: ReviewScheduleItem;
  needsVariedPractice: boolean;
  classification: 'no_prazo' | 'antecipada' | 'tardia';
} {
  const daysFromDue = diffDaysSaoPaulo(existing.dueDate, todayStr);
  const classification: 'no_prazo' | 'antecipada' | 'tardia' =
    daysFromDue < 0 ? 'antecipada' : daysFromDue > 0 ? 'tardia' : 'no_prazo';

  const historyEntry: ReviewHistoryEntry = {
    reviewedAt: nowIso,
    stage: existing.stage,
    confidence: outcome.confidence,
    correct: outcome.correct,
    note: outcome.note?.trim() ?? '',
    earlyOrLate: classification,
  };

  const nextHistory = [...existing.history, historyEntry].slice(-30);

  // Rule 1: Error resets to D+2
  if (!outcome.correct || outcome.confidence === 'erro') {
    const nextDue = addDaysSaoPaulo(todayStr, 2);
    return {
      needsVariedPractice: true,
      classification,
      updated: {
        ...existing,
        stage: 'd2',
        dueDate: nextDue,
        originalDueDate: nextDue,
        lastReviewedAt: nowIso,
        intervalDays: 2,
        status: 'pendente',
        lastConfidence: 'erro',
        history: nextHistory,
      },
    };
  }

  // Rule 2: Insecure / guess / consult -> D+3 + flag varied practice
  if (outcome.confidence === 'inseguro' || outcome.confidence === 'consulta') {
    const nextDue = addDaysSaoPaulo(todayStr, 3);
    return {
      needsVariedPractice: true,
      classification,
      updated: {
        ...existing,
        dueDate: nextDue,
        originalDueDate: nextDue,
        lastReviewedAt: nowIso,
        intervalDays: 3,
        status: 'pendente',
        lastConfidence: outcome.confidence,
        history: nextHistory,
      },
    };
  }

  // Rule 3: Early confident review records evidence WITHOUT deleting the scheduled window
  if (classification === 'antecipada') {
    return {
      needsVariedPractice: false,
      classification,
      updated: {
        ...existing,
        lastReviewedAt: nowIso,
        lastConfidence: 'seguro',
        status: 'pendente',
        history: nextHistory,
      },
    };
  }

  // Rule 4: On-time or late confident recall -> advance stage with min +2d gap
  const currentIdx = STAGE_SEQUENCE.indexOf(existing.stage);
  const isFinalStage = currentIdx >= STAGE_SEQUENCE.length - 1;
  const nextStage: ReviewStage = isFinalStage
    ? 'd90'
    : STAGE_SEQUENCE[currentIdx + 1];
  const rawGap = isFinalStage ? 90 : REVIEW_STAGE_DAYS[nextStage];
  const safeGap = Math.max(2, rawGap);
  const nextDue = addDaysSaoPaulo(todayStr, safeGap);

  return {
    needsVariedPractice: false,
    classification,
    updated: {
      ...existing,
      stage: nextStage,
      dueDate: nextDue,
      originalDueDate: nextDue,
      lastReviewedAt: nowIso,
      intervalDays: safeGap,
      status: isFinalStage ? 'concluida' : 'pendente',
      lastConfidence: 'seguro',
      history: nextHistory,
    },
  };
}

export function computeTopicRetained(
  progress: TopicProgress | undefined,
  review: ReviewScheduleItem | undefined,
): boolean {
  if (!progress || !review) return false;
  if (!progress.theoryStudied) return false;
  const confidentHistoryCount = review.history.filter(
    (h) => h.correct && h.confidence === 'seguro',
  ).length;
  const stageIdx = STAGE_SEQUENCE.indexOf(review.stage);
  const reachedD7OrMore = stageIdx >= STAGE_SEQUENCE.indexOf('d7') || review.status === 'concluida';
  return reachedD7OrMore && confidentHistoryCount >= 2;
}

export interface GuidedReviewBucket {
  atrasadas: ReviewScheduleItem[];
  hoje: ReviewScheduleItem[];
  proximas: ReviewScheduleItem[];
  concluidas: ReviewScheduleItem[];
  allDue: ReviewScheduleItem[];
}

export function getGuidedReviewQueue(
  state: UserStudyState,
  todayStr = getTodaySaoPaulo(),
): GuidedReviewBucket {
  const items = Object.values(state.reviewQueue);
  const atrasadas: ReviewScheduleItem[] = [];
  const hoje: ReviewScheduleItem[] = [];
  const proximas: ReviewScheduleItem[] = [];
  const concluidas: ReviewScheduleItem[] = [];

  for (const item of items) {
    if (item.status === 'concluida') {
      concluidas.push(item);
      continue;
    }
    const topic = TOPIC_BY_ID[item.topicId];
    // Never count paused fronts as overdue backlog if user explicitly paused the front
    const frontCursor = topic ? state.frontCursors[topic.primaryFrontId] : undefined;
    const isPaused = frontCursor?.paused ?? false;

    const delta = diffDaysSaoPaulo(item.dueDate, todayStr);
    if (delta > 0 && !isPaused) {
      atrasadas.push({ ...item, status: 'atrasada' });
    } else if (delta === 0 || (delta > 0 && isPaused)) {
      if (!isPaused) hoje.push(item);
      else proximas.push(item);
    } else {
      proximas.push(item);
    }
  }

  const sortPriority = (a: ReviewScheduleItem, b: ReviewScheduleItem) => {
    const delayA = diffDaysSaoPaulo(a.dueDate, todayStr);
    const delayB = diffDaysSaoPaulo(b.dueDate, todayStr);
    if (delayA !== delayB) return delayB - delayA;

    const progA = state.topicProgress[a.topicId];
    const progB = state.topicProgress[b.topicId];
    const fragilityA = (progA?.errorCount ?? 0) * 3 + (progA?.insecureCount ?? 0);
    const fragilityB = (progB?.errorCount ?? 0) * 3 + (progB?.insecureCount ?? 0);
    if (fragilityA !== fragilityB) return fragilityB - fragilityA;

    return a.topicId.localeCompare(b.topicId);
  };

  atrasadas.sort(sortPriority);
  hoje.sort(sortPriority);
  proximas.sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  return {
    atrasadas,
    hoje,
    proximas,
    concluidas,
    allDue: [...atrasadas, ...hoje],
  };
}

export function getReviewStageLabel(stage: ReviewStage): string {
  return REVIEW_STAGE_LABELS[stage] ?? stage;
}

export function getActiveFrontSummaryForReview(topicId: string): {
  topicTitle: string;
  frontId: FrontId | null;
  localizacao: string;
} {
  const topic = TOPIC_BY_ID[topicId];
  return {
    topicTitle: topic?.title ?? topicId,
    frontId: topic?.primaryFrontId ?? null,
    localizacao: topic?.localizacao ?? '',
  };
}
