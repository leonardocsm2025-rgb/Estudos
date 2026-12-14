import {
  CADERNO_101,
  CANONICAL_TOPICS,
  GROUP_BY_CODE,
  MATERIAL_BY_CODE,
  MATERIALS_CATALOG,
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
  MaterialItem,
  QuestionRecord,
  SessionExecutionMode,
  SessionPracticePlan,
  SessionReadingRange,
  StudyFormat,
  SyllabusTopic,
  UserStudyState,
} from '../types/study';
import { validatePrerequisiteGate } from './gatekeeper';
import { getGuidedReviewQueue, getTodaySaoPaulo } from './spacedRepetition';

export const MINUTES_PER_PAGE = 5;
export const MINUTES_PER_QUESTION = 5;
export const MINUTES_PER_REVIEW = 5;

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

  let minutes = 55;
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

/**
 * Returns true only when the user typed a free-form natural-language request
 * that the deterministic parser could not confidently resolve to a front,
 * target code/topic, or standard time/continuation phrase.
 */
export function isCommandAmbiguousForAi(
  command: string,
  parsed: ParsedCommandResult,
): boolean {
  const cleaned = command.trim();
  if (!cleaned) return false;
  if (parsed.requestedTarget || parsed.requestedFrontId) return false;

  const isStandardContinuation =
    /^(?:continuar|retomar|onde parei|revisar|revis[õo]es|praticar|quest[õo]es|estudar)?[\s.,]*(?:tenho|com|por|de)?[\s.,]*(?:\d{1,3}\s*(?:min|minutos?|h|horas?|m))?[\s.,]*$/i.test(
      cleaned,
    );
  if (isStandardContinuation) return false;

  const hasKnownActionAndTime =
    /\b(?:continuar|retomar|revisar|praticar|quest[õo]es)\b/i.test(cleaned) &&
    /\d{1,3}\s*(?:min|minutos?|h|horas?)/i.test(cleaned) &&
    cleaned.split(/\s+/).length <= 7;
  if (hasKnownActionAndTime) return false;

  return cleaned.length >= 10;
}

export function buildCycleForActiveFronts(activeFronts: FrontId[]): FrontId[] {
  const activeSet = new Set(activeFronts);
  const filtered = STANDARD_TWENTY_ROTATION.filter((f) => activeSet.has(f));
  if (filtered.length > 0) {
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

  // Prioritize only fronts that have an interrupted partial session (theoryPartialPage !== null)
  for (const f of active) {
    const cursor = state.frontCursors[f];
    const currentProg = cursor ? state.topicProgress[cursor.currentTopicId] : undefined;
    if (
      cursor &&
      ((currentProg && currentProg.theoryPartialPage !== null) || cursor.resumeVideoMinute !== null)
    ) {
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

export interface MaterialSectionItem {
  title: string;
  startPage: number;
}

export function parseMaterialSections(mat: MaterialItem): MaterialSectionItem[] {
  if (!mat.summary) return [];
  const parts = mat.summary
    .split('·')
    .map((p) => p.trim())
    .filter(Boolean);
  const items: MaterialSectionItem[] = [];
  for (const part of parts) {
    const match = part.match(/^(.*?)\s*\((\d{1,4})\)\.?$/);
    if (match) {
      const title = match[1].trim();
      const startPage = Number(match[2]);
      if (title && Number.isFinite(startPage) && startPage >= 1) {
        items.push({ title, startPage });
      }
    }
  }
  return items.sort((a, b) => a.startPage - b.startPage);
}

export function getTheoryEndOriginPage(mat: MaterialItem): number {
  if (mat.practiceStartOriginPage && mat.practiceStartOriginPage > 1) {
    return mat.practiceStartOriginPage - 1;
  }
  const sections = parseMaterialSections(mat);
  const qSection = sections.find((s) => /quest[õo]es|lista de quest[õo]es/i.test(s.title));
  if (qSection && qSection.startPage > 1) {
    return qSection.startPage - 1;
  }
  return mat.originEndPage;
}

function describeSectionsInRange(
  mat: MaterialItem,
  startOriginPage: number,
  endOriginPage: number,
): string {
  const sections = parseMaterialSections(mat).filter(
    (s) => !/quest[õo]es|refer[eê]ncias|gloss[aá]rio|anexo/i.test(s.title),
  );
  if (sections.length === 0) return mat.title;

  const overlapping: string[] = [];
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    const nextStart = sections[i + 1]?.startPage ?? getTheoryEndOriginPage(mat) + 1;
    const secEnd = Math.max(sec.startPage, nextStart - 1);
    if (sec.startPage <= endOriginPage && secEnd >= startOriginPage) {
      // Avoid duplicating pure cover title when a numbered subheading already matches
      const isGenericCover = i === 0 && sections.length > 1 && sections[1].startPage === sec.startPage;
      if (!isGenericCover) {
        overlapping.push(sec.title);
      }
    }
  }

  if (overlapping.length === 0) return mat.title;
  if (overlapping.length <= 3) return overlapping.join(' · ');
  return `${overlapping[0]} ... ${overlapping[overlapping.length - 1]}`;
}

function buildPhysicalExplanation(
  mat: MaterialItem,
  startOriginPage: number,
  startPhysicalPage: number | null,
): string {
  const offset = mat.volumeStartPage - mat.originStartPage;
  if (offset > 0 && startPhysicalPage !== null) {
    const prePages = Math.max(0, startOriginPage - 1);
    if (prePages > 0) {
      return `No PDF unificado Vol. ${mat.volumeNumber}, a apostila ${mat.code} começa na p. física ${mat.volumeStartPage} (pp. 1–${prePages} são capa/sumário ou trecho anterior; por isso p. ${startOriginPage} = p. física ${startPhysicalPage}).`;
    }
    return `No PDF unificado Vol. ${mat.volumeNumber}, a apostila ${mat.code} começa na p. física ${mat.volumeStartPage} (p. ${startOriginPage} da apostila = p. física ${startPhysicalPage}).`;
  }
  return `No Vol. ${mat.volumeNumber}, a p. ${startOriginPage} da apostila corresponde à p. física ${startPhysicalPage ?? startOriginPage}.`;
}

export function resolveMaterialCodeForTopic(
  topic: SyllabusTopic,
  frontId: FrontId,
): string | null {
  const frontMeta = FRONT_METADATA[frontId];
  if (frontId === 'nocoes_informatica' && (topic.groupCode === 'M015' || /H06/i.test(topic.localizacao || ''))) {
    return 'H06';
  }
  const locMatch = (topic.localizacao || '').match(/\b([GSH]\d{2})\b/i);
  if (locMatch) return locMatch[1].toUpperCase();

  const group = GROUP_BY_CODE[topic.groupCode];
  const routeText = `${group?.rotaEstudo ?? ''} ${group?.pdfApoio ?? ''} ${group?.cobertura ?? ''}`;
  const routeMatch = routeText.match(/\b([GSH]\d{2})\b/i);
  if (routeMatch) return routeMatch[1].toUpperCase();

  const catalogMat =
    MATERIALS_CATALOG.find((m) => m.groups.includes(topic.groupCode) && m.type === 'gran_pdf') ??
    MATERIALS_CATALOG.find((m) => m.groups.includes(topic.groupCode));
  if (catalogMat) return catalogMat.code;

  return frontMeta.entryMaterialCode.startsWith('V') ? null : frontMeta.entryMaterialCode;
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
  const resolvedCode = matMatch
    ? matMatch[1].toUpperCase()
    : resolveMaterialCodeForTopic(topic, frontId) ?? frontMeta.entryMaterialCode;
  const mat = MATERIAL_BY_CODE[resolvedCode];

  const firstContentSection = mat ? parseMaterialSections(mat)[0] : undefined;
  const originPage = matMatch?.[2]
    ? Number(matMatch[2])
    : resolvedCode === frontMeta.entryMaterialCode && frontMeta.entryOriginPage
      ? frontMeta.entryOriginPage
      : firstContentSection?.startPage ?? (mat ? mat.originStartPage : frontMeta.entryOriginPage);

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
      ? `${fallbackVideo} (vídeo-aula para ${topic.id}) · Apoio em PDF: ${resolvedCode}${originPage ? ` p. ${originPage} (p. física ${physicalPage ?? '—'})` : ''}`
      : mat
        ? `${mat.code} (${mat.title}, Vol. ${volumeCode}) · ${originPage ? `p. ${originPage} da parte (p. física ${physicalPage ?? '—'})` : `pp. físicas ${mat.volumeStartPage}–${mat.volumeEndPage}`}`
        : frontMeta.entrySourceDetail;

  return {
    sourceLabel,
    materialCode: mat?.code ?? (resolvedCode.startsWith('V') ? null : resolvedCode),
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
  const maxReviewSlots =
    requestedMinutes >= 15 && reviewQueue.allDue.length > 0
      ? Math.min(
          3,
          reviewQueue.allDue.length,
          Math.max(1, Math.floor((requestedMinutes * 0.3) / MINUTES_PER_REVIEW)),
        )
      : 0;
  const dueReviewsIncluded = reviewQueue.allDue.slice(0, maxReviewSlots);
  const reviewBudgetMinutes = dueReviewsIncluded.length * MINUTES_PER_REVIEW;

  const currentTopicProg = state.topicProgress[topic.id];
  const isPartialResume = Boolean(
    currentTopicProg?.theoryPartialPage !== null && currentTopicProg?.theoryPartialPage !== undefined,
  );

  const format = cursor?.preferredFormat ?? 'pdf';
  const resolved = resolveMaterialForTopic(topic, frontId, format);
  const activeMatCode = resolved.materialCode ?? cursor?.lastMaterialCode ?? null;
  const mat = activeMatCode ? MATERIAL_BY_CODE[activeMatCode] : undefined;

  const canReuseCursorPage =
    cursor?.resumeOriginPage !== null &&
    cursor?.resumeOriginPage !== undefined &&
    (!cursor.lastMaterialCode || !activeMatCode || cursor.lastMaterialCode === activeMatCode);

  const effectiveOriginPage = canReuseCursorPage
    ? cursor!.resumeOriginPage!
    : resolved.originPage;

  const effectivePhysicalPage =
    mat && effectiveOriginPage
      ? calculatePhysicalPage(mat.code, effectiveOriginPage)
      : canReuseCursorPage && cursor?.resumePhysicalPage
        ? cursor.resumePhysicalPage
        : resolved.physicalPage;

  const remainingMinutes = Math.max(5, requestedMinutes - reviewBudgetMinutes);
  const totalFiveMinUnits = Math.max(1, Math.floor(remainingMinutes / 5));
  const remainderBuffer = Math.max(0, remainingMinutes - totalFiveMinUnits * 5);

  let sessionMode: SessionExecutionMode = 'revisao_leitura_questoes';
  let readingRange: SessionReadingRange | null = null;
  let practicePlan: SessionPracticePlan | null = null;

  if (format !== 'video' && mat && effectiveOriginPage !== null) {
    const theoryEndOriginPage = getTheoryEndOriginPage(mat);
    const alreadyReadAllTheory =
      Boolean(currentTopicProg?.theoryStudied) || effectiveOriginPage > theoryEndOriginPage;

    if (alreadyReadAllTheory) {
      sessionMode = 'revisao_e_pratica';
      const questionsCount = Math.max(1, totalFiveMinUnits);
      practicePlan = {
        questionsCount,
        minutes: remainingMinutes,
        targetOriginPage: mat.practiceStartOriginPage,
        targetPhysicalPage: mat.practiceStartVolumePage,
        answersPhysicalPage: mat.answersStartVolumePage,
        reasonIfSkipped: null,
      };
    } else {
      const pagesLeftInTheory = Math.max(1, theoryEndOriginPage - effectiveOriginPage + 1);
      const sections = parseMaterialSections(mat).filter(
        (s) => !/quest[õo]es|refer[eê]ncias|gloss[aá]rio|anexo/i.test(s.title),
      );
      const nextSection = sections.find((s) => s.startPage > effectiveOriginPage);
      const sectionEndPage = nextSection ? nextSection.startPage - 1 : theoryEndOriginPage;
      const pagesToFinishSection = Math.max(1, sectionEndPage - effectiveOriginPage + 1);
      const canFinishSection = totalFiveMinUnits >= pagesToFinishSection + 3;

      // Ensure the chapter or section is studied in its entirety before practice questions are introduced
      const needsPreparatoryReading =
        !canFinishSection ||
        (totalFiveMinUnits < 5 && pagesLeftInTheory >= totalFiveMinUnits) ||
        (pagesToFinishSection >= 4 && pagesLeftInTheory >= totalFiveMinUnits);

      if (needsPreparatoryReading) {
        sessionMode = 'leitura_preparatoria';
        const pagesToRead = Math.min(pagesLeftInTheory, Math.min(pagesToFinishSection, totalFiveMinUnits));
        const readingMinutes = pagesToRead * MINUTES_PER_PAGE + remainderBuffer;
        const endOriginPage = effectiveOriginPage + pagesToRead - 1;
        const startPhysicalPage = calculatePhysicalPage(mat.code, effectiveOriginPage);
        const endPhysicalPage = calculatePhysicalPage(mat.code, endOriginPage);
        const sectionTitle = describeSectionsInRange(mat, effectiveOriginPage, endOriginPage);

        readingRange = {
          startOriginPage: effectiveOriginPage,
          endOriginPage,
          startPhysicalPage,
          endPhysicalPage,
          pagesCount: pagesToRead,
          minutes: readingMinutes,
          sectionTitle,
          materialTotalOriginPages: mat.originEndPage,
          theoryEndOriginPage,
          physicalExplanation: buildPhysicalExplanation(
            mat,
            effectiveOriginPage,
            startPhysicalPage,
          ),
          rationaleText: `Leitura integral de base (${pagesToRead} págs × 5 min = ${readingMinutes} min). O conteúdo do capítulo/parte deve ser estudado em sua totalidade antes de iniciar a bateria de questões.`,
        };

        const leftoverUnits = Math.max(0, totalFiveMinUnits - pagesToRead);
        if (canFinishSection && leftoverUnits >= 3) {
          const pMinutes = leftoverUnits * MINUTES_PER_QUESTION;
          sessionMode = 'revisao_leitura_questoes';
          practicePlan = {
            questionsCount: leftoverUnits,
            minutes: pMinutes,
            targetOriginPage: mat.practiceStartOriginPage,
            targetPhysicalPage: mat.practiceStartVolumePage,
            answersPhysicalPage: mat.answersStartVolumePage,
            reasonIfSkipped: null,
          };
        } else {
          practicePlan = {
            questionsCount: 0,
            minutes: 0,
            targetOriginPage: mat.practiceStartOriginPage,
            targetPhysicalPage: mat.practiceStartVolumePage,
            answersPhysicalPage: mat.answersStartVolumePage,
            reasonIfSkipped: `Estudo integral da teoria (${sectionTitle}): dedicamos ${readingMinutes} min à leitura até a p. ${endOriginPage} para absorver todo o capítulo antes de resolver as questões.`,
          };
        }
      } else {
        sessionMode = 'revisao_leitura_questoes';
        const idealPracticeUnits = Math.max(
          3,
          Math.min(6, Math.round(totalFiveMinUnits * 0.45)),
        );
        const maxReadingUnits = Math.max(1, totalFiveMinUnits - idealPracticeUnits);
        const pagesToRead = Math.min(pagesLeftInTheory, maxReadingUnits);
        const readingMinutes = pagesToRead * MINUTES_PER_PAGE + remainderBuffer;
        const practiceMinutes = Math.max(0, remainingMinutes - readingMinutes);
        const questionsCount = Math.floor(practiceMinutes / MINUTES_PER_QUESTION);
        const endOriginPage = effectiveOriginPage + pagesToRead - 1;
        const startPhysicalPage = calculatePhysicalPage(mat.code, effectiveOriginPage);
        const endPhysicalPage = calculatePhysicalPage(mat.code, endOriginPage);
        const sectionTitle = describeSectionsInRange(mat, effectiveOriginPage, endOriginPage);

        readingRange = {
          startOriginPage: effectiveOriginPage,
          endOriginPage,
          startPhysicalPage,
          endPhysicalPage,
          pagesCount: pagesToRead,
          minutes: readingMinutes,
          sectionTitle,
          materialTotalOriginPages: mat.originEndPage,
          theoryEndOriginPage,
          physicalExplanation: buildPhysicalExplanation(
            mat,
            effectiveOriginPage,
            startPhysicalPage,
          ),
          rationaleText: `${pagesToRead} página${pagesToRead > 1 ? 's' : ''} a 5 min/pág (${readingMinutes} min) + ${questionsCount} questões a 5 min/questão (${practiceMinutes} min).`,
        };

        practicePlan = {
          questionsCount,
          minutes: practiceMinutes,
          targetOriginPage: mat.practiceStartOriginPage,
          targetPhysicalPage: mat.practiceStartVolumePage,
          answersPhysicalPage: mat.answersStartVolumePage,
          reasonIfSkipped: null,
        };
      }
    }
  } else {
    // Video or normative text flow without page-by-page PDF reading
    sessionMode = 'revisao_leitura_questoes';
    const practiceUnits = totalFiveMinUnits >= 5 ? Math.max(3, Math.round(totalFiveMinUnits * 0.35)) : 0;
    const practiceMinutes = practiceUnits * MINUTES_PER_QUESTION;
    if (practiceUnits > 0) {
      practicePlan = {
        questionsCount: practiceUnits,
        minutes: practiceMinutes,
        targetOriginPage: mat?.practiceStartOriginPage ?? null,
        targetPhysicalPage: mat?.practiceStartVolumePage ?? null,
        answersPhysicalPage: mat?.answersStartVolumePage ?? null,
        reasonIfSkipped: null,
      };
    }
  }

  const practiceQuestionLimit = Math.max(3, practicePlan?.questionsCount ?? 5);
  const recommendedQuestions = selectRecommendedQuestions(topic.groupCode, practiceQuestionLimit);

  const blocks: ActiveSessionPlan['blocks'] = [];
  if (dueReviewsIncluded.length > 0) {
    blocks.push({
      title: `Revisão guiada (${dueReviewsIncluded.length} ponto${dueReviewsIncluded.length > 1 ? 's' : ''})`,
      minutes: reviewBudgetMinutes,
      description: 'Recordação ativa sem gabarito à vista (~5 min por revisão devida).',
    });
  }
  if (readingRange) {
    blocks.push({
      title: isPartialResume
        ? `Retomada de leitura — ${activeMatCode} pp. ${readingRange.startOriginPage}–${readingRange.endOriginPage}`
        : `Leitura guiada — ${activeMatCode} pp. ${readingRange.startOriginPage}–${readingRange.endOriginPage}`,
      minutes: readingRange.minutes,
      description: `${readingRange.sectionTitle} · pp. físicas ${readingRange.startPhysicalPage ?? '—'}–${readingRange.endPhysicalPage ?? '—'} (Vol. ${resolved.volumeCode ?? '—'}) · 5 min/pág.`,
    });
  } else {
    const coreMinutes = Math.max(5, remainingMinutes - (practicePlan?.minutes ?? 0));
    blocks.push({
      title: `Estudo guiado — ${topic.id}: ${topic.title}`,
      minutes: coreMinutes,
      description: resolved.sourceLabel,
    });
  }
  if (practicePlan && practicePlan.questionsCount > 0) {
    blocks.push({
      title: `Questões de fixação (${practicePlan.questionsCount} questões)`,
      minutes: practicePlan.minutes,
      description: practicePlan.targetPhysicalPage
        ? `Abrir ${activeMatCode} p. ${practicePlan.targetOriginPage} (p. física ${practicePlan.targetPhysicalPage}) sem consultar o gabarito antes.`
        : `Resolver ${practicePlan.questionsCount} questões de ${topic.groupCode} (~5 min/questão) sem olhar o gabarito.`,
    });
  } else if (practicePlan?.reasonIfSkipped) {
    blocks.push({
      title: 'Questões após concluir base teórica',
      minutes: 0,
      description: practicePlan.reasonIfSkipped,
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
      materialCode: activeMatCode,
      volumeCode: resolved.volumeCode,
      originPage: effectiveOriginPage,
      physicalPage: effectivePhysicalPage,
      videoCode: cursor?.resumeVideoCode ?? resolved.videoCode,
      objective: FRONT_METADATA[frontId].entrySummary,
      sessionMode,
      reviewBudgetMinutes,
      readingRange,
      practicePlan,
      dueReviewsIncluded,
      recommendedQuestions,
      minPracticeTarget: Math.max(
        practicePlan?.questionsCount ?? 0,
        topic.needsPracticeCount || 3,
      ),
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

  const loadedSessionsCount = state.diaryEvents.filter((e) => e.type === 'sessao').length;
  const loadedNetMinutes = state.diaryEvents.reduce(
    (acc, e) => acc + (e.netMinutes ?? 0),
    0,
  );
  const totalSessionsCount = Math.max(loadedSessionsCount, state.totalSessionsCount ?? 0);
  const totalNetMinutes = Math.max(loadedNetMinutes, state.totalNetMinutes ?? 0);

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
