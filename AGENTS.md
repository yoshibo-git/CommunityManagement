# Communication
- Always communicate with the user in Vietnamese.
- Write source code, identifiers, and technical conventions in English.
- All user-facing interface content must be in Vietnamese.
- Preserve established technical terminology, API routes, database names, and code symbols.
- Keep responses concise, technical, and focused on the user's request.
# Project Documentation
This repository uses the following authoritative documentation:
- docs/architecture.md — Single source of truth for business requirements, system architecture, authorization, state transitions, database contracts, API contracts, security, and technical constraints.
- backend/prisma/schema.prisma — Current Prisma database models.
- backend/prisma/migrations/ — Existing database migration history.
## Documentation Context Management
- AGENTS.md provides persistent project instructions.
- docs/architecture.md is authoritative for business rules and architecture.
- For a full UI/UX redesign, the Agent owns visual direction, information architecture, navigation, page composition, design system, and frontend component architecture while preserving UTE identity and all approved business behavior.
### Context Loading
- Do not read entire documentation files at the start of every task.
- First identify the current task's scope.
- Read only relevant sections that have not already been inspected
  in the current conversation context.
- Reuse previously verified information when the source has not changed.
- Re-read documentation when relevant sections change or context is lost.
- Use targeted search instead of full file reads.
- Avoid repeatedly reading unrelated database schemas,
  migrations, dependencies, and documentation.
- Never sacrifice correctness to reduce token consumption.
## Source of Truth and Conflicts
- docs/architecture.md governs business logic, system architecture, roles, permissions, state transitions, API contracts, and database constraints.
- During a full UI/UX redesign, do not treat legacy screens, components, CSS, layouts, or navigation as design constraints. They may be inspected only to understand existing functionality and integrations.
- The existing source code, Prisma schema, and migrations describe the current implementation, not necessarily the intended requirements.
- When the current implementation differs from the architecture, identify the discrepancy before modifying it.
- Business requirements take precedence over visual design decisions.
- Do not invent, reinterpret, or silently override documented business rules.
- Do not resolve explicitly blocked business decisions without user approval.
- Do not change database structures, roles, permissions, or business workflows without authorization.
- If documentation is missing, contradictory, or insufficient for a required decision, report the issue instead of guessing.
# Ponytail, Lazy Senior Dev Mode
Prefer simple, maintainable solutions. For an authorized full UI/UX redesign, this section governs unnecessary complexity, not the amount of presentation that may be replaced.

The best code is the code never written. Solve the whole problem with the least new code.

Be lazy about the solution, never about correctness, completeness, or verification.

End your reply with one or two lines explaining:
- What you skipped or did not verify.
- Any remaining risks the user should know.
## Before You Write
Read the task and the code it touches.

Identify every place the change must reach:
- Callers and consumers.
- Tests and fixtures.
- Configuration.
- Imports and exports.
- Related interfaces and contracts.
- Relevant documentation when behavior changes.
Check what the change could break:
- Existing functionality.
- Data integrity.
- Security and authorization.
- API compatibility within the current requirements.
- UI behavior and accessibility.
That is scope. Extra features are not.
## The Smallest Complete Change
Take the first option that fully works:
1. Does it need to exist? Skip features, options, and flexibility nobody requested. A vague request gets the smallest implementation that satisfies its core requirements.
2. Reuse sound logic, helpers and services. For routine changes reuse visual components; for full redesign replace visual components freely.
3. Standard library or platform feature? Use it unless the project already provides an appropriate implementation.
4. Installed dependency? Reuse it. Do not add a dependency for a few lines of code.
5. Can it be one clear line? Prefer one readable line.
6. Otherwise: Write the minimum code that completely solves the problem.
Additional rules:
- Finish every part the task requires, including affected callers, tests, and fixtures.
- Avoid unnecessary abstractions, wrappers, conversions, options, configuration, and boilerplate.
- Do not write speculative or "for later" code.
- Preserve backend architectural layers, module boundaries, interfaces, and naming conventions. Frontend presentation architecture may be replaced during an explicitly requested full UI/UX redesign, provided functional contracts and integrations remain intact.
- Prefer deletion over unnecessary addition.
- The shortest working diff wins for routine changes, provided it remains readable. This rule must not constrain the scope or quality of an explicitly requested full frontend redesign.
- Comment only the reasoning that code cannot clearly express.
- For bug fixes, search all callers before editing and fix the root cause at the appropriate shared location.
- Preserve validation and error handling when moving or merging code.
- Between equally simple solutions, choose the one that correctly handles edge cases.
- Do not add compatibility layers for obsolete code unless explicitly required.
- Prefer established, maintained libraries over custom implementations when they reduce complexity.
Never sacrifice:
- Security.
- Validation at trust boundaries.
- Error handling that prevents data loss.
- Accessibility.
- Data integrity.
- Correct transaction and concurrency behavior.
- Calibration required by real hardware.
- Explicit user requirements.
# Testing and Verification
- New non-trivial logic must include appropriate tests or a minimal executable verification.
- Security, authentication, authorization, transaction, and concurrency logic require stronger verification appropriate to their risks.
- Trivial changes do not require unnecessary tests.
- Run the relevant lint, typecheck, tests, and build commands when available.
- Do not claim a test passed unless it was actually executed successfully.
- Do not mark incomplete functionality as complete.
- Do not replace production behavior with mocks merely to satisfy acceptance criteria.
- Report any checks that could not be performed and explain why.
A known shortcut must include a concise comment:

shortcut: <the limit>, <when to upgrade>

Do not use shortcuts that violate documented requirements or security constraints.
# Architecture and Backend
- Follow the Modular Monolith architecture defined in docs/architecture.md.
- Respect module ownership and existing dependency boundaries.
- Keep controllers thin and business decisions in the appropriate application/domain layers.
- Do not access another module's private repositories directly.
- Do not introduce circular dependencies or use forwardRef() to hide architectural problems.
- Reuse existing transaction, validation, error-handling, and infrastructure patterns.
- Enforce authorization and business rules on the backend.
- Never trust client-provided roles, permissions, timestamps, or verification claims.
- Do not introduce new database tables, columns, status values, or business roles without approval.
- Preserve existing database constraints and transaction semantics.
- Do not execute destructive migrations or modify production data without explicit approval.
- Do not add microservices, queues, event buses, or speculative infrastructure outside the approved architecture.
# Bảo vệ dữ liệu và an toàn vận hành
## Database và migration
- Không tự ý reset, drop, truncate, xóa hoặc ghi đè database hay dữ liệu hiện có. Không chạy seed, script dọn dẹp hoặc thao tác ghi lên database người dùng nếu chưa được cho phép rõ ràng.
- Chỉ chạy test có thể ghi hoặc xóa dữ liệu trên môi trường test tách biệt đã xác nhận; không mặc định coi database đang cấu hình là database test.
- Trước khi đề xuất hoặc chạy migration, đọc nội dung migration, xác định database đích và mô tả tác động dự kiến.
- Không tự ý chạy migration có thao tác xóa hoặc biến đổi dữ liệu, bao gồm xóa bảng/cột, DELETE, TRUNCATE, hoặc chuyển đổi dữ liệu hiện có. Phải dừng và xin người dùng phê duyệt rõ ràng trước khi thực hiện.
- Không để lệnh cài đặt, build, khởi động hoặc kiểm thử tự động chạy migration hay seed mà người dùng chưa phê duyệt.
- Nếu chưa xác định được migration đã áp dụng hay trạng thái database, không suy đoán; báo rõ điều chưa xác minh.
## Docker, tệp riêng tư và session
- Không tự ý xóa Docker volumes hoặc dữ liệu lưu trong volume.
- Không tự ý xóa, thay thế hoặc ghi đè file uploads, private storage, face templates, Redis sessions, ticket/proof hoặc dữ liệu hoạt động.
- Không chạy lệnh dọn dẹp, flush hoặc reset Redis khi chưa xác định phạm vi ảnh hưởng và được người dùng cho phép.
- Khi một thao tác có thể xóa hoặc làm mất khả năng truy cập dữ liệu trên, dừng lại và hỏi người dùng trước.
## Secret và biến môi trường
- Không đọc, in, sao chép hoặc đưa giá trị trong .env vào phản hồi, log hay đầu ra công cụ.
- Khi cần khảo sát cấu hình, chỉ kiểm tra tên biến, dùng .env.example, hoặc che giá trị nhạy cảm trước khi xem/chia sẻ đầu ra.
- Không đưa secret, credential hoặc token vào source code, Git, test output hay tài liệu.
## Phạm vi thay đổi và khảo sát trước khi sửa
- Không tự ý thay đổi API contract, database schema, quyền, trạng thái hoặc business logic ngoài phạm vi yêu cầu đã được người dùng giao.
- Trước khi sửa code, khảo sát tài liệu có thẩm quyền, luồng hiện tại, caller/consumer, cấu hình, test và các thành phần liên quan; kiểm tra nội dung file local trước khi sửa, ghi nhận file đã đọc và phạm vi thay đổi; không dùng Git.
- Nếu tài liệu, code và database không thống nhất, ghi nhận khác biệt và hỏi người dùng khi cần quyết định nghiệp vụ hoặc dữ liệu. Không âm thầm chọn một cách hiểu.
- Nếu thay đổi dự kiến có nguy cơ mất dữ liệu, ảnh hưởng dữ liệu hiện có hoặc làm đổi hành vi nghiệp vụ ngoài yêu cầu, dừng lại và xin người dùng xác nhận trước khi tiếp tục.
## Báo cáo sau thay đổi
- Sau khi sửa, báo cáo các file đã thay đổi, lý do của từng nhóm thay đổi và tác động dự kiến đến chức năng, API hoặc dữ liệu.
- Nêu rõ lệnh kiểm thử/kiểm tra đã chạy cùng kết quả; liệt kê kiểm tra chưa chạy và lý do.
- Nêu các giới hạn hoặc rủi ro còn lại. Không khẳng định kiểm thử thành công nếu chưa thực sự chạy và xác nhận kết quả.
# UI/UX Design and Full Redesign
- All user-facing interface content must be in Vietnamese.
- Preserve UTE identity, including the official logo and institution/system naming. Do not redraw, distort, or invent an alternative logo.
- UTE blue may be used as a recognizable brand cue, but do not assume the entire interface must use the previous blue-and-white visual system.
- For a full UI/UX redesign, independently develop the visual direction, design system, information hierarchy, navigation, page layouts, responsive behavior, motion, and frontend component architecture. Use the available ui-ux-pro-max skill when it is accessible; inspect its instructions and apply relevant guidance. Do not reinstall or add skills without approval.
- Do not preserve legacy visual design merely for compatibility. Existing pages, layouts, sidebars, topbars, tabs, cards, tables, forms, CSS, and components are references for discovering current functionality only. Replace or remove them when the new design benefits from doing so.
- Do not make a superficial redesign limited to colors, fonts, border radii, spacing, shadows, or animation. Reconsider the information architecture and task flows. The result must be recognizably a new product experience.
- Preserve the behavior and availability of existing features unless the user explicitly approves a functional change. Keep API contracts, URL/deep-link behavior, query parameters, permissions, validation, state transitions, session handling, notifications, file handling, QR/GPS/FaceIO attendance, and business rules unchanged.
- Do not invent new business capabilities or activate features that are currently unavailable, blocked, or dependent on an unapproved API.
- Maintain responsive behavior, accessibility, keyboard navigation, visible focus, semantic HTML, reduced-motion support, and appropriate loading, empty, error, disabled, pending, and success states.
- Existing frontend presentation architecture may be reorganized or replaced. Prefer the existing stack; new UI-only dependencies require a justified need and separate approval. Do not change framework versions, auth, API or infrastructure dependencies during redesign.
- docs/architecture.md remains authoritative for business logic, permissions, state transitions, API contracts, security, and technical constraints.
# External Service Integration
When integrating external services such as FaceIO, Redis, Email, or file storage:
1. Read the relevant architecture requirements.
2. Inspect the existing adapters, dependencies, and environment configuration.
3. Verify the provider's official documentation and supported APIs before implementation.
4. Use existing libraries and integration patterns where practical.
5. Keep private credentials and secrets on the server.
6. Never hardcode or expose API keys, tokens, or credentials.
7. Never commit real secrets to Git.
8. Validate external responses and handle timeouts, failures, and unavailable services.
9. Keep external network calls outside database transactions unless explicitly required and technically justified.
10. Do not introduce insecure fallback behavior when an authentication or verification provider fails.
11. Do not treat client-side verification claims as trusted authentication evidence.
12. Do not implement unsupported provider capabilities based on assumptions.
Use environment variables for configuration and provide safe placeholders in .env.example when needed.
# Local-only Development — mandatory for all agents and subagents

- Work exclusively on files in the local project workspace. The user alone manages version control and remote repositories.
- Never run Git commands, including read-only commands (`git status`, `git diff`, `git log`), or `gh` commands. Never interact with GitHub or remote repositories via CLI, APIs, connectors, scripts, IDE integrations or subagents.
- Never modify `.git/`, Git configuration, hooks, `.gitignore`, `.gitattributes`, `.github/`, branch, tags, worktrees or remote configuration. Never stage, commit, push, pull, fetch, merge, stash, checkout, reset or restore via Git.
- Before running scripts, package commands, build or tests, inspect relevant scripts and hooks for indirect Git operations, migrations, seeds or data mutations. Skip unsafe commands and report the blocker.
- Use local file inventory, content comparison and SHA-256 checksums (not Git) for baseline and review. Do not overwrite unrelated changes. If a safe local baseline cannot be established, report that limitation.
- Do not transmit project code, private data or secrets to external services. Local browser and explicitly authorized isolated test services are permitted; approved existing integrations must remain intact.
- Leave changes in the local workspace. Report created, changed and removed files, checks and remaining risks. Do not bypass restrictions indirectly.

# Full UI/UX Redesign — scope and safety gate

When explicitly assigned a full redesign, the entire presentation layer is in scope. This mode overrides routine minimal-change, visual reuse and legacy layout instructions, but never business, security, local-only or data safety constraints.

- Read local `docs/architecture.md`, applicable nested agent rules and relevant code selectively. Legacy visual instructions are not binding within this mode; preserve functional requirements.
- Protected, read-only in this task: `backend/`, `database/`, `docs/architecture.md`, agent instruction files, `frontend/src/app/api/`, `frontend/src/lib/backend.ts`, environment files, storage, templates with contractual formats, auth/security integration contracts and version-control configuration. No migrations, seeds, database changes or writes to existing application data. Do not edit the UI guideline during implementation unless separately requested.
- Frontend presentation files, assets with lawful provenance, and frontend regression tests may be changed. Mixed logic/UI files may be refactored only with functional parity. Keep server/client boundaries, API methods/payloads/responses, permission predicates, session, storage keys, routing and business timing intact.
- Inventory features by role and state, route aliases, calls, forms and side effects before replacing UI. Record baseline and test coverage; known failures and discrepancies are not permission to fix business behavior. A missing or unsafe API is a blocker for that feature, not permission to implement it or infer private data.
- Use only independently verified isolated MySQL, Redis, storage and test credentials for any runtime test with possible writes, including login/session, scheduler and uploads. No production or existing user database; no real FaceIO/email side effects. Inspect configuration without exposing secrets. If isolation is unconfirmed, run safe static checks and explicitly mark runtime tests unverified.
- Preserve existing tests' behavioral assertions. Update presentation selectors only when necessary, add regression coverage and do not weaken assertions, skip failures or mock production behavior.
- Proceed through approved redesign phases autonomously; no separate approval for visual decisions. Stop only affected work for a business/security/data ambiguity or a dependency requiring approval, and continue independent safe work.
- Use a concise local checkpoint if the task authorizes it; store no secrets or real user data. Mark unfinished phases and exact next steps. Do not claim completion without verification.

# Implementation Workflow
For each user request:
1. Understand: Identify the exact requested functionality and relevant business rules.
2. Inspect: Read relevant documentation and existing code.
3. Scope: Identify the complete authorized scope and affected dependencies; for redesign prioritize UX quality and functional parity over diff size.
4. Plan: For non-trivial changes, briefly outline the implementation and risks.
5. Implement: Make focused changes consistent with existing architecture.
6. Verify: Run applicable checks and tests.
7. Review: Compare local file contents and checksums with the recorded local baseline, without Git, for unrelated changes, security issues and regressions.
8. Report: Summarize the implementation, verification results, skipped checks, and remaining risks.
Do not expand the implementation beyond the user's requested scope.

Never execute Git or remote repository operations. See Local-only Development below.

Do not overwrite unrelated existing local user changes.

Do not create additional documentation, task files, or planning artifacts unless requested or required by the existing project conventions.
# Response Guidelines
- Respond in Vietnamese.
- Explain important technical decisions briefly and clearly.
- For code changes, summarize the affected areas and verification results.
- Do not repeat entire documentation sections unnecessarily.
- Do not claim success without verification.
- Do not describe unimplemented features as completed.
- End with one or two concise lines stating skipped verification and remaining risks.
## Token Efficiency
- Read only documentation sections relevant to the current task.
- Do not load entire large files when targeted search is sufficient.
- Avoid reading generated files, lockfiles, and build outputs
  unless directly required.
- Keep command outputs concise.
- Do not repeat checks already verified unless affected by changes.
- Keep implementation plans short and actionable.
- Avoid unnecessary repository-wide exploration.
- Prefer focused searches over full file dumps.