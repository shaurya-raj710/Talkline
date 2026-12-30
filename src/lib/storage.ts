import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { getLevelForXp, getTodayKey, getYesterdayKey } from './constants';
import type {
  PodcastBrief,
  PracticeSession,
  SavedPhrase,
  UserProfile,
} from '../types';

const LOCAL_KEY = 'talkline_local_state_v1';

interface LocalState {
  profile: UserProfile;
  sessions: PracticeSession[];
  briefs: PodcastBrief[];
  phrases: SavedPhrase[];
}

export function createDefaultProfile(userId = 'local', displayName = 'Speaker'): UserProfile {
  return {
    userId,
    displayName: displayName.slice(0, 80) || 'Speaker',
    xp: 0,
    level: 1,
    currentStreak: 0,
    bestStreak: 0,
    totalMinutes: 0,
    totalSessions: 0,
    lastPracticeDate: '',
    preferredVoiceId: 'Kore',
    preferredPace: 'natural',
    dailyGoalMinutes: 30,
    theme: 'dark',
  };
}

export function loadLocalState(): LocalState {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalState>;
      const base = createDefaultProfile();
      const rawProf: Partial<UserProfile> =
        parsed.profile && typeof parsed.profile === 'object' ? parsed.profile : {};
      const safeNum = (val: unknown, fallback: number, min = 0, max = 1000000) => {
        const n = Number(val);
        return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
      };
      const profile: UserProfile = {
        ...base,
        userId: typeof rawProf.userId === 'string' && rawProf.userId ? rawProf.userId.slice(0, 80) : base.userId,
        displayName:
          typeof rawProf.displayName === 'string' && rawProf.displayName.trim()
            ? rawProf.displayName.trim().slice(0, 80)
            : base.displayName,
        xp: safeNum(rawProf.xp, 0),
        level: safeNum(rawProf.level, 1, 1, 50),
        currentStreak: safeNum(rawProf.currentStreak, 0, 0, 5000),
        bestStreak: safeNum(rawProf.bestStreak, 0, 0, 5000),
        totalMinutes: safeNum(rawProf.totalMinutes, 0, 0, 1000000),
        totalSessions: safeNum(rawProf.totalSessions, 0, 0, 100000),
        lastPracticeDate: typeof rawProf.lastPracticeDate === 'string' ? rawProf.lastPracticeDate.slice(0, 16) : '',
        preferredVoiceId:
          typeof rawProf.preferredVoiceId === 'string' && rawProf.preferredVoiceId
            ? rawProf.preferredVoiceId.slice(0, 64)
            : base.preferredVoiceId,
        preferredPace:
          rawProf.preferredPace === 'calm' || rawProf.preferredPace === 'challenge'
            ? rawProf.preferredPace
            : 'natural',
        dailyGoalMinutes: safeNum(rawProf.dailyGoalMinutes, 30, 5, 120),
        theme: rawProf.theme === 'light' ? 'light' : 'dark',
      };
      const isObj = <T>(v: unknown): v is T => Boolean(v && typeof v === 'object' && !Array.isArray(v));
      return {
        profile,
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions.filter(isObj<PracticeSession>).slice(0, 40) : [],
        briefs: Array.isArray(parsed.briefs) ? parsed.briefs.filter(isObj<PodcastBrief>).slice(0, 20) : [],
        phrases: Array.isArray(parsed.phrases) ? parsed.phrases.filter(isObj<SavedPhrase>).slice(0, 80) : [],
      };
    }
  } catch {
    // ignore corrupt local state
  }
  return {
    profile: createDefaultProfile(),
    sessions: [],
    briefs: [],
    phrases: [],
  };
}

export function saveLocalState(state: LocalState): void {
  try {
    const bounded: LocalState = {
      profile: state.profile,
      sessions: state.sessions.slice(0, 40),
      briefs: state.briefs.slice(0, 20),
      phrases: state.phrases.slice(0, 80),
    };
    localStorage.setItem(LOCAL_KEY, JSON.stringify(bounded));
  } catch {
    // ignore storage quota errors
  }
}

export function computeNextStats(
  profile: UserProfile,
  durationSeconds: number,
  xpEarned: number
): Pick<
  UserProfile,
  'xp' | 'level' | 'currentStreak' | 'bestStreak' | 'totalMinutes' | 'totalSessions' | 'lastPracticeDate'
> {
  const safeXp = Number.isFinite(xpEarned) ? Math.max(0, Math.min(2000, Math.round(xpEarned))) : 0;
  const safeDur = Number.isFinite(durationSeconds) ? Math.max(0, Math.min(7200, durationSeconds)) : 0;
  const today = getTodayKey();
  const yesterday = getYesterdayKey();
  let nextStreak = profile.currentStreak;
  if (profile.lastPracticeDate === today) {
    nextStreak = Math.max(1, profile.currentStreak);
  } else if (profile.lastPracticeDate === yesterday) {
    nextStreak = profile.currentStreak + 1;
  } else {
    nextStreak = 1;
  }
  const baseXp = Number.isFinite(profile.xp) ? Math.max(0, profile.xp) : 0;
  const nextXp = Math.min(1000000, baseXp + safeXp);
  const nextLevel = getLevelForXp(nextXp).level;
  const addedMinutes = safeXp === 0 && safeDur < 10 ? 0 : Math.max(1, Math.round(safeDur / 60));

  return {
    xp: nextXp,
    level: nextLevel,
    currentStreak: nextStreak,
    bestStreak: Math.max(profile.bestStreak || 0, nextStreak),
    totalMinutes: Math.max(0, profile.totalMinutes || 0) + addedMinutes,
    totalSessions: Math.max(0, profile.totalSessions || 0) + 1,
    lastPracticeDate: today,
  };
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

function toMs(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val) {
    return (val as Timestamp).toMillis();
  }
  if (typeof val === 'number') return val;
  return Date.now();
}

export async function loadCloudWorkspace(userId: string, displayName: string): Promise<LocalState> {
  const profilePath = `users/${userId}`;
  let profile = createDefaultProfile(userId, displayName);

  try {
    const snap = await getDoc(doc(db, 'users', userId));
    if (snap.exists()) {
      const data = snap.data();
      profile = {
        userId,
        displayName: String(data.displayName || displayName).slice(0, 80),
        xp: Number(data.xp) || 0,
        level: Number(data.level) || 1,
        currentStreak: Number(data.currentStreak) || 0,
        bestStreak: Number(data.bestStreak) || 0,
        totalMinutes: Number(data.totalMinutes) || 0,
        totalSessions: Number(data.totalSessions) || 0,
        lastPracticeDate: String(data.lastPracticeDate || ''),
        preferredVoiceId: String(data.preferredVoiceId || 'Kore'),
        preferredPace:
          data.preferredPace === 'calm' || data.preferredPace === 'challenge'
            ? data.preferredPace
            : 'natural',
        dailyGoalMinutes: Number(data.dailyGoalMinutes) || 30,
        theme: data.theme === 'light' ? 'light' : 'dark',
      };
    } else {
      await setDoc(doc(db, 'users', userId), {
        userId,
        displayName: profile.displayName,
        xp: 0,
        level: 1,
        currentStreak: 0,
        bestStreak: 0,
        totalMinutes: 0,
        totalSessions: 0,
        lastPracticeDate: '',
        preferredVoiceId: 'Kore',
        preferredPace: 'natural',
        dailyGoalMinutes: 30,
        theme: 'dark',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }

  const sessionsPath = `users/${userId}/sessions`;
  let sessions: PracticeSession[] = [];
  try {
    const q = query(
      collection(db, 'users', userId, 'sessions'),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    sessions = snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        mode:
          x.mode === 'podcast'
            ? 'podcast'
            : x.mode === 'interview'
              ? 'interview'
              : x.mode === 'reading'
                ? 'reading'
                : 'talk',
        topic: String(x.topic || ''),
        voiceId: String(x.voiceId || 'Kore'),
        voiceLabel: String(x.voiceLabel || 'Maya'),
        durationSeconds: Number(x.durationSeconds) || 0,
        wordCount: Number(x.wordCount) || 0,
        wordsPerMinute: Number(x.wordsPerMinute) || 0,
        fillerCount: Number(x.fillerCount) || 0,
        counterQuestionsAsked: Number(x.counterQuestionsAsked) || 0,
        overallScore: Number(x.overallScore) || 0,
        flowScore: Number(x.flowScore) || 0,
        vocabScore: Number(x.vocabScore) || 0,
        grammarScore: Number(x.grammarScore) || 0,
        confidenceScore: Number(x.confidenceScore) || 0,
        xpEarned: Number(x.xpEarned) || 0,
        summary: String(x.summary || ''),
        strengths: Array.isArray(x.strengths) ? x.strengths : [],
        improvements: Array.isArray(x.improvements) ? x.improvements : [],
        tomorrowFocus: String(x.tomorrowFocus || ''),
        corrections: Array.isArray(x.corrections) ? x.corrections : [],
        fillerBreakdown: x.fillerBreakdown && typeof x.fillerBreakdown === 'object' ? x.fillerBreakdown : {},
        transcriptPreview: String(x.transcriptPreview || ''),
        dateKey: String(x.dateKey || getTodayKey()),
        interviewMeta:
          x.interviewMeta && typeof x.interviewMeta === 'object'
            ? {
                difficulty:
                  x.interviewMeta.difficulty === 'easy' || x.interviewMeta.difficulty === 'hard'
                    ? x.interviewMeta.difficulty
                    : 'medium',
                skillLevel:
                  x.interviewMeta.skillLevel === 'beginner' || x.interviewMeta.skillLevel === 'strong'
                    ? x.interviewMeta.skillLevel
                    : 'intermediate',
                plannedMinutes: Number(x.interviewMeta.plannedMinutes) || 20,
                skills: String(x.interviewMeta.skills || ''),
                verdict: String(x.interviewMeta.verdict || 'Practice complete'),
                depthScore: Number(x.interviewMeta.depthScore) || 0,
                structureScore: Number(x.interviewMeta.structureScore) || 0,
              }
            : undefined,
        readingMeta:
          x.readingMeta && typeof x.readingMeta === 'object'
            ? {
                difficulty:
                  x.readingMeta.difficulty === 'storytelling' || x.readingMeta.difficulty === 'challenging'
                    ? x.readingMeta.difficulty
                    : 'everyday',
                targetWords: Number(x.readingMeta.targetWords) || 300,
                pronunciationScore: Number(x.readingMeta.pronunciationScore) || 0,
                accuracyScore: Number(x.readingMeta.accuracyScore) || 0,
                pacingScore: Number(x.readingMeta.pacingScore) || 0,
                skippedCount: Number(x.readingMeta.skippedCount) || 0,
                misreadCount: Number(x.readingMeta.misreadCount) || 0,
                verdict: String(x.readingMeta.verdict || 'Reading complete'),
                skippedWords: Array.isArray(x.readingMeta.skippedWords)
                  ? x.readingMeta.skippedWords.map(String)
                  : [],
                flaws: Array.isArray(x.readingMeta.flaws) ? x.readingMeta.flaws : [],
              }
            : undefined,
        createdAtMs: toMs(x.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, sessionsPath);
  }

  const briefsPath = `users/${userId}/briefs`;
  let briefs: PodcastBrief[] = [];
  try {
    const q = query(
      collection(db, 'users', userId, 'briefs'),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(20)
    );
    const snap = await getDocs(q);
    briefs = snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        topic: String(x.topic || ''),
        title: String(x.title || ''),
        category: String(x.category || 'Open Topic'),
        body: String(x.body || ''),
        wordCount: Number(x.wordCount) || 0,
        keyWords: Array.isArray(x.keyWords) ? x.keyWords : [],
        starterQuestions: Array.isArray(x.starterQuestions) ? x.starterQuestions : [],
        counterQuestions: Array.isArray(x.counterQuestions) ? x.counterQuestions : [],
        createdAtMs: toMs(x.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, briefsPath);
  }

  const phrasesPath = `users/${userId}/phrases`;
  let phrases: SavedPhrase[] = [];
  try {
    const q = query(
      collection(db, 'users', userId, 'phrases'),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(80)
    );
    const snap = await getDocs(q);
    phrases = snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        phrase: String(x.phrase || ''),
        meaning: String(x.meaning || ''),
        source: x.source === 'podcast' || x.source === 'report' ? x.source : 'custom',
        createdAtMs: toMs(x.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, phrasesPath);
  }

  return { profile, sessions, briefs, phrases };
}

export async function updateCloudPreferences(
  userId: string,
  updates: Pick<UserProfile, 'displayName' | 'preferredVoiceId' | 'preferredPace' | 'dailyGoalMinutes' | 'theme'>
): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      displayName: updates.displayName.slice(0, 80) || 'Speaker',
      preferredVoiceId: updates.preferredVoiceId.slice(0, 64),
      preferredPace: updates.preferredPace,
      dailyGoalMinutes: Math.max(5, Math.min(120, Math.round(updates.dailyGoalMinutes))),
      theme: updates.theme,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveCloudSession(
  userId: string,
  session: Omit<PracticeSession, 'id' | 'createdAtMs'>,
  nextStats: Pick<
    UserProfile,
    'xp' | 'level' | 'currentStreak' | 'bestStreak' | 'totalMinutes' | 'totalSessions' | 'lastPracticeDate'
  >
): Promise<PracticeSession> {
  const sessionId = makeDocId('sess');
  const sessionPath = `users/${userId}/sessions/${sessionId}`;
  const payload: Record<string, unknown> = {
    userId,
    mode: session.mode,
    topic: (session.topic || 'Daily English Talk').trim().slice(0, 160) || 'Daily English Talk',
    voiceId: (session.voiceId || 'Kore').trim().slice(0, 64) || 'Kore',
    voiceLabel: (session.voiceLabel || 'Maya').trim().slice(0, 64) || 'Maya',
    durationSeconds: Math.max(0, Math.min(7200, Math.round(session.durationSeconds))),
    wordCount: Math.max(0, Math.min(50000, Math.round(session.wordCount))),
    wordsPerMinute: Math.max(0, Math.min(400, Math.round(session.wordsPerMinute))),
    fillerCount: Math.max(0, Math.min(5000, Math.round(session.fillerCount))),
    counterQuestionsAsked: Math.max(0, Math.min(500, Math.round(session.counterQuestionsAsked))),
    overallScore: Math.max(0, Math.min(100, Math.round(session.overallScore))),
    flowScore: Math.max(0, Math.min(100, Math.round(session.flowScore))),
    vocabScore: Math.max(0, Math.min(100, Math.round(session.vocabScore))),
    grammarScore: Math.max(0, Math.min(100, Math.round(session.grammarScore))),
    confidenceScore: Math.max(0, Math.min(100, Math.round(session.confidenceScore))),
    xpEarned: Math.max(0, Math.min(2000, Math.round(session.xpEarned))),
    summary: (session.summary || 'Session completed.').slice(0, 1200),
    strengths: session.strengths.slice(0, 6).map((s) => String(s)),
    improvements: session.improvements.slice(0, 6).map((s) => String(s)),
    tomorrowFocus: (session.tomorrowFocus || 'Speak calmly for 30 minutes again tomorrow.').slice(0, 300),
    corrections: session.corrections.slice(0, 8),
    fillerBreakdown: session.fillerBreakdown || {},
    transcriptPreview: (session.transcriptPreview || '').slice(0, 8000),
    dateKey: session.dateKey.slice(0, 16),
    createdAt: serverTimestamp(),
  };
  if (session.interviewMeta) {
    payload.interviewMeta = {
      difficulty: session.interviewMeta.difficulty,
      skillLevel: session.interviewMeta.skillLevel,
      plannedMinutes: Math.max(5, Math.min(60, Math.round(session.interviewMeta.plannedMinutes))),
      skills: (session.interviewMeta.skills || '').slice(0, 400),
      verdict: (session.interviewMeta.verdict || 'Practice complete').slice(0, 80),
      depthScore: Math.max(0, Math.min(100, Math.round(session.interviewMeta.depthScore))),
      structureScore: Math.max(0, Math.min(100, Math.round(session.interviewMeta.structureScore))),
    };
  }
  if (session.readingMeta) {
    payload.readingMeta = {
      difficulty: session.readingMeta.difficulty,
      targetWords: Math.max(10, Math.min(2000, Math.round(session.readingMeta.targetWords))),
      pronunciationScore: Math.max(0, Math.min(100, Math.round(session.readingMeta.pronunciationScore))),
      accuracyScore: Math.max(0, Math.min(100, Math.round(session.readingMeta.accuracyScore))),
      pacingScore: Math.max(0, Math.min(100, Math.round(session.readingMeta.pacingScore))),
      skippedCount: Math.max(0, Math.min(2000, Math.round(session.readingMeta.skippedCount))),
      misreadCount: Math.max(0, Math.min(2000, Math.round(session.readingMeta.misreadCount))),
      verdict: (session.readingMeta.verdict || 'Reading complete').slice(0, 80),
      skippedWords: (session.readingMeta.skippedWords || []).slice(0, 25).map((w) => String(w).slice(0, 60)),
      flaws: (session.readingMeta.flaws || []).slice(0, 12).map((f) => ({
        word: String(f.word || '').slice(0, 80),
        heardAs: String(f.heardAs || '').slice(0, 80),
        phonetic: String(f.phonetic || '').slice(0, 80),
        tip: String(f.tip || '').slice(0, 260),
      })),
    };
  }
  try {
    await setDoc(doc(db, 'users', userId, 'sessions', sessionId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, sessionPath);
  }

  try {
    await updateDoc(doc(db, 'users', userId), {
      xp: nextStats.xp,
      level: nextStats.level,
      currentStreak: nextStats.currentStreak,
      bestStreak: nextStats.bestStreak,
      totalMinutes: nextStats.totalMinutes,
      totalSessions: nextStats.totalSessions,
      lastPracticeDate: nextStats.lastPracticeDate,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
  }

  return {
    ...session,
    id: sessionId,
    createdAtMs: Date.now(),
  };
}

export async function saveCloudBrief(
  userId: string,
  brief: Omit<PodcastBrief, 'id' | 'createdAtMs'>
): Promise<PodcastBrief> {
  const briefId = makeDocId('brief');
  const path = `users/${userId}/briefs/${briefId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'briefs', briefId), {
      userId,
      topic: (brief.topic || 'Podcast Topic').trim().slice(0, 160) || 'Podcast Topic',
      title: (brief.title || 'Podcast Brief').trim().slice(0, 180) || 'Podcast Brief',
      category: (brief.category || 'Open Topic').trim().slice(0, 60) || 'Open Topic',
      body: (brief.body || 'Podcast brief.').trim().slice(0, 12000) || 'Podcast brief.',
      wordCount: Math.max(0, Math.min(5000, Math.round(brief.wordCount))),
      keyWords: brief.keyWords.slice(0, 12),
      starterQuestions: brief.starterQuestions.slice(0, 6),
      counterQuestions: brief.counterQuestions.slice(0, 6),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
  return { ...brief, id: briefId, createdAtMs: Date.now() };
}

export async function saveCloudPhrase(
  userId: string,
  phrase: Omit<SavedPhrase, 'id' | 'createdAtMs'>
): Promise<SavedPhrase> {
  const phraseId = makeDocId('phr');
  const path = `users/${userId}/phrases/${phraseId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'phrases', phraseId), {
      userId,
      phrase: (phrase.phrase || 'Saved phrase').trim().slice(0, 240) || 'Saved phrase',
      meaning: (phrase.meaning || 'Saved note').trim().slice(0, 400) || 'Saved note',
      source: phrase.source,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
  return { ...phrase, id: phraseId, createdAtMs: Date.now() };
}

export async function deleteCloudPhrase(userId: string, phraseId: string): Promise<void> {
  const path = `users/${userId}/phrases/${phraseId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'phrases', phraseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteCloudSession(userId: string, sessionId: string): Promise<void> {
  const path = `users/${userId}/sessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'sessions', sessionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
