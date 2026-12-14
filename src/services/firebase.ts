import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  type Timestamp,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { ALL_FRONT_IDS } from '../data/canonicalRules';
import { createZeroState, SCHEMA_VERSION } from '../engine/diaryReducer';
import type {
  DiaryEvent,
  DoubtEntry,
  ErrorNotebookEntry,
  EssayRecord,
  FrontCursor,
  FrontId,
  GeneratedHandbook,
  ReviewScheduleItem,
  TopicProgress,
  UserStudyState,
} from '../types/study';

const DATABASE_ID =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-43a4cc20-203b-41b9-956e-8bd886a23f27';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, DATABASE_ID);
export const auth = getAuth(app);

export const DRIVE_READONLY_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';

// Strict in-memory token store (never persisted in localStorage/sessionStorage)
let inMemoryDriveAccessToken: string | null = null;

export function getInMemoryDriveToken(): string | null {
  return inMemoryDriveAccessToken;
}

export function clearInMemoryDriveToken(): void {
  inMemoryDriveAccessToken = null;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<{ ok: boolean; offline: boolean }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true, offline: false };
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Verifique a configuração do Firebase: cliente offline.');
      return { ok: false, offline: true };
    }
    return { ok: true, offline: false };
  }
}

function buildGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_READONLY_SCOPE);
  provider.setCustomParameters({
    include_granted_scopes: 'true',
    prompt: 'select_account',
  });
  return provider;
}

export async function signInWithGoogleAndDrive(): Promise<{
  user: User;
  driveAccessToken: string | null;
}> {
  const provider = buildGoogleProvider();
  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  inMemoryDriveAccessToken = credential?.accessToken ?? null;
  return {
    user: result.user,
    driveAccessToken: inMemoryDriveAccessToken,
  };
}

export async function authorizeDriveOnly(): Promise<string | null> {
  const provider = buildGoogleProvider();
  const current = auth.currentUser;
  const result = current
    ? await reauthenticateWithPopup(current, provider)
    : await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  inMemoryDriveAccessToken = credential?.accessToken ?? null;
  return inMemoryDriveAccessToken;
}

export async function signOutAccount(): Promise<void> {
  clearInMemoryDriveToken();
  await signOut(auth);
}

export function subscribeAuthState(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}

function timestampToIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

function serializeFrontCursor(uid: string, cursor: FrontCursor) {
  return {
    ownerId: uid,
    frontId: cursor.frontId,
    groupIndex: Math.max(0, Math.floor(cursor.groupIndex)),
    topicIndexInGroup: Math.max(0, Math.floor(cursor.topicIndexInGroup)),
    currentTopicId: cursor.currentTopicId,
    preferredFormat: cursor.preferredFormat,
    paused: Boolean(cursor.paused),
    lastMaterialCode: cursor.lastMaterialCode ? cursor.lastMaterialCode.slice(0, 32) : null,
    resumeOriginPage: cursor.resumeOriginPage ?? null,
    resumePhysicalPage: cursor.resumePhysicalPage ?? null,
    resumeVideoCode: cursor.resumeVideoCode ? cursor.resumeVideoCode.slice(0, 32) : null,
    resumeVideoMinute: cursor.resumeVideoMinute ?? null,
    resumeNote: cursor.resumeNote ? cursor.resumeNote.slice(0, 500) : null,
    updatedAt: serverTimestamp(),
  };
}

function serializeTopicState(uid: string, prog: TopicProgress) {
  return {
    ownerId: uid,
    topicId: prog.topicId,
    theoryStudied: Boolean(prog.theoryStudied),
    theoryPartialPage: prog.theoryPartialPage ?? null,
    theoryPartialMinute: prog.theoryPartialMinute ?? null,
    lastMaterialCode: prog.lastMaterialCode ? prog.lastMaterialCode.slice(0, 32) : null,
    lastOriginPage: prog.lastOriginPage ?? null,
    lastPhysicalPage: prog.lastPhysicalPage ?? null,
    practiceCount: Math.max(0, Math.floor(prog.practiceCount)),
    correctCount: Math.max(0, Math.floor(prog.correctCount)),
    insecureCount: Math.max(0, Math.floor(prog.insecureCount)),
    errorCount: Math.max(0, Math.floor(prog.errorCount)),
    retentionEvidences: Math.max(0, Math.floor(prog.retentionEvidences)),
    retained: Boolean(prog.retained),
    netMinutes: Math.max(0, Math.floor(prog.netMinutes)),
    lastStudiedAt: prog.lastStudiedAt ? prog.lastStudiedAt.slice(0, 40) : null,
    sourcePending: Boolean(prog.sourcePending),
    updatedAt: serverTimestamp(),
  };
}

function serializeReviewSchedule(uid: string, item: ReviewScheduleItem) {
  return {
    ownerId: uid,
    topicId: item.topicId,
    stage: item.stage,
    dueDate: item.dueDate.slice(0, 20),
    originalDueDate: item.originalDueDate.slice(0, 20),
    learnedAt: item.learnedAt.slice(0, 40),
    lastReviewedAt: item.lastReviewedAt ? item.lastReviewedAt.slice(0, 40) : null,
    intervalDays: Math.max(0, Math.floor(item.intervalDays)),
    status: item.status,
    lastConfidence: item.lastConfidence ?? null,
    history: item.history.slice(-30),
    updatedAt: serverTimestamp(),
  };
}

function serializeDiaryEvent(uid: string, ev: DiaryEvent) {
  return {
    ownerId: uid,
    id: ev.id,
    idempotencyKey: ev.idempotencyKey,
    type: ev.type,
    schemaVersion: SCHEMA_VERSION,
    occurredAt: ev.occurredAt.slice(0, 40),
    recordedAt: ev.recordedAt.slice(0, 40),
    origin: ev.origin,
    frontId: ev.frontId ?? null,
    topicIds: ev.topicIds.slice(0, 20),
    materialCode: ev.materialCode ? ev.materialCode.slice(0, 32) : null,
    originPage: ev.originPage ?? null,
    physicalPage: ev.physicalPage ?? null,
    partial: Boolean(ev.partial),
    resumeMarker: ev.resumeMarker ? ev.resumeMarker.slice(0, 500) : null,
    netMinutes: ev.netMinutes ?? null,
    confidence: ev.confidence ?? null,
    correctCount: ev.correctCount ?? null,
    totalAttempted: ev.totalAttempted ?? null,
    summary: (ev.summary || 'Registro de estudo').slice(0, 2000),
    createdAt: serverTimestamp(),
  };
}

export async function loadUserStudyState(user: User): Promise<UserStudyState> {
  const uid = user.uid;
  const zero = createZeroState('real');
  const userDocRef = doc(db, 'users', uid);

  let userSnap;
  try {
    userSnap = await getDoc(userDocRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  if (!userSnap.exists()) {
    // Initialize clean zero profile + default front cursors atomically
    try {
      const batch = writeBatch(db);
      batch.set(userDocRef, {
        uid,
        email: user.email || 'estudante@trt.local',
        displayName: (user.displayName || '').slice(0, 120),
        schemaVersion: SCHEMA_VERSION,
        stateRevision: 0,
        lastEventId: null,
        onboardingCompleted: false,
        weeklyHoursTarget: zero.weeklyHoursTarget,
        activeFronts: zero.activeFronts,
        cycleOrder: zero.cycleOrder,
        cycleTurnIndex: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      for (const fid of ALL_FRONT_IDS) {
        batch.set(
          doc(db, 'users', uid, 'frontCursors', fid),
          serializeFrontCursor(uid, zero.frontCursors[fid]),
        );
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }
    return zero;
  }

  const profile = userSnap.data();

  try {
    const [
      cursorsSnap,
      topicsSnap,
      reviewsSnap,
      eventsSnap,
      errorsSnap,
      doubtsSnap,
      essaysSnap,
      handbooksSnap,
    ] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'frontCursors'), limit(20))),
      getDocs(query(collection(db, 'users', uid, 'topicStates'), limit(500))),
      getDocs(query(collection(db, 'users', uid, 'reviewQueue'), limit(500))),
      getDocs(
        query(
          collection(db, 'users', uid, 'diaryEvents'),
          orderBy('createdAt', 'desc'),
          limit(300),
        ),
      ),
      getDocs(query(collection(db, 'users', uid, 'errorNotebook'), limit(250))),
      getDocs(query(collection(db, 'users', uid, 'doubts'), limit(150))),
      getDocs(query(collection(db, 'users', uid, 'essays'), limit(100))),
      getDocs(query(collection(db, 'users', uid, 'handbooks'), limit(100))),
    ]);

    const frontCursors = { ...zero.frontCursors };
    cursorsSnap.forEach((d) => {
      const data = d.data() as FrontCursor;
      if (data.frontId) frontCursors[data.frontId] = data;
    });

    const topicProgress: Record<string, TopicProgress> = {};
    topicsSnap.forEach((d) => {
      const data = d.data() as TopicProgress;
      if (data.topicId) topicProgress[data.topicId] = data;
    });

    const reviewQueue: Record<string, ReviewScheduleItem> = {};
    reviewsSnap.forEach((d) => {
      const data = d.data() as ReviewScheduleItem;
      if (data.topicId) reviewQueue[data.topicId] = data;
    });

    const diaryEvents: DiaryEvent[] = [];
    const processedIdempotencyKeys: string[] = [];
    eventsSnap.forEach((d) => {
      const data = d.data() as DiaryEvent & { createdAt?: unknown };
      diaryEvents.push({
        ...data,
        recordedAt: data.recordedAt || timestampToIso(data.createdAt),
        syncStatus: 'sincronizado',
      });
      if (data.idempotencyKey) processedIdempotencyKeys.push(data.idempotencyKey);
    });

    const errorNotebook: ErrorNotebookEntry[] = [];
    errorsSnap.forEach((d) => {
      const data = d.data() as ErrorNotebookEntry;
      errorNotebook.push({ ...data, createdAt: timestampToIso(data.createdAt) });
    });

    const doubts: DoubtEntry[] = [];
    doubtsSnap.forEach((d) => {
      const data = d.data() as DoubtEntry;
      doubts.push({ ...data, createdAt: timestampToIso(data.createdAt) });
    });

    const essays: EssayRecord[] = [];
    essaysSnap.forEach((d) => {
      const data = d.data() as EssayRecord;
      essays.push({ ...data, createdAt: timestampToIso(data.createdAt) });
    });

    const handbooks: GeneratedHandbook[] = [];
    handbooksSnap.forEach((d) => {
      const data = d.data() as GeneratedHandbook;
      handbooks.push({ ...data, createdAt: timestampToIso(data.createdAt) });
    });

    return {
      ...zero,
      stateRevision: Number(profile.stateRevision) || 0,
      lastEventId: profile.lastEventId ?? null,
      onboardingCompleted: Boolean(profile.onboardingCompleted),
      weeklyHoursTarget: Number(profile.weeklyHoursTarget) || 10,
      activeFronts: (profile.activeFronts as FrontId[]) ?? zero.activeFronts,
      cycleOrder: (profile.cycleOrder as FrontId[]) ?? zero.cycleOrder,
      cycleTurnIndex: Number(profile.cycleTurnIndex) || 0,
      frontCursors,
      topicProgress,
      reviewQueue,
      errorNotebook,
      doubts,
      essays,
      handbooks,
      diaryEvents,
      processedIdempotencyKeys,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}`);
  }
}

export async function saveOnboardingTransaction(
  user: User,
  nextState: UserStudyState,
): Promise<void> {
  const uid = user.uid;
  const userRef = doc(db, 'users', uid);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) {
        tx.set(userRef, {
          uid,
          email: user.email || 'estudante@trt.local',
          displayName: (user.displayName || '').slice(0, 120),
          schemaVersion: SCHEMA_VERSION,
          stateRevision: nextState.stateRevision,
          lastEventId: nextState.lastEventId,
          onboardingCompleted: nextState.onboardingCompleted,
          weeklyHoursTarget: nextState.weeklyHoursTarget,
          activeFronts: nextState.activeFronts,
          cycleOrder: nextState.cycleOrder,
          cycleTurnIndex: nextState.cycleTurnIndex,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(userRef, {
          displayName: (user.displayName || '').slice(0, 120),
          onboardingCompleted: nextState.onboardingCompleted,
          weeklyHoursTarget: nextState.weeklyHoursTarget,
          activeFronts: nextState.activeFronts,
          cycleOrder: nextState.cycleOrder,
          cycleTurnIndex: nextState.cycleTurnIndex,
          stateRevision: nextState.stateRevision,
          lastEventId: nextState.lastEventId,
          updatedAt: serverTimestamp(),
        });
      }

      for (const fid of ALL_FRONT_IDS) {
        const cRef = doc(db, 'users', uid, 'frontCursors', fid);
        tx.set(cRef, serializeFrontCursor(uid, nextState.frontCursors[fid]));
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

export async function saveDiaryEventTransaction(
  user: User,
  event: DiaryEvent,
  nextState: UserStudyState,
): Promise<{ committed: boolean; wasDuplicate: boolean }> {
  const uid = user.uid;
  const userRef = doc(db, 'users', uid);
  const eventRef = doc(db, 'users', uid, 'diaryEvents', event.idempotencyKey);

  try {
    let wasDuplicate = false;
    await runTransaction(db, async (tx) => {
      const existingEvent = await tx.get(eventRef);
      if (existingEvent.exists()) {
        wasDuplicate = true;
        return;
      }

      tx.set(eventRef, serializeDiaryEvent(uid, event));

      tx.update(userRef, {
        stateRevision: nextState.stateRevision,
        lastEventId: event.id,
        cycleTurnIndex: nextState.cycleTurnIndex,
        activeFronts: nextState.activeFronts,
        cycleOrder: nextState.cycleOrder,
        weeklyHoursTarget: nextState.weeklyHoursTarget,
        onboardingCompleted: nextState.onboardingCompleted,
        updatedAt: serverTimestamp(),
      });

      if (event.frontId && nextState.frontCursors[event.frontId]) {
        const cursorRef = doc(db, 'users', uid, 'frontCursors', event.frontId);
        tx.set(cursorRef, serializeFrontCursor(uid, nextState.frontCursors[event.frontId]));
      }

      for (const topicId of event.topicIds) {
        if (nextState.topicProgress[topicId]) {
          tx.set(
            doc(db, 'users', uid, 'topicStates', topicId),
            serializeTopicState(uid, nextState.topicProgress[topicId]),
          );
        }
        if (nextState.reviewQueue[topicId]) {
          tx.set(
            doc(db, 'users', uid, 'reviewQueue', topicId),
            serializeReviewSchedule(uid, nextState.reviewQueue[topicId]),
          );
        }
      }
    });

    return { committed: !wasDuplicate, wasDuplicate };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/diaryEvents/${event.idempotencyKey}`);
  }
}

export async function saveErrorNotebookDoc(
  user: User,
  entry: ErrorNotebookEntry,
): Promise<void> {
  const uid = user.uid;
  const ref = doc(db, 'users', uid, 'errorNotebook', entry.id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await setDoc(
        ref,
        {
          ownerId: uid,
          id: entry.id,
          topicId: entry.topicId,
          questionId: entry.questionId,
          sourceRef: entry.sourceRef.slice(0, 200),
          cause: entry.cause,
          summary: entry.summary.slice(0, 1500),
          decisiveRule: entry.decisiveRule.slice(0, 1500),
          resolved: Boolean(entry.resolved),
          nextReviewDate: entry.nextReviewDate,
          createdAt: existing.data().createdAt,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } else {
      await setDoc(ref, {
        ownerId: uid,
        id: entry.id,
        topicId: entry.topicId,
        questionId: entry.questionId,
        sourceRef: entry.sourceRef.slice(0, 200),
        cause: entry.cause,
        summary: entry.summary.slice(0, 1500),
        decisiveRule: entry.decisiveRule.slice(0, 1500),
        resolved: Boolean(entry.resolved),
        nextReviewDate: entry.nextReviewDate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/errorNotebook/${entry.id}`);
  }
}

export async function deleteErrorNotebookDoc(user: User, entryId: string): Promise<void> {
  const uid = user.uid;
  try {
    await deleteDoc(doc(db, 'users', uid, 'errorNotebook', entryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/errorNotebook/${entryId}`);
  }
}

export async function saveDoubtDoc(user: User, doubt: DoubtEntry): Promise<void> {
  const uid = user.uid;
  const ref = doc(db, 'users', uid, 'doubts', doubt.id);
  try {
    const existing = await getDoc(ref);
    await setDoc(ref, {
      ownerId: uid,
      id: doubt.id,
      topicId: doubt.topicId,
      frontId: doubt.frontId,
      question: doubt.question.slice(0, 2000),
      sourceRef: doubt.sourceRef.slice(0, 200),
      aiExplanation: doubt.aiExplanation.slice(0, 6000),
      resolved: Boolean(doubt.resolved),
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/doubts/${doubt.id}`);
  }
}

export async function saveEssayDoc(user: User, essay: EssayRecord): Promise<void> {
  const uid = user.uid;
  try {
    await setDoc(doc(db, 'users', uid, 'essays', essay.id), {
      ownerId: uid,
      id: essay.id,
      topicId: essay.topicId,
      promptTitle: essay.promptTitle.slice(0, 300),
      userTitle: essay.userTitle.slice(0, 200),
      bodyText: essay.bodyText.slice(0, 12000),
      lineCount: Math.max(1, Math.min(60, Math.floor(essay.lineCount))),
      durationMinutes: Math.max(1, Math.floor(essay.durationMinutes)),
      version: Math.max(1, Math.floor(essay.version)),
      parentEssayId: essay.parentEssayId ?? null,
      scores: essay.scores,
      totalScore: essay.totalScore,
      feedback: essay.feedback.slice(0, 6000),
      rewriteFocus: essay.rewriteFocus.slice(0, 1000),
      isEstimatedByApp: Boolean(essay.isEstimatedByApp),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/essays/${essay.id}`);
  }
}

export async function saveHandbookDoc(user: User, handbook: GeneratedHandbook): Promise<void> {
  const uid = user.uid;
  try {
    await setDoc(doc(db, 'users', uid, 'handbooks', handbook.id), {
      ownerId: uid,
      id: handbook.id,
      topicId: handbook.topicId,
      title: handbook.title.slice(0, 300),
      sourcesUsed: handbook.sourcesUsed.slice(0, 20),
      gapsFound: handbook.gapsFound.slice(0, 20),
      markdownContent: handbook.markdownContent.slice(0, 25000),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/handbooks/${handbook.id}`);
  }
}
