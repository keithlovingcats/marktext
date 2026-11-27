<p align="center"><img src="docs/assets/logo-small.png" alt="MarkText" width="100" height="100"></p>

<h1 align="center">MarkText</h1>

<div align="center">
  <strong>:high_brightness: Next generation markdown editor :crescent_moon:</strong><br>
  A simple and elegant open-source markdown editor that focused on speed and usability.
</div>

## 关于 MarkText

MarkText 是一个基于 Electron + Vue 3 的所见即所得（WYSIWYG）Markdown 编辑器，支持
CommonMark、GitHub Flavored Markdown、数学公式（KaTeX）、Mermaid 与 PlantUML 图表，
提供专注模式、打字机模式和源码模式，可导出 **HTML** 和 **PDF**，支持多种主题
（Cadmium Light、Material Dark 等），可直接粘贴剪贴板中的图片。

本仓库是 [marktext/marktext](https://github.com/marktext/marktext) 的分支
（基于上游 `develop`，版本 0.24.0-dev），在此基础上增加了若干功能增强，见下文
「本分支的改动」。官方文档、安装方式和贡献指南请参考上游仓库：

- [官网](https://marktext.me) / [用户文档](https://marktext.me/docs/introduction)
- [开发者文档](https://marktext.me/docs/dev/overview)
- [Contributing Guide](.github/CONTRIBUTING.md)

<p align="center"><img src="docs/assets/marktext.png" alt="MarkText 截图" width="600"></p>

## 本分支的改动（keith-enhance）

### 1. 宽屏编辑模式（Wide Mode）

- 默认情况下编辑器正文受版心宽度限制；开启宽屏模式后，文档（WYSIWYG 与源码模式）
  直接铺满整个视口。
- 入口与其他视图模式一致：标题栏按钮、`视图` 菜单复选框、命令面板，快捷键
  `Ctrl+Alt+W`（macOS 为 `⌘⌥W`，均可在键位设置中修改）。
- 状态随窗口布局 checkpoint 持久化，重启后保留。

### 2. 文件侧边栏增强

- **排序**：文件列表头部新增排序按钮（弹出面板），可在创建时间 / 修改时间 /
  文件名之间切换排序字段，并切换升序 / 降序；排序在原地进行，不影响已折叠
  的目录状态；目录跟随同一排序方向。
- **文件树过滤**：文件树上方新增文件名过滤框，实时过滤；过滤期间折叠的目录
  （包括根目录）自动展开显示以便定位目标文件。
- **已打开文件列表按最近使用排序（MRU）**：面板条目按最近使用时间排序，
  激活的条目会自动滚动到可见位置（原先的手动拖拽排序由 MRU 取代）。

### 3. 表格列宽手动调整（Muya 引擎）

- 将鼠标悬停在表格列的右边缘会出现拖拽手柄，拖动即可调整该列宽度；
  表格总宽度行为（超宽时换行/溢出）保持不变。
- 列宽只保存在运行时块状态中，**不会**序列化进 Markdown 或进入撤销栈；
  结构编辑后自动重新应用；按表头指纹记录，拖拽重排或撤销重建表格时能恢复。
- 列宽按文档记忆（`setContent` 后清空），切换标签页时随标题折叠等状态一起
  捕获并恢复。
- 表格列工具条现在指向表头行时也会显示（原先只在表格顶边悬浮条上）。

### 4. 文件夹搜索增强

- **忽略 / 隐藏文件开关**：搜索框新增「包含被忽略文件（.gitignore）」与
  「包含隐藏文件」两个持久化开关（底层 ripgrep 已支持，此前缺少 UI）。
- **上下文行**：每个匹配结果前后显示 2 行上下文，方便判断匹配位置。
- **全文件夹替换**：支持对整个文件夹执行替换，与搜索使用同一套匹配选项
  （含正则）；字面量替换以函数方式插入，`$` 等特殊模式不会损坏文件内容；
  替换前弹出确认框并显示匹配数与文件数；会先保存已打开的标签页再改写文件；
  完成后弹出通知并自动重新搜索。
- 所有 ripgrep 调用无条件排除 `.git` 目录（避免噪声与大型对象树拖慢搜索）。

### 5. 修复与体验改进

- 重叠文件夹根目录属于用户操作而非会话失败：显示专门的警告提示，不再误报
  「无法保存会话」。
- 窗口上下文切换期间的 checkpoint 拒绝是预期行为；仅连续 3 次过期拒绝才
  升级为警告，文件夹切换保持安静。
- 目录监视器无条件忽略 `.git`（文件监视器不忽略，因为其根可能位于 `.git`
  内部）。
- 会话编解码器的字段白名单加入 `wideMode`，宽屏模式切换可完整往返持久化。

### 6. 多语言

- 上述新增界面文案（搜索开关、文件夹替换确认/完成提示、文件树过滤占位符、
  侧边栏排序、宽屏模式标签、重叠文件夹警告）已补全 14 个语言：
  de、en、es、fr、it、ja、ko、nl、pl、pt、ru、tr、zh-CN、zh-TW。

## 开发

- 安装依赖与日常开发请阅读仓库根目录的 [AGENTS.md](AGENTS.md)（构建、测试、
  目录结构说明）。
- 常用命令（仓库根目录执行）：

```bash
pnpm install
pnpm run dev          # 开发模式
pnpm run test         # 单元测试
pnpm run typecheck    # 类型检查
pnpm run lint         # ESLint
```

- Muya 引擎（`packages/muya`）为独立的 workspace 包 `@muyajs/core`，其列宽
  相关变更附带单元测试：`packages/muya/src/ui/tableColumnResize/__tests__/columnWidths.spec.ts`。

## License

[**MIT**](LICENSE).
