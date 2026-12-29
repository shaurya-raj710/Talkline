import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookmarkPlus, Check, Mic, Play, Square } from 'lucide-react';
import { formatClock, getLevelForXp } from '../lib/constants';
import { requestTtsAudio } from '../lib/audio';
import type { PracticeSession, SpeakingPace, VoiceOption } from '../types';

interface ReportViewProps {
  session: PracticeSession;
  totalXp: number;
  leveledUpTo: number | null;
  activeVoice: VoiceOption;
  pace: SpeakingPace;
  onBack: () => void;
  onStartAnother: () => void;
  onSavePhrase: (phrase: string, meaning: string, source: 'report') => Promise<void>;
}

export function ReportView({
  session,
  totalXp,
  leveledUpTo,
  activeVoice,
  pace,
  onBack,
  onStartAnother,
  onSavePhrase,
}: ReportViewProps) {
  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({});
  const [savingKeys, setSavingKeys] = useState<Record<string, boolean>>({});
  const [playingWord, setPlayingWord] = useState<string | null>(null);
  const [audioError, setAudioError] = useState('');
  const [showTranscript, setShowTranscript] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    return () => {
      reqIdRef.current += 1;
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const levelInfo = getLevelForXp(totalXp);

  const baseBars = session.readingMeta
    ? [
        { label: 'Pronunciation clarity', value: session.readingMeta.pronunciationScore },
        { label: 'Word accuracy', value: session.readingMeta.accuracyScore },
        { label: 'Flow & smoothness', value: session.flowScore },
        { label: 'Pacing & rhythm', value: session.readingMeta.pacingScore },
      ]
    : [
        { label: 'Flow & smoothness', value: session.flowScore },
        { label: 'Vocabulary', value: session.vocabScore },
        { label: 'Grammar clarity', value: session.grammarScore },
        { label: 'Confidence & turns', value: session.confidenceScore },
      ];
  const scoreBars = session.interviewMeta
    ? [
        ...baseBars,
        { label: 'Skill & topic depth', value: session.interviewMeta.depthScore },
        { label: 'Answer structure', value: session.interviewMeta.structureScore },
      ]
    : baseBars;

  const fillerEntries = Object.entries(session.fillerBreakdown || {}).sort((a, b) => b[1] - a[1]);

  const handleSaveCorrection = async (better: string, why: string) => {
    if (savedKeys[better] || savingKeys[better]) return;
    setSavingKeys((prev) => ({ ...prev, [better]: true }));
    try {
      await onSavePhrase(better, why, 'report');
      setSavedKeys((prev) => ({ ...prev, [better]: true }));
    } finally {
      setSavingKeys((prev) => ({ ...prev, [better]: false }));
    }
  };

  const handleHearWord = async (word: string) => {
    setAudioError('');
    if (playingWord === word && audioRef.current) {
      reqIdRef.current += 1;
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setPlayingWord(null);
      return;
    }
    const reqId = ++reqIdRef.current;
    audioRef.current?.pause();
    setPlayingWord(word);
    try {
      const audio = await requestTtsAudio(word, activeVoice.id, 'calm');
      if (reqIdRef.current !== reqId) {
        audio.pause();
        return;
      }
      audioRef.current = audio;
      audio.onended = () => {
        if (reqIdRef.current === reqId) setPlayingWord(null);
      };
      audio.onerror = () => {
        if (reqIdRef.current === reqId) {
          setPlayingWord(null);
          setAudioError('Word pronunciation could not play right now.');
        }
      };
      await audio.play();
    } catch (err) {
      if (reqIdRef.current === reqId) {
        setPlayingWord(null);
        setAudioError(err instanceof Error ? err.message : 'Word pronunciation could not load right now.');
      }
    }
  };
  void pace;

  return (
    <div className="max-w-[1100px] mx-auto px-5 md:px-8 py-8 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#DEDAD0] dark:border-[#242424]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#55534D] dark:text-[#A9A79F] hover:text-[#111111] dark:hover:text-[#FFD400]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to progress</span>
        </button>

        <button
          type="button"
          onClick={onStartAnother}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-lg bg-[#FFD400] text-[#080808] hover:bg-[#E5BF00]"
        >
          <Mic className="w-4 h-4" />
          <span>Start next talk</span>
        </button>
      </div>

      {leveledUpTo && (
        <div className="mt-6 rounded-2xl border border-[#FFD400] bg-[#FFD400] text-[#080808] p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold">Level unlocked</div>
            <div className="font-display text-2xl font-extrabold">
              You reached Level {leveledUpTo} · {levelInfo.title}
            </div>
          </div>
          <span className="text-sm font-bold tabular-nums">{totalXp} total XP</span>
        </div>
      )}

      {/* Score Hero */}
      <section className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-5 border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-7 flex flex-col justify-between">
          <div>
            <div className="text-xs text-[#5E5B54] dark:text-[#9F9D95]">
              {session.mode === 'podcast'
                ? 'Podcast report'
                : session.mode === 'interview'
                  ? `Interview report · ${session.interviewMeta?.difficulty || 'medium'} · ${session.interviewMeta?.plannedMinutes || 20} min`
                  : session.mode === 'reading'
                    ? `Read aloud report · ${session.readingMeta?.difficulty || 'everyday'} · ${session.readingMeta?.targetWords || session.wordCount} words`
                    : 'Daily talk report'}{' '}
              · {session.voiceLabel}
            </div>
            <h1 className="font-display text-2xl font-extrabold text-[#111111] dark:text-[#F4F3EE] mt-2 leading-snug">
              {session.topic}
            </h1>
            {session.interviewMeta && (
              <div className="mt-3 text-xs font-bold text-[#C92A22] dark:text-[#FFD400]">
                Verdict: {session.interviewMeta.verdict}
              </div>
            )}
            {session.readingMeta && (
              <div className="mt-3 text-xs font-bold text-[#C92A22] dark:text-[#FFD400]">
                Verdict: {session.readingMeta.verdict}
              </div>
            )}
          </div>

          <div className="mt-8 flex items-baseline gap-4">
            <div className="font-display text-7xl font-extrabold tabular-nums text-[#111111] dark:text-[#FFD400] leading-none">
              {session.overallScore}
            </div>
            <div>
              <div className="text-sm font-bold text-[#111111] dark:text-[#F4F3EE]">out of 100</div>
              <div className="text-xs font-semibold text-[#C92A22] dark:text-[#E6392E] tabular-nums mt-0.5">
                +{session.xpEarned} XP earned
              </div>
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-[#E7E3D8] dark:border-[#202020] grid grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-[#5E5B54] dark:text-[#8E8C85] block">Duration</span>
              <span className="font-mono font-semibold text-sm text-[#111111] dark:text-[#F4F3EE] tabular-nums">
                {formatClock(session.durationSeconds)}
              </span>
            </div>
            <div>
              <span className="text-[#5E5B54] dark:text-[#8E8C85] block">
                {session.readingMeta ? 'Words read' : 'Words spoken'}
              </span>
              <span className="font-mono font-semibold text-sm text-[#111111] dark:text-[#F4F3EE] tabular-nums">
                {session.wordCount}
              </span>
            </div>
            <div>
              <span className="text-[#5E5B54] dark:text-[#8E8C85] block">Pace</span>
              <span className="font-mono font-semibold text-sm text-[#111111] dark:text-[#F4F3EE] tabular-nums">
                {session.wordsPerMinute} wpm
              </span>
            </div>
            <div>
              <span className="text-[#5E5B54] dark:text-[#8E8C85] block">
                {session.readingMeta ? 'Skipped / misread' : 'Questions asked'}
              </span>
              <span className="font-mono font-semibold text-sm text-[#111111] dark:text-[#F4F3EE] tabular-nums">
                {session.readingMeta
                  ? `${session.readingMeta.skippedCount} / ${session.readingMeta.misreadCount}`
                  : session.counterQuestionsAsked}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-7 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-[#111111] dark:text-[#F4F3EE]">
              How you sounded
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[#3F3D38] dark:text-[#C8C6BE]">
              {session.summary}
            </p>
          </div>

          <div className="mt-8 space-y-4">
            {scoreBars.map((bar) => (
              <div key={bar.label}>
                <div className="flex justify-between text-xs font-semibold mb-1.5">
                  <span className="text-[#4F4D47] dark:text-[#B5B3AB]">{bar.label}</span>
                  <span className="font-mono tabular-nums text-[#111111] dark:text-[#F4F3EE]">
                    {bar.value} / 100
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#EAE6DC] dark:bg-[#222222] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-700 ease-out ${
                      bar.value >= 75
                        ? 'bg-[#FFD400]'
                        : bar.value >= 50
                          ? 'bg-[#E5A000]'
                          : 'bg-[#E6392E]'
                    }`}
                    style={{ width: `${bar.value}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Tomorrow Focus + Filler Count */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
        <div className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6">
          <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#FFD400]">
            One focus for tomorrow
          </h2>
          <p className="mt-2 text-base font-medium text-[#111111] dark:text-[#F4F3EE] leading-relaxed">
            {session.tomorrowFocus}
          </p>
        </div>

        <div className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE]">
              Filler words caught
            </h2>
            <span className="font-mono text-lg font-bold tabular-nums text-[#C92A22] dark:text-[#E6392E]">
              {session.fillerCount}
            </span>
          </div>
          {fillerEntries.length === 0 ? (
            <p className="mt-2 text-sm text-[#4F4D47] dark:text-[#B5B3AB]">
              Clean session — zero filler words picked up.
            </p>
          ) : (
            <p className="mt-2 text-sm text-[#3F3D38] dark:text-[#C4C2BA] leading-relaxed">
              {fillerEntries.map(([word, count], idx) => (
                <span key={word}>
                  {idx > 0 && ' · '}
                  <span className="font-semibold text-[#C92A22] dark:text-[#FF8A80]">{word}</span>{' '}
                  <span className="font-mono tabular-nums">({count})</span>
                </span>
              ))}
            </p>
          )}
        </div>
      </section>

      {/* Strengths & Improvements */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
        <div className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6">
          <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-4">
            What went well
          </h2>
          <ul className="space-y-3 text-sm text-[#2E2D29] dark:text-[#D6D4CC]">
            {session.strengths.map((item, idx) => (
              <li key={idx} className="pb-2.5 border-b border-[#E7E3D8] dark:border-[#202020] last:border-b-0 last:pb-0">
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6">
          <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-4">
            Where to improve
          </h2>
          <ul className="space-y-3 text-sm text-[#2E2D29] dark:text-[#D6D4CC]">
            {session.improvements.map((item, idx) => (
              <li key={idx} className="pb-2.5 border-b border-[#E7E3D8] dark:border-[#202020] last:border-b-0 last:pb-0">
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Pronunciation Flaws & Skipped Words (Read Aloud mode) */}
      {session.readingMeta && (
        <section className="mt-6 space-y-6">
          <div className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6">
            <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-4">
              Pronunciation flaws to fix
            </h2>
            {audioError && (
              <div className="mb-4 p-3 rounded-xl border border-[#E6392E] bg-[#FFF2F1] dark:bg-[#1E0F0E] text-xs font-medium text-[#C92A22] dark:text-[#FF8A80]">
                {audioError}
              </div>
            )}
            {session.readingMeta.flaws.length === 0 ? (
              <p className="text-sm text-[#4F4D47] dark:text-[#B5B3AB]">
                No major word-level flaws flagged in this reading. Keep practicing harder passages.
              </p>
            ) : (
              <div className="divide-y divide-[#E7E3D8] dark:divide-[#202020]">
                {session.readingMeta.flaws.map((f, idx) => {
                  const saveKey = `${f.word} (${f.phonetic})`;
                  const saved = savedKeys[saveKey];
                  const isPlaying = playingWord === f.word;
                  return (
                    <div
                      key={`${f.word}-${idx}`}
                      className="py-4 first:pt-0 last:pb-0 grid grid-cols-1 md:grid-cols-12 gap-3 items-start"
                    >
                      <div className="md:col-span-3">
                        <div className="font-display font-bold text-base text-[#111111] dark:text-[#FFD400]">
                          {f.word}
                        </div>
                        <div className="font-mono text-[11px] text-[#C92A22] dark:text-[#FF8A80] mt-0.5">
                          {f.phonetic}
                        </div>
                      </div>
                      <div className="md:col-span-2 text-xs text-[#66635B] dark:text-[#9F9D95]">
                        Heard: <span className="text-[#111111] dark:text-[#E6E4DC] font-medium">&ldquo;{f.heardAs}&rdquo;</span>
                      </div>
                      <div className="md:col-span-4 text-xs text-[#3F3D38] dark:text-[#C8C6BE] leading-relaxed">
                        {f.tip}
                      </div>
                      <div className="md:col-span-3 flex items-center md:justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => void handleHearWord(f.word)}
                          className="btn-smooth inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D4CFC2] dark:border-[#2E2E2E] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400]"
                        >
                          {isPlaying ? (
                            <Square className="w-3 h-3 fill-current text-[#E6392E]" />
                          ) : (
                            <Play className="w-3 h-3 fill-current text-[#FFD400]" />
                          )}
                          <span>{isPlaying ? 'Stop' : 'Hear'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={saved || Boolean(savingKeys[saveKey])}
                          onClick={() => handleSaveCorrection(saveKey, f.tip)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#5E5B54] dark:text-[#A9A79F] hover:text-[#111111] dark:hover:text-[#FFD400] disabled:text-[#C92A22] dark:disabled:text-[#FFD400]"
                        >
                          {saved ? <Check className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                          <span>{saved ? 'Saved' : 'Save'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {session.readingMeta.skippedWords.length > 0 && (
            <div className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6">
              <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-2">
                Words skipped or dropped ({session.readingMeta.skippedCount})
              </h2>
              <p className="text-sm text-[#3F3D38] dark:text-[#C4C2BA] leading-relaxed">
                {session.readingMeta.skippedWords.join(' · ')}
              </p>
            </div>
          )}

          {session.transcriptPreview && (
            <div className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE]">
                  What we heard you read
                </h2>
                <button
                  type="button"
                  onClick={() => setShowTranscript((v) => !v)}
                  className="text-xs font-semibold text-[#5E5B54] dark:text-[#FFD400] hover:underline"
                >
                  {showTranscript ? 'Hide transcript' : 'Show transcript'}
                </button>
              </div>
              {showTranscript && (
                <p className="panel-enter mt-3 text-sm text-[#3F3D38] dark:text-[#C8C6BE] leading-relaxed whitespace-pre-wrap">
                  {session.transcriptPreview}
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Sentence Upgrades (Talk / Podcast / Interview modes) */}
      {!session.readingMeta && session.corrections.length > 0 && (
        <section className="mt-6 border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6">
          <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-4">
            Cleaner ways to say it
          </h2>
          <div className="divide-y divide-[#E7E3D8] dark:divide-[#202020]">
            {session.corrections.map((c, idx) => {
              const saved = savedKeys[c.better];
              return (
                <div key={idx} className="py-4 first:pt-0 last:pb-0 grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <div className="md:col-span-4 text-sm text-[#7A776F] dark:text-[#9F9D95]">
                    &ldquo;{c.said}&rdquo;
                  </div>
                  <div className="md:col-span-4 text-sm font-semibold text-[#111111] dark:text-[#FFD400]">
                    &ldquo;{c.better}&rdquo;
                  </div>
                  <div className="md:col-span-3 text-xs text-[#4F4D47] dark:text-[#B5B3AB]">
                    {c.why}
                  </div>
                  <div className="md:col-span-1 flex md:justify-end">
                    <button
                      type="button"
                      disabled={saved || Boolean(savingKeys[c.better])}
                      onClick={() => handleSaveCorrection(c.better, c.why)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#5E5B54] dark:text-[#A9A79F] hover:text-[#111111] dark:hover:text-[#FFD400] disabled:text-[#C92A22] dark:disabled:text-[#FFD400]"
                    >
                      {saved ? <Check className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                      <span>{saved ? 'Saved' : 'Save'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
