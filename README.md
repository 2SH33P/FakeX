# Silent Curator

一个使用 Node.js 和 EJS 构建的极简内容站点，风格参考 `x.com`，并保留了当前项目中 `examples` 提供的黑 / 白 / `#39c5bb` 视觉路线。

## 功能

- 首页支持搜索，直接展示相关文章 / 推文标题，并对命中关键字自动高亮
- 首页只保留两种核心入口：发送短推文、发送长文章
- 短推文和长文章支持 Markdown
- 推文支持通过 Markdown 外链图片自动生成类 QQ 空间式宫格排版
- 长文章中的 Markdown 图片按一张一排展示
- 首页、用户页、管理页等列表支持自动摘要；也可在编辑页手动填写摘要
- 支持热门内容开关；若没有热门内容，首页侧栏会自动切换到无热门版本
- 支持暗黑模式、浅色模式、自动模式，且自动模式会根据本地时间切换
- 支持站点 Logo、网站缩略图、标题字体、正文字体、标签字体、系统界面字体的外链配置
- 支持直接引用外部 CSS 字体文件，并追加自定义字体 CSS 规则
- 用户可图形化维护：
  - 网站标题、简介、Logo、缩略图、关于页内容
  - 用户头像外链、名称、ID、个性签名
  - 推文和文章的作者、发布时间、点赞数、分享数、热门状态、摘要
  - 评论和二级回复（最多两层）
- 内容管理支持批量删除
- 每个用户都有独立个人页面，展示个性签名和其发布内容
- 推送页支持图形化配置：
  - 远程仓库地址
  - 分支
  - Personal Access Token
- 可导出静态页面，且静态页中点击头像或作者名可进入对应用户页

## 页面

- `/`：首页
- `/about`：关于页
- `/tweet/:id`：短推文详情
- `/article/:id`：长文章详情
- `/user/:id`：用户主页
- `/manage/posts`：内容管理
- `/editor`：内容编辑
- `/users`：用户管理
- `/settings`：站点设置
- `/deploy`：静态导出和 Git 推送

## 安装与运行

```bash
npm install
npm start
```

默认运行在：

```text
http://localhost:3000
```

开发模式：

```bash
npm run dev
```

## 静态导出

```bash
npm run generate
```

导出结果位于：

```text
dist/
```

静态导出只保留这些预览页面：

- 首页
- 关于页
- 用户个人主页
- 推文详情页
- 长文章详情页

不会导出这些可编辑页面：

- 内容管理
- 用户管理
- 编辑页
- 站点设置
- 推送页

## Git 推送

推荐先在站内的 `/deploy` 页面填写：

- 远程仓库地址
- 分支
- Personal Access Token

然后点击页面中的“立即推送”。

也可以直接运行：

```bash
npm run push:remote
```

说明：

- 如果仓库不存在 `.git`，程序会自动初始化
- 如果配置了 `remoteUrl`，程序会自动写入或更新 `origin`
- PAT 不会进入静态导出目录
- 静态导出目录只保留预览，不包含任何可编辑后台

## 内容说明

- 所有站点数据保存在 [data/posts.json](D:\Napps\01-labs\2604\Tsingming\data\posts.json)
- 服务入口在 [server.js](D:\Napps\01-labs\2604\Tsingming\server.js)
- 静态导出逻辑在 [lib/static-site.js](D:\Napps\01-labs\2604\Tsingming\lib\static-site.js)
- Git 推送逻辑在 [lib/git.js](D:\Napps\01-labs\2604\Tsingming\lib\git.js)

## Markdown 图片写法

```md
![](https://example.com/image-1.jpg)
![](https://example.com/image-2.jpg)
```

规则：

- 不支持上传文件
- 只能通过 Markdown 引用外部图片
- 推文中的多张图会自动按宫格排版
- 长文章中的图片始终按单列展示

## 主题与字体

- 主题切换按钮支持 `自动 -> 暗黑 -> 浅色` 三态轮换
- 自动模式会按本地时间在晚间切换为暗黑模式
- 字体配置仅支持外链样式地址与字体名称，不支持本地上传字体文件

## 字体配置教程

站点设置中的“字体配置”目前支持 4 类字体：

- `标题字体`
- `正文字体`
- `标签字体`
- `系统界面字体`

它们分别对应：

- `font-heading`：标题、用户名
- `font-body`：正文、Markdown 内容、普通段落
- `font-label`：标签、统计 chip、面板小标题
- `font-ui`：按钮、输入框、侧边栏、底部导航等系统界面

### 1. 通过外部 CSS 文件加载字体

在“字体 CSS 文件地址”中填写外部字体样式表地址，一行一个，例如：

```text
https://fontsapi.zeoseven.com/256/main/result.css
```

### 2. 通过附加 CSS 规则覆盖字体变量

在“附加字体 CSS 规则”中填写规则，例如：

```css
:root {
  --font-heading: "Huiwen-mincho";
  --font-body: "Huiwen-mincho";
  --font-label: "Huiwen-mincho";
  --font-ui: "Huiwen-mincho";
}
```

如果你只想单独改某一类，可以只写对应变量。

只改标题和用户名：

```css
:root {
  --font-heading: "Huiwen-mincho";
}
```

只改正文：

```css
:root {
  --font-body: "Huiwen-mincho";
}
```

只改标签：

```css
:root {
  --font-label: "Huiwen-mincho";
}
```

只改系统界面：

```css
:root {
  --font-ui: "Huiwen-mincho";
}
```

### 3. 同时配合内置四类字体字段

如果你不想手写 CSS 变量，也可以直接在站点设置里分别填写：

- 标题字体外链 / 标题字体名称
- 正文字体外链 / 正文字体名称
- 标签字体外链 / 标签字体名称
- 系统界面字体外链 / 系统界面字体名称

例如：

- `系统界面字体外链`：`https://fontsapi.zeoseven.com/256/main/result.css`
- `系统界面字体名称`：`Huiwen-mincho`

### 4. 常见问题

为什么改了 `font-heading` 之后正文字体没有变化？

- 因为这是正常行为。`font-heading` 只影响标题和用户名，正文应使用 `font-body`。

为什么看起来只有 UI 字体生效？

- 最常见原因是自定义 CSS 中用了中文引号，例如 `“ ”` 或 `‘ ’`。
- 正确写法必须使用英文引号：`"Huiwen-mincho"`。
- 例如下面这种写法是错误的：

```css
:root {
  --font-heading: "Huiwen-mincho“;
}
```

正确写法：

```css
:root {
  --font-heading: "Huiwen-mincho";
}
```
