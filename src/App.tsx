import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  signInWithGoogle,
  signOutAccount,
  testFirestoreConnection,
} from './lib/firebase';
import {
  computeNextStats,
  createDefaultProfile,
  deleteCloudPhrase,
  deleteCloudSession,
  loadCloudWorkspace,
  loadLocalState,
  saveCloudBrief,
  saveCloudPhrase,
  saveCloudSession,
  saveLocalState,
  updateCloudPreferences,
} from './lib/storage';
import { DAILY_TALK_STARTERS, VOICE_OPTIONS } from './lib/constants';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopBar } from './components/TopBar';
import { HomeView } from './components/HomeView';
import { VoicesView } from './components/VoicesView';
import { PodcastView } from './components/PodcastView';
import { InterviewView } from './components/InterviewView';
import { ReadAloudView } from './components/ReadAloudView';
import { TalkSessionView } from './components/TalkSessionView';
import { ReportView } from './components/ReportView';
import { ProgressView } from './components/ProgressView';
import type {
  AppTheme,
  AppView,
  InterviewConfig,
  PodcastBrief,
  PracticeSession,
  SavedPhrase,
  SessionMode,
  SpeakingPace,
  UserProfile,
} from './types';

const PUBLIC_VIEW_META: Record<
  AppView,
  { path: string | null; title: string; description: string }
> = {
  home: {
    path: '/',
    title: 'Talkline — Daily English Speaking Practice Studio',
    description:
      'Practice speaking English daily with Talkline. Real-time voice talks, podcast debates, mock interviews, read-aloud pronunciation checks, and fluency reports.',
  },
  podcast: {
    path: '/podcast',
    title: 'Talkline Podcast Room — 1,000-Word Briefs & Live Debates',
    description:
      'Read a focused 1,000-word briefing on Talkline, save key vocabulary, and jump straight into a live two-way podcast discussion.',
  },
  interview: {
    path: '/interview',
    title: 'Talkline Mock Interview — Realistic English Job Practice',
    description:
      'Run realistic 15, 20, or 30-minute mock interviews on Talkline tailored to your skills, difficulty level, and detailed hiring feedback.',
  },
  read: {
    path: '/read',
    title: 'Talkline Read Aloud — English Pronunciation & Pacing Check',
    description:
      'Read 300, 500, or 1,000-word passages aloud on Talkline to spot mispronounced words, skipped phrases, and speaking pace.',
  },
  voices: {
    path: '/voices',
    title: 'Talkline Voices — 10 Natural English Speaking Partners',
    description:
      'Audition 10 distinct Talkline voices and set your ideal speaking pace for calm conversations, debates, and mock interviews.',
  },
  progress: {
    path: '/progress',
    title: 'Talkline Progress — Fluency Reports, Streaks & Saved Phrases',
    description:
      'Track your daily English speaking streak, XP level, past session reports, and saved phrases in Talkline.',
  },
  talk: {
    path: null,
    title: 'Live Practice Session — Talkline',
    description: 'Active live English speaking session in Talkline.',
  },
  report: {
    path: null,
    title: 'Session Fluency Report — Talkline',
    description: 'Detailed English fluency and pronunciation report in Talkline.',
  },
};

function getInitialViewFromPath(): AppView {
  if (typeof window === 'undefined') return 'home';
  const clean = window.location.pathname.replace(/\/+$/, '') || '/';
  const match = (Object.entries(PUBLIC_VIEW_META) as [AppView, { path: string | null }][]).find(
    ([, meta]) => meta.path === clean
  );
  return match ? match[0] : 'home';
}

function TalklineApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [profile, setProfile] = useState<UserProfile>(() => loadLocalState().profile);
  const [sessions, setSessions] = useState<PracticeSession[]>(() => loadLocalState().sessions);
  const [briefs, setBriefs] = useState<PodcastBrief[]>(() => loadLocalState().briefs);
  const [phrases, setPhrases] = useState<SavedPhrase[]>(() => loadLocalState().phrases);

  const [view, setView] = useState<AppView>(() => getInitialViewFromPath());
  const [activeMode, setActiveMode] = useState<SessionMode>('talk');
  const [activeTopic, setActiveTopic] = useState(DAILY_TALK_STARTERS[0]);
  const [activeBrief, setActiveBrief] = useState<PodcastBrief | null>(null);
  const [activeInterviewConfig, setActiveInterviewConfig] = useState<InterviewConfig | null>(null);
  const [activeReport, setActiveReport] = useState<PracticeSession | null>(null);
  const [leveledUpTo, setLeveledUpTo] = useState<number | null>(null);
  const [syncNotice, setSyncNotice] = useState('');

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (profile.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [profile.theme]);

  // Keep page URL, <title>, meta descriptions, OpenGraph URL, and canonical link synced per view
  useEffect(() => {
    const effectiveView: AppView = view === 'report' && !activeReport ? 'progress' : view;
    const meta = PUBLIC_VIEW_META[effectiveView];
    if (meta.path && window.location.pathname !== meta.path) {
      window.history.replaceState(null, '', meta.path);
    }
    document.title = meta.title;
    const canonicalHref =
      window.location.origin + (meta.path || window.location.pathname);

    const setMeta = (selector: string, attr: 'name' | 'property', key: string, content: string) => {
      let el = document.querySelector(selector) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    setMeta('meta[name="description"]', 'name', 'description', meta.description);
    setMeta('meta[property="og:title"]', 'property', 'og:title', meta.title);
    setMeta('meta[property="og:description"]', 'property', 'og:description', meta.description);
    setMeta('meta[property="og:url"]', 'property', 'og:url', canonicalHref);
    setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', meta.title);
    setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', meta.description);

    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', canonicalHref);
  }, [view, activeReport]);

  // Persist guest local state when signed out
  useEffect(() => {
    if (!authReady || user) return;
    saveLocalState({ profile, sessions, briefs, phrases });
  }, [authReady, user, profile, sessions, briefs, phrases]);

  // Verify Firestore connection and listen to auth state
  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          setSyncNotice('');
          const workspace = await loadCloudWorkspace(
            nextUser.uid,
            nextUser.displayName || nextUser.email?.split('@')[0] || 'Speaker'
          );
          setProfile(workspace.profile);
          setSessions(workspace.sessions);
          setBriefs(workspace.briefs);
          setPhrases(workspace.phrases);
        } catch {
          setSyncNotice('Could not load cloud progress right now.');
        }
      } else {
        const local = loadLocalState();
        setProfile(local.profile);
        setSessions(local.sessions);
        setBriefs(local.briefs);
        setPhrases(local.phrases);
      }
    });
    return () => unsub();
  }, []);

  const activeVoice =
    VOICE_OPTIONS.find((v) => v.id === profile.preferredVoiceId) || VOICE_OPTIONS[0];

  const persistPrefs = async (next: UserProfile) => {
    setProfile(next);
    if (user) {
      try {
        await updateCloudPreferences(user.uid, {
          displayName: next.displayName,
          preferredVoiceId: next.preferredVoiceId,
          preferredPace: next.preferredPace,
          dailyGoalMinutes: next.dailyGoalMinutes,
          theme: next.theme,
        });
      } catch {
        setSyncNotice('Preference update could not sync.');
      }
    }
  };

  const handleToggleTheme = () => {
    const nextTheme: AppTheme = profile.theme === 'dark' ? 'light' : 'dark';
    void persistPrefs({ ...profile, theme: nextTheme });
  };

  const handleSelectVoice = (voiceId: string) => {
    void persistPrefs({ ...profile, preferredVoiceId: voiceId });
  };

  const handleSelectPace = (pace: SpeakingPace) => {
    void persistPrefs({ ...profile, preferredPace: pace });
  };

  const handleUpdateGoal = (minutes: number) => {
    void persistPrefs({ ...profile, dailyGoalMinutes: minutes });
  };

  const handleSignIn = async () => {
    setSyncNotice('');
    try {
      await signInWithGoogle();
    } catch {
      setSyncNotice('Google sign-in was closed before finishing.');
    }
  };

  const handleSignOut = async () => {
    await signOutAccount();
    setProfile(createDefaultProfile());
    setView('home');
  };

  const handleStartTalk = (customTopic?: string) => {
    setActiveMode('talk');
    setActiveBrief(null);
    setActiveInterviewConfig(null);
    setActiveTopic(
      customTopic || DAILY_TALK_STARTERS[Math.floor(Math.random() * DAILY_TALK_STARTERS.length)]
    );
    setView('talk');
    window.scrollTo(0, 0);
  };

  const handleStartPodcast = (brief: PodcastBrief) => {
    setActiveMode('podcast');
    setActiveBrief(brief);
    setActiveInterviewConfig(null);
    setActiveTopic(brief.title);
    setView('talk');
    window.scrollTo(0, 0);
  };

  const handleStartInterview = (config: InterviewConfig) => {
    setActiveMode('interview');
    setActiveBrief(null);
    setActiveInterviewConfig(config);
    setActiveTopic(config.topic);
    setView('talk');
    window.scrollTo(0, 0);
  };

  const handleSaveBrief = async (
    briefData: Omit<PodcastBrief, 'id' | 'createdAtMs'>
  ): Promise<PodcastBrief> => {
    if (user) {
      try {
        const saved = await saveCloudBrief(user.uid, briefData);
        setBriefs((prev) => [saved, ...prev]);
        return saved;
      } catch {
        setSyncNotice('Brief ready — opened locally. Cloud sync could not save it right now.');
      }
    }
    const localBrief: PodcastBrief = {
      ...briefData,
      id: `brief_${Date.now()}`,
      createdAtMs: Date.now(),
    };
    setBriefs((prev) => [localBrief, ...prev]);
    return localBrief;
  };

  const handleFinishSession = async (
    sessionData: Omit<PracticeSession, 'id' | 'createdAtMs'>
  ) => {
    const prevLevel = profile.level;
    const nextStats = computeNextStats(
      profile,
      sessionData.durationSeconds,
      sessionData.xpEarned
    );
    const nextProfile: UserProfile = { ...profile, ...nextStats };
    setProfile(nextProfile);
    setLeveledUpTo(nextStats.level > prevLevel ? nextStats.level : null);

    let saved: PracticeSession;
    if (user) {
      try {
        saved = await saveCloudSession(user.uid, sessionData, nextStats);
      } catch {
        saved = {
          ...sessionData,
          id: `sess_${Date.now()}`,
          createdAtMs: Date.now(),
        };
        setSyncNotice('Report ready — saved on this device. Cloud sync failed this time.');
      }
    } else {
      saved = {
        ...sessionData,
        id: `sess_${Date.now()}`,
        createdAtMs: Date.now(),
      };
    }

    setSessions((prev) => [saved, ...prev]);
    setActiveReport(saved);
    setView('report');
    window.scrollTo(0, 0);
  };

  const handleSavePhrase = async (
    phrase: string,
    meaning: string,
    source: 'podcast' | 'report' | 'custom'
  ) => {
    const cleanPhrase = phrase.trim();
    const cleanMeaning = meaning.trim();
    if (!cleanPhrase || !cleanMeaning) return;

    if (user) {
      try {
        const saved = await saveCloudPhrase(user.uid, {
          phrase: cleanPhrase,
          meaning: cleanMeaning,
          source,
        });
        setPhrases((prev) => [saved, ...prev]);
        return;
      } catch {
        setSyncNotice('Phrase saved on this device. Cloud sync could not save it right now.');
      }
    }
    const localItem: SavedPhrase = {
      id: `phr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      phrase: cleanPhrase,
      meaning: cleanMeaning,
      source,
      createdAtMs: Date.now(),
    };
    setPhrases((prev) => [localItem, ...prev]);
  };

  const handleDeletePhrase = async (phraseId: string) => {
    setPhrases((prev) => prev.filter((p) => p.id !== phraseId));
    if (user) {
      try {
        await deleteCloudPhrase(user.uid, phraseId);
      } catch {
        setSyncNotice('Removed locally — cloud delete could not sync right now.');
      }
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    if (user) {
      try {
        await deleteCloudSession(user.uid, sessionId);
      } catch {
        setSyncNotice('Removed locally — cloud delete could not sync right now.');
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F4EE] dark:bg-[#080808] text-[#111111] dark:text-[#F4F3EE] transition-colors">
      <TopBar
        currentView={view}
        onNavigate={(next) => {
          setView(next);
          window.scrollTo(0, 0);
        }}
        onStartTalk={() => handleStartTalk()}
      />

      {syncNotice && (
        <div className="max-w-[1200px] w-full mx-auto px-5 md:px-8 pt-4">
          <div className="px-4 py-2.5 rounded-lg border border-[#E6392E] bg-[#FFF2F1] dark:bg-[#1E0F0E] text-xs font-medium text-[#C92A22] dark:text-[#FF8A80]">
            {syncNotice}
          </div>
        </div>
      )}

      <main key={view} className="flex-1 page-enter">
        {view === 'home' && (
          <HomeView
            profile={profile}
            sessions={sessions}
            activeVoice={activeVoice}
            theme={profile.theme}
            isSignedIn={Boolean(user)}
            userDisplayName={user?.displayName || profile.displayName}
            onToggleTheme={handleToggleTheme}
            onSignIn={() => void handleSignIn()}
            onSignOut={() => void handleSignOut()}
            onStartTalk={handleStartTalk}
            onOpenPodcast={() => setView('podcast')}
            onOpenInterview={() => setView('interview')}
            onOpenRead={() => setView('read')}
            onOpenVoices={() => setView('voices')}
            onOpenProgress={() => setView('progress')}
          />
        )}

        {view === 'podcast' && (
          <PodcastView
            savedBriefs={briefs}
            activeVoice={activeVoice}
            pace={profile.preferredPace}
            onSaveBrief={handleSaveBrief}
            onStartPodcast={handleStartPodcast}
            onSavePhrase={handleSavePhrase}
          />
        )}

        {view === 'interview' && (
          <InterviewView
            activeVoice={activeVoice}
            onChangeVoice={() => setView('voices')}
            onStartInterview={handleStartInterview}
          />
        )}

        {view === 'read' && (
          <ReadAloudView
            activeVoice={activeVoice}
            pace={profile.preferredPace}
            onFinish={handleFinishSession}
          />
        )}

        {view === 'voices' && (
          <VoicesView
            selectedVoiceId={profile.preferredVoiceId}
            selectedPace={profile.preferredPace}
            onSelectVoice={handleSelectVoice}
            onSelectPace={handleSelectPace}
          />
        )}

        {view === 'talk' && (
          <TalkSessionView
            mode={activeMode}
            topic={activeTopic}
            brief={activeBrief}
            interviewConfig={activeInterviewConfig}
            activeVoice={activeVoice}
            pace={profile.preferredPace}
            dailyGoalMinutes={profile.dailyGoalMinutes}
            onFinish={handleFinishSession}
            onExit={() => setView('home')}
          />
        )}

        {view === 'report' && activeReport && (
          <ReportView
            session={activeReport}
            totalXp={profile.xp}
            leveledUpTo={leveledUpTo}
            activeVoice={activeVoice}
            pace={profile.preferredPace}
            onBack={() => {
              setLeveledUpTo(null);
              setView('progress');
            }}
            onStartAnother={() => handleStartTalk()}
            onSavePhrase={handleSavePhrase}
          />
        )}

        {(view === 'progress' || (view === 'report' && !activeReport)) && (
          <ProgressView
            profile={profile}
            sessions={sessions}
            phrases={phrases}
            activeVoice={activeVoice}
            pace={profile.preferredPace}
            onUpdateGoal={handleUpdateGoal}
            onOpenReport={(s) => {
              setLeveledUpTo(null);
              setActiveReport(s);
              setView('report');
              window.scrollTo(0, 0);
            }}
            onDeleteSession={(id) => void handleDeleteSession(id)}
            onAddPhrase={(phrase, meaning) => handleSavePhrase(phrase, meaning, 'custom')}
            onDeletePhrase={(id) => void handleDeletePhrase(id)}
          />
        )}
      </main>

      <footer className="border-t border-[#DEDAD0] dark:border-[#1E1E1E] py-6">
        <div className="max-w-[1200px] mx-auto px-5 md:px-8 flex flex-wrap items-center justify-between gap-4 text-xs text-[#66635B] dark:text-[#8E8C85]">
          <span className="font-display font-bold text-sm text-[#111111] dark:text-[#F4F3EE]">
            Talkline
          </span>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={handleToggleTheme}
              className="hover:text-[#111111] dark:hover:text-[#FFD400] transition-colors"
            >
              {profile.theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
            </button>
            <button
              type="button"
              onClick={() => setView('voices')}
              className="hover:text-[#111111] dark:hover:text-[#FFD400] transition-colors"
            >
              10 Voices
            </button>
            <button
              type="button"
              onClick={() => setView('podcast')}
              className="hover:text-[#111111] dark:hover:text-[#FFD400] transition-colors"
            >
              Podcast Room
            </button>
            <button
              type="button"
              onClick={() => setView('interview')}
              className="hover:text-[#111111] dark:hover:text-[#FFD400] transition-colors"
            >
              Interview Mode
            </button>
            <button
              type="button"
              onClick={() => setView('read')}
              className="hover:text-[#111111] dark:hover:text-[#FFD400] transition-colors"
            >
              Read Aloud
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TalklineApp />
    </ErrorBoundary>
  );
}
