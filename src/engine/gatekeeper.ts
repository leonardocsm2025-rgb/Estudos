import {
  GROUP_BY_CODE,
  MATERIAL_BY_CODE,
  TOPIC_BY_ID,
  TOPICS_BY_FRONT_ORDERED,
} from '../data/canonicalRegistry';
import {
  FRONT_METADATA,
  GROUP_SEQUENCE_BY_FRONT,
  MANDATORY_PREREQUISITE_RULES,
} from '../data/canonicalRules';
import type {
  FrontId,
  GatekeeperResult,
  MaterialItem,
  PrerequisiteRule,
  UserStudyState,
} from '../types/study';

export interface ParsedTargetRef {
  raw: string;
  topicId: string | null;
  groupCode: string | null;
  materialCode: string | null;
  originPage: number | null;
  physicalPage: number | null;
  frontId: FrontId | null;
}

export function parseTargetReference(rawTarget: string): ParsedTargetRef {
  const cleaned = rawTarget.trim();
  const topicMatch = cleaned.match(/\b(M\d{3}\.\d{2})\b/i);
  const groupMatch = cleaned.match(/\b(M\d{3})\b/i);
  const matPageForward = cleaned.match(/\b([GSH]\d{2})\b[^\d]{0,12}(?:p\.?\s*|pág\.?\s*|pagina\s*)?(\d{1,4})/i);
  const matPageReverse = cleaned.match(/(?:p\.?\s*|pág\.?\s*|página\s*|pagina\s*)(\d{1,4})\s*(?:de|do|da)?\s*\b([GSH]\d{2})\b/i);
  const matOnlyMatch = cleaned.match(/\b([GSH]\d{2})\b/i);

  const topicId = topicMatch ? topicMatch[1].toUpperCase() : null;
  const groupCode = groupMatch
    ? groupMatch[1].toUpperCase()
    : topicId
      ? topicId.slice(0, 4)
      : null;

  const materialCode = matPageForward
    ? matPageForward[1].toUpperCase()
    : matPageReverse
      ? matPageReverse[2].toUpperCase()
      : matOnlyMatch
        ? matOnlyMatch[1].toUpperCase()
        : null;

  const originPage = matPageForward
    ? Number(matPageForward[2])
    : matPageReverse
      ? Number(matPageReverse[1])
      : null;
  let physicalPage: number | null = null;
  let mat: MaterialItem | undefined;
  if (materialCode) {
    mat = MATERIAL_BY_CODE[materialCode];
    if (mat && originPage && originPage >= 1) {
      physicalPage = mat.volumeStartPage + originPage - 1;
    }
  }

  let frontId: FrontId | null = null;
  if (topicId && TOPIC_BY_ID[topicId]) {
    frontId = TOPIC_BY_ID[topicId].primaryFrontId;
  } else if (groupCode && GROUP_BY_CODE[groupCode]) {
    frontId = GROUP_BY_CODE[groupCode].frontId;
  } else if (mat && mat.groups.length > 0 && GROUP_BY_CODE[mat.groups[0]]) {
    frontId = GROUP_BY_CODE[mat.groups[0]].frontId;
  }

  return {
    raw: cleaned,
    topicId,
    groupCode,
    materialCode,
    originPage,
    physicalPage,
    frontId,
  };
}

function isTopicSatisfied(state: UserStudyState, topicId: string): boolean {
  const prog = state.topicProgress[topicId];
  if (!prog) return false;
  return prog.theoryStudied || prog.practiceCount >= 2;
}

function findMatchingRule(rawTarget: string, ref: ParsedTargetRef): PrerequisiteRule | null {
  const lower = rawTarget.toLowerCase();

  // Explicit page checks on G28 (e.g. G28 p. 43 -> Sucessão de empregadores)
  if (ref.materialCode === 'G28' && ref.originPage && ref.originPage >= 38) {
    return MANDATORY_PREREQUISITE_RULES.find((r) => r.id === 'RULE_G28_P43_SUCESSAO') ?? null;
  }
  // Explicit page check on G20 p. 40 -> Crase
  if (ref.materialCode === 'G20' && ref.originPage && ref.originPage >= 38) {
    return MANDATORY_PREREQUISITE_RULES.find((r) => r.id === 'RULE_CRASE') ?? null;
  }

  for (const rule of MANDATORY_PREREQUISITE_RULES) {
    const regex = new RegExp(rule.targetPattern, 'i');
    if (
      regex.test(rawTarget) ||
      (ref.topicId && regex.test(ref.topicId)) ||
      (ref.groupCode && regex.test(ref.groupCode)) ||
      regex.test(lower)
    ) {
      return rule;
    }
  }
  return null;
}

export function validatePrerequisiteGate(
  state: UserStudyState,
  requestedTarget: string,
): GatekeeperResult {
  const ref = parseTargetReference(requestedTarget);
  const matchedRule = findMatchingRule(requestedTarget, ref);

  if (matchedRule) {
    const missingTopicIds = matchedRule.requiredTopicIds.filter(
      (tid) => !isTopicSatisfied(state, tid),
    );
    if (missingTopicIds.length > 0) {
      const firstMissing = TOPIC_BY_ID[missingTopicIds[0]];
      const frontMeta = firstMissing ? FRONT_METADATA[firstMissing.primaryFrontId] : null;
      const isG28Rule = matchedRule.id === 'RULE_G28_P43_SUCESSAO';

      return {
        allowed: false,
        requestedTarget: matchedRule.targetLabel || requestedTarget,
        matchedRule,
        missingTopicIds,
        missingConcepts: matchedRule.requiredConcepts,
        remediationTitle: matchedRule.remediationTitle,
        remediationInstruction: matchedRule.remediationInstruction,
        remediationSource: matchedRule.remediationSource,
        priorOriginPage: isG28Rule ? 5 : frontMeta?.entryOriginPage ?? null,
        priorVolumePage: isG28Rule ? 1283 : frontMeta?.entryPhysicalPage ?? null,
        priorVolumeCode: isG28Rule ? '19' : frontMeta?.entryVolumeCode ?? null,
        verificationPrompt: matchedRule.verificationPrompt,
      };
    }
  }

  // Generic front sequence gate: prevent jumping ahead to a later group when the prior group in the front's pedagogical order has zero studied points
  const targetTopic = ref.topicId ? TOPIC_BY_ID[ref.topicId] : null;
  const targetFrontId = ref.frontId ?? targetTopic?.primaryFrontId ?? null;
  const targetGroupCode = ref.groupCode ?? targetTopic?.groupCode ?? null;

  if (targetFrontId && targetGroupCode) {
    const seq = GROUP_SEQUENCE_BY_FRONT[targetFrontId] ?? [];
    const targetGroupIdx = seq.indexOf(targetGroupCode);
    if (targetGroupIdx > 0) {
      const priorGroupCode = seq[targetGroupIdx - 1];
      const priorRows = TOPICS_BY_FRONT_ORDERED[targetFrontId].filter(
        (r) => r.groupCode === priorGroupCode,
      );
      const anyPriorSatisfied = priorRows.some((r) => isTopicSatisfied(state, r.id));
      if (!anyPriorSatisfied && priorRows.length > 0) {
        const firstUnstudied = priorRows[0];
        const priorGroup = GROUP_BY_CODE[priorGroupCode];
        const frontMeta = FRONT_METADATA[targetFrontId];
        return {
          allowed: false,
          requestedTarget: targetTopic
            ? `${targetTopic.id} (${targetTopic.title})`
            : requestedTarget,
          matchedRule: null,
          missingTopicIds: priorRows.slice(0, 2).map((r) => r.id),
          missingConcepts: [
            `Base anterior em ${frontMeta.label}: ${priorGroup?.title ?? priorGroupCode}`,
          ],
          remediationTitle: `Concluir alicerce anterior (${priorGroupCode}) antes de avançar para ${targetGroupCode}`,
          remediationInstruction: `Pela trilha pedagógica de ${frontMeta.label}, o grupo ${priorGroupCode} (${priorGroup?.title ?? ''}) prepara os conceitos necessários para ${targetGroupCode}. Comece por ${firstUnstudied.id} — ${firstUnstudied.title}.`,
          remediationSource: firstUnstudied.localizacao || frontMeta.entrySourceDetail,
          priorOriginPage: frontMeta.entryOriginPage,
          priorVolumePage: frontMeta.entryPhysicalPage,
          priorVolumeCode: frontMeta.entryVolumeCode,
          verificationPrompt: `Resuma em 1 ou 2 frases a ideia central de "${firstUnstudied.title}" antes de saltar para ${targetGroupCode}.`,
        };
      }
    }
  }

  return {
    allowed: true,
    requestedTarget,
    matchedRule,
    missingTopicIds: [],
    missingConcepts: [],
    remediationTitle: '',
    remediationInstruction: '',
    remediationSource: '',
    priorOriginPage: null,
    priorVolumePage: null,
    priorVolumeCode: null,
    verificationPrompt: '',
  };
}
