# 项目记忆 · 伐木工砍树

> ⚠️ 想知道"现在实际是什么样"，先读 **`docs/功能与优化总览.md`**（本文件 F 表是演进记录，部分条目已被后续覆盖）。

## 零、已确认事实
| # | 事实 | 确认时间 |
|---|---|---|
| F1 | 原型参考 Colony Flow!（蚂蚁搬彩色方块逻辑解谜） | 12-03 |
| F2 | 题材：蚂蚁搬东西 → 伐木工砍树 | 12-03 |
| F3 | 技术栈：Phaser 3 + TypeScript + Vite | 12-03 |
| F4 | 数字含义：忠实还原，数字=伐木工数（每工砍一棵树） | 12-03 |
| F5 | 项目名/文件夹：《伐木工砍树》~/AI-Desktop/projects/伐木工砍树/ | 12-03 |
| F6 | 用户无代码基础、不能自己编译 → 编译/构建/运行全部由 agent 负责 | 12-04 |
| F7 | 用户无美术模态 → 美术素材由另一台电脑的 AI/agent 生成，传输回本机由 agent 集成；或程序打包传美术机处理 | 12-04 |
| F8 | 需要本机「频繁预览/试玩」的便捷环境与格式（零编译） | 12-04 |
| F9 | 跨机美术管线需有应对策略，考虑多次调试与预览 | 12-04 |
| F10 | 关卡设计 = 原样搬运 Colony Flow 关卡，只换题材（不重新设计关卡） | 12-04 |
| F11 | 需支持跨对话知识接续：上下文不足时换新对话能继续 | 12-04 |
| F12 | 逆向关卡用已安装的 REA 相关 skill；产物需「有画面感可读 + 可二次编辑」的格式 | 12-04 |
| F13 | 素材传输方式：U盘 或 飞书 | 12-04 |
| F14 | 试玩方式：怎么方便怎么来（网页 URL + 双击脚本双保险） | 12-04 |
| F15 | 逆向目标：优先 Android APK，网页版备选（体验稍差） | 12-04 |
| F16 | 周五下班会换到另一台电脑，用豆包 agent 接力开发，周一换回 | 12-04 |
| F17 | M2 完成：关卡格式契约 + 三件套 converter（零依赖，json/txt/png 互转）+ 关卡加载器 | 12-04 |
| F18 | 可玩核心闭环达成（M3/M4/M5/M6）：点卡→入槽→BFS 寻路砍树→胜/负判定，已实测通关 | 12-04 |
| F19 | ~~提前开「还没暴露」的颜色会浪费卡片（空转）~~ 已被 F20 取代 | 12-04 |
| F20 | 卡死机制修正：队伍没树砍就「等待」，暴露后自动恢复（不空转、不永久卡死）；死锁=无推进且槽满/无卡 | 12-04 |
| F21 | 示例关卡共 5 个（level-001~005），难度递增；第1→5关逐关通关，最后一关显示「全部通关」 | 12-04 |
| F22 | 修复过关弹窗只显示一次的 bug：`resultShown` 标志在切关(scene.restart→init)时未重置，导致第2关起不再弹窗；已改为 init 里重置 | 12-04 |
| F23 | H5 降级方案是「另一家」的 Cocos 3.8.7 克隆，不是原版 Colony（原版 Unity）。关卡数据在 gamecolonyflow bundle，共 2000 关(data/normal/1~2000) | 12-04 |
| F24 | 破解了 Cocos UUID 压缩算法（前1字节原样+后15字节base64）、bundle 文件路径、关卡格式 {w,h,p网格,q队列}，29个颜色。详见 docs/逆向笔记-CocosH5.md | 12-04 |
| F25 | H5 关卡共 50 色(0~49)、2000关已全量抽取；空格是 -1（不是0）；前20关已导入游戏可玩 | 12-04 |
| F26 | 寻路模型改为「从底边进场」flood-fill（Colony 洞口在下方）；暴露机制实测正确 | 12-04 |
| F27 | 队列改为「多列结构」：q 是 3~5 层嵌套，第0层=各列列首（可点），点掉后同列下一层顶上；已实现列结构 + 只列首可点 | 12-04 |
| F28 | 美术素材已接入：伐木工/锯木厂/树(染色)/背景/卡框/槽框，全部符合尺寸规范，树按50树种染色 | 12-04 |
| F29 | APK 到手（XAPK → 基础APK30MB + base_assets240MB + config96MB）：原版是 Unity IL2CPP(6000.3.19f1) + Addressables | 12-07 |
| F30 | 关卡数据在 levels_main_assets_lvl_0~34 bundle(35个)，是加密 TextAsset(Level_1~Level_94+)；带反篡改SDK(PairIP/PGL/Armor)，global-metadata.dat 被隐藏，加密非简单XOR | 12-07 |
| F31 | 原版共 3500 关(Level_1~Level_3500)，关卡密文全是16字节倍数=AES块加密；Ghidra 12.1.4 无 macOS 反编译器 | 12-07 |
| F32 | metadata 用 ByteDance PGL crypt(com.bytedance.sdk.component.pglcrypt.PglCryptUtils)，SVE2+垃圾指令+运行时密钥构建，静态逆向不可行 | 12-07 |
| F33 | 运行时突破成功：模拟器+游戏运行+SIGSTOP冻结+内存dump，拿到解密后的 global-metadata.dat(16MB,版本39)，REA inspect_il2cpp_metadata 已解析(21384字符串) | 12-07 |
| F34 | 关卡数据=JSON，加密管线=base64→Swap置换→AES-128-CBC→GZIP；key="6681430495957593"，iv="3870689237711935"（由 LevelDataSerializer 的 GetKey/GetIV 静态字段，经 IL2CPP metadata usage 编码 token 0xa0001259/0xa00011f5 反查字符串字面量 #2348/#2298 得出） | 12-07 |
| F35 | 原版 3500 关已全量解密成功（assets/apk/colony_apk/decrypted_levels/）。关卡 JSON 字段：LevelDifficulty/SizeX/SizeY/ColorData[{ColorIndex,CubeDataIds}]/MapElevatorData[{GunDatas[{BulletCount,ColorIndex,IsHidden}]}]/HiddenData/LinkedGuns/LockKeys/PixelPipeData/CookieBlockers/HungryDoors。网格 row-major(idx=y*SizeX+x)，39 色(ColorIndex 0~38)，尺寸 25x25~68x62 | 12-07 |
| F36 | 原版 39 色是远程配置（Firebase Remote Config 远程值/游戏后端），本地无缓存；运行时抓取被 PairIP license check(System.exit) + frida Java桥接不可用 双重阻挡，方案A放弃 | 12-07 |
| F37 | 颜色改用方案B：从 App Store 官方截图像素聚类提取 39 色近似色板，已写入 game/src/model/species.ts 的 COLONY_PALETTE（species 1~39 对应 ColorIndex 0~38），比金角散列更接近原版观感 | 12-07 |
| F38 | 障碍物机制 6 种全做：hiddenCells隐藏树(砍相邻暴露)/blockers藤蔓(消N棵解除)/locks锁(砍指定树解锁) 精确实现；doors门/管道 近似实现(砍相邻整组解除)；linkedGroups联动 近似实现(整组入槽)。原版联动是异色枪配对、门是多色喂食、管道是颜色序列，规则复杂已反汇编确认但精确实现成本高 | 12-07 |
| F39 | 架构整理（12-07）：架构文档同步 v1.1（队列多列结构+障碍物+数据结构对齐实际代码）；修复死锁判定 bug（所有列首被锁未判负）；版本号 bump v0.6.0；待办扩到 T4~T9（全量导入/M7-M9/精确颜色/障碍物精确化） | 12-07 |
| F40 | 开发者调试栏：URL 加 ?debug=1 开启（跳关◀▶/跳转/重开/加速1x2x4x/通关/统计/清空），不加则完全隐藏 | 12-07 |
| F41 | UI/布局贴近原版 Colony：棋盘更大更居中（高640起点92）、锯木厂/槽位/队列间距收拢、槽位和卡片改圆角盒子（Graphics）、顶部加「剩余N棵树」进度 | 12-07 |
| F42 | 小屋改成「工地盖房」：预设小木屋砖头蓝图（约50块小砖头，地板→门柱→门楣→墙→屋顶），木头飞到工地后按「进度=已砍树÷总树数」等比点亮砖头；胜利延迟到最后一根木头落地、**所有工人搬运动画结束**（activeCarries=0）+房子盖满后才触发，不早弹 | 12-07 |
| F43 | 搬运表现优化：每个工人每趟扛「一摞木头」（4根竖摞、左右错位）；到场地后一摞木头连珠炮式（间隔60ms）、高弧度抛物线（弧高按距离自适应 46~128px）依次飞向房子；仍按「每趟结算一次」点亮砖头 | 12-08 |
| F44 | 出发/送木头位置：工人从「对应颜色的槽位中心」出发（slotPositions），扛木头送到「空地正左/正右」（siteX±60，按目标树所在侧选择），木头从那里高弧抛进房子；返回路径 = 目标→原路退回底边→空地侧方 | 12-08 |
| F45 | 卡片入槽动画：点击卡片后，卡片（圆角盒子+数字）从队列位置飞向对应槽位（240ms Cubic.easeIn）；队列布局算法抽成 queueLayout() 共用，保证动画起点坐标与渲染一致 | 12-08 |
| F46 | 修卡片入槽时序 bug：槽位在卡片飞到前提前点亮。引入 pendingSlots 集合——卡片飞行期间槽位保持空，到达后 onComplete 才点亮；pump 也跳过 pending 槽位，避免工人从「还空的槽位」提前出发 | 12-08 |
| F47 | 伐木工人颜色：setTint→setTintFill（纯色填充），工人颜色与方块完全一致（原 setTint 乘算导致整体偏暗） | 12-08 |
| F48 | 伐木工人分层上色：纯色剪影不好看，改用「本体（原色不上色）+ 强调层（帽子/斧刃，按树种 tintFill）」。精灵图用 PIL 拆成 lumberjack_body.png + lumberjack_accent.png（强红像素→白色剪影，排除皮肤/衣服），脚本 tools/split_lumberjack.py；运行时工人是 Container（body + accent） | 12-08 |
| F49 | 搬运的木头按树种上色：makeLog 加 color 参数，主体用树种色、描边/木纹用 darken(color) 深色保持轮廓；房子砖头颜色先不处理 | 12-08 |
| F50 | 画风升级第一步（软塑伪3D）：从 Colony 资源确认其本质是「2D 精灵画出的软塑玩具感」（渐变+高光+软阴影，非真3D）。新增 getBlockTexture/getLogTexture——Canvas 生成灰度渐变圆角纹理（顶亮→底暗+顶部高光+底部内阴影），运行时 setTint 上色（一张纹理通吃所有颜色）。卡片/飞行卡片/木头已改为渐变纹理；移除 darken | 12-08 |
| F51 | 修「卡片点不动」bug：卡片默认 Graphics→Image 后，交互区还沿用 Graphics 的居中矩形 Rectangle(-w/2,-h/2,w,h)，但 Image 局部坐标系基于纹理尺寸(152x80)，导致只盖住左半边。改用 setInteractive({useHandCursor:true}) 让 Phaser 走 setHitAreaFromTexture 用纹理尺寸建交互区。probeHit 验证：卡片中心/四边全命中、外部不命中；真实点击队列 3→2、槽位+1 | 12-08 |
| F52 | 美术交给豆包：用户嫌程序化视觉不够，决定给豆包准备「提示词+垫图」。产物 art-pack-doubao.zip（ASCII 文件名跨机安全）：00-prompt-and-spec.md（整体画风+每素材提示词+规格）、01-reference-colony/（16张 Colony 提取参照图：3色蚂蚁/4树/灌木/投影/场景/背景/UI）、02-current-game/（当前截图） | 12-08 |
| F53 | 豆包出图整合完成：7张软塑素材（tree/worker-carry/worker-walk/log/house/site/bg）经 PIL 裁透明边后入 game/public/assets/sprites。背景换 bg 铺满；树用 tree.png 按树种 tint（提亮30%）；工人用 worker_walk（去程）/worker_carry（返程）；木头用 log.png tint；工地 site.png + 小木屋 house.png 用 geometry mask 按进度从下往上「长出来」，进度=1且activeCarries=0才判胜。旧砖头系统已移除 | 12-08 |
| F54 | 按用户要求把「工人+木头」换回旧版：工人恢复分层（lumberjack_body + accent tint），木头恢复 Canvas 渐变胶囊 + 一摞(4根)扛着走 + 连珠炮抛物线飞（makeLogStack/tweenPathOffset/getLogTexture 加回）。保留豆包背景/树/工地/房子。注：过关判定正常（之前误判坏=测试等待不足，12工人搬运需数秒归零后才弹胜） | 12-08 |
| F55 | 方块队列优化：实测导入56关列数=3(32)/4(19)/5(5)，最大5；单列很深(中位8、最深19)。卡宽改为=槽宽100、间距=槽间距12 → 5列关逐列对齐槽位；深列改「叠牌」显示（CARD_STACK_STEP=22…）避免溢出；飞行卡同步新尺寸。真实点击验证通过 | 12-08 |
| F56 | 场景/UI 按 Colony 截图重排：棋盘缩小(boardH540)包奶白圆角框；纵向重排(boardBottom→cabinBaseY=+146小屋区→slotsY→queueY)给小屋留大块舞台；槽位改白圆角方块+顶部树种色条+深色数字；队列只露最近3行…；顶部HUD清干净；调试栏移到底部 | 12-08 |
| F57 | 底部道具托盘遮档器：新增 buildTray —— 贴屏底深蓝圆角托盘(带4个装饰道具圆钮)，上沿=第3排下方，盖住第4排及以后；队列改为渲染6行(CARD_RENDER_MAX)铺到托盘下(深度10)由托盘(TRAY_DEPTH=400)遮挡，露出永远最上3行；自适应任意屏高。debug栏改默认隐藏(?debug=1才显示)保证默认干净UI。队列与槽位间隙 queueY=slotsY+76 | 12-08 |
| F58 | 修关卡朝向 bug：原版坐标约定与本作显示差 90°（显示出来整体顺时针转了90°，如第25关猫头鹰是躺的）。在 convert_original_levels.py 加 rotate_ccw()，把 grid 逆时针转90°并同步重映射所有像素索引(hiddenCells/locks/blockers/doors/pipes：i=y*W+x → (W-1-x)*H+y)且行列互换；重新生成3500关+同步56导入关卡。验证第25关=正立猫头鹰、障碍关169/240/462 索引正常无报错。注：另发现截图牛油果是 v1.1.61，我们APK是v1.0.92，版本不同关卡本就不同 | 12-08 |
| F59 | 道具系统 + 模拟广告：底部托盘4钮可交互（Zone点击）。3可用+1锁：＋加槽位(动态槽位slotCount 5→6上限6，session.addSlot+重建slots)、🔀洗牌(Shuffle queue+buildQueue)、⛏挖开(session.revealSome(4) 解隐藏/阻挡)；🔒Lv.16锁。每钮带绿色数量角标；数量0点击→showFakeAd 弹模拟广告(全屏遮罩+假AD面板+「✕关闭领取+1」立即关)→+1。toast轻提示。slotCount/boosters 每关init重置。验证：加槽5→6、洗牌重排、挖开15→11、广告关后+1，均无报错 | 12-08 |
| F60 | 修「锁」软锁 bug（169关卡死）：原版「锁」的 PixelIds 其实是填色玩法要填的空格，砍树玩法里是空地、永远砍不到 → 锁永远解不开。且锁卡在原版是 BulletCount=0 占位卡。修法：先临时移除锁+丢弃0卡 | 12-08 |
| F61 | 按豆包纠正的正确机制重做「锁」= 钥匙锁：①堆叠锁=被上面压住不能点(列队列天然满足)；②钥匙锁=钥匙就在画面里那个 2×2 空格洞(数据 LockKeys.PixelIds)。实现：锁卡 BulletCount<=0→给真实数量12并保留；lock 存 pixelIds 当「钥匙洞区域」，rotate_ccw 同步 remap。GameSession：isKeyDug(region)=洞四周(上下左右)格全清空；tickLocks 每次砍树检查 isKeyDug→unlocked；初始已挖通则直接解锁。Scene：在洞中心画🔑，砍后 refreshLockKeys 刷新(解锁/挖通则移除)。验证169：两洞四周被树包围→锁定；砍掉洞周8棵树→locked_1_1 true→false 解锁。锁卡非通关必需(其它卡已覆盖全部树)→无软锁 | 12-08 |

## 一、已定决策
| # | 决策 | 理由 |
|---|---|---|
| D1 | 先做 Web（浏览器可玩），后续再打包移动端 | 便于 agent 逐模块迭代与即时预览 |
| D2 | 5 个槽位，卡片队列，死锁即败 | 忠实还原原作核心 |
| D3 | 可达性=树暴露于已清除连通区（4 邻接 flood-fill） | 匹配原作「新暴露颜色」机制 |
| D4 | 预览=浏览器+本地服务+双击启动脚本，产物为 Web，用户零编译 | 用户无代码基础 |
| D5 | 美术管线=固定 assets 目录 + manifest 清单 + 命名规范，跨机传文件集成 | 用户无美术模态，需跨机协作 |
| D6 | 知识接续=文件化（MEMORY.md + docs/状态.md + 文档优先），新对话先读状态.md | 上下文可能不足 |
| D7 | 逆向关卡产物=每关「PNG 视觉预览 + txt 字符画网格 + json 游戏数据」三件套，配 converter | 画面感 + 可编辑 |
| D8 | 逆向目标 = Android APK（优先），网页版备选 | 用户能拿到 APK |
| D9 | 跨电脑交接三件套 = 打包交接.command + 交接说明.md + 豆包关键词.txt | 周五/周一换机接力 |

## 二、题材映射
| Colony Flow | 本作 |
|---|---|
| 彩色像素方块 | 不同树种（彩色树木）拼成的像素画 |
| 蚂蚁 | 伐木工 |
| 彩色盒子（数字=蚂蚁数） | 伐木队卡片（数字=伐木工数） |
| 蚁巢/洞口 | 锯木厂（原木回厂点） |
| 蚂蚁搬方块回巢 | 伐木工砍树→扛原木回锯木厂 |
| 5 个待命槽 | 5 个伐木队槽位 |

## 九、待办
| # | 待办 | 触发条件 / 依赖 | 状态 | 记录日期 |
|---|---|---|---|---|
| T1 | M0 项目脚手架 | 架构定稿后 | ✅ | 12-03 |
| T2 | 逆向 Colony 关卡（REA），产出三件套格式 | 需先确定逆向目标（APK/IPA/网页版） | ✅ 3500关全量逆向解密完成 | 12-07 |
| T3 | 建跨对话接续机制（docs/状态.md + 断点更新） | 已建基础，随进展持续更新 | ✅ | 12-04 |
| T4 | 全量导入 3500 关（现 8 测试关，16MB 需懒加载/分块） | 逆向完成后 | ⬜ | 12-07 |
| T5 | M7 动画手感增强（砍树特效/粒子/伐木工 sprite） | 美术素材到位后 | ⬜ | 12-07 |
| T6 | M8 进度与收集（存档/收集册/关卡选择） | M7 后 | ⬜ | 12-07 |
| T7 | M9 音频（砍树/搬运音效/BGM） | M7 后 | ⬜ | 12-07 |
| T8 | （可选）精确 39 色（远程配置，需另辟蹊径） | 用户决定是否继续 | ⬜ | 12-07 |
| T9 | （可选）障碍物 3 种精确实现（门/管道/联动，需继续逆向规则） | 用户决定是否继续 | ⬜ | 12-07 |
