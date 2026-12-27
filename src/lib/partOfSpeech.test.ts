import { describe, expect, it } from 'vitest';
import { formatPartOfSpeech, normalizePartOfSpeech } from './partOfSpeech';

describe('partOfSpeech helpers', () => {
  it('normalizes direct part-of-speech strings and abbreviations', () => {
    expect(normalizePartOfSpeech('noun')).toBe('noun');
    expect(normalizePartOfSpeech('v.')).toBe('verb');
    expect(normalizePartOfSpeech('Adjective')).toBe('adjective');
    expect(normalizePartOfSpeech('adv')).toBe('adverb');
    expect(normalizePartOfSpeech('phrasal verb')).toBe('phrase');
  });

  it('falls back to tags when partOfSpeech field is missing', () => {
    expect(normalizePartOfSpeech(undefined, ['web-clipping', 'noun'])).toBe('noun');
    expect(formatPartOfSpeech(undefined, ['adjective'], 'vi')).toEqual({
      key: 'adjective',
      label: 'Tính từ (adj.)',
      short: 'adj.',
    });
  });

  it('formats Vietnamese and English labels cleanly', () => {
    expect(formatPartOfSpeech('verb', [], 'vi')?.label).toBe('Động từ (v.)');
    expect(formatPartOfSpeech('verb', [], 'en')?.label).toBe('Verb (v.)');
    expect(formatPartOfSpeech(undefined, ['web-clipping'], 'vi')).toBeNull();
  });
});
