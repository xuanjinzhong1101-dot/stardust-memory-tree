# GitHub 发布说明

## 两种发布内容

- **源码仓库**：使用 `stardust-christmas-source.zip` 解压后的文件，包含源码、许可证和 GitHub Pages 工作流。
- **静态网页**：`stardust-christmas-pages.zip` 只包含网页所需文件，适合已有静态托管服务。源码工作流会自动构建这份目录，无需把这个 ZIP 提交进仓库。

这两个包都不包含你浏览器里的私人照片、短视频、录音、信件和礼物设置。它们发布的是应用，不是已填好内容的私人礼物。

## 发布应用到 GitHub

1. 本项目目标仓库为 `https://github.com/xuanjinzhong1101-dot/stardust-memory-tree`。
2. 把源码 ZIP 解压到独立文件夹。上传解压后的文件和目录，而不是只上传 ZIP。务必包含 `.github/workflows/deploy-pages.yml`，不要上传 `.git/`、`release/`、`dist/` 或 `.local-server/`。
3. 在仓库的 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。
4. 在 **Actions → Deploy to GitHub Pages → Run workflow** 手动运行首次部署。之后推送 `main` 会重新构建。
5. 成功后，在 **Settings → Pages → Visit site** 打开网站。

GitHub Free 通常通过公开仓库使用 Pages；不要把公开仓库或 Pages 地址当成私人相册权限控制。即使使用私有仓库，Pages 网站也不一定是私有的。以账号方案与 Pages 设置为准。

官方说明：

- https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site
- https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages

## 本机构建与打包

需要 Node.js 22 或更新版本；默认构建不需要安装 npm 包。

```powershell
node scripts/build-video.mjs
node scripts/prepare-pages.mjs
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/package-release.ps1
```

网页部署目录：`dist/pages/`。发布包和逐文件 SHA-256 清单：`release/stardust-release-*/`。

打包采用文件白名单，不扫描浏览器数据，也不包含 `images/` 中的私人素材。打包前会检查是否存在嵌入私人内容的礼物 HTML 或常见凭据，发现后停止打包。

## 如果你要发布“为她做好的那份”

先在原本的本地地址打开礼物并选择 **更多 → 分享文件**，将已编辑内容打包成单独的礼物 HTML。

这份文件实际包含照片、视频、语音和信件，不能因为上传到 GitHub 就变成加密内容。要发布给别人访问，必须单独确认是否愿意将这些内容上传并公开，不要混入源码包。

从本地地址换到 Pages 后，浏览器会使用不同的存储空间。原来的本地相册不会自动同步到线上，旧数据不会因此被删除。
