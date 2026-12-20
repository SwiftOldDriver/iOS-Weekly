# 周报网页维护

网页构建使用 Node.js 20 和 `cwebp`。在 macOS 上可运行 `brew install webp`，在 Ubuntu 上可运行 `sudo apt-get install webp`。

## 本地预览

在仓库根目录运行以下命令，然后打开 <http://localhost:8080/>。

```sh
npm ci --prefix scripts
npm run build:dev --prefix scripts
```

## 构建与测试

安装依赖后，先生成 `_site/`，再运行测试检查生成的页面、链接和搜索。

```sh
npm run build --prefix scripts
npm test --prefix scripts
```

浏览器回归测试使用 Python 3 和 Playwright，单独运行。它会启动一个仅在本机可访问的临时预览，验证 GitHub Pages 子路径下的交互，屏蔽站外请求。

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 -B scripts/test_browser.py -v
```

周报的三级标题会生成独立的搜索结果。标题中的原文链接、紧接无链接标题的独立系列链接和纯链接列表都会保留。编辑署名请使用 `[@昵称](链接)`，方便与文章链接区分。输入时只加载标题索引，提交后在 Worker 中检索推荐正文。

## 发布周报

周报模板在标题下包含 `<!-- site: draft -->`。保留此标记时，该期不会出现在网页首页、归档或搜索中，也不会生成正文页面。准备发布时，移除该期文件中的标记。变更合入后，下一次 GitHub Pages 部署会更新网页。
