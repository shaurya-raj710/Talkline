import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Mic,
  Pause,
  Play,
  Square,
  RotateCcw,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
} from 'lucide-react';
import {
  READING_DIFFICULTIES,
  READING_LENGTHS,
  READING_TOPICS,
  countWords,
  formatClock,
  getTodayKey,
} from '../lib/constants';
import {
  requestTtsAudio,
  speakBrowserVoice,
  stopBrowserVoice,
} from '../lib/audio';
import type {
  PracticeSession,
  ReadingDifficulty,
  ReadingLength,
  ReadingPassage,
  SpeakingPace,
  VoiceOption,
} from '../types';

interface ReadAloudViewProps {
  activeVoice: VoiceOption;
  pace: SpeakingPace;
  onFinish: (session: Omit<PracticeSession, 'id' | 'createdAtMs'>) => Promise<void>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma !== -1 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export function ReadAloudView({ activeVoice, pace, onFinish }: ReadAloudViewProps) {
  // Setup state
  const [selectedLength, setSelectedLength] = useState<ReadingLength>(300);
  const [difficulty, setDifficulty] = useState<ReadingDifficulty>('everyday');
  const [topic, setTopic] = useState(READING_TOPICS[0].topic);
  const [customMode, setCustomMode] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customBody, setCustomBody] = useState('');
  const [generating, setGenerating] = useState(false);
  const [genElapsed, setGenElapsed] = useState(0);

  // Active passage & reading state
  const [passage, setPassage] = useState<ReadingPassage | null>(null);
  const [textSize, setTextSize] = useState<'normal' | 'large' | 'xlarge'>('large');
  const [showTricky, setShowTricky] = useState(true);
  const [recState, setRecState] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [micLevels, setMicLevels] = useState<number[]>([0.14, 0.18, 0.14, 0.18, 0.14]);
  const [liveCaption, setLiveCaption] = useState('');
  const [hasRecordedTake, setHasRecordedTake] = useState(false);
  const [judging, setJudging] = useState(false);
  const [judgeElapsed, setJudgeElapsed] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [sampleState, setSampleState] = useState<'idle' | 'loading' | 'playing'>('idle');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const mimeTypeRef = useRef('audio/webm');
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const shouldKeepRecognizingRef = useRef(false);
  const finalTranscriptRef = useRef('');
  const interimTranscriptRef = useRef('');
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);
  const sampleReqIdRef = useRef(0);
  const mountedRef = useRef(true);
  const lastBlobRef = useRef<Blob | null>(null);

  const stopSampleAudio = () => {
    sampleReqIdRef.current += 1;
    if (sampleAudioRef.current) {
      sampleAudioRef.current.pause();
      sampleAudioRef.current.currentTime = 0;
    }
    stopBrowserVoice();
    setSampleState('idle');
  };

  const cleanupRecordingHardware = () => {
    shouldKeepRecognizingRef.current = false;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    setMicLevels([0.14, 0.18, 0.14, 0.18, 0.14]);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopSampleAudio();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      recorderRef.current = null;
      cleanupRecordingHardware();
    };
  }, []);

  // Reading elapsed timer
  useEffect(() => {
    if (recState !== 'recording' || judging) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [recState, judging]);

  // Judging & generating elapsed counters
  useEffect(() => {
    if (!judging) {
      setJudgeElapsed(0);
      return;
    }
    const id = window.setInterval(() => {
      setJudgeElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [judging]);

  useEffect(() => {
    if (!generating) {
      setGenElapsed(0);
      return;
    }
    const id = window.setInterval(() => {
      setGenElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [generating]);

  const handleGeneratePassage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg('');

    if (customMode) {
      const clean = customBody.trim();
      const words = countWords(clean);
      if (!/[a-zA-Z0-9]{2,}/.test(clean)) {
        setErrorMsg('Please paste readable English sentences or words.');
        return;
      }
      if (words < 25) {
        setErrorMsg('Please paste at least 25 words to practice reading.');
        return;
      }
      if (words > 1400) {
        setErrorMsg('Please keep your pasted passage under 1,400 words.');
        return;
      }
      setPassage({
        id: `custom_${Date.now()}`,
        title: customTitle.trim().slice(0, 120) || 'My Custom Passage',
        topic: customTitle.trim().slice(0, 120) || 'Custom reading',
        difficulty,
        targetWords: words >= 750 ? 1000 : words >= 400 ? 500 : 300,
        wordCount: words,
        body: clean,
        trickyWords: [],
      });
      setElapsedSeconds(0);
      setLiveCaption('');
      setHasRecordedTake(false);
      lastBlobRef.current = null;
      window.scrollTo(0, 0);
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setErrorMsg('You appear to be offline. Reconnect to generate a passage.');
      return;
    }
    if (topic.trim() && !/[a-zA-Z0-9]{2,}/.test(topic.trim())) {
      setErrorMsg('Please enter a readable topic using letters or numbers.');
      return;
    }

    const cleanTopic = topic.trim() || READING_TOPICS[0].topic;
    setGenerating(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 75000);
    try {
      const res = await fetch('/api/reading/passage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          length: selectedLength,
          difficulty,
          topic: cleanTopic,
        }),
        signal: controller.signal,
      });
      const rawText = await res.text();
      let data: {
        error?: string;
        title?: string;
        topic?: string;
        difficulty?: ReadingDifficulty;
        targetWords?: ReadingPassage['targetWords'];
        wordCount?: number;
        body?: string;
        trickyWords?: ReadingPassage['trickyWords'];
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error('Server returned an unexpected response. Please try again.');
      }
      if (!res.ok || !data.body) {
        throw new Error(data.error || 'Could not create your passage.');
      }
      setPassage({
        id: `read_${Date.now()}`,
        title: data.title || cleanTopic,
        topic: data.topic || cleanTopic,
        difficulty: data.difficulty || difficulty,
        targetWords: data.targetWords || selectedLength,
        wordCount: data.wordCount || countWords(data.body),
        body: data.body,
        trickyWords: Array.isArray(data.trickyWords) ? data.trickyWords : [],
      });
      setElapsedSeconds(0);
      setLiveCaption('');
      setHasRecordedTake(false);
      lastBlobRef.current = null;
      setShowTricky(true);
      window.scrollTo(0, 0);
    } catch (err) {
      setErrorMsg(
        err instanceof DOMException && err.name === 'AbortError'
          ? 'Creating the passage took too long. Please try again.'
          : err instanceof Error
            ? err.message
            : 'Could not generate passage right now.'
      );
    } finally {
      window.clearTimeout(timer);
      setGenerating(false);
    }
  };

  const handleHearSample = async () => {
    if (!passage) return;
    if (sampleState === 'playing') {
      stopSampleAudio();
      return;
    }
    const reqId = ++sampleReqIdRef.current;
    sampleAudioRef.current?.pause();
    setSampleState('loading');
    setErrorMsg('');
    const firstSentences = passage.body.split(/(?<=[.!?])\s+/).slice(0, 3).join(' ').slice(0, 600);
    const sampleText = firstSentences || passage.body.slice(0, 500);
    try {
      const audio = await requestTtsAudio(sampleText, activeVoice.id, pace);
      if (sampleReqIdRef.current !== reqId || !mountedRef.current) {
        audio.pause();
        return;
      }
      sampleAudioRef.current = audio;
      audio.onended = () => {
        if (sampleReqIdRef.current === reqId) setSampleState('idle');
      };
      audio.onerror = () => {
        if (sampleReqIdRef.current === reqId) {
          setSampleState('idle');
          setErrorMsg('Reference audio could not play in this browser.');
        }
      };
      await audio.play();
      if (sampleReqIdRef.current === reqId) setSampleState('playing');
    } catch (err) {
      if (sampleReqIdRef.current === reqId) {
        const started = speakBrowserVoice(
          sampleText,
          activeVoice.gender,
          pace,
          () => {
            if (sampleReqIdRef.current === reqId) setSampleState('playing');
          },
          () => {
            if (sampleReqIdRef.current === reqId) setSampleState('idle');
          }
        );
        if (!started) {
          setSampleState('idle');
          setErrorMsg(err instanceof Error ? err.message : 'Could not load reference voice.');
        }
      }
    }
  };

  const startLiveCaption = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';
      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const chunk = event.results[i]?.[0]?.transcript || '';
          if (event.results[i]?.isFinal) {
            finalTranscriptRef.current = `${finalTranscriptRef.current} ${chunk}`.trim();
          } else {
            interim += chunk;
          }
        }
        interimTranscriptRef.current = interim.trim();
        const combined = `${finalTranscriptRef.current} ${interimTranscriptRef.current}`.trim();
        setLiveCaption(combined.slice(-220));
      };
      rec.onerror = () => {
        // Silent fallback — actual audio recording still works cleanly
      };
      rec.onend = () => {
        if (shouldKeepRecognizingRef.current && mountedRef.current) {
          try {
            rec.start();
          } catch {
            // ignore restart race
          }
        }
      };
      recognitionRef.current = rec;
      shouldKeepRecognizingRef.current = true;
      rec.start();
    } catch {
      // ignore if browser blocks parallel speech recognition
    }
  };

  const startLevelMeter = (stream: MediaStream) => {
    try {
      const ctx = new AudioContext();
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      let lastUpdate = 0;
      const tick = (now: number) => {
        if (!mountedRef.current || !audioCtxRef.current) return;
        if (now - lastUpdate > 65) {
          lastUpdate = now;
          analyser.getByteFrequencyData(data);
          const buckets = [1, 3, 5, 7, 9].map((idx) => {
            const val = (data[idx] || 0) / 255;
            return Math.max(0.14, Math.min(1, val * 1.45));
          });
          setMicLevels(buckets);
        }
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // meter is visual polish only; ignore if AudioContext fails
    }
  };

  const handleStartRecording = async () => {
    if (!passage || judging) return;
    stopSampleAudio();
    setErrorMsg('');

    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        throw new Error('Your browser does not support audio recording. Please try Chrome, Edge, or Safari.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;

      chunksRef.current = [];
      lastBlobRef.current = null;
      finalTranscriptRef.current = '';
      interimTranscriptRef.current = '';
      setLiveCaption('');
      setElapsedSeconds(0);
      setHasRecordedTake(false);

      const micTrack = stream.getAudioTracks()[0];
      if (micTrack) {
        micTrack.onended = () => {
          if (!mountedRef.current) return;
          if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            try {
              recorderRef.current.stop();
            } catch {
              // ignore
            }
          }
          cleanupRecordingHardware();
          setRecState('idle');
          setErrorMsg('Your microphone was disconnected. Reconnect it to continue recording.');
        };
      }

      const mime = pickSupportedRecorderMime();
      mimeTypeRef.current = mime || 'audio/webm';
      let recorder: MediaRecorder;
      try {
        const options: MediaRecorderOptions = mime
          ? { mimeType: mime, audioBitsPerSecond: 24000 }
          : { audioBitsPerSecond: 24000 };
        recorder = new MediaRecorder(stream, options);
      } catch {
        recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      }
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };
      recorderRef.current = recorder;
      recorder.start(1000);

      startLevelMeter(stream);
      startLiveCaption();
      setRecState('recording');
    } catch (err) {
      cleanupRecordingHardware();
      setRecState('idle');
      setErrorMsg(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone access was blocked. Allow the mic in your browser settings and tap Start Reading again.'
          : err instanceof Error
            ? err.message
            : 'Could not start microphone recording.'
      );
    }
  };

  const handlePauseResume = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (recState === 'recording') {
      try {
        rec.pause();
      } catch {
        // ignore
      }
      shouldKeepRecognizingRef.current = false;
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setRecState('paused');
    } else if (recState === 'paused') {
      try {
        rec.resume();
      } catch {
        // ignore
      }
      startLiveCaption();
      setRecState('recording');
    }
  };

  const handleResetTake = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    cleanupRecordingHardware();
    chunksRef.current = [];
    lastBlobRef.current = null;
    finalTranscriptRef.current = '';
    interimTranscriptRef.current = '';
    setLiveCaption('');
    setElapsedSeconds(0);
    setHasRecordedTake(false);
    setRecState('idle');
    setErrorMsg('');
  };

  const finalizeAudioBlob = (): Promise<Blob | null> => {
    const rec = recorderRef.current;
    if (!rec || rec.state === 'inactive') {
      return Promise.resolve(lastBlobRef.current);
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(guardTimer);
        const mime = mimeTypeRef.current || rec.mimeType || 'audio/webm';
        const blob = chunksRef.current.length > 0 ? new Blob(chunksRef.current, { type: mime }) : null;
        lastBlobRef.current = blob;
        recorderRef.current = null;
        resolve(blob);
      };
      const guardTimer = window.setTimeout(done, 1500);
      rec.onstop = done;
      try {
        rec.stop();
      } catch {
        done();
      }
    });
  };

  const handleStopAndJudge = async () => {
    if (!passage || judging) return;
    setErrorMsg('');

    const frozenDuration = Math.max(5, elapsedSeconds);
    const frozenTranscript = `${finalTranscriptRef.current} ${interimTranscriptRef.current}`.trim();
    const audioBlob = await finalizeAudioBlob();
    cleanupRecordingHardware();
    setRecState('idle');
    if (audioBlob) {
      setHasRecordedTake(true);
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setErrorMsg('You appear to be offline. Your recording is kept — reconnect and tap Score My Take.');
      return;
    }

    setJudging(true);

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 90000);

    try {
      let audioBase64 = '';
      let mimeType = 'audio/webm';
      if (audioBlob && audioBlob.size > 0) {
        if (audioBlob.size > 11 * 1024 * 1024) {
          throw new Error('Recording is too large. Try a shorter passage or finish sooner.');
        }
        audioBase64 = await blobToBase64(audioBlob);
        mimeType = audioBlob.type || mimeTypeRef.current || 'audio/webm';
      }

      if (!audioBase64 && !frozenTranscript) {
        throw new Error('No audio was captured. Please tap Start Reading and read aloud clearly.');
      }

      const payloadBody = JSON.stringify({
        passageTitle: passage.title,
        passageBody: passage.body,
        targetWords: passage.wordCount,
        difficulty: passage.difficulty,
        durationSeconds: frozenDuration,
        audioBase64,
        mimeType,
        browserTranscript: frozenTranscript,
      });

      let res: Response | null = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        res = await fetch('/api/reading/judge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payloadBody,
          signal: controller.signal,
        });
        if (res.ok || ![502, 503, 504].includes(res.status) || attempt === 1) {
          break;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 700));
        if (!mountedRef.current || controller.signal.aborted) {
          return;
        }
      }
      if (!res) {
        throw new Error('Could not judge your reading.');
      }
      const rawText = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        throw new Error('Scoring server returned an unexpected response. Please try again.');
      }
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : 'Could not judge your reading.');
      }

      await onFinish({
        mode: 'reading',
        topic: passage.title.trim().slice(0, 160) || 'Read Aloud Passage',
        voiceId: activeVoice.id,
        voiceLabel: activeVoice.name,
        durationSeconds: frozenDuration,
        wordCount: Number(data.wordCount) || 0,
        wordsPerMinute: Number(data.wordsPerMinute) || 0,
        fillerCount: Number(data.fillerCount) || 0,
        counterQuestionsAsked: 0,
        overallScore: Number(data.overallScore) || 0,
        flowScore: Number(data.flowScore) || 0,
        vocabScore: Number(data.vocabScore) || 0,
        grammarScore: Number(data.grammarScore) || 0,
        confidenceScore: Number(data.confidenceScore) || 0,
        xpEarned: Number(data.xpEarned) || 25,
        summary: typeof data.summary === 'string' ? data.summary : 'Reading evaluated.',
        strengths: Array.isArray(data.strengths) ? (data.strengths as string[]) : [],
        improvements: Array.isArray(data.improvements) ? (data.improvements as string[]) : [],
        tomorrowFocus:
          typeof data.tomorrowFocus === 'string'
            ? data.tomorrowFocus
            : 'Read slowly and hit every word ending.',
        corrections: Array.isArray(data.corrections)
          ? (data.corrections as PracticeSession['corrections'])
          : [],
        fillerBreakdown:
          data.fillerBreakdown && typeof data.fillerBreakdown === 'object'
            ? (data.fillerBreakdown as Record<string, number>)
            : {},
        transcriptPreview: typeof data.transcriptPreview === 'string' ? data.transcriptPreview : '',
        dateKey: getTodayKey(),
        readingMeta: data.readingMeta as PracticeSession['readingMeta'],
      });
    } catch (err) {
      if (mountedRef.current) {
        setJudging(false);
        setErrorMsg(
          err instanceof DOMException && err.name === 'AbortError'
            ? 'Judging took too long and timed out. Your recording is kept — tap Score My Take to retry.'
            : err instanceof Error
              ? err.message
              : 'Could not judge your reading. Please try again.'
        );
      }
    } finally {
      window.clearTimeout(timer);
    }
  };

  const proseSizeClass =
    textSize === 'xlarge'
      ? 'text-[22px] leading-[1.9]'
      : textSize === 'large'
        ? 'text-[19px] leading-[1.85]'
        : 'text-[16px] leading-[1.78]';

  // Stage 2: Distraction-Free Reading & Pronunciation Studio
  if (passage) {
    const paragraphs = passage.body
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    const estMins = Math.max(1, Math.round(passage.wordCount / 145));

    return (
      <div className="max-w-[1160px] mx-auto px-5 md:px-8 py-8 pb-20">
        {/* Top studio controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#DEDAD0] dark:border-[#242424]">
          <button
            type="button"
            disabled={judging}
            onClick={() => {
              stopSampleAudio();
              handleResetTake();
              setPassage(null);
            }}
            className="btn-smooth inline-flex items-center gap-2 text-sm font-semibold text-[#55534D] dark:text-[#A9A79F] hover:text-[#111111] dark:hover:text-[#FFD400] disabled:opacity-50"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Change passage</span>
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
                  className={`btn-smooth px-2.5 py-1 text-xs font-bold rounded ${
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
              onClick={handleHearSample}
              disabled={sampleState === 'loading' || recState !== 'idle' || judging}
              className="btn-smooth inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg border border-[#D4CFC2] dark:border-[#2C2C2C] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400] disabled:opacity-50"
            >
              {sampleState === 'playing' ? (
                <Square className="w-3.5 h-3.5 fill-current text-[#E6392E]" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current text-[#FFD400]" />
              )}
              <span>
                {sampleState === 'loading'
                  ? 'Loading...'
                  : sampleState === 'playing'
                    ? 'Stop sample'
                    : `Hear ${activeVoice.name} read intro`}
              </span>
            </button>
          </div>
        </div>

        {/* Sticky Silent Recorder Dock */}
        <div className="mt-6 rounded-2xl border border-[#DEDAD0] dark:border-[#242424] bg-white dark:bg-[#111111] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {/* Live mic level bars */}
            <div className="flex items-end gap-1 h-9 px-2.5 py-1.5 rounded-lg bg-[#F4F1E8] dark:bg-[#181818] border border-[#E2DDD0] dark:border-[#2A2A2A]" aria-hidden="true">
              {micLevels.map((lvl, idx) => (
                <span
                  key={idx}
                  className={`w-1.5 rounded-full transition-all duration-75 ${
                    recState === 'recording'
                      ? 'bg-[#E6392E]'
                      : recState === 'paused'
                        ? 'bg-[#FFD400]'
                        : 'bg-[#9E9B92] dark:bg-[#4A4A4A]'
                  }`}
                  style={{ height: `${Math.round(lvl * 24)}px` }}
                />
              ))}
            </div>

            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-2xl font-bold tabular-nums text-[#111111] dark:text-[#FFD400] leading-none">
                  {formatClock(elapsedSeconds)}
                </span>
                <span
                  className={`text-xs font-bold ${
                    recState === 'recording'
                      ? 'text-[#C92A22] dark:text-[#E6392E] recording-pulse'
                      : 'text-[#5E5B54] dark:text-[#9F9D95]'
                  }`}
                >
                  {judging
                    ? `Judging reading... ${judgeElapsed}s`
                    : recState === 'recording'
                      ? 'Listening silently'
                      : recState === 'paused'
                        ? 'Paused'
                        : hasRecordedTake
                          ? 'Take saved — ready to judge'
                          : 'Silent check — only you speak'}
                </span>
              </div>
              <div className="text-xs text-[#66635B] dark:text-[#8E8C85] mt-1">
                {passage.wordCount} words · ~{estMins} min · {passage.difficulty}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {recState === 'idle' && !judging && (
              <>
                <button
                  type="button"
                  onClick={handleStartRecording}
                  className="btn-smooth inline-flex items-center gap-2 px-5 py-3 text-sm font-bold rounded-xl bg-[#FFD400] text-[#080808] hover:bg-[#E5BF00]"
                >
                  <Mic className="w-4 h-4" />
                  <span>{hasRecordedTake ? 'Re-record take' : 'Start Reading'}</span>
                </button>
                {hasRecordedTake && (
                  <button
                    type="button"
                    onClick={() => void handleStopAndJudge()}
                    className="btn-smooth inline-flex items-center gap-2 px-5 py-3 text-sm font-bold rounded-xl bg-[#E6392E] text-white hover:bg-[#C92A22]"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Score My Take</span>
                  </button>
                )}
              </>
            )}

            {(recState === 'recording' || recState === 'paused') && !judging && (
              <>
                <button
                  type="button"
                  onClick={handlePauseResume}
                  className="btn-smooth inline-flex items-center gap-1.5 px-4 py-3 text-xs font-bold rounded-xl border border-[#D4CFC2] dark:border-[#303030] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400]"
                >
                  {recState === 'paused' ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                  <span>{recState === 'paused' ? 'Resume' : 'Pause'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetTake}
                  className="btn-smooth inline-flex items-center gap-1.5 px-3.5 py-3 text-xs font-semibold rounded-xl border border-[#D4CFC2] dark:border-[#303030] text-[#5E5B54] dark:text-[#A9A79F] hover:text-[#111111] dark:hover:text-[#F4F3EE]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleStopAndJudge()}
                  className="btn-smooth inline-flex items-center gap-2 px-5 py-3 text-sm font-bold rounded-xl bg-[#E6392E] text-white hover:bg-[#C92A22]"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop &amp; Judge</span>
                </button>
              </>
            )}

            {judging && (
              <div className="px-4 py-2.5 text-xs font-bold rounded-xl bg-[#FFD400] text-[#080808] tabular-nums">
                Checking pronunciation... {judgeElapsed}s
              </div>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="panel-enter mt-4 p-4 rounded-xl border border-[#E6392E] bg-[#FFF2F1] dark:bg-[#1E0F0E] text-xs font-medium text-[#C92A22] dark:text-[#FF8A80]">
            {errorMsg}
          </div>
        )}

        {liveCaption && recState === 'recording' && (
          <div className="panel-enter mt-4 px-4 py-3 rounded-xl border border-[#DEDAD0] dark:border-[#242424] bg-[#FAF8F2] dark:bg-[#0E0E0E] text-xs text-[#5E5B54] dark:text-[#A9A79F]">
            <span className="font-bold text-[#111111] dark:text-[#FFD400] mr-2">Hearing:</span>
            <span>{liveCaption}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mt-8 items-start">
          {/* Main Passage */}
          <article className="lg:col-span-8 rounded-2xl border border-[#DEDAD0] dark:border-[#242424] bg-white dark:bg-[#111111] p-7 md:p-10">
            <div className="text-xs font-semibold text-[#C92A22] dark:text-[#E6392E] mb-2">
              Read aloud clearly · Pause naturally on commas and periods
            </div>
            <h1 className="font-display text-3xl md:text-4xl font-extrabold tracking-tight text-[#111111] dark:text-[#F4F3EE] leading-[1.1]">
              {passage.title}
            </h1>

            <div className={`mt-7 space-y-6 text-[#1E1D1A] dark:text-[#EAE8E0] ${proseSizeClass}`}>
              {paragraphs.map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          </article>

          {/* Tricky Words Sidebar */}
          <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
            {passage.trickyWords.length > 0 && (
              <div className="rounded-2xl border border-[#DEDAD0] dark:border-[#242424] bg-white dark:bg-[#111111] p-6">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE]">
                    Watch these words
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowTricky((s) => !s)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#5E5B54] dark:text-[#FFD400]"
                  >
                    {showTricky ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showTricky ? 'Hide' : 'Show'}</span>
                  </button>
                </div>

                {showTricky ? (
                  <div className="panel-enter divide-y divide-[#E7E3D8] dark:divide-[#202020]">
                    {passage.trickyWords.map((tw) => (
                      <div key={tw.word} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-display font-bold text-base text-[#111111] dark:text-[#FFD400]">
                            {tw.word}
                          </span>
                          <span className="font-mono text-[11px] text-[#C92A22] dark:text-[#FF8A80]">
                            {tw.phonetic}
                          </span>
                        </div>
                        <p className="text-xs text-[#4F4D47] dark:text-[#B9B7AF] mt-1 leading-relaxed">
                          {tw.tip}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#66635B] dark:text-[#8E8C85]">
                    Hidden for a blind pronunciation test.
                  </p>
                )}
              </div>
            )}

            <div className="rounded-2xl border border-[#DEDAD0] dark:border-[#242424] bg-white dark:bg-[#111111] p-6 space-y-2.5 text-xs text-[#4F4D47] dark:text-[#B9B7AF] leading-relaxed">
              <div className="font-display text-base font-bold text-[#111111] dark:text-[#F4F3EE]">
                How this check works
              </div>
              <p>1. Hit <strong>Start Reading</strong> and read the full text out loud at a steady pace.</p>
              <p>2. Nobody talks back or interrupts you during the reading.</p>
              <p>3. Hit <strong>Stop &amp; Judge</strong> to get your pronunciation score, skipped words, pacing, and exact fixes.</p>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // Stage 1: Choose Length (300 / 500 / 1,000), Style, and Topic
  return (
    <div className="max-w-[1200px] mx-auto px-5 md:px-8 py-10 pb-20">
      <div className="pb-8 border-b border-[#DEDAD0] dark:border-[#242424]">
        <p className="text-xs font-semibold text-[#C92A22] dark:text-[#E6392E] mb-2">
          Read aloud · Pronunciation &amp; fluency check
        </p>
        <h1 className="font-display text-4xl md:text-5xl font-extrabold tracking-tight text-[#111111] dark:text-[#F4F3EE]">
          Just read. We listen and judge.
        </h1>
        <p className="mt-3 text-base text-[#4F4D47] dark:text-[#B5B3AB] max-w-[60ch]">
          Pick a 300, 500, or 1,000-word passage. Read it out loud without interruptions — when you
          finish, you get your honest score, skipped words, and exact pronunciation flaws.
        </p>
      </div>

      {/* Mode Switch: Generate Passage vs Paste Your Own */}
      <div className="mt-7 inline-flex items-center p-1 rounded-xl bg-[#EAE6DC] dark:bg-[#171717] border border-[#D8D4C8] dark:border-[#282828]">
        <button
          type="button"
          onClick={() => {
            setCustomMode(false);
            setErrorMsg('');
          }}
          className={`btn-smooth px-4 py-2 text-xs font-bold rounded-lg ${
            !customMode
              ? 'bg-[#FFD400] text-[#080808]'
              : 'text-[#55534D] dark:text-[#A9A79F]'
          }`}
        >
          Give me a passage
        </button>
        <button
          type="button"
          onClick={() => {
            setCustomMode(true);
            setErrorMsg('');
          }}
          className={`btn-smooth px-4 py-2 text-xs font-bold rounded-lg ${
            customMode
              ? 'bg-[#FFD400] text-[#080808]'
              : 'text-[#55534D] dark:text-[#A9A79F]'
          }`}
        >
          Paste my own text
        </button>
      </div>

      <form onSubmit={handleGeneratePassage} className="mt-7 space-y-8">
        {!customMode ? (
          <>
            {/* Length Picker */}
            <section>
              <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-3">
                1. Choose passage length
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {READING_LENGTHS.map((opt) => {
                  const active = selectedLength === opt.words;
                  return (
                    <button
                      key={opt.words}
                      type="button"
                      onClick={() => setSelectedLength(opt.words)}
                      className={`card-smooth btn-smooth text-left p-6 rounded-2xl border ${
                        active
                          ? 'bg-[#FFD400] border-[#FFD400] text-[#080808]'
                          : 'bg-white dark:bg-[#111111] border-[#DEDAD0] dark:border-[#242424] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400]'
                      }`}
                    >
                      <div className="font-display text-3xl font-extrabold tabular-nums leading-none">
                        {opt.label}
                      </div>
                      <div
                        className={`text-xs font-bold mt-2 ${
                          active ? 'text-[#222222]' : 'text-[#C92A22] dark:text-[#FFD400]'
                        }`}
                      >
                        {opt.timeLabel}
                      </div>
                      <p
                        className={`text-xs mt-1.5 ${
                          active ? 'text-[#222222]' : 'text-[#5E5B54] dark:text-[#9F9D95]'
                        }`}
                      >
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Style / Difficulty */}
            <section>
              <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-3">
                2. Reading difficulty
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {READING_DIFFICULTIES.map((opt) => {
                  const active = difficulty === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDifficulty(opt.id)}
                      className={`card-smooth btn-smooth text-left p-4 rounded-xl border ${
                        active
                          ? opt.id === 'challenging'
                            ? 'bg-[#E6392E] border-[#E6392E] text-white'
                            : 'bg-[#111111] dark:bg-[#1A180D] border-[#FFD400] text-[#F4F3EE]'
                          : 'bg-white dark:bg-[#111111] border-[#DEDAD0] dark:border-[#242424] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400]'
                      }`}
                    >
                      <div className="font-display font-bold text-base">{opt.label}</div>
                      <p
                        className={`text-xs mt-1 ${
                          active
                            ? opt.id === 'challenging'
                              ? 'text-white/90'
                              : 'text-[#C8C6BE]'
                            : 'text-[#5E5B54] dark:text-[#9F9D95]'
                        }`}
                      >
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Topic Selection */}
            <section>
              <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-3">
                3. Pick a topic (or type your own)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {READING_TOPICS.map((item) => {
                  const active = topic.trim().toLowerCase() === item.topic.toLowerCase();
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTopic(item.topic)}
                      className={`card-smooth btn-smooth text-left p-4 rounded-xl border ${
                        active
                          ? 'bg-white dark:bg-[#18160B] border-[#FFD400]'
                          : 'bg-white dark:bg-[#111111] border-[#DEDAD0] dark:border-[#242424] hover:border-[#FFD400]'
                      }`}
                    >
                      <div className="text-[11px] font-semibold text-[#C92A22] dark:text-[#E6392E]">
                        {item.category}
                      </div>
                      <div className="font-display font-bold text-sm text-[#111111] dark:text-[#F4F3EE] mt-1 leading-snug">
                        {item.topic}
                      </div>
                      <p className="text-xs text-[#5E5B54] dark:text-[#9F9D95] mt-1 leading-relaxed">
                        {item.hook}
                      </p>
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                maxLength={140}
                placeholder="Or enter any custom topic you want to read about..."
                className="mt-4 w-full px-4 py-3 text-sm rounded-xl border border-[#D4CFC2] dark:border-[#2E2E2E] bg-white dark:bg-[#0E0E0E] text-[#111111] dark:text-[#F4F3EE] placeholder:text-[#78756C]"
              />
            </section>
          </>
        ) : (
          <section className="panel-enter rounded-2xl border border-[#DEDAD0] dark:border-[#242424] bg-white dark:bg-[#111111] p-6 space-y-4">
            <div>
              <label className="block font-display text-base font-bold text-[#111111] dark:text-[#F4F3EE] mb-1.5">
                Title (optional)
              </label>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                maxLength={120}
                placeholder="Example: My presentation intro"
                className="w-full px-4 py-2.5 text-sm rounded-xl border border-[#D4CFC2] dark:border-[#2E2E2E] bg-[#F6F4EE] dark:bg-[#0B0B0B] text-[#111111] dark:text-[#F4F3EE]"
              />
            </div>
            <div>
              <div className="flex items-baseline justify-between mb-1.5">
                <label className="font-display text-base font-bold text-[#111111] dark:text-[#F4F3EE]">
                  Paste the paragraph you want judged
                </label>
                <span className="text-xs font-mono tabular-nums text-[#5E5B54] dark:text-[#9F9D95]">
                  {countWords(customBody)} words
                </span>
              </div>
              <textarea
                rows={10}
                value={customBody}
                onChange={(e) => setCustomBody(e.target.value)}
                placeholder="Paste a 300, 500, or 1,000-word article, speech, or paragraph here..."
                className="w-full px-4 py-3 text-sm rounded-xl border border-[#D4CFC2] dark:border-[#2E2E2E] bg-[#F6F4EE] dark:bg-[#0B0B0B] text-[#111111] dark:text-[#F4F3EE] leading-relaxed"
              />
            </div>
          </section>
        )}

        {errorMsg && (
          <div className="panel-enter p-4 rounded-xl border border-[#E6392E] bg-[#FFF2F1] dark:bg-[#1E0F0E] text-xs font-medium text-[#C92A22] dark:text-[#FF8A80]">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={generating}
            className="btn-smooth inline-flex items-center gap-2.5 px-7 py-4 text-sm font-bold rounded-xl bg-[#FFD400] text-[#080808] hover:bg-[#E5BF00] disabled:opacity-60"
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <BookOpen className="w-4 h-4" />
            )}
            <span>
              {generating
                ? `Writing ${selectedLength}-word passage... ${genElapsed}s`
                : customMode
                  ? 'Open Reading Check'
                  : `Generate ${selectedLength}-Word Passage`}
            </span>
          </button>

          {generating && (
            <span className="text-xs text-[#5E5B54] dark:text-[#FFD400]">
              Preparing clean paragraphs and tricky words ({genElapsed}s)...
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
