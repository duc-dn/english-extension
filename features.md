# Tính năng mới & Cải tiến — English Extension

Tài liệu này tổng hợp các tính năng mới, nâng cấp trải nghiệm và đồng bộ giao diện vừa được bổ sung vào **English Extension**.

---

## 1. Đọc tài liệu & web nước ngoài

### Dịch song ngữ trực tiếp trên trang (Inline Bilingual Reading)
- **Cách bật/tắt:** Nhấn phím tắt **`Alt + B`** trên bất kỳ trang web nào, hoặc bấm nút **Song ngữ** trên thanh công cụ nhanh của Side Panel.
- **Cơ chế hoạt động:**
  - Tự động nhận diện các đoạn văn đọc được (`p`, `h2`, `h3`, `li`, `blockquote` trong `article`/`main`), bỏ qua thanh điều hướng, footer, khối code (`pre`/`code`) và UI của extension.
  - Dịch lười theo vùng hiển thị (`IntersectionObserver`) khi bạn cuộn trang, chèn bản dịch gọn gàng ngay dưới từng đoạn gốc.
  - Khi tắt, toàn bộ khối dịch được gỡ sạch khỏi DOM.
- **File chính:** `src/components/BilingualReadingManager.tsx`, `src/content.tsx`, `src/background.ts`.

### Tóm tắt & Rút từ khóa trang đang đọc (Side Panel)
- **Cách dùng:** Mở Side Panel (`Cmd/Ctrl + Shift + E`) → bấm **Tóm tắt trang**.
- **Tính năng:**
  - Trích xuất nội dung chính của tab hiện tại.
  - Tóm tắt **3–5 ý chính** bằng tiếng Việt.
  - Rút ra **5–8 từ vựng / collocation / thuật ngữ quan trọng** theo đúng ngữ cảnh bài viết, kèm phiên âm, loại từ, nghĩa tiếng Việt và câu ví dụ.
  - Hỗ trợ bấm **Lưu** từng từ hoặc **Lưu tất cả** trực tiếp vào kho từ vựng (kèm `sourceUrl`, `sourceTitle` và `partOfSpeech`).
- **File chính:** `src/components/CompactView.tsx`, `src/lib/translator.ts` (`summarizePageAndExtractTerms`).

---

## 2. Viết email / chat / Google Docs (`AI Writing Copilot Pro`)

- **Chế độ Việt → Anh trực tiếp (`Việt → Anh`):**
  - Gõ nhanh bản nháp bằng tiếng Việt ngay trong Gmail, Slack, ChatGPT, Google Docs… rồi bấm biểu tượng Copilot.
  - Extension tự động nhận diện văn bản tiếng Việt (`containsVietnamese`) để chuyển sang chế độ **Việt → Anh**, vẫn hỗ trợ chọn tone (**Công sở**, **Súc tích**, **Tự nhiên**, **Ngữ pháp**) và yêu cầu tùy chỉnh, sau đó bấm **Thay thế (`Enter`)** 1-click.
- **So sánh Diff từng từ (Word-level Diff):**
  - Hiển thị trực quan các từ bị lược bỏ (gạch ngang màu đỏ) và từ được thêm/thay thế (nền xanh lá), có nút chuyển nhanh giữa chế độ **Diff** và **Bản sạch**.
- **Tự động lưu lỗi vào Sổ lỗi sai:**
  - Mọi điểm sửa lỗi trả về từ Copilot sẽ tự động được ghi nhận vào **Sổ lỗi sai cá nhân** để ôn tập lại sau.
- **Sửa lỗi kết nối Antigravity / ChatGPT Companion từ background:**
  - Đăng ký transport nội bộ (`setCompanionTransport`) cho background service worker, khắc phục triệt để lỗi `Could not establish connection. Receiving end does not exist.` khi dùng Antigravity/ChatGPT trong Writing Copilot.
- **File chính:** `src/components/WritingAssistantOverlay.tsx`, `src/lib/wordDiff.ts`, `src/lib/chatgptCompanion.ts`, `src/background.ts`.

---

## 3. Luyện viết câu chủ động (`Sentence Studio` — `/writing-studio`)

Mở từ Sidebar (**Luyện viết câu**), nút nhanh trên **Dashboard**, hoặc nút **Luyện câu** trên thanh công cụ Side Panel. Gồm 3 chế độ:

1. **Đặt câu từ từ vựng SRS:**
   - Tự động chọn 1–3 từ đang học / đến hạn ôn SRS (có thể đổi từ hoặc chọn thủ công) kèm ngữ cảnh thực tế (*Email công sở*, *Slack / Chat nhóm*, *Tài liệu kỹ thuật / PR*, *Giao tiếp hàng ngày*).
   - AI chấm điểm độ tự nhiên trên thang **0–10**, hiển thị **Diff từng từ** so với câu chuẩn, giải thích lỗi bằng tiếng Việt, gợi ý **2 cách diễn đạt bản xứ** có nút nghe phát âm, và cập nhật thẳng tiến độ ôn **SRS** cho các từ vừa luyện.
2. **Dịch Việt → Anh thực chiến:**
   - AI sinh câu tình huống tiếng Việt sát công việc theo trình độ (`B1` / `B2` / `C1`), hoặc bạn tự nhập câu tiếng Việt muốn tập viết → AI chấm điểm, hiện diff và gợi ý cách nói tự nhiên hơn.
3. **Sổ lỗi sai cá nhân (Personal Mistake Notebook):**
   - Lưu trong IndexedDB (`writing_mistakes`, Dexie v6), tự động gom lỗi từ **AI Writing Copilot** và **Sentence Studio**, gộp trùng và đếm tần suất lặp lại.
   - Lọc theo trạng thái (*Đang cần sửa*, *Đã khắc phục*, *Tất cả*) và nhóm lỗi (*Ngữ pháp*, *Từ vựng*, *Collocation*, *Giới từ*, *Văn phong*, *Chính tả*).
   - Nút **Luyện sửa lỗi này** chuyển ngay lỗi đó vào bài tập dịch có mục tiêu.

- **File chính:** `src/pages/SentenceStudioPage.tsx`, `src/lib/db.ts`, `src/lib/translator.ts`.

---

## 4. Nâng cấp Kho từ vựng (Phân loại từ — Part of Speech)

- **Trường `partOfSpeech` chuẩn hóa 9 loại từ:**
  - `Danh từ (n.)`, `Động từ (v.)`, `Tính từ (adj.)`, `Trạng từ (adv.)`, `Cụm từ (phr.)`, `Thành ngữ (idm.)`, `Giới từ (prep.)`, `Liên từ (conj.)`, `Đại từ (pron.)`.
  - Tự động đọc fallback từ các tag cũ (ví dụ `#noun`, `#verb`).
- **Tự động lưu loại từ mới:** Mọi từ mới lưu từ web lookup (`content.tsx`), trang Tóm tắt (`CompactView.tsx`) hoặc nút Auto-fill trong modal Thêm từ đều tự điền `partOfSpeech`.
- **Hiển thị & lọc theo loại từ:** Hiện badge loại từ ngay bên cạnh mỗi từ, bổ sung dropdown lọc **Loại từ** trên thanh tìm kiếm và ô chọn **Loại từ** khi Thêm/Sửa.
- **Nút 1-click `Điền loại từ (N)` / `Auto-fill POS (N)`:** Dùng AI phân loại hàng loạt (25 từ/đợt) cho toàn bộ các từ cũ đã lưu trước đó chưa có loại từ.
- **File chính:** `src/lib/partOfSpeech.ts`, `src/pages/VocabularyManager.tsx`, `src/lib/db.ts`, `src/lib/translator.ts`.

---

## 5. Nâng cấp trải nghiệm TODO

- **Thêm việc nhanh không cần popup (`TodoPage`):** Thanh nhập liệu ngay đầu tab Tasks — gõ tiêu đề, chọn nhanh hạn (**Hôm nay** / **Ngày mai** / **Không hạn**) và mức ưu tiên, nhấn **`Enter`** để thêm ngay.
- **Xử lý việc quá hạn 1-click:**
  - Nút **`→ Hôm nay`** ngay trên từng việc quá hạn ở cả **Dashboard** và **TodoPage**.
  - Nút **`Dời N quá hạn → Hôm nay`** trên thanh thêm nhanh để dời toàn bộ việc quá hạn chỉ với 1 lần bấm.
- **File chính:** `src/pages/TodoPage.tsx`, `src/pages/Dashboard.tsx`.

---

## 6. Đồng bộ giao diện theo hệ màu VNPT AI (Light & Dark)

- **Nhất quán 1 bộ màu duy nhất** cho Dashboard, Side Panel, Web Overlays và toàn bộ 10 trang chức năng:
  - **Light Mode:** Nhấn chính `#1E5BD6` (`--vnpt-blue`), xanh sâu `#0B1F6B` (`--vnpt-deep`), điểm sáng `#21C7F5` (`--vnpt-cyan`), chữ `#0A1430` / `#485081` / `#6B7494`, nền `#F5F7FC`, tint `#EAF1FF`, viền `#D9DEEC`.
  - **Dark Mode:** Nền xanh navy sâu `#07102E`, bề mặt `#0B1742`, khối phụ `#11225A`, chữ `#EEF3FF` / `#D8E2FF`, nhấn `#21C7F5` & `#1E5BD6`.
- **Tiết chế màu nút & tăng khoảng thở:** Bỏ nền ô lưới và các nút/badge nhiều màu (tím, hồng, cam rực); mỗi màn hình chỉ dùng 1 màu nhấn chính cho CTA quan trọng, các nút phụ dùng nền trung tính viền mảnh.
- **File chính:** `src/index.css`, `src/App.tsx`, `src/components/MainLayout.tsx`, `src/components/GeometricBackground.tsx`, `src/components/CompactView.tsx`, `src/components/WritingAssistantOverlay.tsx`, `src/pages/*.tsx`.
