import { useEffect, useRef, useState } from 'react';
import { BookOpen, ArrowLeft, Mic, Play, Square, BookmarkPlus, Check, Loader2 } from 'lucide-react';
import { PODCAST_TOPICS } from '../lib/constants';
import {
  requestTtsAudio,
  speakBrowserVoice,
  stopBrowserVoice,
} from '../lib/audio';
import type { PodcastBrief, SpeakingPace, VoiceOption } from '../types';

interface PodcastViewProps {
  savedBriefs: PodcastBrief[];
  activeVoice: VoiceOption;
  pace: SpeakingPace;
  onSaveBrief: (brief: Omit<PodcastBrief, 'id' | 'createdAtMs'>) => Promise<PodcastBrief>;
  onStartPodcast: (brief: PodcastBrief) => void;
  onSavePhrase: (phrase: string, meaning: string, source: 'podcast') => Promise<void>;
}

const CATEGORIES = ['All', 'Daily Life', 'Work & Money', 'Tech & Society', 'Health & Mind', 'Travel & Culture'];

export function PodcastView({
  savedBriefs,
  activeVoice,
  pace,
  onSaveBrief,
  onStartPodcast,
  onSavePhrase,
}: PodcastViewProps) {
  const [category, setCategory] = useState('All');
  const [customTopic, setCustomTopic] = useState('');
  const [activeBrief, setActiveBrief] = useState<PodcastBrief | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generatingTopic, setGeneratingTopic] = useState<string | null>(null);
  const [generateElapsed, setGenerateElapsed] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [textSize, setTextSize] = useState<'normal' | 'large' | 'xlarge'>('normal');
  const [isReadingAloud, setIsReadingAloud] = useState(false);
  const [loadingReadAloud, setLoadingReadAloud] = useState(false);
  const [savedWords, setSavedWords] = useState<Record<string, boolean>>({});
  const [savingWords, setSavingWords] = useState<Record<string, boolean>>({});
  const readingAudioRef = useRef<HTMLAudioElement | null>(null);
  const reqIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      reqIdRef.current += 1;
      readingAudioRef.current?.pause();
      readingAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!generating) {
      setGenerateElapsed(0);
      return;
    }
    const id = window.setInterval(() => {
      setGenerateElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [generating]);

  const stopReadingAudio = () => {
    reqIdRef.current += 1;
    if (readingAudioRef.current) {
      readingAudioRef.current.pause();
      readingAudioRef.current.currentTime = 0;
    }
    stopBrowserVoice();
    setIsReadingAloud(false);
    setLoadingReadAloud(false);
  };

  const handleGenerateBrief = async (topicText: string, topicCategory: string) => {
    const clean = topicText.trim();
    if (!clean || generating) return;
    if (!/[a-zA-Z0-9]{2,}/.test(clean)) {
      setErrorMsg('Please enter a readable topic using letters or numbers.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setErrorMsg('You appear to be offline. Reconnect to write the brief.');
      return;
    }
    setErrorMsg('');
    setGenerating(true);
    setGeneratingTopic(clean);

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 75000);
    try {
      const res = await fetch('/api/podcast/brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: clean, category: topicCategory }),
        signal: controller.signal,
      });
      const rawText = await res.text();
      let data: {
        error?: string;
        topic?: string;
        title?: string;
        category?: string;
        body?: string;
        wordCount?: number;
        keyWords?: PodcastBrief['keyWords'];
        starterQuestions?: string[];
        counterQuestions?: string[];
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error('Server returned an unexpected response. Please try again.');
      }
      if (!res.ok || !data.body) {
        throw new Error(data.error || 'Could not write your reading brief.');
      }
      const computedWords = data.body.split(/\s+/).filter(Boolean).length;
      const saved = await onSaveBrief({
        topic: data.topic || clean,
        title: data.title || clean,
        category: data.category || topicCategory,
        body: data.body,
        wordCount: data.wordCount || computedWords,
        keyWords: Array.isArray(data.keyWords) ? data.keyWords : [],
        starterQuestions: Array.isArray(data.starterQuestions) ? data.starterQuestions : [],
        counterQuestions: Array.isArray(data.counterQuestions) ? data.counterQuestions : [],
      });
      if (!mountedRef.current) return;
      setActiveBrief(saved);
      window.scrollTo(0, 0);
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(
        err instanceof DOMException && err.name === 'AbortError'
          ? 'Writing the reading brief took too long. Please click Read brief first again.'
          : err instanceof Error
            ? err.message
            : 'Something went wrong writing the brief.'
      );
    } finally {
      window.clearTimeout(timer);
      if (mountedRef.current) {
        setGenerating(false);
        setGeneratingTopic(null);
      }
    }
  };

  const handleReadAloud = async () => {
    if (!activeBrief) return;
    if (isReadingAloud && readingAudioRef.current) {
      stopReadingAudio();
      return;
    }
    const reqId = ++reqIdRef.current;
    readingAudioRef.current?.pause();
    setLoadingReadAloud(true);
    setErrorMsg('');
    const snippet =
      activeBrief.body
        .split(/(?<=[.!?])\s+/)
        .reduce((acc, s) => (acc.length + s.length < 900 ? (acc ? `${acc} ${s}` : s) : acc), '') ||
      activeBrief.body.slice(0, 900);
    try {
      const audio = await requestTtsAudio(snippet, activeVoice.id, pace);
      if (reqIdRef.current !== reqId) {
        audio.pause();
        return;
      }
      readingAudioRef.current = audio;
      audio.onended = () => {
        if (reqIdRef.current === reqId) setIsReadingAloud(false);
      };
      audio.onerror = () => {
        if (reqIdRef.current === reqId) {
          setIsReadingAloud(false);
          setErrorMsg('Audio could not play in this browser.');
        }
      };
      await audio.play();
      if (reqIdRef.current === reqId) setIsReadingAloud(true);
    } catch (err) {
      if (reqIdRef.current === reqId) {
        const started = speakBrowserVoice(
          snippet,
          activeVoice.gender,
          pace,
          () => {
            if (reqIdRef.current === reqId) setIsReadingAloud(true);
          },
          () => {
            if (reqIdRef.current === reqId) setIsReadingAloud(false);
          }
        );
        if (!started) {
          setErrorMsg(err instanceof Error ? err.message : 'Could not read brief aloud.');
        }
      }
    } finally {
      if (reqIdRef.current === reqId) setLoadingReadAloud(false);
    }
  };

  const handleSaveWord = async (word: string, meaning: string) => {
    if (savedWords[word] || savingWords[word]) return;
    setSavingWords((prev) => ({ ...prev, [word]: true }));
    try {
      await onSavePhrase(word, meaning, 'podcast');
      if (mountedRef.current) {
        setSavedWords((prev) => ({ ...prev, [word]: true }));
      }
    } finally {
      if (mountedRef.current) {
        setSavingWords((prev) => ({ ...prev, [word]: false }));
      }
    }
  };

  const filteredTopics = PODCAST_TOPICS.filter((t) =>
    category === 'All' ? true : t.category === category
  );

  const proseSizeClass =
    textSize === 'xlarge'
      ? 'text-xl leading-[1.85]'
      : textSize === 'large'
        ? 'text-lg leading-[1.8]'
        : 'text-[16px] leading-[1.75]';

  // Stage 2: Reading Room for the ~1000-word brief
  if (activeBrief) {
    const paragraphs = activeBrief.body
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    const readMinutes = Math.max(1, Math.round(activeBrief.wordCount / 200));

    return (
      <div className="max-w-[1200px] mx-auto px-5 md:px-8 py-8 pb-20">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#DEDAD0] dark:border-[#242424]">
          <button
            type="button"
            onClick={() => {
              stopReadingAudio();
              setActiveBrief(null);
            }}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#55534D] dark:text-[#A9A79F] hover:text-[#111111] dark:hover:text-[#FFD400]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>All topics</span>
          </button>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center p-1 rounded-lg bg-[#EAE6DC] dark:bg-[#171717] border border-[#D8D4C8] dark:border-[#282828]">
              {(
                [
                  { id: 'normal', label: 'A' },
                  { id: 'large', label: 'A+' },
                  { id: 'xlarge', label: 'A++' },
                ] as const
              ).map((sz) => (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => setTextSize(sz.id)}
                  className={`px-2.5 py-1 text-xs font-bold rounded ${
                    textSize === sz.id
                      ? 'bg-[#FFD400] text-[#080808]'
                      : 'text-[#55534D] dark:text-[#A9A79F]'
                  }`}
                >
                  {sz.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleReadAloud}
              disabled={loadingReadAloud}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg border border-[#D4CFC2] dark:border-[#2C2C2C] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400] disabled:opacity-60"
            >
              {isReadingAloud ? (
                <Square className="w-3.5 h-3.5 fill-current text-[#E6392E]" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current text-[#FFD400]" />
              )}
              <span>
                {loadingReadAloud
                  ? 'Loading audio...'
                  : isReadingAloud
                    ? 'Stop audio'
                    : `Listen with ${activeVoice.name}`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                stopReadingAudio();
                onStartPodcast(activeBrief);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold rounded-lg bg-[#FFD400] text-[#080808] hover:bg-[#E5BF00] transition-colors"
            >
              <Mic className="w-4 h-4" />
              <span>Start 30-Min Podcast</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-5 p-4 rounded-xl border border-[#E6392E] bg-[#FFF2F1] dark:bg-[#1E0F0E] text-sm text-[#C92A22] dark:text-[#FF8A80]">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 pt-8">
          {/* Main Reading Article */}
          <article className="lg:col-span-8">
            <div className="text-xs text-[#5E5B54] dark:text-[#9F9D95] mb-3">
              {activeBrief.category} · <span className="tabular-nums">{activeBrief.wordCount}</span>{' '}
              words · {readMinutes} min read
            </div>
            <h1 className="font-display text-3xl md:text-5xl font-extrabold leading-[1.08] tracking-tight text-[#111111] dark:text-[#F4F3EE]">
              {activeBrief.title}
            </h1>
            <p className="mt-3 text-sm text-[#66635B] dark:text-[#9F9D95]">
              Read through once at your own pace. You do not need to memorize anything — just notice
              which ideas you agree or disagree with.
            </p>

            <div className={`mt-8 space-y-6 max-w-[68ch] text-[#22211E] dark:text-[#E6E4DC] ${proseSizeClass}`}>
              {paragraphs.map((para, idx) => (
                <p key={idx}>{para}</p>
              ))}
            </div>

            <div className="mt-12 pt-8 border-t border-[#DEDAD0] dark:border-[#242424] flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#111111] dark:text-[#F4F3EE]">
                  Ready to talk about it?
                </h2>
                <p className="text-sm text-[#5E5B54] dark:text-[#9F9D95] mt-1">
                  {activeVoice.name} will ask you questions and wait for your counter-questions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopReadingAudio();
                  onStartPodcast(activeBrief);
                }}
                className="btn-smooth inline-flex items-center gap-2 px-6 py-3.5 text-sm font-bold rounded-xl bg-[#FFD400] text-[#080808] hover:bg-[#E5BF00]"
              >
                <Mic className="w-4 h-4" />
                <span>Start 30-Min Podcast</span>
              </button>
            </div>
          </article>

          {/* Study Sidebar */}
          <aside className="lg:col-span-4 space-y-6">
            <div className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6">
              <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-4">
                Key words to try
              </h2>
              <div className="space-y-4 divide-y divide-[#E7E3D8] dark:divide-[#202020]">
                {activeBrief.keyWords.map((item) => {
                  const saved = savedWords[item.word];
                  return (
                    <div key={item.word} className="pt-3 first:pt-0">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-display font-bold text-base text-[#111111] dark:text-[#FFD400]">
                          {item.word}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSaveWord(item.word, item.meaning)}
                          disabled={saved || Boolean(savingWords[item.word])}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5E5B54] dark:text-[#A9A79F] hover:text-[#111111] dark:hover:text-[#FFD400] disabled:text-[#C92A22] dark:disabled:text-[#FFD400] shrink-0"
                        >
                          {saved ? (
                            <>
                              <Check className="w-3.5 h-3.5" /> Saved
                            </>
                          ) : (
                            <>
                              <BookmarkPlus className="w-3.5 h-3.5" /> Save
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-xs text-[#4F4D47] dark:text-[#C4C2BA] mt-1">{item.meaning}</p>
                      <p className="text-xs italic text-[#716E66] dark:text-[#8E8C85] mt-1">
                        &ldquo;{item.example}&rdquo;
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6">
              <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-3">
                Counter-questions you can ask
              </h2>
              <p className="text-xs text-[#5E5B54] dark:text-[#9F9D95] mb-3">
                Real conversations go both ways. Try asking one of these back during the podcast.
              </p>
              <ul className="space-y-3 text-sm text-[#22211E] dark:text-[#DDDAD2]">
                {activeBrief.counterQuestions.map((q, i) => (
                  <li key={i} className="pb-2.5 border-b border-[#E7E3D8] dark:border-[#202020] last:border-b-0 last:pb-0">
                    {q}
                  </li>
                ))}
              </ul>
            </div>

            <div className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6">
              <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-3">
                Questions {activeVoice.name} may ask
              </h2>
              <ul className="space-y-3 text-sm text-[#22211E] dark:text-[#DDDAD2]">
                {activeBrief.starterQuestions.map((q, i) => (
                  <li key={i} className="pb-2.5 border-b border-[#E7E3D8] dark:border-[#202020] last:border-b-0 last:pb-0">
                    {q}
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // Stage 1: Topic Picker
  return (
    <div className="max-w-[1200px] mx-auto px-5 md:px-8 py-8 pb-16">
      {/* Editorial Banner */}
      <section className="relative rounded-2xl overflow-hidden border border-[#DEDAD0] dark:border-[#242424] min-h-[260px] flex items-end bg-[#111111]">
        <img
          src="/src/assets/images/podcast_reading_desk_1797777590853.jpg"
          alt="Open notebook, fountain pen, and headphones under a warm desk lamp"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/20" />
        <div className="relative z-10 p-7 md:p-10 max-w-2xl">
          <p className="text-xs font-semibold text-[#FFD400] mb-2">
            Step 1: Read 1,000 words · Step 2: 30-min podcast
          </p>
          <h1 className="font-display text-3xl md:text-5xl font-extrabold tracking-tight text-[#F4F3EE] leading-[1.06]">
            Read first. Debate second.
          </h1>
          <p className="mt-3 text-sm md:text-base text-[#D4D2CA] leading-relaxed">
            Pick a topic below or write your own. We prepare a clean 1,000-word brief with key words
            and counter-questions before you step onto the mic.
          </p>
        </div>
      </section>

      {/* Custom Topic Input */}
      <section className="mt-8 border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-5 md:p-6">
        <label
          htmlFor="custom-topic"
          className="block font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-2"
        >
          Or bring your own topic
        </label>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleGenerateBrief(customTopic, 'Open Topic');
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <input
            id="custom-topic"
            type="text"
            value={customTopic}
            onChange={(e) => setCustomTopic(e.target.value)}
            maxLength={140}
            placeholder="Example: Why do people stay in jobs they dislike?"
            className="flex-1 px-4 py-3 text-sm rounded-xl border border-[#D4CFC2] dark:border-[#2E2E2E] bg-[#F6F4EE] dark:bg-[#0B0B0B] text-[#111111] dark:text-[#F4F3EE] placeholder:text-[#78756C]"
          />
          <button
            type="submit"
            disabled={generating || !customTopic.trim()}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-bold rounded-xl bg-[#FFD400] text-[#080808] hover:bg-[#E5BF00] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {generating && generatingTopic === customTopic.trim() ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <BookOpen className="w-4 h-4" />
            )}
            <span>
              {generating && generatingTopic === customTopic.trim()
                ? `Writing brief... ${generateElapsed}s`
                : 'Write 1,000-word brief'}
            </span>
          </button>
        </form>
        {generating && (
          <p className="mt-3 text-xs text-[#5E5B54] dark:text-[#FFD400]">
            Preparing your reading document, key words, and counter-questions ({generateElapsed}s)...
          </p>
        )}
        {errorMsg && (
          <p className="mt-3 text-xs font-medium text-[#C92A22] dark:text-[#FF8A80]">{errorMsg}</p>
        )}
      </section>

      {/* Category Filter */}
      <div className="mt-9 flex flex-wrap items-center gap-2">
        {CATEGORIES.map((cat) => {
          const active = category === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#111111] dark:bg-[#FFD400] text-white dark:text-[#080808]'
                  : 'bg-[#EAE6DC] dark:bg-[#171717] text-[#4F4D47] dark:text-[#A9A79F] hover:text-[#111111] dark:hover:text-[#F4F3EE]'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Live status & errors visible right above topic cards */}
      {generating && (
        <div className="mt-5 p-4 rounded-xl border border-[#FFD400]/50 bg-[#FFFBE6] dark:bg-[#171406] flex items-center gap-3 text-sm text-[#111111] dark:text-[#FFD400]">
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span>
            Writing your 1,000-word brief for <strong>{generatingTopic}</strong> ({generateElapsed}s)...
          </span>
        </div>
      )}
      {errorMsg && (
        <div className="mt-5 p-4 rounded-xl border border-[#E6392E] bg-[#FFF2F1] dark:bg-[#1E0F0E] text-sm font-medium text-[#C92A22] dark:text-[#FF8A80]">
          {errorMsg}
        </div>
      )}

      {/* Topic Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5">
        {filteredTopics.map((item) => {
          const isThisLoading = generating && generatingTopic === item.topic;
          return (
            <div
              key={item.id}
              className={`border rounded-2xl bg-white dark:bg-[#111111] p-6 flex flex-col justify-between transition-colors ${
                isThisLoading
                  ? 'border-[#FFD400]'
                  : 'border-[#DEDAD0] dark:border-[#242424]'
              }`}
            >
              <div>
                <div className="text-xs font-medium text-[#C92A22] dark:text-[#E6392E]">
                  {item.category} · 1,000-word brief + 30-min talk
                </div>
                <h3 className="font-display text-xl font-bold text-[#111111] dark:text-[#F4F3EE] mt-2 leading-snug">
                  {item.topic}
                </h3>
                <p className="text-sm text-[#55534D] dark:text-[#A9A79F] mt-2 leading-relaxed">
                  {item.hook}
                </p>
              </div>
              <div className="mt-6">
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => handleGenerateBrief(item.topic, item.category)}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-colors ${
                    isThisLoading
                      ? 'bg-[#FFD400] text-[#080808]'
                      : 'bg-[#111111] dark:bg-[#1F1F1F] text-white dark:text-[#FFD400] hover:bg-[#FFD400] hover:text-[#080808] dark:hover:bg-[#FFD400] dark:hover:text-[#080808] disabled:opacity-50'
                  }`}
                >
                  {isThisLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {isThisLoading ? `Writing brief... ${generateElapsed}s` : 'Read brief first'}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {/* Saved Briefs Library */}
      {savedBriefs.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-xl font-bold text-[#111111] dark:text-[#F4F3EE] mb-4">
            Your saved briefs
          </h2>
          <div className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] divide-y divide-[#E7E3D8] dark:divide-[#202020]">
            {savedBriefs.map((brief) => (
              <div
                key={brief.id}
                className="p-5 flex flex-wrap items-center justify-between gap-4"
              >
                <div>
                  <div className="text-xs text-[#5E5B54] dark:text-[#9F9D95]">
                    {brief.category} · <span className="tabular-nums">{brief.wordCount}</span> words
                  </div>
                  <div className="font-display font-bold text-base text-[#111111] dark:text-[#F4F3EE] mt-0.5">
                    {brief.title}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveBrief(brief);
                      window.scrollTo(0, 0);
                    }}
                    className="btn-smooth px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D4CFC2] dark:border-[#2E2E2E] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400]"
                  >
                    Re-read
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartPodcast(brief)}
                    className="px-3.5 py-2 text-xs font-bold rounded-lg bg-[#FFD400] text-[#080808] hover:bg-[#E5BF00]"
                  >
                    Start podcast
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
