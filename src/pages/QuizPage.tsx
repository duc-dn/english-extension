import React, { useCallback, useEffect, useState, useRef } from 'react';
import { Card, Typography, Button, notification, Progress, Space, Switch, Select, Tag, Input } from 'antd';
import { db, type Word, incrementWrongCount } from '../lib/db';
import { 
  CheckCircle, 
  XCircle, 
  RefreshCw, 
  Volume2, 
  Award, 
  Flame, 
  Timer, 
  Filter, 
  PenTool, 
  FileQuestion, 
  Sparkles,
  Link2,
  Headphones,
  Shuffle,
  Gamepad2,
  Lightbulb,
  ArrowLeft
} from 'lucide-react';
import { playAudio } from '../lib/audio';
import { useSettings } from '../lib/settings';
import { translate } from '../lib/localization';
import { evaluateWritingSentence, type WritingEvaluation } from '../lib/translator';
import {
  calculateGameXP,
  filterWordsForGame,
  getHintPrefix,
  getMinWordsRequired,
  shuffleItems,
  type QuizMode,
  type WordPoolFilter,
} from '../lib/wordGames';
import { MatchingGameBoard } from '../components/MatchingGameBoard';
import { ScrambleGameCard } from '../components/ScrambleGameCard';

const { Title, Text } = Typography;

export type { QuizMode };

interface QuizState {
  word: Word;
  options: string[];
  answered: boolean;
  selectedOption: string | null;
  // For Fill in the blank
  maskedSentence?: string;
  typedAnswer?: string;
  isCorrect?: boolean;
  // For AI writing
  aiWritingInput?: string;
  aiEvaluation?: WritingEvaluation | null;
}

function shuffle<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function createMaskedSentence(word: string, sentence?: string): string {
  if (!sentence) return `[ _______ ] : (Hãy gõ từ tương ứng)`;
  const regex = new RegExp(`\\b${word}\\b`, 'gi');
  if (regex.test(sentence)) {
    return sentence.replace(regex, '_______');
  }
  return `"${sentence}" -> [ _______ ]`;
}

export const QuizPage: React.FC = () => {
  const [roundWords, setRoundWords] = useState<Word[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [missedInSession, setMissedInSession] = useState<Word[]>([]);
  const [isRoundOver, setIsRoundOver] = useState(false);
  const [quiz, setQuiz] = useState<QuizState | null>(null);
  const [loading, setLoading] = useState(true);

  // Quiz mode: multiple_choice | fill_in_blank | ai_writing
  const [quizMode, setQuizMode] = useState<QuizMode>('multiple_choice');
  const [typedInput, setTypedInput] = useState('');
  const [isEvaluating, setIsEvaluating] = useState(false);

  // Gamification & timer
  const [timeLeft, setTimeLeft] = useState(15);
  const [timerActive, setTimerActive] = useState(true);
  const [comboStreak, setComboStreak] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [shake, setShake] = useState(false);
  const [hintRevealCount, setHintRevealCount] = useState(0);

  // Tag & pool filter states
  const [allTags, setAllTags] = useState<string[]>([]);
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [wordPool, setWordPool] = useState<WordPoolFilter>('all');
  const [isStarted, setIsStarted] = useState(false);
  const [tagWordCount, setTagWordCount] = useState(0);

  const settings = useSettings();
  const currentLang = settings.language || 'vi';

  const isDark = settings.theme === 'dark' || (
    settings.theme === 'system' && 
    typeof window !== 'undefined' && 
    window.matchMedia && 
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  const hasTimedOutRef = useRef(false);

  // Fetch all tags
  useEffect(() => {
    const fetchTags = async () => {
      try {
        const words = await db.words.toArray();
        const tags = new Set<string>();
        words.forEach(w => (w.tags || []).forEach(t => tags.add(t)));
        setAllTags(Array.from(tags).sort());
      } catch (err) {
        console.error(currentLang === 'vi' ? "Lỗi khi tải tags:" : "Error loading tags:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchTags();
  }, [currentLang]);

  // Update available word count for the selected tag & pool
  useEffect(() => {
    const updateCount = async () => {
      const allWords = await db.words.toArray();
      const filtered = filterWordsForGame(allWords, selectedTag, wordPool);
      setTagWordCount(filtered.length);
    };
    updateCount();
  }, [selectedTag, wordPool]);

  const generateQuizForWord = useCallback((correctWord: Word, allWords: Word[]) => {
    // Pick 3 random wrong meanings
    const wrongOptions: string[] = [];
    const candidates = shuffle(allWords);
    
    for (const cand of candidates) {
      if (cand.id !== correctWord.id && cand.meaning !== correctWord.meaning) {
        if (!wrongOptions.includes(cand.meaning)) {
          wrongOptions.push(cand.meaning);
        }
      }
      if (wrongOptions.length === 3) break;
    }

    // Shuffle options
    const options = shuffle([correctWord.meaning, ...wrongOptions]);
    const masked = createMaskedSentence(correctWord.word, correctWord.contextSentence || correctWord.example);

    setQuiz({
      word: correctWord,
      options,
      answered: false,
      selectedOption: null,
      maskedSentence: masked,
      typedAnswer: '',
      aiWritingInput: '',
      aiEvaluation: null
    });
    setTypedInput('');
    setHintRevealCount(0);
    setTimeLeft(15);
  }, []);

  const startNewRound = async (customPool?: Word[]) => {
    setLoading(true);
    let allWords = await db.words.toArray();

    if (!customPool || customPool.length === 0) {
      allWords = filterWordsForGame(allWords, selectedTag, wordPool);
    }
    
    const minRequired = getMinWordsRequired(quizMode);
    if (allWords.length < minRequired) {
      setQuiz(null);
      setLoading(false);
      return;
    }

    const roundLimit = quizMode === 'matching' ? 6 : 10;
    const pool = customPool && customPool.length > 0
      ? shuffleItems(customPool)
      : shuffleItems(allWords).slice(0, Math.min(roundLimit, allWords.length));

    setRoundWords(pool);
    setQuestionIndex(0);
    setCorrectCount(0);
    setMissedInSession([]);
    setIsRoundOver(false);
    setComboStreak(0);
    setMaxCombo(0);
    hasTimedOutRef.current = false;
    
    const fullDbWords = await db.words.toArray();
    generateQuizForWord(pool[0], fullDbWords);
    setLoading(false);
  };

  const handleTimeOut = useCallback(() => {
    if (hasTimedOutRef.current) return;
    hasTimedOutRef.current = true;

    if (!quiz || quiz.answered) return;

    incrementWrongCount(quiz.word.id);
    setMissedInSession(prev => [...prev, quiz.word]);
    setComboStreak(0);
    setShake(true);
    setTimeout(() => setShake(false), 400);

    notification.warning({
      message: translate('timeOutMessage', currentLang),
      description: translate('timeOutDesc', currentLang),
      placement: 'topRight',
      duration: 1.5
    });

    setQuiz({
      ...quiz,
      answered: true,
      selectedOption: ''
    });
  }, [quiz, currentLang]);

  // Timer countdown hook (only for multiple choice)
  useEffect(() => {
    if (!quiz || quiz.answered || !timerActive || isRoundOver || quizMode !== 'multiple_choice') return;

    let remaining = 15;
    const interval = setInterval(() => {
      remaining -= 1;
      setTimeLeft(remaining);
      if (remaining === 0) {
        clearInterval(interval);
        handleTimeOut();
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [quiz, timerActive, isRoundOver, quizMode, handleTimeOut]);

  // Handle multiple choice answer
  const handleAnswer = useCallback((option: string) => {
    if (!quiz || quiz.answered || hasTimedOutRef.current) return;
    hasTimedOutRef.current = true;

    const isCorrect = option === quiz.word.meaning;
    
    if (isCorrect) {
      notification.success({
        message: translate('correctAlert', currentLang),
        description: currentLang === 'vi' ? 'Tuyệt vời! 🎉' : 'Awesome! 🎉',
        placement: 'topRight',
        duration: 1.5
      });
      setCorrectCount(prev => prev + 1);
      setComboStreak(prev => {
        const next = prev + 1;
        setMaxCombo(m => Math.max(m, next));
        return next;
      });
    } else {
      incrementWrongCount(quiz.word.id);
      notification.warning({
        message: translate('wrongAlert', currentLang),
        description: currentLang === 'vi' ? 'Gần đúng rồi! 💪' : 'Keep trying! 💪',
        placement: 'topRight',
        duration: 1.5
      });
      setMissedInSession(prev => [...prev, quiz.word]);
      setComboStreak(0);
      setShake(true);
      setTimeout(() => setShake(false), 400);
    }

    setQuiz({ ...quiz, answered: true, selectedOption: option });
  }, [quiz, currentLang]);

  // Handle Fill-in-the-blank submit
  const handleFillBlankSubmit = () => {
    if (!quiz || quiz.answered) return;
    const cleanTyped = typedInput.trim().toLowerCase();
    const cleanTarget = quiz.word.word.trim().toLowerCase();

    const isCorrect = cleanTyped === cleanTarget;

    if (isCorrect) {
      notification.success({
        message: currentLang === 'vi' ? 'Chính xác 100%! 🎯' : '100% Correct! 🎯',
        description: currentLang === 'vi' ? 'Bạn đã điền đúng chính tả từ vựng!' : 'You spelled the word correctly!',
        placement: 'topRight',
        duration: 1.5
      });
      setCorrectCount(prev => prev + 1);
      setComboStreak(prev => {
        const next = prev + 1;
        setMaxCombo(m => Math.max(m, next));
        return next;
      });
    } else {
      incrementWrongCount(quiz.word.id);
      notification.warning({
        message: currentLang === 'vi' ? 'Chưa đúng chính tả!' : 'Incorrect spelling!',
        description: `${currentLang === 'vi' ? 'Đáp án đúng là:' : 'Correct answer is:'} "${quiz.word.word}"`,
        placement: 'topRight',
        duration: 2.0
      });
      setMissedInSession(prev => [...prev, quiz.word]);
      setComboStreak(0);
      setShake(true);
      setTimeout(() => setShake(false), 400);
    }

    setQuiz({
      ...quiz,
      answered: true,
      typedAnswer: typedInput,
      isCorrect
    });
  };

  // Handle Scramble & Listen-Spell submit
  const handleSpellingGameSubmit = (attempt: string) => {
    if (!quiz || quiz.answered) return;
    const cleanTyped = attempt.trim().toLowerCase();
    const cleanTarget = quiz.word.word.trim().toLowerCase();
    const isCorrect = cleanTyped === cleanTarget;

    if (isCorrect) {
      setCorrectCount(prev => prev + 1);
      setComboStreak(prev => {
        const next = prev + 1;
        setMaxCombo(m => Math.max(m, next));
        return next;
      });
    } else {
      incrementWrongCount(quiz.word.id);
      setMissedInSession(prev => prev.some(w => w.id === quiz.word.id) ? prev : [...prev, quiz.word]);
      setComboStreak(0);
      setShake(true);
      setTimeout(() => setShake(false), 400);
    }

    setQuiz({
      ...quiz,
      answered: true,
      typedAnswer: attempt,
      isCorrect,
    });
  };

  const handleMatchResult = useCallback((word: Word, isCorrect: boolean) => {
    if (isCorrect) {
      setCorrectCount(prev => prev + 1);
      setComboStreak(prev => {
        const next = prev + 1;
        setMaxCombo(m => Math.max(m, next));
        return next;
      });
    } else {
      incrementWrongCount(word.id);
      setMissedInSession(prev => prev.some(w => w.id === word.id) ? prev : [...prev, word]);
      setComboStreak(0);
      setShake(true);
      setTimeout(() => setShake(false), 400);
    }
  }, []);

  // Auto-play audio when entering Listen & Spell question
  useEffect(() => {
    if (isStarted && !isRoundOver && quizMode === 'listening_spell' && quiz && !quiz.answered) {
      playAudio(quiz.word.word);
    }
  }, [isStarted, isRoundOver, quizMode, quiz]);

  // Handle AI Writing submit
  const handleAIWritingSubmit = async () => {
    if (!quiz || !typedInput.trim()) return;
    setIsEvaluating(true);
    try {
      const evalResult = await evaluateWritingSentence(quiz.word.word, typedInput.trim());
      setQuiz({
        ...quiz,
        answered: true,
        aiWritingInput: typedInput.trim(),
        aiEvaluation: evalResult
      });
      if (evalResult.score >= 70) {
        setCorrectCount(prev => prev + 1);
        setComboStreak(prev => prev + 1);
      } else {
        setMissedInSession(prev => [...prev, quiz.word]);
      }
    } catch {
      notification.error({
        message: currentLang === 'vi' ? 'Lỗi chấm điểm AI' : 'AI Evaluation Error'
      });
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleNext = useCallback(async () => {
    const nextIndex = questionIndex + 1;
    if (nextIndex < roundWords.length) {
      setQuestionIndex(nextIndex);
      hasTimedOutRef.current = false;
      const allWords = await db.words.toArray();
      generateQuizForWord(roundWords[nextIndex], allWords);
    } else {
      setIsRoundOver(true);
    }
  }, [questionIndex, roundWords, generateQuizForWord]);

  // Keyboard shortcut listener for Quiz
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') {
        if (e.key === 'Enter' && !e.shiftKey) {
          if (quizMode === 'fill_in_blank' && quiz && !quiz.answered) {
            e.preventDefault();
            handleFillBlankSubmit();
          }
        }
        return;
      }

      if (isRoundOver || !quiz) return;

      if (!quiz.answered && quizMode === 'multiple_choice') {
        if (e.key === '1') handleAnswer(quiz.options[0]);
        else if (e.key === '2') handleAnswer(quiz.options[1]);
        else if (e.key === '3') handleAnswer(quiz.options[2]);
        else if (e.key === '4') handleAnswer(quiz.options[3]);
      } else if (quiz.answered) {
        if (e.key === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleNext();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [quiz, isRoundOver, quizMode, typedInput, handleAnswer, handleNext]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
        <Text>{translate('loadingData', currentLang)}</Text>
      </div>
    );
  }

  if (!isStarted) {
    const minWordsNeeded = getMinWordsRequired(quizMode);
    const hasEnoughWords = tagWordCount >= minWordsNeeded;

    const gameCards: {
      mode: QuizMode;
      title: string;
      desc: string;
      badge: string;
      color: string;
      icon: React.ReactNode;
    }[] = [
      {
        mode: 'matching',
        title: currentLang === 'vi' ? 'Nối từ – Nghĩa' : 'Matching Pairs',
        desc: currentLang === 'vi' ? 'Nối nhanh cặp từ tiếng Anh và nghĩa tiếng Việt.' : 'Pair English words with their meanings fast.',
        badge: 'eJOY Classic',
        color: '#10b981',
        icon: <Link2 size={20} color="#10b981" />,
      },
      {
        mode: 'scramble',
        title: currentLang === 'vi' ? 'Ghép chữ cái' : 'Word Scramble',
        desc: currentLang === 'vi' ? 'Sắp xếp các chữ cái xáo trộn thành từ vựng đúng.' : 'Unscramble shuffled letters into the right word.',
        badge: 'Spelling',
        color: '#f59e0b',
        icon: <Shuffle size={20} color="#f59e0b" />,
      },
      {
        mode: 'listening_spell',
        title: currentLang === 'vi' ? 'Nghe & Viết từ' : 'Listen & Spell',
        desc: currentLang === 'vi' ? 'Nghe phát âm chuẩn và gõ lại đúng chính tả.' : 'Listen to pronunciation and spell the word.',
        badge: 'Audio',
        color: '#1E5BD6',
        icon: <Headphones size={20} color="#1E5BD6" />,
      },
      {
        mode: 'multiple_choice',
        title: currentLang === 'vi' ? 'Trắc nghiệm nhanh' : 'Speed Quiz',
        desc: currentLang === 'vi' ? 'Chọn 1 trong 4 đáp án với đồng hồ đếm ngược.' : 'Pick the right meaning against the timer.',
        badge: '4 Options',
        color: '#4f46e5',
        icon: <FileQuestion size={20} color="#4f46e5" />,
      },
      {
        mode: 'fill_in_blank',
        title: currentLang === 'vi' ? 'Điền vào câu' : 'Fill in Blank',
        desc: currentLang === 'vi' ? 'Điền từ còn thiếu dựa vào câu ví dụ ngữ cảnh.' : 'Type the missing word from example context.',
        badge: 'Context',
        color: '#6366f1',
        icon: <PenTool size={20} color="#6366f1" />,
      },
      {
        mode: 'ai_writing',
        title: currentLang === 'vi' ? 'Đặt câu với AI' : 'AI Writing',
        desc: currentLang === 'vi' ? 'Viết câu với từ vựng và để AI chấm điểm chi tiết.' : 'Write sentences and get instant AI feedback.',
        badge: 'AI ✨',
        color: '#8b5cf6',
        icon: <Sparkles size={20} color="#8b5cf6" />,
      },
    ];

    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100%', animation: 'fadeIn 0.5s', padding: '16px' }}>
        <Card
          className="premium-flashcard"
          style={{ width: '100%', maxWidth: 680, padding: '24px 20px' }}
          bordered={false}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{
                width: 52,
                height: 52,
                borderRadius: 16,
                background: 'linear-gradient(135deg, rgba(79, 70, 229, 0.16), rgba(16, 185, 129, 0.16))',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}>
                <Gamepad2 size={28} color="#4f46e5" />
              </div>
              <div>
                <Title level={3} style={{ fontWeight: 700, color: isDark ? '#f8fafc' : '#1e293b', margin: 0 }}>
                  {currentLang === 'vi' ? 'Trò chơi học từ vựng (Word Games)' : 'Word Games Arcade'}
                </Title>
                <Text style={{ fontSize: 13, color: isDark ? '#cbd5e1' : '#64748b' }}>
                  {currentLang === 'vi'
                    ? 'Chọn mini-game yêu thích để ghi nhớ từ vựng chủ động & tích lũy XP.'
                    : 'Pick a mini-game to actively practice vocabulary and earn XP.'}
                </Text>
              </div>
            </div>

            {/* 6 Game Cards Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
              {gameCards.map((card) => {
                const selected = quizMode === card.mode;
                return (
                  <button
                    key={card.mode}
                    type="button"
                    onClick={() => setQuizMode(card.mode)}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: 14,
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      background: selected
                        ? isDark ? 'rgba(79, 70, 229, 0.2)' : 'rgba(79, 70, 229, 0.08)'
                        : isDark ? 'rgba(255, 255, 255, 0.03)' : '#f8fafc',
                      border: selected
                        ? `1.5px solid ${card.color}`
                        : isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0',
                      boxShadow: selected ? `0 4px 12px ${card.color}25` : 'none',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <div style={{ padding: 6, borderRadius: 10, background: `${card.color}18`, display: 'inline-flex' }}>
                        {card.icon}
                      </div>
                      <Tag style={{ margin: 0, borderRadius: 8, fontSize: 11, fontWeight: 600 }} color={selected ? 'purple' : 'default'}>
                        {card.badge}
                      </Tag>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 14, color: isDark ? '#f8fafc' : '#1e293b', marginBottom: 4 }}>
                      {card.title}
                    </div>
                    <div style={{ fontSize: 12, color: isDark ? '#94a3b8' : '#64748b', lineHeight: 1.4 }}>
                      {card.desc}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Pool & Tag Options Box */}
            <div style={{
              width: '100%',
              background: isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0,0,0,0.02)',
              padding: '14px 16px',
              borderRadius: 16,
              border: isDark ? '1px solid rgba(255, 255, 255, 0.08)' : '1px solid rgba(0,0,0,0.04)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontWeight: 600, color: isDark ? '#cbd5e1' : '#475569', fontSize: 13 }}>
                  {currentLang === 'vi' ? 'Nguồn từ vựng:' : 'Word Pool:'}
                </span>
                <Select
                  value={wordPool}
                  onChange={(val) => setWordPool(val as WordPoolFilter)}
                  style={{ width: 200 }}
                  options={[
                    { value: 'all', label: currentLang === 'vi' ? 'Tất cả từ vựng' : 'All Words' },
                    { value: 'due', label: currentLang === 'vi' ? 'Từ đến hạn ôn (SRS)' : 'Due for Review (SRS)' },
                    { value: 'missed', label: currentLang === 'vi' ? 'Từ hay làm sai' : 'Frequently Missed' },
                  ]}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontWeight: 600, color: isDark ? '#cbd5e1' : '#475569', fontSize: 13 }}>{translate('reviewSelectorLabel', currentLang)}</span>
                <Select
                  value={selectedTag}
                  onChange={setSelectedTag}
                  style={{ width: 200 }}
                  options={[
                    { value: 'all', label: translate('reviewSelectorAll', currentLang) },
                    ...allTags.map(t => ({ value: t, label: `#${t}` }))
                  ]}
                />
              </div>

              {quizMode === 'multiple_choice' && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 600, color: isDark ? '#cbd5e1' : '#475569', fontSize: 13 }}>{translate('quizOptionTimer', currentLang)}</span>
                  <Switch checked={timerActive} onChange={checked => { setTimerActive(checked); if (checked) setTimeLeft(15); }} size="small" />
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 600, color: isDark ? '#cbd5e1' : '#475569', fontSize: 13 }}>{translate('quizOptionWordsAvailable', currentLang)}</span>
                <Tag color={hasEnoughWords ? 'success' : 'error'} style={{ fontSize: 13, borderRadius: 8, padding: '2px 8px', fontWeight: 700, margin: 0 }}>
                  {tagWordCount} {currentLang === 'vi' ? 'từ vựng' : 'words'}
                </Tag>
              </div>
            </div>

            {!hasEnoughWords && (
              <div className="quiz-warning-alert">
                <span className="quiz-warning-text">
                  ⚠️ {currentLang === 'vi' ? `Cần ít nhất ${minWordsNeeded} từ vựng để bắt đầu trò chơi này!` : `Requires at least ${minWordsNeeded} words for this game!`}
                </span>
              </div>
            )}

            <Button
              type="primary"
              disabled={!hasEnoughWords}
              onClick={async () => {
                await startNewRound();
                setIsStarted(true);
              }}
              style={hasEnoughWords ? {
                width: '100%',
                borderRadius: 10,
                fontWeight: 600,
                background: 'linear-gradient(135deg, #4f46e5, #6366f1)',
                border: 'none',
                height: 42,
                fontSize: 15,
                boxShadow: '0 4px 12px rgba(79, 70, 229, 0.25)',
                color: '#ffffff'
              } : {
                width: '100%',
                borderRadius: 10,
                fontWeight: 600,
                height: 42,
                fontSize: 15
              }}
            >
              {translate('btnStartQuiz', currentLang)} 🚀
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const renderContent = () => {
    if (!quiz) {
      return (
        <Card className="premium-flashcard" style={{ width: 600, textAlign: 'center', padding: '40px 24px' }} bordered={false}>
          <Title level={3}>{currentLang === 'vi' ? 'Không có từ vựng phù hợp' : 'No words found'}</Title>
          <Button type="primary" onClick={() => setIsStarted(false)}>
            {translate('btnCancel', currentLang)}
          </Button>
        </Card>
      );
    }

    if (isRoundOver) {
      const accuracy = Math.round((correctCount / Math.max(roundWords.length, 1)) * 100);
      const earnedXP = calculateGameXP(correctCount, roundWords.length, maxCombo);
      return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%', animation: 'fadeIn 0.5s' }}>
          <div style={{ padding: 18, background: 'rgba(79, 70, 229, 0.1)', borderRadius: '50%', marginBottom: 16 }}>
            <Award size={40} color="#4f46e5" />
          </div>
          <Title level={2} style={{ fontWeight: 700, margin: 0, color: isDark ? '#f8fafc' : '#1e293b' }}>
            {translate('quizResultTitle', currentLang)}
          </Title>
          <Text style={{ fontSize: 15, color: isDark ? '#94a3b8' : '#64748b', marginTop: 8, marginBottom: 20 }}>
            {translate('quizResultDesc', currentLang)}
          </Text>

          <Space size="middle" style={{ marginBottom: 20 }}>
            <Tag color="gold" style={{ fontSize: 14, padding: '4px 12px', borderRadius: 12, fontWeight: 700 }}>
              ⚡ +{earnedXP} XP
            </Tag>
            {maxCombo >= 2 && (
              <Tag color="orange" style={{ fontSize: 14, padding: '4px 12px', borderRadius: 12, fontWeight: 700 }}>
                🔥 {maxCombo}x Max Combo
              </Tag>
            )}
          </Space>

          <div style={{ marginBottom: 24, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <Progress 
              type="circle" 
              percent={Math.min(100, accuracy)} 
              strokeColor={{ '0%': '#10b981', '100%': '#3b82f6' }}
              width={120}
            />
            <Text strong style={{ fontSize: 18, marginTop: 16, color: isDark ? '#f8fafc' : '#1e293b' }}>
              {translate('quizScore', currentLang, { score: correctCount, total: roundWords.length })}
            </Text>
          </div>

          {missedInSession.length > 0 && (
            <Card title={<span style={{ color: '#ef4444', fontWeight: 600 }}>{translate('wrongWordsToReview', currentLang)}</span>} bordered={false} className="glass-card" style={{ width: '100%', maxWidth: 500, marginBottom: 24 }}>
              <div style={{ maxHeight: 180, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
                {missedInSession.map(word => (
                  <div key={word.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid #f1f5f9', paddingBottom: 8 }}>
                    <div>
                      <Text strong style={{ color: '#1e293b' }}>{word.word}</Text>
                      {word.phonetic && <Text type="secondary" style={{ fontSize: 11, marginLeft: 8 }}>{word.phonetic}</Text>}
                    </div>
                    <Text style={{ color: '#10b981', fontWeight: 500, maxWidth: '60%', textAlign: 'right', fontSize: 13 }}>{word.meaning}</Text>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Space size="middle">
            {missedInSession.length > 0 && (
              <Button 
                icon={<RefreshCw size={14} />} 
                onClick={() => startNewRound(missedInSession)}
                style={{ borderRadius: 8, fontWeight: 600, borderColor: '#ef4444', color: '#ef4444', height: 34, padding: '0 16px', fontSize: 13 }}
              >
                {translate('btnRetryWrong', currentLang, { count: missedInSession.length })}
              </Button>
            )}
            <Button onClick={() => setIsStarted(false)} style={{ borderRadius: 8, fontWeight: 600, height: 34, padding: '0 16px', fontSize: 13 }}>
              {translate('btnSelectOtherTopic', currentLang)}
            </Button>
            <Button 
              type="primary" 
              onClick={() => startNewRound()}
              style={{ borderRadius: 8, fontWeight: 600, background: '#4f46e5', border: 'none', height: 34, padding: '0 16px', fontSize: 13, boxShadow: '0 2px 6px rgba(79, 70, 229, 0.2)' }}
            >
              {translate('btnRetryTopic', currentLang)}
            </Button>
          </Space>
        </div>
      );
    }

    if (quizMode === 'matching') {
      return (
        <MatchingGameBoard
          words={roundWords}
          isDark={isDark}
          lang={currentLang}
          onMatchResult={handleMatchResult}
          onComplete={() => setIsRoundOver(true)}
        />
      );
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%', animation: 'fadeIn 0.5s' }}>
        {/* Quiz Progress */}
        <div style={{ width: '100%', maxWidth: 600, marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 6 }}>
            <span style={{ color: '#94a3b8', fontSize: 12, fontWeight: 700, letterSpacing: '0.5px' }}>
              {translate('quizQuestion', currentLang, { current: questionIndex + 1, total: roundWords.length })}
            </span>
            <span style={{ color: '#10b981', fontSize: 12, fontWeight: 800 }}>
              {currentLang === 'vi' ? 'ĐIỂM' : 'SCORE'}: {correctCount}
            </span>
          </div>
          <Progress 
            percent={Math.round((questionIndex / roundWords.length) * 100)} 
            strokeColor="#4f46e5"
            showInfo={false}
            style={{ margin: 0 }}
          />
        </div>

        <Card 
          className={`premium-flashcard ${shake ? 'shake-animation' : ''}`} 
          style={{ width: 600, textAlign: 'center', padding: '32px 0', position: 'relative' }} 
          bordered={false}
        >
          {/* Mode 1: Multiple Choice */}
          {quizMode === 'multiple_choice' && (
            <>
              {timerActive && !quiz.answered && (
                <div 
                  className={timeLeft <= 5 ? 'timer-pulse-critical' : ''}
                  style={{ position: 'absolute', top: 20, right: 20, display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 20, background: 'rgba(248, 250, 252, 0.8)', border: '1px solid rgba(0,0,0,0.06)' }}
                >
                  <Timer size={14} color={timeLeft <= 5 ? '#ef4444' : '#64748b'} />
                  <span style={{ fontSize: 13, fontWeight: 800, color: timeLeft <= 5 ? '#ef4444' : '#475569' }}>
                    {timeLeft}s
                  </span>
                </div>
              )}

              <Text type="secondary" style={{ fontSize: 13, fontWeight: 600, color: '#94a3b8', letterSpacing: '0.3px' }}>
                {translate('questionMatchWord', currentLang)}
              </Text>
              
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, margin: '18px 0 8px 0' }}>
                <Title level={1} style={{ fontSize: '2.8rem', margin: 0, color: isDark ? '#f8fafc' : '#1e293b', fontWeight: 600, fontFamily: '"Lora", Georgia, serif' }}>
                  {quiz.word.word}
                </Title>
                <Button 
                  type="text" 
                  shape="circle" 
                  icon={<Volume2 size={20} color="#4f46e5" />} 
                  onClick={() => playAudio(quiz.word.word)} 
                />
              </div>
              
              {quiz.word.phonetic && (
                <Text style={{ fontSize: '1.2rem', color: isDark ? '#cbd5e1' : '#64748b', display: 'block', marginBottom: 12, fontStyle: 'italic' }}>
                  {quiz.word.phonetic}
                </Text>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '0 32px', marginTop: 16 }}>
                {quiz.options.map((option, idx) => {
                  let statusClass = '';
                  let rightIcon = null;

                  if (quiz.answered) {
                    if (option === quiz.word.meaning) {
                      statusClass = 'correct';
                      rightIcon = <CheckCircle size={18} color="#22c55e" />;
                    } else if (option === quiz.selectedOption) {
                      statusClass = 'incorrect';
                      rightIcon = <XCircle size={18} color="#ef4444" />;
                    }
                  }

                  return (
                    <button
                      key={idx}
                      className={`quiz-option-btn ${statusClass}`}
                      onClick={() => handleAnswer(option)}
                      disabled={quiz.answered}
                    >
                      <span className="quiz-option-badge">{idx + 1}</span>
                      <span style={{ flex: 1, fontSize: 15, fontWeight: 600 }}>{option}</span>
                      {rightIcon}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* Mode 2: Fill in the blank */}
          {quizMode === 'fill_in_blank' && (
            <div style={{ padding: '0 32px' }}>
              <div style={{ display: 'inline-flex', padding: 10, borderRadius: '50%', background: 'rgba(99, 102, 241, 0.1)', marginBottom: 12 }}>
                <PenTool size={28} color="#6366f1" />
              </div>
              <Title level={4} style={{ color: isDark ? '#f8fafc' : '#1e293b', marginBottom: 4 }}>
                {currentLang === 'vi' ? 'Điền từ còn thiếu vào câu' : 'Fill in the Missing Word'}
              </Title>
              <Text style={{ fontSize: 13, color: isDark ? '#cbd5e1' : '#64748b' }}>
                {currentLang === 'vi' ? 'Nghĩa tiếng Việt:' : 'Meaning:'} <strong style={{ color: '#8b5cf6' }}>{quiz.word.meaning}</strong>
              </Text>

              <div style={{ 
                margin: '20px 0', 
                padding: '16px 20px', 
                background: isDark ? 'rgba(99, 102, 241, 0.12)' : 'rgba(99, 102, 241, 0.06)', 
                borderRadius: 14, 
                border: isDark ? '1px solid rgba(99, 102, 241, 0.25)' : '1px solid rgba(99, 102, 241, 0.15)',
                fontSize: 16,
                lineHeight: 1.6,
                color: isDark ? '#f8fafc' : '#334155',
                fontStyle: 'italic'
              }}>
                "{quiz.maskedSentence}"
              </div>

              {!quiz.answered ? (
                <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                  <Input 
                    placeholder={currentLang === 'vi' ? 'Gõ từ tiếng Anh vào đây...' : 'Type the English word here...'}
                    value={typedInput}
                    onChange={(e) => setTypedInput(e.target.value)}
                    style={{ borderRadius: 8, fontSize: 14 }}
                    autoFocus
                  />
                  <Button 
                    type="primary" 
                    onClick={handleFillBlankSubmit}
                    disabled={!typedInput.trim()}
                    style={{ borderRadius: 8, background: '#8b5cf6', fontWeight: 600, padding: '0 18px', height: 34, fontSize: 13 }}
                  >
                    {currentLang === 'vi' ? 'Kiểm tra' : 'Check'}
                  </Button>
                </div>
              ) : (
                <div style={{ 
                  marginTop: 16, 
                  padding: '12px 16px', 
                  borderRadius: 12, 
                  background: quiz.isCorrect ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                  border: `1px solid ${quiz.isCorrect ? '#10b981' : '#ef4444'}`,
                  textAlign: 'center'
                }}>
                  <div style={{ fontSize: 16, fontWeight: 700, color: quiz.isCorrect ? '#059669' : '#dc2626' }}>
                    {quiz.isCorrect 
                      ? (currentLang === 'vi' ? '🎉 Chính xác!' : '🎉 Correct!') 
                      : `${currentLang === 'vi' ? 'Đáp án đúng:' : 'Correct word:'} "${quiz.word.word}"`}
                  </div>
                  <div style={{ marginTop: 6, fontSize: 13, color: '#64748b' }}>
                    {currentLang === 'vi' ? 'Bạn đã gõ:' : 'You typed:'} <em>"{quiz.typedAnswer}"</em>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Mode 3: AI Writing Practice */}
          {quizMode === 'ai_writing' && (
            <div style={{ padding: '0 32px', textAlign: 'left' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <Sparkles size={20} color="#8b5cf6" />
                <Title level={4} style={{ margin: 0, color: '#1e293b' }}>
                  {currentLang === 'vi' ? 'Luyện đặt câu với từ vựng (AI Chấm điểm)' : 'AI Sentence Writing Practice'}
                </Title>
              </div>

              <div style={{ background: '#f8fafc', padding: '12px 16px', borderRadius: 12, border: '1px solid #e2e8f0', marginBottom: 16 }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: '#1e293b' }}>
                  {quiz.word.word} <span style={{ fontSize: 13, color: '#64748b', fontWeight: 400 }}>{quiz.word.phonetic}</span>
                </div>
                <div style={{ fontSize: 13, color: '#8b5cf6', fontWeight: 600, marginTop: 2 }}>
                  {quiz.word.meaning}
                </div>
              </div>

              {!quiz.answered ? (
                <>
                  <Input.TextArea
                    rows={3}
                    placeholder={currentLang === 'vi' ? `Viết 1 câu tiếng Anh có chứa từ "${quiz.word.word}"...` : `Write an English sentence with "${quiz.word.word}"...`}
                    value={typedInput}
                    onChange={(e) => setTypedInput(e.target.value)}
                    style={{ borderRadius: 12, fontSize: 14 }}
                  />
                  <div style={{ marginTop: 12, textAlign: 'right' }}>
                    <Button 
                      type="primary" 
                      loading={isEvaluating}
                      onClick={handleAIWritingSubmit}
                      disabled={!typedInput.trim()}
                      icon={<Sparkles size={14} />}
                      style={{ borderRadius: 8, background: '#4f46e5', border: 'none', fontWeight: 600, height: 34, padding: '0 16px', fontSize: 13, boxShadow: '0 2px 6px rgba(79, 70, 229, 0.2)' }}
                    >
                      {currentLang === 'vi' ? 'Chấm điểm AI ✨' : 'Evaluate with AI ✨'}
                    </Button>
                  </div>
                </>
              ) : (
                quiz.aiEvaluation && (
                  <div style={{ background: '#f8fafc', borderRadius: 14, border: '1px solid #e2e8f0', padding: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span style={{ fontWeight: 700, fontSize: 15, color: '#1e293b' }}>
                        {currentLang === 'vi' ? 'Kết quả chấm điểm:' : 'AI Evaluation:'}
                      </span>
                      <Tag color={quiz.aiEvaluation.score >= 80 ? 'success' : quiz.aiEvaluation.score >= 60 ? 'warning' : 'error'} style={{ fontSize: 14, padding: '2px 10px', borderRadius: 10, fontWeight: 800 }}>
                        {quiz.aiEvaluation.score} / 100 điểm
                      </Tag>
                    </div>

                    <div style={{ fontSize: 13, color: '#475569', lineHeight: 1.5, marginBottom: 10 }}>
                      <strong>{currentLang === 'vi' ? 'Nhận xét:' : 'Feedback:'}</strong> {quiz.aiEvaluation.grammarFeedback}
                    </div>

                    <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: '10px 14px', fontSize: 13 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#16a34a', marginBottom: 2 }}>
                        ✨ {currentLang === 'vi' ? 'Gợi ý viết tự nhiên hơn:' : 'Suggested Native Sentence:'}
                      </div>
                      <div style={{ color: '#14532d', fontStyle: 'italic' }}>
                        "{quiz.aiEvaluation.improvedSentence}"
                      </div>
                    </div>
                  </div>
                )
              )}
            </div>
          )}

          {/* Mode 4: Word Scramble */}
          {quizMode === 'scramble' && (
            <ScrambleGameCard
              word={quiz.word}
              answered={quiz.answered}
              isCorrect={quiz.isCorrect}
              isDark={isDark}
              lang={currentLang}
              onSubmit={handleSpellingGameSubmit}
            />
          )}

          {/* Mode 5: Listen & Spell */}
          {quizMode === 'listening_spell' && (
            <div style={{ padding: '0 32px' }}>
              <div style={{ display: 'inline-flex', padding: 14, borderRadius: '50%', background: 'rgba(14, 165, 233, 0.12)', marginBottom: 12 }}>
                <Headphones size={28} color="#1E5BD6" />
              </div>
              <Title level={4} style={{ color: isDark ? '#f8fafc' : '#1e293b', marginBottom: 4 }}>
                {currentLang === 'vi' ? 'Nghe phát âm & Viết lại từ' : 'Listen & Spell the Word'}
              </Title>
              <Text style={{ fontSize: 13.5, color: isDark ? '#cbd5e1' : '#64748b' }}>
                {currentLang === 'vi' ? 'Nghĩa:' : 'Meaning:'} <strong style={{ color: '#8b5cf6' }}>{quiz.word.meaning}</strong>
              </Text>

              <div style={{ margin: '18px 0', display: 'flex', justifyContent: 'center', gap: 10 }}>
                <Button
                  type="primary"
                  shape="round"
                  icon={<Volume2 size={16} />}
                  onClick={() => playAudio(quiz.word.word)}
                  style={{ background: '#1E5BD6', borderColor: '#1E5BD6' }}
                >
                  {currentLang === 'vi' ? 'Nghe lại' : 'Replay Audio'}
                </Button>
                {!quiz.answered && (
                  <Button
                    shape="round"
                    icon={<Lightbulb size={15} />}
                    onClick={() => setHintRevealCount((c) => c + 1)}
                    disabled={hintRevealCount >= quiz.word.word.length}
                  >
                    {currentLang === 'vi' ? 'Gợi ý chữ' : 'Hint'}
                  </Button>
                )}
              </div>

              {hintRevealCount > 0 && !quiz.answered && (
                <div style={{ marginBottom: 12, fontSize: 15, fontWeight: 700, letterSpacing: 3, color: '#f59e0b' }}>
                  {getHintPrefix(quiz.word.word, hintRevealCount)}
                  {'_'.repeat(Math.max(0, quiz.word.word.length - hintRevealCount))}
                </div>
              )}

              {!quiz.answered ? (
                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                  <Input
                    placeholder={currentLang === 'vi' ? 'Gõ từ bạn nghe được...' : 'Type the word you heard...'}
                    value={typedInput}
                    onChange={(e) => setTypedInput(e.target.value)}
                    onPressEnter={() => typedInput.trim() && handleSpellingGameSubmit(typedInput)}
                    style={{ borderRadius: 8, fontSize: 14 }}
                    autoFocus
                  />
                  <Button
                    type="primary"
                    onClick={() => handleSpellingGameSubmit(typedInput)}
                    disabled={!typedInput.trim()}
                    style={{ borderRadius: 8, background: '#4f46e5', fontWeight: 600 }}
                  >
                    {currentLang === 'vi' ? 'Kiểm tra' : 'Check'}
                  </Button>
                </div>
              ) : (
                <div style={{
                  marginTop: 16,
                  padding: '12px 16px',
                  borderRadius: 12,
                  background: quiz.isCorrect ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                  border: `1px solid ${quiz.isCorrect ? '#10b981' : '#ef4444'}`,
                  textAlign: 'center'
                }}>
                  <div style={{ fontSize: 16, fontWeight: 700, color: quiz.isCorrect ? '#10b981' : '#ef4444' }}>
                    {quiz.isCorrect
                      ? (currentLang === 'vi' ? '🎉 Chính xác!' : '🎉 Correct!')
                      : `${currentLang === 'vi' ? 'Đáp án đúng:' : 'Correct word:'} "${quiz.word.word}"`}
                  </div>
                  {quiz.word.phonetic && (
                    <div style={{ marginTop: 4, fontSize: 13, color: isDark ? '#cbd5e1' : '#64748b' }}>
                      {quiz.word.phonetic}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Next Question Button */}
          {quiz.answered && (
            <div style={{ marginTop: 24, animation: 'fadeIn 0.3s' }}>
              <Button 
                type="primary" 
                onClick={handleNext} 
                style={{ borderRadius: 8, fontWeight: 600, background: '#4f46e5', border: 'none', minWidth: 160, height: 36, fontSize: 13.5, boxShadow: '0 2px 6px rgba(79, 70, 229, 0.2)' }}
              >
                {questionIndex + 1 === roundWords.length ? translate('btnFinishQuiz', currentLang) : translate('btnNextQuestion', currentLang)}
              </Button>
            </div>
          )}
        </Card>
      </div>
    );
  };

  return (
    <div style={{ width: '100%', minHeight: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px 0', animation: 'fadeIn 0.5s' }}>
      {/* Control Bar */}
      <div style={{ 
        display: 'flex', 
        justifyContent: 'space-between', 
        alignItems: 'center', 
        width: '100%', 
        maxWidth: 600, 
        marginBottom: 20, 
        padding: '0 4px',
        zIndex: 10
      }}>
        <span style={{ fontSize: 16, fontWeight: 700, color: '#475569', fontFamily: 'Inter' }}>
          {!quiz ? translate('quizTitle', currentLang) : translate('quizResultTitle', currentLang).replace('! 🏁', '')}
        </span>

        {quiz && !isRoundOver && comboStreak >= 3 && (
          <div className="flame-pop" style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fff7ed', padding: '4px 12px', borderRadius: 16, border: '1px solid #fed7aa' }}>
            <Flame size={16} color="#f97316" fill="#f97316" />
            <span style={{ fontWeight: 700, color: '#ea580c', fontSize: 13 }}>{comboStreak}x Combo</span>
          </div>
        )}

        <Space align="center" size="small">
          {isStarted && (
            <Button
              size="small"
              icon={<ArrowLeft size={14} />}
              onClick={() => setIsStarted(false)}
              style={{ borderRadius: 10 }}
            >
              {currentLang === 'vi' ? 'Đổi game' : 'Games'}
            </Button>
          )}
          <Filter size={15} color="#64748b" />
          <Tag color="purple" style={{ margin: 0, borderRadius: 12, fontWeight: 600 }}>
            {selectedTag === 'all' ? translate('quizTagPlaceholder', currentLang) : `#${selectedTag}`}
          </Tag>
        </Space>
      </div>

      {renderContent()}
    </div>
  );
};
