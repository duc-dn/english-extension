import React, { useEffect, useMemo, useState } from 'react';
import { 
  Sparkles, Check, Copy, X, ArrowRight, RefreshCw, 
  ChevronDown, ChevronUp, Volume2, Briefcase, 
  Zap, MessageSquare, CheckCheck, Lightbulb, Eye, EyeOff, Languages, GitCompare
} from 'lucide-react';
import type { WritingTone, WritingPolishResult, WritingMode } from '../lib/translator';
import { hasRuntimeError, isExtensionContextValid } from '../lib/extensionContext';
import { computeWordDiff, containsVietnamese } from '../lib/wordDiff';

interface ToneOption {
  id: WritingTone;
  label: string;
  sub: string;
  icon: React.ComponentType<{ size?: number; color?: string; style?: React.CSSProperties }>;
  accent: string;
  tooltip: string;
}

const TONES: ToneOption[] = [
  { 
    id: 'professional', 
    label: 'Công sở', 
    sub: 'Pro', 
    icon: Briefcase, 
    accent: '#818cf8', 
    tooltip: 'Lịch sự, trang trọng cho email, ticket & đối tác' 
  },
  { 
    id: 'concise', 
    label: 'Súc tích', 
    sub: 'Gọn', 
    icon: Zap, 
    accent: '#fbbf24', 
    tooltip: 'Ngắn gọn, trực diện cho Slack, PR, commit' 
  },
  { 
    id: 'casual', 
    label: 'Tự nhiên', 
    sub: 'Bản xứ', 
    icon: MessageSquare, 
    accent: '#34d399', 
    tooltip: 'Thân thiện, tự nhiên như người bản ngữ giao tiếp' 
  },
  { 
    id: 'grammar_only', 
    label: 'Ngữ pháp', 
    sub: 'Chuẩn', 
    icon: CheckCheck, 
    accent: '#38bdf8', 
    tooltip: 'Giữ nguyên câu từ, chỉ sửa lỗi ngữ pháp & chính tả' 
  },
];

export const WritingAssistantOverlay: React.FC = () => {
  const [enabled, setEnabled] = useState(true);
  const [themePref, setThemePref] = useState<'light' | 'dark' | 'system'>('system');
  const [activeEl, setActiveEl] = useState<HTMLElement | null>(null);
  const [fabPos, setFabPos] = useState<{ x: number; y: number } | null>(null);
  const [fabHovered, setFabHovered] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [writingMode, setWritingMode] = useState<WritingMode>('polish');
  const [tone, setTone] = useState<WritingTone>('professional');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<WritingPolishResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [showDiff, setShowDiff] = useState(true);
  const [loggedMistakeCount, setLoggedMistakeCount] = useState(0);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [customPrompt, setCustomPrompt] = useState('');

  const isDark = themePref === 'dark' || (
    themePref === 'system' &&
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  // VNPT AI brand palette for the web overlay
  const ui = useMemo(() => (isDark ? {
    bg: '#0B1742',
    bgSubtle: '#11225A',
    border: 'rgba(216, 226, 255, 0.14)',
    borderStrong: 'rgba(216, 226, 255, 0.22)',
    text: '#EEF3FF',
    textMuted: '#D8E2FF',
    primary: '#21C7F5',
    primarySolid: '#1E5BD6',
    primaryBg: 'rgba(33, 199, 245, 0.14)',
    emerald: '#34D399',
    emeraldBg: 'rgba(52, 211, 153, 0.14)',
    rose: '#F87171',
    roseBg: 'rgba(248, 113, 113, 0.14)',
    amber: '#FBBF24',
    amberBg: 'rgba(251, 191, 36, 0.14)',
    shadow: '0 20px 44px -10px rgba(4, 10, 30, 0.78), 0 0 0 1px rgba(216, 226, 255, 0.08)',
  } : {
    bg: '#FFFFFF',
    bgSubtle: '#F5F7FC',
    border: '#D9DEEC',
    borderStrong: '#BFC9E2',
    text: '#0A1430',
    textMuted: '#485081',
    primary: '#1E5BD6',
    primarySolid: '#1E5BD6',
    primaryBg: '#EAF1FF',
    emerald: '#059669',
    emeraldBg: '#ECFDF5',
    rose: '#DC2626',
    roseBg: '#FEF2F2',
    amber: '#D97706',
    amberBg: '#FFFBEB',
    shadow: '0 20px 44px -12px rgba(11, 31, 107, 0.18), 0 0 0 1px rgba(11, 31, 107, 0.06)',
  }), [isDark]);

  // Check setting from chrome sync storage
  useEffect(() => {
    if (isExtensionContextValid() && chrome.storage?.sync) {
      try {
        chrome.storage.sync.get({ enable_writing_assistant: true, theme: 'system' }, (items) => {
          if (hasRuntimeError()) return;
          setEnabled(items.enable_writing_assistant !== false);
          if (items.theme === 'light' || items.theme === 'dark' || items.theme === 'system') {
            setThemePref(items.theme);
          }
        });

        const onStorageChanged = (changes: any, area: string) => {
          if (!isExtensionContextValid()) return;
          if (area === 'sync' && changes.enable_writing_assistant !== undefined) {
            setEnabled(changes.enable_writing_assistant.newValue !== false);
          }
          if (area === 'sync' && changes.theme !== undefined) {
            setThemePref(changes.theme.newValue || 'system');
          }
        };
        chrome.storage.onChanged.addListener(onStorageChanged);
        return () => {
          try { chrome.storage.onChanged.removeListener(onStorageChanged); } catch { /* extension reloaded */ }
        };
      } catch { /* extension reloaded */ }
    }
  }, []);

  const isWritingTarget = (el: HTMLElement | null): boolean => {
    if (!el) return false;
    if (el.closest('#eng-ext-root')) return false;

    // Iframe editor (like Jira Visual, TinyMCE)
    if (el instanceof HTMLIFrameElement) return true;

    // Rich text / WYSIWYG editors
    if (el.isContentEditable) return true;

    // Textarea (comments, posts, descriptions)
    if (el instanceof HTMLTextAreaElement) {
      return !el.readOnly && !el.disabled;
    }

    // Single-line inputs: only true writing fields, ignore search/query/login/filter boxes
    if (el instanceof HTMLInputElement) {
      if (el.readOnly || el.disabled) return false;

      const type = (el.type || 'text').toLowerCase();
      // Only standard text inputs
      if (type !== 'text') return false;

      // Ignore searchbox, combobox, or role="search"
      const role = (el.getAttribute('role') || '').toLowerCase();
      if (['searchbox', 'search', 'combobox'].includes(role)) return false;

      // Ignore if inside a search form or search container (YouTube, Google, Amazon, etc.)
      if (el.closest('form[role="search"], [role="search"], ytd-searchbox, #search, #searchform, .search-container, .search-box')) {
        return false;
      }

      // Check name, id, placeholder, aria-label for search keywords
      const name = (el.name || '').toLowerCase();
      const id = (el.id || '').toLowerCase();
      const placeholder = (el.placeholder || '').toLowerCase();
      const ariaLabel = (el.getAttribute('aria-label') || '').toLowerCase();
      const className = (typeof el.className === 'string' ? el.className : '').toLowerCase();

      const searchTerms = ['search', 'tìm kiếm', 'tim kiem', 'query', 'keyword', 'filter'];
      if (searchTerms.some(term => 
        name.includes(term) || 
        id.includes(term) || 
        placeholder.includes(term) || 
        ariaLabel.includes(term) || 
        className.includes('search')
      )) {
        return false;
      }

      // Ignore credentials, numbers, codes
      const autocomplete = (el.autocomplete || '').toLowerCase();
      if (['username', 'current-password', 'new-password', 'one-time-code', 'tel', 'email'].includes(autocomplete)) {
        return false;
      }

      return true;
    }

    return false;
  };

  const getElementText = (el: HTMLElement): string => {
    if (el instanceof HTMLIFrameElement) {
      try {
        const doc = el.contentDocument;
        return doc?.body?.innerText || doc?.body?.textContent || '';
      } catch {
        return '';
      }
    }
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      return el.value || '';
    }
    if (el.isContentEditable) {
      return el.innerText || el.textContent || '';
    }
    return '';
  };

  const updateFabPosition = (el: HTMLElement) => {
    if (!isWritingTarget(el)) {
      setFabPos(null);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width < 100 || rect.height < 24) {
      setFabPos(null);
      return;
    }

    const text = getElementText(el);
    if (text.trim().length < 5) {
      setFabPos(null);
      return;
    }

    const isSingleLine = rect.height < 45;
    const posY = isSingleLine
      ? rect.top + Math.max(0, (rect.height - 26) / 2)
      : rect.bottom - 32;

    setFabPos({
      x: Math.max(10, rect.right - 34),
      y: Math.max(10, posY),
    });
  };

  useEffect(() => {
    if (!enabled) {
      setFabPos(null);
      setIsOpen(false);
      return;
    }

    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      if (!isWritingTarget(target)) {
        if (target !== activeEl) {
          setFabPos(null);
        }
        return;
      }

      setActiveEl(target);
      updateFabPosition(target);
    };

    const handleInput = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target && target === activeEl) {
        if (!isWritingTarget(target)) {
          setFabPos(null);
          return;
        }
        updateFabPosition(target);
      }
    };

    const handleScrollOrResize = () => {
      if (activeEl && !isOpen) {
        updateFabPosition(activeEl);
      }
    };

    const checkIframe = (iframe: HTMLIFrameElement) => {
      try {
        const doc = iframe.contentDocument;
        if (!doc || (iframe as any).__engAttached) return;
        (iframe as any).__engAttached = true;

        const onIframeFocus = () => {
          setActiveEl(iframe);
          updateFabPosition(iframe);
        };
        const onIframeInput = () => {
          if (activeEl === iframe) {
            updateFabPosition(iframe);
          }
        };

        doc.addEventListener('focusin', onIframeFocus);
        doc.addEventListener('input', onIframeInput);
        doc.addEventListener('keyup', onIframeInput);
      } catch {
        // Cross-origin iframe
      }
    };

    const attachIframes = () => {
      document.querySelectorAll('iframe').forEach(checkIframe);
    };

    attachIframes();
    const iframeObserver = new MutationObserver(() => attachIframes());
    iframeObserver.observe(document.body, { childList: true, subtree: true });

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('input', handleInput);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      iframeObserver.disconnect();
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('input', handleInput);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [enabled, activeEl, isOpen]);

  const handlePolish = (
    selectedTone: WritingTone = tone,
    promptText: string = customPrompt,
    selectedMode: WritingMode = writingMode
  ) => {
    if (!activeEl) return;
    const text = getElementText(activeEl);
    if (!text.trim()) return;

    setLoading(true);
    setErrorMsg('');
    setResult(null);
    setReplaced(false);
    setShowOriginal(false);
    setLoggedMistakeCount(0);
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
      setIsPlayingAudio(false);
    }

    if (isExtensionContextValid()) {
      try {
        chrome.runtime.sendMessage(
          {
            action: 'POLISH_WRITING',
            payload: {
              text,
              tone: selectedTone,
              customInstruction: promptText.trim() || undefined,
              mode: selectedMode,
            }
          },
          (res) => {
            setLoading(false);
            if (hasRuntimeError()) {
              setErrorMsg('Không thể kết nối tiện ích. Hãy F5 tải lại trang web.');
              return;
            }
            if (res && res.ok && res.result) {
              setResult(res.result);
              const corrections = Array.isArray(res.result.corrections) ? res.result.corrections : [];
              if (corrections.length > 0 && selectedMode === 'polish') {
                try {
                  chrome.runtime.sendMessage(
                    {
                      action: 'LOG_WRITING_MISTAKES',
                      payload: {
                        items: corrections.map((c: any) => ({
                          original: c.original,
                          replacement: c.replacement,
                          reason: c.reason,
                          category: c.category,
                          source: 'copilot',
                          exampleSentence: res.result.improvedText,
                        })),
                      },
                    },
                    (logRes) => {
                      if (!hasRuntimeError() && logRes?.ok && logRes.count > 0) {
                        setLoggedMistakeCount(logRes.count);
                      }
                    }
                  );
                } catch {
                  // Ignore background logging errors
                }
              }
            } else {
              setErrorMsg(res?.error || 'Không thể kết nối AI để nâng cấp câu văn.');
            }
          }
        );
      } catch {
        setLoading(false);
        setErrorMsg('Tiện ích đã cập nhật. Hãy F5 tải lại trang web.');
      }
    } else {
      setLoading(false);
      setErrorMsg('Tiện ích đã cập nhật. Hãy F5 tải lại trang web.');
    }
  };

  const openPolishModal = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const text = activeEl ? getElementText(activeEl) : '';
    const detectedMode: WritingMode = containsVietnamese(text) ? 'vi_to_en' : 'polish';
    setWritingMode(detectedMode);
    setShowDiff(detectedMode === 'polish');
    setIsOpen(true);
    handlePolish(tone, customPrompt, detectedMode);
  };

  const handleToneChange = (newTone: WritingTone) => {
    setTone(newTone);
    handlePolish(newTone, customPrompt, writingMode);
  };

  const handleModeChange = (newMode: WritingMode) => {
    setWritingMode(newMode);
    setShowDiff(newMode === 'polish');
    handlePolish(tone, customPrompt, newMode);
  };

  const handleSpeak = (text: string) => {
    if (!window.speechSynthesis) return;
    if (isPlayingAudio) {
      window.speechSynthesis.cancel();
      setIsPlayingAudio(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = 0.9;
    utterance.onstart = () => setIsPlayingAudio(true);
    utterance.onend = () => setIsPlayingAudio(false);
    utterance.onerror = () => setIsPlayingAudio(false);
    window.speechSynthesis.speak(utterance);
  };

  const handleReplaceText = () => {
    if (!activeEl || !result) return;
    const newText = result.improvedText;

    try {
      activeEl.focus();

      if (activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement) {
        const proto = activeEl instanceof HTMLInputElement
          ? window.HTMLInputElement.prototype
          : window.HTMLTextAreaElement.prototype;
        const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;

        if (nativeSetter) {
          nativeSetter.call(activeEl, newText);
        } else {
          activeEl.value = newText;
        }

        activeEl.dispatchEvent(new Event('input', { bubbles: true }));
        activeEl.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (activeEl.isContentEditable) {
        let replacedViaExec = false;
        try {
          const selection = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(activeEl);
          selection?.removeAllRanges();
          selection?.addRange(range);
          replacedViaExec = document.execCommand('insertText', false, newText);
        } catch {
          replacedViaExec = false;
        }

        if (!replacedViaExec) {
          activeEl.innerText = newText;
          activeEl.dispatchEvent(new Event('input', { bubbles: true }));
        }
      } else if (activeEl instanceof HTMLIFrameElement) {
        try {
          const doc = activeEl.contentDocument;
          if (doc && doc.body) {
            const body = doc.body;
            body.focus();
            let replacedViaExec = false;
            try {
              const win = doc.defaultView || window;
              const selection = win.getSelection();
              const range = doc.createRange();
              range.selectNodeContents(body);
              selection?.removeAllRanges();
              selection?.addRange(range);
              replacedViaExec = doc.execCommand('insertText', false, newText);
            } catch {
              replacedViaExec = false;
            }

            if (!replacedViaExec) {
              body.innerText = newText;
              body.dispatchEvent(new Event('input', { bubbles: true }));
            }
          }
        } catch (err) {
          console.warn('Replace text in iframe error:', err);
        }
      }
    } catch (err) {
      console.warn('Replace text error:', err);
    }

    setReplaced(true);
    setTimeout(() => {
      setIsOpen(false);
      setFabPos(null);
    }, 600);
  };

  const handleCopy = () => {
    if (!result) return;
    navigator.clipboard.writeText(result.improvedText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  // Keyboard navigation & shortcuts inside modal
  useEffect(() => {
    if (!isOpen) {
      if (isPlayingAudio && window.speechSynthesis) {
        window.speechSynthesis.cancel();
        setIsPlayingAudio(false);
      }
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const isInputActive = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;
      if (isInputActive) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setIsOpen(false);
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        setIsOpen(false);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleReplaceText();
      } else if ((e.metaKey || e.ctrlKey) && (e.key === 'c' || e.key === 'C')) {
        handleCopy();
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === '1') handleToneChange('professional');
        else if (e.key === '2') handleToneChange('concise');
        else if (e.key === '3') handleToneChange('casual');
        else if (e.key === '4') handleToneChange('grammar_only');
        else if (e.key === 'p' || e.key === 'P') {
          if (result) handleSpeak(result.improvedText);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, result, tone, isPlayingAudio, customPrompt]);

  if (!enabled) return null;

  const currentToneObj = TONES.find((t) => t.id === tone) || TONES[0];

  return (
    <>
      {/* Self-contained styling for animations and isolation */}
      <style>{`
        @keyframes engFabGlow {
          0%, 100% {
            box-shadow: 0 0 0 0 rgba(99, 102, 241, 0.4), 0 4px 12px rgba(79, 70, 229, 0.4);
          }
          50% {
            box-shadow: 0 0 0 5px rgba(99, 102, 241, 0.15), 0 6px 16px rgba(79, 70, 229, 0.6);
          }
        }
        @keyframes engModalIn {
          from {
            opacity: 0;
            transform: translateY(12px) scale(0.96);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        @keyframes engSoundPulse {
          0%, 100% { height: 4px; }
          50% { height: 13px; }
        }
        @keyframes engSpin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .eng-spin-fast {
          animation: engSpin 0.8s linear infinite;
        }
      `}</style>

      {/* Floating Action Badge on Active Input — Editorial Cobalt */}
      {fabPos && !isOpen && (
        <div
          onClick={openPolishModal}
          onMouseEnter={() => setFabHovered(true)}
          onMouseLeave={() => setFabHovered(false)}
          style={{
            position: 'fixed',
            left: fabPos.x,
            top: fabPos.y,
            zIndex: 2147483646,
            width: 26,
            height: 26,
            borderRadius: '50%',
            background: '#1E5BD6',
            color: '#FFFFFF',
            cursor: 'pointer',
            boxShadow: '0 4px 12px rgba(30, 91, 214, 0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            userSelect: 'none',
            transform: fabHovered ? 'scale(1.1)' : 'scale(1)',
            transition: 'transform 0.16s ease, box-shadow 0.16s ease',
            border: '1px solid rgba(255, 255, 255, 0.25)',
            boxSizing: 'border-box',
          }}
          title="AI Writing Copilot — Sửa tiếng Anh hoặc dịch Việt → Anh"
        >
          <Sparkles size={13} color="#FFFFFF" />
        </div>
      )}

      {/* Floating Writing Polish Modal — Editorial Studio */}
      {isOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            right: 24,
            bottom: 24,
            width: 392,
            maxHeight: '86vh',
            overflowY: 'auto',
            background: ui.bg,
            border: `1px solid ${ui.border}`,
            borderRadius: 16,
            boxShadow: ui.shadow,
            zIndex: 2147483647,
            padding: 16,
            color: ui.text,
            fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
            fontSize: 12,
            lineHeight: 1.5,
            animation: 'engModalIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
            boxSizing: 'border-box',
          }}
        >
          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 7,
                  background: ui.primaryBg,
                  border: `1px solid ${ui.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Sparkles size={13} color={ui.primary} />
              </div>
              <div style={{ fontSize: 13, fontWeight: 700, color: ui.text, letterSpacing: '-0.01em', display: 'flex', alignItems: 'center', gap: 6 }}>
                Writing Copilot
                <span style={{ 
                  fontSize: 10, 
                  fontWeight: 600, 
                  color: ui.primary, 
                  background: ui.primaryBg,
                  padding: '1px 6px',
                  borderRadius: 999,
                }}>
                  {writingMode === 'vi_to_en' ? 'Việt → Anh' : currentToneObj.sub}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 10, color: ui.textMuted, fontWeight: 500 }}>Esc</span>
              <div 
                onClick={() => setIsOpen(false)}
                style={{ 
                  cursor: 'pointer', 
                  color: ui.textMuted, 
                  padding: 4, 
                  display: 'flex',
                  borderRadius: 6,
                }}
                title="Đóng (Esc)"
              >
                <X size={15} />
              </div>
            </div>
          </div>

          {/* Mode Switcher: Polish EN vs VI -> EN */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 4,
            marginBottom: 10,
            background: ui.bgSubtle,
            border: `1px solid ${ui.border}`,
            padding: 3,
            borderRadius: 9,
          }}>
            <button
              type="button"
              onClick={() => handleModeChange('polish')}
              disabled={loading}
              style={{
                background: writingMode === 'polish' ? ui.bg : 'transparent',
                color: writingMode === 'polish' ? ui.primary : ui.textMuted,
                border: writingMode === 'polish' ? `1px solid ${ui.border}` : '1px solid transparent',
                borderRadius: 6,
                padding: '5px 8px',
                fontSize: 11,
                fontWeight: writingMode === 'polish' ? 700 : 500,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
              }}
            >
              <Sparkles size={11} />
              <span>Sửa tiếng Anh</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('vi_to_en')}
              disabled={loading}
              style={{
                background: writingMode === 'vi_to_en' ? ui.bg : 'transparent',
                color: writingMode === 'vi_to_en' ? ui.primary : ui.textMuted,
                border: writingMode === 'vi_to_en' ? `1px solid ${ui.border}` : '1px solid transparent',
                borderRadius: 6,
                padding: '5px 8px',
                fontSize: 11,
                fontWeight: writingMode === 'vi_to_en' ? 700 : 500,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
              }}
            >
              <Languages size={11} />
              <span>Việt → Anh</span>
            </button>
          </div>

          {/* Tone Selector */}
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(4, 1fr)', 
            gap: 4, 
            marginBottom: 10,
            background: ui.bgSubtle,
            border: `1px solid ${ui.border}`,
            padding: 3,
            borderRadius: 9
          }}>
            {TONES.map((t, idx) => {
              const Icon = t.icon;
              const isSelected = tone === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => handleToneChange(t.id)}
                  disabled={loading}
                  style={{
                    background: isSelected ? ui.primarySolid : 'transparent',
                    color: isSelected ? '#FFFFFF' : ui.textMuted,
                    border: 'none',
                    borderRadius: 6,
                    padding: '6px 4px',
                    fontSize: 10.5,
                    fontWeight: isSelected ? 600 : 500,
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 3,
                    transition: 'all 0.15s ease',
                  }}
                  title={`${t.label}: ${t.tooltip} (Phím [${idx + 1}])`}
                >
                  <Icon size={12} color={isSelected ? '#FFFFFF' : ui.textMuted} />
                  <span style={{ lineHeight: 1 }}>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Custom Prompt Input Bar */}
          <div style={{ marginBottom: 10 }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              background: ui.bgSubtle,
              border: `1px solid ${customPrompt.trim() ? ui.primary : ui.border}`,
              borderRadius: 8,
              padding: '3px 6px 3px 9px',
            }}>
              <Sparkles size={12} color={customPrompt.trim() ? ui.primary : ui.textMuted} style={{ flexShrink: 0 }} />
              <input
                type="text"
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    handlePolish(tone, customPrompt, writingMode);
                  }
                }}
                placeholder="Yêu cầu riêng (vd: thêm cảm ơn, deadline, lịch thiệp hơn...)"
                style={{
                  flex: 1,
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  color: ui.text,
                  fontSize: 11,
                  fontFamily: 'inherit',
                  padding: '4px 0',
                }}
              />
              {customPrompt && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomPrompt('');
                    handlePolish(tone, '', writingMode);
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: ui.textMuted,
                    cursor: 'pointer',
                    padding: 2,
                    display: 'flex',
                    borderRadius: 4,
                  }}
                  title="Xóa yêu cầu riêng"
                >
                  <X size={12} />
                </button>
              )}
              <button
                type="button"
                onClick={() => handlePolish(tone, customPrompt, writingMode)}
                disabled={loading}
                style={{
                  background: customPrompt.trim() ? ui.primarySolid : ui.border,
                  border: 'none',
                  color: customPrompt.trim() ? '#FFFFFF' : ui.textMuted,
                  borderRadius: 5,
                  padding: '4px 7px',
                  cursor: loading ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                }}
                title="Gửi yêu cầu (Enter)"
              >
                <ArrowRight size={11} />
              </button>
            </div>
          </div>

          {/* Body Content */}
          {loading ? (
            <div style={{ 
              padding: '26px 16px', 
              textAlign: 'center', 
              background: ui.bgSubtle,
              border: `1px solid ${ui.border}`,
              borderRadius: 12,
              marginBottom: 8
            }}>
              <RefreshCw size={18} color={ui.primary} className="eng-spin-fast" style={{ margin: '0 auto 8px auto', display: 'block' }} />
              <div style={{ fontSize: 12, fontWeight: 600, color: ui.text }}>
                {writingMode === 'vi_to_en' ? 'Đang chuyển sang tiếng Anh...' : 'Đang biên tập câu văn...'}
              </div>
              <div style={{ fontSize: 11, color: ui.textMuted, marginTop: 3 }}>
                Phong cách: <span style={{ color: ui.primary, fontWeight: 600 }}>{currentToneObj.label}</span>
              </div>
            </div>
          ) : errorMsg ? (
            <div style={{ 
              background: ui.roseBg, 
              border: `1px solid ${ui.rose}40`, 
              borderRadius: 10, 
              padding: '10px 12px', 
              color: ui.rose,
              fontSize: 11.5,
              marginBottom: 8,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8
            }}>
              <div style={{ flex: 1 }}>{errorMsg}</div>
              <button
                onClick={() => handlePolish(tone, customPrompt, writingMode)}
                style={{
                  background: ui.rose,
                  border: 'none',
                  color: '#FFFFFF',
                  borderRadius: 6,
                  padding: '4px 9px',
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 600,
                  whiteSpace: 'nowrap'
                }}
              >
                Thử lại
              </button>
            </div>
          ) : result ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* Polished Result Showcase Card */}
              <div style={{ 
                background: ui.bgSubtle, 
                border: `1px solid ${ui.border}`, 
                borderRadius: 12, 
                padding: '12px 14px',
              }}>
                {/* Meta Bar */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 6 }}>
                  <span style={{ 
                    fontSize: 10.5, 
                    fontWeight: 600, 
                    color: showOriginal ? ui.amber : ui.primary,
                    background: showOriginal ? ui.amberBg : ui.primaryBg,
                    padding: '2px 7px',
                    borderRadius: 6,
                  }}>
                    {showOriginal
                      ? 'Câu gốc'
                      : writingMode === 'vi_to_en'
                        ? `Việt → Anh · ${currentToneObj.label}`
                        : `Chuẩn ${currentToneObj.label}`}
                  </span>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    {writingMode === 'polish' && !showOriginal && (
                      <button
                        onClick={() => setShowDiff(!showDiff)}
                        style={{
                          background: showDiff ? ui.primaryBg : ui.bg,
                          border: `1px solid ${showDiff ? ui.primary + '50' : ui.border}`,
                          color: showDiff ? ui.primary : ui.textMuted,
                          borderRadius: 6,
                          padding: '3px 6px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 3,
                          fontSize: 10,
                          fontWeight: 600,
                        }}
                        title="Bật/tắt so sánh từng từ"
                      >
                        <GitCompare size={11} />
                        <span>{showDiff ? 'Diff' : 'Sạch'}</span>
                      </button>
                    )}

                    <button
                      onClick={() => handleSpeak(showOriginal ? result.originalText : result.improvedText)}
                      style={{
                        background: isPlayingAudio ? ui.primaryBg : ui.bg,
                        border: `1px solid ${isPlayingAudio ? ui.primary : ui.border}`,
                        color: isPlayingAudio ? ui.primary : ui.textMuted,
                        borderRadius: 6,
                        padding: '3px 6px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 3,
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                      title="Nghe phát âm (Phím P)"
                    >
                      <Volume2 size={11} />
                      <span>{isPlayingAudio ? 'Dừng' : 'Nghe'}</span>
                    </button>

                    <button
                      onClick={() => setShowOriginal(!showOriginal)}
                      style={{
                        background: showOriginal ? ui.amberBg : ui.bg,
                        border: `1px solid ${showOriginal ? ui.amber : ui.border}`,
                        color: showOriginal ? ui.amber : ui.textMuted,
                        borderRadius: 6,
                        padding: '3px 6px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 3,
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                      title={showOriginal ? 'Xem bản sửa' : 'Xem câu gốc'}
                    >
                      {showOriginal ? <EyeOff size={11} /> : <Eye size={11} />}
                    </button>

                    <button
                      onClick={() => handlePolish(tone, customPrompt, writingMode)}
                      style={{
                        background: ui.bg,
                        border: `1px solid ${ui.border}`,
                        color: ui.textMuted,
                        borderRadius: 6,
                        padding: '3px 5px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                      title="Tạo phương án khác"
                    >
                      <RefreshCw size={11} />
                    </button>
                  </div>
                </div>

                {/* The Sentence Text (Editorial Serif + Optional Inline Word Diff) */}
                <div style={{ 
                  fontFamily: "'Lora', Georgia, 'Times New Roman', serif",
                  fontSize: 14.5, 
                  color: ui.text, 
                  fontWeight: 500, 
                  lineHeight: 1.6,
                  userSelect: 'text',
                  fontStyle: showOriginal ? 'italic' : 'normal'
                }}>
                  {showOriginal ? (
                    result.originalText
                  ) : showDiff && writingMode === 'polish' ? (
                    computeWordDiff(result.originalText, result.improvedText).map((tok, i) => {
                      if (tok.type === 'delete') {
                        return (
                          <span
                            key={i}
                            style={{
                              background: ui.roseBg,
                              color: ui.rose,
                              textDecoration: 'line-through',
                              padding: '1px 3px',
                              borderRadius: 4,
                              marginRight: 2,
                            }}
                          >
                            {tok.text}
                          </span>
                        );
                      }
                      if (tok.type === 'insert') {
                        return (
                          <span
                            key={i}
                            style={{
                              background: ui.emeraldBg,
                              color: ui.emerald,
                              fontWeight: 600,
                              padding: '1px 3px',
                              borderRadius: 4,
                            }}
                          >
                            {tok.text}
                          </span>
                        );
                      }
                      return <span key={i}>{tok.text}</span>;
                    })
                  ) : (
                    result.improvedText
                  )}
                </div>

                {/* Action Toolbar */}
                <div style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'space-between', 
                  gap: 6,
                  marginTop: 10,
                  paddingTop: 8,
                  borderTop: `1px solid ${ui.border}`
                }}>
                  <div style={{ fontSize: 10, color: ui.textMuted }}>
                    {loggedMistakeCount > 0 && (
                      <span style={{ color: ui.emerald, fontWeight: 600 }}>
                        Đã lưu {loggedMistakeCount} lỗi vào Sổ lỗi sai
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      onClick={handleCopy}
                      style={{
                        background: copied ? ui.emeraldBg : ui.bg,
                        color: copied ? ui.emerald : ui.textMuted,
                        border: `1px solid ${copied ? ui.emerald : ui.border}`,
                        borderRadius: 7,
                        padding: '5px 9px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                      title="Sao chép (⌘C / Ctrl+C)"
                    >
                      {copied ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copied ? 'Đã chép' : 'Chép'}</span>
                    </button>

                    <button
                      onClick={handleReplaceText}
                      style={{
                        background: replaced ? ui.emerald : ui.primarySolid,
                        color: '#FFFFFF',
                        border: 'none',
                        borderRadius: 7,
                        padding: '5px 11px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                      title="Thay thế vào ô nhập (Enter)"
                    >
                      <Check size={12} strokeWidth={2.5} />
                      <span>{replaced ? 'Đã thay' : 'Thay thế ↵'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Collapsible Details */}
              {((result.corrections && result.corrections.length > 0) || result.explanation) && (
                <div style={{ borderTop: `1px solid ${ui.border}`, paddingTop: 8 }}>
                  <div
                    onClick={() => setShowDetails(!showDetails)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      fontSize: 11,
                      color: ui.textMuted,
                      padding: '4px 6px',
                      borderRadius: 6,
                      userSelect: 'none',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ 
                        background: ui.primaryBg, 
                        color: ui.primary, 
                        padding: '1px 6px', 
                        borderRadius: 999, 
                        fontSize: 10, 
                        fontWeight: 700 
                      }}>
                        {result.corrections?.length || 1}
                      </span>
                      <span style={{ fontWeight: 600, color: ui.text }}>
                        {result.corrections?.length ? `Xem ${result.corrections.length} điểm sửa & giải thích` : 'Xem giải thích'}
                      </span>
                    </div>
                    {showDetails ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </div>

                  {showDetails && (
                    <div style={{ 
                      display: 'flex', 
                      flexDirection: 'column', 
                      gap: 6, 
                      marginTop: 8, 
                      maxHeight: 180, 
                      overflowY: 'auto',
                    }}>
                      {result.corrections?.map((corr, idx) => (
                        <div 
                          key={idx} 
                          style={{ 
                            background: ui.bgSubtle, 
                            border: `1px solid ${ui.border}`,
                            padding: '8px 10px', 
                            borderRadius: 8, 
                            fontSize: 11 
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                            <span style={{ 
                              color: ui.rose, 
                              textDecoration: 'line-through',
                              background: ui.roseBg,
                              padding: '1px 5px',
                              borderRadius: 4
                            }}>
                              {corr.original}
                            </span>
                            <ArrowRight size={10} color={ui.textMuted} />
                            <span style={{ 
                              color: ui.emerald, 
                              fontWeight: 600,
                              background: ui.emeraldBg,
                              padding: '1px 5px',
                              borderRadius: 4
                            }}>
                              {corr.replacement}
                            </span>
                          </div>
                          <div style={{ color: ui.textMuted, fontSize: 10.5, lineHeight: 1.4 }}>
                            {corr.reason}
                          </div>
                        </div>
                      ))}

                      {result.explanation && (
                        <div style={{ 
                          fontSize: 11, 
                          color: ui.text, 
                          background: ui.primaryBg,
                          padding: '8px 10px', 
                          borderRadius: 8, 
                          borderLeft: `3px solid ${ui.primary}`,
                          lineHeight: 1.45,
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 6
                        }}>
                          <Lightbulb size={13} color={ui.amber} style={{ flexShrink: 0, marginTop: 2 }} />
                          <div>{result.explanation}</div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div style={{ 
                padding: '2px', 
                fontSize: 10, 
                color: ui.textMuted, 
                display: 'flex', 
                justifyContent: 'space-between',
                alignItems: 'center'
              }}>
                <span>Phím [1-4]: Đổi tone</span>
                <span>[Enter]: Thay thế</span>
                <span>[P]: Nghe</span>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </>
  );
};
