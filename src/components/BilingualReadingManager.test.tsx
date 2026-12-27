import { describe, expect, it, beforeEach } from 'vitest';
import {
  collectTranslatableBlocks,
  extractReadablePageContent,
  clearBilingualBlocks,
} from './BilingualReadingManager';

describe('BilingualReadingManager helpers', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.title = 'Engineering Blog — Distributed Systems';
  });

  it('collects readable article blocks and skips nav, footer, code, short text, and extension root', () => {
    document.body.innerHTML = `
      <nav><p>Navigation links that should never be translated even if long enough.</p></nav>
      <main>
        <article>
          <h2>Understanding Eventual Consistency in Modern Databases</h2>
          <p>Short text.</p>
          <p>Eventual consistency guarantees that if no new updates are made to a given data item, all accesses will eventually return the last updated value.</p>
          <pre><code>const x = "this code block should never be translated by bilingual mode";</code></pre>
          <ul>
            <li>Distributed systems trade strong consistency for higher availability during network partitions.</li>
          </ul>
        </article>
      </main>
      <footer><p>Copyright notice that is long enough to exceed thirty five characters easily.</p></footer>
      <div id="eng-ext-root"><p>Extension internal UI paragraph that must be ignored completely.</p></div>
    `;

    const blocks = collectTranslatableBlocks(document);
    const texts = blocks.map(el => el.textContent?.trim());
    expect(texts).toHaveLength(3);
    expect(texts[0]).toContain('Understanding Eventual Consistency');
    expect(texts[1]).toContain('Eventual consistency guarantees');
    expect(texts[2]).toContain('Distributed systems trade');
  });

  it('extracts clean readable page content capped at maxLength', () => {
    document.body.innerHTML = `
      <article>
        <p>${'Hello world. '.repeat(1000)}</p>
      </article>
    `;
    const extracted = extractReadablePageContent(document, 500);
    expect(extracted.title).toBe('Engineering Blog — Distributed Systems');
    expect(extracted.content.length).toBeLessThanOrEqual(500);
    expect(extracted.content).toContain('Hello world.');
  });

  it('removes all injected .eng-bilingual-block nodes cleanly on clear', () => {
    document.body.innerHTML = `
      <article>
        <p data-eng-bilingual="1">Original paragraph</p>
        <div class="eng-bilingual-block">Bản dịch 1</div>
        <p data-eng-bilingual="1">Second paragraph</p>
        <div class="eng-bilingual-block">Bản dịch 2</div>
      </article>
    `;

    clearBilingualBlocks(document);
    expect(document.querySelectorAll('.eng-bilingual-block')).toHaveLength(0);
    expect(document.querySelectorAll('[data-eng-bilingual]')).toHaveLength(0);
  });
});
