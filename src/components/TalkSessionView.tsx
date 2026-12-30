import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Pause,
  Play,
  Send,
  Flag,
  HelpCircle,
  X,
  Volume2,
} from 'lucide-react';
import {
  INTERVIEW_RESCUE_CARDS,
  SESSION_DURATION_SECONDS,
  STUCK_HINT_CARDS,
  countWords,
  detectFillers,
  formatClock,
  getTodayKey,
} from '../lib/constants';
import {
  PcmStreamPlayer,
  audioElementFromBase64,
  createInputAudioContext,
  downsampleFloat32,
  float32ToBase64Pcm16,
  requestTtsAudio,
  speakBrowserVoice,
  stopBrowserVoice,
} from '../lib/audio';
import { VoiceArt } from './VoiceArt';
import type {
  InterviewConfig,
  PodcastBrief,
  PracticeSession,
  SessionMode,
  SpeakingPace,
  TranscriptTurn,
  VoiceOption,
} from '../types';

interface TalkSessionViewProps {
  mode: SessionMode;
  topic: string;
  brief: PodcastBrief | null;
  interviewConfig?: InterviewConfig | null;
  activeVoice: VoiceOption;
  pace: SpeakingPace;
  dailyGoalMinutes: number;
  onFinish: (
    session: Omit<PracticeSession, 'id' | 'createdAtMs'>
  ) => Promise<void>;
  onExit: () => void;
}

type ConnectionMode = 'live' | 'turn';

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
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

function renderWithFillers(text: string) {
  const regex =
    /\b(um|uh|erm|hmm|like|actually|basically|literally|you know|i mean|sort of|kind of)\b/gi;
  const parts = text.split(regex);
  return parts.map((part, i) => {
    if (i % 2 === 1) {
      return (
        <span
          key={i}
          className="underline decoration-[#E6392E] decoration-2 underline-offset-4 text-[#C92A22] dark:text-[#FF8A80] font-medium"
        >
          {part}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

export function TalkSessionView({
  mode,
  topic,
  brief,
  interviewConfig,
  activeVoice,
  pace,
  dailyGoalMinutes,
  onFinish,
  onExit,
}: TalkSessionViewProps) {
  const targetSeconds =
    mode === 'interview' && interviewConfig
      ? interviewConfig.durationMinutes * 60
      : dailyGoalMinutes > 0
        ? dailyGoalMinutes * 60
        : SESSION_DURATION_SECONDS;

  const [connMode, setConnMode] = useState<ConnectionMode>('live');
  const [liveStatus, setLiveStatus] = useState<
    'idle' | 'connecting' | 'listening' | 'speaking' | 'error'
  >('idle');
  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [draftUserLive, setDraftUserLive] = useState('');
  const [draftCoachLive, setDraftCoachLive] = useState('');
  const [typedText, setTypedText] = useState('');
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [showHints, setShowHints] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeElapsed, setAnalyzeElapsed] = useState(0);
  const [isSendingTurn, setIsSendingTurn] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [notice, setNotice] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const zeroGainRef = useRef<GainNode | null>(null);
  const playerRef = useRef<PcmStreamPlayer | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const connectTimerRef = useRef<number | null>(null);
  const liveOpenerTimerRef = useRef<number | null>(null);
  const hasLiveAudioRef = useRef(false);
  const isUnmountedRef = useRef(false);
  const mutedRef = useRef(false);
  const pausedRef = useRef(false);
  const draftUserRef = useRef('');
  const draftCoachRef = useRef('');
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const turnsRef = useRef<TranscriptTurn[]>([]);
  const ttsReqIdRef = useRef(0);
  const liveRunIdRef = useRef(0);
  const connModeRef = useRef<ConnectionMode>('live');
  const turnAbortRef = useRef<AbortController | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const isSendingTurnRef = useRef(false);
  const isAnalyzingRef = useRef(false);

  mutedRef.current = muted;
  pausedRef.current = paused;
  turnsRef.current = turns;
  connModeRef.current = connMode;
  isAnalyzingRef.current = isAnalyzing;

  const sessionStarted =
    liveStatus === 'connecting' ||
    liveStatus === 'listening' ||
    liveStatus === 'speaking' ||
    turns.length > 0 ||
    dictating ||
    isSendingTurn ||
    Boolean(draftUserLive) ||
    Boolean(draftCoachLive);

  // Countdown clock — runs only once the session has actually started
  useEffect(() => {
    if (!sessionStarted || paused || isAnalyzing) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [sessionStarted, paused, isAnalyzing]);

  // Show elapsed seconds while scoring so user never thinks the app froze
  useEffect(() => {
    if (!isAnalyzing) {
      setAnalyzeElapsed(0);
      return;
    }
    const id = window.setInterval(() => {
      setAnalyzeElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isAnalyzing]);

  // Auto-scroll transcript cleanly without smooth-scroll animation thrashing on every token
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
  }, [turns, draftUserLive, draftCoachLive]);

  const appendTurn = (speaker: 'user' | 'coach', rawText: string) => {
    const text = rawText.trim();
    if (!text) return;
    const fillers = speaker === 'user' ? detectFillers(text) : [];
    const next: TranscriptTurn = {
      id: `${speaker}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      speaker,
      text,
      timestampMs: Date.now(),
      fillers,
      isQuestion: speaker === 'user' && text.includes('?'),
    };
    setTurns((prev) => [...prev, next]);
  };

  const stopTurnSpeechAndRequests = () => {
    ttsReqIdRef.current += 1;
    turnAbortRef.current?.abort();
    turnAbortRef.current = null;
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    if (ttsAudioRef.current) {
      try {
        ttsAudioRef.current.onended = null;
        ttsAudioRef.current.onerror = null;
        ttsAudioRef.current.pause();
        ttsAudioRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      ttsAudioRef.current = null;
    }
    stopBrowserVoice();
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    isSendingTurnRef.current = false;
    if (!isUnmountedRef.current) {
      setDictating(false);
      setIsSendingTurn(false);
    }
  };

  const cleanupLive = () => {
    if (connectTimerRef.current !== null) {
      window.clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
    if (liveOpenerTimerRef.current !== null) {
      window.clearTimeout(liveOpenerTimerRef.current);
      liveOpenerTimerRef.current = null;
    }
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      // Detach handlers before closing so intentional teardown never triggers onclose/onerror
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'stop' }));
        }
      } catch {
        // ignore
      }
      try {
        ws.close();
      } catch {
        // ignore
      }
    }

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (zeroGainRef.current) {
      zeroGainRef.current.disconnect();
      zeroGainRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      micStreamRef.current = null;
    }
    if (inputCtxRef.current && inputCtxRef.current.state !== 'closed') {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    playerRef.current?.dispose();
    playerRef.current = null;
  };

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      liveRunIdRef.current += 1;
      cleanupLive();
      stopTurnSpeechAndRequests();
    };
  }, []);

  const flushDrafts = () => {
    if (draftUserRef.current.trim()) {
      appendTurn('user', draftUserRef.current);
      draftUserRef.current = '';
      setDraftUserLive('');
    }
    if (draftCoachRef.current.trim()) {
      appendTurn('coach', draftCoachRef.current);
      draftCoachRef.current = '';
      setDraftCoachLive('');
    }
  };

  const joinTranscriptChunk = (existing: string, incoming: string) => {
    if (!existing) return incoming;
    if (/[\s]$/.test(existing) || /^[\s.,!?;:')]/.test(incoming)) {
      return `${existing}${incoming}`;
    }
    return `${existing} ${incoming}`;
  };

  const handleSwitchMode = (nextMode: ConnectionMode) => {
    if (isAnalyzingRef.current || nextMode === connModeRef.current) return;
    liveRunIdRef.current += 1;
    flushDrafts();
    cleanupLive();
    stopTurnSpeechAndRequests();
    connModeRef.current = nextMode;
    setConnMode(nextMode);
    setLiveStatus('idle');
    setNotice('');
  };

  const startLiveSession = async () => {
    if (isAnalyzingRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setNotice('You appear to be offline. Reconnect to start Live Voice.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setNotice('Live microphone is not supported in this browser. Use Tap & Type below.');
      setConnMode('turn');
      connModeRef.current = 'turn';
      return;
    }

    const runId = ++liveRunIdRef.current;
    stopTurnSpeechAndRequests();
    cleanupLive();
    connModeRef.current = 'live';
    setConnMode('live');
    setNotice('');
    setLiveStatus('connecting');
    hasLiveAudioRef.current = false;

    // Create & unlock PCM player synchronously inside the click gesture so Safari/Chrome never keep it suspended
    const player = new PcmStreamPlayer();
    player.unlock();
    player.onSpeakingChange = (speaking) => {
      if (isUnmountedRef.current || liveRunIdRef.current !== runId || connModeRef.current !== 'live') {
        return;
      }
      setLiveStatus((prev) => {
        if (prev === 'error' || prev === 'idle') return prev;
        return speaking ? 'speaking' : 'listening';
      });
    };
    playerRef.current = player;

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (constraintErr) {
        if (
          constraintErr instanceof Error &&
          (constraintErr.name === 'NotAllowedError' || constraintErr.name === 'PermissionDeniedError')
        ) {
          throw constraintErr;
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      if (isUnmountedRef.current || liveRunIdRef.current !== runId || connModeRef.current !== 'live') {
        stream.getTracks().forEach((t) => t.stop());
        player.dispose();
        if (playerRef.current === player) playerRef.current = null;
        return;
      }
      micStreamRef.current = stream;

      const micTrack = stream.getAudioTracks()[0];
      if (micTrack) {
        micTrack.onended = () => {
          if (isUnmountedRef.current || liveRunIdRef.current !== runId) return;
          liveRunIdRef.current += 1;
          flushDrafts();
          cleanupLive();
          setLiveStatus('idle');
          setNotice('Your microphone was disconnected. Reconnect it or continue with Tap & Type.');
        };
      }

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/live`);
      wsRef.current = ws;

      connectTimerRef.current = window.setTimeout(() => {
        if (
          wsRef.current !== ws ||
          isUnmountedRef.current ||
          liveRunIdRef.current !== runId
        ) {
          return;
        }
        liveRunIdRef.current += 1;
        setNotice('Live voice took too long to connect. Switched to Tap & Type below.');
        setLiveStatus('idle');
        cleanupLive();
        connModeRef.current = 'turn';
        setConnMode('turn');
      }, 11000);

      ws.onopen = () => {
        if (wsRef.current !== ws || liveRunIdRef.current !== runId) return;
        ws.send(
          JSON.stringify({
            type: 'start',
            voiceId: activeVoice.id,
            voiceName: activeVoice.name,
            mode,
            topic,
            pace,
            briefSummary: brief ? brief.body.slice(0, 2800) : '',
            interviewConfig: mode === 'interview' ? interviewConfig : undefined,
          })
        );
      };

      ws.onmessage = (event) => {
        if (
          wsRef.current !== ws ||
          isUnmountedRef.current ||
          liveRunIdRef.current !== runId ||
          connModeRef.current !== 'live'
        ) {
          return;
        }
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ready') {
            if (connectTimerRef.current !== null) {
              window.clearTimeout(connectTimerRef.current);
              connectTimerRef.current = null;
            }
            setLiveStatus('listening');
            const inputCtx = createInputAudioContext(16000);
            inputCtxRef.current = inputCtx;
            if (inputCtx.state === 'suspended') {
              void inputCtx.resume();
            }
            const actualSampleRate = inputCtx.sampleRate || 16000;
            const source = inputCtx.createMediaStreamSource(stream);
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            // Route through a zero-gain node so audio processing runs without speaker echo
            const zeroGain = inputCtx.createGain();
            zeroGain.gain.value = 0;
            processorRef.current = processor;
            zeroGainRef.current = zeroGain;

            const readyAtMs = Date.now();
            processor.onaudioprocess = (e) => {
              if (
                mutedRef.current ||
                pausedRef.current ||
                liveRunIdRef.current !== runId ||
                connModeRef.current !== 'live'
              ) {
                return;
              }
              // Give opener 650ms headroom so initial room click doesn't cut off the greeting
              if (Date.now() - readyAtMs < 650) return;
              if (ws.readyState !== WebSocket.OPEN) return;
              const rawChannel = e.inputBuffer.getChannelData(0);
              const pcm16k = downsampleFloat32(rawChannel, actualSampleRate, 16000);
              const pcmBase64 = float32ToBase64Pcm16(pcm16k);
              ws.send(JSON.stringify({ type: 'audio', data: pcmBase64 }));
            };

            source.connect(processor);
            processor.connect(zeroGain);
            zeroGain.connect(inputCtx.destination);

            // Detect silent-text live voice stream so user never stares wondering why audio didn't play
            if (liveOpenerTimerRef.current !== null) {
              window.clearTimeout(liveOpenerTimerRef.current);
            }
            liveOpenerTimerRef.current = window.setTimeout(() => {
              if (
                liveRunIdRef.current !== runId ||
                isUnmountedRef.current ||
                hasLiveAudioRef.current ||
                connModeRef.current !== 'live'
              ) {
                return;
              }
              setNotice(
                'Live voice audio seems delayed or muted by your browser. Tap the speaker icon on any message to hear it, or switch to Tap & Type.'
              );
            }, 8000);
          } else if (msg.type === 'audio' && msg.data) {
            hasLiveAudioRef.current = true;
            if (liveOpenerTimerRef.current !== null) {
              window.clearTimeout(liveOpenerTimerRef.current);
              liveOpenerTimerRef.current = null;
            }
            player.enqueue(msg.data);
          } else if (msg.type === 'inputTranscript' && msg.text) {
            draftUserRef.current = joinTranscriptChunk(draftUserRef.current, msg.text).trimStart();
            setDraftUserLive(draftUserRef.current);
          } else if (msg.type === 'outputTranscript' && msg.text) {
            if (draftUserRef.current.trim()) {
              appendTurn('user', draftUserRef.current);
              draftUserRef.current = '';
              setDraftUserLive('');
            }
            draftCoachRef.current = `${draftCoachRef.current}${msg.text}`;
            setDraftCoachLive(draftCoachRef.current);
          } else if (msg.type === 'turnComplete') {
            flushDrafts();
          } else if (msg.type === 'interrupted') {
            player.stop();
            flushDrafts();
          } else if (msg.type === 'closed') {
            flushDrafts();
            cleanupLive();
            setLiveStatus('idle');
          } else if (msg.type === 'error') {
            liveRunIdRef.current += 1;
            setNotice(msg.message || 'Live voice could not connect. Switched to Tap & Type.');
            setLiveStatus('idle');
            flushDrafts();
            cleanupLive();
            connModeRef.current = 'turn';
            setConnMode('turn');
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws || isUnmountedRef.current || liveRunIdRef.current !== runId) return;
        liveRunIdRef.current += 1;
        setNotice('Live voice stream unavailable right now. Switched to Tap & Type below.');
        setLiveStatus('idle');
        flushDrafts();
        cleanupLive();
        connModeRef.current = 'turn';
        setConnMode('turn');
      };

      ws.onclose = () => {
        if (wsRef.current !== ws || isUnmountedRef.current || liveRunIdRef.current !== runId) return;
        flushDrafts();
        cleanupLive();
        setLiveStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
      };
    } catch {
      if (isUnmountedRef.current || liveRunIdRef.current !== runId) return;
      liveRunIdRef.current += 1;
      setNotice('Microphone permission was blocked. You can still practice using Tap & Type below.');
      setLiveStatus('idle');
      cleanupLive();
      connModeRef.current = 'turn';
      setConnMode('turn');
    }
  };

  const playCoachWav = async (
    text: string,
    options?: {
      preloadedBase64?: string;
      preloadedMime?: string;
      allowInLiveMode?: boolean;
      fallbackNote?: string;
    }
  ) => {
    const reqId = ++ttsReqIdRef.current;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
    }
    const ttsController = new AbortController();
    ttsAbortRef.current = ttsController;

    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current = null;
    }
    stopBrowserVoice();

    if (options?.allowInLiveMode) {
      playerRef.current?.stop();
    }

    const canPlayHere = () =>
      reqId === ttsReqIdRef.current &&
      !isUnmountedRef.current &&
      !isAnalyzingRef.current &&
      (options?.allowInLiveMode || connModeRef.current === 'turn');

    const tryFallbackVoice = (reason?: string) => {
      if (!canPlayHere()) return;
      const started = speakBrowserVoice(
        text,
        activeVoice.gender,
        pace,
        () => {
          if (reqId === ttsReqIdRef.current && !isUnmountedRef.current) {
            setLiveStatus('speaking');
          }
        },
        () => {
          if (reqId === ttsReqIdRef.current && !isUnmountedRef.current) {
            setLiveStatus('idle');
          }
        }
      );
      if (started && reason) {
        setNotice(reason);
      } else if (!started && reason) {
        setNotice('Tap the speaker icon on the message to hear it.');
      }
    };

    try {
      let audio: HTMLAudioElement;
      if (options?.preloadedBase64) {
        const cacheKey = `${activeVoice.id}|${pace}|${text}`;
        audio = audioElementFromBase64(
          options.preloadedBase64,
          options.preloadedMime || 'audio/wav',
          cacheKey
        );
      } else {
        audio = await requestTtsAudio(text, activeVoice.id, pace, ttsController.signal);
      }

      if (!canPlayHere()) {
        audio.pause();
        return;
      }
      ttsAudioRef.current = audio;
      setLiveStatus('speaking');
      audio.onended = () => {
        if (reqId === ttsReqIdRef.current && !isUnmountedRef.current) {
          setLiveStatus('idle');
        }
      };
      audio.onerror = () => {
        if (reqId === ttsReqIdRef.current && !isUnmountedRef.current) {
          setLiveStatus('idle');
          tryFallbackVoice('Using device backup voice.');
        }
      };
      await audio.play();
    } catch (err) {
      if (!canPlayHere()) return;
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setLiveStatus('idle');
        setNotice('Browser blocked automatic sound — tap the speaker button on the reply to play it.');
        return;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        setLiveStatus('idle');
        return;
      }
      const msg = err instanceof Error ? err.message : '';
      if (/cancelled/i.test(msg)) {
        setLiveStatus('idle');
        return;
      }
      setLiveStatus('idle');
      tryFallbackVoice(
        options?.fallbackNote || 'Using device voice while cloud voice catches up.'
      );
    }
  };

  const sendTurnMessage = async (text?: string) => {
    if (isSendingTurnRef.current || isAnalyzingRef.current) return;
    const message = (text ?? typedText).trim();
    if (text === undefined && !message) return;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setNotice('You appear to be offline. Reconnect to continue talking.');
      return;
    }

    const requestMode = connModeRef.current;
    setNotice('');
    if (message) {
      appendTurn('user', message);
      setTypedText('');
    }
    isSendingTurnRef.current = true;
    setIsSendingTurn(true);

    // Stop any previous audio cleanly before fetching next turn
    ttsReqIdRef.current += 1;
    ttsAudioRef.current?.pause();
    stopBrowserVoice();

    turnAbortRef.current?.abort();
    const controller = new AbortController();
    turnAbortRef.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 32000);
    try {
      const res = await fetch('/api/talk/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          topic,
          pace,
          voiceId: activeVoice.id,
          voiceName: activeVoice.name,
          includeAudio: true,
          briefSummary: brief ? brief.body.slice(0, 2800) : '',
          interviewConfig: mode === 'interview' ? interviewConfig : undefined,
          userMessage: message,
          history: turnsRef.current.slice(-12),
        }),
        signal: controller.signal,
      });
      const rawText = await res.text();
      let data: {
        error?: string;
        reply?: string;
        audioBase64?: string;
        mimeType?: string;
        voiceFallbackReason?: string;
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error('Server returned an unexpected response. Please try again.');
      }
      if (!res.ok) {
        throw new Error(data.error || 'Could not get a reply.');
      }
      if (controller.signal.aborted || isUnmountedRef.current || connModeRef.current !== requestMode) {
        return;
      }
      if (data.reply) {
        appendTurn('coach', data.reply);
        if (data.audioBase64) {
          await playCoachWav(data.reply, {
            preloadedBase64: data.audioBase64,
            preloadedMime: data.mimeType || 'audio/wav',
          });
        } else {
          // Server timed out/rate-limited TTS: try client browser speech immediately so zero silence
          await playCoachWav(data.reply, {
            fallbackNote: data.voiceFallbackReason
              ? 'Speaking with device voice right now.'
              : undefined,
          });
        }
      } else {
        setNotice('No reply came back that turn. Please try speaking or sending again.');
      }
    } catch (err) {
      if (!isUnmountedRef.current && !controller.signal.aborted) {
        setNotice(
          err instanceof DOMException && err.name === 'AbortError'
            ? 'Reply timed out. Try sending again.'
            : err instanceof Error
              ? err.message
              : 'Reply failed. Please try again.'
        );
      }
    } finally {
      window.clearTimeout(timer);
      if (!isUnmountedRef.current) {
        isSendingTurnRef.current = false;
        setIsSendingTurn(false);
      }
    }
  };

  const toggleDictation = () => {
    if (dictating && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setDictating(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setNotice('Voice dictation is not supported in this browser. Type your reply below.');
      return;
    }
    // Silence coach speech cleanly before starting dictation so mic doesn't transcribe coach playback
    ttsReqIdRef.current += 1;
    ttsAudioRef.current?.pause();
    stopBrowserVoice();
    setLiveStatus('idle');
    const rec = new Ctor();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = 'en-US';
    rec.onresult = (event) => {
      const last = event.results[event.results.length - 1];
      const transcript = last?.[0]?.transcript || '';
      setTypedText(transcript);
      if (last?.isFinal && transcript.trim()) {
        setDictating(false);
        void sendTurnMessage(transcript.trim());
      }
    };
    rec.onerror = (event) => {
      setDictating(false);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setNotice('Browser dictation permission was blocked. Type your reply below or use Live Voice.');
      } else if (event.error === 'audio-capture') {
        setNotice('No microphone detected for dictation. Type your reply below.');
      } else if (event.error && event.error !== 'aborted' && event.error !== 'no-speech') {
        setNotice('Voice dictation hit an error. Type your reply below or try again.');
      }
    };
    rec.onend = () => {
      setDictating(false);
    };
    recognitionRef.current = rec;
    try {
      setDictating(true);
      rec.start();
    } catch {
      setDictating(false);
      setNotice('Could not start voice dictation. Please type your reply or tap again.');
    }
  };

  const handleFinishSession = async () => {
    if (isAnalyzing) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setNotice('You appear to be offline. Reconnect to score your session.');
      return;
    }
    setPaused(true);

    // Synchronously snapshot existing turns + any unflushed live drafts BEFORE cleanup
    const finalTurns: TranscriptTurn[] = [...turnsRef.current];
    const pendingUser = draftUserRef.current.trim();
    const pendingCoach = draftCoachRef.current.trim();
    if (pendingUser) {
      finalTurns.push({
        id: `user_final_${Date.now()}`,
        speaker: 'user',
        text: pendingUser,
        timestampMs: Date.now(),
        fillers: detectFillers(pendingUser),
        isQuestion: pendingUser.includes('?'),
      });
    }
    if (pendingCoach) {
      finalTurns.push({
        id: `coach_final_${Date.now()}`,
        speaker: 'coach',
        text: pendingCoach,
        timestampMs: Date.now(),
        fillers: [],
        isQuestion: false,
      });
    }
    if (pendingUser || pendingCoach) {
      draftUserRef.current = '';
      draftCoachRef.current = '';
      setDraftUserLive('');
      setDraftCoachLive('');
      setTurns(finalTurns);
    }

    liveRunIdRef.current += 1;
    cleanupLive();
    stopTurnSpeechAndRequests();
    setLiveStatus('idle');
    setIsAnalyzing(true);
    setNotice('');

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 50000);
    const spokenDuration = Math.max(15, elapsedSeconds);
    const payloadBody = JSON.stringify({
      mode,
      topic,
      interviewConfig: mode === 'interview' ? interviewConfig : undefined,
      durationSeconds: spokenDuration,
      turns: finalTurns,
    });

    try {
      let res: Response | null = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payloadBody,
          signal: controller.signal,
        });
        if (res.ok || ![502, 503, 504].includes(res.status) || attempt === 1) {
          break;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 700));
        if (isUnmountedRef.current || controller.signal.aborted) {
          return;
        }
      }
      if (!res) {
        throw new Error('Could not score your session.');
      }
      const rawText = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        throw new Error('Scoring server returned an unexpected response. Please try again.');
      }
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : 'Could not score your session.');
      }

      await onFinish({
        mode,
        topic: topic.trim().slice(0, 160) || 'Daily English Talk',
        voiceId: activeVoice.id,
        voiceLabel: activeVoice.name,
        durationSeconds: spokenDuration,
        wordCount: Number(data.wordCount) || 0,
        wordsPerMinute: Number(data.wordsPerMinute) || 0,
        fillerCount: Number(data.fillerCount) || 0,
        counterQuestionsAsked: Number(data.counterQuestionsAsked) || 0,
        overallScore: Number(data.overallScore) || 0,
        flowScore: Number(data.flowScore) || 0,
        vocabScore: Number(data.vocabScore) || 0,
        grammarScore: Number(data.grammarScore) || 0,
        confidenceScore: Number(data.confidenceScore) || 0,
        xpEarned: Number(data.xpEarned) || 25,
        summary: typeof data.summary === 'string' ? data.summary : 'Session completed.',
        strengths: Array.isArray(data.strengths) ? (data.strengths as string[]) : [],
        improvements: Array.isArray(data.improvements) ? (data.improvements as string[]) : [],
        tomorrowFocus:
          typeof data.tomorrowFocus === 'string'
            ? data.tomorrowFocus
            : 'Speak calmly and finish each thought before starting the next.',
        corrections: Array.isArray(data.corrections)
          ? (data.corrections as PracticeSession['corrections'])
          : [],
        fillerBreakdown:
          data.fillerBreakdown && typeof data.fillerBreakdown === 'object'
            ? (data.fillerBreakdown as Record<string, number>)
            : {},
        transcriptPreview: typeof data.transcriptPreview === 'string' ? data.transcriptPreview : '',
        dateKey: getTodayKey(),
        interviewMeta: data.interviewMeta as PracticeSession['interviewMeta'],
      });
    } catch (err) {
      if (!isUnmountedRef.current) {
        setIsAnalyzing(false);
        setPaused(false);
        setNotice(
          err instanceof DOMException && err.name === 'AbortError'
            ? 'Scoring took too long and timed out. Your transcript is still here — tap Finish & Score again.'
            : err instanceof Error
              ? err.message
              : 'Scoring failed. Please try Finish again.'
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  // Live counters
  const userTurns = turns.filter((t) => t.speaker === 'user');
  const totalUserWords = userTurns.reduce((acc, t) => acc + countWords(t.text), 0);
  const totalFillers = userTurns.reduce((acc, t) => acc + t.fillers.length, 0);
  const totalQuestions = userTurns.filter((t) => t.isQuestion).length;
  const wpm = elapsedSeconds >= 10 ? Math.round(totalUserWords / (elapsedSeconds / 60)) : 0;
  const remaining = Math.max(0, targetSeconds - elapsedSeconds);
  const progressPct = Math.min(100, Math.round((elapsedSeconds / targetSeconds) * 100));

  const statusText =
    liveStatus === 'connecting'
      ? 'Connecting...'
      : liveStatus === 'speaking'
        ? `${activeVoice.name} is speaking`
        : liveStatus === 'listening'
          ? paused
            ? 'Paused'
            : muted
              ? 'Mic muted'
              : 'Listening to you'
          : paused
            ? 'Paused'
            : 'Ready to begin';

  return (
    <div className="max-w-[1200px] mx-auto px-5 md:px-8 py-6 pb-16">
      {/* Studio Top Bar */}
      <div className="border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#C92A22] dark:text-[#E6392E]">
              {mode === 'podcast'
                ? 'Podcast session'
                : mode === 'interview'
                  ? `Mock interview · ${interviewConfig?.difficulty || 'medium'} difficulty`
                  : 'Daily speaking talk'}{' '}
              · {activeVoice.name}
            </div>
            <h1 className="font-display text-xl md:text-2xl font-extrabold text-[#111111] dark:text-[#F4F3EE] truncate max-w-xl mt-0.5">
              {topic}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="text-right">
              <div className="font-mono text-2xl md:text-3xl font-bold tabular-nums text-[#111111] dark:text-[#FFD400] leading-none">
                {formatClock(remaining)}
              </div>
              <div className="text-[11px] text-[#5E5B54] dark:text-[#9F9D95] mt-1 tabular-nums">
                {formatClock(elapsedSeconds)} spoken
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setPaused((prev) => {
                  const next = !prev;
                  if (next) {
                    playerRef.current?.stop();
                    ttsAudioRef.current?.pause();
                    stopBrowserVoice();
                  }
                  return next;
                });
              }}
              disabled={isAnalyzing}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-lg border border-[#D4CFC2] dark:border-[#2E2E2E] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400] disabled:opacity-50"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{paused ? 'Resume' : 'Pause'}</span>
            </button>

            <button
              type="button"
              onClick={handleFinishSession}
              disabled={isAnalyzing}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-bold rounded-lg bg-[#E6392E] text-white hover:bg-[#C92A22] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>{isAnalyzing ? 'Scoring...' : 'Finish & Score'}</span>
            </button>
          </div>
        </div>

        {/* Calm thin progress bar */}
        <div className="mt-4 h-1.5 rounded-full bg-[#EAE6DC] dark:bg-[#222222] overflow-hidden">
          <div
            className="h-full bg-[#FFD400] transition-all"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Mode Switch + Live Stats */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center p-1 rounded-xl bg-[#EAE6DC] dark:bg-[#171717] border border-[#D8D4C8] dark:border-[#282828]">
          <button
            type="button"
            disabled={isAnalyzing}
            onClick={() => handleSwitchMode('live')}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors disabled:opacity-50 ${
              connMode === 'live'
                ? 'bg-[#FFD400] text-[#080808]'
                : 'text-[#55534D] dark:text-[#A9A79F]'
            }`}
          >
            Live Voice
          </button>
          <button
            type="button"
            disabled={isAnalyzing}
            onClick={() => handleSwitchMode('turn')}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors disabled:opacity-50 ${
              connMode === 'turn'
                ? 'bg-[#FFD400] text-[#080808]'
                : 'text-[#55534D] dark:text-[#A9A79F]'
            }`}
          >
            Tap &amp; Type
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5E5B54] dark:text-[#A9A79F] tabular-nums">
          <span>
            Words: <strong className="text-[#111111] dark:text-[#F4F3EE]">{totalUserWords}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Pace: <strong className="text-[#111111] dark:text-[#F4F3EE]">{wpm} wpm</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Fillers:{' '}
            <strong className={totalFillers > 0 ? 'text-[#C92A22] dark:text-[#E6392E]' : 'text-[#111111] dark:text-[#F4F3EE]'}>
              {totalFillers}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Questions asked:{' '}
            <strong className="text-[#111111] dark:text-[#FFD400]">{totalQuestions}</strong>
          </span>
        </div>
      </div>

      {isAnalyzing && (
        <div className="mt-4 p-4 rounded-xl border border-[#FFD400] bg-[#FFFBE6] dark:bg-[#19160A] text-sm font-semibold text-[#111111] dark:text-[#FFD400] flex flex-wrap items-center justify-between gap-2">
          <span>Putting together your honest fluency report...</span>
          <span className="font-mono text-xs tabular-nums">{analyzeElapsed}s</span>
        </div>
      )}

      {notice && (
        <div className="mt-4 p-3.5 rounded-xl border border-[#E6392E] bg-[#FFF2F1] dark:bg-[#1E0F0E] text-xs font-medium text-[#C92A22] dark:text-[#FF8A80]">
          {notice}
        </div>
      )}

      {/* Main Split: Voice Stage + Transcript & Hints */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 items-start">
        {/* Coach Stage */}
        <section className="lg:col-span-5 border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-7 text-center">
          <div className="flex justify-center">
            <div
              className={`p-3 rounded-2xl border-2 transition-colors ${
                liveStatus === 'speaking'
                  ? 'border-[#FFD400]'
                  : liveStatus === 'listening' && !muted && !paused
                    ? 'border-[#E6392E]'
                    : 'border-transparent'
              }`}
            >
              <VoiceArt
                name={activeVoice.name}
                gender={activeVoice.gender}
                seed={activeVoice.waveformSeed}
                active={liveStatus === 'speaking' || liveStatus === 'listening'}
                size="lg"
              />
            </div>
          </div>

          <h2 className="font-display text-2xl font-extrabold text-[#111111] dark:text-[#F4F3EE] mt-4">
            {activeVoice.name}
          </h2>
          <p className="text-xs text-[#5E5B54] dark:text-[#9F9D95] mt-1">
            {activeVoice.tone} · {pace} pace
          </p>

          <div
            className={`mt-4 text-sm font-bold ${
              liveStatus === 'speaking'
                ? 'text-[#A67C00] dark:text-[#FFD400]'
                : liveStatus === 'listening'
                  ? 'text-[#C92A22] dark:text-[#E6392E]'
                  : 'text-[#5E5B54] dark:text-[#A9A79F]'
            }`}
          >
            {statusText}
          </div>

          {connMode === 'live' ? (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {liveStatus === 'idle' || liveStatus === 'error' ? (
                <button
                  type="button"
                  onClick={startLiveSession}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-bold rounded-xl bg-[#FFD400] text-[#080808] hover:bg-[#E5BF00]"
                >
                  <Mic className="w-4 h-4" />
                  <span>Connect Live Mic</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    className={`inline-flex items-center gap-2 px-5 py-3 text-sm font-bold rounded-xl border transition-colors ${
                      muted
                        ? 'bg-[#E6392E] border-[#E6392E] text-white'
                        : 'border-[#D4CFC2] dark:border-[#303030] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400]'
                    }`}
                  >
                    {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    <span>{muted ? 'Unmute mic' : 'Mute mic'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      liveRunIdRef.current += 1;
                      flushDrafts();
                      cleanupLive();
                      setLiveStatus('idle');
                    }}
                    className="px-4 py-3 text-xs font-semibold rounded-xl border border-[#D4CFC2] dark:border-[#303030] text-[#5E5B54] dark:text-[#A9A79F] hover:text-[#111111] dark:hover:text-[#F4F3EE]"
                  >
                    Stop mic
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="mt-6 space-y-3">
              {turns.length === 0 && (
                <button
                  type="button"
                  onClick={() => void sendTurnMessage('')}
                  disabled={isSendingTurn}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-bold rounded-xl bg-[#FFD400] text-[#080808] hover:bg-[#E5BF00] disabled:opacity-60"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>{isSendingTurn ? 'Opening...' : `Let ${activeVoice.name} start`}</span>
                </button>
              )}
              <button
                type="button"
                onClick={toggleDictation}
                disabled={isSendingTurn}
                className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold rounded-xl transition-colors ${
                  dictating
                    ? 'bg-[#E6392E] text-white'
                    : 'bg-[#111111] dark:bg-[#202020] text-white dark:text-[#FFD400] hover:bg-[#FFD400] hover:text-[#080808]'
                }`}
              >
                <Mic className="w-4 h-4" />
                <span>{dictating ? 'Listening... tap to stop' : 'Tap to speak your turn'}</span>
              </button>
            </div>
          )}

          {/* Extra Helper Toggle */}
          <div className="mt-6 pt-5 border-t border-[#E7E3D8] dark:border-[#202020] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowHints((s) => !s)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5E5B54] dark:text-[#FFD400] hover:underline"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>{showHints ? 'Hide lines' : 'Stuck? Get a line'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                liveRunIdRef.current += 1;
                cleanupLive();
                stopTurnSpeechAndRequests();
                onExit();
              }}
              className="text-xs font-semibold text-[#5E5B54] dark:text-[#9F9D95] hover:text-[#111111] dark:hover:text-[#F4F3EE]"
            >
              Leave without saving
            </button>
          </div>
        </section>

        {/* Transcript + Input Column */}
        <section className="lg:col-span-7 border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] flex flex-col min-h-[460px] max-h-[640px]">
          <div className="px-6 py-4 border-b border-[#E7E3D8] dark:border-[#202020] flex items-center justify-between">
            <span className="font-display font-bold text-base text-[#111111] dark:text-[#F4F3EE]">
              Live transcript
            </span>
            <span className="text-[11px] text-[#5E5B54] dark:text-[#8E8C85]">
              Red underline = filler word
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {turns.length === 0 && !draftUserLive && !draftCoachLive && (
              <div className="py-12 text-center text-sm text-[#66635B] dark:text-[#9F9D95] max-w-sm mx-auto leading-relaxed">
                {connMode === 'live'
                  ? `Tap "Connect Live Mic" to start speaking with ${activeVoice.name} in real time. Every word shows up here so you can spot filler habits.`
                  : `Tap "Let ${activeVoice.name} start" or type your opening thought below. ${activeVoice.name} will answer out loud.`}
              </div>
            )}

            {turns.map((turn) => (
              <div
                key={turn.id}
                className={turn.speaker === 'user' ? 'text-right' : 'text-left'}
              >
                <div className="text-[11px] font-semibold text-[#66635B] dark:text-[#8E8C85] mb-1 flex items-center gap-2">
                  <span className={turn.speaker === 'user' ? 'ml-auto' : ''}>
                    {turn.speaker === 'user' ? 'You' : activeVoice.name}
                    {turn.isQuestion ? ' · Counter-question' : ''}
                  </span>
                  {turn.speaker === 'coach' && (
                    <button
                      type="button"
                      onClick={() => void playCoachWav(turn.text, { allowInLiveMode: true })}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#A67C00] dark:text-[#FFD400] hover:underline"
                      title={`Hear ${activeVoice.name} say this again`}
                      aria-label={`Play ${activeVoice.name} audio`}
                    >
                      <Volume2 className="w-3 h-3" />
                      <span>Play</span>
                    </button>
                  )}
                </div>
                <div
                  className={`inline-block max-w-[88%] px-4 py-3 rounded-2xl text-sm leading-relaxed text-left ${
                    turn.speaker === 'user'
                      ? 'bg-[#FFD400] text-[#080808] font-medium'
                      : 'bg-[#F0EDE5] dark:bg-[#1B1B1B] text-[#111111] dark:text-[#ECEAE3]'
                  }`}
                >
                  {turn.speaker === 'user' ? renderWithFillers(turn.text) : turn.text}
                </div>
              </div>
            ))}

            {draftUserLive && (
              <div className="text-right opacity-80">
                <div className="text-[11px] font-semibold text-[#66635B] dark:text-[#8E8C85] mb-1">
                  You (speaking...)
                </div>
                <div className="inline-block max-w-[88%] px-4 py-3 rounded-2xl text-sm bg-[#FFD400]/80 text-[#080808] text-left">
                  {renderWithFillers(draftUserLive)}
                </div>
              </div>
            )}

            {draftCoachLive && (
              <div className="text-left opacity-90">
                <div className="text-[11px] font-semibold text-[#66635B] dark:text-[#8E8C85] mb-1">
                  {activeVoice.name} (speaking...)
                </div>
                <div className="inline-block max-w-[88%] px-4 py-3 rounded-2xl text-sm bg-[#F0EDE5] dark:bg-[#1B1B1B] text-[#111111] dark:text-[#ECEAE3]">
                  {draftCoachLive}
                </div>
              </div>
            )}
            <div ref={transcriptEndRef} />
          </div>

          {/* Bottom Type Fallback Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (connMode === 'live' && wsRef.current?.readyState === WebSocket.OPEN) {
                const msg = typedText.trim();
                if (!msg) return;
                flushDrafts();
                appendTurn('user', msg);
                wsRef.current.send(JSON.stringify({ type: 'text', text: msg }));
                setTypedText('');
              } else {
                void sendTurnMessage();
              }
            }}
            className="p-4 border-t border-[#E7E3D8] dark:border-[#202020] flex items-center gap-2.5"
          >
            <input
              type="text"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              maxLength={800}
              placeholder="Or type a sentence or counter-question..."
              className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-[#D4CFC2] dark:border-[#2E2E2E] bg-[#F6F4EE] dark:bg-[#0B0B0B] text-[#111111] dark:text-[#F4F3EE] placeholder:text-[#78756C]"
            />
            <button
              type="submit"
              disabled={isSendingTurn || !typedText.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-xl bg-[#FFD400] text-[#080808] hover:bg-[#E5BF00] disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
          </form>
        </section>
      </div>

      {/* Stuck Hints + Podcast Counter-Questions Panel */}
      {(showHints || (mode === 'podcast' && brief && brief.counterQuestions.length > 0)) && (
        <section className="mt-6 border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE]">
              {mode === 'podcast' && brief ? 'Your counter-questions & rescue lines' : 'Rescue lines when you freeze'}
            </h3>
            {showHints && (
              <button
                type="button"
                onClick={() => setShowHints(false)}
                className="p-1 text-[#66635B] hover:text-[#111111] dark:hover:text-[#F4F3EE]"
                aria-label="Close hints"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {mode === 'podcast' && brief && brief.counterQuestions.length > 0 ? (
              <div className="md:col-span-3 mb-2">
                <div className="text-xs font-bold text-[#C92A22] dark:text-[#FFD400] mb-2">
                  From your reading brief — click any to send as a counter-question
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {brief.counterQuestions.map((q, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setTypedText(q)}
                      className="text-left p-3 rounded-xl border border-[#DEDAD0] dark:border-[#2A2A2A] text-xs text-[#22211E] dark:text-[#DDDAD2] hover:border-[#FFD400] transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {showHints &&
              (mode === 'interview' ? INTERVIEW_RESCUE_CARDS : STUCK_HINT_CARDS).map((card) => (
                <div key={card.label}>
                  <div className="text-xs font-bold text-[#C92A22] dark:text-[#FFD400] mb-2">
                    {card.label}
                  </div>
                  <div className="space-y-2">
                    {card.lines.map((line) => (
                      <button
                        key={line}
                        type="button"
                        onClick={() => setTypedText(line)}
                        className="w-full text-left text-xs p-2.5 rounded-lg border border-[#E7E3D8] dark:border-[#262626] text-[#3F3D38] dark:text-[#C8C6BE] hover:border-[#FFD400] transition-colors"
                      >
                        &ldquo;{line}&rdquo;
                      </button>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </section>
      )}
    </div>
  );
}
