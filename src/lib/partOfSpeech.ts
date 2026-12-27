export type PartOfSpeechKey =
  | 'noun'
  | 'verb'
  | 'adjective'
  | 'adverb'
  | 'phrase'
  | 'idiom'
  | 'preposition'
  | 'conjunction'
  | 'pronoun';

export interface PartOfSpeechMeta {
  key: PartOfSpeechKey;
  vi: string;
  en: string;
  short: string;
}

export const PART_OF_SPEECH_LIST: PartOfSpeechMeta[] = [
  { key: 'noun', vi: 'Danh từ', en: 'Noun', short: 'n.' },
  { key: 'verb', vi: 'Động từ', en: 'Verb', short: 'v.' },
  { key: 'adjective', vi: 'Tính từ', en: 'Adjective', short: 'adj.' },
  { key: 'adverb', vi: 'Trạng từ', en: 'Adverb', short: 'adv.' },
  { key: 'phrase', vi: 'Cụm từ', en: 'Phrase', short: 'phr.' },
  { key: 'idiom', vi: 'Thành ngữ', en: 'Idiom', short: 'idm.' },
  { key: 'preposition', vi: 'Giới từ', en: 'Preposition', short: 'prep.' },
  { key: 'conjunction', vi: 'Liên từ', en: 'Conjunction', short: 'conj.' },
  { key: 'pronoun', vi: 'Đại từ', en: 'Pronoun', short: 'pron.' },
];

const ALIAS_MAP: Record<string, PartOfSpeechKey> = {
  n: 'noun',
  'n.': 'noun',
  noun: 'noun',
  'danh từ': 'noun',
  v: 'verb',
  'v.': 'verb',
  verb: 'verb',
  'động từ': 'verb',
  adj: 'adjective',
  'adj.': 'adjective',
  adjective: 'adjective',
  'tính từ': 'adjective',
  adv: 'adverb',
  'adv.': 'adverb',
  adverb: 'adverb',
  'trạng từ': 'adverb',
  phr: 'phrase',
  'phr.': 'phrase',
  phrase: 'phrase',
  'phrasal verb': 'phrase',
  collocation: 'phrase',
  'cụm từ': 'phrase',
  idm: 'idiom',
  'idm.': 'idiom',
  idiom: 'idiom',
  'thành ngữ': 'idiom',
  prep: 'preposition',
  'prep.': 'preposition',
  preposition: 'preposition',
  'giới từ': 'preposition',
  conj: 'conjunction',
  'conj.': 'conjunction',
  conjunction: 'conjunction',
  'liên từ': 'conjunction',
  pron: 'pronoun',
  'pron.': 'pronoun',
  pronoun: 'pronoun',
  'đại từ': 'pronoun',
};

export function normalizePartOfSpeech(raw?: string, tags?: string[]): PartOfSpeechKey | null {
  const candidates = [raw, ...(tags || [])].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  for (const candidate of candidates) {
    const cleaned = candidate.trim().toLowerCase().replace(/^#/, '');
    if (ALIAS_MAP[cleaned]) return ALIAS_MAP[cleaned];
    // Handle compound strings like "noun / verb" or "transitive verb"
    for (const [alias, key] of Object.entries(ALIAS_MAP)) {
      if (alias.length >= 3 && cleaned.includes(alias)) {
        return key;
      }
    }
  }
  return null;
}

export function formatPartOfSpeech(
  raw?: string,
  tags?: string[],
  lang: 'vi' | 'en' = 'vi'
): { key: PartOfSpeechKey; label: string; short: string } | null {
  const key = normalizePartOfSpeech(raw, tags);
  if (!key) return null;
  const meta = PART_OF_SPEECH_LIST.find(item => item.key === key);
  if (!meta) return null;
  return {
    key,
    label: lang === 'vi' ? `${meta.vi} (${meta.short})` : `${meta.en} (${meta.short})`,
    short: meta.short,
  };
}
