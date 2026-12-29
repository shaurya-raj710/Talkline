export type VoiceGender = 'female' | 'male';
export type SpeakingPace = 'calm' | 'natural' | 'challenge';
export type SessionMode = 'talk' | 'podcast' | 'interview' | 'reading';
export type InterviewDifficulty = 'easy' | 'medium' | 'hard';
export type InterviewSkillLevel = 'beginner' | 'intermediate' | 'strong';
export type ReadingDifficulty = 'everyday' | 'storytelling' | 'challenging';
export type ReadingLength = 300 | 500 | 1000;
export type AppTheme = 'dark' | 'light';
export type AppView = 'home' | 'podcast' | 'interview' | 'read' | 'talk' | 'voices' | 'progress' | 'report';

export interface ReadingTrickyWord {
  word: string;
  phonetic: string;
  tip: string;
}

export interface ReadingPassage {
  id: string;
  title: string;
  topic: string;
  difficulty: ReadingDifficulty;
  targetWords: ReadingLength;
  wordCount: number;
  body: string;
  trickyWords: ReadingTrickyWord[];
}

export interface PronunciationFlaw {
  word: string;
  heardAs: string;
  phonetic: string;
  tip: string;
}

export interface ReadingMeta {
  difficulty: ReadingDifficulty;
  targetWords: number;
  pronunciationScore: number;
  accuracyScore: number;
  pacingScore: number;
  skippedCount: number;
  misreadCount: number;
  verdict: string;
  skippedWords: string[];
  flaws: PronunciationFlaw[];
}

export interface InterviewConfig {
  topic: string;
  skills: string;
  skillLevel: InterviewSkillLevel;
  skillNote: string;
  difficulty: InterviewDifficulty;
  durationMinutes: 15 | 20 | 30;
}

export interface InterviewMeta {
  difficulty: InterviewDifficulty;
  skillLevel: InterviewSkillLevel;
  plannedMinutes: number;
  skills: string;
  verdict: string;
  depthScore: number;
  structureScore: number;
}

export interface VoiceOption {
  id: string;
  name: string;
  gender: VoiceGender;
  accent: string;
  tone: string;
  description: string;
  sampleLine: string;
  waveformSeed: number;
}

export interface KeyWordItem {
  word: string;
  meaning: string;
  example: string;
}

export interface PodcastBrief {
  id: string;
  topic: string;
  title: string;
  category: string;
  body: string;
  wordCount: number;
  keyWords: KeyWordItem[];
  starterQuestions: string[];
  counterQuestions: string[];
  createdAtMs: number;
}

export interface TranscriptTurn {
  id: string;
  speaker: 'user' | 'coach';
  text: string;
  timestampMs: number;
  fillers: string[];
  isQuestion: boolean;
}

export interface SentenceCorrection {
  said: string;
  better: string;
  why: string;
}

export interface PracticeSession {
  id: string;
  mode: SessionMode;
  topic: string;
  voiceId: string;
  voiceLabel: string;
  durationSeconds: number;
  wordCount: number;
  wordsPerMinute: number;
  fillerCount: number;
  counterQuestionsAsked: number;
  overallScore: number;
  flowScore: number;
  vocabScore: number;
  grammarScore: number;
  confidenceScore: number;
  xpEarned: number;
  summary: string;
  strengths: string[];
  improvements: string[];
  tomorrowFocus: string;
  corrections: SentenceCorrection[];
  fillerBreakdown: Record<string, number>;
  transcriptPreview: string;
  dateKey: string;
  interviewMeta?: InterviewMeta;
  readingMeta?: ReadingMeta;
  createdAtMs: number;
}

export interface SavedPhrase {
  id: string;
  phrase: string;
  meaning: string;
  source: 'podcast' | 'report' | 'custom';
  createdAtMs: number;
}

export interface UserProfile {
  userId: string;
  displayName: string;
  xp: number;
  level: number;
  currentStreak: number;
  bestStreak: number;
  totalMinutes: number;
  totalSessions: number;
  lastPracticeDate: string;
  preferredVoiceId: string;
  preferredPace: SpeakingPace;
  dailyGoalMinutes: number;
  theme: AppTheme;
}

export interface LevelInfo {
  level: number;
  title: string;
  minXp: number;
  nextXp: number | null;
  perk: string;
}
