import { useState } from 'react';
import { Mic, ArrowRight } from 'lucide-react';
import { INTERVIEW_PRESETS } from '../lib/constants';
import { VoiceArt } from './VoiceArt';
import type {
  InterviewConfig,
  InterviewDifficulty,
  InterviewSkillLevel,
  VoiceOption,
} from '../types';

interface InterviewViewProps {
  activeVoice: VoiceOption;
  onChangeVoice: () => void;
  onStartInterview: (config: InterviewConfig) => void;
}

const SKILL_LEVELS: { id: InterviewSkillLevel; label: string; desc: string }[] = [
  { id: 'beginner', label: 'Just starting', desc: 'I know the basics and simple ideas' },
  { id: 'intermediate', label: 'Some experience', desc: 'I have practiced or built a few things' },
  { id: 'strong', label: 'Very confident', desc: 'I can explain trade-offs and real work' },
];

const DIFFICULTIES: { id: InterviewDifficulty; label: string; desc: string }[] = [
  { id: 'easy', label: 'Easy', desc: 'Warm pace, clear foundational questions' },
  { id: 'medium', label: 'Medium', desc: 'Real hiring bar with follow-up probing' },
  { id: 'hard', label: 'Hard', desc: 'Sharp counter-questions and pushback' },
];

const DURATIONS: Array<15 | 20 | 30> = [15, 20, 30];

export function InterviewView({
  activeVoice,
  onChangeVoice,
  onStartInterview,
}: InterviewViewProps) {
  const [topic, setTopic] = useState(INTERVIEW_PRESETS[0].role);
  const [skills, setSkills] = useState(INTERVIEW_PRESETS[0].skills);
  const [skillLevel, setSkillLevel] = useState<InterviewSkillLevel>('intermediate');
  const [skillNote, setSkillNote] = useState('');
  const [difficulty, setDifficulty] = useState<InterviewDifficulty>('medium');
  const [durationMinutes, setDurationMinutes] = useState<15 | 20 | 30>(20);
  const [errorMsg, setErrorMsg] = useState('');

  const handleApplyPreset = (role: string, presetSkills: string) => {
    setTopic(role);
    setSkills(presetSkills);
    setErrorMsg('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTopic = topic.trim();
    if (!cleanTopic || !/[a-zA-Z0-9]{2,}/.test(cleanTopic)) {
      setErrorMsg('Please enter a readable interview role or topic first.');
      return;
    }
    setErrorMsg('');
    onStartInterview({
      topic: topic.trim().slice(0, 140),
      skills: skills.trim().slice(0, 380) || 'General communication and problem solving',
      skillLevel,
      skillNote: skillNote.trim().slice(0, 260),
      difficulty,
      durationMinutes,
    });
  };

  return (
    <div className="max-w-[1200px] mx-auto px-5 md:px-8 py-10 pb-20">
      <div className="pb-8 border-b border-[#DEDAD0] dark:border-[#242424]">
        <p className="text-xs font-semibold text-[#C92A22] dark:text-[#E6392E] mb-2">
          Mock interview · Counter-questions · Final rating
        </p>
        <h1 className="font-display text-4xl md:text-5xl font-extrabold tracking-tight text-[#111111] dark:text-[#F4F3EE]">
          Practice the real interview
        </h1>
        <p className="mt-3 text-base text-[#4F4D47] dark:text-[#B5B3AB] max-w-[60ch]">
          Tell {activeVoice.name} the topic, what you know, how hard to push, and how long to run.
          You will get one question at a time, follow-up pushback, and an honest rating at the end.
        </p>
      </div>

      {/* Quick Role Presets */}
      <section className="mt-8">
        <div className="flex items-baseline justify-between gap-2 mb-3">
          <h2 className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE]">
            Quick role presets
          </h2>
          <span className="text-xs text-[#5E5B54] dark:text-[#9F9D95]">
            Tap one to auto-fill, or type your own below
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {INTERVIEW_PRESETS.map((preset) => {
            const active = topic.trim().toLowerCase() === preset.role.toLowerCase();
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPreset(preset.role, preset.skills)}
                className={`card-smooth btn-smooth text-left p-4 rounded-xl border ${
                  active
                    ? 'bg-white dark:bg-[#18160B] border-[#FFD400]'
                    : 'bg-white dark:bg-[#111111] border-[#DEDAD0] dark:border-[#242424] hover:border-[#FFD400]'
                }`}
              >
                <div className="font-display font-bold text-base text-[#111111] dark:text-[#F4F3EE]">
                  {preset.role}
                </div>
                <p className="text-xs text-[#5E5B54] dark:text-[#9F9D95] mt-1 leading-relaxed">
                  {preset.hint}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Setup Form */}
      <form onSubmit={handleSubmit} className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-7 border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6 md:p-8">
          {/* Topic / Role */}
          <div>
            <label
              htmlFor="interview-topic"
              className="block font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-2"
            >
              1. Interview topic or role
            </label>
            <input
              id="interview-topic"
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              maxLength={140}
              placeholder="Example: Junior Frontend Developer, Sales Executive, MBA Admission"
              className="w-full px-4 py-3 text-sm rounded-xl border border-[#D4CFC2] dark:border-[#2E2E2E] bg-[#F6F4EE] dark:bg-[#0B0B0B] text-[#111111] dark:text-[#F4F3EE] placeholder:text-[#78756C]"
            />
          </div>

          {/* Skills */}
          <div>
            <label
              htmlFor="interview-skills"
              className="block font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-2"
            >
              2. Skills you know
            </label>
            <textarea
              id="interview-skills"
              rows={2}
              value={skills}
              onChange={(e) => setSkills(e.target.value)}
              maxLength={380}
              placeholder="Example: JavaScript, React, SQL, Excel, customer communication..."
              className="w-full px-4 py-3 text-sm rounded-xl border border-[#D4CFC2] dark:border-[#2E2E2E] bg-[#F6F4EE] dark:bg-[#0B0B0B] text-[#111111] dark:text-[#F4F3EE] placeholder:text-[#78756C] resize-none"
            />
          </div>

          {/* How much you know */}
          <div>
            <div className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-3">
              3. How well do you know these skills?
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {SKILL_LEVELS.map((lvl) => {
                const active = skillLevel === lvl.id;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => setSkillLevel(lvl.id)}
                    className={`text-left p-4 rounded-xl border transition-colors ${
                      active
                        ? 'bg-[#FFD400] border-[#FFD400] text-[#080808]'
                        : 'bg-[#F6F4EE] dark:bg-[#171717] border-[#D8D4C8] dark:border-[#2A2A2A] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400]'
                    }`}
                  >
                    <div className="font-display font-bold text-sm">{lvl.label}</div>
                    <div
                      className={`text-xs mt-1 ${
                        active ? 'text-[#222222]' : 'text-[#5E5B54] dark:text-[#9F9D95]'
                      }`}
                    >
                      {lvl.desc}
                    </div>
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={skillNote}
              onChange={(e) => setSkillNote(e.target.value)}
              maxLength={240}
              placeholder="Optional note: e.g. I built 2 small projects, still weak on system design"
              className="mt-3 w-full px-4 py-2.5 text-sm rounded-xl border border-[#D4CFC2] dark:border-[#2E2E2E] bg-[#F6F4EE] dark:bg-[#0B0B0B] text-[#111111] dark:text-[#F4F3EE] placeholder:text-[#78756C]"
            />
          </div>

          {/* Difficulty */}
          <div>
            <div className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-3">
              4. Difficulty level
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {DIFFICULTIES.map((diff) => {
                const active = difficulty === diff.id;
                return (
                  <button
                    key={diff.id}
                    type="button"
                    onClick={() => setDifficulty(diff.id)}
                    className={`text-left p-4 rounded-xl border transition-colors ${
                      active
                        ? diff.id === 'hard'
                          ? 'bg-[#E6392E] border-[#E6392E] text-white'
                          : 'bg-[#111111] dark:bg-[#1E1C10] border-[#FFD400] text-[#F4F3EE]'
                        : 'bg-[#F6F4EE] dark:bg-[#171717] border-[#D8D4C8] dark:border-[#2A2A2A] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400]'
                    }`}
                  >
                    <div className="font-display font-bold text-sm">{diff.label}</div>
                    <div
                      className={`text-xs mt-1 ${
                        active
                          ? diff.id === 'hard'
                            ? 'text-white/90'
                            : 'text-[#C8C6BE]'
                          : 'text-[#5E5B54] dark:text-[#9F9D95]'
                      }`}
                    >
                      {diff.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Duration */}
          <div>
            <div className="font-display text-lg font-bold text-[#111111] dark:text-[#F4F3EE] mb-3">
              5. Interview duration
            </div>
            <div className="grid grid-cols-3 gap-3">
              {DURATIONS.map((mins) => {
                const active = durationMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setDurationMinutes(mins)}
                    className={`py-4 px-3 rounded-xl border text-center transition-colors ${
                      active
                        ? 'bg-[#FFD400] border-[#FFD400] text-[#080808]'
                        : 'bg-[#F6F4EE] dark:bg-[#171717] border-[#D8D4C8] dark:border-[#2A2A2A] text-[#111111] dark:text-[#F4F3EE] hover:border-[#FFD400]'
                    }`}
                  >
                    <div className="font-display text-2xl font-extrabold tabular-nums">
                      {mins}
                    </div>
                    <div className="text-xs font-semibold">minutes</div>
                  </button>
                );
              })}
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs font-medium text-[#C92A22] dark:text-[#FF8A80]">{errorMsg}</p>
          )}
        </div>

        {/* Summary & Start Sidebar */}
        <aside className="lg:col-span-4 border border-[#DEDAD0] dark:border-[#242424] rounded-2xl bg-white dark:bg-[#111111] p-6 space-y-6 lg:sticky lg:top-24">
          <div className="flex items-center justify-between gap-3 pb-5 border-b border-[#E7E3D8] dark:border-[#202020]">
            <div className="flex items-center gap-3">
              <VoiceArt
                name={activeVoice.name}
                gender={activeVoice.gender}
                seed={activeVoice.waveformSeed}
                active
                size="sm"
              />
              <div>
                <div className="text-[11px] text-[#5E5B54] dark:text-[#9F9D95]">Your interviewer</div>
                <div className="font-display font-bold text-base text-[#111111] dark:text-[#F4F3EE]">
                  {activeVoice.name}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onChangeVoice}
              className="text-xs font-semibold underline underline-offset-4 text-[#5E5B54] dark:text-[#FFD400]"
            >
              Change
            </button>
          </div>

          <div className="space-y-3 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-[#5E5B54] dark:text-[#9F9D95]">Role</span>
              <span className="font-semibold text-[#111111] dark:text-[#F4F3EE] text-right truncate max-w-[180px]">
                {topic || '—'}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-[#5E5B54] dark:text-[#9F9D95]">Difficulty</span>
              <span className="font-semibold capitalize text-[#111111] dark:text-[#F4F3EE]">
                {difficulty}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-[#5E5B54] dark:text-[#9F9D95]">Your level</span>
              <span className="font-semibold capitalize text-[#111111] dark:text-[#F4F3EE]">
                {skillLevel === 'beginner'
                  ? 'Just starting'
                  : skillLevel === 'strong'
                    ? 'Very confident'
                    : 'Some experience'}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-[#5E5B54] dark:text-[#9F9D95]">Duration</span>
              <span className="font-mono font-bold tabular-nums text-[#111111] dark:text-[#FFD400]">
                {durationMinutes}:00
              </span>
            </div>
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 px-6 py-4 text-sm font-bold rounded-xl bg-[#FFD400] text-[#080808] hover:bg-[#E5BF00] transition-colors"
          >
            <Mic className="w-4 h-4" />
            <span>Start {durationMinutes}-Min Interview</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <p className="text-xs text-[#66635B] dark:text-[#8E8C85] leading-relaxed">
            You can finish early any time to get your verdict, skill-depth score, answer structure
            rating, and speaking fluency report.
          </p>
        </aside>
      </form>
    </div>
  );
}
