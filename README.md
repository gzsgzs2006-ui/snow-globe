# 硕硕和梓芸 · Our Little Winter World

在原有 Three.js 冬日水晶球中新增了两位原创 3D 情侣人偶：蓝色冬装的硕硕与粉色冬装的梓芸，站在雪地前景并以一枚小爱心相连。页面顶部加入了克制的双人标题。原有的玻璃、圣诞树、小屋、雕花木底座、极光、雪雾和交互效果均保留。

> 人偶为原创风格化占位模型，并非根据真实照片制作。照片回忆墙和 Supabase 云端同步尚未在本次修改中实现。

在雪夜里转动玻璃球，给圣诞树或小屋点灯。球里的针叶、灯串、木雕底座与球外的飘雪、极光均由 Three.js 程序生成。

![圣诞树和亮着灯的小屋坐落在水晶球内，背景是飘雪的冬夜](docs/preview.jpg)

## 本地运行

使用 Node.js 22.12 或更高的 LTS 版本、npm，以及支持 WebGL 2 的浏览器。在仓库根目录运行以下命令，然后打开终端显示的地址。

```sh
npm ci
npm run dev
```

## 游玩

- 点击开场画面进入雪景。拖动背景可绕球环视，拖动玻璃还可转动村庄。用滚轮或双指捏合缩放。
- 点击圣诞树或小屋切换灯光，双击球体扬起积雪。天气菜单可以切换轻雪、大雪和暴风雪。
- 键盘聚焦画布后，可用方向键环视、加减键缩放、空格扬雪、`T` 和 `H` 切换灯光，按 `Home` 回到正面。

## 测试与构建

```sh
npm test
npm run build
npm run preview
```

测试覆盖镜头交互和体积雪雾渲染通道。构建生成的 `dist/` 可部署到静态网站或 GitHub Pages 的项目子路径。

## 实现与致谢

场景入口为 `src/main.js`，模型在 `src/components/`，天气、交互与体积光照在 `src/systems/`。物理材质、灯光和后处理的实现参考了 [threejs-skills](https://github.com/CloudAI-X/threejs-skills)。构建产物包含 [Three.js 的 MIT 许可证](public/three-LICENSE.txt)。
