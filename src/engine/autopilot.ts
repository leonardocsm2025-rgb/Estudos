import {
  CADERNO_101,
  CANONICAL_TOPICS,
  GROUP_BY_CODE,
  MATERIAL_BY_CODE,
  QUESTIONS_BY_GROUP,
  TOPIC_BY_ID,
  TOPICS_BY_FRONT_ORDERED,
  VIDEO_LESSONS,
  calculatePhysicalPage,
} from '../data/canonicalRegistry';
import {
  ALL_FRONT_IDS,
  FRONT_METADATA,
  STANDARD_TWENTY_ROTATION,
} from '../data/canonicalRules';
import type {
  ActiveSessionPlan,
  FrontId,
  GatekeeperResult,
  QuestionRecord,
  StudyFormat,
  SyllabusTopic,
  UserStudyState,
} from '../types/study';
import { validatePrerequisiteGate } from './gatekeeper';
import { getGuidedReviewQueue, getTodaySaoPaulo } from './spacedRepetition';

export interface ParsedCommandResult {
  minutes: number;
  requestedFrontId: FrontId | null;
  requestedTarget: string | null;
  intent: 'continuar' | 'retomar_parcial' | 'focar_alvo' | 'revisar' | 'praticar';
}

const FRONT_KEYWORDS: Array<{ frontId: FrontId; regex: RegExp }> = [
  { frontId: 'direito_processual_trabalho', regex: /processo do trabalho|processual do trabalho|dpt/i },
  { frontId: 'direito_trabalho', regex: /direito do trabalho|trabalhista|clt|G27|G28/i },
  { frontId: 'lingua_portuguesa', regex: /portugu[eê]s|lp\b|crase|pontua[çc][aã]o|G14|G20/i },
  { frontId: 'nocoes_informatica', regex: /inform[aá]tica|windows|calc|writer|impress|drive|H06|G10/i },
  { frontId: 'direito_constitucional', regex: /constitucional|constitui[çc][aã]o|G32|V077/i },
  { frontId: 'direito_administrativo', regex: /administrativo|8\.112|pad\b|licita[çc]|G06|G24/i },
  { frontId: 'legislacao', regex: /legisla[çc][aã]o|lbi|13\.146|lgpd|regimento|[eé]tica|G01/i },
  { frontId: 'redacao', regex: /reda[çc][aã]o|discursiva|disserta[çc]/i },
];

export function parseCommandDeterministic(
  command: string,
  activeFronts: FrontId[],
): ParsedCommandResult {
  const cleaned = command.trim();
  const minMatch = cleaned.match(/(\d{1,3})\s*(?:min|minutos?|m\b)/i);
  const hourMatch = cleaned.match(/(\d{1,2})\s*(?:h|horas?)/i);

  let minutes = 45;
  if (minMatch) {
    minutes = Math.max(5, Math.min(240, Number(minMatch[1])));
  } else if (hourMatch) {
    minutes = Math.max(15, Math.min(240, Number(hourMatch[1]) * 60));
  }

  let requestedFrontId: FrontId | null = null;
  for (const fk of FRONT_KEYWORDS) {
    if (fk.regex.test(cleaned)) {
      requestedFrontId = fk.frontId;
      break;
    }
  }
  if (requestedFrontId && !activeFronts.includes(requestedFrontId) && activeFronts.length > 0) {
    // Allow explicit request even if outside default cycle, handled cleanly in planner
  }

  const targetMatch = cleaned.match(
    /(?:(?:p\.?\s*|pág\.?\s*|página\s*|pagina\s*)\d{1,4}\s*(?:de|do|da)?\s*[GSH]\d{2}|[GSH]\d{2}\s*(?:p\.?\s*|pág\.?\s*|pagina\s*)?\d{1,4}|M\d{3}(?:\.\d{2})?|crase|execu[çc][aã]o|agravo de peti[çc][aã]o|sucess[aã]o|reda[çc][aã]o completa|prescri[çc][aã]o intercorrente|fun[çc][oõ]es.*calc|\bpad\b)/i,
  );
  const requestedTarget = targetMatch ? targetMatch[0] : null;

  let intent: ParsedCommandResult['intent'] = 'continuar';
  if (requestedTarget) intent = 'focar_alvo';
  else if (/retomar|onde parei/i.test(cleaned)) intent = 'retomar_parcial';
  else if (/revis/i.test(cleaned)) intent = 'revisar';
  else if (/quest[õo]es|praticar|simulado/i.test(cleaned)) intent = 'praticar';

  return {
    minutes,
    requestedFrontId,
    requestedTarget,
    intent,
  };
}

export function buildCycleForActiveFronts(activeFronts: FrontId[]): FrontId[] {
  const activeSet = new Set(activeFronts);
  const filtered = STANDARD_TWENTY_ROTATION.filter((f) => activeSet.has(f));
  if (filtered.length > 0) {
    // Ensure every active front appears at least once
    for (const f of activeFronts) {
      if (!filtered.includes(f)) filtered.push(f);
    }
    return filtered;
  }
  return activeFronts.length > 0 ? [...activeFronts] : ['direito_trabalho'];
}

export function getNextEligibleFront(
  state: UserStudyState,
  overrideFrontId?: FrontId | null,
): FrontId {
  if (overrideFrontId) return overrideFrontId;
  const active = state.activeFronts.filter((f) => !state.frontCursors[f]?.paused);
  if (active.length === 0) {
    return state.activeFronts[0] ?? 'direito_trabalho';
  }

  // Prioritize any front that has a partial unfinished session waiting to be resumed
  for (const f of active) {
    const cursor = state.frontCursors[f];
    if (cursor && (cursor.resumeOriginPage !== null || cursor.resumeVideoMinute !== null || cursor.resumeNote)) {
      return f;
    }
  }

  const cycle = state.cycleOrder.length > 0 ? state.cycleOrder : active;
  for (let offset = 0; offset < cycle.length; offset++) {
    const candidate = cycle[(state.cycleTurnIndex + offset) % cycle.length];
    if (active.includes(candidate)) {
      return candidate;
    }
  }
  return active[0];
}

function resolveMaterialForTopic(
  topic: SyllabusTopic,
  frontId: FrontId,
  format: StudyFormat,
): {
  sourceLabel: string;
  materialCode: string | null;
  volumeCode: string | null;
  originPage: number | null;
  physicalPage: number | null;
  videoCode: string | null;
} {
  const frontMeta = FRONT_METADATA[frontId];
  const loc = topic.localizacao || '';

  // Informatica rule: H06 Windows 10 primary, G21 Windows 11 comparative support only
  if (frontId === 'nocoes_informatica' && (topic.groupCode === 'M015' || /H06/i.test(loc))) {
    return {
      sourceLabel:
        'H06 (Guia do Aprovado, Vol. 19) · p. 27 da parte (p. física 197, Windows 10). G21 (Vol. 17) é apoio comparativo de Windows 11.',
      materialCode: 'H06',
      volumeCode: '19',
      originPage: 27,
      physicalPage: calculatePhysicalPage('H06', 27) ?? 197,
      videoCode: 'V042',
    };
  }

  const matMatch = loc.match(/\b([GSH]\d{2})\b(?:\s*p\.?\s*(\d{1,4}))?/i);
  const videoMatch = loc.match(/\b(V\d{3})\b/i);
  const matCode = matMatch ? matMatch[1].toUpperCase() : frontMeta.entryMaterialCode;
  const mat = MATERIAL_BY_CODE[matCode];

  const originPage = matMatch?.[2]
    ? Number(matMatch[2])
    : matCode === frontMeta.entryMaterialCode && frontMeta.entryOriginPage
      ? frontMeta.entryOriginPage
      : mat
        ? mat.originStartPage
        : frontMeta.entryOriginPage;
  const physicalPage =
    mat && originPage
      ? calculatePhysicalPage(mat.code, originPage)
      : frontMeta.entryPhysicalPage;
  const volumeCode = mat?.volumeNumber ?? frontMeta.entryVolumeCode;

  const fallbackVideo =
    videoMatch?.[1]?.toUpperCase() ??
    VIDEO_LESSONS.find((v) => v.groups.includes(topic.groupCode))?.code ??
    frontMeta.entryVideoCode;

  const sourceLabel =
    format === 'video' && fallbackVideo
      ? `${fallbackVideo} (vídeo-aula para ${topic.id}) · Apoio em PDF: ${matCode}${originPage ? ` p. ${originPage} (p. física ${physicalPage ?? '—'})` : ''}`
      : mat
        ? `${mat.code} (${mat.title}, Vol. ${volumeCode}) · ${originPage ? `p. ${originPage} da parte (p. física ${physicalPage ?? '—'})` : `pp. físicas ${mat.volumeStartPage}–${mat.volumeEndPage}`}`
        : frontMeta.entrySourceDetail;

  return {
    sourceLabel,
    materialCode: mat?.code ?? (matCode.startsWith('V') ? null : matCode),
    volumeCode,
    originPage,
    physicalPage,
    videoCode: fallbackVideo,
  };
}

export function selectRecommendedQuestions(groupCode: string, limitCount = 5): QuestionRecord[] {
  const pool = QUESTIONS_BY_GROUP[groupCode] ?? [];
  return pool.slice(0, limitCount);
}

export function buildGuidedSessionPlan(
  state: UserStudyState,
  options: {
    command: string;
    minutes?: number;
    requestedFrontId?: FrontId | null;
    requestedTarget?: string | null;
    bypassGate?: boolean;
  },
): {
  gatekeeper: GatekeeperResult;
  plan: ActiveSessionPlan | null;
} {
  const parsed = parseCommandDeterministic(options.command, state.activeFronts);
  const requestedMinutes = options.minutes ?? parsed.minutes;
  const requestedTarget = options.requestedTarget ?? parsed.requestedTarget;

  // Step 1: Prerequisite Gatekeeper check whenever user requests a specific target or cursor topic
  if (requestedTarget && !options.bypassGate) {
    const gate = validatePrerequisiteGate(state, requestedTarget);
    if (!gate.allowed) {
      return { gatekeeper: gate, plan: null };
    }
  }

  const frontId = getNextEligibleFront(state, options.requestedFrontId ?? parsed.requestedFrontId);
  const cursor = state.frontCursors[frontId];
  const orderedRows = TOPICS_BY_FRONT_ORDERED[frontId] ?? [];
  const topicId =
    cursor?.currentTopicId && TOPIC_BY_ID[cursor.currentTopicId]
      ? cursor.currentTopicId
      : orderedRows[0]?.id ?? 'M067.01';
  const topic = TOPIC_BY_ID[topicId] ?? CANONICAL_TOPICS[0];
  const group = GROUP_BY_CODE[topic.groupCode];

  if (!options.bypassGate) {
    const cursorGate = validatePrerequisiteGate(state, topic.id);
    if (!cursorGate.allowed) {
      return { gatekeeper: cursorGate, plan: null };
    }
  }

  const todayStr = getTodaySaoPaulo();
  const reviewQueue = getGuidedReviewQueue(state, todayStr);
  const maxReviewSlots = requestedMinutes >= 30 ? 3 : requestedMinutes >= 15 ? 1 : 0;
  const dueReviewsIncluded = reviewQueue.allDue.slice(0, maxReviewSlots);
  const reviewMinutes = dueReviewsIncluded.length > 0
    ? Math.max(5, Math.round(requestedMinutes * 0.2))
    : 0;

  const isPartialResume = Boolean(
    cursor &&
      (cursor.resumeOriginPage !== null ||
        cursor.resumeVideoMinute !== null ||
        cursor.resumeNote),
  );

  const format = cursor?.preferredFormat ?? 'pdf';
  const resolved = resolveMaterialForTopic(topic, frontId, format);
  const effectiveOriginPage = cursor?.resumeOriginPage ?? resolved.originPage;
  const effectivePhysicalPage =
    cursor?.resumePhysicalPage ??
    (resolved.materialCode && effectiveOriginPage
      ? calculatePhysicalPage(resolved.materialCode, effectiveOriginPage)
      : resolved.physicalPage);

  const practiceMinutes = requestedMinutes >= 25 ? Math.max(8, Math.round(requestedMinutes * 0.25)) : 0;
  const coreMinutes = Math.max(5, requestedMinutes - reviewMinutes - practiceMinutes);
  const recommendedQuestions = selectRecommendedQuestions(topic.groupCode, 5);

  const blocks: ActiveSessionPlan['blocks'] = [];
  if (dueReviewsIncluded.length > 0) {
    blocks.push({
      title: `Revisão guiada (${dueReviewsIncluded.length} ponto${dueReviewsIncluded.length > 1 ? 's' : ''} devido${dueReviewsIncluded.length > 1 ? 's' : ''})`,
      minutes: reviewMinutes,
      description: 'Recordação ativa sem gabarito à vista; erro reagenda D+2 e insegurança D+3.',
    });
  }
  blocks.push({
    title: isPartialResume
      ? `Retomada exatamente de onde parou — ${topic.id}`
      : `Estudo guiado — ${topic.id}: ${topic.title}`,
    minutes: coreMinutes,
    description: `${resolved.sourceLabel}${cursor?.resumeNote ? ` · Ponto anterior: ${cursor.resumeNote}` : ''}`,
  });
  if (practiceMinutes > 0) {
    blocks.push({
      title: 'Prática de fixação obrigatória',
      minutes: practiceMinutes,
      description: `Resolver no mínimo 3 a 5 questões de ${topic.groupCode} sem olhar o gabarito antes da resposta.`,
    });
  }

  return {
    gatekeeper: {
      allowed: true,
      requestedTarget: requestedTarget ?? topic.id,
      matchedRule: null,
      missingTopicIds: [],
      missingConcepts: [],
      remediationTitle: '',
      remediationInstruction: '',
      remediationSource: '',
      priorOriginPage: null,
      priorVolumePage: null,
      priorVolumeCode: null,
      verificationPrompt: '',
    },
    plan: {
      idempotencyKey: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      requestedMinutes,
      rawCommand: options.command,
      frontId,
      topic,
      group,
      format,
      sourceLabel: resolved.sourceLabel,
      materialCode: cursor?.lastMaterialCode ?? resolved.materialCode,
      volumeCode: resolved.volumeCode,
      originPage: effectiveOriginPage,
      physicalPage: effectivePhysicalPage,
      videoCode: cursor?.resumeVideoCode ?? resolved.videoCode,
      objective: FRONT_METADATA[frontId].entrySummary,
      dueReviewsIncluded,
      recommendedQuestions,
      minPracticeTarget: Math.max(3, topic.needsPracticeCount || 3),
      isPartialResume,
      resumeNote: cursor?.resumeNote ?? null,
      blocks,
    },
  };
}

export interface ConsolidatedMetrics {
  totalUniqueTopics: number; // strictly 452
  studiedTopicsCount: number;
  retainedTopicsCount: number;
  totalSessionsCount: number;
  totalNetMinutes: number;
  totalQuestionsAttempted: number;
  totalQuestionsCorrect: number;
  accuracyPercent: number;
  dueReviewsCount: number;
  overdueReviewsCount: number;
  caderno101ValidCount: number;
  byFront: Record<
    FrontId,
    {
      frontId: FrontId;
      label: string;
      totalRows: number;
      studiedCount: number;
      retainedCount: number;
      practicedCount: number;
      netMinutes: number;
    }
  >;
  radar: {
    revisoesEmDia: boolean;
    cotaQuestoesOk: boolean;
    ordemCorreta: boolean;
    normativasConferidas: boolean;
    warnings: string[];
  };
}

export function computeConsolidatedMetrics(
  state: UserStudyState,
  todayStr = getTodaySaoPaulo(),
): ConsolidatedMetrics {
  const uniqueIds = new Set(CANONICAL_TOPICS.map((t) => t.id));
  let studiedTopicsCount = 0;
  let retainedTopicsCount = 0;
  let totalQuestionsAttempted = 0;
  let totalQuestionsCorrect = 0;

  for (const tid of uniqueIds) {
    const prog = state.topicProgress[tid];
    if (prog?.theoryStudied) studiedTopicsCount++;
    if (prog?.retained) retainedTopicsCount++;
    if (prog) {
      totalQuestionsAttempted += prog.practiceCount;
      totalQuestionsCorrect += prog.correctCount;
    }
  }

  const totalSessionsCount = state.diaryEvents.filter((e) => e.type === 'sessao').length;
  const totalNetMinutes = state.diaryEvents.reduce(
    (acc, e) => acc + (e.netMinutes ?? 0),
    0,
  );

  const reviewBucket = getGuidedReviewQueue(state, todayStr);

  const byFront = {} as ConsolidatedMetrics['byFront'];
  let lowPracticeTopics = 0;

  for (const fid of ALL_FRONT_IDS) {
    const rows = TOPICS_BY_FRONT_ORDERED[fid];
    const uniqueInFront = Array.from(new Set(rows.map((r) => r.id)));
    let studied = 0;
    let retained = 0;
    let practiced = 0;
    let netMinutes = 0;

    for (const tid of uniqueInFront) {
      const p = state.topicProgress[tid];
      if (p?.theoryStudied) {
        studied++;
        if (p.practiceCount < 3) lowPracticeTopics++;
      }
      if (p?.retained) retained++;
      if (p) {
        practiced += p.practiceCount;
        netMinutes += p.netMinutes;
      }
    }

    byFront[fid] = {
      frontId: fid,
      label: FRONT_METADATA[fid].label,
      totalRows: rows.length,
      studiedCount: studied,
      retainedCount: retained,
      practicedCount: practiced,
      netMinutes,
    };
  }

  const warnings: string[] = [];
  if (reviewBucket.atrasadas.length > 0) {
    warnings.push(
      `${reviewBucket.atrasadas.length} revisão(ões) atrasada(s) terão prioridade na próxima sessão.`,
    );
  }
  if (lowPracticeTopics > 0) {
    warnings.push(
      `${lowPracticeTopics} ponto(s) já estudado(s) ainda estão abaixo da cota mínima de 3 questões.`,
    );
  }

  return {
    totalUniqueTopics: uniqueIds.size, // 452
    studiedTopicsCount,
    retainedTopicsCount,
    totalSessionsCount,
    totalNetMinutes,
    totalQuestionsAttempted,
    totalQuestionsCorrect,
    accuracyPercent:
      totalQuestionsAttempted > 0
        ? Math.round((totalQuestionsCorrect / totalQuestionsAttempted) * 100)
        : 0,
    dueReviewsCount: reviewBucket.allDue.length,
    overdueReviewsCount: reviewBucket.atrasadas.length,
    caderno101ValidCount: CADERNO_101.filter((item) => !item.isAnnulled).length,
    byFront,
    radar: {
      revisoesEmDia: reviewBucket.atrasadas.length === 0,
      cotaQuestoesOk: lowPracticeTopics === 0,
      ordemCorreta: true,
      normativasConferidas: false,
      warnings,
    },
  };
}
