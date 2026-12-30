import type { LevelInfo, VoiceOption } from '../types';

export const SESSION_DURATION_SECONDS = 30 * 60;

export const FILLER_WORDS = [
  'um',
  'uh',
  'erm',
  'hmm',
  'like',
  'actually',
  'basically',
  'literally',
  'you know',
  'i mean',
  'sort of',
  'kind of',
];

export const VOICE_OPTIONS: VoiceOption[] = [
  // 5 Female Voices
  {
    id: 'Kore',
    name: 'Maya',
    gender: 'female',
    accent: 'Neutral US',
    tone: 'Grounded & real',
    description: 'Honest, no-sugarcoating friend who calls stressful days what they are.',
    sampleLine: 'Honestly, cramming never worked for me either. What part is stressing you out most?',
    waveformSeed: 1,
  },
  {
    id: 'Aoede',
    name: 'Nora',
    gender: 'female',
    accent: 'Warm US',
    tone: 'Observant & candid',
    description: 'Quietly real listener — empathetic without sounding scripted or cheesy.',
    sampleLine: 'That sounds exhausting. Did you actually get any sleep, or are you running on tea?',
    waveformSeed: 2,
  },
  {
    id: 'Zephyr',
    name: 'Claire',
    gender: 'female',
    accent: 'Crisp US',
    tone: 'Witty & direct',
    description: 'Sharp, quick-witted voice that cuts through fluff and likes real stories.',
    sampleLine: 'Hold on, back up. Tell me the real version — not the polite interview version.',
    waveformSeed: 3,
  },
  {
    id: 'Leda',
    name: 'Priya',
    gender: 'female',
    accent: 'Balanced US',
    tone: 'Dry & observant',
    description: 'Calm voice with light dry humor who notices the details you gloss over.',
    sampleLine: 'Fair enough. I probably would have put that off until Sunday night too.',
    waveformSeed: 4,
  },
  {
    id: 'Sulafat',
    name: 'Hannah',
    gender: 'female',
    accent: 'Grounded US',
    tone: 'Deep & skeptical',
    description: 'Late-night radio tone who is comfortable disagreeing with you calmly.',
    sampleLine: 'I see why you think that, though I am not totally sold. Convince me.',
    waveformSeed: 5,
  },
  // 5 Male Voices
  {
    id: 'Charon',
    name: 'Daniel',
    gender: 'male',
    accent: 'Warm US',
    tone: 'Blunt & steady',
    description: 'Older-friend baritone who gives plain real talk instead of fake hype.',
    sampleLine: 'Alright, be honest with yourself — did you actually prepare or did you wing it?',
    waveformSeed: 6,
  },
  {
    id: 'Puck',
    name: 'Sam',
    gender: 'male',
    accent: 'Neutral US',
    tone: 'Casual friend',
    description: 'Easy everyday cadence like calling a close friend right after work.',
    sampleLine: 'Oof, yeah exams are brutal. How many more papers do you have left?',
    waveformSeed: 7,
  },
  {
    id: 'Fenrir',
    name: 'Marcus',
    gender: 'male',
    accent: 'Clear US',
    tone: 'Direct & pragmatic',
    description: 'No-nonsense tone built for hard interviews and crisp real-world answers.',
    sampleLine: 'Skip the buzzwords. Walk me through what actually went wrong and how you fixed it.',
    waveformSeed: 8,
  },
  {
    id: 'Orus',
    name: 'Arjun',
    gender: 'male',
    accent: 'Clean US',
    tone: 'Curious & skeptical',
    description: 'Down-to-earth speaker who pushes back gently with real counter-views.',
    sampleLine: 'Wait, really? I always thought the opposite — what made you change your mind?',
    waveformSeed: 9,
  },
  {
    id: 'Enceladus',
    name: 'Leo',
    gender: 'male',
    accent: 'Gentle US',
    tone: 'Laid-back & real',
    description: 'Unrushed evening voice that lets rough days sit without forced pep talks.',
    sampleLine: 'Sounds like a rough week, man. No need to put a positive spin on it.',
    waveformSeed: 10,
  },
];

export const LEVELS: LevelInfo[] = [
  { level: 1, title: 'First Words', minXp: 0, nextXp: 250, perk: 'Start daily 30-min talks' },
  { level: 2, title: 'Quiet Starter', minXp: 250, nextXp: 600, perk: 'Unlock steady pacing drills' },
  { level: 3, title: 'Everyday Speaker', minXp: 600, nextXp: 1100, perk: 'Build effortless small talk' },
  { level: 4, title: 'Steady Talker', minXp: 1100, nextXp: 1800, perk: 'Fewer fillers under pressure' },
  { level: 5, title: 'Clear Voice', minXp: 1800, nextXp: 2700, perk: 'Lead two-way podcast turns' },
  { level: 6, title: 'Sharp Thinker', minXp: 2700, nextXp: 3800, perk: 'Counter-question with ease' },
  { level: 7, title: 'Podcast Regular', minXp: 3800, nextXp: 5200, perk: 'Natural 30-minute flow' },
  { level: 8, title: 'Fluent Host', minXp: 5200, nextXp: null, perk: 'Calm command of any room' },
];

export interface PodcastTopicSeed {
  id: string;
  category: string;
  topic: string;
  hook: string;
}

export const PODCAST_TOPICS: PodcastTopicSeed[] = [
  {
    id: 'quiet-mornings',
    category: 'Daily Life',
    topic: 'Why checking your phone in the first 30 minutes ruins your day',
    hook: 'Talk about habits, attention, and how you actually want your mornings to feel.',
  },
  {
    id: 'four-day-week',
    category: 'Work & Money',
    topic: 'Should every company move to a four-day work week?',
    hook: 'Weigh rest against output, and debate who really wins from shorter weeks.',
  },
  {
    id: 'rent-or-buy',
    category: 'Work & Money',
    topic: 'Is buying a house still worth it for young adults today?',
    hook: 'Compare freedom, stability, debt, and what home really means.',
  },
  {
    id: 'city-vs-town',
    category: 'Travel & Culture',
    topic: 'Big city ambition versus small town peace',
    hook: 'Share where you feel most alive and defend your pick under pushback.',
  },
  {
    id: 'loneliness-modern',
    category: 'Health & Mind',
    topic: 'Why making real friends feels harder after school',
    hook: 'Explore trust, busy schedules, and how adults rebuild genuine circles.',
  },
  {
    id: 'smart-phones-kids',
    category: 'Tech & Society',
    topic: 'Should teenagers be banned from social apps until eighteen?',
    hook: 'Practice balancing safety, fairness, and real-world teenage life.',
  },
  {
    id: 'ai-jobs',
    category: 'Tech & Society',
    topic: 'Which human skills stay valuable when machines get faster?',
    hook: 'Break down empathy, taste, trust, and clear spoken judgment.',
  },
  {
    id: 'solo-travel',
    category: 'Travel & Culture',
    topic: 'What one solo trip teaches you that comfort never will',
    hook: 'Trade stories about getting lost, asking strangers for help, and courage.',
  },
];

export const DAILY_TALK_STARTERS = [
  'Tell me about one small thing that annoyed you this week and why.',
  'Walk me through your ideal Sunday from waking up to going to sleep.',
  'Explain your job or studies as if I am twelve years old.',
  'Talk about a decision you kept delaying until you finally made it.',
  'Describe a movie, book, or video you could recommend to anyone.',
  'What is one habit you want to drop before next month starts?',
];

export const WARMUP_DRILLS = [
  {
    title: 'Slow breath opener',
    prompt: 'Speak three full sentences about what is sitting on your desk right now. Pause one full second between sentences instead of saying "um".',
    seconds: 45,
  },
  {
    title: 'Crisp endings drill',
    prompt: 'Say aloud: "First, I checked the time. Then, I finished the draft. Next, I sent it calmly." Hit every final T and D sound clearly.',
    seconds: 30,
  },
  {
    title: 'Counter-question flex',
    prompt: 'Imagine someone says "Working from home makes people lazy." Reply politely, then end with one sharp question back to them.',
    seconds: 45,
  },
];

export const INTERVIEW_PRESETS = [
  {
    id: 'frontend',
    role: 'Frontend Developer',
    skills: 'HTML, CSS, JavaScript, React, API integration',
    hint: 'Expect questions on state, performance, and real UI debugging.',
  },
  {
    id: 'backend',
    role: 'Backend / Software Engineer',
    skills: 'Node.js, Python, SQL databases, REST APIs, debugging',
    hint: 'Expect trade-off questions on speed, errors, and clean architecture.',
  },
  {
    id: 'data',
    role: 'Data Analyst',
    skills: 'Excel, SQL, dashboards, basic statistics, storytelling',
    hint: 'Expect questions about turning messy numbers into clear decisions.',
  },
  {
    id: 'sales-marketing',
    role: 'Marketing & Sales Associate',
    skills: 'Communication, campaign ideas, customer research, objection handling',
    hint: 'Expect scenario questions and polite pushback like a real client.',
  },
  {
    id: 'support-ops',
    role: 'Customer Support & Operations',
    skills: 'Problem solving, handling upset customers, time management, writing',
    hint: 'Expect real-world situations testing calm tone and clarity.',
  },
  {
    id: 'college-visa',
    role: 'University / General HR Interview',
    skills: 'Self-introduction, strengths, past projects, future goals',
    hint: 'Great for speaking calmly about your story and answering "why".',
  },
];

export const READING_LENGTHS: Array<{
  words: 300 | 500 | 1000;
  label: string;
  timeLabel: string;
  desc: string;
}> = [
  { words: 300, label: '300 words', timeLabel: '~2 min read', desc: 'Quick daily pronunciation check' },
  { words: 500, label: '500 words', timeLabel: '~3.5 min read', desc: 'Balanced flow and clarity test' },
  { words: 1000, label: '1,000 words', timeLabel: '~7 min read', desc: 'Full stamina and pacing check' },
];

export const READING_DIFFICULTIES: Array<{
  id: 'everyday' | 'storytelling' | 'challenging';
  label: string;
  desc: string;
}> = [
  { id: 'everyday', label: 'Everyday', desc: 'Natural clear words and clean rhythm' },
  { id: 'storytelling', label: 'Storytelling', desc: 'Scene detail, pauses, and expression' },
  { id: 'challenging', label: 'Challenging', desc: 'Tricky consonant clusters and long words' },
];

export const READING_TOPICS: Array<{ id: string; category: string; topic: string; hook: string }> = [
  {
    id: 'rain-commute',
    category: 'Daily Life',
    topic: 'A rainy morning walk through a busy neighborhood',
    hook: 'Natural rhythm, clear endings, and simple sensory words.',
  },
  {
    id: 'sleep-science',
    category: 'Health & Mind',
    topic: 'How deep sleep quietly resets memory and mood',
    hook: 'Steady breathing through longer sentences and clear syllables.',
  },
  {
    id: 'street-food',
    category: 'Culture',
    topic: 'Why small street food stalls carry a city’s real history',
    hook: 'Warm pacing, lists, and natural sentence stress.',
  },
  {
    id: 'ocean-currents',
    category: 'Science',
    topic: 'The hidden ocean currents that shape weather across continents',
    hook: 'Great for crisp consonants and multi-syllable words.',
  },
  {
    id: 'craft-habits',
    category: 'Work & Focus',
    topic: 'Why slow, careful practice beats rushing every morning',
    hook: 'Practice pausing cleanly on commas and periods.',
  },
  {
    id: 'night-train',
    category: 'Travel',
    topic: 'Crossing a quiet countryside on an overnight train',
    hook: 'Storytelling tone, dialogue pauses, and smooth transitions.',
  },
];

export const INTERVIEW_RESCUE_CARDS = [
  {
    label: 'Take a pause',
    lines: [
      'That is a fair question. Give me a second to organize my answer.',
      'Let me break my answer into two short parts.',
      'Good question. I will start with the short version first.',
    ],
  },
  {
    label: 'Ask for clarity',
    lines: [
      'Just to make sure I answer right, do you mean a small team or large scale?',
      'Could you give me a quick example of what you are looking for there?',
      'Would you like me to focus on the tool I used or the decision behind it?',
    ],
  },
  {
    label: 'Be honest when unsure',
    lines: [
      'I have not worked with that directly yet, though here is how I would approach learning it.',
      'I know the basics of that concept, not the deep edge cases yet.',
      'If I faced that problem on day one, the first thing I would check is...',
    ],
  },
];

export const STUCK_HINT_CARDS = [
  {
    label: 'Buy 5 seconds',
    lines: [
      'Let me think about that for a second.',
      'Good question. If I put it simply...',
      'Here is the first thing that comes to mind.',
    ],
  },
  {
    label: 'Ask back',
    lines: [
      'What makes you ask it that way?',
      'Wait, do you actually agree with that?',
      'How would you handle that in real life?',
    ],
  },
  {
    label: 'Say it simpler',
    lines: [
      'In short, I think the main problem is...',
      'To be honest, I see both sides here.',
      'Let me give you a quick example from my week.',
    ],
  },
];

export function getLevelForXp(xp: number): LevelInfo {
  let current = LEVELS[0];
  for (const lvl of LEVELS) {
    if (xp >= lvl.minXp) current = lvl;
  }
  return current;
}

export function getTodayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getTodayKey(d);
}

export function detectFillers(text: string): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const filler of FILLER_WORDS) {
    const escaped = filler.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
    const matches = lower.match(regex);
    if (matches) {
      for (let i = 0; i < matches.length; i += 1) {
        found.push(filler);
      }
    }
  }
  return found;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function formatClock(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
