import React, { useEffect, useMemo, useState } from 'react';
import { Button, Input, Select, Tag, Tooltip, message, Empty, Spin, Progress } from 'antd';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  PenTool,
  Sparkles,
  RefreshCw,
  Volume2,
  CheckCircle2,
  Languages,
  BookOpen,
  Trash2,
  Check,
  ArrowRight,
  GitCompare,
  Target,
  Lightbulb,
} from 'lucide-react';
import {
  db,
  logWritingMistakes,
  toggleMistakeResolved,
  deleteWritingMistake,
  updateWordReview,
  type Word,
  type WritingMistake,
} from '../lib/db';
import {
  evaluateSentencePracticeWithAI,
  generateWritingDrillPromptWithAI,
  type SentencePracticeEvaluation,
  type WritingDrillPrompt,
} from '../lib/translator';
import { computeWordDiff } from '../lib/wordDiff';
import { playAudio } from '../lib/audio';
import { useSettings } from '../lib/settings';

type StudioTab = 'srs_builder' | 'vi_to_en' | 'mistakes';

const SCENARIOS = [
  { value: 'Work Email', label: 'Email công sở' },
  { value: 'Slack / Team Chat', label: 'Slack / Chat nhóm' },
  { value: 'Technical Documentation / PR', label: 'Tài liệu kỹ thuật / PR' },
  { value: 'Daily Conversation', label: 'Giao tiếp hàng ngày' },
];

const CATEGORY_LABELS: Record<string, string> = {
  grammar: 'Ngữ pháp',
  vocabulary: 'Từ vựng',
  collocation: 'Collocation',
  preposition: 'Giới từ',
  tone: 'Văn phong',
  spelling: 'Chính tả',
};

export const SentenceStudioPage: React.FC = () => {
  const settings = useSettings();
  const isVi = (settings.language || 'vi') === 'vi';

  const [activeTab, setActiveTab] = useState<StudioTab>('srs_builder');
  const [scenario, setScenario] = useState<string>('Work Email');
  const [selectedWordIds, setSelectedWordIds] = useState<string[]>([]);
  const [userSentence, setUserSentence] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<SentencePracticeEvaluation | null>(null);
  const [srsMarked, setSrsMarked] = useState(false);

  // VI -> EN drill state
  const [drillLevel, setDrillLevel] = useState<'B1' | 'B2' | 'C1'>('B2');
  const [drillPrompt, setDrillPrompt] = useState<WritingDrillPrompt | null>(null);
  const [drillLoading, setDrillLoading] = useState(false);
  const [customViPrompt, setCustomViPrompt] = useState('');
  const [targetedMistakes, setTargetedMistakes] = useState<WritingMistake[]>([]);

  // Mistake notebook filters
  const [mistakeFilter, setMistakeFilter] = useState<'active' | 'resolved' | 'all'>('active');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const allWords = useLiveQuery(() => db.words.toArray()) || [];
  const allMistakes = useLiveQuery(() => db.writing_mistakes.toArray()) || [];

  const sortedMistakes = useMemo(() => {
    return [...allMistakes]
      .filter((m) => {
        if (mistakeFilter === 'active' && m.resolved) return false;
        if (mistakeFilter === 'resolved' && !m.resolved) return false;
        if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if ((b.count || 1) !== (a.count || 1)) return (b.count || 1) - (a.count || 1);
        return new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime();
      });
  }, [allMistakes, mistakeFilter, categoryFilter]);

  const activeMistakeCount = useMemo(
    () => allMistakes.filter((m) => !m.resolved).length,
    [allMistakes]
  );

  // Pick initial due/learning words for SRS Sentence Builder
  const pickRandomWords = (wordsPool: Word[], count = 2) => {
    if (wordsPool.length === 0) return [];
    const now = Date.now();
    const due = wordsPool.filter(
      (w) => w.status !== 'mastered' && w.next_review && new Date(w.next_review).getTime() <= now
    );
    const source = due.length >= count ? due : wordsPool.filter((w) => w.status !== 'mastered');
    const pool = source.length > 0 ? [...source] : [...wordsPool];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, Math.min(count, pool.length)).map((w) => w.id);
  };

  useEffect(() => {
    if (allWords.length > 0 && selectedWordIds.length === 0) {
      setSelectedWordIds(pickRandomWords(allWords, 2));
    }
  }, [allWords.length]);

  const selectedWords = useMemo(
    () => allWords.filter((w) => selectedWordIds.includes(w.id)),
    [allWords, selectedWordIds]
  );

  const handleShuffleWords = () => {
    setSelectedWordIds(pickRandomWords(allWords, 2));
    setUserSentence('');
    setEvaluation(null);
    setSrsMarked(false);
  };

  const handleGenerateDrill = async (mistakesOverride?: WritingMistake[]) => {
    setDrillLoading(true);
    setEvaluation(null);
    setUserSentence('');
    try {
      const focusMistakes = mistakesOverride ?? targetedMistakes;
      const drill = await generateWritingDrillPromptWithAI({
        scenario,
        level: drillLevel,
        targetWords: selectedWords.slice(0, 2).map((w) => w.word),
        mistakes: focusMistakes.map((m) => ({
          original: m.original,
          replacement: m.replacement,
          reason: m.reason,
        })),
      });
      setDrillPrompt(drill);
      setCustomViPrompt('');
    } catch (err: any) {
      message.error(err?.message || 'Không thể tạo đề luyện viết.');
    } finally {
      setDrillLoading(false);
    }
  };

  const handleEvaluate = async () => {
    if (!userSentence.trim()) {
      message.warning(isVi ? 'Hãy nhập câu tiếng Anh của bạn trước.' : 'Please write your English sentence first.');
      return;
    }

    setEvaluating(true);
    setEvaluation(null);
    setSrsMarked(false);
    try {
      const viPrompt = activeTab === 'vi_to_en'
        ? (customViPrompt.trim() || drillPrompt?.vietnamesePrompt || undefined)
        : undefined;
      const res = await evaluateSentencePracticeWithAI({
        userSentence: userSentence.trim(),
        targetWords: activeTab === 'srs_builder' ? selectedWords.map((w) => w.word) : undefined,
        scenario,
        vietnamesePrompt: viPrompt,
      });
      setEvaluation(res);

      if (res.corrections.length > 0) {
        await logWritingMistakes(
          res.corrections.map((c) => ({
            original: c.original,
            replacement: c.replacement,
            reason: c.reason,
            category: c.category,
            source: 'sentence_studio',
            exampleSentence: res.correctedSentence,
          }))
        );
      }
    } catch (err: any) {
      message.error(err?.message || 'Không thể chấm câu.');
    } finally {
      setEvaluating(false);
    }
  };

  const handleMarkSrsReviewed = async () => {
    if (selectedWords.length === 0) return;
    const score = evaluation && evaluation.score >= 8 ? 'good' : 'hard';
    for (const w of selectedWords) {
      await updateWordReview(w.id, score);
    }
    setSrsMarked(true);
    message.success(
      isVi
        ? `Đã cập nhật lịch ôn SRS cho ${selectedWords.length} từ vựng.`
        : `Updated SRS progress for ${selectedWords.length} words.`
    );
  };

  const handlePracticeMistake = (mistake: WritingMistake) => {
    setTargetedMistakes([mistake]);
    setActiveTab('vi_to_en');
    void handleGenerateDrill([mistake]);
  };

  const diffTokens = useMemo(() => {
    if (!evaluation) return [];
    return computeWordDiff(userSentence.trim(), evaluation.correctedSentence);
  }, [evaluation, userSentence]);

  return (
    <div style={{ maxWidth: 1080, width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Editorial Studio Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em', color: 'var(--text-primary)' }}>
            {isVi ? 'Sentence Studio' : 'Sentence Studio'}
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text-secondary)' }}>
            {isVi
              ? 'Luyện viết câu chủ động từ từ vựng SRS, dịch tình huống công việc và sửa các lỗi bạn hay mắc.'
              : 'Practice active sentence writing with your SRS vocabulary, real-world drills, and personal mistake notebook.'}
          </p>
        </div>

        {/* Clean 3-Mode Segmented Control */}
        <div
          style={{
            display: 'inline-flex',
            gap: 4,
            padding: 4,
            borderRadius: 10,
            background: 'var(--surface-subtle)',
            border: '1px solid var(--surface-border)',
          }}
        >
          {[
            { id: 'srs_builder' as const, icon: <PenTool size={14} />, label: isVi ? 'Đặt câu từ vựng' : 'SRS Builder' },
            { id: 'vi_to_en' as const, icon: <Languages size={14} />, label: isVi ? 'Dịch Việt → Anh' : 'VI → EN Drills' },
            {
              id: 'mistakes' as const,
              icon: <BookOpen size={14} />,
              label: isVi ? `Sổ lỗi sai (${activeMistakeCount})` : `Mistakes (${activeMistakeCount})`,
            },
          ].map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setEvaluation(null);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 12px',
                  borderRadius: 7,
                  border: selected ? '1px solid var(--surface-border)' : '1px solid transparent',
                  background: selected ? 'var(--surface-card)' : 'transparent',
                  color: selected ? 'var(--primary)' : 'var(--text-secondary)',
                  fontSize: 12.5,
                  fontWeight: selected ? 600 : 500,
                  cursor: 'pointer',
                  boxShadow: selected ? 'var(--shadow-xs)' : 'none',
                }}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode 1 & Mode 2: Active Writing Workspace */}
      {(activeTab === 'srs_builder' || activeTab === 'vi_to_en') && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.35fr) minmax(300px, 1fr)', gap: 20, alignItems: 'start' }}>
          {/* Left Column: Composer */}
          <div className="studio-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Scenario & Controls */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Target size={15} color="var(--primary)" />
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                  {isVi ? 'Ngữ cảnh:' : 'Scenario:'}
                </span>
                <Select
                  size="small"
                  value={scenario}
                  onChange={setScenario}
                  options={SCENARIOS}
                  style={{ width: 185 }}
                />
              </div>

              {activeTab === 'srs_builder' ? (
                <Button size="small" icon={<RefreshCw size={13} />} onClick={handleShuffleWords}>
                  {isVi ? 'Đổi từ mới' : 'Shuffle words'}
                </Button>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Select
                    size="small"
                    value={drillLevel}
                    onChange={(v) => setDrillLevel(v)}
                    options={[
                      { value: 'B1', label: 'B1' },
                      { value: 'B2', label: 'B2' },
                      { value: 'C1', label: 'C1' },
                    ]}
                    style={{ width: 68 }}
                  />
                  <Button
                    size="small"
                    type="primary"
                    loading={drillLoading}
                    icon={<Sparkles size={13} />}
                    onClick={() => handleGenerateDrill()}
                  >
                    {isVi ? 'Tạo đề mới' : 'New prompt'}
                  </Button>
                </div>
              )}
            </div>

            {/* Target Words (Mode 1) */}
            {activeTab === 'srs_builder' && (
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--surface-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                    {isVi ? 'Từ vựng mục tiêu (hãy dùng ít nhất 1 từ trong câu của bạn):' : 'Target vocabulary:'}
                  </span>
                  <Select
                    mode="multiple"
                    size="small"
                    placeholder={isVi ? 'Chọn từ thủ công...' : 'Pick words...'}
                    value={selectedWordIds}
                    onChange={(ids) => {
                      setSelectedWordIds(ids.slice(0, 3));
                      setSrsMarked(false);
                    }}
                    options={allWords.map((w) => ({ value: w.id, label: `${w.word} — ${w.meaning}` }))}
                    style={{ minWidth: 200, maxWidth: 280 }}
                    maxTagCount={1}
                    showSearch
                    optionFilterProp="label"
                  />
                </div>

                {selectedWords.length > 0 ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {selectedWords.map((w) => (
                      <div
                        key={w.id}
                        style={{
                          padding: '8px 12px',
                          borderRadius: 10,
                          background: 'var(--surface-card)',
                          border: '1px solid var(--surface-border)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <div>
                          <div className="studio-serif" style={{ fontSize: 15, fontWeight: 700, color: 'var(--primary)' }}>
                            {w.word}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{w.meaning}</div>
                        </div>
                        <Tooltip title={isVi ? 'Nghe phát âm' : 'Listen'}>
                          <button
                            type="button"
                            onClick={() => playAudio(w.word)}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: 'var(--text-muted)',
                              cursor: 'pointer',
                              padding: 4,
                              display: 'flex',
                            }}
                          >
                            <Volume2 size={14} />
                          </button>
                        </Tooltip>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    {isVi
                      ? 'Chưa có từ vựng nào trong sổ. Bạn vẫn có thể tự viết bất kỳ câu tiếng Anh nào để AI chấm điểm!'
                      : 'No saved words yet. Write any English sentence to receive native feedback!'}
                  </div>
                )}
              </div>
            )}

            {/* Vietnamese Prompt (Mode 2) */}
            {activeTab === 'vi_to_en' && (
              <div
                style={{
                  padding: 16,
                  borderRadius: 12,
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--surface-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                {targetedMistakes.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <Tag color="blue" style={{ margin: 0 }}>
                      Đang luyện sửa lỗi: "{targetedMistakes[0].original}" → "{targetedMistakes[0].replacement}"
                    </Tag>
                    <Button size="small" type="text" onClick={() => setTargetedMistakes([])}>
                      Bỏ ghim
                    </Button>
                  </div>
                )}

                {drillLoading ? (
                  <div style={{ padding: '16px 0', textAlign: 'center' }}>
                    <Spin size="small" /> <span style={{ marginLeft: 8, fontSize: 12.5, color: 'var(--text-secondary)' }}>Đang tạo câu tình huống...</span>
                  </div>
                ) : drillPrompt ? (
                  <>
                    <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.55 }}>
                      “{drillPrompt.vietnamesePrompt}”
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 12, color: 'var(--text-secondary)' }}>
                      <span><strong>Gợi ý mở đầu:</strong> {drillPrompt.hint}</span>
                      <span>· {drillPrompt.focusNote}</span>
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    Bấm <strong>Tạo đề mới</strong> để AI sinh tình huống thực tế, hoặc tự nhập câu tiếng Việt của bạn bên dưới:
                  </div>
                )}

                <Input
                  size="small"
                  value={customViPrompt}
                  onChange={(e) => setCustomViPrompt(e.target.value)}
                  placeholder="Hoặc tự nhập câu tiếng Việt bạn muốn tập diễn đạt sang tiếng Anh..."
                />
              </div>
            )}

            {/* Writing Textarea (Editorial Serif) */}
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
                {isVi ? 'Câu tiếng Anh của bạn' : 'Your English sentence'}
              </label>
              <Input.TextArea
                rows={4}
                value={userSentence}
                onChange={(e) => setUserSentence(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void handleEvaluate();
                  }
                }}
                placeholder={
                  activeTab === 'srs_builder'
                    ? 'Write a natural sentence using the target words above...'
                    : 'Write your English translation here...'
                }
                className="studio-serif"
                style={{ fontSize: 16, lineHeight: 1.65, padding: 14 }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  ⌘/Ctrl + Enter để chấm nhanh
                </span>
                <Button
                  type="primary"
                  size="middle"
                  loading={evaluating}
                  icon={<Sparkles size={14} />}
                  onClick={handleEvaluate}
                >
                  {isVi ? 'Chấm điểm & Sửa câu' : 'Evaluate sentence'}
                </Button>
              </div>
            </div>
          </div>

          {/* Right Column: Evaluation & Diff Feedback */}
          <div className="studio-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {evaluating ? (
              <div style={{ padding: '48px 16px', textAlign: 'center' }}>
                <Spin />
                <div style={{ marginTop: 12, fontSize: 13, color: 'var(--text-secondary)' }}>
                  {isVi ? 'AI đang phân tích ngữ pháp & độ tự nhiên...' : 'Analyzing grammar and naturalness...'}
                </div>
              </div>
            ) : evaluation ? (
              <>
                {/* Score Banner */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>
                      {isVi ? 'Độ tự nhiên & chính xác' : 'Naturalness score'}
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
                      {evaluation.score.toFixed(1)} / 10{' '}
                      <span style={{ fontSize: 13, fontWeight: 600, color: evaluation.score >= 8 ? 'var(--accent-emerald)' : 'var(--accent-orange)' }}>
                        · {evaluation.naturalnessLabel}
                      </span>
                    </div>
                  </div>
                  <Progress
                    type="circle"
                    percent={Math.round(evaluation.score * 10)}
                    size={54}
                    strokeColor={evaluation.score >= 8 ? '#059669' : '#1E5BD6'}
                    format={() => `${evaluation.score}`}
                  />
                </div>

                {/* Inline Word Diff */}
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--surface-border)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <GitCompare size={13} color="var(--primary)" />
                      {isVi ? 'So sánh từng từ với bản chuẩn' : 'Word-level diff'}
                    </span>
                    <button
                      type="button"
                      onClick={() => playAudio(evaluation.correctedSentence)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--primary)',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 11.5,
                        fontWeight: 600,
                      }}
                    >
                      <Volume2 size={13} />
                      Nghe
                    </button>
                  </div>
                  <div className="studio-serif" style={{ fontSize: 15, lineHeight: 1.65, color: 'var(--text-primary)' }}>
                    {diffTokens.map((tok, i) => {
                      if (tok.type === 'delete') return <span key={i} className="studio-diff-del">{tok.text}</span>;
                      if (tok.type === 'insert') return <span key={i} className="studio-diff-ins">{tok.text}</span>;
                      return <span key={i}>{tok.text}</span>;
                    })}
                  </div>
                </div>

                {/* Feedback */}
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  <Lightbulb size={15} color="var(--accent-orange)" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{evaluation.feedback}</span>
                </div>

                {/* Corrections */}
                {evaluation.corrections.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
                      {isVi ? 'Chi tiết lỗi đã tự động lưu vào Sổ lỗi sai:' : 'Corrections logged:'}
                    </div>
                    {evaluation.corrections.map((c, idx) => (
                      <div
                        key={idx}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: 'var(--surface-subtle)',
                          border: '1px solid var(--surface-border)',
                          fontSize: 12,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 3 }}>
                          <span className="studio-diff-del">{c.original}</span>
                          <ArrowRight size={11} color="var(--text-muted)" />
                          <span className="studio-diff-ins">{c.replacement}</span>
                        </div>
                        <div style={{ color: 'var(--text-secondary)', fontSize: 11.5 }}>{c.reason}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Native Alternatives */}
                {evaluation.nativeAlternatives.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
                      {isVi ? 'Cách diễn đạt bản xứ hơn:' : 'Native alternatives:'}
                    </div>
                    {evaluation.nativeAlternatives.map((alt, idx) => (
                      <div
                        key={idx}
                        style={{
                          padding: '9px 12px',
                          borderRadius: 8,
                          border: '1px solid var(--surface-border)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <span className="studio-serif" style={{ fontSize: 13.5, color: 'var(--text-primary)' }}>{alt}</span>
                        <button
                          type="button"
                          onClick={() => playAudio(alt)}
                          style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}
                        >
                          <Volume2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* SRS Completion CTA */}
                {activeTab === 'srs_builder' && selectedWords.length > 0 && (
                  <Button
                    type={srsMarked ? 'default' : 'primary'}
                    disabled={srsMarked}
                    icon={<CheckCircle2 size={15} />}
                    onClick={handleMarkSrsReviewed}
                    block
                  >
                    {srsMarked
                      ? (isVi ? 'Đã cập nhật tiến độ SRS' : 'SRS progress updated')
                      : (isVi ? `Hoàn tất ôn SRS (${selectedWords.map((w) => w.word).join(', ')})` : 'Mark SRS words reviewed')}
                  </Button>
                )}
              </>
            ) : (
              <div style={{ padding: '44px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
                <PenTool size={28} style={{ opacity: 0.35, marginBottom: 10 }} />
                <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {isVi ? 'Sẵn sàng nhận xét câu viết của bạn' : 'Ready to review your sentence'}
                </div>
                <div style={{ fontSize: 12, marginTop: 4 }}>
                  {isVi
                    ? 'Viết câu ở khung bên trái, AI sẽ chỉ rõ diff từng từ, gợi ý cách nói bản xứ và lưu lỗi hay gặp.'
                    : 'Write a sentence on the left to get word-level diff, native alternatives, and automatic mistake tracking.'}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mode 3: Personal Mistake Notebook */}
      {activeTab === 'mistakes' && (
        <div className="studio-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                {isVi ? 'Sổ lỗi sai cá nhân' : 'Personal Mistake Notebook'}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                {isVi
                  ? 'Tự động gom các lỗi bạn hay gặp từ AI Writing Copilot và Sentence Studio, xếp theo tần suất lặp lại.'
                  : 'Automatically collected from AI Writing Copilot and Sentence Studio, sorted by frequency.'}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Select
                size="small"
                value={mistakeFilter}
                onChange={setMistakeFilter}
                style={{ width: 135 }}
                options={[
                  { value: 'active', label: isVi ? 'Đang cần sửa' : 'Active' },
                  { value: 'resolved', label: isVi ? 'Đã khắc phục' : 'Resolved' },
                  { value: 'all', label: isVi ? 'Tất cả' : 'All' },
                ]}
              />
              <Select
                size="small"
                value={categoryFilter}
                onChange={setCategoryFilter}
                style={{ width: 140 }}
                options={[
                  { value: 'all', label: isVi ? 'Mọi nhóm lỗi' : 'All categories' },
                  ...Object.entries(CATEGORY_LABELS).map(([k, v]) => ({ value: k, label: v })),
                ]}
              />
            </div>
          </div>

          {sortedMistakes.length === 0 ? (
            <Empty
              description={
                isVi
                  ? 'Chưa có lỗi nào được ghi nhận. Khi bạn dùng AI Writing Copilot trên web hoặc luyện viết ở đây, lỗi sẽ tự động được gom lại.'
                  : 'No writing mistakes logged yet.'
              }
            />
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 12 }}>
              {sortedMistakes.map((m) => (
                <div
                  key={m.id}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    border: '1px solid var(--surface-border)',
                    background: m.resolved ? 'var(--surface-subtle)' : 'var(--surface-card)',
                    opacity: m.resolved ? 0.72 : 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Tag style={{ margin: 0, fontSize: 11 }}>{CATEGORY_LABELS[m.category] || m.category}</Tag>
                      {m.count > 1 && (
                        <Tag color="volcano" style={{ margin: 0, fontSize: 11 }}>
                          Lặp {m.count} lần
                        </Tag>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Tooltip title={m.resolved ? 'Mở lại' : 'Đánh dấu đã khắc phục'}>
                        <Button
                          size="small"
                          type="text"
                          icon={<Check size={13} color={m.resolved ? 'var(--accent-emerald)' : 'var(--text-muted)'} />}
                          onClick={() => void toggleMistakeResolved(m.id)}
                        />
                      </Tooltip>
                      <Tooltip title="Xóa">
                        <Button
                          size="small"
                          type="text"
                          danger
                          icon={<Trash2 size={13} />}
                          onClick={() => void deleteWritingMistake(m.id)}
                        />
                      </Tooltip>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 13 }}>
                    <span className="studio-diff-del">{m.original}</span>
                    <ArrowRight size={12} color="var(--text-muted)" />
                    <span className="studio-diff-ins">{m.replacement}</span>
                  </div>

                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>{m.reason}</div>

                  {m.exampleSentence && (
                    <div className="studio-serif" style={{ fontSize: 12.5, color: 'var(--text-muted)', fontStyle: 'italic' }}>
                      “{m.exampleSentence}”
                    </div>
                  )}

                  {!m.resolved && (
                    <div style={{ marginTop: 'auto', paddingTop: 6 }}>
                      <Button
                        size="small"
                        type="default"
                        icon={<PenTool size={12} />}
                        onClick={() => handlePracticeMistake(m)}
                      >
                        Luyện sửa lỗi này
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
