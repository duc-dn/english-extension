import React, { useEffect, useRef, useState } from 'react';
import { Languages, X } from 'lucide-react';
import { hasRuntimeError, isExtensionContextValid } from '../lib/extensionContext';

const EXCLUDED_ANCESTORS = 'nav, footer, header, aside, pre, code, script, style, noscript, svg, button, input, textarea, select, #eng-ext-root, .eng-bilingual-block';

export function collectTranslatableBlocks(doc: Document = document): HTMLElement[] {
  const container =
    doc.querySelector('article') ||
    doc.querySelector('main') ||
    doc.querySelector('[role="main"]') ||
    doc.body;
  if (!container) return [];

  const candidates = Array.from(container.querySelectorAll<HTMLElement>('p, h2, h3, li, blockquote'));
  const seen = new Set<HTMLElement>();
  const results: HTMLElement[] = [];

  for (const el of candidates) {
    if (seen.has(el)) continue;
    if (el.closest(EXCLUDED_ANCESTORS)) continue;
    if (el.isContentEditable) continue;
    if (el.querySelector('p, blockquote')) continue; // avoid duplicating container + child

    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text.length < 35) continue;
    // Skip blocks that look like pure code or URLs
    if (/^https?:\/\/\S+$/.test(text)) continue;

    seen.add(el);
    results.push(el);
  }

  return results;
}

export function extractReadablePageContent(
  doc: Document = document,
  maxLength = 7500
): { title: string; url: string; content: string } {
  const blocks = collectTranslatableBlocks(doc);
  let text = blocks
    .map(el => (el.textContent || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');

  if (!text && doc.body) {
    text = (doc.body.innerText || doc.body.textContent || '').replace(/\s+/g, ' ').trim();
  }

  return {
    title: doc.title || '',
    url: typeof window !== 'undefined' ? window.location.href : '',
    content: text.slice(0, maxLength),
  };
}

export function clearBilingualBlocks(doc: Document = document): void {
  doc.querySelectorAll('.eng-bilingual-block').forEach(node => node.remove());
  doc.querySelectorAll('[data-eng-bilingual]').forEach(el => {
    el.removeAttribute('data-eng-bilingual');
  });
}

function createTranslationNode(initialText: string, isLoading: boolean): HTMLDivElement {
  const div = document.createElement('div');
  div.className = 'eng-bilingual-block';
  div.setAttribute('data-eng-bilingual-node', '1');
  div.style.cssText = [
    'margin: 6px 0 12px 0',
    'padding: 7px 12px',
    'border-left: 2.5px solid #1E5BD6',
    'background: rgba(30, 91, 214, 0.06)',
    'color: inherit',
    'opacity: 0.86',
    'font-size: 0.92em',
    'line-height: 1.55',
    'border-radius: 0 8px 8px 0',
    "font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
    'font-style: normal',
    'transition: opacity 0.2s ease',
  ].join(';');
  div.textContent = initialText;
  if (isLoading) {
    div.style.opacity = '0.55';
    div.style.fontStyle = 'italic';
  }
  return div;
}

export const BilingualReadingManager: React.FC = () => {
  const [active, setActive] = useState(false);
  const [translatedCount, setTranslatedCount] = useState(0);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const activeRef = useRef(false);

  const stopBilingual = () => {
    activeRef.current = false;
    setActive(false);
    setTranslatedCount(0);
    if (observerRef.current) {
      observerRef.current.disconnect();
      observerRef.current = null;
    }
    clearBilingualBlocks(document);
  };

  const translateBlock = (el: HTMLElement) => {
    if (!activeRef.current) return;
    if (el.getAttribute('data-eng-bilingual') === 'done' || el.getAttribute('data-eng-bilingual') === 'loading') {
      return;
    }
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text.length < 35) return;

    el.setAttribute('data-eng-bilingual', 'loading');
    const holder = createTranslationNode('Đang dịch...', true);
    el.insertAdjacentElement('afterend', holder);

    if (!isExtensionContextValid()) {
      holder.remove();
      el.removeAttribute('data-eng-bilingual');
      return;
    }

    try {
      chrome.runtime.sendMessage(
        { action: 'TRANSLATE_BILINGUAL_BLOCK', payload: { text } },
        (res) => {
          if (!activeRef.current) {
            holder.remove();
            return;
          }
          if (hasRuntimeError() || !res?.ok || !res.translated) {
            holder.remove();
            el.removeAttribute('data-eng-bilingual');
            return;
          }
          holder.textContent = res.translated;
          holder.style.opacity = '0.88';
          holder.style.fontStyle = 'normal';
          el.setAttribute('data-eng-bilingual', 'done');
          setTranslatedCount(prev => prev + 1);
        }
      );
    } catch {
      holder.remove();
      el.removeAttribute('data-eng-bilingual');
    }
  };

  const startBilingual = () => {
    clearBilingualBlocks(document);
    activeRef.current = true;
    setActive(true);
    setTranslatedCount(0);

    const blocks = collectTranslatableBlocks(document);
    if (blocks.length === 0) return;

    if (typeof IntersectionObserver === 'undefined') {
      blocks.slice(0, 15).forEach(translateBlock);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const target = entry.target as HTMLElement;
            observer.unobserve(target);
            translateBlock(target);
          }
        }
      },
      { rootMargin: '180px 0px' }
    );

    observerRef.current = observer;
    blocks.forEach(block => observer.observe(block));
  };

  const toggleBilingual = () => {
    if (activeRef.current) {
      stopBilingual();
    } else {
      startBilingual();
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyB') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement | null)?.isContentEditable) {
          return;
        }
        e.preventDefault();
        toggleBilingual();
      }
    };

    const onMessage = (request: any, _sender: any, sendResponse: (res: any) => void) => {
      if (request?.action === 'TOGGLE_BILINGUAL_READING') {
        toggleBilingual();
        sendResponse({ ok: true, active: activeRef.current });
        return true;
      }
      if (request?.action === 'GET_BILINGUAL_STATE') {
        sendResponse({ ok: true, active: activeRef.current });
        return true;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    if (isExtensionContextValid() && chrome.runtime?.onMessage) {
      chrome.runtime.onMessage.addListener(onMessage);
    }

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (isExtensionContextValid() && chrome.runtime?.onMessage) {
        try {
          chrome.runtime.onMessage.removeListener(onMessage);
        } catch {
          // ignore
        }
      }
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
    };
  }, []);

  if (!active) return null;

  return (
    <div
      style={{
        position: 'fixed',
        left: 20,
        bottom: 20,
        zIndex: 2147483645,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '7px 12px',
        borderRadius: 999,
        background: '#0B1F6B',
        color: '#D8E2FF',
        border: '1px solid rgba(216, 226, 255, 0.18)',
        boxShadow: '0 10px 26px rgba(11, 31, 107, 0.35)',
        fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
        fontSize: 12,
        fontWeight: 600,
      }}
    >
      <Languages size={14} color="#21C7F5" />
      <span>Đọc song ngữ ({translatedCount} đoạn)</span>
      <button
        type="button"
        onClick={stopBilingual}
        title="Tắt chế độ song ngữ (Alt+B)"
        style={{
          background: 'rgba(255, 255, 255, 0.1)',
          border: 'none',
          color: '#F3F5F8',
          borderRadius: '50%',
          width: 20,
          height: 20,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          padding: 0,
        }}
      >
        <X size={12} />
      </button>
    </div>
  );
};
