# Prompt khôi phục quy tắc thời gian hoạt động

Sao chép phần bên dưới vào Codex khi kết thúc đợt kiểm thử.

> Khôi phục quy tắc thời gian công bố và đăng ký trong dự án CommunityManagement tại `D:\IT\CommunityManagement`.
>
> 1. Đọc `AGENTS.md`, các mục về vòng đời hoạt động và đăng ký trong `docs/architecture.md`, rồi kiểm tra Git để bảo toàn thay đổi hiện có. Tìm các ngoại lệ kiểm thử qua `canPublishBeforeStart`, `isActivityPublicationExpired`, `lateRegistrationTestingEnabled`, `lateRegistrationTesting` và `canRegisterLate`.
> 2. Trong `backend/src/modules/activities/activities.service.ts`, khôi phục điều kiện công bố dùng `beforeRegistrationDeadline(startAt)`. Mốc đóng là **00:00 ngày liền trước ngày bắt đầu hoạt động**, theo giờ Việt Nam, và thời điểm đúng mốc phải bị từ chối. Ví dụ, hoạt động bắt đầu ngày 24/11 chỉ được công bố hoặc đăng ký trước 00:00 ngày 23/11. Dùng chung hàm tính hạn trong `backend/src/common/registration-deadline.ts`.
> 3. Trong `backend/src/modules/registrations/registrations.service.ts`, bỏ ngoại lệ đăng ký muộn dành cho `development`. Chỉ cho đăng ký khi hoạt động ở `published` và Backend xác định còn hạn. Giữ kiểm tra sinh viên, đăng ký trùng, số chỗ, phân công BTC và điều kiện hủy đăng ký hiện có.
> 4. Dọn các helper và trường chỉ phục vụ ngoại lệ khỏi workspace Backend và Frontend. Kiểm tra `backend/src/modules/system/workspace.service.ts`, `frontend/src/lib/workspace.ts`, `frontend/src/components/user-workspace.tsx` và `frontend/src/app/system/page.tsx`. Hoạt động `progress` chỉ xuất hiện trong tab **Điểm danh** của sinh viên đã đăng ký, còn tab **Đăng ký** tiếp tục hiển thị `published` và `pending` với nút theo đúng điều kiện Backend.
> 5. Rà soát các ngoại lệ thời gian kiểm thử khác nếu còn trong mã nguồn. Chỉ gỡ những ngoại lệ xác định được. Nếu thiếu cơ chế tự chuyển `published → pending` lúc đến hạn, báo cáo phần còn thiếu riêng. Giữ các luồng tự chuyển trạng thái khi bắt đầu hoặc kết thúc, phiên điểm danh, QR, Check-out muộn và chốt kết quả.
> 6. Kiểm tra trước, đúng và sau 00:00 D−1, cả trong `development`. Xác nhận `pending` và `progress` từ chối đăng ký mới, sinh viên đã đăng ký vẫn vào được Điểm danh, và các kiểm tra quyền, trùng, sức chứa vẫn đúng. Chạy lint, typecheck, build, `git diff --check` và kiểm thử giả lập phù hợp. Chỉ chạy kiểm thử có ghi dữ liệu khi đã xác nhận database test độc lập.
> 7. Báo cáo ngoại lệ đã gỡ, file thay đổi, kết quả đã xác minh và giới hạn kiểm thử. Không sửa `.env`, schema hoặc migration, không chạy seed, không ghi vào dữ liệu thật và không commit/push.
