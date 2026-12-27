# English Extension — Editorial Studio Redesign & Reading/Writing/Practice Upgrade

**Date:** 2026-12-27  
**Status:** Approved  
**Selected Approach:** Approach B — Comprehensive Phased Upgrade (All Core Features + Full Editorial Studio UI Overhaul)

---

## 1. Intent & Why

The user primarily uses English Extension throughout their workday in three connected workflows:
1. **Reading foreign documentation & web articles** (needs faster comprehension without breaking reading flow, plus effortless vocabulary capture).
2. **Writing English emails, chats, and Google Docs** (needs frictionless Vietnamese-to-English drafting, clearer visual feedback on edits, and learning from their own writing mistakes).
3. **Actively practicing sentence writing** (needs active output drills using their own saved/SRS vocabulary and real workplace scenarios, not just passive flashcards or isolated grammar quizzes).

At the same time, the extension has grown organically to 9 Dashboard pages, a 7-tab Side Panel, and 3 web overlays with clashing visual styles (bright sky-blue + graph-paper grid on Dashboard/Side Panel vs. dark purple/indigo on AI Writing Copilot). Redesigning all surfaces under a single, restrained **Editorial Studio** visual system will make the extension feel like one cohesive, professional reading-and-writing workspace.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Unified Editorial Studio Design System** across Dashboard, Side Panel, Lookup Popup, AI Writing Copilot, and Floating Pomodoro (both Light & Dark modes).
- **Web Reading Upgrades:** Inline bilingual paragraph translation on webpages + one-click Page Summary & Key Terms Extractor in the Side Panel.
- **AI Writing Copilot Pro:** Add Vietnamese → English in-place drafting, word-level visual diff (red strikethrough / green addition), automatic mistake logging, and unified Studio UI.
- **Active Sentence Practice (`Sentence Studio`) + Personal Mistake Notebook:** Dedicated writing practice page (plus quick entry from Dashboard/Side Panel) combining SRS vocabulary sentence building, VI→EN workplace drills, and an auto-populated Mistake Notebook persisted in IndexedDB.
- **Full Dashboard & Side Panel Polish:** Bring all existing pages onto the unified Editorial Studio tokens, typography, and spacing without breaking any existing functionality.

### Non-Goals
- Replacing Dexie (IndexedDB), Ant Design 6, React 19, or Chrome Manifest V3.
- Rewriting backend companion servers (`companion/server.mjs`, `companion/antigravity.mjs`) or Supabase/GitHub sync protocols.
- Removing any existing features (Pomodoro, Todo, Listening, Word Games, Grammar Studio, Google Docs integration all remain intact).

### Anti-Goals
- Generic AI SaaS clichés (rainbow gradients, glowing neon purple cards, noisy graph-paper grids, all-caps eyebrow labels everywhere).
- Heavy DOM mutations on user webpages that break site layouts or cannot be cleanly toggled off.
- Breaking any of the existing 125 unit tests or introducing regressions in Antigravity / ChatGPT / Gemini / DeepSeek / Ollama providers.

---

## 3. Constraints

- **Chrome Extension Manifest V3 + CSP:** No external CDN fonts; use local `Plus Jakarta Sans` (already bundled) and system/bundled serif stack (`'Lora', Georgia, 'Times New Roman', serif`) for editorial English text.
- **Dexie Schema Backwards Compatibility:** Current schema is `version(5)`. New tables (`writing_mistakes`) must be added cleanly in `version(6)` without breaking existing user data.
- **Background Service Worker Messaging:** All AI calls initiated from content scripts go through `background.ts`, which now uses the in-process `setCompanionTransport` for Antigravity/ChatGPT companion calls.
- **Ant Design 6:** Theme tokens configured centrally in `App.tsx` (`ConfigProvider`) and CSS custom properties in `src/index.css`.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs |
|---|---|---|
| **A — Core Workflow + Main UI Only** | Add Reading/Writing/Sentence Studio features and redesign only Web Overlays, Side Panel, and Dashboard. | Faster, but leaves older Dashboard pages visually inconsistent. |
| **B — Comprehensive Phased Upgrade *(Selected)*** | Deliver all Reading/Writing/Sentence Studio + Mistake Notebook features AND unify the entire extension (all 10 pages, Side Panel, and Web Overlays) under Editorial Studio in structured phases. | Larger scope, managed safely by splitting into 4 verified vertical phases. |
| **C — UI Overhaul Only First** | Redesign UI first without adding any new features. | Delays the core reading/writing/sentence-practice workflows the user wants daily. |

---

## 5. Design Specification

### 5.1 Editorial Studio Design System (`/frontend-design`)

#### Color Palette (Unified across Dashboard, Side Panel, Web Overlays)
- **Light Mode:**
  - `--bg-app`: `#F7F8FA` (Porcelain Slate — calm, zero background grid noise)
  - `--surface-card`: `#FFFFFF` (Crisp elevated surface)
  - `--surface-subtle`: `#F1F3F7` (Muted control/pill surface)
  - `--surface-border`: `#E6E8EC` (1px hairline border)
  - `--text-primary`: `#111827` (Deep Ink)
  - `--text-secondary`: `#525B6B` (Muted Slate Ink)
  - `--primary`: `#1D4ED8` (Editorial Cobalt — authoritative, calm for long reading/writing sessions; hover `#1E40AF`, tint `#EFF6FF`)
  - Semantic / Diff tokens: `--accent-emerald`: `#059669` (tint `#ECFDF5`), `--accent-rose`: `#DC2626` (tint `#FEF2F2`), `--accent-amber`: `#D97706` (tint `#FFFBEB`)
- **Dark Mode:**
  - `--bg-app`: `#0B0E14` (Obsidian Slate)
  - `--surface-card`: `#131822` (Elevated Surface)
  - `--surface-subtle`: `#1B2230` (Muted control surface)
  - `--surface-border`: `rgba(255, 255, 255, 0.08)`
  - `--text-primary`: `#F3F5F8`
  - `--text-secondary`: `#94A3B8`
  - `--primary`: `#60A5FA` (Soft Cobalt; hover `#93C5FD`, tint `rgba(96, 165, 250, 0.14)`)
  - Semantic / Diff tokens: `--accent-emerald`: `#34D399`, `--accent-rose`: `#F87171`, `--accent-amber`: `#FBBF24`

#### Typography & Hierarchy
- **UI Font:** `'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif` — headings (`font-weight: 700`, tight tracking `-0.02em`), controls, labels (sentence case, no tracked-out ALL-CAPS eyebrows).
- **Editorial English Font:** `'Lora', Georgia, 'Times New Roman', serif` — reserved intentionally for English dictionary headwords, reading passages, Word of the Day, and Sentence Studio writing prompts/rewrites.
- **Restraint Principles:**
  - Remove graph-paper background grid and multi-color gradient washes from `index.css` and `GeometricBackground.tsx`.
  - Use crisp `1px solid var(--surface-border)` + subtle elevation shadows (`0 1px 2px rgba(15, 23, 42, 0.04)`) instead of heavy glowing shadows.
  - Consistent radii: `8px` inputs/buttons, `12px` nested panels, `16px` primary cards.

---

### 5.2 Feature Pillar 1: Web Reading Upgrades

#### A. Inline Bilingual Paragraph Translation (`src/components/BilingualReadingManager.tsx` + `src/content.tsx`)
- **Trigger:** Keyboard shortcut `Alt + B` on any webpage OR a toggle button in the Side Panel ("Dịch song ngữ trang này").
- **Behavior:**
  - Identifies readable text blocks (`p, h2, h3, li, blockquote` inside `article, main` or fallback readable blocks with ≥ 35 characters, skipping code blocks, nav, footer, and extension root).
  - Translates visible paragraphs incrementally using an `IntersectionObserver` (batching smoothly as the user scrolls, avoiding translating the whole page at once).
  - Calls `chrome.runtime.sendMessage({ action: 'TRANSLATE_BILINGUAL_BLOCK', payload: { text } })` → uses `translateSentence()` (AI if configured, Google Translate free fallback otherwise).
  - Injects a clean, unobtrusive sibling `<div class="eng-bilingual-block">` directly below each paragraph with subtle left border (`2px solid #1D4ED8`), muted slate text, and a small dismiss icon.
  - Toggling off cleanly removes all `.eng-bilingual-block` nodes and disconnects the observer.

#### B. Page Summary & Key Terms Extractor (Side Panel `CompactView.tsx` + `background.ts` + `translator.ts`)
- **Trigger:** Dedicated action bar inside Side Panel (AI Chat / Lookup area): **"Tóm tắt & Rút từ trang này"**.
- **Behavior:**
  - Extracts active tab's title, URL, and cleaned main text (up to ~8,000 chars) via `chrome.tabs.sendMessage(tabId, { action: 'EXTRACT_PAGE_CONTENT' })` (with safe fallback).
  - Calls `summarizePageAndExtractTerms(title, content)` in `src/lib/translator.ts`:
    - Returns structured JSON: `{ summary: string[], keyTerms: { word, phonetic, partOfSpeech, meaning, contextSentence }[] }`.
  - Renders a compact Editorial Studio card in Side Panel with:
    - 3–5 concise Vietnamese bullet points summarizing the page.
    - 5–10 contextual vocabulary/collocation chips with one-click **Lưu** (individual) and **Lưu tất cả** (bulk add to Dexie `words` with `sourceUrl`, `sourceTitle`, `tags: ['page-extract']`).

---

### 5.3 Feature Pillar 2: AI Writing Copilot Pro (`WritingAssistantOverlay.tsx` + `src/lib/wordDiff.ts`)

1. **Vietnamese → English Direct Mode (`vi_to_en`):**
   - Adds a dedicated mode toggle / pill in Copilot: **Sửa tiếng Anh** vs. **Việt → Anh** (auto-suggests `vi_to_en` if input contains Vietnamese diacritics!).
   - In `vi_to_en` mode, user can still pick tone (`Công sở`, `Súc tích`, `Tự nhiên`) + optional custom instruction, and `polishWritingWithAI` translates + polishes directly into idiomatic English ready for 1-click Replace.
2. **Inline Word-Level Diff View (`src/lib/wordDiff.ts`):**
   - Pure, unit-tested LCS word-diff engine returning `{ type: 'equal' | 'delete' | 'insert', text: string }[]`.
   - Displayed directly inside the Copilot result panel with a clean toggle (`So sánh` / `Bản sạch`): deleted tokens in soft coral strikethrough, inserted tokens in soft emerald highlight.
3. **Automatic Mistake Capture:**
   - Whenever Copilot returns non-empty `corrections`, automatically logs them via `background.ts` (`LOG_WRITING_MISTAKES`) into Dexie `writing_mistakes` (incrementing `count` if the same `original → replacement` pair already exists).
4. **Editorial Studio Styling:**
   - Reads the extension's theme (`light` / `dark` / `system`) and renders in the exact Editorial Studio palette instead of hardcoded dark-purple.

---

### 5.4 Feature Pillar 3: Sentence Studio & Personal Mistake Notebook

#### Data Model (`src/lib/db.ts` — Dexie `version(6)`)
```ts
export interface WritingMistake {
  id: string;
  original: string;
  replacement: string;
  reason: string;
  category: 'grammar' | 'vocabulary' | 'collocation' | 'preposition' | 'tone' | 'spelling';
  source: 'copilot' | 'sentence_studio';
  exampleSentence?: string;
  count: number;
  resolved: boolean;
  createdAt: string;
  lastSeenAt: string;
}
```
Helper functions in `src/lib/db.ts`: `logWritingMistakes(...)`, `getWritingMistakes(...)`, `toggleMistakeResolved(id)`, `deleteWritingMistake(id)`.

#### AI Evaluation Functions (`src/lib/translator.ts`)
- `evaluateSentencePracticeWithAI({ targetWords, scenario, userSentence, vietnamesePrompt? })`:
  - Returns `{ score: number (0-10), naturalnessLabel: string, correctedSentence: string, nativeAlternatives: string[], corrections: { original, replacement, reason, category }[], feedback: string }`.
- `generateWritingDrillPromptWithAI({ scenario, level, targetWords?, mistakes? })`:
  - Generates a realistic workplace/daily Vietnamese prompt or scenario challenge tailored to the user's SRS words or past mistakes.

#### UI: `src/pages/SentenceStudioPage.tsx` (Route `/writing-studio`)
- Accessible from Sidebar under **HỌC TẬP & ÔN LUYỆN** ("Luyện viết câu" / "Sentence Studio") + quick card on Dashboard.
- Clean 3-mode segmented workspace:
  1. **Đặt câu từ từ vựng (SRS):** Picks 1–3 due/learning words (with refresh/manual pick) + scenario pill (`Email công sở`, `Slack / Chat`, `Tài liệu kỹ thuật`, `Giao tiếp hàng ngày`). User writes a sentence in an editorial serif textarea → AI evaluates with score ring, inline word-level diff (`wordDiff.ts`), 2 native alternatives with TTS audio, and a 1-click **"Đánh dấu đã ôn SRS"** button that updates those words' SM-2 review history!
  2. **Dịch câu thực chiến (Việt → Anh):** Generates realistic Vietnamese work/life sentences (or custom prompt), evaluates user's English translation with word-level diff & explanations.
  3. **Sổ lỗi sai cá nhân (Mistake Notebook):** Displays auto-captured mistakes from Copilot & Sentence Studio, filterable by category (`All`, `Active`, `Resolved`), sorted by frequency (`count`), with a **"Luyện sửa lỗi này"** button that sends selected mistakes straight into a targeted writing drill!

---

### 5.5 Feature Pillar 4: Full UI Overhaul Across All Surfaces

1. **Global Theme & Tokens (`src/index.css`, `src/App.tsx`, `src/components/GeometricBackground.tsx`):**
   - Replace Sky Blue + Grid Paper with Editorial Studio tokens (`#F7F8FA` / `#0B0E14`, `#1D4ED8` / `#60A5FA`).
   - Harmonize Ant Design 6 tokens (`Card`, `Button`, `Input`, `Tabs`, `Table`, `Tag`, `Modal`, `Select`) to crisp 1px borders and clean spacing.
2. **Main Shell (`src/components/MainLayout.tsx`):**
   - Clean, restrained sidebar without noisy gradients; add **Sentence Studio** nav item with mistake/due badge; crisp header bar.
3. **Side Panel (`src/components/CompactView.tsx`):**
   - Streamlined pill navigation bar with cleaner visual hierarchy; add **Page Summary & Key Terms** + **Inline Bilingual Toggle** quick actions; unify chat bubbles, lookup cards, and empty states to Editorial Studio.
4. **Web Overlays (`src/content.tsx`, `src/components/WritingAssistantOverlay.tsx`, `src/components/FloatingPomodoroOverlay.tsx`):**
   - All three overlays share the Editorial Studio Light/Dark visual language.
5. **All Dashboard Pages:**
   - Redesign/polish `Dashboard.tsx` (focus hero on today's Reading/Writing/SRS momentum + quick launch into Sentence Studio), plus harmonize `VocabularyManager.tsx`, `GrammarManager.tsx`, `FlashcardReview.tsx`, `QuizPage.tsx`, `ListeningPage.tsx`, `TodoPage.tsx`, `PomodoroPage.tsx`, and `SettingsPage.tsx` with the new Editorial Studio tokens and clean card headers.

---

## 6. Phased Execution Plan

1. **Phase 1 — Editorial Studio Design System & App Shell:** Tokens (`index.css`, `App.tsx`, `GeometricBackground.tsx`), `MainLayout.tsx` (with `/writing-studio` route), and Dexie v6 (`writing_mistakes`) + `wordDiff.ts` + unit tests.
2. **Phase 2 — AI Writing Copilot Pro & Web Reading Upgrades:** `WritingAssistantOverlay.tsx` (VI→EN mode, inline word diff, auto mistake capture, Editorial Studio UI), `BilingualReadingManager.tsx` (inline bilingual toggle on webpages), `content.tsx` (Editorial Studio lookup popup + page content extraction), and `background.ts` handlers.
3. **Phase 3 — Sentence Studio & Mistake Notebook + Side Panel Upgrade:** `SentenceStudioPage.tsx`, new AI helpers in `translator.ts`, Side Panel (`CompactView.tsx`) UI polish + Page Summary & Key Terms Extractor + Inline Bilingual trigger.
4. **Phase 4 — Full Dashboard Pages Polish & End-to-End Verification:** Harmonize `Dashboard.tsx` and all remaining 8 pages to Editorial Studio, run full test suite (`vitest`) + production build (`tsc -b && vite build`), and verify zero regressions.
