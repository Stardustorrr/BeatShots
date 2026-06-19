# BeatShot MVP - 项目规格说明

## 项目目标

开发一个最小可运行原型（MVP）。

游戏类型：

* 2D Top-Down Shooter
* Rhythm Game（音游）
* 单人游戏

核心理念：

玩家必须跟随音乐节拍行动。

在允许射击的拍点射击。

在允许移动的拍点闪现移动。

如果错过拍点，则动作失败。

目标是验证：

"FPS/Twin-stick Shooter + Rhythm Game" 的核心玩法是否有趣。

---

# 技术要求

## 引擎

不使用商业引擎，做一个能在浏览器中简单运行的程序。

---

# MVP内容

## 保留

* 玩家
* 敌人
* 节拍系统
* 射击
* 闪现移动
* 血量
* 胜利失败

## 不做

* UI美化
* 技能树
* 武器升级
* 多关卡
* 存档
* 网络功能
* 动态音乐分析

---

# 核心玩法

## 节拍规则

使用固定 BPM。

例如：

BPM = 120

4/4拍。

每小节：

1 2 3 4

规则：

### 强拍（1、3）

允许：

* 射击一次

禁止：

* 移动

---

### 弱拍（2、4）

允许：

* 闪现移动一次

禁止：

* 射击

---

## 输入

### 鼠标

用于瞄准。

玩家朝向鼠标。

---

### 左键

尝试射击。

只有在允许射击窗口内成功。

否则判定 Miss。

---

### WASD

选择闪现方向。

按下方向键后：

如果当前是移动拍：

执行闪现。

否则无效。

---

# 节拍窗口

采用宽松判定。

## Perfect

距离节拍：

±80ms

---

## Good

距离节拍：

±150ms

---

## Miss

超过150ms

---

# 节拍管理器

实现 BeatManager。

负责：

* BPM计算
* 当前拍编号
* 当前小节位置
* 是否允许射击
* 是否允许移动

提供接口：

```ts
isShootBeat(): boolean

isMoveBeat(): boolean

getBeatIndex(): number

getBeatProgress(): number
```

---

# 音乐同步

MVP阶段：

不要做实时音频分析。

直接采用：

固定 BPM + 固定时间轴。

示例：

```ts
BPM = 120

beatDuration = 500ms
```

游戏开始：

```ts
song.play()
startBeatTimer()
```

使用统一时钟同步。

---

# 玩家

## 属性

```ts
hp = 5

dashDistance = 120

moveCooldown = 0

shootCooldown = 0
```

---

## 射击

强拍允许。

点击鼠标：

生成子弹。

射击方向：

玩家 -> 鼠标。

---

## 闪现

弱拍允许。

按方向键：

立即移动固定距离。

例如：

120px。

无碰撞计算也可以。

---

# 子弹

属性：

```ts
speed = 800

damage = 1
```

直线飞行。

碰撞敌人后销毁。

---

# 敌人

MVP只做一种敌人。

## 行为

持续追踪玩家。

速度：

```ts
80 px/s
```

---

## 血量

```ts
hp = 3
```

---

## 攻击

接触玩家：

每秒造成1伤害。

---

# 敌人生成

每3秒生成一个敌人。

随机出生在地图边缘。

最大数量：

```ts
10
```

---

# 地图

简单矩形地图。

```txt
1600 x 900
```

纯色背景即可。

---

# 摄像机

跟随玩家。

无需缩放。

---

# UI

显示：

## 当前拍

例如：

```txt
Beat: 1
```

---

## 当前允许动作

例如：

```txt
SHOOT
```

或

```txt
MOVE
```

---

## HP

例如：

```txt
HP: 5
```

---

# 反馈系统

## 射击成功

显示：

```txt
PERFECT
```

或

```txt
GOOD
```

---

## 射击失败

显示：

```txt
MISS
```

红色。

---

## 移动成功

显示：

```txt
DASH
```

---

# 游戏结束

## 玩家死亡

显示：

```txt
GAME OVER
```

---

## 玩家存活60秒

显示：

```txt
YOU WIN
```

---

# 代码架构

```txt
src/

main.ts

scenes/
  GameScene.ts

systems/
  BeatManager.ts

entities/
  Player.ts
  Enemy.ts
  Bullet.ts

ui/
  HUD.ts
```

---

# 开发顺序

Phase 1

* BeatManager
* 节拍显示

Phase 2

* 玩家射击
* 子弹

Phase 3

* 闪现移动

Phase 4

* 敌人追踪

Phase 5

* 血量系统

Phase 6

* 胜负条件

---

# 验收标准

满足以下条件即视为MVP完成：

1. 音乐开始后节拍持续运行

2. 玩家只能在1、3拍射击

3. 玩家只能在2、4拍闪现

4. 错误时机操作出现MISS

5. 敌人持续追击

6. 子弹可击杀敌人

7. 玩家死亡可结束游戏

8. 存活60秒获得胜利

9. 整个项目能够运行：

```bash
npm install
npm run dev
```

10. 无TypeScript编译错误

```
```
