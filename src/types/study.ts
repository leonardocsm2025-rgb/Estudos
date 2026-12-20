export type FrontId =
  | 'lingua_portuguesa'
  | 'nocoes_informatica'
  | 'direito_constitucional'
  | 'direito_administrativo'
  | 'legislacao'
  | 'direito_trabalho'
  | 'direito_processual_trabalho'
  | 'redacao';

export type StudyFormat = 'pdf' | 'video' | 'misto';

export type ConfidenceLevel = 'seguro' | 'inseguro' | 'erro' | 'consulta';

export type ReviewStage = 'mesma_noite' | 'd2' | 'd7' | 'd21' | 'd45' | 'd90';

export type DiaryEventType =
  | 'sessao'
  | 'tentativa'
  | 'revisao'
  | 'correcao'
  | 'material'
  | 'duvida'
  | 'alteracao_ciclo'
  | 'redacao'
  | 'simulado'
  | 'verificacao'
  | 'migracao_edital'
  | 'reagendamento';

export interface SyllabusTopic {
  id: string;
  groupCode: string;
  primaryFrontId: FrontId;
  visibleFrontIds: FrontId[];
  title: string;
  localizacao: string;
  pratica: string;
  sharedWithFrontId: FrontId | null;
  sharedGroupCode: string | null;
  needsPracticeCount: number;
}

export interface SyllabusGroup {
  code: string;
  title: string;
  frontId: FrontId;
  frontLabel: string;
  isSharedContainer: boolean;
  cobertura: string;
  pdfApoio: string;
  catalogoVideo: string;
  guias: string;
  rotaEstudo: string;
  complemento: string;
  questoesResumo: string;
  topicIds: string[];
}

export interface FrontViewRow {
  id: string;
  groupCode: string;
  canonicalGroupCode: string;
  frontId: FrontId;
  frontLabel: string;
  title: string;
  localizacao: string;
  pratica: string;
  isSharedLink: boolean;
}

export interface AuxiliaryCode {
  id: string;
  assunto: string;
  acervo: string;
  uso: string;
}

export interface MaterialItem {
  code: string;
  type: 'gran_pdf' | 'apoio_sintetico' | 'guia_aprovado';
  title: string;
  volumeNumber: string;
  originStartPage: number;
  originEndPage: number;
  volumeStartPage: number;
  volumeEndPage: number;
  originalFileName: string;
  groups: string[];
  practiceStartOriginPage: number | null;
  practiceStartVolumePage: number | null;
  answersStartVolumePage: number | null;
  summary: string;
  granUrl: string;
}

export interface VideoLesson {
  code: string;
  lessonNumber: string;
  title: string;
  duration: string;
  trackTopic: string;
  groups: string[];
  url: string;
  frontLabel: string;
  professor: string;
}

export interface QuestionRecord {
  id: string;
  pages: string;
  year: number;
  originScope: string;
  groups: string[];
  bankCode: string;
  bankLabel: string;
  family: string;
  volumeFile: string;
}

export interface Caderno101Item {
  id: string;
  itemNumber: number;
  volume09Page: number;
  topicId: string;
  granEquivalentId: string | null;
  status: string;
  isAnnulled: boolean;
}

export interface PrerequisiteRule {
  id: string;
  targetPattern: string;
  targetLabel: string;
  requiredTopicIds: string[];
  requiredConcepts: string[];
  remediationSource: string;
  remediationTitle: string;
  remediationInstruction: string;
  verificationPrompt: string;
}

export interface ExternalVolumeInfo {
  volumeCode: string;
  fileName: string;
  physicalPages: number;
  exceedsGeminiPages: boolean;
  exceedsGeminiSize: boolean;
  role: string;
}

export interface TopicProgress {
  topicId: string;
  theoryStudied: boolean;
  theoryPartialPage: number | null;
  theoryPartialMinute: number | null;
  lastMaterialCode: string | null;
  lastOriginPage: number | null;
  lastPhysicalPage: number | null;
  practiceCount: number;
  correctCount: number;
  insecureCount: number;
  errorCount: number;
  retentionEvidences: number;
  retained: boolean;
  netMinutes: number;
  lastStudiedAt: string | null;
  sourcePending: boolean;
}

export interface ReviewHistoryEntry {
  reviewedAt: string;
  stage: ReviewStage;
  confidence: ConfidenceLevel;
  correct: boolean;
  note: string;
  earlyOrLate: 'no_prazo' | 'antecipada' | 'tardia';
}

export interface ReviewScheduleItem {
  topicId: string;
  stage: ReviewStage;
  dueDate: string; // YYYY-MM-DD in America/Sao_Paulo
  originalDueDate: string;
  learnedAt: string;
  lastReviewedAt: string | null;
  intervalDays: number;
  status: 'pendente' | 'atrasada' | 'concluida';
  lastConfidence: ConfidenceLevel | null;
  history: ReviewHistoryEntry[];
}

export interface ErrorNotebookEntry {
  id: string;
  topicId: string;
  questionId: string;
  sourceRef: string;
  cause: 'lacuna_base' | 'leitura_apressada' | 'norma_desatualizada' | 'pegadinha_banca' | 'confusao_conceitual';
  summary: string;
  decisiveRule: string;
  resolved: boolean;
  createdAt: string;
  nextReviewDate: string;
}

export interface DoubtEntry {
  id: string;
  topicId: string;
  frontId: FrontId;
  question: string;
  sourceRef: string;
  aiExplanation: string;
  resolved: boolean;
  createdAt: string;
}

export interface EssayCriterionScore {
  argumentacaoInformatividade: number; // max 15
  coerenciaCoesao: number; // max 15
  morfossintaxe: number; // max 10
  pontuacaoAcentuacaoOrtografia: number; // max 10
}

export interface EssayRecord {
  id: string;
  topicId: string;
  promptTitle: string;
  userTitle: string;
  bodyText: string;
  lineCount: number;
  durationMinutes: number;
  version: number;
  parentEssayId: string | null;
  scores: EssayCriterionScore;
  totalScore: number; // /50 (min 30)
  feedback: string;
  rewriteFocus: string;
  isEstimatedByApp: boolean;
  createdAt: string;
}

export interface DiaryEvent {
  id: string;
  idempotencyKey: string;
  type: DiaryEventType;
  schemaVersion: string;
  occurredAt: string; // ISO in America/Sao_Paulo context
  recordedAt: string;
  origin: 'usuario' | 'sessao_guiada' | 'revisao_guiada' | 'redacao' | 'importacao' | 'sistema';
  frontId?: FrontId;
  topicIds: string[];
  materialCode?: string;
  originPage?: number | null;
  physicalPage?: number | null;
  partial?: boolean;
  resumeMarker?: string;
  netMinutes?: number;
  confidence?: ConfidenceLevel;
  correctCount?: number;
  totalAttempted?: number;
  summary: string;
  payload?: Record<string, unknown>;
  syncStatus: 'sincronizado' | 'pendente_envio' | 'demo_local';
}

export interface FrontCursor {
  frontId: FrontId;
  groupIndex: number;
  topicIndexInGroup: number;
  currentTopicId: string;
  preferredFormat: StudyFormat;
  paused: boolean;
  lastMaterialCode: string | null;
  resumeOriginPage: number | null;
  resumePhysicalPage: number | null;
  resumeVideoCode: string | null;
  resumeVideoMinute: number | null;
  resumeNote: string | null;
}

export interface DriveFileMapping {
  volumeCode: string; // '06', '08'..'19'
  expectedFileName: string;
  driveFileId: string | null;
  driveFileName: string | null;
  fileSizeBytes: number | null;
  status: 'conectado' | 'nao_encontrado' | 'aguardando_autorizacao';
}

export type HighlightTag = 'regra_chave' | 'excecao' | 'prazo_artigo';

export interface PdfHighlight {
  id: string;
  topicId: string;
  materialCode: string | null;
  volumeCode: string;
  originPage: number | null;
  physicalPage: number;
  quote: string;
  note: string;
  tag: HighlightTag;
  createdAt: string;
}

export interface GeneratedWeakSpotQuestion {
  id: string;
  topicId: string;
  stem: string;
  options: {
    letter: 'A' | 'B' | 'C' | 'D' | 'E';
    text: string;
  }[];
  correctLetter: 'A' | 'B' | 'C' | 'D' | 'E';
  explanation: string;
  optionNotes: string[];
  legalBasis: string;
  difficulty: 'media' | 'dificil';
  groundedInHighlights: boolean;
  createdAt: string;
}

export interface GeneratedHandbook {
  id: string;
  topicId: string;
  title: string;
  sourcesUsed: string[];
  gapsFound: string[];
  markdownContent: string;
  createdAt: string;
}

export interface UserStudyState {
  schemaVersion: string;
  stateRevision: number;
  lastEventId: string | null;
  mode: 'real' | 'demo';
  onboardingCompleted: boolean;
  weeklyHoursTarget: number;
  activeFronts: FrontId[];
  cycleOrder: FrontId[];
  cycleTurnIndex: number;
  totalSessionsCount?: number;
  totalNetMinutes?: number;
  frontCursors: Record<FrontId, FrontCursor>;
  topicProgress: Record<string, TopicProgress>;
  reviewQueue: Record<string, ReviewScheduleItem>;
  errorNotebook: ErrorNotebookEntry[];
  doubts: DoubtEntry[];
  essays: EssayRecord[];
  handbooks: GeneratedHandbook[];
  highlights: PdfHighlight[];
  diaryEvents: DiaryEvent[];
  pendingEvents: DiaryEvent[];
  processedIdempotencyKeys: string[];
  historicalNotes: {
    id: string;
    label: string;
    detail: string;
    excludedFromMastery: boolean;
  }[];
  activeEditalMigration: {
    targetName: string;
    comparedAt: string;
    keptCount: number;
    expandedCount: number;
    alteredCount: number;
    addedCount: number;
    removedCount: number;
  } | null;
}

export interface GatekeeperResult {
  allowed: boolean;
  requestedTarget: string;
  matchedRule: PrerequisiteRule | null;
  missingTopicIds: string[];
  missingConcepts: string[];
  remediationTitle: string;
  remediationInstruction: string;
  remediationSource: string;
  priorVolumePage: number | null;
  priorOriginPage: number | null;
  priorVolumeCode: string | null;
  verificationPrompt: string;
}

export type SessionExecutionMode =
  | 'revisao_leitura_questoes'
  | 'leitura_preparatoria'
  | 'revisao_e_pratica';

export interface SessionReadingRange {
  startOriginPage: number;
  endOriginPage: number;
  startPhysicalPage: number | null;
  endPhysicalPage: number | null;
  pagesCount: number;
  minutes: number;
  sectionTitle: string;
  materialTotalOriginPages: number;
  theoryEndOriginPage: number;
  physicalExplanation: string;
  rationaleText: string;
}

export interface SessionPracticePlan {
  questionsCount: number;
  minutes: number;
  targetOriginPage: number | null;
  targetPhysicalPage: number | null;
  answersPhysicalPage: number | null;
  reasonIfSkipped: string | null;
}

export interface ActiveSessionPlan {
  idempotencyKey: string;
  requestedMinutes: number;
  rawCommand: string;
  frontId: FrontId;
  topic: SyllabusTopic;
  group: SyllabusGroup;
  format: StudyFormat;
  sourceLabel: string;
  materialCode: string | null;
  volumeCode: string | null;
  originPage: number | null;
  physicalPage: number | null;
  videoCode: string | null;
  objective: string;
  sessionMode: SessionExecutionMode;
  reviewBudgetMinutes: number;
  readingRange: SessionReadingRange | null;
  practicePlan: SessionPracticePlan | null;
  dueReviewsIncluded: ReviewScheduleItem[];
  recommendedQuestions: QuestionRecord[];
  minPracticeTarget: number;
  isPartialResume: boolean;
  resumeNote: string | null;
  blocks: {
    title: string;
    minutes: number;
    description: string;
  }[];
}

