import { QUESTION_RECORDS, TOPIC_BY_ID } from '../data/canonicalRegistry';
import type { PdfHighlight, UserStudyState } from '../types/study';
import type { HighlightPromptItem } from '../services/apiClient';

export function getHighlightsForTopic(
  state: UserStudyState,
  topicId: string,
  materialCode?: string | null,
): PdfHighlight[] {
  return state.highlights.filter(
    (h) =>
      h.topicId === topicId ||
      (materialCode && h.materialCode && h.materialCode === materialCode),
  );
}

export function toHighlightPromptItems(highlights: PdfHighlight[]): HighlightPromptItem[] {
  return highlights.slice(0, 18).map((h) => ({
    quote: h.quote,
    tag: h.tag,
    note: h.note || undefined,
    pageRef: `${h.materialCode ?? `Vol. ${h.volumeCode}`} p.${h.originPage ?? h.physicalPage}`,
  }));
}

export function countCanonicalQuestionsForTopic(topicId: string): number {
  const topic = TOPIC_BY_ID[topicId];
  if (!topic) return 0;
  return QUESTION_RECORDS.filter(
    (q) =>
      q.groups.includes(topic.groupCode) ||
      (topic.sharedGroupCode ? q.groups.includes(topic.sharedGroupCode) : false),
  ).length;
}
