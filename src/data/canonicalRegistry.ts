import syllabusJson from './generated/syllabus.json';
import catalogJson from './generated/catalog.json';
import questionsJson from './generated/questions.json';
import ingestionReportJson from './generated/ingestionReport.json';
import { GROUP_SEQUENCE_BY_FRONT } from './canonicalRules';
import type {
  AuxiliaryCode,
  Caderno101Item,
  FrontId,
  FrontViewRow,
  MaterialItem,
  QuestionRecord,
  SyllabusGroup,
  SyllabusTopic,
  VideoLesson,
} from '../types/study';

export const CANONICAL_GROUPS = syllabusJson.groups as SyllabusGroup[];
export const SHARED_GROUP_VIEWS = syllabusJson.groupViewLinks as SyllabusGroup[];
export const CANONICAL_TOPICS = syllabusJson.topics as SyllabusTopic[];
export const FRONT_VIEW_ROWS = syllabusJson.frontViews as FrontViewRow[];
export const AUXILIARY_CODES = syllabusJson.auxiliaryCodes as AuxiliaryCode[];
export const NORMATIVE_ALERTS = syllabusJson.normativeAlerts as { pontos: string; descricao: string }[];
export const GAP_REFERENCES = syllabusJson.gapReferences as { id: string; referencia: string }[];
export const PRIORITY_SEARCHES = syllabusJson.prioritySearches as { grupo: string; subconjunto: string; orientacao: string }[];

export const MATERIALS_CATALOG = catalogJson.materials as MaterialItem[];
export const WEEKLY_GUIDES = catalogJson.weeklyGuides as {
  code: string;
  title: string;
  entries: {
    volumePage: number;
    subject: string;
    lessonNumbers: string;
    groups: string[];
    application: string;
  }[];
}[];
export const VIDEO_LESSONS = catalogJson.videos as VideoLesson[];

export const CADERNO_101 = questionsJson.caderno101 as Caderno101Item[];
export const LBI_ITEMS = questionsJson.lbiItems as {
  id: string;
  pdfCode: string;
  originPage: number;
  volume18Page: number;
  banca: string;
  year: number;
}[];
export const SPECIFIC_LOCATORS = questionsJson.specificLocators as {
  topicId: string;
  count: number;
  examples: string;
}[];
export const INCIDENCE_SERIES = questionsJson.incidenceSeries as {
  title: string;
  denominatorNote: string;
  rows: {
    tema: string;
    estoque: number;
    frequenciaBruta: string;
    indiceRecencia: string;
  }[];
}[];
export const QUESTION_RECORDS = questionsJson.questionRecords as QuestionRecord[];

export const INGESTION_REPORT = ingestionReportJson;

// Fast lookup maps
export const TOPIC_BY_ID: Record<string, SyllabusTopic> = Object.fromEntries(
  CANONICAL_TOPICS.map((t) => [t.id, t]),
);

export const GROUP_BY_CODE: Record<string, SyllabusGroup> = Object.fromEntries(
  [...CANONICAL_GROUPS, ...SHARED_GROUP_VIEWS].map((g) => [g.code, g]),
);

export const MATERIAL_BY_CODE: Record<string, MaterialItem> = Object.fromEntries(
  MATERIALS_CATALOG.map((m) => [m.code, m]),
);

export const VIDEO_BY_CODE: Record<string, VideoLesson> = Object.fromEntries(
  VIDEO_LESSONS.map((v) => [v.code, v]),
);

export const QUESTIONS_BY_GROUP: Record<string, QuestionRecord[]> = (() => {
  const map: Record<string, QuestionRecord[]> = {};
  for (const q of QUESTION_RECORDS) {
    for (const g of q.groups) {
      if (!map[g]) map[g] = [];
      map[g].push(q);
    }
  }
  return map;
})();

export const TOPICS_BY_FRONT_ORDERED: Record<FrontId, FrontViewRow[]> = (() => {
  const grouped: Record<FrontId, FrontViewRow[]> = {
    lingua_portuguesa: [],
    nocoes_informatica: [],
    direito_constitucional: [],
    direito_administrativo: [],
    legislacao: [],
    direito_trabalho: [],
    direito_processual_trabalho: [],
    redacao: [],
  };

  for (const frontId of Object.keys(grouped) as FrontId[]) {
    const seq = GROUP_SEQUENCE_BY_FRONT[frontId];
    const rank = new Map(seq.map((code, idx) => [code, idx]));
    grouped[frontId] = FRONT_VIEW_ROWS.filter((r) => r.frontId === frontId).sort((a, b) => {
      const ra = rank.get(a.groupCode) ?? 999;
      const rb = rank.get(b.groupCode) ?? 999;
      if (ra !== rb) return ra - rb;
      return a.id.localeCompare(b.id);
    });
  }
  return grouped;
})();

export function calculatePhysicalPage(materialCode: string, originPage: number): number | null {
  const mat = MATERIAL_BY_CODE[materialCode];
  if (!mat) return null;
  return mat.volumeStartPage + originPage - 1;
}

export function extractOriginPageFromPhysical(materialCode: string, physicalPage: number): number | null {
  const mat = MATERIAL_BY_CODE[materialCode];
  if (!mat) return null;
  const originPage = physicalPage - mat.volumeStartPage + 1;
  return originPage >= 1 ? originPage : null;
}
