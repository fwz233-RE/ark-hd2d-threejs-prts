# Ark HD-2D Three.js 原型

这是一个纯 Three.js 的 HD-2D 场景：程序化地面、透视相机、AlphaTest 景深、接触阴影、四名干员和 Spine 3.8 模型转换出的透明分页帧图集。网页运行时只加载 Three.js 和本地帧图集，不依赖 Spine runtime 或远程 PRTS 请求。

## 在线体验

GitHub Pages 会在 `main` 分支更新后自动构建和部署：

**[打开在线场景](https://fwz233-re.github.io/ark-hd2d-threejs-prts/)**

> 首次打开需要等待角色帧图集加载完成。页面使用 Git LFS 存储大型 PNG 和 Spine 源文件。

![四人庭院全景](docs/images/courtyard.jpg)

![沿庭院前进时的景深变化](docs/images/operator-closeup.jpg)

## 启动

```bash
npm install
npm run dev
```

然后打开 Vite 输出的本地地址。资源不能通过 `file://` 直接打开，必须经过本地开发服务器。

操作方式：

- 左下角按钮或数字键 `1–4`：切换当前主角。
- `W/A/S/D` 或方向键：移动当前主角。
- `Shift`：加速移动。
- 松开移动键：从基建 `Move` 回到基建 `Relax` 待机。
- 右下角：播放攻击、技能 1、技能 2、技能 3；动作包含真实的起手、循环和收招片段（模型提供时）。
- `空格` 或“暂停”：冻结当前帧和移动。
- 单一游戏跟随视角：镜头平滑跟随主角，保留一部分前后移动空间；景深按镜头距离计算，角色与建筑使用相同规则。

## 实现结构

```text
浏览器
  └─ Vite / GitHub Pages
      ├─ Three.js 场景、灯光、相机和程序化庭院
      ├─ AlphaTest 深度景深后处理
      ├─ Billboard 帧图集角色播放器
      └─ PNG / Spine 3.8 资源由 Git LFS 管理
```

页面运行时的核心流程是：manifest 描述动画分页，`Character` 按帧切换预缩放的无损 WebP（或回退 PNG）图集，Three.js 与 `HD2DRenderer` 负责角色移动、相机跟随、分层景深和动作状态；GitHub Actions 负责裁剪未用资源、构建 `dist/` 并发布到 Pages。

景深采用经典的 3 Pass 8 位 `SRGB8_ALPHA8` 架构：第一遍绘制没有角色的庭院，在材质着色器内完成色调映射并将线性观察深度编码进 Alpha 通道；第二遍在低分辨率缓冲中单纹理做 12 点 Vogel 深度感知散景采集；第三遍利用同表面硬件双线性快速路径与有理式快速 sRGB 编码直接合成到画布。清晰带、近景和远景分别控制，模糊半径使用 CSS 像素，镜头前的平台探针以相机空间深度确定焦距。

四个面向镜头的角色按深度从远到近单遍直接绘制到画布，无需每个角色切换离屏渲染目标：角色着色器同时完成庭院深度遮挡剔除、动作对齐混合、预乘颜色与 alpha coverage 的 12 点散景模糊及色调映射，并按非透明像素紧致包围盒 `alphaBox` 收缩几何面片。

庭院包含装饰花砖、单通道 `R8` 砖缝高度贴图、分段石材边缘、侧墙、凹进木格、终端和实例化叶片，按由近及远的 `renderOrder` 消除地面重绘。静态建筑使用一次生成的 1024² 阴影并配合凸包四角快速 PCF 预判，移动角色使用接触阴影；头顶标签通过预计算的扁平 AABB 平板相交检测建筑遮挡。

运行时使用的 62 张动画图集离线预缩放至 ≤2048 像素、预翻转 Y 轴并编码为无损 WebP，运行时零缩放直传 GPU 并在上传后立即释放位图副本；缓存按 384 MiB GPU 纹理预算管理，四名角色首帧就绪后将全部待机与行走循环页常驻显存，消除循环切页抖动。

待机、行走和技能用 80 ms 的脚底对齐姿态混合衔接。新指令不等待旧过渡播完：用已预编译的双缓冲快照保存当前混合画面，立即接入新动作。松键立即停止移动并开始待机过渡；点技能不清除按住的方向键，技能中重新按方向可打断，持续按住则在技能结束后恢复走路；不额外停留结束帧。主控角色后台准备攻击/技能首图，悬停或聚焦按钮也会预取。首次未缓存图集仍需下载；暂停同时冻结帧号、时间和姿态混合进度。

运行 `npm test` 可验证分页预取、启停取消、混合过程暂停和慢下载不阻塞移动；浏览器中还应验证真实 PNG 图集、着色器和键盘输入。

GitHub Pages 部署文件位于 `.github/workflows/deploy-pages.yml`。它会在 `main` 更新后执行 `npm ci`、`npm run build`，再把 `dist/` 上传为 Pages artifact。Vite 使用相对 base，因而同一份构建产物可以在本地根路径和 GitHub 项目子路径运行。

## 角色资源

四名角色的源模型位于 `public/assets/char_*_source/`，每个角色包含 PRTS 已验证的默认、皮肤和 front/back/build Spine 资源；运行时动作包位于 `public/assets/characters/<id>/`：

- 新约能天使：`char_1041_angel2`
- 赤刃明霄陈：`char_1050_chen3`
- 黍：`char_2025_shu`
- 塑心：`char_245_cello`

每个运行时 manifest 同时记录 `front` 战斗动作和 `build` 基建动作，使用模型级 `bodyHeight` 与 `groundY` 统一脚底和人物高度。分页 PNG 的单页最多 8×8 帧，避免超过浏览器常用纹理尺寸。

## 转换流程

PRTS 的部分基建 PNG 实际像素尺寸小于 `.atlas` 声明尺寸。若直接交给 Spine 运行时，部件会被按错误坐标采样成碎片。因此转换前先运行：

```bash
node tools/normalize-atlas-images.mjs
node tools/convert-all.mjs
npm run bake:webp
```

`normalize-atlas-images.mjs` 会把 atlas 引用的 PNG 补齐到 atlas 声明尺寸；`convert-all.mjs` 再通过 [tools/convert.html](tools/convert.html#L1) 在浏览器 WebGL 中读取 Spine 3.8.99 模型，输出四名角色的动作分页图集和 manifest；`npm run bake:webp` 将运行时可达动作分页离线预缩放为 ≤2048px 无损 WebP 并写入紧致透明包围盒 `alphaBox`。

## 许可证

项目原创代码采用 [MIT License](LICENSE)。PRTS 角色模型、动作图集和其他角色素材由其页面及资源服务器提供，不属于本项目的 MIT 授权范围；公开部署或再分发前请确认这些素材的使用许可。