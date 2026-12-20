import type {
  ActiveSessionPlan,
  ConfidenceLevel,
  GatekeeperResult,
} from '../types/study';

export type SessionStage = 'revisao' | 'leitura' | 'questoes' | 'fechamento';

export interface PersistedSessionDraft {
  planIdempotencyKey: string;
  savedAt: number;
  lastTickAt: number;
  section: 'sessao';
  plan: ActiveSessionPlan | null;
  gatekeeper: GatekeeperResult | null;
  currentStage: SessionStage;
  completedStages: Partial<Record<SessionStage, boolean>>;
  closeAsEarlyStop: boolean;
  elapsedSeconds: number;
  running: boolean;
  netMinutesInput: number;
  originPageInput: string;
  questionsAttempted: number;
  questionsCorrect: number;
  confidence: ConfidenceLevel;
  resumeNote: string;
  showAnswerKey: boolean;
  revealedReviewIds: Record<string, boolean>;
  reviewNotes: Record<string, string>;
  recordedReviewStatus: Record<string, string>;
  revealedQuestions: Record<string, boolean>;
}

export function getActiveSessionStorageKey(mode: 'real' | 'demo', uid?: string | null): string {
  return `estudos_trt_active_session_${mode}_${uid || 'anon'}`;
}

export function loadPersistedSessionDraft(
  mode: 'real' | 'demo',
  uid?: string | null,
): PersistedSessionDraft | null {
  try {
    const raw = localStorage.getItem(getActiveSessionStorageKey(mode, uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedSessionDraft;
    if (!parsed || (!parsed.plan && !parsed.gatekeeper)) return null;
    // Restore elapsed time smoothly if stopwatch was running before reload (cap delta at 3h)
    if (parsed.running && typeof parsed.lastTickAt === 'number') {
      const deltaSec = Math.max(
        0,
        Math.min(10800, Math.floor((Date.now() - parsed.lastTickAt) / 1000)),
      );
      parsed.elapsedSeconds = (Number(parsed.elapsedSeconds) || 0) + deltaSec;
      parsed.lastTickAt = Date.now();
    }
    return parsed;
  } catch {
    return null;
  }
}

export function savePersistedSessionDraft(
  mode: 'real' | 'demo',
  uid: string | null | undefined,
  draft: PersistedSessionDraft,
): void {
  try {
    localStorage.setItem(
      getActiveSessionStorageKey(mode, uid),
      JSON.stringify({
        ...draft,
        savedAt: Date.now(),
        lastTickAt: Date.now(),
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function clearPersistedSessionDraft(mode: 'real' | 'demo', uid?: string | null): void {
  try {
    localStorage.removeItem(getActiveSessionStorageKey(mode, uid));
  } catch {
    // Ignore
  }
}

const BASE_BRIDGE_CACHE_KEY = 'estudos_trt_base_cache_v1';

export function loadLocalBaseBridgeCache(): Record<string, string> {
  try {
    const raw = localStorage.getItem(BASE_BRIDGE_CACHE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, string>;
  } catch {
    return {};
  }
}

export function saveLocalBaseBridgeEntry(key: string, markdown: string): void {
  try {
    const current = loadLocalBaseBridgeCache();
    current[key] = markdown;
    localStorage.setItem(BASE_BRIDGE_CACHE_KEY, JSON.stringify(current));
  } catch {
    // Ignore
  }
}

const REV8020_CACHE_KEY = 'estudos_trt_rev8020_cache_v1';

export interface LocalReviewSummaryEntry {
  topicId: string;
  markdownContent: string;
  createdAt: string;
}

export function loadLocalReviewSummaryCache(): Record<string, LocalReviewSummaryEntry> {
  try {
    const raw = localStorage.getItem(REV8020_CACHE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, LocalReviewSummaryEntry>;
  } catch {
    return {};
  }
}

export function saveLocalReviewSummaryEntry(entry: LocalReviewSummaryEntry): void {
  try {
    const current = loadLocalReviewSummaryCache();
    current[entry.topicId] = entry;
    localStorage.setItem(REV8020_CACHE_KEY, JSON.stringify(current));
  } catch {
    // Ignore
  }
}

const HIGHLIGHTS_STORAGE_KEY = 'estudos_trt_highlights_v1';

export function loadLocalHighlights(mode: 'real' | 'demo', uid?: string | null): import('../types/study').PdfHighlight[] {
  try {
    const raw = localStorage.getItem(`${HIGHLIGHTS_STORAGE_KEY}_${mode}_${uid || 'anon'}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalHighlights(
  mode: 'real' | 'demo',
  uid: string | null | undefined,
  highlights: import('../types/study').PdfHighlight[],
): void {
  try {
    localStorage.setItem(
      `${HIGHLIGHTS_STORAGE_KEY}_${mode}_${uid || 'anon'}`,
      JSON.stringify(highlights.slice(0, 300)),
    );
  } catch {
    // Ignore
  }
}

const AI_QUESTIONS_CACHE_KEY = 'estudos_trt_weak_questions_v1';

export function loadLocalGeneratedQuestions(): Record<string, import('../types/study').GeneratedWeakSpotQuestion[]> {
  try {
    const raw = localStorage.getItem(AI_QUESTIONS_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalGeneratedQuestionsForTopic(
  topicId: string,
  questions: import('../types/study').GeneratedWeakSpotQuestion[],
): void {
  try {
    const current = loadLocalGeneratedQuestions();
    current[topicId] = questions;
    localStorage.setItem(AI_QUESTIONS_CACHE_KEY, JSON.stringify(current));
  } catch {
    // Ignore
  }
}

const THEME_STORAGE_KEY = 'estudos_trt_theme_v1';

export type AppTheme = 'light' | 'dark';

export function loadThemePreference(): AppTheme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore
  }
  return 'light';
}

export function saveThemePreference(theme: AppTheme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore
  }
}

