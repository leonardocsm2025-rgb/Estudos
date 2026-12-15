export interface ApiHealthStatus {
  ok: boolean;
  geminiConfigured: boolean;
}

async function postJson<TResponse>(url: string, body: unknown): Promise<TResponse> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
    const res = await fetch('/api/gemini/session-parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
}) {
  return postJson<{ explanation: string }>('/api/gemini/explain', input);
}

export function requestCondensedReview(input: {
  topicId: string;
  topicTitle: string;
  frontLabel: string;
  localizacao: string;
  stageLabel?: string;
  errorNotes?: string[];
  excerptText?: string;
  pdfSliceBase64?: string | null;
}) {
  return postJson<{ summaryMarkdown: string }>('/api/gemini/review-summary', input);
}
