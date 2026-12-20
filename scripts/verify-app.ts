import assert from 'node:assert/strict';
import {
  CADERNO_101,
  INGESTION_REPORT,
  calculatePhysicalPage,
} from '../src/data/canonicalRegistry';
import {
  buildGuidedSessionPlan,
  computeConsolidatedMetrics,
  isCommandAmbiguousForAi,
  parseCommandDeterministic,
} from '../src/engine/autopilot';
import {
  addPdfHighlight,
  applyDiaryEvent,
  createSimpleEvent,
  createZeroState,
  removePdfHighlight,
} from '../src/engine/diaryReducer';
import { validatePrerequisiteGate } from '../src/engine/gatekeeper';
import {
  addDaysSaoPaulo,
  applyReviewOutcome,
  scheduleInitialReview,
} from '../src/engine/spacedRepetition';
import { computeEstudeiAnalytics } from '../src/engine/analytics';
import {
  countCanonicalQuestionsForTopic,
  getHighlightsForTopic,
  toHighlightPromptItems,
} from '../src/engine/studyHelpers';
import { CANONICAL_TOPICS } from '../src/data/canonicalRegistry';

console.log('1) Verificando base canônica e início do zero...');
assert.equal(INGESTION_REPORT.totals.uniqueTopicIds, 452);
assert.equal(INGESTION_REPORT.totals.canonicalGroups, 123);
assert.equal(INGESTION_REPORT.totals.sharedLinks, 35);
assert.equal(INGESTION_REPORT.totals.frontViewRows, 487);
assert.equal(INGESTION_REPORT.totals.videos, 473);
assert.equal(INGESTION_REPORT.totals.uniqueQuestionIds, 2615);

const zero = createZeroState('demo');
zero.onboardingCompleted = true;
const zeroMetrics = computeConsolidatedMetrics(zero, '2026-12-14');
assert.equal(zeroMetrics.totalUniqueTopics, 452);
assert.equal(zeroMetrics.studiedTopicsCount, 0);
assert.equal(zeroMetrics.totalSessionsCount, 0);
assert.equal(zeroMetrics.dueReviewsCount, 0);
assert.equal(zero.historicalNotes.every((h) => h.excludedFromMastery), true);

console.log('2) Verificando localizador físico e regra Windows 10 (H06) vs G21...');
assert.equal(calculatePhysicalPage('G27', 7), 1187);
assert.equal(calculatePhysicalPage('H06', 27), 197);
assert.equal(calculatePhysicalPage('G28', 43), 1321);
assert.equal(calculatePhysicalPage('G28', 5), 1283);

const infoPlan = buildGuidedSessionPlan(zero, {
  command: 'Continuar. Tenho 45 minutos em Informática',
  requestedFrontId: 'nocoes_informatica',
});
assert.equal(infoPlan.gatekeeper.allowed, true);
assert.equal(infoPlan.plan?.materialCode, 'H06');
assert.equal(infoPlan.plan?.physicalPage, 197);

console.log('3) Verificando "Continuar. Tenho 45 minutos", parada parcial e retomada...');
const cmd45 = buildGuidedSessionPlan(zero, {
  command: 'Continuar. Tenho 45 minutos',
});
assert.equal(cmd45.gatekeeper.allowed, true);
assert.equal(cmd45.plan?.requestedMinutes, 45);
assert.equal(cmd45.plan?.frontId, 'direito_trabalho');
assert.equal(cmd45.plan?.topic.id, 'M067.01');
assert.equal(cmd45.plan?.physicalPage, 1187);

// Simulate partial close at 10 min on G27 p. 8 (physical 1188)
const partialKey = 'sess_demo_parcial_10min';
const partialEvent = createSimpleEvent({
  idempotencyKey: partialKey,
  type: 'sessao',
  occurredAt: '2026-12-14T10:15:00.000Z',
  origin: 'sessao_guiada',
  frontId: 'direito_trabalho',
  topicIds: ['M067.01'],
  materialCode: 'G27',
  originPage: 8,
  physicalPage: 1188,
  partial: true,
  resumeMarker: 'Parou aos 10 min na p. 8 (p. física 1188)',
  netMinutes: 10,
  confidence: 'seguro',
  summary: 'Sessão parcial G27 p. 8 (10 min)',
});

const afterPartial1 = applyDiaryEvent(zero, partialEvent);
assert.equal(afterPartial1.wasDuplicate, false);
assert.equal(afterPartial1.nextState.topicProgress['M067.01'].theoryStudied, false);
assert.equal(afterPartial1.nextState.frontCursors.direito_trabalho.resumeOriginPage, 8);
assert.equal(afterPartial1.nextState.frontCursors.direito_trabalho.resumePhysicalPage, 1188);

// Idempotency check on resubmission of exact same key
const afterPartialDup = applyDiaryEvent(afterPartial1.nextState, partialEvent);
assert.equal(afterPartialDup.wasDuplicate, true);
assert.equal(afterPartialDup.nextState.diaryEvents.length, 1);

// Resuming "Continuar. Tenho 45 minutos" picks up partial session at p. 8 (physical 1188)
const resumePlan = buildGuidedSessionPlan(afterPartial1.nextState, {
  command: 'Continuar. Tenho 45 minutos',
});
assert.equal(resumePlan.plan?.isPartialResume, true);
assert.equal(resumePlan.plan?.originPage, 8);
assert.equal(resumePlan.plan?.physicalPage, 1188);

console.log('4) Verificando bloqueios de pré-requisito (G28 p. 43, Crase, Execução)...');
const gateG28 = validatePrerequisiteGate(zero, 'Quero ir direto à p. 43 de G28');
assert.equal(gateG28.allowed, false);
assert.equal(gateG28.priorVolumeCode, '19');
assert.equal(gateG28.priorVolumePage, 1283);

const gateCrase = validatePrerequisiteGate(zero, 'M009.01');
assert.equal(gateCrase.allowed, false);

const gateExec = validatePrerequisiteGate(zero, 'M122.01');
assert.equal(gateExec.allowed, false);

console.log('5) Verificando contagem única de vínculos compartilhados (M059/M060/M061)...');
const sharedEvent = createSimpleEvent({
  idempotencyKey: 'sess_shared_m059_01',
  type: 'sessao',
  occurredAt: '2026-12-14T11:00:00.000Z',
  origin: 'sessao_guiada',
  frontId: 'direito_administrativo',
  topicIds: ['M047.01'],
  netMinutes: 30,
  correctCount: 4,
  totalAttempted: 4,
  confidence: 'seguro',
  summary: 'Estudo de M047.01 (compartilhado com M059 em Legislação)',
});
const afterShared = applyDiaryEvent(zero, sharedEvent).nextState;
const sharedMetrics = computeConsolidatedMetrics(afterShared, '2026-12-14');
assert.equal(sharedMetrics.studiedTopicsCount, 1);
assert.equal(sharedMetrics.byFront.direito_administrativo.studiedCount, 1);
assert.equal(sharedMetrics.byFront.legislacao.studiedCount, 1);

console.log('6) Verificando revisão espaçada (erro D+2, chute D+3, antecipada, atrasada)...');
const sched = scheduleInitialReview('M067.01', '2026-12-14T12:00:00.000Z', '2026-12-14');
const errRes = applyReviewOutcome(sched, { confidence: 'erro', correct: false }, '2026-12-14');
assert.equal(errRes.updated.dueDate, addDaysSaoPaulo('2026-12-14', 2));

const guessRes = applyReviewOutcome(errRes.updated, { confidence: 'inseguro', correct: true }, '2026-12-16');
assert.equal(guessRes.updated.dueDate, addDaysSaoPaulo('2026-12-16', 3));

const earlyRes = applyReviewOutcome(guessRes.updated, { confidence: 'seguro', correct: true }, '2026-12-17');
assert.equal(earlyRes.classification, 'antecipada');
assert.equal(earlyRes.updated.dueDate, addDaysSaoPaulo('2026-12-16', 3)); // keeps window

const lateRes = applyReviewOutcome(guessRes.updated, { confidence: 'seguro', correct: true }, '2026-12-25');
assert.equal(lateRes.classification, 'tardia');
assert.ok(lateRes.updated.intervalDays >= 2);

console.log('7) Verificando Caderno 101 FUMARC (6 anuladas)...');
const annulled = CADERNO_101.filter((i) => i.isAnnulled).map((i) => i.itemNumber);
assert.deepEqual(annulled, [23, 41, 42, 45, 58, 59]);
assert.equal(CADERNO_101.filter((i) => !i.isAnnulled).length, 54);

console.log('8) Verificando regra de teoria integral do capítulo/parte antes das questões...');
// G27 theory runs pp. 7-40 (34 pages). In 55 min (11 units), must read pp. 7-17 without premature chapter questions.
const plan55 = buildGuidedSessionPlan(zero, {
  command: 'Continuar. Tenho 55 minutos',
});
assert.equal(plan55.gatekeeper.allowed, true);
assert.equal(plan55.plan?.sessionMode, 'leitura_preparatoria');
assert.equal(plan55.plan?.readingRange?.startOriginPage, 7);
assert.equal(plan55.plan?.readingRange?.endOriginPage, 17);
assert.equal(plan55.plan?.readingRange?.startPhysicalPage, 1187);
assert.equal(plan55.plan?.readingRange?.endPhysicalPage, 1197);
assert.equal(plan55.plan?.readingRange?.minutes, 55);
assert.equal(plan55.plan?.practicePlan?.questionsCount, 0);

// Completing preparatory reading milestone up to p. 39 advances cursor to p. 40 (still on M067.01)
const prepMilestoneEvent = createSimpleEvent({
  idempotencyKey: 'sess_prep_g27_p39',
  type: 'sessao',
  occurredAt: '2026-12-14T13:30:00.000Z',
  origin: 'sessao_guiada',
  frontId: 'direito_trabalho',
  topicIds: ['M067.01'],
  materialCode: 'G27',
  originPage: 39,
  physicalPage: 1219,
  partial: true,
  resumeMarker: 'Leitura preparatória concluída até p. 39 (retomar p. 40)',
  netMinutes: 55,
  confidence: 'seguro',
  summary: 'G27 leitura preparatória até p. 39',
  payload: {
    nextOriginPage: 40,
    nextPhysicalPage: 1220,
    completedReadingMilestone: true,
  },
});
const atPage40State = applyDiaryEvent(zero, prepMilestoneEvent).nextState;
assert.equal(atPage40State.frontCursors.direito_trabalho.currentTopicId, 'M067.01');
assert.equal(atPage40State.frontCursors.direito_trabalho.resumeOriginPage, 40);
assert.equal(atPage40State.frontCursors.direito_trabalho.resumePhysicalPage, 1220);

// Now at p. 40 (1 page left in theory <= 11 - 3 units), 55 min finishes theory (p. 40 = 5 min) + 10 questions (50 min)
const planFinishTheoryAndPractice = buildGuidedSessionPlan(atPage40State, {
  command: 'Continuar. Tenho 55 minutos',
  requestedFrontId: 'direito_trabalho',
});
assert.equal(planFinishTheoryAndPractice.gatekeeper.allowed, true);
assert.equal(planFinishTheoryAndPractice.plan?.sessionMode, 'revisao_leitura_questoes');
assert.equal(planFinishTheoryAndPractice.plan?.readingRange?.startOriginPage, 40);
assert.equal(planFinishTheoryAndPractice.plan?.readingRange?.endOriginPage, 40);
assert.equal(planFinishTheoryAndPractice.plan?.readingRange?.minutes, 5);
assert.equal(planFinishTheoryAndPractice.plan?.practicePlan?.questionsCount, 10);
assert.equal(planFinishTheoryAndPractice.plan?.practicePlan?.minutes, 50);
assert.equal(planFinishTheoryAndPractice.plan?.practicePlan?.targetPhysicalPage, 1221);
assert.equal(planFinishTheoryAndPractice.plan?.practicePlan?.answersPhysicalPage, 1237);

// Completing G27 p. 40 + 10 questions moves cursor to M067.02 (and marks M067.01 theoryStudied=true)
const close55Event = createSimpleEvent({
  idempotencyKey: 'sess_close_55_g27_p40',
  type: 'sessao',
  occurredAt: '2026-12-14T14:30:00.000Z',
  origin: 'sessao_guiada',
  frontId: 'direito_trabalho',
  topicIds: ['M067.01'],
  materialCode: 'G27',
  originPage: 40,
  physicalPage: 1220,
  partial: false,
  netMinutes: 55,
  correctCount: 9,
  totalAttempted: 10,
  confidence: 'seguro',
  summary: 'G27 p. 40 (fim da teoria) + 10 questões',
  payload: {
    nextOriginPage: 41,
    nextPhysicalPage: 1221,
    completedReadingMilestone: false,
  },
});
const afterClose55 = applyDiaryEvent(atPage40State, close55Event).nextState;
assert.equal(afterClose55.topicProgress['M067.01'].theoryStudied, true);
assert.equal(afterClose55.frontCursors.direito_trabalho.currentTopicId, 'M067.02');

// Preparatory reading-only mode in G14 (pp. 6-44 = 39 pages -> 55 min reads pp. 6-16, 0 questions)
const prepLp = buildGuidedSessionPlan(zero, {
  command: 'Estudar Português por 55 minutos',
  requestedFrontId: 'lingua_portuguesa',
});
assert.equal(prepLp.gatekeeper.allowed, true);
assert.equal(prepLp.plan?.sessionMode, 'leitura_preparatoria');
assert.equal(prepLp.plan?.readingRange?.startOriginPage, 6);
assert.equal(prepLp.plan?.readingRange?.endOriginPage, 16);
assert.equal(prepLp.plan?.readingRange?.minutes, 55);
assert.equal(prepLp.plan?.practicePlan?.questionsCount, 0);

console.log('9) Verificando economia de cota IA e métricas com diário paginado...');
const clearCmds = [
  'Continuar. Tenho 55 minutos',
  'Continuar. Tenho 45 minutos',
  'Quero ir direto à p. 43 de G28',
  'Estudar Português por 55 minutos',
  'Tenho 30 min para revisar',
];
for (const cmd of clearCmds) {
  const parsed = parseCommandDeterministic(cmd, zero.activeFronts);
  assert.equal(isCommandAmbiguousForAi(cmd, parsed), false, `Não deveria gastar IA em: ${cmd}`);
}
const ambiguousCmd = 'Quero focar naquele tema sobre estabilidade da gestante hoje';
const parsedAmbiguous = parseCommandDeterministic(ambiguousCmd, zero.activeFronts);
assert.equal(isCommandAmbiguousForAi(ambiguousCmd, parsedAmbiguous), true);

const pagedState = {
  ...afterClose55,
  totalSessionsCount: 42,
  totalNetMinutes: 2150,
};
const pagedMetrics = computeConsolidatedMetrics(pagedState, '2026-12-14');
assert.equal(pagedMetrics.totalSessionsCount, 42);
assert.equal(pagedMetrics.totalNetMinutes, 2150);

console.log('10) Verificando estudo manual avulso (sem corromper cursores) e métricas Estudei...');
const cursorBeforeManual = { ...afterClose55.frontCursors.direito_constitucional };
const cycleBeforeManual = afterClose55.cycleTurnIndex;
const manualSimuladoEvent = createSimpleEvent({
  idempotencyKey: 'man_simulado_teste_1',
  type: 'simulado',
  occurredAt: '2026-12-14T18:00:00.000Z',
  origin: 'usuario',
  frontId: 'direito_constitucional',
  topicIds: ['M036.01'],
  netMinutes: 90,
  correctCount: 5,
  totalAttempted: 10,
  confidence: 'inseguro',
  summary: 'Simulado FUMARC avulso (Direito Constitucional)',
  payload: {
    manualAvulso: true,
    markTheoryStudied: false,
  },
});
const afterManual = applyDiaryEvent(afterClose55, manualSimuladoEvent).nextState;
assert.deepEqual(afterManual.frontCursors.direito_constitucional, cursorBeforeManual);
assert.equal(afterManual.cycleTurnIndex, cycleBeforeManual);
assert.equal(afterManual.topicProgress['M036.01'].practiceCount, 10);
assert.equal(afterManual.topicProgress['M036.01'].correctCount, 5);
assert.equal(afterManual.topicProgress['M036.01'].netMinutes, 90);

const analytics = computeEstudeiAnalytics(afterManual, '2026-12-14');
assert.equal(analytics.currentStreakDays, 1);
assert.equal(analytics.bestStreakDays, 1);
assert.equal(analytics.currentWeekMinutes, 200); // 55 + 55 + 90
assert.ok(analytics.weakSpotsMap.some((w) => w.topicId === 'M036.01' && w.accuracyPercent === 50));

console.log('11) Verificando grifos no PDF e detecção condicional de tópicos sem questões no banco...');
const sampleHighlight = {
  id: 'hl_test_1',
  volumeCode: '19',
  materialCode: 'G27',
  topicId: 'M067.01',
  physicalPage: 1187,
  originPage: 7,
  quote: 'Princípio da proteção: in dubio pro operario, norma mais favorável e condição mais benéfica.',
  tag: 'regra_chave' as const,
  note: 'FCC troca in dubio pro operario por matéria probatória.',
  createdAt: '2026-12-14T19:00:00.000Z',
};
const withHighlight = addPdfHighlight(afterManual, sampleHighlight);
assert.equal(withHighlight.highlights.length, 1);
const foundHighlights = getHighlightsForTopic(withHighlight, 'M067.01', 'G27');
assert.equal(foundHighlights.length, 1);
const promptItems = toHighlightPromptItems(foundHighlights);
assert.equal(promptItems[0].tag, 'regra_chave');
assert.ok(promptItems[0].pageRef?.includes('G27'));
const afterRemoveHighlight = removePdfHighlight(withHighlight, 'hl_test_1');
assert.equal(afterRemoveHighlight.highlights.length, 0);

const zeroBankTopics = CANONICAL_TOPICS.filter((t) => countCanonicalQuestionsForTopic(t.id) === 0);
const coveredBankTopics = CANONICAL_TOPICS.filter((t) => countCanonicalQuestionsForTopic(t.id) > 0);
assert.ok(coveredBankTopics.length > 0, 'Deve haver tópicos com cobertura no banco oficial');
console.log(
  `   Cobertura no banco de 2.615 questões: ${coveredBankTopics.length} tópicos cobertos · ${zeroBankTopics.length} tópicos elegíveis para geração condicional de inéditas (IA).`,
);

console.log('TODOS OS TESTES DE MOTOR E REGRAS PASSARAM COM SUCESSO.');


