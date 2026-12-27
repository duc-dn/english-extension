import React, { useEffect, useMemo, useState } from 'react';
import { Card, Progress, Tag, Typography } from 'antd';
import { CheckCircle2, Link2, Volume2 } from 'lucide-react';
import type { Word } from '../lib/db';
import { playAudio } from '../lib/audio';
import { buildMatchingPairs } from '../lib/wordGames';

const { Title, Text } = Typography;

interface MatchingGameBoardProps {
  words: Word[];
  isDark: boolean;
  lang: 'vi' | 'en';
  onMatchResult: (word: Word, isCorrect: boolean) => void;
  onComplete: () => void;
}

export const MatchingGameBoard: React.FC<MatchingGameBoardProps> = ({
  words,
  isDark,
  lang,
  onMatchResult,
  onComplete,
}) => {
  const { left, right } = useMemo(() => buildMatchingPairs(words, 6), [words]);
  const wordById = useMemo(() => new Map(words.map((w) => [w.id, w])), [words]);

  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [selectedRight, setSelectedRight] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<Set<string>>(new Set());
  const [wrongPair, setWrongPair] = useState<{ left: string; right: string } | null>(null);

  useEffect(() => {
    setSelectedLeft(null);
    setSelectedRight(null);
    setMatchedIds(new Set());
    setWrongPair(null);
  }, [words]);

  useEffect(() => {
    if (!selectedLeft || !selectedRight) return;

    const word = wordById.get(selectedLeft);
    if (selectedLeft === selectedRight) {
      const nextMatched = new Set(matchedIds);
      nextMatched.add(selectedLeft);
      setMatchedIds(nextMatched);
      setSelectedLeft(null);
      setSelectedRight(null);
      if (word) onMatchResult(word, true);
      if (nextMatched.size === left.length) {
        const timer = setTimeout(() => onComplete(), 450);
        return () => clearTimeout(timer);
      }
    } else {
      setWrongPair({ left: selectedLeft, right: selectedRight });
      if (word) onMatchResult(word, false);
      const timer = setTimeout(() => {
        setWrongPair(null);
        setSelectedLeft(null);
        setSelectedRight(null);
      }, 450);
      return () => clearTimeout(timer);
    }
  }, [selectedLeft, selectedRight, matchedIds, left.length, wordById, onMatchResult, onComplete]);

  const progress = left.length > 0 ? Math.round((matchedIds.size / left.length) * 100) : 0;

  return (
    <Card
      className="premium-flashcard"
      style={{ width: '100%', maxWidth: 680, padding: '20px 12px' }}
      bordered={false}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Link2 size={18} color="#10b981" />
          <Title level={4} style={{ margin: 0, color: isDark ? '#f8fafc' : '#1e293b' }}>
            {lang === 'vi' ? 'Nối từ tiếng Anh với nghĩa đúng' : 'Match Words with Meanings'}
          </Title>
        </div>
        <Tag color="green" style={{ borderRadius: 10, fontWeight: 700, margin: 0 }}>
          {matchedIds.size} / {left.length}
        </Tag>
      </div>

      <Progress
        percent={progress}
        showInfo={false}
        strokeColor={{ '0%': '#10b981', '100%': '#06b6d4' }}
        trailColor={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)'}
        style={{ marginBottom: 20 }}
      />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        {/* Left column: English words */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {left.map((item) => {
            const isMatched = matchedIds.has(item.id);
            const isSelected = selectedLeft === item.id;
            const isWrong = wrongPair?.left === item.id;

            return (
              <button
                key={item.id}
                type="button"
                disabled={isMatched}
                onClick={() => {
                  setSelectedLeft(item.id);
                  playAudio(item.word);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderRadius: 12,
                  cursor: isMatched ? 'default' : 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.2s ease',
                  opacity: isMatched ? 0.55 : 1,
                  background: isWrong
                    ? 'rgba(239, 68, 68, 0.14)'
                    : isMatched
                      ? 'rgba(16, 185, 129, 0.14)'
                      : isSelected
                        ? 'rgba(79, 70, 229, 0.15)'
                        : isDark
                          ? 'rgba(255, 255, 255, 0.04)'
                          : '#f8fafc',
                  border: isWrong
                    ? '1.5px solid #ef4444'
                    : isMatched
                      ? '1.5px solid #10b981'
                      : isSelected
                        ? '1.5px solid #4f46e5'
                        : isDark
                          ? '1px solid rgba(255,255,255,0.1)'
                          : '1px solid #e2e8f0',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15, color: isDark ? '#f8fafc' : '#1e293b' }}>
                    {item.word}
                  </div>
                  {item.phonetic && (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {item.phonetic}
                    </Text>
                  )}
                </div>
                {isMatched ? (
                  <CheckCircle2 size={16} color="#10b981" />
                ) : (
                  <Volume2 size={15} color={isDark ? '#94a3b8' : '#64748b'} />
                )}
              </button>
            );
          })}
        </div>

        {/* Right column: Meanings */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {right.map((item) => {
            const isMatched = matchedIds.has(item.id);
            const isSelected = selectedRight === item.id;
            const isWrong = wrongPair?.right === item.id;

            return (
              <button
                key={item.id}
                type="button"
                disabled={isMatched}
                onClick={() => setSelectedRight(item.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderRadius: 12,
                  minHeight: 54,
                  cursor: isMatched ? 'default' : 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.2s ease',
                  opacity: isMatched ? 0.55 : 1,
                  background: isWrong
                    ? 'rgba(239, 68, 68, 0.14)'
                    : isMatched
                      ? 'rgba(16, 185, 129, 0.14)'
                      : isSelected
                        ? 'rgba(79, 70, 229, 0.15)'
                        : isDark
                          ? 'rgba(255, 255, 255, 0.04)'
                          : '#f8fafc',
                  border: isWrong
                    ? '1.5px solid #ef4444'
                    : isMatched
                      ? '1.5px solid #10b981'
                      : isSelected
                        ? '1.5px solid #4f46e5'
                        : isDark
                          ? '1px solid rgba(255,255,255,0.1)'
                          : '1px solid #e2e8f0',
                }}
              >
                <span style={{ fontWeight: 500, fontSize: 13.5, color: isDark ? '#e2e8f0' : '#334155' }}>
                  {item.meaning}
                </span>
                {isMatched && <CheckCircle2 size={16} color="#10b981" />}
              </button>
            );
          })}
        </div>
      </div>
    </Card>
  );
};
