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
  applyDiaryEvent,
  createSimpleEvent,
  createZeroState,
} from '../src/engine/diaryReducer';
import { validatePrerequisiteGate } from '../src/engine/gatekeeper';
import {
  addDaysSaoPaulo,
  applyReviewOutcome,
  scheduleInitialReview,
} from '../src/engine/spacedRepetition';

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

console.log('8) Verificando orçamento 5 min/pág + 5 min/questão, leitura preparatória e avanço de página...');
const plan55 = buildGuidedSessionPlan(zero, {
  command: 'Continuar. Tenho 55 minutos',
});
assert.equal(plan55.gatekeeper.allowed, true);
assert.equal(plan55.plan?.readingRange?.startOriginPage, 7);
assert.equal(plan55.plan?.readingRange?.endOriginPage, 11);
assert.equal(plan55.plan?.readingRange?.startPhysicalPage, 1187);
assert.equal(plan55.plan?.readingRange?.endPhysicalPage, 1191);
assert.equal(plan55.plan?.readingRange?.minutes, 25);
assert.equal(plan55.plan?.practicePlan?.questionsCount, 6);
assert.equal(plan55.plan?.practicePlan?.minutes, 30);
assert.equal(plan55.plan?.practicePlan?.targetPhysicalPage, 1221);
assert.equal(plan55.plan?.practicePlan?.answersPhysicalPage, 1237);

// Completing G27 pp. 7-11 + 6 questions moves cursor to M067.02 starting at p. 12 (phys 1192)
const close55Event = createSimpleEvent({
  idempotencyKey: 'sess_close_55_g27',
  type: 'sessao',
  occurredAt: '2026-12-14T14:00:00.000Z',
  origin: 'sessao_guiada',
  frontId: 'direito_trabalho',
  topicIds: ['M067.01'],
  materialCode: 'G27',
  originPage: 11,
  physicalPage: 1191,
  partial: false,
  netMinutes: 55,
  correctCount: 6,
  totalAttempted: 6,
  confidence: 'seguro',
  summary: 'G27 pp. 7-11 + 6 questões',
  payload: {
    nextOriginPage: 12,
    nextPhysicalPage: 1192,
    completedReadingMilestone: false,
  },
});
const afterClose55 = applyDiaryEvent(zero, close55Event).nextState;
assert.equal(afterClose55.frontCursors.direito_trabalho.currentTopicId, 'M067.02');
assert.equal(afterClose55.frontCursors.direito_trabalho.resumeOriginPage, 12);
assert.equal(afterClose55.frontCursors.direito_trabalho.resumePhysicalPage, 1192);
assert.equal(afterClose55.cycleTurnIndex, 1);

// Preparatory reading-only mode in G14 (Definição de Texto runs pp. 6-16 = 11 pages = 55 min)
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

console.log('TODOS OS TESTES DE MOTOR E REGRAS PASSARAM COM SUCESSO.');

