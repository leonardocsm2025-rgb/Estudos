import type { GeneratedWeakSpotQuestion } from '../types/study';
import { auth } from './firebase';

export interface ApiHealthStatus {
  ok: boolean;
  version?: string;
  geminiConfigured: boolean;
}

export interface HighlightPromptItem {
  quote: string;
  tag: string;
  note?: string;
  pageRef?: string;
}

async function buildAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const token = await currentUser.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
        return headers;
      }
    } catch {
      // Fallback to demo header only if token fetch fails
    }
  }
  headers['X-App-Mode'] = 'demo';
  return headers;
}

async function postJson<TResponse>(url: string, body: unknown): Promise<TResponse> {
  const headers = await buildAuthHeaders();
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 429) {
      throw new Error(
        (payload as { error?: string }).error ||
          'Cota ou limite temporário da IA Gemini atingido. Aguarde alguns minutos antes de tentar novamente.',
      );
    }
    if (res.status === 401) {
      throw new Error(
        (payload as { error?: string }).error ||
          'Entre com sua conta Google para usar os recursos de IA com segurança.',
      );
    }
    throw new Error(
      (payload as { error?: string }).error ||
        `Erro de comunicação com o servidor (HTTP ${res.status}).`,
    );
  }
  return payload as TResponse;
}

export async function checkApiHealth(): Promise<ApiHealthStatus> {
  const res = await fetch('/api/health');
  if (!res.ok) return { ok: false, geminiConfigured: false };
  return (await res.json()) as ApiHealthStatus;
}

export async function requestSessionParse(command: string, activeFronts: string[]) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  try {
    const headers = await buildAuthHeaders();
    const res = await fetch('/api/gemini/session-parse', {
      method: 'POST',
      headers,
      body: JSON.stringify({ command, activeFronts }),
      signal: controller.signal,
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        (payload as { error?: string }).error || `Erro HTTP ${res.status}`,
      );
    }
    return payload as {
      minutes: number;
      requestedFrontId: string;
      requestedTarget: string;
      intent: string;
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export function requestBaseBridgeLesson(input: {
  topicId: string;
  topicTitle: string;
  missingConcepts: string[];
  remediationSource: string;
  remediationInstruction: string;
  verificationPrompt: string;
  excerptText?: string;
  pdfSliceBase64?: string | null;
}) {
  return postJson<{ lessonMarkdown: string }>('/api/gemini/base-lesson', input);
}

export function requestHandbookMethod06(input: {
  topicId: string;
  topicTitle: string;
  frontLabel: string;
  sourcesDesc: string;
  excerptText?: string;
  pdfSliceBase64?: string | null;
  missingSources: string[];
  highlights?: HighlightPromptItem[];
}) {
  return postJson<{ markdownContent: string }>('/api/gemini/handbook', input);
}

export function requestEssayGrade(input: {
  promptTitle: string;
  userTitle: string;
  bodyText: string;
  lineCount: number;
}) {
  return postJson<{
    scores: {
      argumentacaoInformatividade: number;
      coerenciaCoesao: number;
      morfossintaxe: number;
      pontuacaoAcentuacaoOrtografia: number;
    };
    totalScore: number;
    feedback: string;
    rewriteFocus: string;
    isEstimatedByApp: boolean;
  }>('/api/gemini/essay-grade', input);
}

export function requestDoubtExplanation(input: {
  topicId: string;
  topicTitle: string;
  frontLabel: string;
  question: string;
  sourceRef: string;
  excerptText?: string;
  pdfSliceBase64?: string | null;
  highlights?: HighlightPromptItem[];
}) {
  return postJson<{ explanation: string }>('/api/gemini/explain', input);
}

export interface CondensedReviewRequest {
  topicId: string;
  topicTitle: string;
  frontLabel: string;
  localizacao: string;
  stageLabel?: string;
  errorNotes?: string[];
  excerptText?: string;
  pdfSliceBase64?: string | null;
  highlights?: HighlightPromptItem[];
}

export function requestCondensedReview(input: CondensedReviewRequest) {
  return postJson<{ summaryMarkdown: string }>('/api/gemini/review-summary', input);
}

export async function requestCondensedReviewStream(
  input: CondensedReviewRequest,
  onDelta: (accumulatedText: string) => void,
): Promise<{ summaryMarkdown: string }> {
  const headers = await buildAuthHeaders();
  const res = await fetch('/api/gemini/review-summary/stream', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });

  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new Error(
      (payload as { error?: string }).error ||
        `Erro ao transmitir síntese 80/20 (HTTP ${res.status}).`,
    );
  }

  if (!res.body) {
    return requestCondensedReview(input);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulated = '';
  let finalMarkdown = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;
      try {
        const evt = JSON.parse(jsonStr) as {
          delta?: string;
          done?: boolean;
          summaryMarkdown?: string;
          error?: string;
        };
        if (evt.error) {
          throw new Error(evt.error);
        }
        if (evt.delta) {
          accumulated += evt.delta;
          onDelta(accumulated);
        }
        if (evt.done && evt.summaryMarkdown) {
          finalMarkdown = evt.summaryMarkdown;
        }
      } catch (err) {
        if (err instanceof Error && !(err instanceof SyntaxError)) {
          throw err;
        }
      }
    }
  }

  return {
    summaryMarkdown: (finalMarkdown || accumulated).trim(),
  };
}

export function requestWeakSpotQuestions(input: {
  topicId: string;
  topicTitle: string;
  frontLabel: string;
  localizacao: string;
  reason?: string;
  count?: number;
  errorNotes?: string[];
  highlights?: HighlightPromptItem[];
  excerptText?: string;
}) {
  return postJson<{ questions: GeneratedWeakSpotQuestion[] }>(
    '/api/gemini/weak-spot-questions',
    input,
  );
}
