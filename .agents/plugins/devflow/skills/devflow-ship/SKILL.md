---
name: devflow-ship
description: Git flow of a devflow repo through scripts/devflow/flow.mjs — worktree per task, commit only the task's files. Local mode: gate + fast-forward the task branch into dev, fast-forward dev into main with a version tag, push dev/main/tags to the backup remote, no PR, no CI. GitHub mode ("mode": "github"): gate, push the task branch, open a pull request that CI checks with the same gate and a human merges; release tags the remote. Use for every git step after the code is done (dev-loop phase 3 runs `npm run task` directly without this skill), or when the user says "ship", "commit", "land", "merge", "promote", "release", "lên main".
---

# ship

> **Chế độ GitHub** (`"mode": "github"` trong `.devflow.json`): đọc mục "Chế độ GitHub" ở cuối trước — phần còn lại
> mô tả chế độ local.

Repo chạy **local**: clone này là nguồn sự thật, không PR, không CI. Remote (mặc định `origin`) chỉ là
bản sao lưu: script tự push `dev`, `main` và tag sau `land` / `promote`. Nhánh task không bao giờ được
push. Tên nhánh, remote, gate: `.devflow.json` (mặc định `dev` → `main`).

```
feat/… fix/… chore/…  ──land (gate + ff)──►  dev  ──promote (ff + tag vX.Y.Z)──►  main
                                              │                                    │
                                              └──── push remote (sao lưu) ─────────┘
```

Mọi bước git đi qua `scripts/devflow/flow.mjs` (qua `npm run <lệnh>`; repo không có `package.json`
thì `node scripts/devflow/flow.mjs <lệnh>`). Không tự gõ `git merge`/`git rebase` lên `dev`/`main`,
`git worktree add/remove`, hay `git push` (hook chặn). Thêm `--dry-run` để chỉ in các bước sẽ làm.

## Mỗi task / session một worktree

Thư mục repo chính dùng chung: hai session sửa cùng một file thì git không tách được dòng nào của ai.
Vì vậy mỗi task code làm trong worktree riêng.

1. Từ thư mục repo chính: `npm run task -- feat/<scope>-<mô-tả>` → tạo `.agents/worktrees/feat-<scope>-<mô-tả>`
   trên nhánh mới từ `dev` local, link sẵn các thư mục `linkDirs` (`node_modules`, `.husky/_`...).
2. Agent: `đặt working directory cho các lệnh tiếp theo là worktree theo đường dẫn script in ra`. Người: `cd` vào đó.
3. Code, test, `ship`, `land` đều chạy **trong worktree**.
4. Xong (đã land): sau đó chạy lệnh dọn worktree từ checkout chính, rồi từ repo chính `npm run untask -- <nhánh>`.
   Không dùng `git worktree remove --force` hay tháo link và dọn worktree bằng `npm run untask`: phải gỡ link trước, `untask`
   làm việc đó và từ chối nếu worktree còn thay đổi chưa commit.

`ship` ở repo chính, đang ở `dev`, mà còn file thay đổi khác ngoài danh sách (có thể của session khác)
→ tự tách: chép các file đã liệt kê vào worktree tạm, commit (và `--land`) từ đó, trả các file đó về
HEAD ở checkout chính; file khác không bị đụng. Không hỗ trợ `--promote` trong chế độ này. Ở nhánh
khác `dev` mà còn file lạ → dừng. Chỉ người dùng tự commit tay mới dùng `--shared-ok`; agent không
tự thêm cờ này.

## Lệnh

| Lệnh | Làm gì |
|---|---|
| `npm run task -- <type>/<scope>-<mô-tả>` | Tạo worktree cho task từ `dev`. |
| `npm run ship -- (-m "<header>" [-m "<body>"]... \| -F msg.txt) [--verify] [--land] [--promote] [--no-cache] <file>...` | Commit **chỉ** các file liệt kê trên nhánh hiện tại. Đang ở `dev` → tạo nhánh từ header trước. Ở `main` → từ chối. |
| `npm run check` | Chạy đúng gate của `land` (kể cả thay đổi chưa commit), không commit, không merge. |
| `npm run land` | Từ nhánh task: `dev` đã đi trước → tự rebase (conflict → abort, dừng); gate; fast-forward `dev`; push `dev` lên remote. |
| `npm run promote` | Fast-forward `main` lên `dev`; có commit `feat`/`fix`/`perf`/`revert`/breaking từ tag trước → annotated tag `vX.Y.Z` (release notes trong tag); push `dev`, `main`, tag. |
| `npm run sync` | Xoá nhánh local mà `dev` đã chứa hết commit (bỏ qua nhánh đang checkout ở worktree); in danh sách nhánh `ccr-*` đã land còn trên remote để người dùng xoá tay. |
| `npm run cloud-push` | Chỉ phiên cloud: push nhánh `ccr-*` hiện tại lên remote làm backup (chạy `hard-rules` trước, không force, từ chối `dev`/`main`/nhánh khác). Không land. |
| `npm run backup` | Push `dev`, `main`, mọi tag — chạy lại khi lần push tự động trước bị lỗi. |
| `npm run untask -- <nhánh>` | Gỡ worktree của task an toàn (từ repo chính); xoá nhánh nếu `dev` đã chứa nó. |
| `npm run archive -- <change> [--no-land]` | Chạy từ repo chính, change đã land vào `dev` và tick đủ task: worktree `chore/archive-<change>` → `openspec archive -y` → commit → `check` → `land` → `untask`. Từ chối (không đổi gì) khi task chưa đủ hoặc CLI báo lỗi spec → dùng `$openspec-archive-change`. `--no-land` dừng sau commit. |
| `npm run status` | Ai đang làm gì: mỗi worktree task → nhánh, +ahead/-behind so với `dev`, số file chưa commit, có handoff không, task queue tương ứng; claim mồ côi; 3 task ready đầu. Chỉ đọc. |
| `npm run doctor` | Kiểm tra repo sẵn sàng cho vòng devflow: nhánh `dev`/`main`, git identity, vùng gate (đường dẫn, eslint, lệnh), commitlint, hook `.husky/commit-msg` có executable. |
| `npm run devflow-test` | Tự test các script của plugin (`node --test`) — guard rules, vòng task→promote, hard-rules, doctor. |

**Gate của `land`** (thay CI, chạy trên `dev...HEAD`):
- commitlint mọi commit `dev..HEAD` (khi đã cài `@commitlint/cli`).
- `scripts/devflow/hard-rules.mjs --strict`: luật cứng trên dòng thêm / xoá so với `dev`. ERROR chặn
  (disable / focus test, sửa version tay, luật ERROR của `.devflow.json`); WARN chỉ in ra để agent /
  verifier đọc (xoá test / assertion, secret viết cứng, luật WARN của dự án).
- Mỗi vùng trong `areas` của `.devflow.json` có file đổi (các vùng chạy **song song**, tối đa
  `gate.maxParallel` vùng một lúc; mặc định `0` = tất cả, đặt `1` khi build JVM + frontend cùng lúc làm
  máy hết RAM): ESLint các file trong một lần chạy (có lỗi hoặc số cảnh báo tăng so với `dev` → dừng; bản
  `dev` chỉ được đọc cho file đang có cảnh báo, mọi file trong **một** tiến trình qua Node API của ESLint;
  không nạp được API thì CLI từng file, tối đa 3 cùng lúc), rồi các lệnh của vùng (build, unit test...). Output đầy đủ của mỗi lệnh ghi vào
  `<git-dir>/devflow-logs/<vùng>-<lệnh>.log` (không lên `git status`); terminal chỉ in 1 dòng khi xanh, 60
  dòng cuối + đường dẫn log khi đỏ. Cần thêm chi tiết → đọc file log, đừng chạy lại gate.
- Cache theo **nội dung**: hard-rules + vùng đã xanh cho đúng cây làm việc này (kể cả file chưa commit /
  untracked) + `dev` này → bỏ qua (`<git-dir>/gate-passed`). Nên `check` trên thay đổi chưa commit, rồi
  `check` của verifier, rồi `land` sau khi commit đúng nội dung đó chỉ chạy gate **một lần**. commitlint
  luôn chạy (nó kiểm commit, không kiểm nội dung). `--no-cache` để chạy lại.
- **Lệnh lâu:** `check`, `land`, `ship --verify` chạy build + test của vùng, có thể vượt timeout mặc định
  2 phút của công cụ Bash. Gọi với `timeout: 600000`, hoặc `run_in_background` nếu gate dài hơn 10 phút —
  bị cắt giữa chừng thì phải chạy lại từ đầu.
- Đỏ → không merge gì, nhánh giữ nguyên (đã rebase thì vẫn ở trạng thái đã rebase).

`ship --verify` chạy phần lint / lệnh vùng trên các file sắp commit, trước khi commit.

`dev` và `main` chỉ đi tới bằng fast-forward: lịch sử thẳng, không merge commit. `promote` từ chối nếu
`main` có commit mà `dev` không có — báo người dùng, không tự xử lý.

Sao lưu: push thường, không bao giờ force. Push lỗi chỉ in cảnh báo — `dev`/`main` local vẫn đúng; báo
người dùng và chạy `npm run backup` sau. Remote bị lệch (non-fast-forward) → hỏi người dùng.

Version: tag do `promote` tạo là phiên bản thật. Bump theo Conventional Commits từ tag gần nhất trên
`main`: breaking → major, `feat` → minor, `fix`/`perf`/`revert` → patch; chỉ `chore`/`docs`/`test`/... → không tag.

## Việc của agent (chỉ những chỗ cần AI)
- **Chọn file:** liệt kê các file của task, kể cả artifact `openspec/changes/<name>/` của task.
- **Commit message:** Conventional Commits, scope = module, kèm dòng attribution theo system-reminder
  của phiên. Message nhiều dòng → ghi vào file trong scratchpad, truyền `-F <file>` (qua `npm run` trên
  Windows, xuống dòng trong `-m` làm mất các tham số phía sau). Quyết định quan trọng ghi vào body commit.
- **Gate đỏ:** theo skill `$devflow-steward` — đọc output, sửa root cause, `ship` commit mới, `land` lại.
- `land` chỉ chạy khi người dùng yêu cầu rõ trong phiên hoặc plan đã duyệt chọn `auto-land` và đủ điều kiện
  (xem `$devflow-steward`, `dev-loop` pha 2 mục 7); `promote` chỉ khi người dùng yêu cầu riêng.

## Lỗi thường gặp
- `main checkout has other uncommitted changes`: chuyển sang worktree (`npm run task`).
- Worktree kẹt không gỡ được bằng `untask` (thư mục sót sau "Permission denied", worktree cleanup reported no-op
  vì worktree từ session cũ): `npm run worktrees:clean` xem trước (dry-run), rồi
  `npm run worktrees:clean -- --yes` xoá mục an toàn. Đừng đứng terminal/IDE trong thư mục đang xoá.
- `no changes in <file>`: sai đường dẫn hoặc đã commit rồi.
- `no local dev branch`: tạo một lần `git branch dev main` (hỏi người dùng trước).
- `rebase of <nhánh> onto dev conflicts`: `git rebase dev`, sửa conflict, `git rebase --continue`, `land` lại.
- `could not fast-forward dev in <path>`: worktree đang checkout `dev` có thay đổi chưa commit — báo người dùng, không tự dọn.
- `main has commits that dev does not`: báo người dùng, không reset.
- `backup push failed`: kiểm tra mạng / SSH key; `npm run backup`. Bị từ chối non-fast-forward → báo người dùng.

## Chế độ GitHub

`"mode": "github"`: GitHub là nguồn sự thật. Nhánh tích hợp thường trùng nhánh release (`main`, GitHub flow); có thể
dùng `dev` → `main` (khi đó `promote` mở PR `dev` → `main`).

```
feat/… fix/… claude/…  ──pr (gate + push + PR)──►  PR  ──CI (cùng gate) + review + merge trên GitHub──►  main
                                                                                     └── release: tag vX.Y.Z (push tag)
```

| Lệnh | Làm gì |
|---|---|
| `npm run task -- feat/<scope>-<mô-tả>` | Worktree mới, nhánh tạo từ `origin/<tích hợp>` (fetch trước). |
| `npm run check [-- --base <ref>]` | Gate so với `origin/<tích hợp>` (hoặc `<ref>`). CI chạy `check --ci --base origin/<base>`. |
| `npm run pr` (`land` = `pr`) | Nhánh task, cây sạch: gate → `git push -u origin <nhánh>` (không bao giờ force) → mở PR bằng `gh` nếu đã đăng nhập; không thì in `DEVFLOW_OPEN_PR repo=… base=… head=…` + link compare để agent mở PR bằng công cụ GitHub của phiên. PR đã mở → chỉ push, CI chạy lại. |
| `npm run sync` | `fetch --prune`, fast-forward `main` local theo remote, xoá nhánh local đã nằm trong `origin/<tích hợp>`, liệt kê nhánh mà remote đã xoá (squash merge) để người xoá. |
| `npm run release` | Chỉ khi người dùng bảo: tính version từ Conventional Commits trên `origin/<release>`, tạo annotated tag, push tag (workflow theo tag, ví dụ deploy production, chạy từ đây). |
| `npm run cloud-push` | Phiên cloud (`claude/*`, `ccr-*`): push nhánh phiên để giữ việc; mở PR bằng `npm run pr`. |

Hook chặn: push nhánh bảo vệ (`main`/`dev`), force / `--force-with-lease`, xoá nhánh remote, push tag tay, `--mirror` /
`--all`, push nhánh không khớp `github.pushBranches`; `gh pr merge|close`, `gh release create…`, `gh repo delete|edit`;
merge / reset / dời nhánh bảo vệ ở local. Được: push nhánh task, `gh pr create|view|checks`, `gh run view`,
`git merge origin/main` vào nhánh task (cập nhật nhánh đã push mà không cần force).

Nhánh task đã push mà base đi trước, có conflict: `git merge origin/<tích hợp>` trên nhánh task, sửa conflict, `ship`,
`npm run pr`. Không rebase nhánh đã push (sẽ phải force).

CI: `.github/workflows/devflow-gate.yml` (do `$devflow-init --github` tạo) chạy đúng gate trên mỗi PR. Đặt check
"devflow gate" thành required trong branch protection để không merge được khi đỏ. Bước cài đặt phụ thuộc mà lệnh
của vùng cần (composer, docker…) thêm vào workflow đó.










