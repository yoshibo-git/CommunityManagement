# Khôi phục duyệt hoàn thành hoạt động

## Chế độ tạm thời

- Tab **Duyệt hoàn thành** hiển thị thông báo dịch vụ tạm thời không khả dụng. API `POST /api/v1/activities/:id/finalize` trả `503` cho người có quyền xác nhận. Duyệt công bố tiếp tục hoạt động.
- Backend tự chốt hoạt động ở lượt lập lịch kế tiếp sau khi đã đến giờ kết thúc theo cấu hình và đã hết giờ của mọi phiên Check-out. Đóng phiên hoặc kết thúc hoạt động sớm vẫn chờ các mốc cấu hình. Hoạt động thiếu phiên Check-out tiếp tục chờ xử lý. Hoạt động bị hủy hoặc kết thúc do sự cố giữ nguyên quy tắc hiện có.
- Backend kiểm tra lại điều kiện dưới khóa hoạt động. Trạng thái, kết quả đăng ký và thông báo cập nhật cùng transaction. Sinh viên có ít nhất một lượt điểm danh hợp lệ được tính điểm theo quy tắc hiện có. Các hoạt động đang chờ chốt từ trước cũng được xử lý nếu đủ điều kiện.
- Hoạt động đã chốt hiển thị **Đã kết thúc**. Mục **Hoàn thành** trong lịch sử tiếp tục hiển thị các hoạt động đã chốt trong phạm vi được phép, bao gồm chốt tự động.

## Các bước khôi phục

1. Đặt `automaticCompletion = false` trong `backend/src/modules/activities/activities.service.ts` để dừng tự chốt và mở lại API xác nhận thủ công.
2. Đặt `automaticActivityCompletion = false` trong `frontend/src/lib/workspace.ts` để khôi phục nhãn và thông báo cũ. Workspace cán bộ hiện chỉ render thông báo tạm dừng trong `frontend/src/components/officer-workspace.tsx`. Muốn khôi phục màn chốt thủ công cần nối lại nhánh hoàn thành của `ActivityReviews` và cấp dữ liệu theo quyền chốt trong route cán bộ.
3. Build và triển khai lại backend và frontend cùng đợt. Kiểm tra trên môi trường test rằng người có quyền có thể xác nhận hoạt động chờ hoàn thành và người ngoài phạm vi vẫn bị từ chối.
4. Gỡ ghi chú chế độ tạm thời ở mục 6.1 của `docs/architecture.md` khi lưu thay đổi khôi phục.

Khôi phục hai cờ đưa ứng dụng về hành vi trước thay đổi này. Bản triển khai cũ chốt qua API thủ công. Mốc 00:00 ngày D+2 là quy tắc trong tài liệu kiến trúc và chưa có job tương ứng trong bộ lập lịch cũ.

Thay đổi này dùng schema hiện tại. Hoạt động đã tự chốt, điểm đã tính và thông báo đã phát vẫn được lưu khi khôi phục. Mọi yêu cầu sửa kết quả đã chốt cần đối soát từng hoạt động và có phê duyệt riêng trước khi ghi dữ liệu.
