import { useEffect, useRef, useState } from 'react';
import { Play, Square, Check } from 'lucide-react';
import { VOICE_OPTIONS } from '../lib/constants';
import {
  requestTtsAudio,
  speakBrowserVoice,
  stopBrowserVoice,
} from '../lib/audio';
import { VoiceArt } from './VoiceArt';
import type { SpeakingPace, VoiceGender } from '../types';

interface VoicesViewProps {
  selectedVoiceId: string;
  selectedPace: SpeakingPace;
  onSelectVoice: (voiceId: string) => void;
  onSelectPace: (pace: SpeakingPace) => void;
}

const PACE_OPTIONS: { id: SpeakingPace; label: string; desc: string }[] = [
  { id: 'calm', label: 'Calm & slow', desc: 'Extra breathing room and simple words' },
  { id: 'natural', label: 'Natural pace', desc: 'Everyday relaxed conversation speed' },
  { id: 'challenge', label: 'Challenge me', desc: 'Faster pushback and deeper questions' },
];

export function VoicesView({
  selectedVoiceId,
  selectedPace,
  onSelectVoice,
  onSelectPace,
}: VoicesViewProps) {
  const [genderFilter, setGenderFilter] = useState<'all' | VoiceGender>('all');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    return () => {
      reqIdRef.current += 1;
      audioRef.current?.pause();
      audioRef.current = null;
      stopBrowserVoice();
    };
  }, []);

  const filtered = VOICE_OPTIONS.filter((v) =>
    genderFilter === 'all' ? true : v.gender === genderFilter
  );

  const handlePreview = async (voiceId: string, text: string) => {
    setErrorMsg('');
    if (playingId === voiceId) {
      reqIdRef.current += 1;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      stopBrowserVoice();
      setPlayingId(null);
      return;
    }
    const reqId = ++reqIdRef.current;
    if (audioRef.current) {
      audioRef.current.pause();
    }
    stopBrowserVoice();
    setPlayingId(null);
    setLoadingId(voiceId);

    const voiceObj = VOICE_OPTIONS.find((v) => v.id === voiceId);
    try {
      const audio = await requestTtsAudio(text, voiceId, selectedPace);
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
          setErrorMsg('Audio could not play in this browser.');
        }
      };
      await audio.play();
      if (reqIdRef.current === reqId) setPlayingId(voiceId);
    } catch (err) {
      if (reqIdRef.current === reqId) {
        const started = speakBrowserVoice(
          text,
          voiceObj?.gender || 'female',
          selectedPace,
          () => {
            if (reqIdRef.current === reqId) setPlayingId(voiceId);
          },
          () => {
            if (reqIdRef.current === reqId) setPlayingId(null);
          }
        );
        if (!started) {
          setErrorMsg(err instanceof Error ? err.message : 'Could not load voice sample.');
        }
      }
    } finally {
      if (reqIdRef.current === reqId) setLoadingId(null);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-5 md:px-8 py-10 pb-16">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#DEDAD0] dark:border-[#242424]">
        <div>
          <p className="text-xs font-semibold text-[#C92A22] dark:text-[#E6392E] mb-2">
            5 female voices · 5 male voices
          </p>
          <h1 className="font-display text-4xl md:text-5xl font-extrabold tracking-tight text-[#111111] dark:text-[#F4F3EE]">
            Choose your speaking partner
          </h1>
          <p className="mt-3 text-base text-[#4F4D47] dark:text-[#B5B3AB] max-w-[58ch]">
            Every voice speaks calmly and naturally during both your 30-minute daily talk and your
            podcast sessions. Tap Hear Voice to listen before you pick.
          </p>
        </div>

        {/* Gender Segmented Control */}
        <div
          role="tablist"
          aria-label="Filter voices by gender"
          className="inline-flex items-center p-1 rounded-xl bg-[#EAE6DC] dark:bg-[#171717] border border-[#D8D4C8] dark:border-[#282828] shrink-0"
        >
          {[
            { id: 'all', label: 'All (10)' },
            { id: 'female', label: 'Female (5)' },
            { id: 'male', label: 'Male (5)' },
          ].map((tab) => {
            const active = genderFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setGenderFilter(tab.id as 'all' | VoiceGender)}
                className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#FFD400] text-[#080808]'
                    : 'text-[#55534D] dark:text-[#A9A79F] hover:text-[#111111] dark:hover:text-[#F4F3EE]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Pace Selector */}
      <section className="mt-8">
        <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-3">
          Speaking pace
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {PACE_OPTIONS.map((opt) => {
            const active = selectedPace === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectPace(opt.id)}
                className={`text-left p-4 rounded-xl border transition-colors ${
                  active
                    ? 'bg-[#111111] dark:bg-[#1A180D] border-[#FFD400] text-[#F4F3EE]'
                    : 'bg-white dark:bg-[#111111] border-[#DEDAD0] dark:border-[#242424] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-bold text-base">{opt.label}</span>
                  {active && (
                    <span className="text-xs font-bold text-[#FFD400]">Active</span>
                  )}
                </div>
                <p className={`text-xs mt-1 ${active ? 'text-[#C8C6BE]' : 'text-[#5E5B54] dark:text-[#9F9D95]'}`}>
                  {opt.desc}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {errorMsg && (
        <div className="mt-6 p-4 rounded-xl border border-[#E6392E] bg-[#FFF2F1] dark:bg-[#1E0F0E] text-sm text-[#C92A22] dark:text-[#FF8A80]">
          {errorMsg}
        </div>
      )}

      {/* Voice Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-8">
        {filtered.map((voice) => {
          const isSelected = voice.id === selectedVoiceId;
          const isPlaying = playingId === voice.id;
          const isLoading = loadingId === voice.id;

          return (
            <div
              key={voice.id}
              className={`card-smooth rounded-2xl border p-6 flex flex-col justify-between ${
                isSelected
                  ? 'bg-white dark:bg-[#16150E] border-[#FFD400]'
                  : 'bg-white dark:bg-[#111111] border-[#DEDAD0] dark:border-[#242424] hover:border-[#9E9A8E] dark:hover:border-[#444]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <VoiceArt
                      name={voice.name}
                      gender={voice.gender}
                      seed={voice.waveformSeed}
                      active={isSelected}
                    />
                    <div>
                      <h3 className="font-display text-xl font-extrabold text-[#111111] dark:text-[#F4F3EE]">
                        {voice.name}
                      </h3>
                      <div className="text-xs text-[#5E5B54] dark:text-[#9F9D95] mt-0.5">
                        {voice.gender === 'female' ? 'Female' : 'Male'} · {voice.tone} ·{' '}
                        {voice.accent}
                      </div>
                    </div>
                  </div>

                  {isSelected && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#111111] dark:text-[#FFD400] shrink-0">
                      <Check className="w-3.5 h-3.5" />
                      Selected
                    </span>
                  )}
                </div>

                <p className="mt-4 text-sm text-[#3F3D38] dark:text-[#C4C2BA] leading-relaxed">
                  {voice.description}
                </p>
                <p className="mt-2.5 text-xs italic text-[#66635B] dark:text-[#8E8C85]">
                  &ldquo;{voice.sampleLine}&rdquo;
                </p>
              </div>

              <div className="mt-6 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handlePreview(voice.id, voice.sampleLine)}
                  disabled={isLoading}
                  className="btn-smooth inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg border border-[#D4CFC2] dark:border-[#303030] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400] disabled:opacity-60"
                >
                  {isPlaying ? (
                    <Square className="w-3.5 h-3.5 fill-current text-[#E6392E]" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current text-[#FFD400]" />
                  )}
                  <span>{isLoading ? 'Loading...' : isPlaying ? 'Stop' : 'Hear voice'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectVoice(voice.id)}
                  className={`btn-smooth px-4 py-2 text-xs font-bold rounded-lg ml-auto ${
                    isSelected
                      ? 'bg-[#FFD400] text-[#080808]'
                      : 'bg-[#111111] dark:bg-[#222222] text-white dark:text-[#F4F3EE] hover:bg-[#FFD400] hover:text-[#080808]'
                  }`}
                >
                  {isSelected ? 'Using this voice' : 'Use voice'}
                </button>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
