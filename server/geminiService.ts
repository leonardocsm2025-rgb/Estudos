import { GoogleGenAI } from '@google/genai';
import type { SanitizedHighlightInput } from './security';

const MAIN_MODEL = 'gemini-helium';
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

function extractTextFromContentArray(items: unknown): string {
  if (!Array.isArray(items)) return '';
  return items
    .filter(
      (item): item is { type: string; text?: string } =>
        Boolean(item) && typeof item === 'object' && (item as { type?: string }).type === 'text',
    )
    .map((item) => item.text ?? '')
    .join('')
    .trim();
}

function extractInteractionText(interaction: {
  steps?: Array<{ type?: string; content?: unknown }>;
  outputs?: unknown;
}): string {
  if (Array.isArray(interaction.steps) && interaction.steps.length > 0) {
    const fromSteps = interaction.steps
      .filter((step) => step && step.type === 'model_output')
      .map((step) => extractTextFromContentArray(step.content))
      .filter(Boolean)
      .join('\n')
      .trim();
    if (fromSteps) return fromSteps;
  }
  return extractTextFromContentArray(interaction.outputs);
}

function buildMultimodalInput(prompt: string, pdfSliceBase64?: string | null) {
  if (pdfSliceBase64 && pdfSliceBase64.length > 0) {
    return [
      {
        type: 'document' as const,
        data: pdfSliceBase64,
        mime_type: 'application/pdf' as const,
      },
      {
        type: 'text' as const,
        text: prompt,
      },
    ];
  }
  return prompt;
}

function formatHighlightsBlock(highlights?: SanitizedHighlightInput[]): string {
  if (!highlights || highlights.length === 0) return '';
  const tagLabels: Record<string, string> = {
    regra_chave: 'Regra-chave',
    excecao: 'Exceção',
    prazo_artigo: 'Prazo / Artigo',
  };
  const lines = highlights.map((h, idx) => {
    const label = tagLabels[h.tag] ?? h.tag;
    const ref = h.pageRef ? ` (${h.pageRef})` : '';
    const note = h.note ? ` | Nota do aluno: ${h.note}` : '';
    return `${idx + 1}. [${label}${ref}] "${h.quote}"${note}`;
  });
  return [
    '=== TRECHOS GRIFADOS PELO ALUNO NO PDF (PRIORIDADE MÁXIMA) ===',
    'Concentre a maior parte da síntese, das tabelas comparativas e dos gatilhos de memorização nestes trechos que o aluno destacou como mais importantes:',
    ...lines,
  ].join('\n');
}

export async function parseStudyCommand(input: {
  command: string;
  activeFronts: string[];
}) {
  const ai = getClient();
  const prompt = [
    `Frentes ativas disponíveis: ${input.activeFronts.join(', ')}.`,
    `Comando do estudante: "${input.command}".`,
    'Extraia os minutos desejados (padrão 55 se não especificado, mínimo 5, máximo 240), eventual frente solicitada (um dos IDs exatos ou vazio), eventual alvo específico (ex: "G28 p.43", "crase", "execução", "M072.02" ou vazio) e a intenção ("continuar", "retomar_parcial", "focar_alvo", "revisar", "praticar").',
  ].join('\n');

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: LITE_MODEL,
      store: false,
      system_instruction:
        'Você é o interpretador de comandos de sessão de um sistema de estudos para Técnico Judiciário – Área Administrativa do TRT da 3ª Região. Responda apenas em JSON válido.',
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            minutes: { type: 'integer' },
            requestedFrontId: { type: 'string' },
            requestedTarget: { type: 'string' },
            intent: { type: 'string' },
          },
          required: ['minutes', 'requestedFrontId', 'requestedTarget', 'intent'],
        },
      },
    }),
  );

  const text = extractInteractionText(interaction) || '{}';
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
    `O estudante tentou avançar para o ponto ${input.topicId} (${input.topicTitle}), mas ainda faltam pré-requisitos obrigatórios.`,
    `Conceitos ausentes: ${input.missingConcepts.join('; ')}.`,
    `Fonte indicada: ${input.remediationSource}.`,
    `Orientação canônica: ${input.remediationInstruction}.`,
    input.excerptText ? `Trecho extraído do material:\n${input.excerptText.slice(0, 12000)}` : '',
    'Monte um bloco curto e completo de nivelamento usando Markdown limpo (títulos ##, negrito e tabela comparativa se útil) contendo:',
    '## 1. Por que este alicerce vem antes',
    '## 2. Conceitos ausentes com exemplo prático no serviço público / Justiça do Trabalho',
    '## 3. Mini-checagem prática e critérios objetivos de aprovação',
    `Pergunta de verificação: ${input.verificationPrompt}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: MAIN_MODEL,
      store: false,
      system_instruction:
        'Atue como preceptor didático rigoroso de preparação para Técnico Judiciário – Área Administrativa (TRT-MG / TRT3). Idioma obrigatório: Português Brasileiro claro, objetivo, sem jargões vazios e com formatação Markdown limpa.',
      input: buildMultimodalInput(prompt, input.pdfSliceBase64),
      generation_config: {
        thinking_level: 'medium',
      },
    }),
  );

  return {
    lessonMarkdown: extractInteractionText(interaction),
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
  highlights?: SanitizedHighlightInput[];
}) {
  const ai = getClient();
  const prompt = [
    `Disciplina: ${input.frontLabel}`,
    `Ponto canônico: ${input.topicId} — ${input.topicTitle}`,
    `Localização e fontes: ${input.sourcesDesc}`,
    input.missingSources.length > 0
      ? `Lacunas de fonte informadas: ${input.missingSources.join('; ')}. Declare explicitamente essas lacunas ao final.`
      : '',
    formatHighlightsBlock(input.highlights),
    input.excerptText ? `Conteúdo extraído das páginas do Drive:\n${input.excerptText.slice(0, 18000)}` : '',
    'Use Markdown limpo com **negrito**, listas objetivas e pelo menos uma tabela comparativa (Regra x Exceção ou Prazos/Efeitos) quando aplicável.',
    'Siga exatamente estas 7 seções:',
    '## 1. Pré-requisitos e Mapa do Tema',
    '## 2. Núcleo Conceitual e Legal',
    '## 3. Conceitos Próximos e Armadilhas de Prova (Tabela Comparativa)',
    '## 4. Requisitos, Efeitos, Prazos e Exceções',
    '## 5. Prática Curta (com Gabarito Separado ao Final)',
    '## 6. Comentários por Alternativa / Pontos de Atenção',
    '## 7. Síntese para Revisão Crítica (D+2 / D+7) e Lacunas de Fonte',
  ]
    .filter(Boolean)
    .join('\n\n');

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: MAIN_MODEL,
      store: false,
      system_instruction:
        'Gere uma apostila de estudo estruturada pelo Método 06 (Estudos TRT 5.0) em Português Brasileiro, sem inventar leis, artigos ou julgados fora do que consta nas fontes enviadas ou consolidadas. Priorize os trechos grifados pelo estudante quando fornecidos.',
      input: buildMultimodalInput(prompt, input.pdfSliceBase64),
      generation_config: {
        thinking_level: 'high',
      },
    }),
  );

  return {
    markdownContent: extractInteractionText(interaction),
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
    'No campo feedback, use Markdown claro (negrito e tópicos por critério) e deixe explícito que se trata de estimativa formativa de estudo do aplicativo.',
  ].join('\n\n');

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: MAIN_MODEL,
      store: false,
      system_instruction:
        'Você é examinador rigoroso de provas discursivas de Tribunais Regionais do Trabalho (padrão FUMARC/FCC). Avalie criteriosamente e responda apenas no esquema JSON solicitado.',
      input: prompt,
      generation_config: {
        thinking_level: 'high',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            argumentacaoInformatividade: { type: 'number' },
            coerenciaCoesao: { type: 'number' },
            morfossintaxe: { type: 'number' },
            pontuacaoAcentuacaoOrtografia: { type: 'number' },
            feedback: { type: 'string' },
            rewriteFocus: { type: 'string' },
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

  const parsed = JSON.parse(extractInteractionText(interaction) || '{}') as {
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
  highlights?: SanitizedHighlightInput[];
}) {
  const ai = getClient();
  const prompt = [
    `Disciplina: ${input.frontLabel}`,
    `Ponto: ${input.topicId} — ${input.topicTitle}`,
    `Referência de fonte: ${input.sourceRef}`,
    formatHighlightsBlock(input.highlights),
    input.excerptText ? `Trecho da apostila / prova:\n${input.excerptText.slice(0, 14000)}` : '',
    `Dúvida / pedido de comentário:\n${input.question}`,
    'Formate a resposta com Markdown limpo (negrito nos termos-chave, lista curta ou tabela se comparar institutos). Se alguma norma ou detalhe depender de conferência em texto oficial ou arquivo ausente, avise explicitamente sem supor.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: MAIN_MODEL,
      store: false,
      system_instruction:
        'Responda à dúvida do estudante com precisão técnica, clareza pedagógica e aderência ao edital do TRT da 3ª Região (TJAA 2022 + retificação).',
      input: buildMultimodalInput(prompt, input.pdfSliceBase64),
      generation_config: {
        thinking_level: 'low',
      },
    }),
  );

  return {
    explanation: extractInteractionText(interaction),
  };
}

export interface CondensedReviewInput {
  topicId: string;
  topicTitle: string;
  frontLabel: string;
  localizacao: string;
  stageLabel?: string;
  errorNotes?: string[];
  excerptText?: string;
  pdfSliceBase64?: string | null;
  highlights?: SanitizedHighlightInput[];
}

function buildCondensedReviewPrompt(input: CondensedReviewInput): string {
  const hasHighlights = Boolean(input.highlights && input.highlights.length > 0);
  return [
    `Disciplina: ${input.frontLabel}`,
    `Ponto canônico: ${input.topicId} — ${input.topicTitle}`,
    `Etapa da revisão: ${input.stageLabel ?? 'Revisão guiada & Memorização'}`,
    `Localização canônica: ${input.localizacao}`,
    formatHighlightsBlock(input.highlights),
    input.errorNotes && input.errorNotes.length > 0
      ? `Erros anteriores registrados pelo aluno neste ponto:\n- ${input.errorNotes.slice(0, 6).join('\n- ')}`
      : '',
    input.excerptText
      ? `Trecho extraído da apostila no Drive:\n${input.excerptText.slice(0, 14000)}`
      : '',
    hasHighlights
      ? 'ATENÇÃO: Como o aluno grifou trechos no PDF, estruture o resumo dando destaque principal e explícito a CADA trecho grifado, transformando-os em regras fáceis de lembrar.'
      : 'Condense a teoria mínima (80/20) em formato escaneável para fácil memorização.',
    'Use Markdown bem formatado com **negrito**, listas curtas e uma **tabela Markdown** comparando Regra x Exceção / Pegadinha.',
    'Estruture obrigatoriamente nestas 5 seções curtas em Português Brasileiro:',
    '## 1. Núcleo Mínimo (Regra 80/20 e Seus Grifos)',
    '## 2. Tabela Rápida: Regra × Exceção × Prazo/Artigo',
    '## 3. Âncoras de Memorização (Gatilhos e Mnemônicos)',
    '## 4. Armadilhas de Banca e Erros Recorrentes',
    '## 5. Auto-checagem Ativa (60 segundos — 3 perguntas diretas)',
  ]
    .filter(Boolean)
    .join('\n\n');
}

const CONDENSED_REVIEW_SYSTEM =
  'Atue como preceptor especialista no concurso Técnico Judiciário – Área Administrativa (TJAA) do TRT da 3ª Região. Gere a TEORIA MÍNIMA CONDENSADA (Princípio 80/20) orientada à memorização de longo prazo — priorizando ao máximo os grifos do aluno no PDF quando enviados. Nunca invente artigos de lei, súmulas ou julgados.';

export async function generateCondensedReview(input: CondensedReviewInput) {
  const ai = getClient();
  const prompt = buildCondensedReviewPrompt(input);

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: MAIN_MODEL,
      store: false,
      system_instruction: CONDENSED_REVIEW_SYSTEM,
      input: buildMultimodalInput(prompt, input.pdfSliceBase64),
      generation_config: {
        thinking_level: 'medium',
      },
    }),
  );

  return {
    summaryMarkdown: extractInteractionText(interaction),
  };
}

export async function streamCondensedReview(
  input: CondensedReviewInput,
  onDelta: (chunk: string) => void,
): Promise<string> {
  const ai = getClient();
  const prompt = buildCondensedReviewPrompt(input);

  const stream = await withRetry(() =>
    ai.interactions.create({
      model: MAIN_MODEL,
      store: false,
      stream: true,
      system_instruction: CONDENSED_REVIEW_SYSTEM,
      input: buildMultimodalInput(prompt, input.pdfSliceBase64),
      generation_config: {
        thinking_level: 'medium',
      },
    }),
  );

  let fullText = '';
  for await (const event of stream) {
    if (
      event.event_type === 'step.delta' &&
      event.delta &&
      event.delta.type === 'text' &&
      typeof event.delta.text === 'string'
    ) {
      fullText += event.delta.text;
      onDelta(event.delta.text);
    }
  }
  return fullText.trim();
}

export async function generateWeakSpotQuestions(input: {
  topicId: string;
  topicTitle: string;
  frontLabel: string;
  localizacao: string;
  reason?: string;
  count?: number;
  errorNotes?: string[];
  highlights?: SanitizedHighlightInput[];
  excerptText?: string;
}) {
  const ai = getClient();
  const safeCount = Math.max(2, Math.min(5, Math.floor(input.count ?? 3)));
  const hasHighlights = Boolean(input.highlights && input.highlights.length > 0);

  const prompt = [
    `Disciplina: ${input.frontLabel}`,
    `Tópico canônico: ${input.topicId} — ${input.topicTitle}`,
    `Localização no edital/material: ${input.localizacao}`,
    input.reason ? `Motivo da geração (ponto fraco / lacuna no banco): ${input.reason}` : '',
    formatHighlightsBlock(input.highlights),
    input.errorNotes && input.errorNotes.length > 0
      ? `Erros anteriores do aluno neste assunto (ataque essas confusões nas alternativas):\n- ${input.errorNotes.slice(0, 6).join('\n- ')}`
      : '',
    input.excerptText
      ? `Trecho da apostila para fundamentação:\n${input.excerptText.slice(0, 12000)}`
      : '',
    `Crie exatamente ${safeCount} questões objetivas INÉDITAS no estilo de prova de Tribunal Regional do Trabalho (FCC / FUMARC — nível Técnico Judiciário Área Administrativa), com 5 alternativas (A, B, C, D, E), apenas UMA correta.`,
    'Regras obrigatórias:',
    '- Não invente números de artigos de lei ou súmulas que não existam; se citar norma, use apenas dispositivos reais e vigentes.',
    '- Cada questão deve trazer explicação concisa da regra decisiva e um comentário breve por alternativa (optionNotes com 5 itens, de A a E).',
    '- Varie entre caso prático curto (situação hipotética de servidor/reclamante) e distinção regra x exceção.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: MAIN_MODEL,
      store: false,
      system_instruction:
        'Você é elaborador especialista de questões objetivas de concursos de Tribunais Regionais do Trabalho (TJAA / TRT-MG). Retorne estritamente o JSON válido no esquema especificado.',
      input: prompt,
      generation_config: {
        thinking_level: 'medium',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  stem: { type: 'string' },
                  options: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        letter: { type: 'string' },
                        text: { type: 'string' },
                      },
                      required: ['letter', 'text'],
                    },
                  },
                  correctLetter: { type: 'string' },
                  explanation: { type: 'string' },
                  optionNotes: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                  legalBasis: { type: 'string' },
                  difficulty: { type: 'string' },
                },
                required: [
                  'stem',
                  'options',
                  'correctLetter',
                  'explanation',
                  'optionNotes',
                  'legalBasis',
                  'difficulty',
                ],
              },
            },
          },
          required: ['questions'],
        },
      },
    }),
  );

  const parsed = JSON.parse(extractInteractionText(interaction) || '{"questions":[]}') as {
    questions?: Array<{
      stem: string;
      options: Array<{ letter: string; text: string }>;
      correctLetter: string;
      explanation: string;
      optionNotes: string[];
      legalBasis: string;
      difficulty: string;
    }>;
  };

  const validLetters = ['A', 'B', 'C', 'D', 'E'] as const;
  const nowIso = new Date().toISOString();

  const normalized = (parsed.questions ?? []).slice(0, safeCount).map((q, idx) => {
    const options = validLetters.map((letter, optIdx) => {
      const found = q.options?.find((o) => o.letter?.toUpperCase() === letter) ?? q.options?.[optIdx];
      return {
        letter,
        text: (found?.text ?? '').trim() || `Alternativa ${letter}`,
      };
    });
    const rawCorrect = (q.correctLetter || 'A').trim().toUpperCase().slice(0, 1);
    const correctLetter = (validLetters.includes(rawCorrect as (typeof validLetters)[number])
      ? rawCorrect
      : 'A') as 'A' | 'B' | 'C' | 'D' | 'E';

    return {
      id: `aiq_${input.topicId.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}_${idx + 1}`,
      topicId: input.topicId,
      stem: (q.stem ?? '').trim(),
      options,
      correctLetter,
      explanation: (q.explanation ?? '').trim(),
      optionNotes: Array.isArray(q.optionNotes) ? q.optionNotes.slice(0, 5).map(String) : [],
      legalBasis: (q.legalBasis ?? input.localizacao).trim(),
      difficulty: (q.difficulty === 'dificil' ? 'dificil' : 'media') as 'media' | 'dificil',
      groundedInHighlights: hasHighlights,
      createdAt: nowIso,
    };
  });

  return { questions: normalized };
}
