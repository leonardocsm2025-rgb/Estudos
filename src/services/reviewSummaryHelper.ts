import { MATERIALS_CATALOG, TOPIC_BY_ID } from '../data/canonicalRegistry';
import { FRONT_METADATA } from '../data/canonicalRules';
import { getReviewStageLabel } from '../engine/spacedRepetition';
import type {
  DriveFileMapping,
  GeneratedHandbook,
  ReviewScheduleItem,
  UserStudyState,
} from '../types/study';
import { requestCondensedReview } from './apiClient';
import {
  extractPhysicalPagesText,
  slicePhysicalPagesBase64,
} from './drivePdfService';
import {
  loadLocalReviewSummaryCache,
  saveLocalReviewSummaryEntry,
} from './sessionStorage';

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

export async function generateAndSaveCondensedReview(input: {
  state: UserStudyState;
  item: ReviewScheduleItem;
  driveMappings: DriveFileMapping[];
  onSaveHandbook?: (handbook: GeneratedHandbook) => Promise<void>;
}): Promise<{ markdownContent: string; createdAt: string }> {
  const { state, item, driveMappings, onSaveHandbook } = input;
  const topic = TOPIC_BY_ID[item.topicId];
  const frontMeta = topic ? FRONT_METADATA[topic.primaryFrontId] : null;
  const loc = topic?.localizacao ?? 'Edital verticalizado TRT3';

  let excerptText = '';
  let pdfSliceBase64: string | null = null;
  const matMatch = loc.match(/\b([GSH]\d{2})\b(?:\s*p\.?\s*(\d{1,4}))?/i);
  const matCode = matMatch?.[1]?.toUpperCase();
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

  const errorNotes = state.errorNotebook
    .filter((e) => e.topicId === item.topicId)
    .map((e) => `${e.summary} (Regra: ${e.decisiveRule})`);

  const res = await requestCondensedReview({
    topicId: item.topicId,
    topicTitle: topic?.title ?? item.topicId,
    frontLabel: frontMeta?.label ?? 'TRT-MG TJAA',
    localizacao: loc,
    stageLabel: getReviewStageLabel(item.stage),
    errorNotes,
    excerptText,
    pdfSliceBase64,
  });

  const createdAt = new Date().toISOString();
  saveLocalReviewSummaryEntry({
    topicId: item.topicId,
    markdownContent: res.summaryMarkdown,
    createdAt,
  });

  if (onSaveHandbook) {
    const safeId = `rev8020_${item.topicId.replace(/[^a-zA-Z0-9_]/g, '_')}_${Date.now()}`;
    await onSaveHandbook({
      id: safeId,
      topicId: item.topicId,
      title: `Síntese 80/20 — ${item.topicId} (${topic?.title ?? item.topicId})`.slice(0, 290),
      sourcesUsed: [loc],
      gapsFound: mat && !excerptText ? [`PDF Vol. ${mat.volumeNumber} não conectado no Drive durante a geração`] : [],
      markdownContent: res.summaryMarkdown,
      createdAt,
    });
  }

  return { markdownContent: res.summaryMarkdown, createdAt };
}
