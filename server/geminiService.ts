import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const MODEL = 'gemini-4-hydrogen';
const LITE_MODEL = 'gemini-3.5-flash-lite';

export class GeminiConfigError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 503) {
    super(message);
    this.name = 'GeminiConfigError';
    this.statusCode = statusCode;
  }
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiConfigError(
      'GEMINI_API_KEY não configurada no ambiente do servidor. Configure o segredo em Settings > Secrets para habilitar a assistência com IA.',
      503,
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status)
        : 0;
    const msg = err instanceof Error ? err.message : String(err);

    if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg)) {
      throw new GeminiConfigError(
        'Limite de requisições ou cota diária da IA Gemini atingido no momento. Aguarde alguns minutos ou a renovação da cota antes de pedir outra geração.',
        429,
      );
    }

    if (status === 503 || /UNAVAILABLE|\b503\b/i.test(msg)) {
      await new Promise((r) => setTimeout(r, 800));
      return await fn();
    }
    throw err;
  }
}

function buildContentParts(prompt: string, pdfSliceBase64?: string | null) {
  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (pdfSliceBase64 && pdfSliceBase64.length > 0) {
    parts.push({
      inlineData: {
        mimeType: 'application/pdf',
        data: pdfSliceBase64,
      },
    });
  }
  parts.push({ text: prompt });
  return { parts };
}

export async function parseStudyCommand(input: {
  command: string;
  activeFronts: string[];
}) {
  const ai = getClient();
  const prompt = [
    'Você é o interpretador de comandos de sessão de um sistema de estudos para Técnico Judiciário – Área Administrativa do TRT da 3ª Região.',
    `Frentes ativas disponíveis: ${input.activeFronts.join(', ')}.`,
    `Comando do estudante: "${input.command}".`,
    'Extraia os minutos desejados (padrão 55 se não especificado, mínimo 5, máximo 240), eventual frente solicitada (um dos IDs exatos ou vazio), eventual alvo específico (ex: "G28 p.43", "crase", "execução", "M072.02" ou vazio) e a intenção ("continuar", "retomar_parcial", "focar_alvo", "revisar", "praticar").',
  ].join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: LITE_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            minutes: { type: Type.INTEGER },
            requestedFrontId: { type: Type.STRING },
            requestedTarget: { type: Type.STRING },
            intent: { type: Type.STRING },
          },
          required: ['minutes', 'requestedFrontId', 'requestedTarget', 'intent'],
        },
      },
    }),
  );

  const text = (response.text ?? '{}').trim();
  return JSON.parse(text) as {
    minutes: number;
    requestedFrontId: string;
    requestedTarget: string;
    intent: string;
  };
}

export async function generateBaseBridgeLesson(input: {
  topicId: string;
  topicTitle: string;
  missingConcepts: string[];
  remediationSource: string;
  remediationInstruction: string;
  verificationPrompt: string;
  excerptText?: string;
  pdfSliceBase64?: string | null;
}) {
  const ai = getClient();
  const prompt = [
    'Atue como preceptor didático rigoroso de preparação para Técnico Judiciário – Área Administrativa (TRT-MG / TRT3).',
    'Idioma obrigatório: Português Brasileiro claro, objetivo e sem jargões vazios.',
    `O estudante tentou avançar para o ponto ${input.topicId} (${input.topicTitle}), mas ainda faltam pré-requisitos obrigatórios.`,
    `Conceitos ausentes: ${input.missingConcepts.join('; ')}.`,
    `Fonte indicada: ${input.remediationSource}.`,
    `Orientação canônica: ${input.remediationInstruction}.`,
    input.excerptText ? `Trecho extraído do material:\n${input.excerptText.slice(0, 12000)}` : '',
    'Monte um bloco curto e completo de nivelamento contendo:',
    '1) Por que este alicerce vem antes (2 frases objetivas);',
    '2) Explicação clara dos conceitos ausentes com 1 exemplo concreto aplicado ao serviço público ou trabalho;',
    '3) Mini-checagem prática usando a pergunta de verificação abaixo e critérios objetivos do que o estudante precisa demonstrar antes de liberar o tópico avançado.',
    `Pergunta de verificação: ${input.verificationPrompt}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL,
      contents: buildContentParts(prompt, input.pdfSliceBase64),
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      },
    }),
  );

  return {
    lessonMarkdown: response.text ?? '',
  };
}

export async function generateHandbookMethod06(input: {
  topicId: string;
  topicTitle: string;
  frontLabel: string;
  sourcesDesc: string;
  excerptText?: string;
  pdfSliceBase64?: string | null;
  missingSources: string[];
}) {
  const ai = getClient();
  const prompt = [
    'Gere uma apostila de estudo estruturada pelo Método 06 (Estudos TRT 4.1) em Português Brasileiro, sem inventar leis, artigos ou julgados fora do que consta nas fontes enviadas ou consolidadas.',
    `Disciplina: ${input.frontLabel}`,
    `Ponto canônico: ${input.topicId} — ${input.topicTitle}`,
    `Localização e fontes: ${input.sourcesDesc}`,
    input.missingSources.length > 0
      ? `Lacunas de fonte informadas: ${input.missingSources.join('; ')}. Declare explicitamente essas lacunas ao final.`
      : '',
    input.excerptText ? `Conteúdo extraído das páginas do Drive:\n${input.excerptText.slice(0, 18000)}` : '',
    'Siga exatamente estas 7 seções:',
    '## 1. Pré-requisitos e Mapa do Tema',
    '## 2. Núcleo Conceitual e Legal',
    '## 3. Conceitos Próximos e Armadilhas de Prova',
    '## 4. Requisitos, Efeitos, Prazos e Exceções',
    '## 5. Prática Curta (com Gabarito Separado ao Final)',
    '## 6. Comentários por Alternativa / Pontos de Atenção',
    '## 7. Síntese para Revisão Crítica (D+2 / D+7) e Lacunas de Fonte',
  ]
    .filter(Boolean)
    .join('\n\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL,
      contents: buildContentParts(prompt, input.pdfSliceBase64),
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      },
    }),
  );

  return {
    markdownContent: response.text ?? '',
  };
}

export async function gradeEssay(input: {
  promptTitle: string;
  userTitle: string;
  bodyText: string;
  lineCount: number;
}) {
  const ai = getClient();
  const prompt = [
    'Avalie esta redação dissertativo-argumentativa conforme o padrão do Edital 01/2022 do TRT da 3ª Região (p. 21, cargo TJAA: 50 pontos no total, mínimo 30 pontos para habilitação, texto entre 20 e 30 linhas, com título).',
    `Tema proposto: ${input.promptTitle}`,
    `Título do candidato: ${input.userTitle}`,
    `Quantidade de linhas estimada: ${input.lineCount}`,
    `Texto do candidato:\n${input.bodyText}`,
    'Atribua notas inteiras ou decimais com máximo rigor:',
    '- argumentacaoInformatividade: 0 a 15',
    '- coerenciaCoesao: 0 a 15',
    '- morfossintaxe: 0 a 10',
    '- pontuacaoAcentuacaoOrtografia: 0 a 10',
    'Deixe claro no feedback que se trata de estimativa formativa de estudo do aplicativo, e indique o foco prioritário de reescrita.',
  ].join('\n\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            argumentacaoInformatividade: { type: Type.NUMBER },
            coerenciaCoesao: { type: Type.NUMBER },
            morfossintaxe: { type: Type.NUMBER },
            pontuacaoAcentuacaoOrtografia: { type: Type.NUMBER },
            feedback: { type: Type.STRING },
            rewriteFocus: { type: Type.STRING },
          },
          required: [
            'argumentacaoInformatividade',
            'coerenciaCoesao',
            'morfossintaxe',
            'pontuacaoAcentuacaoOrtografia',
            'feedback',
            'rewriteFocus',
          ],
        },
      },
    }),
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    argumentacaoInformatividade: number;
    coerenciaCoesao: number;
    morfossintaxe: number;
    pontuacaoAcentuacaoOrtografia: number;
    feedback: string;
    rewriteFocus: string;
  };

  const clamped = {
    argumentacaoInformatividade: Math.max(0, Math.min(15, Number(parsed.argumentacaoInformatividade) || 0)),
    coerenciaCoesao: Math.max(0, Math.min(15, Number(parsed.coerenciaCoesao) || 0)),
    morfossintaxe: Math.max(0, Math.min(10, Number(parsed.morfossintaxe) || 0)),
    pontuacaoAcentuacaoOrtografia: Math.max(0, Math.min(10, Number(parsed.pontuacaoAcentuacaoOrtografia) || 0)),
  };

  const totalScore = Number(
    (
      clamped.argumentacaoInformatividade +
      clamped.coerenciaCoesao +
      clamped.morfossintaxe +
      clamped.pontuacaoAcentuacaoOrtografia
    ).toFixed(1),
  );

  return {
    scores: clamped,
    totalScore,
    feedback: parsed.feedback,
    rewriteFocus: parsed.rewriteFocus,
    isEstimatedByApp: true,
  };
}

export async function explainDoubt(input: {
  topicId: string;
  topicTitle: string;
  frontLabel: string;
  question: string;
  sourceRef: string;
  excerptText?: string;
  pdfSliceBase64?: string | null;
}) {
  const ai = getClient();
  const prompt = [
    'Responda à dúvida do estudante com precisão técnica, clareza pedagógica e aderência ao edital do TRT da 3ª Região (TJAA 2022 + retificação).',
    `Disciplina: ${input.frontLabel}`,
    `Ponto: ${input.topicId} — ${input.topicTitle}`,
    `Referência de fonte: ${input.sourceRef}`,
    input.excerptText ? `Trecho da apostila / prova:\n${input.excerptText.slice(0, 14000)}` : '',
    `Dúvida / pedido de comentário:\n${input.question}`,
    'Se alguma norma ou detalhe depender de conferência em texto oficial ou arquivo ausente, avise explicitamente sem supor.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL,
      contents: buildContentParts(prompt, input.pdfSliceBase64),
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    }),
  );

  return {
    explanation: response.text ?? '',
  };
}

export async function generateCondensedReview(input: {
  topicId: string;
  topicTitle: string;
  frontLabel: string;
  localizacao: string;
  stageLabel?: string;
  errorNotes?: string[];
  excerptText?: string;
  pdfSliceBase64?: string | null;
}) {
  const ai = getClient();
  const prompt = [
    'Atue como preceptor especialista no concurso Técnico Judiciário – Área Administrativa (TJAA) do TRT da 3ª Região.',
    'Objetivo: gerar a TEORIA MÍNIMA CONDENSADA (Princípio 80/20) para revisão rápida — o núcleo enxuto de regras, conceitos, artigos e exceções que resolve a maior parte das questões de prova sem texto prolixo.',
    'Não invente artigos de lei, súmulas ou julgados fora do texto enviado ou da norma consolidada aplicável ao tema.',
    `Disciplina: ${input.frontLabel}`,
    `Ponto canônico: ${input.topicId} — ${input.topicTitle}`,
    `Etapa da revisão: ${input.stageLabel ?? 'Revisão guiada'}`,
    `Localização canônica: ${input.localizacao}`,
    input.errorNotes && input.errorNotes.length > 0
      ? `Erros anteriores registrados pelo aluno neste ponto:\n- ${input.errorNotes.slice(0, 6).join('\n- ')}`
      : '',
    input.excerptText
      ? `Trecho extraído da apostila no Drive:\n${input.excerptText.slice(0, 14000)}`
      : '',
    'Estruture obrigatoriamente nestas 4 seções curtas e objetivas em Português Brasileiro:',
    '## 1. Núcleo Mínimo (Regra 80/20)',
    '## 2. Exceções, Prazos e Súmulas que Mais Caem',
    '## 3. Armadilhas de Banca e Erros Recorrentes',
    '## 4. Auto-checagem Ativa (60 segundos)',
  ]
    .filter(Boolean)
    .join('\n\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL,
      contents: buildContentParts(prompt, input.pdfSliceBase64),
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      },
    }),
  );

  return {
    summaryMarkdown: response.text ?? '',
  };
}

