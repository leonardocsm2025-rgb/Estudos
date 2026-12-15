import { TOPIC_BY_ID } from '../data/canonicalRegistry';
import { ALL_FRONT_IDS, FRONT_METADATA } from '../data/canonicalRules';
import type { FrontId, UserStudyState } from '../types/study';
import { addDaysSaoPaulo, diffDaysSaoPaulo, getTodaySaoPaulo } from './spacedRepetition';

export interface DailyConsistencyCell {
  date: string;
  dayOfWeek: number; // 0 = Mon .. 6 = Sun
  netMinutes: number;
  sessionsCount: number;
  questionsAttempted: number;
  questionsCorrect: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface WeeklyHoursEntry {
  weekStart: string;
  weekLabel: string;
  netMinutes: number;
  netHours: number;
  targetHours: number;
  goalPercent: number;
  sessionsCount: number;
  questionsAttempted: number;
  questionsCorrect: number;
  accuracyPercent: number;
}

export interface FrontAnalyticsRow {
  frontId: FrontId;
  label: string;
  shortLabel: string;
  netMinutes: number;
  netHours: number;
  practiceCount: number;
  correctCount: number;
  accuracyPercent: number;
  studiedCount: number;
  totalTopics: number;
  unresolvedErrorsCount: number;
  dueReviewsCount: number;
}

export interface WeakSpotItem {
  topicId: string;
  title: string;
  frontId: FrontId;
  frontLabel: string;
  practiceCount: number;
  correctCount: number;
  accuracyPercent: number;
  errorCount: number;
  insecureCount: number;
  unresolvedErrors: number;
  hasOverdueReview: boolean;
  fragilityScore: number;
  severity: 'critico' | 'atencao' | 'reforco';
  reasonLabel: string;
}

export interface EstudeiAnalyticsResult {
  dailyCells: DailyConsistencyCell[];
  currentStreakDays: number;
  bestStreakDays: number;
  activeDaysLast30: number;
  totalActiveDays: number;
  weeklyTrend: WeeklyHoursEntry[];
  currentWeekMinutes: number;
  currentWeekHours: number;
  weeklyTargetHours: number;
  weeklyGoalPercent: number;
  remainingMinutesToGoal: number;
  frontStats: FrontAnalyticsRow[];
  weakSpotsMap: WeakSpotItem[];
  criticalWeakCount: number;
}

function getMondayOfWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const jsDay = utc.getUTCDay(); // 0 Sun .. 6 Sat
  const monOffset = jsDay === 0 ? -6 : 1 - jsDay;
  return addDaysSaoPaulo(dateStr, monOffset);
}

function getDayOfWeekMonFirst(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const jsDay = utc.getUTCDay();
  return jsDay === 0 ? 6 : jsDay - 1;
}

function formatShortBrDayMonth(dateStr: string): string {
  const [, m, d] = dateStr.split('-');
  return `${d}/${m}`;
}

export function computeEstudeiAnalytics(
  state: UserStudyState,
  todayStr = getTodaySaoPaulo(),
): EstudeiAnalyticsResult {
  const dailyMap = new Map<
    string,
    { netMinutes: number; sessionsCount: number; questionsAttempted: number; questionsCorrect: number }
  >();

  for (const ev of state.diaryEvents) {
    const dayKey = ev.occurredAt ? getTodaySaoPaulo(new Date(ev.occurredAt)) : todayStr;
    const prev = dailyMap.get(dayKey) ?? {
      netMinutes: 0,
      sessionsCount: 0,
      questionsAttempted: 0,
      questionsCorrect: 0,
    };
    const isSessionLike =
      ev.type === 'sessao' ||
      ev.type === 'simulado' ||
      ev.type === 'revisao' ||
      ev.type === 'tentativa' ||
      ev.type === 'redacao';

    dailyMap.set(dayKey, {
      netMinutes: prev.netMinutes + Math.max(0, ev.netMinutes ?? 0),
      sessionsCount: prev.sessionsCount + (isSessionLike ? 1 : 0),
      questionsAttempted: prev.questionsAttempted + Math.max(0, ev.totalAttempted ?? 0),
      questionsCorrect: prev.questionsCorrect + Math.max(0, ev.correctCount ?? 0),
    });
  }

  // 84 days (12 weeks) ending on todayStr
  const dailyCells: DailyConsistencyCell[] = [];
  for (let offset = 83; offset >= 0; offset--) {
    const date = addDaysSaoPaulo(todayStr, -offset);
    const agg = dailyMap.get(date);
    const netMinutes = agg?.netMinutes ?? 0;
    const sessionsCount = agg?.sessionsCount ?? 0;
    const hasActivity = netMinutes > 0 || sessionsCount > 0;
    const level: DailyConsistencyCell['level'] = !hasActivity
      ? 0
      : netMinutes >= 120
        ? 4
        : netMinutes >= 60
          ? 3
          : netMinutes >= 30
            ? 2
            : 1;

    dailyCells.push({
      date,
      dayOfWeek: getDayOfWeekMonFirst(date),
      netMinutes,
      sessionsCount,
      questionsAttempted: agg?.questionsAttempted ?? 0,
      questionsCorrect: agg?.questionsCorrect ?? 0,
      level,
    });
  }

  // Active days & Streaks
  const activeDatesSorted = Array.from(dailyMap.entries())
    .filter(([, v]) => v.netMinutes > 0 || v.sessionsCount > 0)
    .map(([k]) => k)
    .sort();

  const activeSet = new Set(activeDatesSorted);
  let currentStreakDays = 0;
  let cursorDate = activeSet.has(todayStr) ? todayStr : addDaysSaoPaulo(todayStr, -1);
  while (activeSet.has(cursorDate)) {
    currentStreakDays++;
    cursorDate = addDaysSaoPaulo(cursorDate, -1);
  }

  let bestStreakDays = 0;
  let runningStreak = 0;
  let prevActiveDate: string | null = null;
  for (const d of activeDatesSorted) {
    if (prevActiveDate && diffDaysSaoPaulo(prevActiveDate, d) === 1) {
      runningStreak++;
    } else {
      runningStreak = 1;
    }
    if (runningStreak > bestStreakDays) bestStreakDays = runningStreak;
    prevActiveDate = d;
  }

  let activeDaysLast30 = 0;
  for (let i = 0; i < 30; i++) {
    if (activeSet.has(addDaysSaoPaulo(todayStr, -i))) activeDaysLast30++;
  }

  // Weekly hours trend (last 8 weeks)
  const weeklyTargetHours = Math.max(1, state.weeklyHoursTarget || 10);
  const currentMonday = getMondayOfWeek(todayStr);
  const weeklyTrend: WeeklyHoursEntry[] = [];

  for (let w = 7; w >= 0; w--) {
    const weekStart = addDaysSaoPaulo(currentMonday, -w * 7);
    let netMinutes = 0;
    let sessionsCount = 0;
    let questionsAttempted = 0;
    let questionsCorrect = 0;

    for (let d = 0; d < 7; d++) {
      const day = addDaysSaoPaulo(weekStart, d);
      const agg = dailyMap.get(day);
      if (agg) {
        netMinutes += agg.netMinutes;
        sessionsCount += agg.sessionsCount;
        questionsAttempted += agg.questionsAttempted;
        questionsCorrect += agg.questionsCorrect;
      }
    }

    const netHours = Number((netMinutes / 60).toFixed(1));
    weeklyTrend.push({
      weekStart,
      weekLabel: formatShortBrDayMonth(weekStart),
      netMinutes,
      netHours,
      targetHours: weeklyTargetHours,
      goalPercent: Math.min(200, Math.round((netMinutes / (weeklyTargetHours * 60)) * 100)),
      sessionsCount,
      questionsAttempted,
      questionsCorrect,
      accuracyPercent:
        questionsAttempted > 0
          ? Math.round((questionsCorrect / questionsAttempted) * 100)
          : 0,
    });
  }

  const currentWeek = weeklyTrend[weeklyTrend.length - 1];
  const currentWeekMinutes = currentWeek?.netMinutes ?? 0;
  const currentWeekHours = currentWeek?.netHours ?? 0;
  const weeklyGoalPercent = currentWeek?.goalPercent ?? 0;
  const remainingMinutesToGoal = Math.max(0, weeklyTargetHours * 60 - currentWeekMinutes);

  // Per-front stats & unresolved errors/due reviews
  const unresolvedErrorsByTopic = new Map<string, number>();
  for (const err of state.errorNotebook) {
    if (!err.resolved) {
      unresolvedErrorsByTopic.set(err.topicId, (unresolvedErrorsByTopic.get(err.topicId) ?? 0) + 1);
    }
  }

  const frontTotalsMap = new Map<
    FrontId,
    {
      netMinutes: number;
      practiceCount: number;
      correctCount: number;
      studiedCount: number;
      totalTopics: number;
      unresolvedErrorsCount: number;
      dueReviewsCount: number;
    }
  >();

  for (const fid of ALL_FRONT_IDS) {
    frontTotalsMap.set(fid, {
      netMinutes: 0,
      practiceCount: 0,
      correctCount: 0,
      studiedCount: 0,
      totalTopics: 0,
      unresolvedErrorsCount: 0,
      dueReviewsCount: 0,
    });
  }

  for (const topic of Object.values(TOPIC_BY_ID)) {
    const row = frontTotalsMap.get(topic.primaryFrontId);
    if (!row) continue;
    row.totalTopics++;
    const prog = state.topicProgress[topic.id];
    if (prog) {
      if (prog.theoryStudied) row.studiedCount++;
      row.netMinutes += prog.netMinutes;
      row.practiceCount += prog.practiceCount;
      row.correctCount += prog.correctCount;
    }
    row.unresolvedErrorsCount += unresolvedErrorsByTopic.get(topic.id) ?? 0;
    const rev = state.reviewQueue[topic.id];
    if (rev && rev.status !== 'concluida' && diffDaysSaoPaulo(rev.dueDate, todayStr) >= 0) {
      row.dueReviewsCount++;
    }
  }

  const frontStats: FrontAnalyticsRow[] = ALL_FRONT_IDS.map((fid) => {
    const agg = frontTotalsMap.get(fid)!;
    return {
      frontId: fid,
      label: FRONT_METADATA[fid].label,
      shortLabel: FRONT_METADATA[fid].shortLabel,
      netMinutes: agg.netMinutes,
      netHours: Number((agg.netMinutes / 60).toFixed(1)),
      practiceCount: agg.practiceCount,
      correctCount: agg.correctCount,
      accuracyPercent:
        agg.practiceCount > 0 ? Math.round((agg.correctCount / agg.practiceCount) * 100) : 0,
      studiedCount: agg.studiedCount,
      totalTopics: agg.totalTopics,
      unresolvedErrorsCount: agg.unresolvedErrorsCount,
      dueReviewsCount: agg.dueReviewsCount,
    };
  });

  // Weak-spots map (Estudei / Gran style)
  const weakSpotsMap: WeakSpotItem[] = [];
  const candidateTopicIds = new Set<string>([
    ...Object.keys(state.topicProgress),
    ...Array.from(unresolvedErrorsByTopic.keys()),
    ...Object.keys(state.reviewQueue),
  ]);

  for (const topicId of candidateTopicIds) {
    const topic = TOPIC_BY_ID[topicId];
    if (!topic) continue;
    const prog = state.topicProgress[topicId];
    const practiceCount = prog?.practiceCount ?? 0;
    const correctCount = prog?.correctCount ?? 0;
    const errorCount = prog?.errorCount ?? 0;
    const insecureCount = prog?.insecureCount ?? 0;
    const unresolvedErrors = unresolvedErrorsByTopic.get(topicId) ?? 0;
    const rev = state.reviewQueue[topicId];
    const hasOverdueReview = Boolean(
      rev && rev.status !== 'concluida' && diffDaysSaoPaulo(rev.dueDate, todayStr) > 0,
    );
    const accuracyPercent =
      practiceCount > 0 ? Math.round((correctCount / practiceCount) * 100) : 100;

    let fragilityScore = 0;
    const reasons: string[] = [];

    if (unresolvedErrors > 0) {
      fragilityScore += unresolvedErrors * 30;
      reasons.push(`${unresolvedErrors} erro(s) em aberto`);
    }
    if (practiceCount >= 2 && accuracyPercent < 60) {
      fragilityScore += 28;
      reasons.push(`acerto baixo (${accuracyPercent}%)`);
    } else if (practiceCount >= 2 && accuracyPercent < 75) {
      fragilityScore += 14;
      reasons.push(`acerto mediano (${accuracyPercent}%)`);
    }
    if (errorCount > 0) {
      fragilityScore += errorCount * 8;
      if (unresolvedErrors === 0) reasons.push(`${errorCount} erro(s) em questões`);
    }
    if (insecureCount > 0) {
      fragilityScore += insecureCount * 8;
      reasons.push(`${insecureCount} marcação(ões) de insegurança/consulta`);
    }
    if (hasOverdueReview) {
      fragilityScore += 15;
      reasons.push('revisão atrasada');
    }

    if (fragilityScore > 0) {
      const severity: WeakSpotItem['severity'] =
        fragilityScore >= 40 ? 'critico' : fragilityScore >= 20 ? 'atencao' : 'reforco';
      weakSpotsMap.push({
        topicId,
        title: topic.title,
        frontId: topic.primaryFrontId,
        frontLabel: FRONT_METADATA[topic.primaryFrontId].label,
        practiceCount,
        correctCount,
        accuracyPercent: practiceCount > 0 ? accuracyPercent : 0,
        errorCount,
        insecureCount,
        unresolvedErrors,
        hasOverdueReview,
        fragilityScore,
        severity,
        reasonLabel: reasons.join(' · '),
      });
    }
  }

  weakSpotsMap.sort((a, b) => b.fragilityScore - a.fragilityScore || a.topicId.localeCompare(b.topicId));

  return {
    dailyCells,
    currentStreakDays,
    bestStreakDays,
    activeDaysLast30,
    totalActiveDays: activeDatesSorted.length,
    weeklyTrend,
    currentWeekMinutes,
    currentWeekHours,
    weeklyTargetHours,
    weeklyGoalPercent,
    remainingMinutesToGoal,
    frontStats,
    weakSpotsMap: weakSpotsMap.slice(0, 40),
    criticalWeakCount: weakSpotsMap.filter((w) => w.severity === 'critico').length,
  };
}
