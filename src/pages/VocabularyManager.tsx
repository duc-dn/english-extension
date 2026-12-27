import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Table, Button, Tag, Space, Modal, Form, Input, message, Tooltip, Typography, Select, Checkbox, Spin, Drawer } from 'antd';
import { Plus, Trash2, Wand2, Volume2, Pencil, Download, Upload, Mic, ExternalLink, Sparkles, BookOpen, Eye, CheckCircle2, Calendar } from 'lucide-react';
import { db, addWord, type Word, deleteWord, updateWord, importWords, markWordMastered, DuplicateWordError } from '../lib/db';
import { buildVocabularyCsv, parseVocabularyCsv } from '../lib/vocabularyCsv';
import { fetchBasicMeaning, generateVocabularyByTopicWithAI, classifyWordsPartOfSpeechWithAI, type AIGeneratedWord } from '../lib/translator';
import { playAudio } from '../lib/audio';
import { useLiveQuery } from 'dexie-react-hooks';
import { useSettings } from '../lib/settings';
import { translate } from '../lib/localization';
import { VoiceRecognitionService, evaluatePronunciation, type PronunciationScore } from '../lib/speechRecognition';
import { PART_OF_SPEECH_LIST, formatPartOfSpeech, normalizePartOfSpeech } from '../lib/partOfSpeech';

const { Text } = Typography;
const EMPTY_WORDS: Word[] = [];

export const VocabularyManager: React.FC = () => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingWord, setEditingWord] = useState<Word | null>(null);
  const [detailWord, setDetailWord] = useState<Word | null>(null);
  const [form] = Form.useForm();
  const [editForm] = Form.useForm();
  const [isAutoFilling, setIsAutoFilling] = useState(false);
  const [isBackfillingPos, setIsBackfillingPos] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  // AI Topic Vocabulary Generator State
  const [isAiGenModalOpen, setIsAiGenModalOpen] = useState(false);
  const [aiTopic, setAiTopic] = useState('');
  const [aiCount, setAiCount] = useState<number>(5);
  const [aiLevel, setAiLevel] = useState<string>('B1-B2');
  const [isGeneratingWords, setIsGeneratingWords] = useState(false);
  const [generatedWords, setGeneratedWords] = useState<AIGeneratedWord[]>([]);
  const [selectedWordIndices, setSelectedWordIndices] = useState<Set<number>>(new Set());

  // Speaking state
  const [speakingWord, setSpeakingWord] = useState<string | null>(null);
  const [speakingResult, setSpeakingResult] = useState<PronunciationScore | null>(null);
  const [isListening, setIsListening] = useState(false);
  const voiceServiceRef = useRef<VoiceRecognitionService | null>(null);

  useEffect(() => {
    voiceServiceRef.current = new VoiceRecognitionService();
  }, []);

  const handleTestPronunciation = (word: string) => {
    if (!voiceServiceRef.current || !voiceServiceRef.current.isSupported()) {
      message.warning('Trình duyệt chưa hỗ trợ Web Speech API.');
      return;
    }
    setSpeakingWord(word);
    setSpeakingResult(null);
    setIsListening(true);

    voiceServiceRef.current.startListening(
      (transcript) => {
        const evalRes = evaluatePronunciation(word, transcript, settings.language || 'vi');
        setSpeakingResult(evalRes);
        setIsListening(false);
      },
      (err) => {
        console.warn(err);
        setIsListening(false);
      },
      () => {
        setIsListening(false);
      }
    );
  };

  const settings = useSettings();
  const currentLang = settings.language || 'vi';

  const isDark = settings.theme === 'dark' || (
    settings.theme === 'system' && 
    typeof window !== 'undefined' && 
    window.matchMedia && 
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  
  // useLiveQuery from Dexie makes the component auto-update when IndexedDB changes
  const words = useLiveQuery(async () => {
    const list = await db.words.toArray();
    return list.sort((a, b) => {
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
      return timeB - timeA;
    });
  }) ?? EMPTY_WORDS;

  const [searchText, setSearchText] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedPos, setSelectedPos] = useState<string | undefined>(undefined);
  const [selectedStatus, setSelectedStatus] = useState<string | undefined>(undefined);
  const [sortBy, setSortBy] = useState<'created_desc' | 'created_asc' | 'alpha_asc' | 'alpha_desc' | 'review_asc'>('created_desc');

  const allTags = useMemo(() => {
    const tags = new Set<string>();
    words.forEach(w => (w.tags || []).forEach(t => tags.add(t)));
    return Array.from(tags).sort();
  }, [words]);

  const wordsMissingPos = useMemo(
    () => words.filter(w => !normalizePartOfSpeech(w.partOfSpeech, w.tags)),
    [words]
  );

  const handleBackfillPartOfSpeech = async () => {
    if (wordsMissingPos.length === 0) return;
    setIsBackfillingPos(true);
    let updatedCount = 0;
    try {
      const BATCH_SIZE = 25;
      for (let i = 0; i < wordsMissingPos.length; i += BATCH_SIZE) {
        const batch = wordsMissingPos.slice(i, i + BATCH_SIZE);
        const map = await classifyWordsPartOfSpeechWithAI(
          batch.map(w => ({ id: w.id, word: w.word, meaning: w.meaning, example: w.example }))
        );
        for (const w of batch) {
          const normalized = normalizePartOfSpeech(map[w.id]);
          if (normalized) {
            await updateWord(w.id, { partOfSpeech: normalized });
            updatedCount++;
          }
        }
      }
      if (updatedCount > 0) {
        message.success(
          currentLang === 'vi'
            ? `Đã tự động điền loại từ cho ${updatedCount} từ vựng.`
            : `Auto-filled part of speech for ${updatedCount} words.`
        );
      } else {
        message.warning(
          currentLang === 'vi'
            ? 'Không thể xác định loại từ. Hãy kiểm tra kết nối AI.'
            : 'Could not classify words. Check your AI provider.'
        );
      }
    } catch (err: any) {
      message.error(err?.message || (currentLang === 'vi' ? 'Lỗi khi tự động điền loại từ.' : 'Failed to classify part of speech.'));
    } finally {
      setIsBackfillingPos(false);
    }
  };

  const filteredWords = useMemo(() => {
    const list = words.filter(word => {
      const matchesSearch = !searchText.trim() || 
        word.word.toLowerCase().includes(searchText.toLowerCase()) || 
        word.meaning.toLowerCase().includes(searchText.toLowerCase()) ||
        (word.description && word.description.toLowerCase().includes(searchText.toLowerCase()));
      
      const matchesTags = selectedTags.length === 0 || 
        selectedTags.every(t => (word.tags || []).includes(t));

      const matchesPos = !selectedPos ||
        normalizePartOfSpeech(word.partOfSpeech, word.tags) === selectedPos;
        
      const matchesStatus = !selectedStatus || 
        (selectedStatus === 'new' && (word.status === 'new' || !word.status)) ||
        (selectedStatus === 'learning' && (word.status === 'learning' || word.status === 'reviewing')) ||
        (selectedStatus === 'mastered' && word.status === 'mastered');
        
      return matchesSearch && matchesTags && matchesPos && matchesStatus;
    });

    return [...list].sort((a, b) => {
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;

      if (sortBy === 'created_desc') {
        return timeB - timeA;
      }
      if (sortBy === 'created_asc') {
        return timeA - timeB;
      }
      if (sortBy === 'alpha_asc') {
        return a.word.localeCompare(b.word);
      }
      if (sortBy === 'alpha_desc') {
        return b.word.localeCompare(a.word);
      }
      if (sortBy === 'review_asc') {
        const revA = a.next_review ? new Date(a.next_review).getTime() : 0;
        const revB = b.next_review ? new Date(b.next_review).getTime() : 0;
        return revA - revB;
      }
      return timeB - timeA;
    });
  }, [words, searchText, selectedTags, selectedPos, selectedStatus, sortBy]);

  const handleExport = () => {
    const csv = buildVocabularyCsv(words);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `english-vocabulary-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImport = async (file?: File) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      message.error(currentLang === 'vi' ? 'Tệp CSV phải nhỏ hơn 5 MB.' : 'CSV file must be under 5 MB.');
      return;
    }
    setIsImporting(true);
    try {
      const { words: imported, skipped } = parseVocabularyCsv(await file.text());
      const { added, duplicates } = await importWords(imported);
      message.success(currentLang === 'vi'
        ? `Đã nhập ${added} từ. Bỏ qua ${duplicates} từ trùng và ${skipped} dòng thiếu dữ liệu.`
        : `Imported ${added} words. Skipped ${duplicates} duplicates and ${skipped} incomplete rows.`);
    } catch (error) {
      message.error(currentLang === 'vi'
        ? `Không thể nhập CSV: ${error instanceof Error ? error.message : 'Tệp không hợp lệ.'}`
        : `Could not import CSV: ${error instanceof Error ? error.message : 'Invalid file.'}`);
    } finally {
      setIsImporting(false);
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const handleGenerateTopicWords = async () => {
    if (!aiTopic.trim()) {
      message.warning(currentLang === 'vi' ? 'Vui lòng nhập chủ đề từ vựng cần sinh.' : 'Please enter a topic.');
      return;
    }
    setIsGeneratingWords(true);
    try {
      const wordsRes = await generateVocabularyByTopicWithAI(aiTopic.trim(), aiCount, aiLevel);
      setGeneratedWords(wordsRes);
      setSelectedWordIndices(new Set(wordsRes.map((_, i) => i)));
      if (wordsRes.length === 0) {
        message.warning(currentLang === 'vi' ? 'AI không sinh được từ vựng nào. Hãy thử chủ đề khác.' : 'No words generated. Try another topic.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : (currentLang === 'vi' ? 'Lỗi khi sinh từ vựng bằng AI' : 'Failed to generate vocabulary');
      message.error(msg);
    } finally {
      setIsGeneratingWords(false);
    }
  };

  const handleSaveGeneratedWords = async () => {
    const toSave = generatedWords.filter((_, idx) => selectedWordIndices.has(idx));
    if (toSave.length === 0) {
      message.warning(currentLang === 'vi' ? 'Vui lòng chọn ít nhất một từ để lưu.' : 'Please select at least one word.');
      return;
    }
    try {
      const importedList: Array<Omit<Word, 'id' | 'created_at' | 'review_level' | 'next_review'>> = toSave.map(w => ({
        word: w.word,
        phonetic: w.phonetic,
        meaning: w.meaning,
        description: w.description,
        example: w.example,
        tags: w.tags || [aiTopic.toLowerCase().replace(/\s+/g, '-')]
      }));
      const { added, duplicates } = await importWords(importedList);
      message.success(
        currentLang === 'vi'
          ? `Đã lưu ${added} từ vựng vào sổ từ! ${duplicates > 0 ? `(Bỏ qua ${duplicates} từ trùng lặp)` : ''}`
          : `Saved ${added} words to vocabulary! ${duplicates > 0 ? `(Skipped ${duplicates} duplicates)` : ''}`
      );
      setIsAiGenModalOpen(false);
      setGeneratedWords([]);
      setAiTopic('');
    } catch {
      message.error(currentLang === 'vi' ? 'Không thể lưu từ vựng' : 'Failed to save words');
    }
  };

  const toggleSelectWord = (index: number) => {
    setSelectedWordIndices(prev => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedWordIndices.size === generatedWords.length) {
      setSelectedWordIndices(new Set());
    } else {
      setSelectedWordIndices(new Set(generatedWords.map((_, i) => i)));
    }
  };

  const handleAddWord = async (values: { word: string; phonetic?: string; partOfSpeech?: string; meaning: string; description?: string; example: string; tags: string }) => {
    try {
      const tagList = values.tags ? values.tags.split(',').map(t => t.trim()) : [];
      await addWord({
        word: values.word,
        phonetic: values.phonetic || '',
        partOfSpeech: values.partOfSpeech || undefined,
        meaning: values.meaning,
        description: values.description || '',
        example: values.example || '',
        tags: tagList
      });
      message.success(translate('addSuccess', currentLang));
      setIsModalOpen(false);
      form.resetFields();
    } catch (error) {
      message.error(error instanceof DuplicateWordError
        ? (currentLang === 'vi' ? 'Từ này đã có trong sổ từ.' : 'This word is already saved.')
        : translate('addFailed', currentLang));
    }
  };

  const handleEditWord = async (values: { word: string; phonetic?: string; partOfSpeech?: string; meaning: string; description?: string; example: string; tags: string }) => {
    if (!editingWord) return;
    try {
      const tagList = values.tags ? values.tags.split(',').map(t => t.trim()) : [];
      await updateWord(editingWord.id, {
        word: values.word,
        phonetic: values.phonetic || '',
        partOfSpeech: values.partOfSpeech || undefined,
        meaning: values.meaning,
        description: values.description || '',
        example: values.example || '',
        tags: tagList
      });
      message.success(translate('editSuccess', currentLang));
      setIsEditModalOpen(false);
      setEditingWord(null);
      editForm.resetFields();
    } catch (error) {
      message.error(error instanceof DuplicateWordError
        ? (currentLang === 'vi' ? 'Từ này đã có trong sổ từ.' : 'This word is already saved.')
        : translate('editFailed', currentLang));
    }
  };

  const openEditModal = (record: Word) => {
    setEditingWord(record);
    editForm.setFieldsValue({
      word: record.word,
      phonetic: record.phonetic,
      partOfSpeech: normalizePartOfSpeech(record.partOfSpeech, record.tags) || undefined,
      meaning: record.meaning,
      description: record.description || '',
      example: record.example,
      tags: (record.tags || []).join(', ')
    });
    setIsEditModalOpen(true);
  };

  const handleDelete = (id: string) => {
    Modal.confirm({
      title: currentLang === 'vi' ? 'Xác nhận xóa' : 'Confirm Delete',
      content: currentLang === 'vi' ? 'Bạn có chắc chắn muốn xóa từ vựng này khỏi sổ từ không?' : 'Are you sure you want to delete this word from your vocabulary list?',
      okText: currentLang === 'vi' ? 'Xóa' : 'Delete',
      okType: 'danger',
      cancelText: currentLang === 'vi' ? 'Hủy' : 'Cancel',
      okButtonProps: { style: { borderRadius: 8 } },
      cancelButtonProps: { style: { borderRadius: 8 } },
      onOk: async () => {
        try {
          await deleteWord(id);
          message.success(translate('deleteSuccess', currentLang));
        } catch {
          message.error(translate('deleteFailed', currentLang));
        }
      }
    });
  };

  const handleAutoFill = async () => {
    const word = form.getFieldValue('word');
    if (!word) {
      message.warning(translate('inputWordFirst', currentLang));
      return;
    }

    setIsAutoFilling(true);
    try {
      const result = await fetchBasicMeaning(word);
      if (result && (result.meanings?.length || result.vietnameseMeaning)) {
        const def = result.meanings?.[0]?.definitions?.[0];
        
        // Compile other definitions/meanings for the description area
        const otherMeanings = (result.meanings || []).map(m => {
          const part = m.partOfSpeech ? `[${m.partOfSpeech}] ` : '';
          const defs = m.definitions.slice(0, 2).map(d => d.definition).join('; ');
          return `${part}${defs}`;
        }).join('\n');

        const detectedPos = normalizePartOfSpeech(result.meanings?.[0]?.partOfSpeech) || undefined;
        form.setFieldsValue({
          phonetic: result.phonetic || '',
          partOfSpeech: detectedPos,
          meaning: result.vietnameseMeaning || def?.definition || '',
          description: otherMeanings || '',
          example: def?.example || '',
          tags: [result.meanings?.[0]?.partOfSpeech].filter(Boolean).join(', ')
        });
        message.success(translate('autoFillSuccess', currentLang));
      } else {
        message.warning(translate('autoFillEmpty', currentLang));
      }
    } catch {
      message.error(translate('autoFillError', currentLang));
    } finally {
      setIsAutoFilling(false);
    }
  };

  const columns = [
    {
      title: translate('tableWord', currentLang),
      dataIndex: 'word',
      key: 'word',
      width: '28%',
      sorter: (a: Word, b: Word) => a.word.localeCompare(b.word),
      render: (text: string, record: Word) => {
        const pos = formatPartOfSpeech(record.partOfSpeech, record.tags, currentLang);
        return (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span
              className="font-lexical"
              style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--text-primary)' }}
            >
              {text}
            </span>
            <Button
              type="text"
              size="small"
              icon={<Volume2 size={14} color="var(--primary)" />}
              onClick={(e) => { e.stopPropagation(); playAudio(text); }}
              title="Phát âm"
              style={{
                padding: 0,
                minWidth: 'auto',
                height: 24,
                width: 24,
                background: 'var(--surface-subtle)',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            />
            <Button
              type="text"
              size="small"
              icon={<Mic size={14} color={speakingWord === text && isListening ? 'var(--accent-rose)' : 'var(--text-secondary)'} />}
              onClick={(e) => { e.stopPropagation(); handleTestPronunciation(text); }}
              title="Luyện phát âm"
              style={{
                padding: 0,
                minWidth: 'auto',
                height: 24,
                width: 24,
                background: speakingWord === text && isListening
                  ? 'var(--accent-rose-light)'
                  : 'var(--surface-subtle)',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            />
            {pos && (
              <Tag
                style={{
                  fontSize: 10.5,
                  fontWeight: 600,
                  borderRadius: 6,
                  padding: '0 6px',
                  margin: 0,
                  background: 'var(--primary-light)',
                  color: 'var(--primary)',
                  border: 'none',
                }}
              >
                {pos.label}
              </Tag>
            )}
            {record.status && (
              <Tag color={
                record.status === 'mastered' ? 'success' :
                record.status === 'reviewing' ? 'processing' :
                record.status === 'learning' ? 'warning' : 'default'
              } style={{ fontSize: 10, borderRadius: 6, padding: '0 6px', margin: 0 }}>
                {record.status === 'mastered' ? translate('statusMastered', currentLang) :
                 record.status === 'reviewing' ? translate('statusReviewing', currentLang) :
                 record.status === 'learning' ? translate('statusLearning', currentLang) : translate('statusNew', currentLang)}
              </Tag>
            )}
          </div>

          {speakingWord === text && speakingResult && (
            <div style={{ marginTop: 4, fontSize: 11, fontWeight: 700, color: speakingResult.matched ? '#059669' : '#DC2626' }}>
              {speakingResult.score}% ({speakingResult.transcript})
            </div>
          )}

          {record.phonetic && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', fontStyle: 'italic', marginTop: 2 }}>
              {record.phonetic}
            </div>
          )}
        </div>
      );},
    },
    {
      title: translate('tableMeaning', currentLang),
      key: 'meaning_details',
      width: '40%',
      render: (_: unknown, record: Word) => (
        <div
          style={{
            fontSize: 14,
            color: isDark ? '#e2e8f0' : '#334155',
            fontWeight: 500,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            lineHeight: 1.45,
          }}
        >
          {record.meaning}
        </div>
      ),
    },
    {
      title: translate('tableTags', currentLang),
      dataIndex: 'tags',
      key: 'tags',
      width: '18%',
      render: (tags: string[]) => (
        <Space wrap size={[4, 4]}>
          {(tags || []).slice(0, 2).map((tag) => (
            <Tag
              key={tag}
              style={{
                background: isDark ? 'rgba(79, 70, 229, 0.2)' : 'rgba(79, 70, 229, 0.08)',
                color: isDark ? '#a5b4fc' : '#4f46e5',
                border: 'none',
                borderRadius: 12,
                padding: '2px 8px',
                fontWeight: 600,
                fontSize: 11,
                margin: 0,
              }}
            >
              #{tag}
            </Tag>
          ))}
          {(tags || []).length > 2 && (
            <Tag style={{ borderRadius: 12, fontSize: 11, margin: 0 }}>
              +{(tags || []).length - 2}
            </Tag>
          )}
        </Space>
      ),
    },
    {
      title: translate('tableActions', currentLang),
      key: 'action',
      width: '14%',
      align: 'center' as const,
      render: (_: unknown, record: Word) => (
        <Space size="small" style={{ justifyContent: 'center', width: '100%' }}>
          <Tooltip title={currentLang === 'vi' ? 'Xem chi tiết' : 'View details'}>
            <Button
              type="text"
              icon={<Eye size={15} color="#6366f1" />}
              onClick={(e) => { e.stopPropagation(); setDetailWord(record); }}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 4 }}
            />
          </Tooltip>
          <Tooltip title={currentLang === 'vi' ? 'Chỉnh sửa' : 'Edit'}>
            <Button
              type="text"
              icon={<Pencil size={15} color="#1E5BD6" />}
              onClick={(e) => { e.stopPropagation(); openEditModal(record); }}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 4 }}
            />
          </Tooltip>
          <Tooltip title={currentLang === 'vi' ? 'Xóa' : 'Delete'}>
            <Button
              type="text"
              danger
              icon={<Trash2 size={15} />}
              onClick={(e) => { e.stopPropagation(); handleDelete(record.id); }}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 4 }}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ animation: 'fadeIn 0.5s ease' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginBottom: 24 }}>
        <div>
          <h2 style={{ margin: 0, fontWeight: 800, fontSize: '26px', color: isDark ? '#f8fafc' : '#1e293b', letterSpacing: '-0.4px' }}>
            {translate('vocabTitle', currentLang)}
          </h2>
          <p style={{ margin: '4px 0 0 0', color: isDark ? '#94a3b8' : '#64748b', fontSize: 14 }}>
            {translate('vocabDesc', currentLang)}
          </p>
        </div>
        <Space wrap>
          <input
            ref={importInputRef}
            type="file"
            accept=".csv,text/csv"
            aria-label={currentLang === 'vi' ? 'Chọn tệp CSV từ vựng' : 'Choose vocabulary CSV file'}
            style={{ display: 'none' }}
            onChange={event => void handleImport(event.target.files?.[0])}
          />
          <Tooltip title={currentLang === 'vi' ? 'CSV cần cột word, meaning; các thẻ cách nhau bằng dấu chấm phẩy.' : 'CSV needs word and meaning columns; separate tags with semicolons.'}>
            <Button icon={<Upload size={14} />} loading={isImporting} onClick={() => importInputRef.current?.click()} style={{ borderRadius: 8, height: 32, fontSize: 13, fontWeight: 500 }}>
              {currentLang === 'vi' ? 'Nhập CSV' : 'Import CSV'}
            </Button>
          </Tooltip>
          <Button icon={<Download size={14} />} onClick={handleExport} disabled={!words.length} style={{ borderRadius: 8, height: 32, fontSize: 13, fontWeight: 500 }}>
              {currentLang === 'vi' ? 'Xuất CSV' : 'Export CSV'}
          </Button>
          {wordsMissingPos.length > 0 && (
            <Tooltip title={currentLang === 'vi' ? 'Dùng AI tự động điền loại từ (Danh/Động/Tính/Trạng/Cụm từ) cho các từ đã lưu trước đó' : 'Use AI to auto-fill part of speech for existing words'}>
              <Button
                icon={<Wand2 size={14} color="var(--primary)" />}
                loading={isBackfillingPos}
                onClick={handleBackfillPartOfSpeech}
                style={{
                  borderRadius: 8,
                  height: 32,
                  fontSize: 13,
                  fontWeight: 600,
                  color: 'var(--primary)',
                  borderColor: 'var(--surface-border)',
                  background: 'var(--primary-light)',
                }}
              >
                {currentLang === 'vi'
                  ? `Điền loại từ (${wordsMissingPos.length})`
                  : `Auto-fill POS (${wordsMissingPos.length})`}
              </Button>
            </Tooltip>
          )}
          <Button
            icon={<Sparkles size={14} color="var(--primary)" />}
            onClick={() => setIsAiGenModalOpen(true)}
            style={{
              borderRadius: 8,
              height: 32,
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--text-primary)',
              borderColor: 'var(--surface-border)',
              background: 'var(--surface-card)'
            }}
          >
            {translate('aiVocabGenerateBtn', currentLang)}
          </Button>
          <Button
            type="primary"
            style={{ borderRadius: 8, height: 32, padding: '0 14px', fontSize: 13, fontWeight: 600 }}
            icon={<Plus size={14} />}
            onClick={() => setIsModalOpen(true)}
          >
            {translate('btnAddNewWord', currentLang)}
          </Button>
        </Space>
      </div>

      <div className="bento-card" style={{ padding: 20 }}>
        {/* Filter & Search Bar */}
        <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          <Input 
            placeholder={currentLang === 'vi' ? 'Tìm kiếm từ vựng hoặc nghĩa...' : 'Search word or meaning...'}
            value={searchText}
            onChange={e => setSearchText(e.target.value)}
            style={{ width: 230, borderRadius: 8 }}
            allowClear
          />
          <Select
            mode="multiple"
            placeholder={currentLang === 'vi' ? 'Lọc theo thẻ (tags)...' : 'Filter by tags...'}
            value={selectedTags}
            onChange={setSelectedTags}
            style={{ minWidth: 180, flex: 1, maxWidth: 360 }}
            allowClear
            maxTagCount="responsive"
            dropdownStyle={{ borderRadius: 8 }}
          >
            {allTags.map(tag => (
              <Select.Option key={tag} value={tag}>
                #{tag}
              </Select.Option>
            ))}
          </Select>
          
          <Select
            placeholder={currentLang === 'vi' ? 'Loại từ...' : 'Part of speech...'}
            value={selectedPos}
            onChange={setSelectedPos}
            style={{ width: 155 }}
            allowClear
            options={PART_OF_SPEECH_LIST.map(p => ({
              value: p.key,
              label: currentLang === 'vi' ? `${p.vi} (${p.short})` : `${p.en} (${p.short})`,
            }))}
          />

          <Select
            placeholder={currentLang === 'vi' ? 'Trạng thái...' : 'Status...'}
            value={selectedStatus}
            onChange={setSelectedStatus}
            style={{ width: 140 }}
            allowClear
            dropdownStyle={{ borderRadius: 8 }}
          >
            <Select.Option value="new">{translate('statusNew', currentLang)}</Select.Option>
            <Select.Option value="learning">{translate('statusLearning', currentLang)}</Select.Option>
            <Select.Option value="mastered">{translate('statusMastered', currentLang)}</Select.Option>
          </Select>

          <Select
            value={sortBy}
            onChange={setSortBy}
            style={{ width: 175 }}
            dropdownStyle={{ borderRadius: 8 }}
            options={[
              { value: 'created_desc', label: `🕒 ${translate('sortNewest', currentLang)}` },
              { value: 'created_asc', label: `🕒 ${translate('sortOldest', currentLang)}` },
              { value: 'alpha_asc', label: `🔤 ${translate('sortAlphaAsc', currentLang)}` },
              { value: 'alpha_desc', label: `🔤 ${translate('sortAlphaDesc', currentLang)}` },
              { value: 'review_asc', label: `📅 ${translate('sortReviewAsc', currentLang)}` },
            ]}
          />
        </div>

        {filteredWords.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '48px 16px' }}>
            <div style={{
              width: 58,
              height: 58,
              borderRadius: 16,
              background: isDark ? 'rgba(99, 102, 241, 0.15)' : 'rgba(79, 70, 229, 0.08)',
              color: '#4f46e5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px auto',
              boxShadow: '0 4px 12px rgba(79, 70, 229, 0.15)'
            }}>
              <BookOpen size={28} />
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a', marginBottom: 6 }}>
              {searchText || selectedTags.length || selectedStatus
                ? (currentLang === 'vi' ? 'Không tìm thấy từ vựng phù hợp bộ lọc' : 'No vocabulary matching filters')
                : (currentLang === 'vi' ? 'Kho từ vựng của bạn đang trống' : 'Your vocabulary collection is empty')}
            </div>
            <p style={{ color: isDark ? '#94a3b8' : '#64748b', fontSize: 14, maxWidth: 460, margin: '0 auto 24px auto', lineHeight: 1.5 }}>
              {currentLang === 'vi'
                ? 'Bắt đầu tích lũy từ vựng ngay bằng cách thêm từ thủ công, dùng AI tạo bộ từ theo chủ đề, hoặc nhập tệp CSV:'
                : 'Start building your lexicon by adding words manually, generating curated topic packs with AI, or importing from CSV:'}
            </p>
            <Space wrap size="middle">
              <Button
                type="primary"
                icon={<Plus size={14} />}
                onClick={() => setIsModalOpen(true)}
                style={{ borderRadius: 8, height: 34, padding: '0 16px', fontSize: 13, fontWeight: 600, background: '#4f46e5', border: 'none' }}
              >
                {translate('btnAddNewWord', currentLang)}
              </Button>
              <Button
                icon={<Sparkles size={14} color="#8b5cf6" />}
                onClick={() => setIsAiGenModalOpen(true)}
                style={{
                  borderRadius: 8,
                  height: 34,
                  padding: '0 16px',
                  fontSize: 13,
                  fontWeight: 600,
                  borderColor: isDark ? 'rgba(139, 92, 246, 0.4)' : 'rgba(139, 92, 246, 0.35)',
                  background: isDark ? 'rgba(139, 92, 246, 0.15)' : 'rgba(139, 92, 246, 0.06)',
                  color: isDark ? '#c4b5fd' : '#8b5cf6'
                }}
              >
                {translate('aiVocabGenerateBtn', currentLang)}
              </Button>
            </Space>
          </div>
        ) : (
          <Table
            dataSource={filteredWords}
            columns={columns}
            rowKey="id"
            pagination={{ pageSize: 10, showSizeChanger: false }}
            style={{ background: 'transparent' }}
            className="premium-table"
            tableLayout="fixed"
            onRow={(record) => ({
              onClick: () => setDetailWord(record),
              style: { cursor: 'pointer' },
            })}
          />
        )}
      </div>

      {/* Modal Thêm Từ Mới */}
      <Modal
        title={<span style={{ fontWeight: 800, fontSize: 18, color: isDark ? '#f8fafc' : '#1e293b' }}>{translate('addWordTitle', currentLang)}</span>}
        open={isModalOpen}
        onCancel={() => setIsModalOpen(false)}
        onOk={() => form.submit()}
        okText={translate('btnSave', currentLang)}
        cancelText={translate('btnCancel', currentLang)}
        destroyOnClose
        okButtonProps={{ style: { borderRadius: 12, background: '#4f46e5' } }}
        cancelButtonProps={{ style: { borderRadius: 12 } }}
      >
        <Form form={form} layout="vertical" onFinish={handleAddWord}>
          <Form.Item label={translate('wordLabel', currentLang)} required>
            <Space.Compact style={{ width: '100%' }}>
              <Form.Item name="word" noStyle rules={[{ required: true, message: translate('inputWordFirst', currentLang) }]}>
                <Input placeholder="Ví dụ: implement" style={{ borderTopLeftRadius: 8, borderBottomLeftRadius: 8 }} />
              </Form.Item>
              <Button type="primary" style={{ background: '#8b5cf6', borderTopRightRadius: 8, borderBottomRightRadius: 8 }} icon={<Wand2 size={16} />} onClick={handleAutoFill} loading={isAutoFilling}>
                {translate('btnAutoFill', currentLang)}
              </Button>
            </Space.Compact>
          </Form.Item>
          <Form.Item name="phonetic" label={translate('phoneticLabel', currentLang)}>
            <Input placeholder="Ví dụ: /ɪm.plɪ.mənˈteɪ.ʃən/" style={{ borderRadius: 8 }} />
          </Form.Item>
          <Form.Item name="partOfSpeech" label={currentLang === 'vi' ? 'Loại từ (Danh / Động / Tính / Trạng...)' : 'Part of Speech'}>
            <Select
              allowClear
              placeholder={currentLang === 'vi' ? 'Chọn loại từ...' : 'Select part of speech...'}
              options={PART_OF_SPEECH_LIST.map(p => ({
                value: p.key,
                label: currentLang === 'vi' ? `${p.vi} (${p.short})` : `${p.en} (${p.short})`,
              }))}
            />
          </Form.Item>
          <Form.Item name="meaning" label={translate('meaningLabel', currentLang)} rules={[{ required: true, message: translate('meaningLabel', currentLang) }]}>
            <Input placeholder="Ví dụ: triển khai, thực thi" style={{ borderRadius: 8 }} />
          </Form.Item>
          <Form.Item name="description" label={translate('descriptionLabel', currentLang)}>
            <Input.TextArea rows={3} placeholder="Mô tả các nghĩa khác..." style={{ borderRadius: 8 }} />
          </Form.Item>
          <Form.Item name="example" label={translate('exampleLabel', currentLang)}>
            <Input.TextArea rows={2} placeholder="Ví dụ: We implemented the new system." style={{ borderRadius: 8 }} />
          </Form.Item>
          <Form.Item name="tags" label={translate('tagsLabel', currentLang)}>
            <Input placeholder="Ví dụ: it, verb, daily" style={{ borderRadius: 8 }} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Modal Chỉnh Sửa Từ Vựng */}
      <Modal
        title={<span style={{ fontWeight: 800, fontSize: 18, color: '#1e293b' }}>{translate('editWordTitle', currentLang)}</span>}
        open={isEditModalOpen}
        onCancel={() => { setIsEditModalOpen(false); setEditingWord(null); }}
        onOk={() => editForm.submit()}
        okText={translate('btnSaveEdit', currentLang)}
        cancelText={translate('btnCancel', currentLang)}
        okButtonProps={{ style: { borderRadius: 16, background: '#8b5cf6' } }}
        cancelButtonProps={{ style: { borderRadius: 16 } }}
      >
        <Form form={editForm} layout="vertical" onFinish={handleEditWord}>
          <Form.Item name="word" label={translate('wordLabel', currentLang)} rules={[{ required: true, message: translate('wordLabel', currentLang) }]}>
            <Input placeholder="Ví dụ: implement" style={{ borderRadius: 8 }} />
          </Form.Item>
          <Form.Item name="phonetic" label={translate('phoneticLabel', currentLang)}>
            <Input placeholder="Ví dụ: /ɪm.plɪ.mənˈteɪ.ʃən/" style={{ borderRadius: 8 }} />
          </Form.Item>
          <Form.Item name="partOfSpeech" label={currentLang === 'vi' ? 'Loại từ (Danh / Động / Tính / Trạng...)' : 'Part of Speech'}>
            <Select
              allowClear
              placeholder={currentLang === 'vi' ? 'Chọn loại từ...' : 'Select part of speech...'}
              options={PART_OF_SPEECH_LIST.map(p => ({
                value: p.key,
                label: currentLang === 'vi' ? `${p.vi} (${p.short})` : `${p.en} (${p.short})`,
              }))}
            />
          </Form.Item>
          <Form.Item name="meaning" label={translate('meaningLabel', currentLang)} rules={[{ required: true, message: translate('meaningLabel', currentLang) }]}>
            <Input placeholder="Ví dụ: triển khai, thực thi" style={{ borderRadius: 8 }} />
          </Form.Item>
          <Form.Item name="description" label={translate('descriptionLabel', currentLang)}>
            <Input.TextArea rows={3} placeholder="Mô tả..." style={{ borderRadius: 8 }} />
          </Form.Item>
          <Form.Item name="example" label={translate('exampleLabel', currentLang)}>
            <Input.TextArea rows={2} placeholder="Ví dụ: We implemented the new system." style={{ borderRadius: 8 }} />
          </Form.Item>
          <Form.Item name="tags" label={translate('tagsLabel', currentLang)}>
            <Input placeholder="Ví dụ: it, verb, daily" style={{ borderRadius: 8 }} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Modal Sinh Từ Vựng Theo Chủ Đề Với AI */}
      <Modal
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={20} color="#8b5cf6" />
            <span style={{ fontWeight: 800, fontSize: 18, color: '#1e293b' }}>
              {translate('aiVocabModalTitle', currentLang)}
            </span>
          </div>
        }
        open={isAiGenModalOpen}
        onCancel={() => setIsAiGenModalOpen(false)}
        footer={null}
        width={680}
      >
        <p style={{ color: '#64748b', fontSize: 13, margin: '8px 0 16px 0' }}>
          {translate('aiVocabModalDesc', currentLang)}
        </p>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>
              {translate('aiVocabTopicLabel', currentLang)}
            </span>
            <Input
              placeholder={translate('aiVocabTopicPlaceholder', currentLang)}
              value={aiTopic}
              onChange={(e) => setAiTopic(e.target.value)}
              onPressEnter={handleGenerateTopicWords}
              allowClear
              style={{ borderRadius: 8 }}
            />
          </div>
          <div style={{ width: 110 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>
              {translate('aiVocabCountLabel', currentLang)}
            </span>
            <Select
              value={aiCount}
              onChange={setAiCount}
              style={{ width: '100%' }}
              options={[
                { value: 3, label: '3 từ' },
                { value: 5, label: '5 từ' },
                { value: 8, label: '8 từ' },
                { value: 10, label: '10 từ' }
              ]}
            />
          </div>
          <div style={{ width: 120 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>
              {translate('aiVocabLevelLabel', currentLang)}
            </span>
            <Select
              value={aiLevel}
              onChange={setAiLevel}
              style={{ width: '100%' }}
              options={[
                { value: 'A2-B1', label: 'Cơ bản (A2-B1)' },
                { value: 'B1-B2', label: 'Trung cấp (B1-B2)' },
                { value: 'B2-C1', label: 'Nâng cao (B2-C1)' },
                { value: 'C1-C2', label: 'Bản xứ (C1-C2)' }
              ]}
            />
          </div>
        </div>

        {/* Suggestion tags for quick selection */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
          {['Data Engineering', 'System Architecture', 'Cloud & DevOps', 'IELTS Speaking 7.5', 'Job Interview', 'Daily Business Meetings', 'Machine Learning'].map(t => (
            <Tag 
              key={t}
              onClick={() => setAiTopic(t)}
              style={{ cursor: 'pointer', borderRadius: 12, fontSize: 11, background: aiTopic === t ? '#8b5cf6' : undefined, color: aiTopic === t ? '#fff' : undefined }}
            >
              {t}
            </Tag>
          ))}
        </div>

        <Button
          type="primary"
          block
          loading={isGeneratingWords}
          icon={<Sparkles size={16} />}
          onClick={handleGenerateTopicWords}
          style={{
            borderRadius: 8,
            fontWeight: 600,
            fontSize: 13.5,
            background: '#4f46e5',
            border: 'none',
            boxShadow: '0 2px 6px rgba(79, 70, 229, 0.2)',
            height: 36,
            marginBottom: 20
          }}
        >
          {translate('aiVocabGenerateBtn', currentLang)}
        </Button>

        {isGeneratingWords && (
          <div style={{ textAlign: 'center', padding: '30px 0' }}>
            <Spin size="large" />
            <div style={{ marginTop: 12, color: '#8b5cf6', fontWeight: 600 }}>
              {translate('aiVocabGenerating', currentLang)}
            </div>
          </div>
        )}

        {/* Generated Words List with Selection */}
        {generatedWords.length > 0 && !isGeneratingWords && (
          <div style={{ marginTop: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, padding: '0 4px' }}>
              <span style={{ fontWeight: 700, fontSize: 14, color: '#1e293b' }}>
                Danh sách từ vựng gợi ý ({selectedWordIndices.size}/{generatedWords.length} đã chọn):
              </span>
              <Button type="link" size="small" onClick={toggleSelectAll} style={{ padding: 0, fontWeight: 600 }}>
                {selectedWordIndices.size === generatedWords.length ? 'Bỏ chọn tất cả' : translate('aiVocabSelectAll', currentLang)}
              </Button>
            </div>

            <div style={{ maxHeight: 360, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, paddingRight: 4 }}>
              {generatedWords.map((item, idx) => {
                const isSelected = selectedWordIndices.has(idx);
                return (
                  <div
                    key={idx}
                    onClick={() => toggleSelectWord(idx)}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 12,
                      padding: 12,
                      borderRadius: 10,
                      border: `1px solid ${isSelected ? '#8b5cf6' : '#e2e8f0'}`,
                      background: isSelected ? 'rgba(139, 92, 246, 0.04)' : '#ffffff',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <Checkbox checked={isSelected} onChange={() => toggleSelectWord(idx)} style={{ marginTop: 2 }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 16, color: '#1e293b' }}>{item.word}</strong>
                        {item.phonetic && <span style={{ fontSize: 12, color: '#64748b', fontStyle: 'italic' }}>{item.phonetic}</span>}
                        {item.description && (
                          <span style={{ fontSize: 11, background: '#f1f5f9', color: '#475569', padding: '1px 6px', borderRadius: 4 }}>
                            {item.description}
                          </span>
                        )}
                        <Button
                          type="text"
                          size="small"
                          icon={<Volume2 size={13} color="#8b5cf6" />}
                          onClick={(e) => {
                            e.stopPropagation();
                            playAudio(item.word);
                          }}
                          style={{ padding: 2 }}
                        />
                      </div>
                      <div style={{ fontSize: 14, color: '#8b5cf6', fontWeight: 600, marginTop: 4 }}>
                        {item.meaning}
                      </div>
                      {item.example && (
                        <div style={{ fontSize: 12, color: '#64748b', fontStyle: 'italic', marginTop: 4, background: '#f8fafc', padding: '4px 8px', borderRadius: 6 }}>
                          "{item.example}"
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <Button
              type="primary"
              block
              icon={<Plus size={14} />}
              onClick={handleSaveGeneratedWords}
              disabled={selectedWordIndices.size === 0}
              style={{
                marginTop: 16,
                borderRadius: 8,
                fontWeight: 600,
                background: '#10b981',
                border: 'none',
                height: 36,
                fontSize: 13
              }}
            >
              {translate('aiVocabSaveSelected', currentLang, { count: selectedWordIndices.size })}
            </Button>
          </div>
        )}
      </Modal>

      {/* Drawer Chi Tiết Từ Vựng */}
      {(() => {
        const activeWord = detailWord ? (words.find((w) => w.id === detailWord.id) || detailWord) : null;
        return (
          <Drawer
            title={
              activeWord ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span className="font-lexical" style={{ fontSize: 20, fontWeight: 800, color: isDark ? '#f8fafc' : '#0f172a' }}>
                    {activeWord.word}
                  </span>
                  {activeWord.phonetic && (
                    <Text type="secondary" style={{ fontSize: 13, fontStyle: 'italic' }}>
                      {activeWord.phonetic}
                    </Text>
                  )}
                </div>
              ) : null
            }
            placement="right"
            width={440}
            open={Boolean(activeWord)}
            onClose={() => setDetailWord(null)}
            extra={
              activeWord && (
                <Space>
                  <Button
                    type="text"
                    shape="circle"
                    icon={<Volume2 size={16} color="#4f46e5" />}
                    onClick={() => playAudio(activeWord.word)}
                  />
                  <Button
                    type="text"
                    shape="circle"
                    icon={<Mic size={16} color={speakingWord === activeWord.word && isListening ? '#ef4444' : '#4f46e5'} />}
                    onClick={() => handleTestPronunciation(activeWord.word)}
                  />
                </Space>
              )
            }
          >
            {activeWord && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                {/* Status & SRS badges */}
                <Space wrap>
                  <Tag color={
                    activeWord.status === 'mastered' ? 'success' :
                    activeWord.status === 'reviewing' ? 'processing' :
                    activeWord.status === 'learning' ? 'warning' : 'default'
                  } style={{ borderRadius: 10, fontWeight: 600 }}>
                    {activeWord.status === 'mastered' ? translate('statusMastered', currentLang) :
                     activeWord.status === 'reviewing' ? translate('statusReviewing', currentLang) :
                     activeWord.status === 'learning' ? translate('statusLearning', currentLang) : translate('statusNew', currentLang)}
                  </Tag>
                  <Tag color="purple" style={{ borderRadius: 10, fontWeight: 600 }}>
                    Level {activeWord.review_level ?? 0}
                  </Tag>
                  {(activeWord.wrong_count || 0) > 0 && (
                    <Tag color="error" style={{ borderRadius: 10, fontWeight: 600 }}>
                      {currentLang === 'vi' ? `Sai ${activeWord.wrong_count} lần` : `Missed ${activeWord.wrong_count}x`}
                    </Tag>
                  )}
                </Space>

                {speakingWord === activeWord.word && speakingResult && (
                  <div style={{ fontSize: 13, fontWeight: 700, color: speakingResult.matched ? '#10b981' : '#ef4444' }}>
                    🎯 {speakingResult.score}% ({speakingResult.transcript})
                  </div>
                )}

                {/* Meaning & Description */}
                <div>
                  <Text type="secondary" style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>
                    {translate('tableMeaning', currentLang)}
                  </Text>
                  <div style={{ fontSize: 17, fontWeight: 700, color: isDark ? '#818cf8' : '#4f46e5', marginTop: 4 }}>
                    {activeWord.meaning}
                  </div>
                  {activeWord.description && (
                    <div style={{
                      marginTop: 8,
                      padding: '10px 12px',
                      borderRadius: 10,
                      fontSize: 13.5,
                      whiteSpace: 'pre-wrap',
                      color: isDark ? '#cbd5e1' : '#475569',
                      background: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc',
                      borderLeft: '3px solid #6366f1',
                    }}>
                      {activeWord.description}
                    </div>
                  )}
                </div>

                {/* Context & Example */}
                {(activeWord.contextSentence || activeWord.example) && (
                  <div>
                    <Text type="secondary" style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>
                      {currentLang === 'vi' ? 'Ngữ cảnh & Ví dụ' : 'Context & Example'}
                    </Text>
                    {activeWord.contextSentence && (
                      <div style={{
                        marginTop: 6,
                        padding: '10px 12px',
                        borderRadius: 10,
                        fontSize: 13.5,
                        fontStyle: 'italic',
                        color: isDark ? '#e2e8f0' : '#334155',
                        background: isDark ? 'rgba(139,92,246,0.1)' : 'rgba(139,92,246,0.06)',
                        borderLeft: '3px solid #8b5cf6',
                      }}>
                        "{activeWord.contextSentence}"
                      </div>
                    )}
                    {activeWord.example && activeWord.example !== activeWord.contextSentence && (
                      <div style={{ marginTop: 6, fontSize: 13.5, color: isDark ? '#cbd5e1' : '#475569', fontStyle: 'italic' }}>
                        • "{activeWord.example}"
                      </div>
                    )}
                    {activeWord.sourceUrl && (
                      <a
                        href={activeWord.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 12.5, color: '#6366f1' }}
                      >
                        <ExternalLink size={13} />
                        <span>{activeWord.sourceTitle || activeWord.sourceUrl}</span>
                      </a>
                    )}
                  </div>
                )}

                {/* Tags */}
                {(activeWord.tags || []).length > 0 && (
                  <div>
                    <Text type="secondary" style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', display: 'block', marginBottom: 6 }}>
                      {translate('tableTags', currentLang)}
                    </Text>
                    <Space wrap size={[6, 6]}>
                      {activeWord.tags.map((tag) => (
                        <Tag key={tag} color="purple" style={{ borderRadius: 12, margin: 0 }}>
                          #{tag}
                        </Tag>
                      ))}
                    </Space>
                  </div>
                )}

                {/* Dates */}
                <div style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: isDark ? 'rgba(255,255,255,0.03)' : '#f8fafc',
                  border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  fontSize: 13,
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: isDark ? '#94a3b8' : '#64748b', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Calendar size={14} /> {currentLang === 'vi' ? 'Ngày tạo:' : 'Created:'}
                    </span>
                    <span style={{ fontWeight: 600 }}>
                      {activeWord.created_at ? new Date(activeWord.created_at).toLocaleString(currentLang === 'vi' ? 'vi-VN' : 'en-US') : '-'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: isDark ? '#94a3b8' : '#64748b', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Calendar size={14} /> {translate('tableNextReview', currentLang)}:
                    </span>
                    <span style={{ fontWeight: 600 }}>
                      {activeWord.next_review ? new Date(activeWord.next_review).toLocaleDateString(currentLang === 'vi' ? 'vi-VN' : 'en-US') : '-'}
                    </span>
                  </div>
                </div>

                {/* Drawer Footer Actions */}
                <Space wrap style={{ marginTop: 8 }}>
                  {activeWord.status !== 'mastered' && (
                    <Button
                      type="primary"
                      icon={<CheckCircle2 size={15} />}
                      style={{ background: '#10b981', borderColor: '#10b981' }}
                      onClick={async () => {
                        await markWordMastered(activeWord.id);
                        message.success(currentLang === 'vi' ? 'Đã đánh dấu thành thạo!' : 'Marked as mastered!');
                      }}
                    >
                      {currentLang === 'vi' ? 'Đánh dấu đã thuộc' : 'Mark Mastered'}
                    </Button>
                  )}
                  <Button
                    icon={<Pencil size={15} />}
                    onClick={() => openEditModal(activeWord)}
                  >
                    {currentLang === 'vi' ? 'Chỉnh sửa' : 'Edit'}
                  </Button>
                  <Button
                    danger
                    icon={<Trash2 size={15} />}
                    onClick={() => {
                      setDetailWord(null);
                      handleDelete(activeWord.id);
                    }}
                  >
                    {currentLang === 'vi' ? 'Xóa' : 'Delete'}
                  </Button>
                </Space>
              </div>
            )}
          </Drawer>
        );
      })()}
    </div>
  );
};
