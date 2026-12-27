import React, { useEffect, useState } from 'react';
import { Button, Space, Typography } from 'antd';
import { RotateCcw, Sparkles, Volume2 } from 'lucide-react';
import type { Word } from '../lib/db';
import { playAudio } from '../lib/audio';
import { buildScrambleTiles, type ScrambleTile } from '../lib/wordGames';

const { Title, Text } = Typography;

interface ScrambleGameCardProps {
  word: Word;
  answered: boolean;
  isCorrect?: boolean;
  isDark: boolean;
  lang: 'vi' | 'en';
  onSubmit: (attempt: string) => void;
}

export const ScrambleGameCard: React.FC<ScrambleGameCardProps> = ({
  word,
  answered,
  isCorrect,
  isDark,
  lang,
  onSubmit,
}) => {
  const [tiles, setTiles] = useState<ScrambleTile[]>([]);
  const [picked, setPicked] = useState<ScrambleTile[]>([]);

  useEffect(() => {
    setTiles(buildScrambleTiles(word.word));
    setPicked([]);
  }, [word]);

  const pickedIds = new Set(picked.map((t) => t.id));
  const currentAttempt = picked.map((t) => t.char).join('');

  const handlePickTile = (tile: ScrambleTile) => {
    if (answered || pickedIds.has(tile.id)) return;
    const next = [...picked, tile];
    setPicked(next);
    if (next.length === tiles.length) {
      onSubmit(next.map((t) => t.char).join(''));
    }
  };

  const handleRemovePicked = (tileId: string) => {
    if (answered) return;
    setPicked((prev) => prev.filter((t) => t.id !== tileId));
  };

  return (
    <div style={{ padding: '0 24px' }}>
      <div style={{ display: 'inline-flex', padding: 10, borderRadius: '50%', background: 'rgba(245, 158, 11, 0.12)', marginBottom: 10 }}>
        <Sparkles size={24} color="#f59e0b" />
      </div>

      <Title level={4} style={{ color: isDark ? '#f8fafc' : '#1e293b', marginBottom: 4 }}>
        {lang === 'vi' ? 'Ghép chữ cái thành từ đúng' : 'Unscramble the Letters'}
      </Title>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 16 }}>
        <Text style={{ fontSize: 15, fontWeight: 600, color: '#8b5cf6' }}>{word.meaning}</Text>
        <Button
          type="text"
          size="small"
          shape="circle"
          icon={<Volume2 size={16} />}
          onClick={() => playAudio(word.word)}
        />
      </div>

      {/* Answer Slots */}
      <div
        style={{
          minHeight: 54,
          padding: '10px 12px',
          borderRadius: 14,
          background: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc',
          border: answered
            ? `1.5px solid ${isCorrect ? '#10b981' : '#ef4444'}`
            : isDark
              ? '1px dashed rgba(255,255,255,0.2)'
              : '1px dashed #cbd5e1',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 6,
          marginBottom: 16,
        }}
      >
        {picked.length === 0 ? (
          <Text type="secondary" style={{ fontSize: 13 }}>
            {lang === 'vi' ? 'Bấm vào các chữ cái bên dưới để ghép từ...' : 'Tap letters below to build the word...'}
          </Text>
        ) : (
          picked.map((tile) => (
            <button
              key={tile.id}
              type="button"
              disabled={answered}
              onClick={() => handleRemovePicked(tile.id)}
              style={{
                minWidth: 34,
                height: 36,
                padding: '0 8px',
                borderRadius: 8,
                fontWeight: 700,
                fontSize: 16,
                cursor: answered ? 'default' : 'pointer',
                background: '#4f46e5',
                color: '#ffffff',
                border: 'none',
                boxShadow: '0 2px 4px rgba(79,70,229,0.25)',
              }}
            >
              {tile.char === ' ' ? '␣' : tile.char}
            </button>
          ))
        )}
      </div>

      {/* Available Letter Tiles */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginBottom: 16 }}>
        {tiles.map((tile) => {
          const used = pickedIds.has(tile.id);
          return (
            <button
              key={tile.id}
              type="button"
              disabled={answered || used}
              onClick={() => handlePickTile(tile)}
              style={{
                minWidth: 36,
                height: 38,
                padding: '0 10px',
                borderRadius: 10,
                fontWeight: 700,
                fontSize: 16,
                cursor: answered || used ? 'default' : 'pointer',
                opacity: used ? 0.25 : 1,
                background: isDark ? 'rgba(255,255,255,0.08)' : '#ffffff',
                color: isDark ? '#f8fafc' : '#1e293b',
                border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #cbd5e1',
                boxShadow: used ? 'none' : '0 2px 4px rgba(0,0,0,0.05)',
              }}
            >
              {tile.char === ' ' ? '␣' : tile.char}
            </button>
          );
        })}
      </div>

      {!answered ? (
        <Space>
          <Button
            icon={<RotateCcw size={14} />}
            onClick={() => setPicked([])}
            disabled={picked.length === 0}
          >
            {lang === 'vi' ? 'Làm lại' : 'Reset'}
          </Button>
          <Button
            type="primary"
            onClick={() => onSubmit(currentAttempt)}
            disabled={picked.length === 0}
            style={{ background: '#4f46e5', borderColor: '#4f46e5' }}
          >
            {lang === 'vi' ? 'Kiểm tra' : 'Check'}
          </Button>
        </Space>
      ) : (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 10,
            background: isCorrect ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
            border: `1px solid ${isCorrect ? '#10b981' : '#ef4444'}`,
            fontWeight: 700,
            color: isCorrect ? '#10b981' : '#ef4444',
          }}
        >
          {isCorrect
            ? lang === 'vi' ? '🎉 Chính xác!' : '🎉 Correct!'
            : `${lang === 'vi' ? 'Đáp án đúng:' : 'Correct word:'} "${word.word}"`}
        </div>
      )}
    </div>
  );
};
