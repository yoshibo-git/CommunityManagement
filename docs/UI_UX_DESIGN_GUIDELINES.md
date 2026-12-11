# Định hướng thiết kế UI/UX CommunityManagement

**Trạng thái:** bản dự thảo để chủ dự án duyệt trước khi triển khai. **Đã xác nhận** là yêu cầu của chủ dự án. **Đề xuất** là lựa chọn thiết kế hoặc hợp đồng dự kiến. **Chưa xác định** là quyết định còn mở. **Hiện trạng** là kết quả đọc working tree, gồm thay đổi chưa commit. “Đã nối API” chỉ xác nhận đường gọi và handler trong mã nguồn, còn khả dụng runtime cần nghiệm thu.

## Mục lục

1. [Phạm vi và hiện trạng](#1-phạm-vi-và-hiện-trạng)
2. [Thiết kế tổng thể và theme](#2-thiết-kế-tổng-thể-và-theme)
3. [Cổng công khai và đăng nhập](#3-cổng-công-khai-và-đăng-nhập)
4. [Workspace và bản đồ màn hình](#4-workspace-và-bản-đồ-màn-hình)
5. [Design system và component](#5-design-system-và-component)
6. [API GAP ANALYSIS & PROPOSAL](#6-api-gap-analysis--proposal)
7. [Bất biến nghiệp vụ và bảo mật](#7-bất-biến-nghiệp-vụ-và-bảo-mật)
8. [Lộ trình và nghiệm thu](#8-lộ-trình-và-nghiệm-thu)
9. [Quyết định và điểm cần duyệt](#9-quyết-định-và-điểm-cần-duyệt)

## 1. Phạm vi và hiện trạng

Tài liệu định hướng redesign Modern Enterprise cho Public, Sinh viên, Nhân viên, Cán bộ chức năng, Cán bộ khoa và Admin. [Kiến trúc](architecture.md) quyết định nghiệp vụ, API và quyền. [Đặc tả UI hiện hành](ui-design.md) quyết định bố cục và tương tác đã duyệt. Khi đề xuất tại đây khác hai nguồn đó, cần duyệt và cập nhật nguồn có thẩm quyền trước khi triển khai.

Frontend dùng Next.js App Router 16.4.6, React 19.3.1 và TypeScript 6.0.3 theo manifest. Backend dùng NestJS, Prisma/MySQL và Redis theo kiến trúc. Root dùng `SiteFrame`, header/footer chung, `AuthProvider`, `ToastProvider` và CSS toàn cục. State tương tác nằm trong React hooks, query URL và localStorage cho bản nháp phân công. Server gọi `/api/v1` qua `backendUrl`. Client dùng proxy cùng origin `/api/backend` với danh sách endpoint/phương thức được phép. CSS hiện có biến màu và `color-scheme: light`. Inter xuất hiện trong font stack; chưa thấy cấu hình nạp font trong `frontend/src`. [Manifest](../frontend/package.json) · [Layout](../frontend/src/app/layout.tsx) · [Khung trang](../frontend/src/components/site-frame.tsx) · [CSS](../frontend/src/app/globals.css) · [Backend helper](../frontend/src/lib/backend.ts) · [Proxy](../frontend/src/app/api/backend/%5B...path%5D/route.ts)

| Mức độ hiện diện | Màn hình và giới hạn |
|---|---|
| Đã nối API | Public đọc bài đăng và hoạt động. Login có bước mật khẩu/FaceIO. Sinh viên có hoạt động, đăng ký/tự hủy, QR trong chi tiết, kết quả, nhiệm vụ, hồ sơ. Nhân viên có editor, phiên, bảng đăng ký/kết quả và thao tác theo trạng thái. Cán bộ có nhiệm vụ, danh sách và xét duyệt công bố/lịch sử theo quyền. Admin có tài khoản, import, phòng ban và tra cứu điểm cấu hình. [Public](../frontend/src/components/public-feed.tsx) · [Router](../frontend/src/app/system/page.tsx) · [UserWorkspace](../frontend/src/components/user-workspace.tsx) · [OfficerWorkspace](../frontend/src/components/officer-workspace.tsx) · [Admin](../frontend/src/components/admin-accounts.tsx) |
| Giao diện bị khóa hoặc chưa hoàn thiện | Đề xuất hiện chặn submit. Nộp/duyệt minh chứng ngoài hệ thống bị khóa, sinh viên vẫn đọc được hồ sơ hiện hữu. Tab duyệt hoàn thành tạm dừng, API finalize có chế độ tạm thời được ghi nhận riêng. Danh sách phiên sinh viên khóa nút bắt đầu, luồng QR nằm trong chi tiết. Quên mật khẩu hiện hiển thị toast. [Đề xuất](../frontend/src/components/proposal-form.tsx) · [Workspace](../frontend/src/components/user-workspace.tsx) · [Duyệt hoàn thành](rollback-activity-completion.md) · [Login](../frontend/src/components/login-form.tsx) |
| Đặc tả nghiệp vụ, chưa có luồng UI hoàn chỉnh | Tiếp nhận/duyệt đề xuất, sửa/rút/duyệt minh chứng, quản lý bài đăng, thống kê quản trị đầy đủ, màn phục hồi tài khoản. Chuông đọc từng mục dù backend có endpoint đọc tất cả. Backend có nhánh đọc hồ sơ do nhân viên gửi, route xét duyệt trực tiếp của nhân viên hiện chuyển về danh sách hoạt động. [Kiến trúc §14–16](architecture.md#14-đặc-tả-chức-năng-và-hành-vi-giao-diện-functional-specification) · [Chuông](../frontend/src/components/notification-bell.tsx) · [System controller](../backend/src/modules/system/system.controller.ts) · [Router](../frontend/src/app/system/page.tsx) |
| Phụ thuộc API hoặc xác minh dữ liệu | Tìm/lọc toàn bộ hoạt động public, chi tiết public, lịch tương lai và lựa chọn tự động hoạt động nổi bật. Quản lý bài đăng và thông báo công khai độc lập thuộc phạm vi mở rộng sau. [Service public](../backend/src/modules/system/public-content.service.ts) · [Schema](../backend/prisma/schema.prisma) |

## 2. Thiết kế tổng thể và theme

**Đã xác nhận.** Modern Enterprise, thương hiệu xanh UTE `#115A98` và `#176EB4`. Cổng công khai có nhịp đọc biên tập và ảnh trường. Workspace ưu tiên nhiệm vụ, tình trạng và hành động kế tiếp. Một hành động chính theo ngữ cảnh, dùng đường viền và khoảng cách để gom nhóm. Giới hạn gradient vào vùng biên tập có chủ đích. Hiệu ứng ngắn, tắt chuyển động phụ theo `prefers-reduced-motion`.

### Token đề xuất

| Token ngữ nghĩa | Sáng `light` | Tối `dark` | Dịu mắt `eye-care` |
|---|---|---|---|
| Canvas | #F5F8FC | #0D1622 | #F4EFE4 |
| Surface/card/dialog | #FFFFFF | #152334 | #FFF9EC |
| Primary / chữ trên primary | #176EB4 / #FFFFFF | #8BC6FF / #0D1622 | #185F96 / #FFFFFF |
| Primary hover / chữ | #115A98 / #FFFFFF | #A4D3FF / #0D1622 | #114C79 / #FFFFFF |
| Secondary nền / chữ | #E5F2FC / #115A98 | #203751 / #A4D3FF | #E6EDF0 / #225781 |
| Text chính / phụ | #182B3D / #536577 | #EAF1FA / #A9BBD0 | #273449 / #535B62 |
| Divider / viền control | #D8E2EC / #547089 | #35495E / #7089A3 | #D8CEBA / #796B59 |
| Success chữ / nền | #146247 / #E7F6EF | #93E1B8 / #17392F | #215E45 / #E8F0DF |
| Warning chữ / nền | #805000 / #FFF2D9 | #FFD58A / #3C2E19 | #785019 / #FAE9C9 |
| Danger chữ / nền | #A72D34 / #FCEBED | #FFA8AE / #472831 | #9A3437 / #F6E4DE |
| Info chữ / nền | #175786 / #E5F2FC | #A4D3FF / #203751 | #225781 / #E6EDF0 |
| Neutral chữ / nền | #536577 / #F5F8FC | #A9BBD0 / #0D1622 | #535B62 / #F4EFE4 |
| Input nền / placeholder | #FFFFFF / #536577 | #0D1622 / #A9BBD0 | #FFF9EC / #535B62 |
| Focus ring | #176EB4 | #8BC6FF | #185F96 |
| Overlay dialog | rgba(13,22,34,.48) | rgba(0,0,0,.64) | rgba(39,52,73,.48) |
| Disabled nền / chữ | #E5EBF0 / #536577 | #203041 / #A9BBD0 | #EDE4D4 / #535B62 |

Token tổ chức theo màu gốc → vai trò ngữ nghĩa → component. Brand, trạng thái và trang trí dùng vai trò riêng. Divider nhạt dùng chia bề mặt. Control cần nhận diện bằng viền control, hình dạng hoặc tín hiệu tương đương. Focus ring 2–3 px, có offset trên nền xung quanh, dùng tín hiệu hai lớp nếu nền ảnh hoặc primary làm mất tương phản.

Đã tính độ tương phản màu tĩnh theo luminance tương đối. Chữ chính trên surface lần lượt **14,47 / 13,97 / 11,96**, chữ phụ **6,01 / 8,10 / 6,58**, chữ trên primary **5,35 / 10,06 / 6,74**. Các cặp chữ/nền success, warning, danger, info đạt từ **5,85:1**. Viền control trên surface đạt từ **4,38:1**. Nghiệm thu tổ hợp thực tế theo mục tiêu WCAG 2.2 AA, gồm chữ thường ≥4,5:1, chữ lớn và tín hiệu control thiết yếu ≥3:1. Ảnh, overlay, CSS kết hợp và trạng thái tương tác cần kiểm tra trên bản triển khai.

### Hành vi theme

- **Đã xác nhận.** Ba lựa chọn **Sáng**, **Tối**, **Dịu mắt**, mặc định Sáng. Control “Giao diện” ở header cạnh tài khoản trên desktop, dễ mở ngay trên header mobile. Có nhãn và dấu chọn hiện tại.
- **Đề xuất.** Dùng nhóm radio native trong popover, hỗ trợ Tab, phím mũi tên giữa lựa chọn, Escape đóng và trả focus. Khi chọn, cập nhật ngay `data-theme` ở `html` và lưu cookie `cm_theme` theo trình duyệt với `Path=/`, `SameSite=Lax`, `Secure` trên HTTPS. Root layout đọc allowlist ba giá trị và fallback Sáng với giá trị thiếu/sai. Cookie lưu tùy chọn, độc lập cookie phiên. Không cần account sync.
- Áp dụng đồng nhất cho workspace, native control, dialog ở top layer, dropdown, toast, trạng thái, bảng, HTML tin tức và Leaflet. Dùng `color-scheme: dark` ở Tối, `light` ở hai chế độ còn lại. Giữ vùng QR nền sáng tương phản cao và kiểm tra quét thực tế. Thiết kế bề mặt Dịu mắt ấm và dịu màu, giữ cùng tiêu chí tương phản.

## 3. Cổng công khai và đăng nhập

```mermaid
flowchart TD
  H[Header và điều hướng] --> B[Hero ảnh cổng trường]
  B --> I[Giới thiệu ngắn]
  I --> F{Có hoạt động đủ điều kiện nổi bật?}
  F -->|Có| P[Một hoạt động toàn trường hoàn thành gần nhất]
  F -->|Không| E[Chưa có hoạt động nổi bật]
  P --> C
  E --> C[Tin tức và hoạt động gần đây]
  C --> T[Footer]
```

| Khu vực | Quy tắc triển khai đề xuất |
|---|---|
| Header | Nhận diện CM UTE, Trang chủ, Tin tức, Hoạt động, Đề xuất hoạt động cho khách, Giao diện, Đăng nhập hoặc cụm tài khoản/chuông. Giữ anchor `/#bang-tin`, `/#tin-tuc`, `/#hoat-dong` và kiểm tra điều hướng focus. Dùng surface để điều hướng giữ tương phản độc lập với ảnh. |
| Hero | Dùng đúng ảnh cổng trường do chủ dự án chọn. Tệp `frontend/public/images/ute-banner.png` đã hiện diện trong working tree khi khảo sát, URL dự kiến `/images/ute-banner.png`. Desktop đề xuất rộng theo khung hero, cao 360–480 px. Dùng `object-fit: cover` và kiểm tra vùng tên trường trước khi chốt `object-position`. Mobile ưu tiên khung ảnh khoảng 16:9 với phần chữ/CTA bên dưới, dùng contain nếu crop làm mất tên trường. Overlay nhẹ chỉ khi đặt chữ lên ảnh và cặp chữ/nền đạt tương phản. Không thêm ảnh stock hoặc ảnh AI. |
| Nội dung hero và giới thiệu | H1 “Hoạt động cộng đồng UTE”, mô tả ngắn về kết nối sinh viên, nhà trường và cộng đồng. CTA chính “Khám phá hoạt động” tới anchor, CTA phụ “Đăng nhập” dành cho khách. Giới thiệu 1 đoạn ngắn, dùng nội dung đã được duyệt và dữ liệu thật. |
| Nổi bật | **Đã xác nhận.** Hiển thị tối đa một hoạt động toàn trường đã được duyệt, công bố chính thức, đủ điều kiện Public và hoàn thành gần nhất. Khi có hoạt động mới đủ điều kiện và hoàn thành muộn hơn, kết quả tự động thay thế mục hiện tại. API trả rỗng thì hiển thị “Chưa có hoạt động nổi bật”. Phân biệt rỗng với chưa có nguồn hoặc lỗi tải. Dùng ảnh, tên, lịch và metadata được phép đọc. |
| Tin tức và hoạt động gần đây | Giữ hai cột bằng nhau trên desktop và xếp dọc trên mobile theo kiến trúc §14.11.2. Tin tức chỉ thiết kế vị trí và trình bày đọc, giữ cursor 10 mục/lượt, nội dung thật, tác giả, thời điểm, “Xem thêm” và thử lại khi nguồn hiện tại khả dụng. Nếu thiếu nguồn phù hợp, hiển thị thông báo chưa khả dụng. Danh sách hoạt động gần đây áp dụng chính sách Public bên dưới, hiển thị ảnh, tên, lịch, địa điểm và badge tiếng Việt. Lọc cục bộ chỉ khi ghi rõ phạm vi đang hiển thị. Link chi tiết chỉ xuất hiện khi có contract và màn tương ứng. |
| Footer | Nhận diện trường, thông tin hệ thống, liên kết điều hướng cần thiết. Chỉ đưa liên hệ có nguồn chính thức được chủ dự án xác nhận. |
| Login và đề xuất | Login dùng bố cục một cột dễ đọc, giữ bước FaceIO do backend trả và khả năng nhập bằng password manager. Với đề xuất, đặt thông báo chưa khả dụng trước form và duy trì trạng thái gửi bị khóa. Lỗi xác minh phiên có hướng thử lại rõ ràng. |

**Chính sách Public đã xác nhận.** Backend chỉ cho đọc hoạt động đã được duyệt theo luồng áp dụng, đã công bố chính thức và đáp ứng điều kiện công khai. Chờ xét duyệt, bị từ chối, đã duyệt nhưng chưa công bố hoặc không đủ điều kiện đều bị loại. Danh sách hiển thị các mục đủ điều kiện theo phạm vi nguồn đọc. Nổi bật áp dụng thêm phạm vi toàn trường và trạng thái hoàn thành, trả tối đa một mục theo §6.D. Tin tức dùng dữ liệu thật từ nguồn đọc, quản lý bài đăng thuộc giai đoạn sau.

Ảnh cần kích thước/aspect ratio trước tải để giữ bố cục. Ảnh mang thông tin có alt tiếng Việt ngắn, ảnh trang trí dùng alt rỗng. Kiểm tra bằng nguồn ảnh thật tại 320, 390, 768, 1024 và 1440 px. Nếu chưa duyệt được vùng crop hoặc tệp thiếu lúc triển khai, dùng nền thương hiệu và nội dung hero cho trạng thái thiếu ảnh. [Public hiện tại](../frontend/src/app/page.tsx) · [Feed hiện tại](../frontend/src/components/public-feed.tsx) · [Yêu cầu layout public](ui-design.md#51-public-layout)

## 4. Workspace và bản đồ màn hình

```mermaid
flowchart TD
  S[SiteFrame: header, theme, chuông, tài khoản] --> D[Server kiểm tra phiên và nhánh /system]
  D --> U[Sinh viên: Hoạt động, Kết quả, Nhiệm vụ, Minh chứng, Hồ sơ]
  D --> M[Nhân viên: Hoạt động, Điểm danh, Lịch sử, Nhiệm vụ, Hồ sơ]
  D --> O[Cán bộ: Hoạt động, Nhiệm vụ, Xét duyệt theo quyền, Hồ sơ]
  D --> A[Admin: Tài khoản, Phòng ban, Điểm hoạt động]
  D --> X[Đăng nhập, lỗi tải hoặc fallback theo nhánh hiện tại]
```

**Đề xuất.** Sidebar 224–248 px từ 1024 px khi đủ chỗ, nội dung còn lại có `min-width: 0`. Tablet và mobile dùng nút “Điều hướng” mở drawer. Mục hiện tại có dấu thị giác và `aria-current`. Nhóm điều hướng → tiêu đề/trạng thái → nội dung/tác vụ. Breadcrumb/back link xuất hiện ở chi tiết nhiều cấp, ưu tiên quay về danh sách đúng bộ lọc và nguồn vào. Tab đổi URL là link, tab trạng thái cục bộ theo ngữ nghĩa hiện tại. Layout chia template trong `SiteFrame`, giữ App Router, server fetch và proxy. State/primitive dùng chung theo nhu cầu thực tế, tách dần danh sách/chi tiết khỏi `UserWorkspace`.

Trong bảng, query nối vào `/system`. `:id` là ID hiện hành. Điều kiện tiếp cận chi tiết vẫn do router và backend quyết định.

| Vai trò | Route hoặc điểm vào cần giữ | Template và hành vi |
|---|---|---|
| Public / dùng chung | `/`, các anchor hiện hành, `/login`, `/proposals`, 404. Menu và chuông ở header. | Public biên tập, auth một cột, đề xuất theo trạng thái dịch vụ. Fallback có đường điều hướng theo ngữ cảnh được phép. |
| Sinh viên | `/system`, `?view=activities`, `?view=activities&activity=:id`, thêm `qr` hoặc `#activity-attendance`; `?view=attendance` và `activity` khi áp dụng. | Danh sách ưu tiên hoạt động có thể tham gia và đã đăng ký. Chi tiết ưu tiên lịch, địa điểm, badge và CTA theo điều kiện. Điểm danh trình bày từng bước QR, GPS, FaceIO, xác nhận, có lỗi theo bước và hướng phục hồi. |
| Sinh viên | `?view=registrations`, `?view=statistics`, `?view=evidence`, `?view=tasks`, `?view=tasks&taskActivity=:id`, `?view=profile`. | Kết quả giữ hai URL, ghi rõ điểm đã ghi nhận. Nhiệm vụ hiển thị hoạt động nguồn và trạng thái, mở đúng nhiệm vụ/hoạt động từ chuông. Minh chứng ưu tiên lịch sử và lý do từ chối, giữ form chưa khả dụng. Hồ sơ và Bảo mật là hai nhóm. |
| Nhân viên | `/system`, `?view=activities`, `group=upcoming`, `activity=:id`, `editor=new\|:id`, `tab=configuration`, alias editor `action=publish`. | Danh sách có nhóm theo trạng thái/quy trình và lọc rõ ràng. Editor giữ Tổng quan, Lịch và địa điểm, Phân công, Điểm danh. Lỗi gắn trường và tóm tắt theo nhóm, giữ giá trị khi chuyển tab. “Lưu nháp”, “Gửi xét duyệt”, “Công bố” phản ánh đúng thao tác hiện tại. |
| Nhân viên | `?view=attendance`, `?view=published`, biến thể `activity=:id`, `?view=evidenceReview`, nhiệm vụ/chi tiết nhiệm vụ, `?view=profile`. Alias `view=reviews`/ `review=:id` giữ redirect hiện hữu. | Chi tiết nhóm Tổng quan, Điểm danh, Danh sách đăng ký, Kết quả theo quyền. Điều hành ưu tiên phiên, countdown, QR và thao tác hợp lệ. Khung duyệt minh chứng tiếp tục báo tạm khóa. |
| Cán bộ chức năng / cán bộ khoa | `/system` → `?view=officer`; `section=activities` với `activity`, `search`, `status`, `from=tasks`; `section=tasks&tab=mine` với `taskActivity`; alias `view=tasks`; `?view=profile`. | Khung thống nhất cho hai vai trò. Thẻ hoạt động và nhiệm vụ hiển thị riêng trạng thái, lịch và ngữ cảnh. Lịch sử đã hoàn thành trình bày từ tập hoạt động có quyền đọc. |
| Cán bộ chức năng / cán bộ khoa | `?view=officer&section=reviews` với `tab=publication\|completion\|history`; alias `view=reviews`, chi tiết `review=:id`. | Hàng đợi, lịch sử, chi tiết phiên bản hồ sơ. Render thao tác theo chức trách/phạm vi được phép, giữ điều kiện trưởng/phó khoa có khoa hợp lệ, trưởng/phó phòng CTSV và lịch sử lãnh đạo đơn vị ngoài CTSV theo policy. Duyệt hoàn thành tiếp tục báo tạm dừng. |
| Admin | `/system`, `?view=accounts`, `?view=accounts&action=create`. Tab Tài khoản, Phòng ban, Điểm hoạt động và dialog chi tiết/khóa là trạng thái nội bộ. | Bảng ưu tiên tên, mã, đơn vị, trạng thái. Tạo lẻ hoặc import với bước chọn tệp, xem lỗi theo dòng, xác nhận. Nhãn điểm thể hiện đây là tra cứu điểm cấu hình, theo dữ liệu hiện tại. |

Điểm vào từ chuông định tuyến theo loại thông báo và vai trò. Link QR giữ query và luồng xác minh server. Template download `/api/account-import-template`, `/api/activity-plan-template` giữ URL và hành vi. Mọi thay đổi về cách lưu query lọc cần kiểm thử back/forward, refresh và link trực tiếp. [Router](../frontend/src/app/system/page.tsx) · [Query cán bộ](../frontend/src/components/officer-workspace.tsx) · [Notification link](../frontend/src/components/notification-bell.tsx) · [Template tài khoản](../frontend/src/app/api/account-import-template/route.ts) · [Template kế hoạch](../frontend/src/app/api/activity-plan-template/route.ts)

## 5. Design system và component

### Kích thước và responsive

- Font `Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`. Dùng font đã có hoặc fallback, giữ dấu tiếng Việt rõ. Body 14–16 px / 1,5–1,6. H1 workspace 24–30 px, hero 28–48 px, H2 20–24 px, H3 16–18 px, label 14 px, metadata 12–13 px. Form nội dung ưu tiên 16 px trên mobile. Font weight 400/500/600/700.
- Thang spacing 4 px, ưu tiên 8/12/16/24/32/48 px. Radius control 8 px, card 12 px, dialog 16 px. Card mặc định viền nhẹ. Shadow đề xuất layer nổi `0 8px 24px rgba(13,22,34,.16)`, modal `0 16px 40px rgba(13,22,34,.24)`; Dark tăng phân tách bằng viền. Khối văn bản dài rộng khoảng 65–75 ký tự, form thường tối đa 760 px.
- Dưới 640 px dùng 4 cột/gutter 16/gap 12 px. 640–1023 px dùng 8/24/16. 1024–1439 px dùng 12/32/20–24. Từ 1440 px dùng 12/40/24, max container 1440 px. Kiểm tra 320–390 px, mobile lớn 414–639 px, tablet 768/1023 px, desktop 1024/1280 px, wide 1440/1920 px và zoom 200%. Bảng có thể cuộn trong vùng riêng. Dialog cao tối đa theo viewport động, cuộn thân và giữ action truy cập được. [Grid và accessibility hiện hành](ui-design.md#4-grid-system--quy-tắc-bắt-buộc)

### Quy ước áp dụng cho mọi component

Default dùng surface/text hoặc biến thể semantic tương ứng. Hover tăng tương phản nền/viền, focus hiển thị ring, active/selected có tín hiệu hình dạng hoặc nhãn. Disabled có lý do khi cần, pending giữ kích thước và chặn gửi lặp, error có thông báo gần nguyên nhân. Chỉ áp dụng trạng thái tương tác cho phần tử thao tác. Văn bản co giãn, nội dung chính đọc được khi zoom, target mobile ≥44×44 px, Enter/Space theo phần tử native, thứ tự Tab theo bố cục và dùng tên tiếng Việt. Ngày giờ `HH:mm DD/MM/YYYY`, giờ `Asia/Ho_Chi_Minh`, thời gian đếm ngược dùng số tabular. Badge dùng nhãn trạng thái theo từ điển hiện hành. [Từ điển trạng thái](ui-design.md#91-từ-điển-nhãn-trạng-thái-ui)

| Component | Kích thước, typography, spacing và token | Tương tác, mobile và trợ năng |
|---|---|---|
| SiteHeader / SiteFooter | Header min 64 px, gap 12–16, nhãn 14/600, surface/divider. Footer padding 24–48, chữ phụ 14 px. | Header có skip link, focus và mục hiện tại. Mobile giữ theme/menu dễ thấy, footer xếp dọc, link rõ vùng chạm. |
| WorkspaceSidebar / MobileNav | Mục cao 44 px, icon 20, gap 12, padding 12. Active dùng secondary và nhãn 600. | `nav` có tên và `aria-current`. Drawer giữ focus, Escape/điều hướng đóng, trả focus khi hủy. |
| AccountMenu / NotificationBell | Nút icon 44 px, panel tối đa 360 px và co theo viewport, gap 8–12, chữ 14, surface/shadow. | Có loading/rỗng/lỗi, chỉ báo chưa đọc có nhãn và trạng thái đọc. Link giữ deep link. Tab qua link/nút native, Escape đóng, focus trở về trigger. |
| Button | Min 44 px, padding 10×16, chữ 14/600, radius 8. Primary, secondary, dạng chữ, destructive, icon. | Pending giữ kích thước, nhãn diễn tả hành động, chặn gửi lặp. Mobile cho xuống dòng hoặc xếp dọc. |
| Input / Select / DateTimeField | Min 44 px, padding 10–12, label 14/600, hint/lỗi 13–14, gap 8. Dùng input, control border, focus và danger. | Label hiển thị, lỗi nối qua `aria-describedby`, `aria-invalid` khi phù hợp. Native select/date, ngày/giờ/phút xếp dọc khi thiếu chỗ, giữ giá trị cũ hợp lệ. |
| Dialog / Confirmation | Padding 16 mobile/24 desktop, gap 12–16, H2 20–24, max-width khoảng 480 px cho xác nhận và 720 px cho chi tiết. Surface/overlay. | Native dialog, tiêu đề được liên kết, focus vào phần phù hợp, hành động hủy an toàn, giữ pending khi backend đang xử lý. Thân cuộn, nút xếp dọc khi hẹp. |
| Toast / Notification | Padding 12–16, gap 8, chữ 14, semantic fg/bg; tối đa 360 px, thu theo màn. | `status` cho thông tin/thành công, thông báo lỗi phù hợp mức khẩn. Cho đóng bằng bàn phím, lỗi cần sửa có bản inline. Tránh che QR và nút chính. |
| Tabs / Breadcrumb | Tabs cao 44, gap 8, chữ 14/600. Breadcrumb chữ 14, gap 8, dùng text/secondary. | Link + `aria-current` cho đổi URL. Trạng thái cục bộ dùng button nhóm hoặc pattern tab đầy đủ nếu đổi semantics. Mobile cho wrap hoặc dùng back link mô tả đích. |
| StatusLabel / Badge | Chữ 12–13/600, padding 4×8, gap 4; chọn cặp semantic hoặc neutral. | Nhãn tiếng Việt, màu bổ trợ. Thay đổi động được thông báo có ngữ cảnh khi cần. Badge số có tên truy cập. |
| ActivityCard / TaskCard / NewsCard | Padding 16–24, gap 8–16, heading 16–18, metadata 13–14, surface/viền. Ảnh hoạt động reserve tỷ lệ 16:9. | Thẻ hoạt động ưu tiên lịch/trạng thái, nhiệm vụ có hoạt động nguồn, tin tức giữ rich text/tác giả/thời gian. Mobile một cột. Link tiêu đề có focus rõ, thao tác phụ dùng nút riêng. |
| Table / Pagination / Filter | Ô padding 12–16, hàng mục tiêu 44–52 px, chữ 14, divider giữa dòng. Filter gap 8–12, control 44 px. | Caption, header scope, vùng cuộn có tên và focus. Ưu tiên tên/mã/trạng thái, giữ cột nghiệp vụ trong cuộn. Nút phân trang có nhãn và disabled theo dữ liệu. Giữ cursor hoặc trang theo contract. |
| Loading / Skeleton / Empty / Error | Gap 8–16, chữ 14, padding 16–24. Skeleton giữ khung nội dung, lỗi dùng danger và CTA retry khi hỗ trợ. | `aria-busy` đúng vùng, skeleton trang trí. Phân biệt rỗng tự nhiên, lọc rỗng, lỗi và dịch vụ tạm dừng. Giảm chuyển động, tránh mất focus khi cập nhật. |
| Avatar / Icon | Avatar 32–40 px và fallback chữ viết tắt, icon 18–20 px, target icon-button 44 px. Dùng neutral/secondary. | Icon trang trí ẩn với screen reader, icon-only có accessible name. Avatar dùng dữ liệu hiện có, fallback khi không có ảnh. |
| File upload/display | Target 44 px, gap 8–12, chữ 14, tên tệp wrap và metadata 13. Surface, viền control và trạng thái semantic. | Giữ chọn tệp bằng bàn phím, hướng dẫn định dạng/kích cỡ từ contract, lỗi có tên tệp. Xem/tải/gỡ tách theo quyền, tránh mất tệp khi đổi tab. |

Ưu tiên tái sử dụng `SiteHeader`, `SiteFooter`, `AccountMenu`, `NotificationBell`, `Icon`, `SelectField`, `DateTimeField`, `ActivityMedia`, `DialogCloseButton`, `AdminActionDialog`, `ToastProvider` và class CSS hiện có. [Component hiện tại](../frontend/src/components) · [CSS hiện tại](../frontend/src/app/globals.css)

## 6. API GAP ANALYSIS & PROPOSAL

**Trạng thái đề xuất.** P1 dành cho khám phá công khai, P2 cho lịch và nổi bật. E và F ghi nhận phạm vi mở rộng sau. Ví dụ JSON minh họa hợp đồng. API bổ sung chỉ triển khai sau khi chủ dự án duyệt proposal và giao nhiệm vụ riêng. Public phase dùng API đọc hiện có khi nguồn đáp ứng chính sách công khai, hoặc API đã được duyệt riêng.

### 6.1. API hiện tại và bằng chứng dữ liệu

Tất cả path trong phần này theo prefix backend `/api/v1`. Client thường đi qua proxy `/api/backend`, server fetch trực tiếp bằng helper.

| API hiện tại | Consumer và giới hạn |
|---|---|
| `GET /activities` | `PublicActivities`. Tối đa 10 mục, `pham_vi = null` hoặc `toan_truong`, trạng thái `progress` hoặc `completed`. Sắp xếp thời gian bắt đầu giảm dần rồi ID giảm dần. Trả `id,name,status,imageUrl,location,startAt`. Không có query tìm kiếm/phân trang và chi tiết public riêng. [Controller](../backend/src/modules/system/system.controller.ts) · [Service](../backend/src/modules/system/public-content.service.ts) |
| `GET /posts/public?search=&cursor=` | `NewsFeed` gửi cursor, hiển thị 10/lượt và không có ô tìm kiếm theo đặc tả. Backend hỗ trợ tìm tiêu đề, chỉ đọc bài published có thời điểm đăng, trả HTML đã sanitize. `bai_dang.hinh_anh` có trong schema nhưng DTO hiện tại không trả trường ảnh riêng. [Service](../backend/src/modules/system/public-content.service.ts) · [Feed](../frontend/src/components/public-feed.tsx) |
| `GET /system/workspace`, `GET /system/officer/activities?activity=`, `GET /system/my-assignments` | Facade theo phiên, dữ liệu khác nhau theo ngữ cảnh. Chi tiết cán bộ có thể có mô tả, điểm, sức chứa, số đăng ký và phân công. Đây là nguồn có quyền cho workspace. [Controller hệ thống](../backend/src/modules/system/system.controller.ts) |
| `/auth/{session,login/password,face/enroll,login/face,password/change,logout}`, `PATCH /users/me` | Phiên, xác thực, hồ sơ. [Auth controller](../backend/src/modules/auth/auth.controller.ts) · [Controller hệ thống](../backend/src/modules/system/system.controller.ts) |
| `/activities`, `/activities/:id/editor`, `/activities/{scope-options,assignees,spreadsheet,reviews}`, `/activities/reviews/:id/{decision,documents/:kind}` | Editor, tệp, xét duyệt, phạm vi, tìm người nhận nhiệm vụ và thao tác vòng đời. Ảnh và tệp có endpoint riêng. [Activities controller](../backend/src/modules/activities/activities.controller.ts) |
| `/activities/:id/{register,unregister,registrations,attendance-link,attendance-review}`, `/activities/:id/attendance/{prepare,face,gps,confirm}`, `/activities/:id/attendance-sessions…`, `/attendance-sessions/:id/qr` | Đăng ký và điểm danh. CTA không xác lập quyền. [Đăng ký](../backend/src/modules/registrations/registrations.controller.ts) · [Điểm danh](../backend/src/modules/attendance/attendance.controller.ts) |
| `/activities/:id/tasks/:taskId/{evidence,complete}`, `GET /notifications`, `POST /notifications/:id/read` | Luồng nhiệm vụ và chuông. `POST /notifications/read-all` có handler riêng. [Nhiệm vụ](../backend/src/modules/activities/activities.controller.ts) · [Thông báo](../backend/src/modules/system/system.controller.ts) |
| `/users`, `/users/:id`, `/users/:id/{lock,unlock}`, `/users/import/{preview,commit}`, `/users/departments` và các endpoint options | Admin danh sách, tạo/sửa, import, khóa/mở khóa và phòng ban. [Accounts controller](../backend/src/modules/users/accounts.controller.ts) |

`hoat_dong` có tên, mô tả, ảnh, giới hạn đăng ký, phạm vi, khoa và liên kết `id_don_vi` đến **đơn vị bên ngoài**. `chi_tiet_hoat_dong` có thời gian bắt đầu/kết thúc, địa điểm và trường nội bộ. `dang_ky_hoat_dong` mang dữ liệu đăng ký cá nhân. Schema khảo sát chưa có loại hoạt động chuẩn hóa, trường chọn nổi bật hoặc thời hạn đăng ký riêng. `loai_don_vi` mô tả đơn vị ngoài, còn `id_khoa` có ngữ nghĩa phạm vi. Hai trường này chưa chứng minh được “loại hoạt động” hoặc “đơn vị tổ chức công khai”. [Prisma schema](../backend/prisma/schema.prisma) · [Quy tắc hạn đăng ký](../backend/src/common/registration-deadline.ts) · [Registration service](../backend/src/modules/registrations/registrations.service.ts)

**Ánh xạ chính sách Public.** Kết quả xét duyệt nằm ở `yeu_cau_duyet_hoat_dong.trang_thai` theo lần gửi và phiên bản hồ sơ. Công bố là thao tác riêng đưa `hoat_dong.trang_thai` từ `draft` sang `published` và ghi `NOTI-03` trong cùng transaction ở luồng hiện tại. Sau đó trạng thái vòng đời tiếp tục thay đổi. `pending` của hoạt động là trạng thái sau công bố theo state machine, còn `pending` của hồ sơ là chờ xét duyệt. DTO `status` mô tả vòng đời được phép hiển thị. Backend kiểm tra duyệt và công bố theo luồng áp dụng trước khi dựng DTO, gồm xác minh nguồn duyệt của luồng ngoài và dữ liệu lịch sử. Truy vấn `GET /activities` hiện chỉ lọc trạng thái và phạm vi, chưa đối chiếu trực tiếp hồ sơ duyệt hoặc dấu vết công bố. Cần xác minh các nguồn bằng chứng và cách xử lý bản ghi thiếu bằng chứng trước khi dùng cho chính sách mới. [Schema](../backend/prisma/schema.prisma) · [Vòng đời](architecture.md#61-vòng-đời-hoạt-động) · [Luồng công bố](../backend/src/modules/activities/activities.service.ts) · [Truy vấn hiện hành](../backend/src/modules/system/public-content.service.ts)

### A. Danh sách hoạt động công khai — P1

- **Khoảng trống và nhu cầu.** Tìm/lọc trên 10 mục chỉ giúp khám phá tức thời. Trang danh sách đầy đủ cần phân trang ổn định và truy vấn xuyên tập dữ liệu được công khai.
- **Hợp đồng.** `GET /api/v1/activities/public`, body không có. Query `q` tìm tên (tối đa 100 ký tự sau trim), `status` thuộc allowlist public, `from`/ `to` lọc theo `startAt` với biên `[from,to)`, `sort=start_desc|start_asc` mặc định `start_desc`, `limit` 1–50 mặc định 10, `cursor` opaque. Hai mốc thời gian là ISO 8601 có offset và `from < to` khi có cả hai. Cursor gắn bộ lọc và thứ tự, dùng ID làm khóa phân giải đồng hạng, giá trị sai trả 400. Mục thiếu lịch chỉ vào tập không lọc theo thời gian, xếp cuối. Chưa đưa loại hoạt động hoặc đơn vị vào query. Nếu duyệt lọc đơn vị ngoài, cần xác nhận ngữ nghĩa, danh mục và trường được phép công khai trước.
- **Xác thực và phạm vi.** Đọc ẩn danh. Backend kiểm tra đủ ba điều kiện ở §3 trước khi tìm kiếm, lọc, sắp xếp và phân trang. Tập `progress/completed` và phạm vi của API hiện hành chỉ là điểm xuất phát để rà soát allowlist, cần xác nhận ánh xạ cụ thể theo §6.1. DTO chỉ chứa ID, tên, trạng thái public, ảnh công khai, địa điểm hiển thị và thời gian bắt đầu. Nổi bật dùng endpoint riêng ở D.
- **Tương thích và lý do.** Đề xuất endpoint mới để giữ URL và dạng response cũ. Trước khi đưa vào sử dụng, rà soát mọi đường đọc Public, gồm endpoint cũ và ảnh, theo cùng chính sách. Nếu nguồn hiện có chưa được xác minh, UI dùng thông báo chưa khả dụng. Giới hạn trang và khóa sắp xếp giúp danh sách tải thêm dự đoán được.

```json
{
  "items": [
    {
      "id": 42,
      "name": "Hoạt động cộng đồng",
      "status": "progress",
      "imageUrl": null,
      "location": "Khuôn viên trường",
      "startAt": "2027-01-10T01:00:00Z"
    }
  ],
  "nextCursor": null
}
```

### B. Chi tiết hoạt động công khai — P1

- **Khoảng trống và nhu cầu.** Thẻ public thiếu đích cho lịch đầy đủ, mô tả và hướng dẫn tham gia. Response cán bộ có dữ liệu theo phiên.
- **Hợp đồng.** `GET /api/v1/activities/public/:id`, ID nguyên dương hợp lệ. Query và body không có. Chỉ trả DTO allowlist; tài nguyên ngoài tập công khai trả 404, kể cả khi tồn tại ở workspace. Mô tả đề xuất dạng text công khai, ảnh dùng URL đọc public và kiểm tra cùng phạm vi hiển thị.
- **Xác thực và phạm vi.** Đọc ẩn danh, dùng cùng policy với A và C theo lát cắt được duyệt. `capacity`, `remainingSeats` và `registrationClosesAt` chỉ xuất hiện sau khi duyệt công khai từng trường và nguồn tính. Hạn dùng chính sách đăng ký và đồng hồ backend, số chỗ dùng số đăng ký hợp lệ theo quy tắc hiện tại. Với dữ liệu chưa được duyệt, bỏ các trường tùy chọn. Không trả danh sách người tham gia, tệp nội bộ, tọa độ kiểm chứng, phiên QR, phân công, công văn, ID người duyệt hoặc thông tin liên hệ nội bộ.
- **CTA và tương thích.** Khách thấy “Đăng nhập” khi có luồng tham gia khả dụng được duyệt. Với sinh viên, CTA đăng ký hoặc trạng thái đã đăng ký dựa trên dữ liệu workspace theo phiên. Backend tiếp tục xác thực khi ghi qua endpoint hiện tại. Giữ link workspace cũ và giữ response public độc lập với cookie. Chốt riêng hành vi quay lại sau login nếu cần.

```json
{
  "id": 42,
  "name": "Hoạt động cộng đồng",
  "description": "Mô tả đã được phép công khai.",
  "status": "progress",
  "imageUrl": null,
  "location": "Khuôn viên trường",
  "startAt": "2027-01-10T01:00:00Z",
  "endAt": "2027-01-10T04:00:00Z"
}
```

### C. Sắp diễn ra và lịch hoạt động — P2

- **Khoảng trống và nhu cầu.** Tập hiện tại không hỗ trợ lịch tương lai đầy đủ. UI cần danh sách theo ngày hoặc khoảng lịch với múi giờ Việt Nam và giới hạn tải.
- **Hợp đồng.** Mở rộng `GET /api/v1/activities/public` sau A bằng `view=upcoming`. Query `from,to,limit,cursor` theo A, yêu cầu hai mốc khi tải lịch, đề xuất tối đa 92 ngày/lần. Mặc định sắp theo `startAt,id` tăng dần. Body không có. Lọc theo **thời điểm bắt đầu** trong `[from,to)` và `startAt > serverNow`; loại trừ mục thiếu lịch. Response theo A, bổ sung `endAt` trong projection lịch. UI nhóm theo `Asia/Ho_Chi_Minh`; mốc gửi bằng ISO 8601 có offset, thời gian trả về ISO UTC.
- **Xác thực và phạm vi.** Đọc ẩn danh. Chỉ dùng hoạt động đã qua quy trình duyệt và công bố tương ứng, phạm vi công khai được phê duyệt, không có draft/hủy hoặc hồ sơ bị từ chối. Phải xác nhận tập trạng thái được phép trước khi mở, gồm quyết định có thể đưa `published` vào public và cách xử lý trạng thái khác. Không suy ra được phép công khai chỉ từ thời gian bắt đầu.
- **Tương thích và lý do.** Chế độ opt-in trên endpoint mới, giữ projection mặc định và `GET /activities`. Dùng cùng hợp đồng lọc và cursor cho danh sách/lịch, tránh tải toàn bộ. Nếu chưa duyệt tập trạng thái public tương lai, chưa bật phần “Sắp diễn ra”.

```json
{
  "items": [
    {
      "id": 78,
      "name": "Hoạt động sinh viên",
      "status": "published",
      "startAt": "2027-02-08T01:00:00Z",
      "endAt": "2027-02-08T04:00:00Z",
      "location": "Khuôn viên trường",
      "imageUrl": null
    }
  ],
  "nextCursor": null
}
```

### D. Hoạt động nổi bật — P2

- **Quy tắc đã xác nhận.** Tại thời điểm đọc, backend áp dụng chính sách Public ở §3, lọc `hoat_dong.pham_vi = 'toan_truong'` và `hoat_dong.trang_thai = 'completed'`, chọn mục hoàn thành gần nhất. `pham_vi = null` có trong truy vấn public hiện hành nhưng chưa xác nhận là toàn trường, nên loại khỏi tập nổi bật. Chọn lại tự động mỗi lần đọc theo dữ liệu đã commit. Kết quả rỗng giữ empty state ở §3.
- **Bằng chứng và giới hạn thời gian.** Schema có `chi_tiet_hoat_dong.thoi_gian_ket_thuc` là mốc lịch. Finalize có thể chạy sau mốc đó và chỉ cập nhật trạng thái sang `completed`, chưa thấy timestamp chuyển trạng thái trong schema. `yeu_cau_duyet_hoat_dong.thoi_gian_xu_ly` là mốc xử lý hồ sơ. Timestamp NOTI-13/14 phát sinh theo nhóm người đăng ký, có thể vắng nếu không có người nhận. Vì vậy chưa chốt được nguồn thời gian xác nhận hoàn thành có đủ dữ liệu. Cần xác minh nguồn sự kiện đáng tin cậy. Nếu chỉ có giờ kết thúc theo lịch, dùng mốc đó làm đại diện chỉ khi chủ dự án duyệt rõ sai khác trong trường hợp chốt trễ hoặc khác thứ tự lịch. ID giảm dần chỉ đề xuất để phân giải khi cùng mốc đã xác nhận. [Schema](../backend/prisma/schema.prisma) · [Finalize và thông báo](../backend/src/modules/activities/activities.service.ts) · [Vòng đời và scheduler](architecture.md#6-state-machine-và-quy-tắc-thời-gian)
- **Hợp đồng đề xuất.** `GET /api/v1/activities/public/featured`, đọc ẩn danh, query/body không có. Trả `200` với `item` là DTO thẻ A hoặc `null` nếu không có hoạt động đủ điều kiện. Chưa triển khai truy vấn cho tới khi chốt được nguồn xếp hạng. Đề xuất đọc lại từ dữ liệu đã commit để lần tải tiếp theo phản ánh mục mới. Endpoint đọc riêng giữ hợp đồng danh sách và cho phép xử lý tải/rỗng/lỗi độc lập.

```json
{
  "item": {
    "id": 42,
    "name": "Hoạt động cộng đồng toàn trường",
    "status": "completed",
    "imageUrl": null,
    "location": "Khuôn viên trường",
    "startAt": "2027-01-10T01:00:00Z"
  }
}
```

Khi rỗng, response là `{"item":null}`.

### E. Tin tức và quản lý bài đăng — quản lý ngoài phạm vi hiện tại

Tin tức hiện dùng `bai_dang` và `GET /posts/public` qua module hệ thống. Giữ API này cho News Feed. Chuông `notifications` là dữ liệu cá nhân theo phiên và người nhận. Hoạt động có vòng đời riêng. Thông báo công khai là nhu cầu chưa xác định, chưa có bằng chứng về phân loại hay endpoint công khai riêng trong phần code khảo sát. Nếu chủ dự án cần một kênh độc lập, phải chốt nguồn phát hành, thời hạn hiển thị, phân loại và thẩm quyền trước khi thiết kế model/endpoint riêng. [Schema bài đăng](../backend/prisma/schema.prisma) · [Kiến trúc bài đăng](architecture.md#1411-bài-đăng-và-news-feed-nhóm-11-module-posts) · [Endpoints hiện tại](../backend/src/modules/system/system.controller.ts)

- **Đã xác nhận.** Redesign hiện tại chỉ thiết kế khu vực đọc tin trên Public và dùng nguồn bài đăng thật nếu khả dụng. Quản lý bài đăng, gồm màn CRUD, module, API ghi, cơ sở dữ liệu và phân quyền, để dành cho nhiệm vụ độc lập sau redesign. Khi nguồn đọc thiếu hoặc lỗi, thể hiện trạng thái tương ứng.
- **Đề xuất mở rộng sau.** Màn quản lý bài đăng đã được đặc tả tại §14.11.1. Các hợp đồng dưới đây chỉ lưu làm tham chiếu cho giai đoạn sau.
- **Hợp đồng đề xuất.** Các path backend dưới `/api/v1`. Trường dữ liệu dựa trên `bai_dang` và codec §10. Giữ `draft → published ↔ hidden`, mốc publish đầu tiên và quy tắc cập nhật `lastEditedAt`. Giữ HTML allowlist và giới hạn ảnh JPG/JPEG/PNG/WEBP ≤5 MB. `imageId` là tham chiếu tệp hợp lệ do backend xác minh nếu adapter/contract ảnh được phê duyệt. Chốt contract upload hiện hữu trước khi nối UI chọn ảnh.

| Method và endpoint | Query / request DTO | Response DTO mẫu |
|---|---|---|
| `GET /posts` | `status=draft\|published\|hidden`, `q`, `page` mặc định 1, `pageSize` mặc định 10, tối đa 50. Body không có. Chốt literal theo từ điển kiến trúc trước triển khai. | `{"items":[{"id":7,"title":"Tin hoạt động","status":"draft","publishedAt":null}],"total":1}` |
| `GET /posts/:id` | Query/body không có. | `{"id":7,"title":"Tin hoạt động","html":"<p>Nội dung</p>","status":"draft","imageUrl":null}` |
| `POST /posts`, `PATCH /posts/:id` | Query không có. JSON `{"title":"Tin hoạt động","html":"<p>Nội dung</p>","imageId":null}`. Tạo bản nháp hoặc lưu nội dung theo quyền và trạng thái đã chốt. | `{"id":7,"status":"draft"}` |
| `POST /posts/:id/publish`, `POST /posts/:id/hide`, `POST /posts/:id/restore` | Query/body không có. Ví dụ phản hồi publish. | `{"id":7,"status":"published","publishedAt":"2027-01-10T01:00:00Z"}` |
| `DELETE /posts/:id` | Query/body không có. | `204 No Content` khi thành công. |

- **Xác thực, công khai và tương thích.** Mọi endpoint quản lý yêu cầu phiên hợp lệ, Admin quản lý mọi bài, Manager chỉ bài mình theo §14.11. Backend kiểm tra ownership, trạng thái và sanitize nội dung. DTO quản trị không công khai. Bài published tiếp tục ra feed hiện có theo contract cũ. Preview dùng nội dung form tại chỗ và giữ quy tắc sanitize khi hiển thị. Chức năng công khai feed chạy được theo contract hiện có trong khi đề xuất quản trị chờ phê duyệt.

### F. Thông báo công khai độc lập — mở rộng sau nếu xác nhận nhu cầu

- **Khoảng trống và nhu cầu.** Nếu có thông báo chính thức với thời hạn hiển thị riêng, UI cần nguồn đọc được khi chưa có phiên và phân biệt với bài tin tức, hoạt động và chuông cá nhân.
- **Hợp đồng dự kiến.** `GET /api/v1/announcements/public`, query `limit` mặc định 10, tối đa 30, `cursor` opaque, body không có. Sắp theo `publishedAt,id` giảm dần. DTO logic có ID, tiêu đề, nội dung văn bản, thời điểm phát hành và hạn hiển thị nullable. Cấu trúc logic này chưa quyết định bảng, cột hoặc cơ chế phát hành.
- **Phạm vi và tương thích.** Đọc ẩn danh, chỉ trả thông báo chính thức được phép công khai và còn hiệu lực theo đồng hồ server. Backend áp dụng chính sách xuất bản dự kiến sau khi duyệt thẩm quyền và nguồn lưu. DTO không có thông tin người nhận, tác giả nội bộ hoặc chi tiết kỳ duyệt. Endpoint mới độc lập feed và chuông, dùng cho vùng thông báo công khai nếu có nội dung phù hợp.

```json
{
  "items": [
    {
      "id": 15,
      "title": "Thông báo chính thức",
      "text": "Nội dung đã được duyệt công khai.",
      "publishedAt": "2027-01-10T01:00:00Z",
      "expiresAt": null
    }
  ],
  "nextCursor": null
}
```

Các tính năng đề xuất hoạt động, minh chứng, phục hồi tài khoản và thống kê đầy đủ đã có phạm vi trong kiến trúc. Guideline này giữ trạng thái hiện tại, dẫn chiếu §14–16 khi chủ dự án mở lát cắt đó. Theme, responsive, bố cục, skeleton và badge không cần API riêng.

## 7. Bất biến nghiệp vụ và bảo mật

- `id_vai_tro` và role liên kết là cơ sở phân quyền. `loai_nguoi_dung` mô tả phân loại/chức trách, có thể là điều kiện bổ sung theo policy và không thay thế permission key. Backend quyết định quyền truy cập, phạm vi, ownership và action. Danh mục điều hướng phản ánh quyền hiện hành. [Kiến trúc §5](architecture.md#5-phân-quyền-xác-thực-và-định-danh)
- Giữ quy trình hồ sơ, kế hoạch, công văn, phiên bản, xét duyệt và công bố. Bảo toàn thao tác hủy, sự cố, tiếp tục, kết thúc, điều kiện nhiệm vụ và xử lý tệp. Giữ nháp phân công theo người dùng/hoạt động, phản hồi trạng thái stale/duplicate và xác nhận khi rời form có thay đổi.
- Giữ đăng ký/tự hủy, cutoff do backend tính, thời gian server, phiên QR động, GPS, FaceIO, bước xác nhận và cách tính điểm. Màu hoặc trạng thái nút chỉ phản ánh điều kiện hiện tại của giao diện. Giữ query QR trong luồng hiện hữu và tránh đưa proof vào log, phân tích hành vi hoặc liên kết chia sẻ.
- Giữ deep link, dữ liệu form, tab và bộ lọc cần thiết. Duy trì hành vi phân trang/cursor, lỗi tải và đổi phiên. Giữ ranh giới proxy, kiểm tra origin và quyền truy cập private storage. Nội dung HTML của bài đăng đi qua cơ chế sanitize, nội dung người dùng nhập được render an toàn.
- Trạng thái lỗi, thiếu thẩm quyền và dịch vụ tạm dừng có nhãn rõ. Giữ các chức năng tạm khóa ở trạng thái chưa khả dụng. Dữ liệu Public chỉ gồm trường và tài nguyên đã được duyệt công khai. [Kiến trúc §6–12](architecture.md#6-state-machine-và-quy-tắc-thời-gian) · [Router](../frontend/src/app/system/page.tsx) · [Proxy](../frontend/src/app/api/backend/%5B...path%5D/route.ts)

## 8. Lộ trình và nghiệm thu

Mọi giai đoạn chỉ bắt đầu sau khi duyệt phạm vi. Bất biến ở §7 áp dụng xuyên suốt, gồm quyền, API hiện hành, schema, dữ liệu, seed và URL. API bổ sung ở §6 chỉ được triển khai sau khi chủ dự án duyệt proposal và giao nhiệm vụ riêng. Public phase giới hạn ở giao diện đọc và trình bày dữ liệu thực, giữ quản lý bài đăng cho giai đoạn sau. Nổi bật là tính năng chỉ đọc. Các kiểm thử có ghi dữ liệu chỉ chạy trên môi trường test tách biệt đã xác nhận.

| Phase | Phạm vi và thành phần | Phụ thuộc / rủi ro | Tiêu chí nghiệm thu | Test cần chạy | Phần phải bảo toàn |
|---|---|---|---|---|---|
| 0 – Chuẩn bị | Duyệt guideline, route map, palette, ảnh cổng trường, phạm vi API và từng phase. | Mâu thuẫn bố cục/tính năng giữa nguồn có thẩm quyền và proposal. | Chốt asset, vùng crop, mô hình theme, phạm vi public và danh sách quyết định còn mở. | Rà tài liệu, đối chiếu route/DTO và tính tương phản màu tĩnh. | Giữ nguyên mã, hợp đồng và dữ liệu. |
| 1 – Tokens và shared | Theme, header/footer, button, field, dialog, toast, badge, trạng thái. | CSS hardcode, native controls, overlay và thay đổi kích thước khi hydrate. | Đổi tức thì, theme giữ khi reload/route/đăng nhập lại, ba theme dùng chung component. | Lint, typecheck, build, smoke keyboard/focus, color/zoom/reflow, public E2E. | Giữ AuthProvider, cookie phiên, skip link, action semantic và backend guard. |
| 2 – Public và Login | Hero ảnh trường, giới thiệu, khu vực đọc tin và hoạt động, footer, auth, trạng thái đề xuất. | Crop, nguồn đọc tin, điều kiện công khai, nguồn thời gian hoàn thành, phiên lỗi và FaceIO. | Tên trường đọc được, feed/cursor/retry đúng, CTA theo phiên, dữ liệu thật. Nổi bật hiển thị một mục hoặc empty state khi nguồn đã sẵn sàng. Thể hiện phụ thuộc nguồn khi API chưa khả dụng. | `homepage.spec.ts`, `public.spec.ts`, kịch bản login trong `auth-system.spec.ts`, kiểm tra ảnh thật nhiều viewport và ca Public dưới đây. | Giữ auth/FaceIO, luồng đề xuất, anchor và API hiện tại. Phạm vi chỉ đọc cho tin và nổi bật. |
| 3 – Student | Hoạt động, đăng ký, điểm danh, kết quả, nhiệm vụ, minh chứng và hồ sơ. | QR deep link, quyền sinh viên, điểm và trạng thái hết phiên. | Đăng ký/tự hủy đúng điều kiện, kết quả đúng nguồn, QR/GPS/FaceIO và submit cuối ổn định. | `auth-system.spec.ts`, E2E sinh viên theo dữ liệu test, QR hợp lệ/hết hạn và lỗi thiết bị, keyboard và mobile. | Giữ cutoff, proof, công thức điểm, điều kiện task và form minh chứng khóa. |
| 4 – Staff và Officer | Editor, danh sách, tiến độ xét duyệt, phiên, nhiệm vụ, chi tiết và lịch sử. | Mất nháp/tệp, link sai lần gửi, hiển thị sai quyền hoặc tab tạm dừng. | Đủ nhánh vai trò/chức trách/phạm vi, giữ form qua tab, phiên và thao tác theo trạng thái, lịch sử đúng hồ sơ. | `activity-editor.spec.ts`, `officer-workspace.test.mjs`, `activity-image-preview.spec.ts`, `location-picker.spec.ts`, `geocoding.spec.ts`; kiểm tra quyền trên fixture. | Giữ phiên bản, quyết định xét duyệt, bản nháp BTC, quy trình công bố và khóa duyệt hoàn thành. |
| 5 – Admin | Tài khoản, import, phòng ban, tra cứu điểm. | Bảng rộng, thao tác ảnh hưởng quyền truy cập, lỗi theo dòng import. | Bảng và dialog thao tác được ở mobile, tạo/import/khóa/mở khóa đúng xác nhận và có lỗi rõ. | `auth-system.spec.ts` nhóm Admin, E2E tạo/import/khóa trên môi trường test tách biệt, tải mẫu theo quyền. | Giữ role, contract import, session và dữ liệu tài khoản thật. |
| 6 – Regression | Nghiệm thu mọi vai trò, ba theme, responsive, trợ năng, API và deep link. | Hồi quy chéo giữa theme, quyền, tải dữ liệu và điều hướng. | Đạt checklist dưới đây và nghiệm thu các luồng trọng yếu trên môi trường test. | Lint, typecheck, build, Playwright, officer workspace, kiểm thử tích hợp backend phù hợp trên môi trường đã xác nhận. | Giữ hợp đồng public/private, session, URL và trạng thái nghiệp vụ. |

### Checklist nghiệm thu

- [ ] Kiểm tra route, alias, query, refresh, back/forward, link thông báo, QR và template download.
- [ ] Đối chiếu ma trận quyền khách, sinh viên, nhân viên, cán bộ hai nhóm theo chức trách và Admin. Kiểm tra người dùng mất phiên, thiếu quyền, ID ngoài phạm vi và thao tác theo trạng thái.
- [ ] Kiểm tra ba theme ở trang, dialog, dropdown, bảng, form, toast, nội dung bài và vùng QR. Kiểm tra reload, route, logout/login, cookie sai/thiếu và màu focus.
- [ ] Kiểm tra 320–390 px, mobile lớn, tablet, desktop, wide và zoom 200%. Không có cuộn ngang toàn trang, nút hành động truy cập được, bảng giữ cuộn trong vùng có tên.
- [ ] Kiểm tra keyboard, skip link, thứ tự heading, vùng focus, trả focus, Escape, trạng thái live, nội dung tiếng Việt và đọc màn hình ở các luồng chính.
- [ ] Kiểm tra tải/rỗng/lọc rỗng/thử lại/pending/disabled/lỗi/xác nhận. Kiểm tra dữ liệu thực tế của ảnh, feed, đăng ký, điểm và lịch sử.
- [ ] Kiểm tra khóa tạm thời, gửi lặp, lưu nháp, dữ liệu tệp/phiên bản, lỗi import theo dòng và thông báo theo đúng đích.
- [ ] Nếu có API mới được duyệt, kiểm thử allowlist trường trả về, query sai, cursor, ẩn danh, quyền truy cập, múi giờ và tính tương thích API cũ.
- [ ] Hoạt động chờ xét duyệt, bị từ chối, đã duyệt nhưng chưa công bố hoặc thiếu điều kiện công khai đều vắng khỏi Public. Hoạt động đã duyệt, công bố chính thức và đủ điều kiện xuất hiện trong tập dữ liệu theo phạm vi/bộ lọc của nguồn đọc.
- [ ] Hoạt động cấp khoa, thiếu phạm vi toàn trường xác định hoặc toàn trường chưa hoàn thành đều vắng khỏi kết quả nổi bật.
- [ ] Chọn đúng một hoạt động toàn trường đủ điều kiện hoàn thành gần nhất theo nguồn thời gian đã chốt. Thử trường hợp thứ tự kết thúc theo lịch khác thứ tự xác nhận hoàn thành.
- [ ] Sau khi hoạt động toàn trường mới hoàn thành và đủ điều kiện, lần đọc tiếp theo tự thay thế mục cũ. Khi không có mục đủ điều kiện, trả `item: null` và hiển thị empty state, phân biệt với lỗi tải hoặc thiếu nguồn.
- [ ] Public chỉ có khu vực đọc tin. Phạm vi nghiệm thu hiện tại loại trừ quản lý bài đăng và CRUD hoạt động nổi bật.

[Bộ kiểm thử frontend hiện tại](../frontend/tests) · [Playwright config](../frontend/playwright.config.ts) · [DoD UI](ui-design.md#13-checklist-nghiệm-thu-ui-definition-of-done)

## 9. Quyết định và điểm cần duyệt

| Trạng thái | Nội dung |
|---|---|
| **Đã xác nhận** | Modern Enterprise, nhận diện xanh UTE, cổng Public dùng ảnh cổng trường đã chọn, ba theme mặc định Sáng và lưu theo trình duyệt, phạm vi tất cả workspace, bảo toàn nghiệp vụ và deep link. API bổ sung ở mức đề xuất. |
| **Đã xác nhận** | Public chỉ hiển thị hoạt động đã duyệt, công bố chính thức và đủ điều kiện công khai. Nổi bật tự chọn tối đa một hoạt động toàn trường hoàn thành gần nhất, tự thay thế khi có mục đủ điều kiện mới hơn và có empty state khi rỗng. Tin tức chỉ đọc, quản lý bài đăng để sau. |
| **Đề xuất** | Palette/tokens ở §2, control radio và cookie `cm_theme`, sidebar/drawer theo vai trò, hero desktop và ảnh trên chữ dưới ở mobile, API public collection/detail rồi lịch/nổi bật theo phê duyệt. |
| **Chưa xác định** | Vùng crop theo viewport, thông tin footer, ánh xạ trạng thái vòng đời và nguồn chứng minh duyệt/công bố cho từng luồng, cách xử lý bản ghi lịch sử thiếu bằng chứng, các trường chỗ còn lại/hạn được phép công khai và nguồn đơn vị tổ chức nếu cần lọc. |
| **Chưa xác định** | Nguồn timestamp xác nhận hoàn thành hoặc phê duyệt giờ kết thúc theo lịch làm mốc đại diện. Nhu cầu thông báo công khai độc lập và thời điểm mở tính năng đang khóa. |

Điểm dừng của giai đoạn này là duyệt tài liệu và quyết định phạm vi. Các giá trị palette đã được tính tương phản ở mức cặp màu tĩnh. Crop, theme runtime, quyền trên môi trường chạy và E2E được xác minh trong các phase triển khai tương ứng.
