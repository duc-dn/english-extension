# English Extension — Editorial Studio Redesign & Reading/Writing/Practice Upgrade Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the unified **Editorial Studio** UI redesign across all extension surfaces (Dashboard, Side Panel, Web Overlays) alongside Web Reading upgrades (Inline Bilingual Translation + Page Summary/Key Terms), AI Writing Copilot Pro (VI→EN mode, word-level diff, auto mistake capture), and Sentence Studio + Personal Mistake Notebook.

**Architecture:** Build bottom-up in 4 vertical slices: (1) pure utilities (`wordDiff`), Dexie v6 schema (`writing_mistakes`), and AI translator/background handlers; (2) unified Editorial Studio design tokens and app shell; (3) web overlays (`WritingAssistantOverlay`, `BilingualReadingManager`, `content.tsx`); (4) `SentenceStudioPage`, Side Panel upgrades (`CompactView`), and full Dashboard pages harmonization. Every task ends with green Vitest unit tests and clean TypeScript/Vite compilation.

**Tech Stack:** React 19, TypeScript 6, Vite 8 (`@crxjs/vite-plugin`), Ant Design 6, Dexie.js (IndexedDB), Lucide React, Vitest + JSDOM, Chrome Manifest V3.

**Spec:** [2026-12-27-english-extension-studio-redesign-design.md](file:///Users/ducdn/Desktop/English%20Extension/docs/superpowers/specs/2026-12-27-english-extension-studio-redesign-design.md)

## Global Constraints

- Chrome Extension Manifest V3 + CSP compliant: no external CDN fonts; use local `Plus Jakarta Sans` + `'Lora', Georgia, 'Times New Roman', serif` stack.
- Dexie schema must bump cleanly from `version(5)` to `version(6)` preserving all existing tables and indexes.
- All AI calls from content scripts route through `src/background.ts` (which uses `setCompanionTransport` for in-process Antigravity/ChatGPT calls).
- Editorial Studio palette tokens:
  - Light: `--bg-app: #F7F8FA`, `--surface-card: #FFFFFF`, `--surface-subtle: #F1F3F7`, `--surface-border: #E6E8EC`, `--text-primary: #111827`, `--text-secondary: #525B6B`, `--primary: #1D4ED8`, `--accent-emerald: #059669`, `--accent-rose: #DC2626`, `--accent-amber: #D97706`.
  - Dark: `--bg-app: #0B0E14`, `--surface-card: #131822`, `--surface-subtle: #1B2230`, `--surface-border: rgba(255, 255, 255, 0.08)`, `--text-primary: #F3F5F8`, `--text-secondary: #94A3B8`, `--primary: #60A5FA`, `--accent-emerald: #34D399`, `--accent-rose: #F87171`, `--accent-amber: #FBBF24`.
- All 125 existing unit tests must continue to pass; zero TypeScript (`tsc -b`) or build (`vite build`) errors.

## Review Focus

1. Empty, whitespace-only, or identical strings passed to `computeWordDiff()` and `containsVietnamese()` must return safe empty/equal outputs without throwing (tested in Task 1).
2. Duplicate mistake entries logged via `logWritingMistakes()` with different casing or extra whitespace must deduplicate and increment `count` instead of creating duplicate rows (tested in Task 2).
3. Markdown-fenced or partially malformed JSON responses from AI providers in `summarizePageAndExtractTerms()`, `evaluateSentencePracticeWithAI()`, and `polishWritingWithAI()` must be cleaned and parsed safely with sensible defaults (tested in Task 3).
4. `polishWritingWithAI()` must stay backwards-compatible with existing 2–4 argument callers while supporting `vi_to_en` mode (tested in Task 3).
5. `BilingualReadingManager` must skip `<pre>`, `<code>`, `<nav>`, `<footer>`, `#eng-ext-root`, and short nodes (< 35 chars), and remove every `.eng-bilingual-block` cleanly when toggled off (tested in Task 6).

---

## File Structure

- **Create:**
  - `src/lib/wordDiff.ts` + `src/lib/wordDiff.test.ts` — LCS word-level diff + Vietnamese diacritic detector.
  - `src/components/BilingualReadingManager.tsx` + `src/components/BilingualReadingManager.test.tsx` — Lazy inline bilingual paragraph translation manager (`Alt+B` or Side Panel toggle).
  - `src/pages/SentenceStudioPage.tsx` — Dedicated 3-mode Sentence Studio (SRS Vocabulary Builder, VI→EN Drills, Personal Mistake Notebook).
- **Modify:**
  - `src/lib/db.ts` + `src/lib/db.test.ts` — Dexie v6 `writing_mistakes` table & CRUD/dedup helpers.
  - `src/lib/translator.ts` + `src/lib/translator.test.ts` — `vi_to_en` mode in `polishWritingWithAI`, `summarizePageAndExtractTerms`, `evaluateSentencePracticeWithAI`, `generateWritingDrillPromptWithAI`.
  - `src/background.ts` — Add message handlers `TRANSLATE_BILINGUAL_BLOCK`, `LOG_WRITING_MISTAKES`, `SUMMARIZE_ACTIVE_PAGE`, `TOGGLE_BILINGUAL_READING`.
  - `src/lib/localization.ts` — Add VI/EN strings for Sentence Studio, Mistake Notebook, Bilingual Reading, Page Summary, Copilot VI→EN.
  - `src/index.css`, `src/App.tsx`, `src/components/GeometricBackground.tsx`, `src/components/MainLayout.tsx` — Editorial Studio design system & `/writing-studio` route.
  - `src/components/WritingAssistantOverlay.tsx` — VI→EN mode, inline word diff, auto mistake capture, Editorial Studio Light/Dark theme.
  - `src/content.tsx`, `src/components/FloatingPomodoroOverlay.tsx` — Mount `BilingualReadingManager`, handle `EXTRACT_PAGE_CONTENT` & `TOGGLE_BILINGUAL_READING`, Editorial Studio lookup & Pomodoro styling.
  - `src/components/CompactView.tsx` — Editorial Studio Side Panel polish + Page Summary & Key Terms Extractor + Inline Bilingual Toggle + Sentence Studio shortcut.
  - `src/pages/Dashboard.tsx` & remaining 8 pages (`VocabularyManager.tsx`, `GrammarManager.tsx`, `FlashcardReview.tsx`, `QuizPage.tsx`, `ListeningPage.tsx`, `TodoPage.tsx`, `PomodoroPage.tsx`, `SettingsPage.tsx`) — Harmonize to Editorial Studio tokens, borders, and typography.

---

### Task 1: Word-Level Diff Engine & Vietnamese Detector

**Files:**
- Create: `src/lib/wordDiff.ts`
- Test: `src/lib/wordDiff.test.ts`

**Interfaces:**
- Produces:
  - `export interface DiffToken { type: 'equal' | 'delete' | 'insert'; text: string; }`
  - `export function computeWordDiff(original: string, improved: string): DiffToken[]`
  - `export function containsVietnamese(text: string): boolean`

- [ ] **Step 1: Write the failing tests in `src/lib/wordDiff.test.ts`**
  - Test word-level replacement (`"I am go to school"` → `"I am going to school"` produces `equal`, `delete('go')`, `insert('going')`, `equal`).
  - Test identical strings produce a single `equal` token; empty/whitespace-only inputs return `[]` safely without throwing.
  - Test `containsVietnamese("Tôi muốn gửi báo cáo hôm nay")` returns `true`, and `containsVietnamese("Please send the report today")` returns `false`.
- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/lib/wordDiff.test.ts`
  - Expected: FAIL (module not found).
- [ ] **Step 3: Implement `computeWordDiff` and `containsVietnamese` in `src/lib/wordDiff.ts`**
  - Tokenize on whitespace boundaries preserving punctuation; compute LCS dynamic programming table and coalesce adjacent tokens of the same `DiffToken['type']`.
  - Match Vietnamese diacritic Unicode ranges (`/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i`).
- [ ] **Step 4: Run test to verify it passes**
  - Run: `npx vitest run src/lib/wordDiff.test.ts`
  - Expected: PASS.

---

### Task 2: Personal Mistake Notebook Schema & Helpers (Dexie v6)

**Files:**
- Modify: `src/lib/db.ts`
- Test: `src/lib/db.test.ts`

**Interfaces:**
- Produces:
  - `export type WritingMistakeCategory = 'grammar' | 'vocabulary' | 'collocation' | 'preposition' | 'tone' | 'spelling';`
  - `export interface WritingMistake { id: string; original: string; replacement: string; reason: string; category: WritingMistakeCategory; source: 'copilot' | 'sentence_studio'; exampleSentence?: string; count: number; resolved: boolean; createdAt: string; lastSeenAt: string; }`
  - `export async function logWritingMistakes(items: Array<Pick<WritingMistake, 'original' | 'replacement' | 'reason'> & { category?: WritingMistakeCategory; source?: WritingMistake['source']; exampleSentence?: string }>): Promise<number>`
  - `export async function getWritingMistakes(options?: { includeResolved?: boolean }): Promise<WritingMistake[]>`
  - `export async function toggleMistakeResolved(id: string): Promise<WritingMistake | undefined>`
  - `export async function deleteWritingMistake(id: string): Promise<void>`

- [ ] **Step 1: Add failing tests in `src/lib/db.test.ts`**
  - Test logging new mistakes persists them in `db.writing_mistakes` with `count: 1`, `resolved: false`.
  - Test logging a duplicate mistake with different casing/whitespace (`"  Depend IN "` vs `"depend in"`) increments `count` to `2` instead of inserting a second row, and re-opens `resolved` to `false`.
  - Test `toggleMistakeResolved` and `deleteWritingMistake`.
- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/lib/db.test.ts`
  - Expected: FAIL (`logWritingMistakes` not exported).
- [ ] **Step 3: Add Dexie `version(6)` and helpers in `src/lib/db.ts`**
  - Add `writing_mistakes!: Table<WritingMistake, string>;` and `version(6).stores({ ..., writing_mistakes: 'id, category, source, resolved, count, lastSeenAt' })`.
  - Implement `logWritingMistakes`, `getWritingMistakes`, `toggleMistakeResolved`, `deleteWritingMistake`.
- [ ] **Step 4: Run test to verify it passes**
  - Run: `npx vitest run src/lib/db.test.ts`
  - Expected: PASS.

---

### Task 3: AI Helpers (`translator.ts`) & Background Handlers (`background.ts`)

**Files:**
- Modify: `src/lib/translator.ts`
- Modify: `src/background.ts`
- Test: `src/lib/translator.test.ts`

**Interfaces:**
- Consumes: `logWritingMistakes` from `src/lib/db.ts`
- Produces in `src/lib/translator.ts`:
  - `export type WritingMode = 'polish' | 'vi_to_en';`
  - Updated `polishWritingWithAI(text, tone, customInstructionOrSettings?, customSettings?, mode?: WritingMode)` (fully backwards-compatible)
  - `export interface PageSummaryResult { summary: string[]; keyTerms: Array<{ word: string; phonetic?: string; partOfSpeech?: string; meaning: string; contextSentence?: string }>; }`
  - `export async function summarizePageAndExtractTerms(title: string, content: string, customSettings?: Partial<Settings>): Promise<PageSummaryResult>`
  - `export interface SentencePracticeEvaluation { score: number; naturalnessLabel: string; correctedSentence: string; nativeAlternatives: string[]; corrections: Array<{ original: string; replacement: string; reason: string; category?: WritingMistakeCategory }>; feedback: string; }`
  - `export async function evaluateSentencePracticeWithAI(params: { userSentence: string; targetWords?: string[]; scenario?: string; vietnamesePrompt?: string }, customSettings?: Partial<Settings>): Promise<SentencePracticeEvaluation>`
  - `export async function generateWritingDrillPromptWithAI(params: { scenario: string; level?: string; targetWords?: string[]; mistakes?: Array<{ original: string; replacement: string; reason: string }> }, customSettings?: Partial<Settings>): Promise<{ vietnamesePrompt: string; hint: string; focusNote: string }>`
- Produces in `src/background.ts`:
  - `POLISH_WRITING` accepts optional `mode?: 'polish' | 'vi_to_en'` and auto-logs returned `corrections` into `writing_mistakes` when `mode !== 'vi_to_en'` (or when corrections are non-empty).
  - `TRANSLATE_BILINGUAL_BLOCK` → calls `translateSentence(text)` and returns `{ ok: true, translated }`.
  - `LOG_WRITING_MISTAKES` → calls `logWritingMistakes(items)` and returns `{ ok: true, count }`.

- [ ] **Step 1: Add failing tests in `src/lib/translator.test.ts`**
  - Test `polishWritingWithAI` with `mode: 'vi_to_en'` sends Vietnamese-to-English instructions and parses markdown-fenced JSON cleanly.
  - Test `summarizePageAndExtractTerms` cleans ` ```json ` fences and returns normalized `{ summary, keyTerms }`.
  - Test `evaluateSentencePracticeWithAI` clamps score to `0–10` and returns structured feedback/alternatives/corrections.
- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/lib/translator.test.ts`
  - Expected: FAIL.
- [ ] **Step 3: Implement the AI functions in `src/lib/translator.ts` and message handlers in `src/background.ts`**
- [ ] **Step 4: Run tests to verify pass**
  - Run: `npx vitest run src/lib/translator.test.ts`
  - Expected: PASS.

---

### Task 4: Editorial Studio Design System, App Shell & Localization

**Files:**
- Modify: `src/index.css`
- Modify: `src/App.tsx`
- Modify: `src/components/GeometricBackground.tsx`
- Modify: `src/components/MainLayout.tsx`
- Modify: `src/lib/localization.ts`

**Interfaces:**
- Consumes: `SentenceStudioPage` (stubbed or wired in Task 7; add route `/writing-studio`)
- Produces: Unified Editorial Studio CSS variables, Ant Design 6 theme tokens, clean sidebar navigation with `Sentence Studio` (`Luyện viết câu`) and mistake badge, refined topbar, and bilingual localization keys.

- [ ] **Step 1: Update `src/index.css` to Editorial Studio tokens**
  - Replace Sky Blue `#0284c7` & graph-paper grid background with Editorial Studio Light (`#F7F8FA`, `#FFFFFF`, `#E6E8EC`, `#111827`, `#1D4ED8`) & Dark (`#0B0E14`, `#131822`, `rgba(255,255,255,0.08)`, `#F3F5F8`, `#60A5FA`).
  - Add clean utility classes for `.studio-card`, `.studio-diff-del`, `.studio-diff-ins`, `.studio-serif` (`Lora`), and refined scrollbars/buttons.
- [ ] **Step 2: Update `src/App.tsx` and `src/components/GeometricBackground.tsx`**
  - Align `ConfigProvider` tokens (`colorPrimary: '#1D4ED8'`, crisp borders, calm surface tones) in `App.tsx`.
  - Make `GeometricBackground.tsx` a subtle, non-distracting editorial ambient wash (no noisy geometric shapes).
  - Add `<Route path="/writing-studio" element={<SentenceStudioPage />} />` in `App.tsx`.
- [ ] **Step 3: Refine `src/components/MainLayout.tsx` and `src/lib/localization.ts`**
  - Replace sky-blue gradients in Sidebar brand header & active states with crisp Editorial Cobalt pill styling, 1px hairline borders, clean sentence-case section titles, and add `Sentence Studio` nav item with active mistake count badge.
  - Add localization keys for Sentence Studio, Mistake Notebook, Inline Bilingual Reading, Page Summary, and Copilot VI→EN.
- [ ] **Step 4: Verify TypeScript compiles cleanly (after Task 7 or with placeholder import)**

---

### Task 5: AI Writing Copilot Pro (`WritingAssistantOverlay.tsx`)

**Files:**
- Modify: `src/components/WritingAssistantOverlay.tsx`

**Interfaces:**
- Consumes: `computeWordDiff`, `containsVietnamese` from `src/lib/wordDiff.ts`; `POLISH_WRITING` (`mode: 'polish' | 'vi_to_en'`) and `LOG_WRITING_MISTAKES` from `src/background.ts`.

- [ ] **Step 1: Add VI→EN mode + auto-detection + Inline Word Diff**
  - Add a clean 2-way mode switcher in the Copilot header/toolbar: **Sửa tiếng Anh** (`polish`) vs **Việt → Anh** (`vi_to_en`).
  - When opening Copilot on an active input, auto-select `vi_to_en` if `containsVietnamese(text)` is true, otherwise `polish`.
  - Render `computeWordDiff(result.originalText, result.improvedText)` in the result box when in `polish` mode, with a clean toggle between **So sánh (Diff)** and **Bản sạch** (`Lora` serif for readable English prose).
  - Automatically call `chrome.runtime.sendMessage({ action: 'LOG_WRITING_MISTAKES', payload: { items } })` when `result.corrections.length > 0` (with a subtle indicator "Đã lưu N lỗi vào Sổ lỗi sai").
- [ ] **Step 2: Redesign `WritingAssistantOverlay.tsx` in Editorial Studio theme**
  - Subscribe to `theme` in `chrome.storage.sync` (`light` / `dark` / `system`) and style the FAB + Modal using the unified Editorial Studio Light/Dark palette (`#FFFFFF`/`#131822`, `#1D4ED8`/`#60A5FA`, 1px hairline border) instead of hardcoded dark indigo/purple.

---

### Task 6: Inline Bilingual Reading & Editorial Studio Web Overlays

**Files:**
- Create: `src/components/BilingualReadingManager.tsx`
- Test: `src/components/BilingualReadingManager.test.tsx`
- Modify: `src/content.tsx`
- Modify: `src/components/FloatingPomodoroOverlay.tsx`

**Interfaces:**
- Consumes: `TRANSLATE_BILINGUAL_BLOCK` in `src/background.ts`
- Produces:
  - `extractReadablePageContent(doc?: Document): { title: string; url: string; content: string }`
  - `collectTranslatableBlocks(doc?: Document): HTMLElement[]`
  - `BilingualReadingManager` component handling `Alt+B` shortcut and `TOGGLE_BILINGUAL_READING` message.

- [ ] **Step 1: Write failing tests in `src/components/BilingualReadingManager.test.tsx`**
  - Test `collectTranslatableBlocks` includes `<p>`/`<li>`/`<h2>` inside `<article>` with ≥ 35 chars, and skips `<pre>`, `<code>`, `<nav>`, `<footer>`, `#eng-ext-root`, and short paragraphs.
  - Test `extractReadablePageContent` extracts clean text capped at 8,000 chars.
  - Test toggling bilingual mode off removes all `.eng-bilingual-block` elements cleanly.
- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/components/BilingualReadingManager.test.tsx`
  - Expected: FAIL.
- [ ] **Step 3: Implement `BilingualReadingManager.tsx`, update `src/content.tsx` & `src/components/FloatingPomodoroOverlay.tsx`**
  - Mount `<BilingualReadingManager />` in `src/content.tsx`.
  - Add `EXTRACT_PAGE_CONTENT` listener in `src/content.tsx` returning `extractReadablePageContent(document)`.
  - Harmonize lookup popup (`src/content.tsx`) and `FloatingPomodoroOverlay.tsx` to Editorial Studio Light/Dark tokens (`#1D4ED8`, `Lora` headword, crisp 1px borders).
- [ ] **Step 4: Run test to verify pass**
  - Run: `npx vitest run src/components/BilingualReadingManager.test.tsx`
  - Expected: PASS.

---

### Task 7: Sentence Studio Page & Side Panel Upgrades

**Files:**
- Create: `src/pages/SentenceStudioPage.tsx`
- Modify: `src/components/CompactView.tsx`

**Interfaces:**
- Consumes: `db`, `getWritingMistakes`, `logWritingMistakes`, `toggleMistakeResolved`, `deleteWritingMistake`, `addWord`, `recordReview` from `src/lib/db.ts`; `computeWordDiff` from `src/lib/wordDiff.ts`; `evaluateSentencePracticeWithAI`, `generateWritingDrillPromptWithAI`, `summarizePageAndExtractTerms` from `src/lib/translator.ts`.

- [ ] **Step 1: Build `src/pages/SentenceStudioPage.tsx`**
  - 3-mode segmented studio:
    1. **Đặt câu từ từ vựng (SRS):** Loads 1–3 due/learning words (with shuffle & manual word picker) + scenario selector (`Work Email`, `Slack / Chat`, `Tech Doc`, `Casual`). Editorial `Lora` textarea → AI evaluation showing Naturalness Score (`0–10`), word-level diff against `correctedSentence`, 2 native alternatives with TTS audio, Vietnamese feedback, auto-logging mistakes, and 1-click **"Hoàn tất ôn SRS"** button.
    2. **Dịch Việt → Anh thực chiến:** Generates workplace/life Vietnamese prompt (or custom input) → evaluates user's English sentence with word-level diff & native alternatives.
    3. **Sổ lỗi sai cá nhân (Mistake Notebook):** Live Dexie query of `writing_mistakes`, filter by status/category, sorted by frequency (`count`), with 1-click **"Luyện sửa lỗi này"** (launches a targeted drill) and resolve/delete actions.
- [ ] **Step 2: Upgrade `src/components/CompactView.tsx` (Side Panel & Popup)**
  - Add compact **Reading Tools bar** (visible in Side Panel):
    - **"Tóm tắt & Rút từ trang này"** button → extracts active tab content → calls `summarizePageAndExtractTerms` → displays structured summary + key terms with 1-click Save / Save All to Dexie `words`.
    - **"Song ngữ (Alt+B)"** toggle button → sends `TOGGLE_BILINGUAL_READING` to active tab.
    - Quick link button to open **Sentence Studio** (`/writing-studio`).
  - Polish Side Panel navigation tabs, chat bubbles, lookup cards, and surfaces to Editorial Studio Light/Dark tokens.

---

### Task 8: Full Dashboard & Remaining Pages Polish + Final Verification

**Files:**
- Modify: `src/pages/Dashboard.tsx`
- Modify: `src/pages/VocabularyManager.tsx`
- Modify: `src/pages/GrammarManager.tsx`
- Modify: `src/pages/FlashcardReview.tsx`
- Modify: `src/pages/QuizPage.tsx`
- Modify: `src/pages/ListeningPage.tsx`
- Modify: `src/pages/TodoPage.tsx`
- Modify: `src/pages/PomodoroPage.tsx`
- Modify: `src/pages/SettingsPage.tsx`

- [ ] **Step 1: Polish `src/pages/Dashboard.tsx`**
  - Harmonize hero & bento cards to Editorial Studio tokens (clean white/obsidian cards, 1px hairline borders, `Lora` for Word of the Day, add quick-launch card for **Sentence Studio** & active mistake count).
- [ ] **Step 2: Harmonize remaining 8 Dashboard pages**
  - Replace hardcoded bright sky-blue (`#0284c7`, `#e0f2fe`, `#f0f9ff`) / clashing gradients across `VocabularyManager`, `GrammarManager`, `FlashcardReview`, `QuizPage`, `ListeningPage`, `TodoPage`, `PomodoroPage`, and `SettingsPage` with unified Editorial Studio CSS variables (`var(--primary)`, `var(--surface-card)`, `var(--surface-border)`, `var(--text-primary)`).
- [ ] **Step 3: Full Verification**
  - Run: `npx vitest run`
  - Expected: All test suites PASS (0 failures).
  - Run: `npm run build`
  - Expected: `tsc -b && vite build` exits with code 0 and clean `dist/` output.
