import { useEffect, useRef, useState } from 'react';
import { Trash2, Play, Square, Plus } from 'lucide-react';
import { LEVELS, formatClock, getLevelForXp } from '../lib/constants';
import { requestTtsAudio } from '../lib/audio';
import type {
  PracticeSession,
  SavedPhrase,
  SpeakingPace,
  UserProfile,
  VoiceOption,
} from '../types';

interface ProgressViewProps {
  profile: UserProfile;
  sessions: PracticeSession[];
  phrases: SavedPhrase[];
  activeVoice: VoiceOption;
  pace: SpeakingPace;
  onUpdateGoal: (minutes: number) => void;
  onOpenReport: (session: PracticeSession) => void;
  onDeleteSession: (sessionId: string) => void;
  onAddPhrase: (phrase: string, meaning: string) => Promise<void>;
  onDeletePhrase: (phraseId: string) => void;
}

const GOAL_OPTIONS = [15, 20, 30, 45, 60];

export function ProgressView({
  profile,
  sessions,
  phrases,
  activeVoice,
  pace,
  onUpdateGoal,
  onOpenReport,
  onDeleteSession,
  onAddPhrase,
  onDeletePhrase,
}: ProgressViewProps) {
  const [tab, setTab] = useState<'levels' | 'history' | 'phrases'>('levels');
  const [newPhrase, setNewPhrase] = useState('');
  const [newMeaning, setNewMeaning] = useState('');
  const [addingPhrase, setAddingPhrase] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [loadingPhraseId, setLoadingPhraseId] = useState<string | null>(null);
  const [phraseError, setPhraseError] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    return () => {
      reqIdRef.current += 1;
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const levelInfo = getLevelForXp(profile.xp);

  const handleHearPhrase = async (id: string, text: string) => {
    setPhraseError('');
    if (playingId === id && audioRef.current) {
      reqIdRef.current += 1;
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setPlayingId(null);
      return;
    }
    const reqId = ++reqIdRef.current;
    audioRef.current?.pause();
    setPlayingId(null);
    setLoadingPhraseId(id);
    try {
      const audio = await requestTtsAudio(text, activeVoice.id, pace);
      if (reqIdRef.current !== reqId) {
        audio.pause();
        return;
      }
      audioRef.current = audio;
      audio.onended = () => {
        if (reqIdRef.current === reqId) setPlayingId(null);
      };
      audio.onerror = () => {
        if (reqIdRef.current === reqId) {
          setPlayingId(null);
          setPhraseError('Audio could not play right now.');
        }
      };
      await audio.play();
      if (reqIdRef.current === reqId) setPlayingId(id);
    } catch (err) {
      if (reqIdRef.current === reqId) {
        setPlayingId(null);
        setPhraseError(err instanceof Error ? err.message : 'Could not load voice sample.');
      }
    } finally {
      if (reqIdRef.current === reqId) setLoadingPhraseId(null);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addingPhrase || !newPhrase.trim() || !newMeaning.trim()) return;
    setPhraseError('');
    setAddingPhrase(true);
    try {
      await onAddPhrase(newPhrase.trim(), newMeaning.trim());
      setNewPhrase('');
      setNewMeaning('');
    } catch {
      setPhraseError('Could not save phrase right now. Please try again.');
    } finally {
      setAddingPhrase(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-5 md:px-8 py-10 pb-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#DEDAD0] dark:border-[#242424]">
        <div>
          <p className="text-xs font-semibold text-[#C92A22] dark:text-[#E6392E] mb-2">
            Level {levelInfo.level} · {levelInfo.title} · {profile.xp} XP
          </p>
          <h1 className="font-display text-4xl md:text-5xl font-extrabold tracking-tight text-[#111111] dark:text-[#F4F3EE]">
            Your speaking record
          </h1>
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-[#EAE6DC] dark:bg-[#171717] border border-[#D8D4C8] dark:border-[#282828] shrink-0">
          {[
            { id: 'levels', label: 'Levels & goal' },
            { id: 'history', label: `Past talks (${sessions.length})` },
            { id: 'phrases', label: `Phrasebook (${phrases.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as 'levels' | 'history' | 'phrases')}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-[#FFD400] text-[#080808]'
                  : 'text-[#55534D] dark:text-[#A9A79F]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Levels & Daily Goal */}
      {tab === 'levels' && (
        <div className="mt-8 space-y-8">
          <section className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#111111] dark:text-[#F4F3EE]">
                  Daily talk target
                </h2>
                <p className="text-xs text-[#5E5B54] dark:text-[#9F9D95] mt-1">
                  30 minutes a day is the sweet spot to stop translating in your head.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {GOAL_OPTIONS.map((mins) => {
                  const active = profile.dailyGoalMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => onUpdateGoal(mins)}
                      className={`px-4 py-2 text-xs font-bold rounded-lg tabular-nums transition-colors ${
                        active
                          ? 'bg-[#FFD400] text-[#080808]'
                          : 'border border-[#D4CFC2] dark:border-[#2E2E2E] text-[#4F4D47] dark:text-[#B5B3AB] hover:border-[#FFD400]'
                      }`}
                    >
                      {mins} min
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] overflow-hidden">
            <div className="p-6 border-b border-[#E7E3D8] dark:border-[#202020]">
              <h2 className="font-display text-xl font-bold text-[#111111] dark:text-[#F4F3EE]">
                The 8 speaking levels
              </h2>
              <p className="text-xs text-[#5E5B54] dark:text-[#9F9D95] mt-1">
                Earn XP every time you finish a talk, keep a streak, or ask counter-questions.
              </p>
            </div>
            <div className="divide-y divide-[#E7E3D8] dark:divide-[#202020]">
              {LEVELS.map((lvl) => {
                const unlocked = profile.xp >= lvl.minXp;
                const current = lvl.level === levelInfo.level;
                return (
                  <div
                    key={lvl.level}
                    className={`p-5 flex flex-wrap items-center justify-between gap-4 ${
                      current ? 'bg-[#FFF9DB] dark:bg-[#18160B]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-4">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center font-display font-extrabold text-base tabular-nums ${
                          unlocked
                            ? 'bg-[#FFD400] text-[#080808]'
                            : 'bg-[#EAE6DC] dark:bg-[#1C1C1C] text-[#7A776F] dark:text-[#666]'
                        }`}
                      >
                        {lvl.level}
                      </div>
                      <div>
                        <div className="font-display font-bold text-base text-[#111111] dark:text-[#F4F3EE]">
                          {lvl.title}
                        </div>
                        <div className="text-xs text-[#5E5B54] dark:text-[#9F9D95]">{lvl.perk}</div>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="font-mono text-xs font-bold tabular-nums text-[#111111] dark:text-[#F4F3EE]">
                        {lvl.minXp} XP
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          current
                            ? 'text-[#C92A22] dark:text-[#FFD400]'
                            : unlocked
                              ? 'text-[#5E5B54] dark:text-[#A9A79F]'
                              : 'text-[#8E8B82] dark:text-[#666]'
                        }`}
                      >
                        {current ? 'Current level' : unlocked ? 'Reached' : 'Locked'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Past Talks */}
      {tab === 'history' && (
        <section className="mt-8 border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] overflow-hidden">
          {sessions.length === 0 ? (
            <div className="p-12 text-center text-sm text-[#5E5B54] dark:text-[#9F9D95]">
              No talks scored yet. Finish your first daily talk or podcast to see your report here.
            </div>
          ) : (
            <div className="divide-y divide-[#E7E3D8] dark:divide-[#202020]">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-[#5E5B54] dark:text-[#9F9D95]">
                      {s.dateKey} ·{' '}
                      {s.mode === 'podcast'
                        ? 'Podcast'
                        : s.mode === 'interview'
                          ? `Interview${s.interviewMeta ? ` (${s.interviewMeta.difficulty})` : ''}`
                          : s.mode === 'reading'
                            ? `Read aloud${s.readingMeta ? ` (${s.readingMeta.targetWords}w)` : ''}`
                            : 'Daily talk'}{' '}
                      · {s.voiceLabel} · <span className="tabular-nums">{formatClock(s.durationSeconds)}</span>
                    </div>
                    <div className="font-display font-bold text-base text-[#111111] dark:text-[#F4F3EE] mt-0.5 truncate">
                      {s.topic}
                    </div>
                    <div className="text-xs text-[#5E5B54] dark:text-[#8E8C85] mt-0.5 tabular-nums">
                      Score {s.overallScore}/100 · Fillers {s.fillerCount} · +{s.xpEarned} XP
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenReport(s)}
                      className="px-4 py-2 text-xs font-bold rounded-lg bg-[#FFD400] text-[#080808] hover:bg-[#E5BF00]"
                    >
                      Open report
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSession(s.id)}
                      className="p-2 rounded-lg text-[#6E6B63] hover:text-[#E6392E]"
                      aria-label="Delete session"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Phrasebook */}
      {tab === 'phrases' && (
        <div className="mt-8 space-y-6">
          <form
            onSubmit={handleAdd}
            className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-5">
              <label className="block text-xs font-semibold text-[#5E5B54] dark:text-[#9F9D95] mb-1.5">
                Word or cleaner phrase
              </label>
              <input
                type="text"
                value={newPhrase}
                onChange={(e) => setNewPhrase(e.target.value)}
                maxLength={200}
                placeholder="Example: Let me put it simply"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D4CFC2] dark:border-[#2E2E2E] bg-[#F6F4EE] dark:bg-[#0B0B0B] text-[#111111] dark:text-[#F4F3EE]"
              />
            </div>
            <div className="md:col-span-5">
              <label className="block text-xs font-semibold text-[#5E5B54] dark:text-[#9F9D95] mb-1.5">
                Meaning or note
              </label>
              <input
                type="text"
                value={newMeaning}
                onChange={(e) => setNewMeaning(e.target.value)}
                maxLength={320}
                placeholder="Buys a second when summarizing an idea"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D4CFC2] dark:border-[#2E2E2E] bg-[#F6F4EE] dark:bg-[#0B0B0B] text-[#111111] dark:text-[#F4F3EE]"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={addingPhrase || !newPhrase.trim() || !newMeaning.trim()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-lg bg-[#FFD400] text-[#080808] hover:bg-[#E5BF00] disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>{addingPhrase ? 'Adding...' : 'Add'}</span>
              </button>
            </div>
          </form>

          {phraseError && (
            <div className="p-3.5 rounded-xl border border-[#E6392E] bg-[#FFF2F1] dark:bg-[#1E0F0E] text-xs font-medium text-[#C92A22] dark:text-[#FF8A80]">
              {phraseError}
            </div>
          )}

          <section className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] divide-y divide-[#E7E3D8] dark:divide-[#202020]">
            {phrases.length === 0 ? (
              <div className="p-12 text-center text-sm text-[#5E5B54] dark:text-[#9F9D95]">
                No saved phrases yet. Save words from your Podcast briefs or Fluency Reports.
              </div>
            ) : (
              phrases.map((item) => (
                <div
                  key={item.id}
                  className="p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <div className="font-display font-bold text-base text-[#111111] dark:text-[#FFD400]">
                      {item.phrase}
                    </div>
                    <div className="text-xs text-[#4F4D47] dark:text-[#C4C2BA] mt-1">
                      {item.meaning} · <span className="capitalize">{item.source}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={loadingPhraseId === item.id}
                      onClick={() => handleHearPhrase(item.id, item.phrase)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D4CFC2] dark:border-[#2E2E2E] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400] disabled:opacity-60"
                    >
                      {playingId === item.id ? (
                        <Square className="w-3 h-3 fill-current text-[#E6392E]" />
                      ) : (
                        <Play className="w-3 h-3 fill-current text-[#FFD400]" />
                      )}
                      <span>
                        {loadingPhraseId === item.id
                          ? 'Loading...'
                          : playingId === item.id
                            ? 'Stop'
                            : 'Hear'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePhrase(item.id)}
                      className="p-2 rounded-lg text-[#6E6B63] hover:text-[#E6392E]"
                      aria-label="Delete phrase"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>
        </div>
      )}
    </div>
  );
}
