import { useEffect, useRef, useState } from 'react';
import { Moon, Sun, Play, Square, LogIn, LogOut, RotateCcw, ArrowRight, Mic } from 'lucide-react';
import {
  DAILY_TALK_STARTERS,
  WARMUP_DRILLS,
  getLevelForXp,
  getTodayKey,
} from '../lib/constants';
import { requestTtsAudio } from '../lib/audio';
import { VoiceArt } from './VoiceArt';
import type {
  AppTheme,
  PracticeSession,
  UserProfile,
  VoiceOption,
} from '../types';

interface HomeViewProps {
  profile: UserProfile;
  sessions: PracticeSession[];
  activeVoice: VoiceOption;
  theme: AppTheme;
  isSignedIn: boolean;
  userDisplayName: string | null;
  onToggleTheme: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onStartTalk: (topic?: string) => void;
  onOpenPodcast: () => void;
  onOpenInterview: () => void;
  onOpenRead: () => void;
  onOpenVoices: () => void;
  onOpenProgress: () => void;
}

export function HomeView({
  profile,
  sessions,
  activeVoice,
  theme,
  isSignedIn,
  userDisplayName,
  onToggleTheme,
  onSignIn,
  onSignOut,
  onStartTalk,
  onOpenPodcast,
  onOpenInterview,
  onOpenRead,
  onOpenVoices,
  onOpenProgress,
}: HomeViewProps) {
  const [warmupIndex, setWarmupIndex] = useState(0);
  const [warmupSeconds, setWarmupSeconds] = useState(WARMUP_DRILLS[0].seconds);
  const [warmupRunning, setWarmupRunning] = useState(false);
  const [previewState, setPreviewState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [previewError, setPreviewError] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const reqIdRef = useRef(0);

  const levelInfo = getLevelForXp(profile.xp);
  const xpIntoLevel = profile.xp - levelInfo.minXp;
  const xpNeeded = levelInfo.nextXp ? levelInfo.nextXp - levelInfo.minXp : 1;
  const levelPct = levelInfo.nextXp ? Math.min(100, Math.round((xpIntoLevel / xpNeeded) * 100)) : 100;

  const todayKey = getTodayKey();
  const todayMinutes = Math.round(
    sessions
      .filter((s) => s.dateKey === todayKey)
      .reduce((acc, s) => acc + s.durationSeconds, 0) / 60
  );
  const averageScore =
    sessions.length > 0
      ? Math.round(sessions.reduce((acc, s) => acc + s.overallScore, 0) / sessions.length)
      : null;

  // Build 7-day activity strip (oldest -> today)
  const dayTiles = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const key = getTodayKey(d);
    const practiced = sessions.some((s) => s.dateKey === key);
    const dayLabel = d.toLocaleDateString('en-US', { weekday: 'short' });
    const dayNum = d.getDate();
    return {
      key,
      dayLabel,
      dayNum,
      practiced,
      isToday: i === 6,
    };
  });

  useEffect(() => {
    if (!warmupRunning) return;
    const id = window.setInterval(() => {
      setWarmupSeconds((prev) => {
        if (prev <= 1) {
          setWarmupRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [warmupRunning]);

  useEffect(() => {
    return () => {
      reqIdRef.current += 1;
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const handleHearVoice = async () => {
    if (previewState === 'playing' && audioRef.current) {
      reqIdRef.current += 1;
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setPreviewState('idle');
      return;
    }
    const reqId = ++reqIdRef.current;
    audioRef.current?.pause();
    setPreviewError('');
    setPreviewState('loading');
    try {
      const audio = await requestTtsAudio(
        activeVoice.sampleLine,
        activeVoice.id,
        profile.preferredPace
      );
      if (reqIdRef.current !== reqId) {
        audio.pause();
        return;
      }
      audioRef.current = audio;
      audio.onended = () => {
        if (reqIdRef.current === reqId) setPreviewState('idle');
      };
      audio.onerror = () => {
        if (reqIdRef.current === reqId) {
          setPreviewState('idle');
          setPreviewError('Voice audio could not play right now.');
        }
      };
      await audio.play();
      if (reqIdRef.current === reqId) setPreviewState('playing');
    } catch (err) {
      if (reqIdRef.current === reqId) {
        setPreviewState('idle');
        setPreviewError(err instanceof Error ? err.message : 'Voice preview failed.');
      }
    }
  };

  const drill = WARMUP_DRILLS[warmupIndex];

  const handleNextDrill = () => {
    const next = (warmupIndex + 1) % WARMUP_DRILLS.length;
    setWarmupRunning(false);
    setWarmupIndex(next);
    setWarmupSeconds(WARMUP_DRILLS[next].seconds);
  };

  const handleResetDrill = () => {
    setWarmupRunning(false);
    setWarmupSeconds(drill.seconds);
  };

  return (
    <div className="max-w-[1200px] mx-auto px-5 md:px-8 pb-16">
      {/* Compact Workspace Toolbar: Theme + Save Account */}
      <div className="flex flex-wrap items-center justify-between gap-4 py-4 border-b border-[#DEDAD0] dark:border-[#1E1E1E] text-sm">
        <div className="flex items-center gap-2 text-[#55534D] dark:text-[#A9A79F]">
          <span className="font-semibold text-[#111111] dark:text-[#F4F3EE]">
            {isSignedIn && userDisplayName ? `Hello, ${userDisplayName}` : 'Practice room'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {isSignedIn ? 'Synced to your account' : 'Guest mode (saved in this browser)'}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D4CFC2] dark:border-[#2C2C2C] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400] transition-colors whitespace-nowrap shrink-0"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-[#FFD400]" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>

          {isSignedIn ? (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D4CFC2] dark:border-[#2C2C2C] text-[#55534D] dark:text-[#B5B3AB] hover:text-[#111111] dark:hover:text-[#F4F3EE] hover:border-[#E6392E] transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold rounded-lg bg-[#111111] dark:bg-[#F4F3EE] text-white dark:text-[#080808] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Save with Google</span>
            </button>
          )}
        </div>
      </div>

      {/* Hero Split — items-stretch for balanced two-column presence */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch pt-8 md:pt-12">
        <div className="lg:col-span-7 flex flex-col justify-center">
          <p className="text-xs font-semibold text-[#C92A22] dark:text-[#E6392E] tracking-wide mb-4">
            Talkline · Daily habit · 30 minutes out loud
          </p>
          <h1 className="font-display text-[clamp(2.5rem,5vw,4.15rem)] font-extrabold leading-[1.03] tracking-[-0.03em] text-[#111111] dark:text-[#F4F3EE] max-w-xl">
            Speak every day. Lose the fumble.
          </h1>
          <p className="mt-5 text-base md:text-lg leading-relaxed text-[#4F4D47] dark:text-[#B7B5AD] max-w-[56ch]">
            Sit down for thirty calm minutes with a natural voice partner. Talk through real ideas,
            read a short brief before your podcast, and see exactly which habits to sharpen tomorrow.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onStartTalk()}
              className="btn-smooth inline-flex items-center gap-2.5 px-6 py-3.5 bg-[#FFD400] text-[#080808] font-bold text-sm rounded-xl hover:bg-[#E5BF00] whitespace-nowrap shrink-0"
            >
              <Mic className="w-4 h-4" />
              <span>Start 30-Min Talk</span>
            </button>

            <button
              type="button"
              onClick={onOpenPodcast}
              className="btn-smooth inline-flex items-center gap-2 px-4 py-3.5 border border-[#CFCAC0] dark:border-[#303030] text-[#111111] dark:text-[#F4F3EE] font-semibold text-sm rounded-xl hover:border-[#FFD400] whitespace-nowrap shrink-0"
            >
              <span>Podcast Mode</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenInterview}
              className="btn-smooth inline-flex items-center gap-2 px-4 py-3.5 border border-[#CFCAC0] dark:border-[#303030] text-[#111111] dark:text-[#F4F3EE] font-semibold text-sm rounded-xl hover:border-[#E6392E] whitespace-nowrap shrink-0"
            >
              <span>Mock Interview</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenRead}
              className="btn-smooth inline-flex items-center gap-2 px-4 py-3.5 border border-[#CFCAC0] dark:border-[#303030] text-[#111111] dark:text-[#F4F3EE] font-semibold text-sm rounded-xl hover:border-[#FFD400] whitespace-nowrap shrink-0"
            >
              <span>Read Aloud</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {/* Active Coach Compact Strip */}
          <div className="mt-9 pt-6 border-t border-[#DEDAD0] dark:border-[#1E1E1E] flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <VoiceArt
                name={activeVoice.name}
                gender={activeVoice.gender}
                seed={activeVoice.waveformSeed}
                active
                size="sm"
              />
              <div>
                <div className="font-display font-bold text-base text-[#111111] dark:text-[#F4F3EE]">
                  {activeVoice.name}
                </div>
                <div className="text-xs text-[#5E5B54] dark:text-[#9F9D95]">
                  {activeVoice.gender === 'female' ? 'Female' : 'Male'} · {activeVoice.tone} ·{' '}
                  {profile.preferredPace} pace
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleHearVoice}
                disabled={previewState === 'loading'}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D4CFC2] dark:border-[#2C2C2C] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {previewState === 'playing' ? (
                  <Square className="w-3 h-3 fill-current text-[#E6392E]" />
                ) : (
                  <Play className="w-3 h-3 fill-current text-[#FFD400]" />
                )}
                <span>
                  {previewState === 'loading'
                    ? 'Loading...'
                    : previewState === 'playing'
                      ? 'Stop'
                      : 'Hear voice'}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenVoices}
                className="text-xs font-semibold text-[#5E5B54] dark:text-[#B5B3AB] underline underline-offset-4 hover:text-[#111111] dark:hover:text-[#FFD400] whitespace-nowrap shrink-0"
              >
                Change (10 voices)
              </button>
            </div>
          </div>
          {previewError && (
            <p className="mt-2 text-xs text-[#C92A22] dark:text-[#E6392E]">{previewError}</p>
          )}
        </div>

        <div className="lg:col-span-5">
          <div className="relative h-full min-h-[280px] lg:min-h-[400px] rounded-2xl overflow-hidden border border-[#DEDAD0] dark:border-[#242424] bg-[#121212]">
            <img
              src="/src/assets/images/hero_studio_mic_1797777593129.jpg"
              alt="Matte black studio microphone lit with warm yellow light"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
            <div className="absolute bottom-0 inset-x-0 p-6">
              <div className="text-xs font-semibold text-[#FFD400] mb-1">
                Today&apos;s session target
              </div>
              <div className="font-display text-2xl font-bold text-[#F4F3EE] tabular-nums">
                {profile.dailyGoalMinutes}:00 calm conversation
              </div>
              <div className="text-xs text-[#C7C5BE] mt-1">
                Natural speaking · Live transcript · End-of-talk fluency score
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Full-width 4-Column KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border border-[#DEDAD0] dark:border-[#242424] rounded-2xl overflow-hidden bg-white dark:bg-[#111111] mt-10">
        <div className="p-5 md:p-6 border-b lg:border-b-0 border-r border-[#DEDAD0] dark:border-[#242424]">
          <div className="text-xs font-medium text-[#5E5B54] dark:text-[#9F9D95]">Daily streak</div>
          <div className="mt-2 font-display text-3xl font-extrabold tabular-nums text-[#C92A22] dark:text-[#E6392E]">
            {profile.currentStreak}
            <span className="text-base font-semibold ml-1 text-[#5E5B54] dark:text-[#9F9D95]">
              {profile.currentStreak === 1 ? 'day' : 'days'}
            </span>
          </div>
          <div className="mt-1 text-xs text-[#5E5B54] dark:text-[#8E8C85] tabular-nums">
            Best: {profile.bestStreak} days
          </div>
        </div>

        <div className="p-5 md:p-6 border-b lg:border-b-0 lg:border-r border-[#DEDAD0] dark:border-[#242424]">
          <div className="text-xs font-medium text-[#5E5B54] dark:text-[#9F9D95]">Current level</div>
          <div className="mt-2 font-display text-2xl font-extrabold text-[#111111] dark:text-[#F4F3EE] truncate">
            Lvl {levelInfo.level} · {levelInfo.title}
          </div>
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#E8E4DA] dark:bg-[#242424] overflow-hidden">
            <div
              className="h-full bg-[#FFD400] transition-all"
              style={{ width: `${levelPct}%` }}
            />
          </div>
          <div className="mt-1.5 text-xs text-[#5E5B54] dark:text-[#8E8C85] tabular-nums">
            {levelInfo.nextXp
              ? `${profile.xp} / ${levelInfo.nextXp} XP`
              : `${profile.xp} XP · Max level`}
          </div>
        </div>

        <div className="p-5 md:p-6 border-r border-[#DEDAD0] dark:border-[#242424]">
          <div className="text-xs font-medium text-[#5E5B54] dark:text-[#9F9D95]">Minutes today</div>
          <div className="mt-2 font-display text-3xl font-extrabold tabular-nums text-[#111111] dark:text-[#FFD400]">
            {todayMinutes}
            <span className="text-base font-semibold ml-1 text-[#5E5B54] dark:text-[#9F9D95]">
              / {profile.dailyGoalMinutes}m
            </span>
          </div>
          <div className="mt-1 text-xs text-[#5E5B54] dark:text-[#8E8C85] tabular-nums">
            Total logged: {profile.totalMinutes} min
          </div>
        </div>

        <div className="p-5 md:p-6">
          <div className="text-xs font-medium text-[#5E5B54] dark:text-[#9F9D95]">Average fluency</div>
          <div className="mt-2 font-display text-3xl font-extrabold tabular-nums text-[#111111] dark:text-[#F4F3EE]">
            {averageScore !== null ? averageScore : '—'}
            {averageScore !== null && (
              <span className="text-base font-semibold ml-1 text-[#5E5B54] dark:text-[#9F9D95]">
                / 100
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenProgress}
            className="mt-1 text-xs font-semibold text-[#5E5B54] dark:text-[#A9A79F] underline underline-offset-4 hover:text-[#111111] dark:hover:text-[#FFD400]"
          >
            {sessions.length === 0 ? 'Finish a talk to score' : `${sessions.length} saved reports`}
          </button>
        </div>
      </section>

      {/* 7-Day Streak Strip */}
      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <h2 className="font-display text-xl font-bold text-[#111111] dark:text-[#F4F3EE]">
            Last 7 days
          </h2>
          <span className="text-xs text-[#5E5B54] dark:text-[#9F9D95]">
            Miss zero days to grow your streak
          </span>
        </div>

        <div className="grid grid-cols-7 gap-2 md:gap-3">
          {dayTiles.map((day) => (
            <div
              key={day.key}
              className={`rounded-xl border p-3 md:p-4 text-center ${
                day.practiced
                  ? 'bg-[#FFD400] border-[#FFD400] text-[#080808]'
                  : day.isToday
                    ? 'bg-white dark:bg-[#141414] border-[#E6392E] text-[#111111] dark:text-[#F4F3EE]'
                    : 'bg-white dark:bg-[#111111] border-[#DEDAD0] dark:border-[#242424] text-[#5E5B54] dark:text-[#8E8C85]'
              }`}
            >
              <div className="text-[11px] font-semibold">{day.dayLabel}</div>
              <div className="font-display text-lg md:text-2xl font-extrabold tabular-nums mt-0.5">
                {day.dayNum}
              </div>
              <div className="text-[10px] font-bold mt-1 hidden sm:block">
                {day.practiced ? 'Done' : day.isToday ? 'Today' : 'Rest'}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Warm-Up & Quick Topics Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 mt-12">
        {/* 60-Second Warm-up */}
        <div className="lg:col-span-5 border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6 md:p-7 flex flex-col justify-between">
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-display text-xl font-bold text-[#111111] dark:text-[#F4F3EE]">
                Quick voice warm-up
              </h2>
              <span className="font-mono text-lg font-semibold tabular-nums text-[#C92A22] dark:text-[#E6392E]">
                00:{String(warmupSeconds).padStart(2, '0')}
              </span>
            </div>
            <p className="mt-3 text-xs font-semibold text-[#5E5B54] dark:text-[#FFD400]">
              {drill.title}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-[#3F3D38] dark:text-[#C5C3BC]">
              {drill.prompt}
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setWarmupRunning((r) => !r)}
              className="px-4 py-2 text-xs font-bold bg-[#111111] dark:bg-[#FFD400] text-white dark:text-[#080808] rounded-lg hover:opacity-90 transition-opacity"
            >
              {warmupRunning ? 'Pause timer' : warmupSeconds === 0 ? 'Done' : 'Start warm-up'}
            </button>
            <button
              type="button"
              onClick={handleResetDrill}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-[#D4CFC2] dark:border-[#2C2C2C] text-[#111111] dark:text-[#F4F3EE] rounded-lg hover:border-[#FFD400]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={handleNextDrill}
              className="text-xs font-semibold text-[#5E5B54] dark:text-[#A9A79F] underline underline-offset-4 hover:text-[#111111] dark:hover:text-[#F4F3EE] ml-auto"
            >
              Next drill
            </button>
          </div>
        </div>

        {/* Pick a Conversation Starter */}
        <div className="lg:col-span-7 border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6 md:p-7">
          <div className="flex items-baseline justify-between gap-2 mb-4">
            <h2 className="font-display text-xl font-bold text-[#111111] dark:text-[#F4F3EE]">
              Pick today&apos;s talk prompt
            </h2>
            <span className="text-xs text-[#5E5B54] dark:text-[#9F9D95]">Click any line to start</span>
          </div>

          <div className="divide-y divide-[#E7E3D8] dark:divide-[#202020]">
            {DAILY_TALK_STARTERS.map((starter) => (
              <button
                key={starter}
                type="button"
                onClick={() => onStartTalk(starter)}
                className="w-full py-3.5 flex items-center justify-between gap-4 text-left group hover:text-[#C92A22] dark:hover:text-[#FFD400] transition-colors"
              >
                <span className="text-sm font-medium text-[#1F1E1C] dark:text-[#E7E5DE] group-hover:text-[#C92A22] dark:group-hover:text-[#FFD400]">
                  {starter}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0 text-[#88857D] group-hover:translate-x-0.5 group-hover:text-[#C92A22] dark:group-hover:text-[#FFD400] transition-transform" />
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
