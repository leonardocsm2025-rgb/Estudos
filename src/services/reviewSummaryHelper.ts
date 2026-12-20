import { MATERIALS_CATALOG, TOPIC_BY_ID } from '../data/canonicalRegistry';
import { FRONT_METADATA } from '../data/canonicalRules';
import { getReviewStageLabel } from '../engine/spacedRepetition';
import type {
  DriveFileMapping,
  GeneratedHandbook,
  GeneratedWeakSpotQuestion,
  ReviewScheduleItem,
  UserStudyState,
} from '../types/study';
import {
  requestCondensedReviewStream,
  requestWeakSpotQuestions,
} from './apiClient';
import {
  extractPhysicalPagesText,
  slicePhysicalPagesBase64,
} from './drivePdfService';
import {
  loadLocalReviewSummaryCache,
  saveLocalGeneratedQuestionsForTopic,
  saveLocalReviewSummaryEntry,
} from './sessionStorage';

import {
  countCanonicalQuestionsForTopic,
  getHighlightsForTopic,
  toHighlightPromptItems,
} from '../engine/studyHelpers';

export {
  countCanonicalQuestionsForTopic,
  getHighlightsForTopic,
  toHighlightPromptItems,
};

export function findSavedCondensedReview(
  state: UserStudyState,
  topicId: string,
): { markdownContent: string; createdAt: string; source: 'firestore' | 'local' } | null {
  const savedHb = state.handbooks.find(
    (h) => h.id.startsWith('rev8020_') && h.topicId === topicId,
  );
  if (savedHb) {
    return {
      markdownContent: savedHb.markdownContent,
      createdAt: savedHb.createdAt,
      source: 'firestore',
    };
  }
  const localCache = loadLocalReviewSummaryCache();
  const local = localCache[topicId];
  if (local) {
    return {
      markdownContent: local.markdownContent,
      createdAt: local.createdAt,
      source: 'local',
    };
  }
  return null;
}

async function resolveTopicPdfContext(
  topicId: string,
  driveMappings: DriveFileMapping[],
): Promise<{
  loc: string;
  matCode: string | null;
  volumeNumber: string | null;
  excerptText: string;
  pdfSliceBase64: string | null;
}> {
  const topic = TOPIC_BY_ID[topicId];
  const loc = topic?.localizacao ?? 'Edital verticalizado TRT3';

  let excerptText = '';
  let pdfSliceBase64: string | null = null;
  const matMatch = loc.match(/\b([GSH]\d{2})\b(?:\s*p\.?\s*(\d{1,4}))?/i);
  const matCode = matMatch?.[1]?.toUpperCase() ?? null;
  const mat = matCode ? MATERIALS_CATALOG.find((m) => m.code === matCode) : undefined;
  const originPage = matMatch?.[2] ? Number(matMatch[2]) : mat?.originStartPage ?? null;
  const physicalPage =
    mat && originPage ? mat.volumeStartPage + originPage - 1 : mat?.volumeStartPage ?? null;

  if (mat && physicalPage) {
    const mapping = driveMappings.find((m) => m.volumeCode === mat.volumeNumber);
    if (mapping?.status === 'conectado') {
      excerptText = await extractPhysicalPagesText(
        mat.volumeNumber,
        physicalPage,
        physicalPage + 3,
        driveMappings,
      ).catch(() => '');
      if (excerptText.trim().length < 250) {
        pdfSliceBase64 = await slicePhysicalPagesBase64(
          mat.volumeNumber,
          physicalPage,
          physicalPage + 2,
          driveMappings,
        );
      }
    }
  }

  return {
    loc,
    matCode,
    volumeNumber: mat?.volumeNumber ?? null,
    excerptText,
    pdfSliceBase64,
  };
}

export async function generateAndSaveCondensedReview(input: {
  state: UserStudyState;
  item?: ReviewScheduleItem;
  topicId?: string;
  stageLabelOverride?: string;
  driveMappings: DriveFileMapping[];
  onSaveHandbook?: (handbook: GeneratedHandbook) => Promise<void>;
  onStreamDelta?: (accumulatedMarkdown: string) => void;
}): Promise<{ markdownContent: string; createdAt: string; highlightsUsedCount: number }> {
  const { state, item, driveMappings, onSaveHandbook, onStreamDelta } = input;
  const topicId = input.topicId ?? item?.topicId ?? '';
  const topic = TOPIC_BY_ID[topicId];
  const frontMeta = topic ? FRONT_METADATA[topic.primaryFrontId] : null;

  const pdfCtx = await resolveTopicPdfContext(topicId, driveMappings);
  const topicHighlights = getHighlightsForTopic(state, topicId, pdfCtx.matCode);
  const highlightItems = toHighlightPromptItems(topicHighlights);

  const errorNotes = state.errorNotebook
    .filter((e) => e.topicId === topicId)
    .map((e) => `${e.summary} (Regra: ${e.decisiveRule})`);

  const res = await requestCondensedReviewStream(
    {
      topicId,
      topicTitle: topic?.title ?? topicId,
      frontLabel: frontMeta?.label ?? 'TRT-MG TJAA',
      localizacao: pdfCtx.loc,
      stageLabel:
        input.stageLabelOverride ??
        (item ? getReviewStageLabel(item.stage) : 'Resumo & Memorização 80/20'),
      errorNotes,
      highlights: highlightItems,
      excerptText: pdfCtx.excerptText,
      pdfSliceBase64: pdfCtx.pdfSliceBase64,
    },
    (acc) => onStreamDelta?.(acc),
  );

  const createdAt = new Date().toISOString();
  saveLocalReviewSummaryEntry({
    topicId,
    markdownContent: res.summaryMarkdown,
    createdAt,
  });

  if (onSaveHandbook) {
    const safeId = `rev8020_${topicId.replace(/[^a-zA-Z0-9_]/g, '_')}_${Date.now()}`;
    const sourcesUsed = [pdfCtx.loc];
    if (highlightItems.length > 0) {
      sourcesUsed.unshift(`${highlightItems.length} grifo(s) prioritário(s) do aluno no PDF`);
    }
    await onSaveHandbook({
      id: safeId,
      topicId,
      title: `Síntese 80/20 — ${topicId} (${topic?.title ?? topicId})`.slice(0, 290),
      sourcesUsed,
      gapsFound:
        pdfCtx.volumeNumber && !pdfCtx.excerptText && highlightItems.length === 0
          ? [`PDF Vol. ${pdfCtx.volumeNumber} não conectado no Drive durante a geração`]
          : [],
      markdownContent: res.summaryMarkdown,
      createdAt,
    });
  }

  return {
    markdownContent: res.summaryMarkdown,
    createdAt,
    highlightsUsedCount: highlightItems.length,
  };
}

export async function generateWeakSpotQuestionsForTopic(input: {
  state: UserStudyState;
  topicId: string;
  driveMappings: DriveFileMapping[];
  reason?: string;
  count?: number;
}): Promise<GeneratedWeakSpotQuestion[]> {
  const { state, topicId, driveMappings, reason, count = 3 } = input;
  const topic = TOPIC_BY_ID[topicId];
  const frontMeta = topic ? FRONT_METADATA[topic.primaryFrontId] : null;
  const pdfCtx = await resolveTopicPdfContext(topicId, driveMappings);
  const topicHighlights = getHighlightsForTopic(state, topicId, pdfCtx.matCode);

  const errorNotes = state.errorNotebook
    .filter((e) => e.topicId === topicId)
    .map((e) => `${e.summary} (Regra: ${e.decisiveRule})`);

  const res = await requestWeakSpotQuestions({
    topicId,
    topicTitle: topic?.title ?? topicId,
    frontLabel: frontMeta?.label ?? 'TRT-MG TJAA',
    localizacao: pdfCtx.loc,
    reason,
    count,
    errorNotes,
    highlights: toHighlightPromptItems(topicHighlights),
    excerptText: pdfCtx.excerptText,
  });

  if (res.questions.length > 0) {
    saveLocalGeneratedQuestionsForTopic(topicId, res.questions);
  }
  return res.questions;
}
