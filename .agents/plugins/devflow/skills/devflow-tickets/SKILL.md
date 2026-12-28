---
name: devflow-tickets
description: Work from a Notion ticket board in a devflow repo whose .devflow.json has "tickets" — take a ticket, keep its status, talk to the person through comments, hand the result over for acceptance, close it after land. Use when asked to do / pick up / create a ticket, "làm ticket tiếp theo", or when the SessionStart hook says the repo uses a ticket board.
---

# tickets

`.devflow.json` có `"tickets"` → **ticket trên Notion là nơi giao việc**, thay cho `task-queue.md`. Không có → dùng
skill `$devflow-queue` như thường, bỏ qua skill này.

```jsonc
"tickets": {
  "board": "notion",
  "tasks": "collection://<id>",     // data source chứa ticket
  "project": "<URL hoặc id trang project của repo này>",
  "statuses": { "todo": "To do", "active": "In progress", "waiting": "Waiting for approval", "approved": "Approved", "done": "Done" }  // mặc định
}
```

Đọc / ghi bằng công cụ Notion (MCP). Fetch data source trước để lấy đúng tên property và giá trị; không đoán, không
đổi schema khi chưa được yêu cầu. Không có công cụ Notion → báo người dùng kết nối, không chuyển sang queue.

## Vòng đời

| Trạng thái | Ai chuyển | Việc của agent |
|---|---|---|
| (backlog) | Người | Không đụng |
| `todo` | Người | Được phép nhận. Chỉ ticket của project này, giao cho agent này, không còn bị ticket khác chặn |
| `active` | Agent | Chuyển ngay khi nhận (đọc lại trang để chắc chưa ai nhận), comment tên nhánh, rồi theo `$devflow-dev-loop` |
| `waiting` | Agent | Tới lượt người: cần trả lời, duyệt plan, hoặc nghiệm thu. Comment rõ đang chờ gì |
| `approved` | Người | Đã nghiệm thu đạt: agent được land. Xử lý trước khi nhận ticket `todo` mới |
| `done` | Agent | Ticket đã `approved` và code đã land (PR đã merge): ghi tóm tắt rồi mới chuyển |

Người trả lời bằng comment → chuyển lại `active` và làm tiếp. Người trả ticket về `todo` kèm comment là yêu cầu sửa: đọc
comment, làm tiếp trên nhánh cũ. Agent không tự chuyển ticket sang `approved`. Không tự tạo ticket `todo` cho mình: việc phát
sinh thì tạo ở backlog và nhắc người dùng.

## Comment

- **Đọc lại comment của ticket trước mỗi pha** (lập plan, code, land): người dùng trao đổi ở đó, không chỉ trong chat.
- Mở đầu bằng tên agent: Claude Code viết `[Claude]`, Codex viết `[Codex]` (qua MCP, comment hiện dưới tên người dùng).
- Khi chuyển `waiting` để nghiệm thu, một comment đủ để kiểm mà không cần mở chat: đã làm gì; kết quả gate / test
  thật; bằng chứng `verify-app` nếu đổi UI; nhánh / PR; cách người dùng tự thử; phần chưa kiểm.
- Không ghi mật khẩu, token, dữ liệu người dùng thật; ảnh UI dùng dữ liệu test.

## Nghiệm thu và land

Mặc định chờ người dùng nghiệm thu (chuyển `approved`) rồi mới land. Đồng ý chỉ tính cho ticket đó; các nhánh xếp
chồng thì land theo thứ tự, dừng ở ticket đầu tiên chưa `approved`. Chỉ land trước khi nghiệm thu khi plan đã duyệt chọn `auto-land`
(cỡ S / M, không đụng UI hay vùng buộc `manual`); khi đó comment vẫn ghi đủ và ticket vẫn ở `waiting`;
người chuyển `approved` thì chỉ còn ghi tóm tắt và chuyển `done`.

## Tạo ticket

Được nhờ tạo: tiêu đề một việc, nội dung gồm vấn đề, việc cần làm, **tiêu chí nghiệm thu kiểm được**; gắn project,
loại, ưu tiên, người làm; để ở backlog trừ khi người dùng bảo làm luôn.
