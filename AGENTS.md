# AGENTS.md — nce-learning 开发总纲与工程规范

面向所有 AI 代理与协作者的仓库级事实来源。**与 README、`.trae/rules/*` 冲突时，以本文件与实际代码为准。**
`.trae/rules/nce-coding-standard.rule.md` 作为细则保留，其中被本文标注为“已漂移”的条目不再执行。

---

## 0. 一分钟上手

```bash
pnpm install
pnpm dev        # 本地开发（basic-ssl 插件启用，OPFS/Worker 需要安全上下文）
pnpm build:ts   # 唯一的类型门禁：vue-tsc + vite build
```

改动前：先读 `src/composables/useStreamingPlayer.ts` 与目标组件，确认数据流；改动后：`pnpm build:ts` 必须通过，并人工回归“跨 segment 连续播放、seek、缓冲、离线播放”四项。

---

## 1. 产品定位与边界

新概念英语在线点读：点句即读、连续播放、双语字幕、单词/课文点读、本地离线缓存。

- **已有**：四册课程库（NCE1–4）、课文页、句子级播放与循环、双语歌词、跟读/听写/听力模式的学习进度、OPFS 离线缓存、迷你播放器、深浅色主题。
- **非目标**：后端服务、账号体系、真实云同步。`LearningSettings.syncEnabled` 目前只是占位字段，没有任何同步实现，不要把它当既有能力扩展。

---

## 2. 技术栈与运行环境

| 层 | 选型 | 事实备注 |
| --- | --- | --- |
| 框架 | Vue 3.5，`<script setup lang="ts">` | Composition API 为唯一范式，无 Options API |
| 语言 | TypeScript 6.0 | `noUnusedLocals` / `noUnusedParameters` 开启 |
| 构建 | Vite 8，`build.target: es2023` | `base: '/nce-learning/'`，为 GitHub Pages 子路径部署 |
| 路由 | vue-router 5，**hash 模式** | `createWebHashHistory`，路由守卫里用 `document.startViewTransition` 包裹跳转 |
| 状态 | Pinia 3（已安装，**未接入**） | `src/stores/player.ts` 是死代码，见 §10 |
| 音频 | Web Audio API（AudioContext + BufferSource） | 非 `<audio>` 标签，seek/片段调度自行实现 |
| 存储 | OPFS（`navigator.storage.getDirectory()`）+ localStorage | OPFS 走 Worker；学习进度走 localStorage |
| 包管理 | pnpm 10 | `packageManager: pnpm@10.33.0` |
| 运行环境 | **Node 22**（本机 v22.23.3） | `package.json` 的 `engines.node >=18` 已过时，Vite 8/TS 6 实际需要更高版本，以 Node 22 为准 |
| 部署 | GitHub Actions → Pages | `.github/workflows/deploy.yml`，push `main` 触发 |

样式全部为**纯 CSS**。`sass-embedded` 虽在依赖里，但仓库中 0 处 `lang="scss"`，不要引入 SCSS。

---

## 3. 目录结构与职责（以代码为准）

```
src/
├── main.ts                 # createApp + router + 全局样式
├── App.vue                 # ErrorBoundary 包裹 router-view + fade 过渡
├── router/index.ts         # hash 路由 + View Transition 守卫
├── views/                  # 页面：Home / Book / Lesson / About / exception/NotFound
├── components/
│   ├── layouts/            # 设计系统组件：Button / Drawer / Icon / Tabs
│   │   └── <name>/         # 组件 + index.ts + style/*.css（withInstall 按需注册）
│   ├── widgets/            # 业务组件：player/Player、AudioPlayer、Lyrics、MiniPlayer、BackToTop
│   ├── common/             # 与业务无关：ErrorBoundary
│   └── index.ts            # 组件出口聚合
├── composables/
│   ├── useStreamingPlayer.ts   # 播放核心（单例，约 1300 行）
│   ├── useOPFS.ts              # 主线程 ↔ Worker 的 RPC 封装
│   └── useLearningProgress.ts  # 学习进度/设置（模块级单例 + localStorage）
├── workers/file-worker.ts  # OPFS 读写，操作串行队列
├── utils/                  # lrc-parser / nce-data / lesson-library / cache-stats / playback-session / withInstall / common
├── stores/player.ts        # Pinia store（当前未被引用）
├── styles/                 # reset.css / variables.css（设计令牌）/ app.css（全局变量与基础样式）
└── types/                  # LRCLine / CachedFile / AudioState
public/
├── data/NCE1..NCE4/        # mp3 + lrc，约 618 MB，不进构建产物压缩流程
├── nce.json                # 课程清单（约 30 KB），运行时通过 ?url&raw 读取
└── images/
```

`README.md` 中的目录结构是早期版本，已与代码不一致；新增文档请以本节为准。

---

## 4. 数据与资源

- **课程清单**：`public/nce.json`，结构 `{ [version]: Array<{ name, fileName }> }`。`src/utils/nce-data.ts` 同时保留 `generateNCEJson()`（构建期 `import.meta.glob` 扫描 `/data/**/*.mp3`）和 `NCE_JSON`（解析清单），**当前消费方用的是 `NCE_JSON`**。
- **文件命名**：`<课号>－<标题>.mp3`，分隔符是全角连字符 `－`；`getLessonTitle()` 依赖它切分。
- **字幕格式**：LRC，单语与双语混排，由 `parseBilingualLRC()` 解析为 `LRCLine { time, textEn, textZh }`，时间单位秒。
- **新增一课**：放入对应 `public/data/NCE*` 目录（同名 `.mp3` + `.lrc`）→ 更新 `public/nce.json` → 确认文件名编号与全角连字符正确。
- **体积约束**：`public/data` 约 618 MB，禁止在仓库内批量复制/重编码音频；不要把它纳入测试夹具。

---

## 5. 运行时架构

### 5.1 数据流

```
Lesson.vue / Book.vue
  └─ <Player :name :version>
       ├─ useStreamingPlayer()   ← 模块级单例，组件只是消费者
       │    ├─ useOPFS()         → file-worker（OPFS 缓存）
       │    ├─ parseBilingualLRC()
       │    ├─ createPlaybackSession()（代际号，防并发串台）
       │    └─ Web Audio：AudioContext → BufferSource → gainNode
       └─ useLearningProgress()  ← 模块级状态 + localStorage('nce-learning-progress-v1')
```

- **单例约定**：`useStreamingPlayer()` 首次调用创建实例，之后返回同一个对象；`destroy()` 是唯一释放入口（关 AudioContext、停请求、清定时器）。
- **状态分层**：播放状态由 composable 持有并直接返回给 `Player.vue`，**不经过 store**。新代码沿用该路径，不要新增“一半 store 一半 composable”的混合状态。
- **`Player.vue` 已 2000+ 行**：新增交互优先沉淀到 composable 或拆子组件，不再往主组件堆逻辑。

### 5.2 播放状态机

`IDLE → LOADING → BUFFERING → PLAYING ⇄ PAUSED → ENDED`，异常进入 `ERROR`。

- 播放前必须确保 `AudioContext` 为 `running`（用户手势后 resume）。
- 换源前先停当前 `BufferSource`，再以新的 `playbackSession` 代际号调度，旧代际的回调必须丢弃。
- `source.onended` 里处理 segment 续播，**不要**在这里把 `isPlaying` 置 false，否则表现为“连续播放中途无声”。
- 缓冲判定用 `bufferedUntilTime` 与 `bufferThreshold`（默认 5 秒）；缓冲不足进 `BUFFERING`，不是暂停。

### 5.3 OPFS 缓存

- 主线程只经 `useOPFS()` 发请求：`cacheFile / readFile / fileExists / deleteFile / listFiles / clearCache`，每个请求带 `requestId`，靠 `pending` 映射回填 Promise。
- `cache_file` 用 transferable 移交 `ArrayBuffer`，避免结构化克隆复制。
- Worker 内所有文件操作进**串行队列**，同路径操作互斥；遇到 `Access Handles` 冲突重试一次。
- 缓存失败必须回退网络，不得让主流程失败。清理接口是 `clearCache()`，`cache-stats.ts` 负责统计。

### 5.4 进度与设置

- `localStorage` 键：`nce-learning-progress-v1`、`nce-learning-settings-v1`。
- 记录的键是 `version/name`，进度含 `completedLines`、`pronunciationScores`、`lastPosition`、`totalStudySeconds`。
- 读取必须先 `hydrate()`；`safeParse` 保证脏数据不抛错。

---

## 6. 编码规范（落地版）

### 6.1 组件

- 文件名 PascalCase；`<script setup lang="ts">`，并用 `defineOptions({ name })` 显式命名。
- Props 新代码统一 `withDefaults(defineProps<Props>(), {...})`；事件用类型化 `defineEmits`。现存部分组件用运行时对象声明，修改时就近统一，不做无关重构。
- 模板根节点保留语义类名；不要为了“规范”批量重命名既有类名（会破坏样式与预期）。

### 6.2 TypeScript

- 禁止 `any`、`var`、`==`；确实需要未知类型用 `unknown` 收窄。现存 6 处 `any` 属待清理项，新代码不得增加。
- 新类型放 `src/types/`，与业务强相关的可留在所属模块并导出；不要继续把公共类型散落在 `utils/`。
- `noUnusedLocals` / `noUnusedParameters` 已开启，未使用导入会直接让 `build:ts` 失败。

### 6.3 命名

| 类型 | 规则 | 示例 |
| --- | --- | --- |
| Vue 组件 | PascalCase | `Player.vue`、`MiniPlayer.vue` |
| TS 模块 | kebab-case | `lrc-parser.ts`、`lesson-library.ts` |
| Composables | `use` + camelCase | `useStreamingPlayer.ts` |
| 设计系统类名 | `w-` 前缀 | `w-button`、`w-button__icon`、`is-disabled` |
| 业务组件类名 | 语义化 + `is-` 状态 | `player-container`、`is-buffering` |
| 常量/状态枚举 | `as const` 对象 + 同名类型 | `StreamingPlayerState` |

### 6.4 样式

- 组件样式一律 `<style scoped>`；全局样式只放 `src/styles/`。
- 颜色必须走令牌：设计系统用 `variables.css` 的 `--w-color-*`，业务层用 `app.css` 的 `--color-*`；明暗差异用 `light-dark()`，不要在组件里写死十六进制。
- 支持 `prefers-reduced-motion`：新动画需提供降级。

### 6.5 路径别名

可用：`@/`、`Widgets`、`Composables`、`Utils`、`Stores`、`Views`、`Layouts`、`Styles`、`Types`。
**不可用**：`Api`、`Constant`、`Locales`、`Services`、`Icons`、`@w-design/*`、`w-design-vue` —— 这些别名指向不存在或仓库外的目录，使用会导致构建失败。

### 6.6 异步与日志

- 网络与 OPFS 调用全部 `try/catch`，失败降级到网络或内存，不中断播放。
- 日志统一带模块前缀：`console.warn('[useStreamingPlayer] ...')`。生产排查依赖这些前缀，不要删除既有诊断日志；也不要新增无前缀的散装 `console.log`（当前约 56 处，属存量）。

---

## 7. 现代 Web 基线与能力使用

- **默认目标**：Baseline 广泛可用（Widely available）的特性可直接用；非广泛可用特性必须 feature detect 并提供轻量回退，不引入大体积 polyfill。
- **已采用**：`light-dark()` + `color-scheme`（主题）、View Transitions（路由跳转，已做能力检测）、OPFS、Web Worker、`ArrayBuffer` transferable。
- **安全上下文**：OPFS、Worker、AudioContext 都要求 HTTPS 或 localhost；本地开发由 `@vitejs/plugin-basic-ssl` 提供自签证书。
- **查询现代 Web 最佳实践**：项目内置 `modern-web-guidance` 技能（`.trae/skills/modern-web-guidance/`，v1.0.4，215 篇指南）。写 UI/CSS/客户端 JS 前先检索，再按指南落地：

```bash
pnpx modern-web-guidance@latest search "scroll driven animation"
pnpx modern-web-guidance@latest retrieve "<guide-id>"
```

- **注意**：`.trae` 目录在 `.gitignore` 中，因此该技能只存在于本机工作副本，不会随仓库分发；若需团队共享，需单独调整忽略规则。

- **浏览器支持策略（建议显式声明）**：目标为最近两个版本的 Chrome/Edge/Safari/Firefox；不为 IE 或旧内核提供兼容代码；新特性回退实现控制在 20 行内且不新增依赖。

---

## 8. 命令与质量门禁

| 命令 | 作用 | 何时用 |
| --- | --- | --- |
| `pnpm dev` | 开发服务器（含自签 HTTPS） | 日常开发 |
| `pnpm build` | 仅构建 | 快速验证打包 |
| `pnpm build:ts` | `vue-tsc -b` + 构建 | **提交前必跑** |
| `pnpm preview` | 预览产物 | 验证 `base` 路径与缓存行为 |

现状：**没有 ESLint、没有单元测试、没有 e2e**。因此“通过检查”目前等价于：`pnpm build:ts` 通过 + 人工回归四项播放行为 + 浏览器控制台无新增报错。若新增 lint/test 工具链，需先单独提案，不要顺手引入。

CI：`.github/workflows/deploy.yml` 在 push `main` 时构建并部署到 GitHub Pages。

---

## 9. Git 规范

- 提交信息用**中文**，格式 `<type>(<scope>): <描述>`。
- type：`feat` / `fix` / `docs` / `style` / `refactor` / `test` / `chore`。
- scope 用模块名：`player`、`streaming`、`opfs`、`lyrics`、`book`、`styles`。
- 示例：`fix(streaming): 修复连续播放跨片段无声`、`refactor(opfs): 收敛 worker 请求映射`。
- 分支：`main` 为主干（直接部署），功能用 `feature/*`，修复用 `bugfix/*`。不要强推 `main`。

---

## 10. 已知偏差与技术债

| 项 | 现状 | 建议 |
| --- | --- | --- |
| `src/stores/player.ts` | 定义了 `usePlayerStore`，全仓库 0 处引用 | 要么接入并删除 composable 中重复状态，要么删除 store；不要两套并存 |
| README 目录结构 | 仍是早期结构，缺 router/stores/views/styles | 修改时同步，或直接指向本文件 |
| ESLint | 规范文档要求“通过 ESLint”，但仓库无配置、无依赖 | 把 §8 当作真实门禁；如要补，单独提 PR |
| 测试 | 无任何测试文件 | 播放链路优先补纯函数测试（`lrc-parser`、`lesson-library`） |
| 类型位置 | `LessonInfo`、`LessonThemeRule` 等定义在 `utils/` 或 composable 内 | 新类型回 `src/types` |
| 别名 | `Api`/`Constant`/`Locales`/`Services`/`Icons`/`@w-design/*` 指向不存在目录 | 不要使用；清理时同步 `vite.config.ts` 与 `tsconfig.app.json` |
| `vite.config.ts` 的 `certDir` | 硬编码 `/Users/weijuer/Documents/Files/.devServer/cert` | 换机/CI 会失败，改为可配置或回退默认 |
| `engines.node` | `>=18`，与 Vite 8 / TS 6 实际要求不符 | 改为 `>=22` |
| `sass-embedded` | 已安装但 0 处 SCSS | 保持纯 CSS；确认无引用后可移除 |
| `console.log` | 约 56 处，多为诊断日志 | 保留带前缀的，清理无意义的 |
| `Player.vue` | 2054 行 | 新逻辑外移，勿继续膨胀 |

---

## 11. AI 代理工作准则

1. **先读后写**：改播放相关代码前，至少读 `useStreamingPlayer.ts` 的目标函数、`useOPFS.ts`、`file-worker.ts` 对应分支。
2. **只改必要文件**：不顺手重排目录、不批量改类名、不升级依赖、不换技术栈（含引入 Pinia 之外的现代方案）。
3. **验证边界**：任何播放链路改动都要回归“跨 segment 续播、seek 到缓冲外、弱网/离线、缓存命中与清理”。
4. **资源零污染**：不动 `public/data`（618 MB），不新增二进制资源到仓库。
5. **文档同步**：行为或结构变化时更新本文件对应章节；本文件与代码冲突，先改代码注释再改这里。
6. **不确定就问**：涉及删除 store、引入 lint/test、改变部署路径（`base`）这类结构性决策，先与维护者确认。
