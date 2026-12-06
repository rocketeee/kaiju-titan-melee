<div align="center">

# 🦖 KAIJU: TITAN MELEE · 怪兽大乱斗：泰坦纪元

**A Cinema-Grade Single-Player 3D Destructible-City Kaiju Fighting Game for Android & WebGL2**
*单人 3D 城市破坏怪兽格斗手游 — 100% 纯代码 + Blender 5.2 PBR 零依赖离线直装*

[![Download Android APK](https://img.shields.io/badge/Android%20APK-v1.0.0%20(~21%20MB)-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/rocketeee/kaiju-titan-melee/releases/latest)
[![Platform](https://img.shields.io/badge/Android%207.0%2B-WebGL2%20%2F%20GLES%203.0-00C2FF?style=for-the-badge&logo=webgl&logoColor=white)](#android-apk-download--安卓一键直装)
[![Three.js](https://img.shields.io/badge/Three.js-0.170%20PBR-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](#architecture--build-from-source--架构与源码构建)
[![Blender](https://img.shields.io/badge/Blender%205.2-Cycles%20CUDA%203D-F5792A?style=for-the-badge&logo=blender&logoColor=white)](#blender-52-commercial-grade-3d-asset-showcase--blender-52-影视级-3d-资产管线)
[![Offline](https://img.shields.io/badge/100%25%20Offline-Zero%20Ads%20%E2%80%A2%20Zero%20Tracking-FF6B35?style=for-the-badge)](#android-apk-download--安卓一键直装)
[![License: MIT](https://img.shields.io/badge/License-MIT-F7DF1E?style=for-the-badge)](./LICENSE)

<br />

[📥 **Download APK (v1.0.0)**](#-android-apk-download--安卓一键直装) •
[📸 **Gameplay Gallery**](#-real-engine-gameplay-screenshots--实机引擎截图) •
[🧊 **Blender 3D Pipeline**](#-blender-52-commercial-grade-3d-asset-showcase--blender-52-影视级-3d-资产管线) •
[🦖 **8-Titan Roster**](#-8-titan-roster--八大原创泰坦怪兽图鉴) •
[🗺️ **7-Stage Campaign**](#️-7-stage-xylar-invasion-campaign--七大洲赛拉入侵战役) •
[🎮 **Controls**](#-controls--多端操控指南) •
[🛠️ **Build From Source**](#️-architecture--build-from-source--架构与源码构建)

<br />

<img src="docs/screenshots/01_hero_clash.png" alt="KAIJU: TITAN MELEE — Atomic Rex vs Aureus-07 Beam Clash before Tokyo Tower" width="100%" />

*Real-time WebGL2 gameplay: **Atomic Rex (核能暴龙)** locks Thermonuclear Ray against **Aureus-07 (天金巨神·奥瑞斯)**'s Solar Destructor Ray beneath Tokyo Tower.*

</div>

---

## 📥 Android APK Download · 安卓一键直装

> **Install & play immediately on any Android phone or tablet — zero cloud downloads, zero accounts, zero ads, zero telemetry.**
>
> **单包离线直装，即下即玩 — 无需联网下载资源包、零广告、零追踪、横屏硬件加速 WebGL2 满帧激战！**

<div align="center">

### [⬇️ Download `KaijuTitanMelee-v1.0.0.apk` (Latest Release)](https://github.com/rocketeee/kaiju-titan-melee/releases/download/v1.0.0/KaijuTitanMelee-v1.0.0.apk)

*(Or visit the [GitHub Releases Page](https://github.com/rocketeee/kaiju-titan-melee/releases/latest) for full release notes & checksums)*

</div>

| Spec · 规格 | Details · 参数详情 |
| :--- | :--- |
| **Release File** | [`KaijuTitanMelee-v1.0.0.apk`](https://github.com/rocketeee/kaiju-titan-melee/releases/download/v1.0.0/KaijuTitanMelee-v1.0.0.apk) (Signed v1 + v2 + v3 & 4-byte Zipaligned) |
| **Package Size** | **20.69 MiB** (`21,693,642 bytes`) — includes all 35 rigged/PBR 3D `.glb` models & procedural audio engine |
| **Android Requirement** | **Android 7.0+ (API 24+)**, Target SDK 34, Landscape Hardware-Accelerated OpenGL ES 3.0 / WebGL2 |
| **App Package ID** | `com.kaijutitan.melee` (`versionName: 1.0.0`, `versionCode: 1`) |
| **Network & Privacy** | **100% Offline** — Zero external CDN/font/script requests, zero ads, zero analytics, local `localStorage` saves |
| **SHA-256 Checksum** | `e92724b1431692aff8555373da61a224e9a317c38155d6b29bef35bcc9960472` (see [`releases/SHA256SUMS.txt`](./releases/SHA256SUMS.txt)) |

**Quick Install / 安装指引:**
1. Download `KaijuTitanMelee-v1.0.0.apk` on your Android device (or transfer via USB/ADB: `adb install releases/KaijuTitanMelee-v1.0.0.apk`).
2. Allow *"Install unknown apps"* for your browser/file manager if prompted, tap **Install**, and launch in **Landscape** mode.
3. Want to try all 8 Titans right away? Toggle **`PREVIEW ALL TITANS`** on the Title Screen (or **`UNLOCK ALL SANDBOX`** in Versus AI) at any time!

---

## 📸 Real-Engine Gameplay Screenshots · 实机引擎截图

Every screenshot below is captured **directly from the running Three.js WebGL2 game engine** (zero concept art, zero mockups, zero post-editing) via our automated Chromium CDP verification harness ([`tools/qa/capture_and_test.mjs`](./tools/qa/capture_and_test.mjs)).

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/00_title_screen.png" alt="Live 3D Tokyo Harbor Title Screen" width="100%" /><br />
      <b>Live 3D Tokyo Harborfront Title Screen</b><br />
      <sub>实时 3D 东京湾主菜单：核能暴龙 vs 天金巨神对峙、中英双语切换、全泰坦预览模式</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/03_king_joe_ultimate.png" alt="Aureus-07 Quad-Module Separation Barrage Ultimate at Big Ben" width="100%" /><br />
      <b>Aureus-07 (金古桥致敬) Quad-Module Separation Ultimate</b><br />
      <sub>天金巨神·奥瑞斯「四机分离连携炮击」：头部/躯干/双腿四机悬浮分体，在泰晤士河畔大本钟前合围齐射！</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/02_beam_clash_boss.png" alt="Final Boss Tridrako Prime Beam Clash on Xylar Orbital Mothership" width="100%" /><br />
      <b>Final Boss Beam Clash · 轨道母舰光线对波</b><br />
      <sub>赛拉轨道母舰终极决战：核能暴龙 vs 三首雷皇·机皇态，触发实时连打角力「BEAM CLASH · 光线对波」</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/04_city_destruction.png" alt="Aegis-Mech Mk.II vs Abyssor City Destruction & GTDC Military" width="100%" /><br />
      <b>Destructible Metropolis &amp; GTDC Military Waves</b><br />
      <sub>金门海峡 71% 破坏度：神盾机龙二号激战深渊噬魔，防卫军武装直升机、坦克与离子微波炮小队介入战场</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/05_character_select_3d.png" alt="Live 3D PBR Studio Turntable Character Select" width="100%" /><br />
      <b>Live 3D PBR Turntable Roster &amp; Dossier</b><br />
      <sub>3D PBR 摄影棚展示台：支持 360° 拖拽旋转、点击播放专属怪兽咆哮、实时查看抗性矩阵与大招档案</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/06_mobile_hud_combat.png" alt="Osaka Citadel Sunset Combat with DAMM HUD, Rage Aura and Touch Controls" width="100%" /><br />
      <b>Osaka Citadel Sunset · Rage Aura &amp; Contextual Lift</b><br />
      <sub>大阪古城黄昏激战：核爆怒气护盾开启、建筑三段损毁瓦砾、智能情境按键自动切换「LIFT BLDG 举起建筑」</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/07_campaign_map.png" alt="7-Stage Global Xylar Invasion Campaign Map" width="100%" /><br />
      <b>7-Stage Global Xylar Invasion Campaign Map</b><br />
      <sub>七大洲赛拉星入侵战役地图：多难度倍率、隐藏档案馆核心收集、剧情战报与动态镜像 Boss 替换机制</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/08_mobile_viewport.png" alt="Real Mobile Phone Landscape Ergonomics 915x412@2x" width="100%" /><br />
      <b>Real Mobile Landscape Ergonomics (915×412 @ 2× DPR)</b><br />
      <sub>真机横屏触控人体工学验证：左屏浮动摇杆（推满自动冲刺）+ 右屏弧形格斗键位，零重叠防误触</sub>
    </td>
  </tr>
</table>

---

## 🧊 Blender 5.2 Commercial-Grade 3D Asset Showcase · Blender 5.2 影视级 3D 资产管线

All **35 3D `.glb` assets** in this repository — **8 sculpted, rigged, and animated Titans** plus **27 destructible city, landmark, prop, and military models** — are 100% original and deterministically generated via Python scripts in [`tools/blender/`](./tools/blender/) running on **Blender 5.2.2 LTS + Cycles NVIDIA CUDA**:

- **High-Poly to Mobile LOD0 Workflow**: Voxel-remeshed anatomical & hard-surface sculpts (`~13.7k–19.7k` tris per Titan) baked via Cycles CUDA emission-routed PBR pipelines into embedded **1024px BaseColor / Roughness / Metallic / Normal** + **512px Emissive** textures — ensuring metallic titans (*Aureus-07* gold alloy, *Aegis-Mech Mk.II* titanium armor, *Tridrako Prime* gilded scales) render crisply on mobile WebGL2.
- **21 Canonical 30 FPS NLA Animation Clips per Titan**: `Idle`, `Walk`, `Run`, `AttackLight1`, `AttackLight2`, `AttackHeavy`, `TailSwipe`, `Jump`, `AirKick`, `GrabStart`, `GrabHold`, `Throw`, `Block`, `HitReact`, `Knockdown`, `BeamCharge`, `BeamFire`, `RageUltimate`, `Roar`, `Victory`, and `Defeat`, exported with Blender 5.2 Slotted Actions and `11–19` VFX/modular attachment sockets per character.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="tools/blender/qa/atomic_rex_qa.png" alt="Atomic Rex Blender 4-View QA Sheet" width="100%" /><br />
      <b>Atomic Rex (核能暴龙)</b> · <code>17,276 tris | 33 bones | 21 clips</code>
    </td>
    <td width="50%" align="center">
      <img src="tools/blender/qa/aureus_07_qa.png" alt="Aureus-07 Blender 4-View QA Sheet" width="100%" /><br />
      <b>Aureus-07 (天金巨神·奥瑞斯)</b> · <code>16,392 tris | 31 bones | 19 sockets</code>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="tools/blender/qa/tridrako_prime_qa.png" alt="Tridrako Prime Blender 4-View QA Sheet" width="100%" /><br />
      <b>Tridrako Prime (三首雷皇·机皇态)</b> · <code>19,706 tris | 53 bones | 21 clips</code>
    </td>
    <td width="50%" align="center">
      <img src="tools/blender/qa/env_landmarks_qa.png" alt="7 Destructible Stage Landmarks Blender QA Sheet" width="100%" /><br />
      <b>All 7 Destructible Stage Landmarks + 55m Kaiju Scale Lineup</b>
    </td>
  </tr>
</table>

<details>
<summary><b>🔍 Expand to inspect all remaining Blender 5.2 Cycles QA renders (5 Titans + City Buildings + GTDC Military)</b></summary>
<br />
<table>
  <tr>
    <td width="50%" align="center">
      <img src="tools/blender/qa/aegis_mech_qa.png" alt="Aegis-Mech Mk.II QA" width="100%" /><br />
      <b>Aegis-Mech Mk.II (神盾机龙二号)</b> · <code>15,400 tris | 33 bones | 21 clips</code>
    </td>
    <td width="50%" align="center">
      <img src="tools/blender/qa/abyssor_qa.png" alt="Abyssor QA" width="100%" /><br />
      <b>Abyssor (深渊噬魔)</b> · <code>16,400 tris | 21 clips</code>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="tools/blender/qa/carapax_qa.png" alt="Carapax QA" width="100%" /><br />
      <b>Carapax (棘甲巨兽)</b> · <code>13,799 tris | 21 clips</code>
    </td>
    <td width="50%" align="center">
      <img src="tools/blender/qa/pyroclast_qa.png" alt="Pyroclast QA" width="100%" /><br />
      <b>Pyroclast (烈焰翼龙)</b> · <code>14,995 tris | 41 bones | 21 clips</code>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="tools/blender/qa/scytheclaw_qa.png" alt="Scytheclaw QA" width="100%" /><br />
      <b>Scytheclaw (刃镰改造兽)</b> · <code>13,692 tris | 33 bones | 21 clips</code>
    </td>
    <td width="50%" align="center">
      <img src="tools/blender/qa/env_buildings_qa.png" alt="Destructible Buildings 3-Stage QA" width="100%" /><br />
      <b>4 Building Families × 3 Damage States (Intact / Damaged / Rubble)</b>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="tools/blender/qa/env_military_qa.png" alt="GTDC Military Units, Pickups & Throwable Props QA" width="80%" /><br />
      <b>GTDC Military Units (M1-T Tank, Valkyrie Helicopter, Ion-Maser), Pickups &amp; Throwable Props</b>
    </td>
  </tr>
</table>
</details>

---

## ✨ Features & Gameplay Mechanics · 核心玩法特色

Inspired by classic 3D arena kaiju brawlers (*Destroy All Monsters Melee*), rebuilt from the ground up for crisp 60 FPS mobile touch & desktop play:

- **🏙️ Interactive 3D Destructible Cities**: Every building transitions smoothly through **Intact → Damaged → Rubble** with volumetric dust clouds, flying debris chunks, and collapsing landmark shockwaves. Grab skyscrapers, boulders, or volatile fuel silos with the contextual **`LIFT / THROW`** button and hurl them straight at your rival!
- **⚡ Interactive Beam Clash Tug-of-War (`光线对波`)**: When two Titans fire energy beams simultaneously, the camera locks into a dramatic tokusatsu clash showdown — mash Attack/Beam to overpower your opponent's ray and trigger a screen-shaking explosion!
- **🤖 Aureus-07 Modular Separation Ultimate (`金古桥四机分离`)**: True to its *King Joe (金古桥)* tokusatsu homage, **Aureus-07** physically detaches its 3D rigged Head, Torso, Waist, and Leg modules mid-combat to hover in formation and fire a 4-beam converging solar barrage.
- **⚔️ Deep Arena Brawler Combat**:
  - 3-hit Light/Heavy cancel chains (`L→L→L`, `L→L→H` Tail Launchers, Dash Strikes, Aerial Dive Kicks, Grabs & Slams, Directional Guard & Perfect Parry).
  - Authentic **Blunt / Edged / Energy + Elemental** (`Nuclear`, `Thermal`, `Cryo`, `Electric`, `Explosive`) resistance matrix per Titan.
  - **Energy Cell & Overheat** risk-reward management + glowing **Health / Energy / Rage** drops hidden inside crumbling buildings.
  - **Rage Mode & Signature Ultimates**: Fill the Rage gauge to ignite your Titan's elemental aura, boost attack power, and unleash devastating screen-clearing Ultimates.
- **🚁 Reactive GTDC Military Forces**: Escalating city defense waves — M1-T Tanks, Valkyrie Attack Helicopters, Ion-Maser Dish Trucks, Cryo Tanks, and Xylar Orbital Drones — dynamically engage both Titans (and can be stomped or blasted out of the sky).
- **🕹️ 3 Complete Single-Player Modes**:
  1. **Campaign Story (`战役模式`)**: 7-stage global gauntlet against Commander Valyra's Xylar Invasion, complete with Easy (∞ continues) / Normal / Hard difficulties, hidden **Archive Cores**, S–D rank Monster Points (MP) economy, and the classic DAMM mirror-swap final boss **Aegis-Mech Omega** when playing as *Tridrako Prime*!
  2. **Versus AI (`单挑对战`)**: Customize any Titan vs any CPU Titan, stage, AI difficulty, and Time-of-Day/Weather lighting (Day / Sunset / Night / Rain / Fog / Volcanic / Space) — includes an instant **Unlock All Sandbox** switch.
  3. **Destruction Rampage (`城市毁灭狂潮`)**: 90-second arcade score attack racing to level an entire metropolis while chaining combo multipliers.
- **🔊 100% Procedural Web Audio Tokusatsu Soundscape**: Zero `.mp3`/`.wav` bloat — all Titan roars, sub-bass footfalls, metallic clangs, building collapses, beam charge/clash harmonics, and dynamic tokusatsu BGM are synthesized live via Web Audio API ([`src/audio/`](./src/audio/)).
- **🌐 Instant Bilingual UI (`EN / 中文`)**: Full English & Chinese localization switchable in real time on the Title Screen or Pause Menu.

---

## 🦖 8-Titan Roster · 八大原创泰坦怪兽图鉴

| Titan · 泰坦 | Title & Faction | Class · Height | HP · PWR · ARM · SPD · ENR | Signature Beam · 必杀射线 | Rage Ultimate · 怒气终极技 | 3D Asset | Unlock |
| :--- | :--- | :---: | :---: | :--- | :--- | :---: | :---: |
| **ATOMIC REX**<br />核能暴龙 | Apex Nuclear Sovereign<br />`Earth` | Heavy<br />`55m` | `1100` · `84` · `80` · `72` · `88` | **Thermonuclear Ray**<br />热核吐息 | **Meltdown Shockwave**<br />核爆脉冲波 | `17.3k tris`<br />`21 clips` | Starter |
| **AUREUS-07** ⭐<br />天金巨神·奥瑞斯 | Solar Colossus Automaton<br />`Extraterrestrial` *(King Joe / 金古桥 homage)* | Super-Heavy<br />`58m` · Super Armor | `1250` · `92` · `96` · `60` · `90` | **Solar Destructor Ray**<br />太阳额冠破坏光线 | **Quad-Module Separation Barrage**<br />四机分离连携炮击 | `16.4k tris`<br />`19 sockets` | Starter |
| **CARAPAX**<br />棘甲巨兽 | Armored Bastion Charger<br />`Earth` | Heavy<br />`48m` | `1050` · `78` · `88` · `84` · `64` | **Quake Roll Charge**<br />震地棘球翻滚 | **Juggernaut Spike Ball**<br />烈焰棘球连环撞 | `13.8k tris`<br />`21 clips` | Starter |
| **PYROCLAST**<br />烈焰翼龙 | Supersonic Volcanic Pterosaur<br />`Earth` · Flight | Light<br />`52m` | `900` · `74` · `58` · `98` · `84` | **Magma Heat Ray**<br />熔岩热能射线 | **Supersonic Firestorm Dive**<br />超音速火风暴俯冲 | `15.0k tris`<br />`21 clips` | Starter |
| **SCYTHECLAW**<br />刃镰改造兽 | Xylar Cyborg Blade Hunter<br />`Xylar` | Medium<br />`54m` | `950` · `88` · `64` · `94` · `78` | **Searing Visor Cutter**<br />红瞳切割镭射 | **Hyper-Buzzsaw Cyclone Rush**<br />超频电锯飓风斩 | `13.7k tris`<br />`21 clips` | Stage 4 or `1200 MP` |
| **AEGIS-MECH MK.II**<br />神盾机龙二号 | GTDC Anti-Titan Cyber-Dragon<br />`GTDC` | Heavy<br />`56m` | `1150` · `82` · `86` · `68` · `96` | **Twin Optic Prism Lasers**<br />双瞳棱镜镭射 | **Absolute Cryo-Plasma Salvo**<br />绝对零度全弹齐射 | `15.4k tris`<br />`21 clips` | Stage 5 or `1500 MP` |
| **ABYSSOR**<br />深渊噬魔 | Demonic Chitin Colossus<br />`Xylar` · Flight | Super-Heavy<br />`64m` | `1300` · `96` · `92` · `58` · `92` | **Micro-Decay Ray**<br />微粒腐噬射线 | **Cataclysmic Horn Cleaver**<br />灾厄巨角裂界斩 | `16.4k tris`<br />`21 clips` | Stage 6 or `2200 MP` |
| **TRIDRAKO PRIME**<br />三首雷皇·机皇态 | Xylar Cyber-Storm Sovereign<br />`Xylar` · Flight | Colossal<br />`70m` | `1350` · `98` · `94` · `78` · `98` | **Triple Gravity Bolts**<br />三重引力雷光 | **Cataclysmic Gravity Tempest**<br />灭世引力雷暴 | `19.7k tris`<br />`53 bones` | Stage 7 or `3000 MP` |

> 💡 **Instant Sandbox Mode**: Don't want to grind Campaign unlocks? Tap **`PREVIEW ALL TITANS`** on the Title Screen (or **`UNLOCK ALL SANDBOX`** in Versus AI) to try all 8 Titans & 7 Arenas immediately!

---

## 🗺️ 7-Stage Xylar Invasion Campaign · 七大洲赛拉入侵战役

| # | Arena · 战场 | Region | Signature Landmark | Default Lighting | Arena Hazard | GTDC / Xylar Forces | Campaign Boss |
| :-: | :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| **01** | **Caldera Isle**<br />熔岩岛 | South Pacific Volcanic Reserve | Xylar Resonance Spire | Volcanic | Erupting Magma Vents | — | **Carapax** |
| **02** | **Osaka Citadel**<br />大阪古城 | Kansai Historic Fortress District | Osaka Citadel Keep | Sunset | Shallow Castle Moat | M1-T Tanks | **Pyroclast** |
| **03** | **Tokyo Harborfront**<br />东京湾港区 | Kanto Metropolitan Bay | Tokyo Radio Tower | Midnight | — | M1-T Tanks, Valkyrie Helis | **Aureus-07** |
| **04** | **Emerald Bay**<br />翡翠海湾 | Pacific Northwest Waterfront | Emerald Space Needle | Rainstorm | Lightning Strikes | Tanks, Helis, Ion-Masers | **Scytheclaw** |
| **05** | **Golden Strait**<br />金门海峡 | California Bayfront | Golden Suspension Tower | Coastal Fog | — | Tanks, Helis, Ion-Masers, Cryo Tanks | **Aegis-Mech Mk.II** |
| **06** | **Thames Embankment**<br />泰晤士河畔 | London Midnight Sector | Thames Gothic Clock Tower | Midnight | — | Full GTDC Armored Battalion | **Abyssor** |
| **07** | **Xylar Orbital Mothership**<br />赛拉轨道母舰 | Low Earth Orbit Dreadnought Deck | 5× Xylar Energy Pylons | Deep Space | Orbital Ion Strikes | Xylar Attack Drones | **Tridrako Prime** *(or **Aegis-Mech Omega**)* |

---

## 🎮 Controls · 多端操控指南

Seamless merged input supporting **Multi-Touch (`pointerId`-isolated)**, **Desktop Keyboard**, and **Standard Gamepad API** simultaneously!

| Action · 操作 | 📱 Mobile Touch HUD | ⌨️ Keyboard (PC / Web) | 🎮 Gamepad (Xbox / PS) |
| :--- | :--- | :--- | :--- |
| **Move / Strafe** | Left Floating Virtual Stick | `W A S D` or `Arrow Keys` | Left Stick / D-Pad |
| **Sprint / Charge** | Push Stick to Outer Ring (`>82%`) | Hold `Shift` or Double-Tap Direction | Outer Stick / `LT` / `L3` |
| **Light Attack** (`L→L→L`) | **`L`** Button | `J` or `Z` | `X` / `Square` |
| **Heavy Attack** (`L→L→H` Launcher) | **`H`** Button | `K` or `X` | `Y` / `Triangle` |
| **Grab / Lift Building / Throw** | **`GRAB`** *(Contextual: `LIFT` / `THROW`)* | `U` or `C` | `B` / `Circle` |
| **Block / Timed Parry** | **`BLK`** Button *(Hold)* | `L` / `V` / `Left Ctrl` | `LB` / `L1` |
| **Jump / Hover Flight** *(Flyers)* | **`JMP`** Button *(Hold to hover)* | `Space` | `A` / `Cross` |
| **Tap: Projectile / Hold: Energy Beam** | **`BEAM`** Ring Button *(Mash in Clash!)* | `I` or `B` | `RT` / `R2` |
| **Rage Mode & Signature Ultimate** | **`RAGE / ULT!`** Button *(Glows at 100%)* | `O` or `R` | `RB` / `R1` |
| **Pause / Move List / Settings** | Top HUD **`⏸`** & **`?`** Buttons | `Esc` or `P` | `Start` / `Options` |

---

## 🛠️ Architecture & Build From Source · 架构与源码构建

### Repository Layout · 项目结构

```text
kaiju-titan-melee/
├── src/
│   ├── engine/         # Three.js WebGL2 SceneManager, AssetLoader, StageBuilder, ArenaCamera, TitanRigController
│   ├── combat/         # CombatEngine (60Hz fixed-step), DestructionSystem, MilitarySystem, SaveManager
│   ├── vfx/            # Custom GLSL BeamRenderer (Helix/Solar/Prism/Triple), ParticleSystem, VfxManager
│   ├── ai/             # 7-Tier Tactical TitanAI & CampaignController
│   ├── audio/          # 100% Procedural Web Audio Tokusatsu SoundBank & Adaptive BGM AudioEngine
│   ├── ui/             # HudOverlay, MenuScreens, 3D Turntable Roster, MoveListModal, TouchControls
│   └── data/           # characters.json (8 Titans & full frame data), stages.json (7 Arenas & lighting)
├── public/assets/models/
│   ├── titans/         # 8 Cycles-baked rigged .glb models (21 NLA clips each)
│   └── env/            # 27 destructible building, landmark, military & pickup .glb models
├── tools/
│   ├── blender/        # Blender 5.2.2 LTS Python builders (common_rig.py + 9 build_*.py) & 4-view QA sheets
│   └── qa/             # Zero-dependency Node + Chrome CDP live WebGL2 playtester & screenshot director
├── android/            # Capacitor 6 Android native shell (Gradle 8, landscape GLES 3.0, adaptive icons)
├── docs/               # GAME_DESIGN.md, ART_AND_3D_PIPELINE.md, and 9 real-engine screenshots
└── releases/           # SHA256SUMS.txt (Release APKs hosted on GitHub Releases)
```

### 1. Run Locally in Browser (Web Dev)

Requires **Node.js 18+** (tested on Node 22/25):

```bash
git clone https://github.com/rocketeee/kaiju-titan-melee.git
cd kaiju-titan-melee
npm install
npm run dev
```

Open `http://localhost:5173` — supports full keyboard, gamepad, and desktop Touch HUD preview toggle (`PAD` button in HUD).

### 2. Typecheck & Production Web Bundle

```bash
npm run check      # Runs `tsc --noEmit && vite build` into dist/
npm run preview    # Serves the 100% offline production bundle locally
```

### 3. Regenerate 3D `.glb` Assets in Blender 5.2+ (Optional)

All `.glb` models are pre-built in `public/assets/models/`, so Blender is **not** required to build the game or APK. To modify or rebuild any model from source with Blender 5.2.2 LTS (uses Cycles CUDA GPU automatically with CPU fallback):

```bash
blender --background --factory-startup --python tools/blender/build_atomic_rex.py
blender --background --factory-startup --python tools/blender/build_aureus_07.py
blender --background --factory-startup --python tools/blender/build_city_assets.py
# Repeat for build_carapax.py, build_pyroclast.py, build_aegis_mech.py,
# build_scytheclaw.py, build_abyssor.py, build_tridrako_prime.py
```

### 4. Run Automated Live WebGL2 Playtest & Screenshot Verification

Runs the real production `dist/` bundle in headless/hardware-accelerated Chrome via CDP, executes real-time combat, Beam Clashes, Aureus-07 Ultimates, and mobile viewport ergonomics assertions with zero console/page errors:

```bash
npm run build
node tools/qa/capture_and_test.mjs
```

### 5. Build Signed Standalone Android APK

Requires **JDK 17** and **Android SDK (API 34)**:

```bash
npm run build
npx cap sync android
cd android

# Debug APK (auto-signed with Android debug keystore):
./gradlew assembleDebug

# Release APK (provide your own keystore via env vars or android/keystore.properties):
export KAIJU_KEYSTORE_FILE=/path/to/release.jks
export KAIJU_KEYSTORE_PASSWORD=your_store_pass
export KAIJU_KEY_ALIAS=your_alias
export KAIJU_KEY_PASSWORD=your_key_pass
./gradlew assembleRelease
```

Output APK: `android/app/build/outputs/apk/release/app-release.apk`.

---

## 🛡️ Clean-Room Original IP & License · 原创声明与开源协议

- **100% Clean-Room Original Creations**: Every single 3D model, bone rig, animation clip, procedural PBR texture, GLSL shader, UI icon, synthesized sound effect, music track, and line of TypeScript/Python code in **KAIJU: TITAN MELEE** was created from scratch in Blender and TypeScript as an open-source love letter to classic tokusatsu & giant-monster arena fighters. **Zero ripped, extracted, or copyrighted third-party assets are included.**
- **License**: Released under the **[MIT License](./LICENSE)**. Feel free to fork, mod new Titans, build custom city arenas, or study the Blender 5.2 → Three.js WebGL2 → Capacitor Android pipeline!

---

<div align="center">

**If you enjoy stomping skyscrapers and locking atomic beams on your phone, consider giving this repo a ⭐!**

*如果这款开源 3D 怪兽大乱斗让你燃起特摄之魂，欢迎点亮一颗 ⭐ Star 支持！*

</div>
