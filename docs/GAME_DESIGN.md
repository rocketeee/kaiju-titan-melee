# KAIJU: TITAN MELEE — Single-Player 3D Mobile Fighting Game Design Document

> **Project Codename:** `kaiju-damm-mobile`  
> **Public Title:** **KAIJU: TITAN MELEE** *(CN Subtitle: 怪兽大乱斗：泰坦纪元)*  
> **Platform:** Android Mobile (Landscape Fullscreen, Touch + Gamepad/Keyboard Support)  
> **Mode Scope:** Single-Player Only (Campaign / Adventure Ladder, Quick Versus AI, Destruction Rampage)  
> **Core Inspiration:** *Godzilla: Destroy All Monsters Melee* (2002, Pipeworks / Atari), *Godzilla: Destroy All Monsters Melee Remastered* (2026 UE5 Remaster, Pipeworks / Atari), and classic Japanese tokusatsu super-robot lore (*King Joe / 金古桥* tribute)  
> **Repository Visibility:** Public Open-Source GitHub — **100% Original Clean-Room Assets & Copyright-Safe IP**

---

## Table of Contents

1. [Executive Vision & Reference Analysis](#1-executive-vision--reference-analysis)
2. [IP, Copyright & Public-Repo Clean-Room Strategy](#2-ip-copyright--public-repo-clean-room-strategy)
3. [Core Combat & Arena Mechanics](#3-core-combat--arena-mechanics)
4. [Playable Roster & Boss Lineup (8 Titans, Featuring King Joe Homage)](#4-playable-roster--boss-lineup-8-titans-featuring-king-joe-homage)
5. [Single-Player Campaign & 7-Stage Destructible Arena Progression](#5-single-player-campaign--7-stage-destructible-arena-progression)
6. [Mobile Control Scheme, Camera & Combat Feel](#6-mobile-control-scheme-camera--combat-feel)
7. [HUD, Menu Flow, Audio & Polish Specification](#7-hud-menu-flow-audio--polish-specification)
8. [Data-Driven Implementation Schemas & Build Phasing](#8-data-driven-implementation-schemas--build-phasing)

---

## 1. Executive Vision & Reference Analysis

### 1.1 Product Pillar Summary
**KAIJU: TITAN MELEE** brings the exhilarating, heavyweight 3D destructible-city monster brawling of *Godzilla: Destroy All Monsters Melee* (2002) and its November 2026 Unreal Engine 5 *Remastered* edition natively to Android mobile screens—tailored strictly for **single-player arcade/campaign mastery** with zero multiplayer overhead, crisp 60 FPS mobile performance, and an iconic playable super-robot tribute to **King Joe (金古桥)** unlocked from minute one.

### 1.2 Reference Breakdown: Original (2002) vs. Remastered (2026) vs. Mobile Adaptation

| Design Dimension | *DAMM* Original (2002, Pipeworks/Atari) | *DAMM Remastered* (Nov 2026, UE5 Steam/Consoles) | *KAIJU: TITAN MELEE* (Android Single-Player) |
| :--- | :--- | :--- | :--- |
| **Core Loop** | 3D free-roaming arena brawler in destructible cities; 1v1 Adventure & up to 4P Melee. | Full UE5 visual rebuild (4K lighting, weather, expanded urban scale, online multiplayer, *Destroy Mode*). | Focused **1v1 Single-Player Campaign**, **Quick Versus AI**, and **Destruction Rampage** tuned for 2–4 min mobile sessions. |
| **Campaign Structure** | 8-round *Adventure Mode*: Vortaak aliens mind-control monsters; player breaks free on Monster Island, battles corrupted kaiju across world cities, teleports to Vortaak Mothership to defeat Mechagodzilla (or Mecha-King Ghidorah if playing Mechagodzilla). | Retains classic campaign + adds milestone/playtime-based flexible roster unlocking (any unlock order) and *Destroy Mode* progression. | **7-Stage Campaign Ladder** (1 player Titan vs. the other 7 distinct Titans in sequence) against the **Xylar Dominion**, ending aboard the **Xylar Orbital Mothership** + DAMM Remastered-style dual unlock path (Campaign Clear **OR** Milestone Points). |
| **Combat Depth** | Light/Heavy/Kick/Fierce attacks, directional tail whips, grab & 3 throws, lift & hurl buildings, block/duck, Energy beams/flight, Rage Power-Up (`A+X` Super), Blunt/Edged/Energy resistances, military hazards (tanks, freeze tanks, jets). | Preserves classic move feel with upgraded VFX, enhanced city debris interaction, and day/night lighting variants per city. | Full translation of Light/Heavy/Directional/Dash/Aerial combos, contextual Grab/Lift/Throw, Block + Perfect Parry, Energy Beams + Beam Clashes, hybrid Rage Gauge + Rage Cells, Blunt/Edged/Energy hit-flashes, military units (including Cryo-Tanks!), and Day/Night toggle in Free Battle. |
| **Difficulty & Continues** | Easy (unlimited continues), Medium/Hard (3 continues), hidden Gallery icons in buildings. | Modern accessibility + achievement milestones. | Easy (unlimited continues), Normal (3 continues), Hard (3 continues, +50% Milestone Points, hidden Archive Cores in landmarks). |

---

## 2. IP, Copyright & Public-Repo Clean-Room Strategy

Because *Godzilla: Destroy All Monsters Melee Remastered* is an **active commercial release (Nov 2026, Pipeworks Studios / Atari / Toho)** and **King Joe (金古桥)** is an active trademarked character of **Tsuburaya Productions**, a **public GitHub repository** must enforce strict IP hygiene while remaining an unmistakable, thrilling homage to kaiju & tokusatsu cinema.

### 2.1 Strict Clean-Room Rules
1. **Zero Asset Extraction:** Never rip, decompile, convert, or redistribute any meshes, textures, animations, shaders, audio clips, strings, or icons from Steam installations or commercial ROMs/ISOs.
2. **Zero Third-Party Trademarks in Public Game/Code/Repo:** Never use trademarked strings (`Godzilla`, `Gojira`, `King Ghidorah`, `Mechagodzilla`, `Kiryu`, `Anguirus`, `Rodan`, `Destoroyah`, `Gigan`, `Mothra`, `Vortaak`, `King Joe`, `Pedanium`, `Ultraman`, `Ultraseven`, `Toho`, `Atari`, `Pipeworks`, `Tsuburaya`) in UI labels, code identifiers, package IDs, store metadata, or marketing graphics.
3. **100% Original Sculpted Silhouettes & Lore:** Every 3D model is built programmatically via original Blender `bpy` scripts with distinct anatomical details (original crystalline dorsal spine geometry, unique mechanical armor seams, original alien faction glyphs) and procedural/royalty-free sound synthesis.
4. **100% Faithful Gameplay Soul:** While names and fine visual motifs are original, the *archetype silhouettes, weight classes, damage types, combat rhythm, beam-charge spectacle, and tokusatsu excitement* faithfully honor DAMM and classic super-robot brawls.

### 2.2 Internal Homage Reference Matrix (Design Reference Only)

| Public Game Name (EN) | Public Name (ZH) | Internal ID | Archetype Homage Inspiration | Key Original Visual Distinction |
| :--- | :--- | :--- | :--- | :--- |
| **ATOMIC REX** | 核能暴龙 | `atomic_rex` | Heisei / 2000 Nuclear King Kaiju | Obsidian-charcoal plated hide, triple-row hexagonal sapphire-crystal dorsal spines, vented jaw gills. |
| **AUREUS-07** *(Solar Colossus)* | 天金巨神·奥瑞斯 | `aureus_king` | **King Joe (金古桥)** — Extraterrestrial Combining Super-Robot | Brushed titanium & gilded amber-gold alloy, dual vertical crown antennae, recessed translucent cyan reactor chest pods, 4 visible interlocking spacecraft hull modules. |
| **CARAPAX** | 棘甲巨兽 | `carapax` | Armored Spiked Ankylosaur Brawler (*Anguirus* archetype) | Volcanic umber overlapping carapace plates, twin swept brow horns, spiked bone-club tail, low hunched quadrupedal-to-bipedal stance. |
| **PYROCLAST** | 烈焰翼龙 | `pyroclast` | Volcanic Supersonic Pterosaur (*Fire Rodan* archetype) | Crimson-obsidian armored wings with glowing magma ribs, triple-swept volcanic head crest, serrated talons. |
| **AEGIS-MECH MK.II** | 神盾机龙二号 | `aegis_mech` | Anti-Kaiju Cybernetic Dragon (*Mechagodzilla '75 / Kiryu* archetype) | Brushed gunmetal & cobalt titanium chassis, hinged hydraulic jaw, twin shoulder micro-missile pods, circular chest Cryo-Plasma iris. |
| **SCYTHECLAW** | 刃镰改造兽 | `scytheclaw` | Alien Cyborg Blade Hunter (*Gigan* archetype) | Deep emerald-teal & gold biomechanical plating, wrap-around crimson cyclops visor, twin plasma-edged scythe hooks, illuminated rotary chest saw. |
| **ABYSSOR** | 深渊噬魔 | `abyssor` | Demonic Crustacean Colossus (*Destoroyah* archetype) | Matte crimson-black chitin armor, tattered crimson energy-veined demon wings, translucent magenta sternum core, curved forehead energy horn. |
| **TRIDRAKO PRIME** *(Cyber-Sovereign)* | 三首雷皇·机皇态 | `tridrako_prime` | Three-Headed Golden Storm Dragon / Cyber Boss (*King Ghidorah / Mecha-KG* archetype) | Storm-gold twin outer dragon necks + Xylar titanium-armored center cyber-neck, glowing cerulean torso reactor harness, colossal fan-wings, twin whip tails. |
| *Faction:* **Xylar Dominion** | 赛拉星域军团 | `xylar` | Alien Invader Faction (*Vortaak* archetype) | Commander **Valyra**, crimson-violet hexagonal Resonance Obelisks & Orbital Dreadnought. |
| *Faction:* **GTDC** *(Global Titan Defense Corps)* | 全球巨兽防卫军 | `gtdc` | Earth Military Defense Force (*G-Force / EDF* archetype) | Slate-olive & hazard-amber tanks, Cryo-Tanks, Ion-Maser trucks, Valkyrie gunships. |
| *Ally Summon:* **Aurelia** | 苍穹圣蛾·奥蕾莉亚 | `aurelia_summon` | Aerial Guardian Power-Up (*Mothra* airstrike archetype) | Bioluminescent emerald-violet celestial moth strafing opponent with radiant prism bolts. |

---

## 3. Core Combat & Arena Mechanics

### 3.1 Arena Scale, Movement & Spatial Physics
- **World Scale (Synced with `ART_AND_3D_PIPELINE.md`):** Logical lore measurements are expressed in meters (`48 m – 70 m` tall Titans; `160 m – 210 m` diameter arenas), mapped cleanly to **engine space at `1.0 engine unit = 10.0 meters`** (`+Y` up, `+Z` forward) for optimal mobile shadow-map & depth-buffer precision (`4.8–7.0 u` Titan height; `8.0–10.5 u` arena radius).
- **Arena Dimensions:** Circular or octagonal playable zone **160 m – 210 m in diameter** (radius `80 m – 105 m`), bounded by contextual perimeter walls (harbor sea cliffs, glowing Xylar containment barriers, sunken highway overpasses, or Mothership plasma walls) so fighters never clip out of bounds.
- **Locomotion States:**
  - **Combat Strafe / Walk:** Default lock-on oriented movement around opponent (`10–16 m/s` scaled to Titan speed).
  - **Sprint / Dash:** Activated by pushing virtual thumbstick into outer Sprint Ring (`>75%` deflection) or double-tapping a direction (`18–28 m/s`); drains no energy, emits ground-shaking dust puffs, and enables **Dash Attacks**.
  - **Jump & Aerial Mobility:** Standard vertical leap (`12–18 m` apex, `0.9s` airtime). Flying Titans (`Pyroclast`, `Tridrako Prime`, short-burst hover for `Abyssor`) can hold **Jump** to enter **Sustained Flight** at `16–24 m` altitude (drains `12 Energy/sec`).
  - **Knockdown & Wakeup:** Heavy finishers, Throws, and Rage Ultimates inflict **Hard Knockdown** (`1.4s` grounded). Players can tap `L` or `H` during wakeup to perform an armored **Get-Up Sweep** (`360°` low knockback, `350ms` invulnerability) to prevent corner trapping. *(Aureus-07 features its signature **Hover-Split Recovery** visual animation!)*

### 3.2 Melee Combo & Attack Architecture
Every Titan uses a unified, responsive, cancel-friendly combat grammar faithfully modeled on DAMM's directional attacks and combo strings:

| Input | Move Archetype | Damage Type | Cancel Window / Properties |
| :--- | :--- | :--- | :--- |
| **`L`** | Light Strike 1 (Jab / Bite / Forearm Chop) | Blunt or Edged | Fast startup (`160–220ms`), chains into `L2`. |
| **`L → L`** | Light Strike 2 (Cross / Claw Slash) | Blunt or Edged | Medium startup (`200ms`), chains into `L3` or `H`. |
| **`L → L → L`** | Light Finisher (Heavy Strike / Double Claw) | Blunt or Edged | Moderate knockback, `+8` Rage gain. |
| **`L → L → H`** | **Combo Launcher / Crash Finisher** | Blunt / Edged | Heavy knockback that **launches enemy through buildings** for bonus Structural Crash damage! |
| **`H`** (Neutral) | **Fierce / Tail Whip** | Blunt / Edged | Wide `160°` horizontal arc (`320–400ms` startup), hits flanking targets, heavy hitstop (`70ms`). |
| **`Forward + H`** | **Lunging Heavy / Horn Gore / Charge Strike** | Blunt / Edged | Gap-closing lunge (`8–12 m`), breaks Guard on 2nd consecutive hit. |
| **`Back + H`** | **Low Tail Sweep / Ground Stomp** | Blunt | Hits standing blockers low unless crouch-guarding; trips opponent into soft knockdown. |
| **`Dash + L / H`** | **Running Tackle / Shoulder Ram** | Blunt | High momentum impact (`+20%` knockback), smashes straight through mid-size buildings. |
| **`Air + L / H`** | **Aerial Kick / Meteor Dive Slam** | Blunt | Tracks downward toward locked target; shockwave AoE on landing (`8 m` radius). |
| **`Get-Up (L/H)`** | **Wakeup Sweep** | Blunt | Invulnerable frames during rise; clears pressure and restores neutral spacing. |

### 3.3 Grapple, Throws & Destructible Environment Weaponry
A defining pillar of *Godzilla: Destroy All Monsters Melee* is turning the entire city into a weapon:
1. **Building Destruction Tiers:** Every destructible structure has an integrity HP pool (`30–120 HP`) and **3 visual states**: `Intact → Damaged (cracks, smoke, falling glass) → Collapsed Rubble Pile`.
   - **Structural Crash Bonus:** Launching or throwing an opponent *into* an intact or damaged building instantly collapses it and adds **+45 to +80 Bonus Crash Damage** (scaled by building tier) plus a dramatic `100ms` hitstop and dust plume!
   - **Power-Up Drops:** Specific landmark & mid-rise buildings shimmer faintly with colored beacon windows; demolishing them drops Power-Up Orbs (`Health`, `Energy`, `Rage`, `Aurelia Summon`, or hidden `Archive Core`).
2. **Contextual Lift & Throw (Environmental Weapons):**
   - Small buildings (`< 35 m`), radio towers, fuel tankers, cargo containers, boulder monoliths, and large collapsed debris chunks display a subtle **cyan-gold rim highlight** when the player is within `14 m`.
   - Pressing **GRAB/LIFT** hoists the structure overhead (`0.45s` lift; Super-Heavy Titans lift faster and can lift larger structures!).
   - While holding an object, pressing **GRAB/THROW** (or `H`) hurls it along the lock-on trajectory (`65 m/s`)—dealing **110–160 Blunt/Explosive damage**, piercing guard, and detonating on impact! (Pressing `L` swings the held debris as a melee club.)
3. **Kaiju Grapple & Throws:**
   - Pressing **GRAB** within `12 m` of an opponent initiates a **Kaiju Lock-Up** (defeats blocking!).
   - Light/Medium Titans lift up to equal weight class +1; Super-Heavy Titans (`Aureus-07`, `Abyssor`, `Tridrako Prime`) can lift **all** weight classes.
   - Once grappled (`0.8s` hold window before escape):
     - **`GRAB` or `L`:** **Directional Throw** — hurls the enemy `30–45 m` in the thumbstick direction (aim directly into skyscrapers or magma vents!).
     - **`H`:** **Brutal Slam / Spine Breaker** — slams enemy straight into the pavement (`125` dmg, crater decal, guaranteed Hard Knockdown).

### 3.4 Defense: Block, Perfect Parry & Guard Break
- **Standard Block (Hold `BLOCK`):** Reduces incoming physical & beam damage by **80%** and prevents knockback/hitstun. *Vulnerability:* Easily broken by Grabs, thrown skyscrapers, or sustained Guard Drain (`100 Guard Stamina`, regenerates after `1.5s` not blocking).
- **Perfect Parry (Tap `BLOCK` within `180ms` of melee/projectile impact):** Emits a crisp cyan-gold shockwave ring + metallic chime, deals **0 chip damage**, restores **+15 Energy & +10 Rage**, and staggers melee attackers for `0.65s` (open for a full `L-L-H` punish!).
- **Dodge Roll / Sidestep (`Stick Direction + Tap BLOCK`):** `380ms` lateral evade (`10–15 m` burst, `220ms` i-frames, `1.2s` cooldown) to sidestep beams and charging bosses.
- **Guard Break:** Depleting `100 Guard Stamina` triggers a `1.3s` dizzy stagger with shattering shield VFX.

### 3.5 Damage Types & Elemental Resistance System (Faithful to DAMM)
Every attack carries a **Primary Damage Class** (signaled by unmistakable DAMM-style hit-flash colors) and optional **Elemental Tag**:

| Primary Class | Visual Hit-Flash | Typical Attacks |
| :--- | :--- | :--- |
| **Blunt** | **Electric Blue Flash** | Punches, stomps, tail slams, shell rolls, thrown buildings. |
| **Edged** | **Bright Yellow Slash Flash** | Claws, horn gores, scythe hooks, buzzsaws, bites. |
| **Energy** | **Cyan / Orange / Violet Plasma Burst** | Atomic/Plasma/Gravity beams, missiles, sonic roars, Cryo/Thermal blasts. |

- **Elemental Tags:** `Nuclear/Plasma`, `Thermal`, `Cryo` (builds Chill meter; at 100% slows movement by 35% for 4s or cancels active Rage), `Electric` (bonus chip vs. shield), `Explosive` (bonus building destruction).
- **Resistance Multipliers:**
  - `Very Resistant`: `0.80x` damage taken
  - `Resistant`: `0.90x` damage taken
  - `Neutral`: `1.00x` damage taken
  - `Vulnerable`: `1.15x` damage taken
- **Rage Mode Resistance Override:** Just like DAMM, while in **Rage Overdrive**, all of the attacker's moves **ignore enemy resistances** (floor multiplier `1.00x`) AND receive a **+25% raw damage bonus**!

### 3.6 Energy Meter, Signature Beams & Beam Clashes
- **Energy Pool:** `100 Max Energy` (regenerates passively at `8–12/sec` depending on Titan; `1.5s` brief Overheat cooldown if drained completely to `0`).
- **Tap `BEAM` (Quick Special):** Fires a fast projectile / energy bolt / micro-missile burst / sonic cone (`15–22 Energy`, fast `250ms` startup—great for knocking down helicopters, detonating Cryo-Tanks, or interrupting rushes).
- **Hold `BEAM` (Sustained Signature Beam):**
  - Charges dorsal plates / visor / forehead reactor (`0.35s` dramatic charge-up with glowing emissive ramp + audio whine) then fires a sweeping volumetric beam (`25 Energy/sec`, up to `3.2s` continuous burn).
  - Left thumbstick gently pans the beam arc (`±35°`) to track strafing opponents or carve a fiery path through city blocks!
- **Dramatic Beam Clash Mechanic:**
  - If both Kaiju fire sustained Beams whose rays intersect head-on, combat locks into a **3.0-second Beam Clash**!
  - Camera swings to a dynamic side-angle showing a roaring, expanding plasma sphere where the two beams collide.
  - A rapid-tap prompt (`TAP BEAM!`) appears: beating the AI's struggle rate pushes the plasma detonation straight into the opponent for **190 Energy Damage + Massive Knockback**!

### 3.7 Hybrid Rage System & Cinematic Rage Ultimates
To preserve DAMM's exhilarating map-control scramble for Rage Power-Ups **while guaranteeing reliable Rage flow on mobile** (even on sparse maps like Caldera Isle or the Mothership):
- **Rage Meter (`0–100%`):**
  - Fills via combat (`+4%` per Light hit, `+8%` per Heavy hit, `+10%` per Perfect Parry, `+6%` per `10%` HP lost, `+5%` per major building demolished).
  - **Rage Core Pickup (Crimson-Blue Orb):** Spawns from landmark rubble or Xylar drop-pods; grabbing it grants an instant **+55% Rage** (often pushing straight to `100%` Overdrive!).
- **Rage Overdrive State (At `100%` Rage):**
  - Titan ignites with a pulsing **crimson-gold energy aura**; portrait border flashes red (classic DAMM cue).
  - Lasts **12 seconds** (`+25%` damage, ignores resistances, immune to Light hitstun).
  - The **`RAGE ULTIMATE`** HUD button erupts in golden flame. Tapping it at any time during Overdrive consumes the remaining Rage to unleash the Titan's **signature cinematic Ultimate** (`1.5s–2.5s` invulnerable spectacle dealing **220–280 damage** + guaranteed massive knockdown & arena devastation!).

### 3.8 Arena Power-Ups & Military Interference (GTDC / Xylar Forces)

#### Power-Up Pickups (Glowing Floating Capsules with Ground Pillar Beacon)
| Power-Up | Icon & Color | Spawn Source | Gameplay Effect |
| :--- | :--- | :--- | :--- |
| **Health Cell** | Emerald Cross (Green) | Demolished mid-rise / hospital / periodic drop | Instantly restores **+25% Max HP** (`+250–325 HP`). |
| **Energy Surge** | Twin Bolt (Gold) | Power plants / broadcast towers / periodic drop | Instant **100% Energy** + **2.0x Energy Regen** for `10s` (beam/flight frenzy!). |
| **Rage Core** | Swirl Orb (Crimson-Blue) | Major Landmark collapse / center drop | Instant **+55% Rage** (triggers Rage Overdrive immediately if reaching `100%`). |
| **Sky-Guardian Call** | Radiant Wings (Violet) | Rare drop (max 1–2 per match) | Summons **Aurelia the Sky-Moth** for `10s` to strafe the enemy with `6` luminous plasma bolts (`25 dmg` each, mini-stagger). Target can shoot Aurelia with a beam to drive her away early! |
| **Archive Core** | Golden Data Relic | Hidden inside 1 specific Landmark per Campaign Stage (Normal/Hard) | Permanently unlocks Lore Dossier entry + Concept/Model Viewer turntable skin + `+250` Milestone Points! |

#### Military Interference Units (Emergent Chaos — Authentic DAMM DNA!)
Units spawn in small squads (`3–6` active max to protect mobile FPS) starting from Stage 2 and dynamically aggro the Kaiju causing the highest destruction or closest to them:
- **M1-T Heavy Tanks** *(Stages 2–6)*: Fires explosive shells (`8 dmg`, no flinch on Heavies). Satisfyingly crushable underfoot (`+20` Score, fiery turret pop!).
- **Valkyrie Attack Helicopters** *(Stages 3–6)*: Buzzes at `28–38 m` altitude firing mini-rockets (`10 dmg`). Can be swatted mid-air with `Air+L/H`, blasted with tap-beams, or smashed with thrown boulders!
- **Ion-Maser Trucks** *(Stages 4–6)*: Fires piercing cyan electric beams (`14 dmg`, micro-flinch on Light Titans). High-priority stomp target!
- **Cryo-Tanks** *(Stages 5–6 — Homage to DAMM Freeze Tanks!)*: Fires frost lasers that accumulate `Chill`; if a Kaiju sits in frost beams for `2.5s`, it suffers a `1.5s` **Flash Freeze** (mash `L` to break out; cancels active Rage Overdrive just like classic DAMM!).
- **Xylar Defense Turrets & Drone Pods** *(Stage 7 Mothership only)*: Replaces human military with hovering alien plasma drones that fire purple disruptor bolts and drop Energy/Rage shards when destroyed.

---

## 4. Playable Roster & Boss Lineup (8 Titans, Featuring King Joe Homage)

### 4.1 Roster Comparison & Stat Matrix

> **Baseline Reference:** Standard HP = `1000` (matches run ~90–140 seconds), Standard Walk = `12 m/s`, Standard Dash = `22 m/s`.  
> **Unlock Policy (DAMM Remastered Model):** 4 Starter Titans are playable immediately (including **Atomic Rex** AND **Aureus-07 / King Joe Homage**!). The 4 Unlockable Titans unlock **EITHER** by defeating them in Campaign Mode **OR** by spending accumulated **Milestone Points (MP)** earned across any mode!

| # | Titan Name | Unlock | Weight Class | Height | Max HP | Walk / Dash | Flight | Primary Strengths / Resistances | Weaknesses |
| :---: | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- | :--- |
| **1** | **ATOMIC REX** | Starter | Heavy | 55 m | 1100 | 12 / 21 m/s | No | Balanced brawler; `Res:` Nuclear, Thermal, Blunt | `Vuln:` Cryo |
| **2** | **AUREUS-07** *(King Joe Homage)* | **Starter!** | **Super-Heavy** | 58 m | **1250** | 10 / 19 m/s | Short Hover / Split Ult | Extreme armor (`Very Res:` Edged, Blunt); Fortress Stance & Modular Split | `Vuln:` Electric, Expl. (slower walk) |
| **3** | **CARAPAX** | Starter | Medium-Heavy | 48 m | 1050 | 14 / 26 m/s | No | Relentless rushdown; `Very Res:` Blunt; fast shell dash | `Vuln:` Energy, Cryo |
| **4** | **PYROCLAST** | Starter | Light-Aerial | 52 m | 900 | 15 / 28 m/s | **Full Flight** | Fastest speed, sustained flight, dive-bombs; `Very Res:` Thermal | `Vuln:` Blunt, Cryo |
| **5** | **AEGIS-MECH MK.II** | Campaign Stg 5 / 1,500 MP | Heavy | 56 m | 1150 | 11 / 20 m/s | Hover-Thruster Dash | Ranged artillery + Cryo-Plasma; `Res:` Edged, Nuclear | `Vuln:` Electric |
| **6** | **SCYTHECLAW** | Campaign Stg 4 / 1,200 MP | Medium | 54 m | 950 | 15 / 27 m/s | Short Dash-Glide | Highest melee DPS & blade combos; `Res:` Edged | `Vuln:` Blunt, Energy |
| **7** | **ABYSSOR** | Campaign Stg 6 / 2,200 MP | **Super-Heavy** | 64 m | **1300** | 10 / 19 m/s | Short Wing Glide | Devastating reach, Horn Cleaver, Energy drain; `Res:` Energy, Thermal | `Vuln:` Cryo, Edged |
| **8** | **TRIDRAKO PRIME** | Campaign Clear / 3,000 MP | **Colossal Boss** | 70 m | **1350** *(Boss: 1650)* | 12 / 23 m/s | **Full Flight** | Triple beams, huge AoE, anti-air wing gust; `Res:` Blunt, Electric | `Vuln:` Nuclear, Cryo |

---

### 4.2 Detailed Character Profiles & Movesets

#### 1. ATOMIC REX (`atomic_rex` — 核能暴龙) — *Starter Hero / All-Rounder*
- **Design & Visual Silhouette:** Massive charcoal-obsidian saurischian apex titan; heavily muscled digitigrade legs, crocodile-plated belly scales, articulated fanged jaw, and three jagged rows of crystalline **sapphire-cyan dorsal plates** that illuminate tail-to-neck whenever Energy charges.
- **Playstyle:** Reliable, punishing close-to-mid brawler with devastating tail reach and the cleanest beam weapon in the game. Ideal for learning fundamentals and mastering every matchup.
- **Signature Moves:**
  - `L → L → L`: Left Claw Swipe (Blunt, 32) → Right Fang Snap (Edged, 38) → Heavy Shoulder Check (Blunt, 50).
  - `L → L → H`: Rising Uppercut Claw → **Apex Tail Whip** (Blunt, 78, huge skyscraper-launching knockback).
  - `Forward + H`: **Drop-Kick Lunge** (Blunt, 75, classic tokusatsu momentum slam!).
  - `Back + H`: **360° Sweeping Tail Cleave** (Blunt, 65, trips opponent).
  - `Tap BEAM`: **Plasma Fireball** (18 Energy, 55 Nuclear dmg, explodes buildings).
  - `Hold BEAM`: **Thermonuclear Ray** (25 Energy/sec, 32 dmg/tick, bright cyan helical plasma core; dorsal spines glow intensely).
  - **RAGE ULTIMATE — *Meltdown Shockwave*:** Roars skyward as dorsal spines flare blinding blue-white, then erupts in a **32 m spherical Nuclear Pulse** (`240` Nuclear dmg, ignores guard, flattens all surrounding structures within `40 m`).

#### 2. AUREUS-07 "SOLAR COLOSSUS" (`aureus_king` — 天金巨神·奥瑞斯) — *Starter Super-Heavy Automaton (King Joe / 金古桥 Homage!)*
- **Design & Visual Silhouette:** Towering **58 m extraterrestrial golden-silver super-robot** crafted from iridescent **Aureum Hyper-Alloy** (brushed gold torso/shoulders, polished titanium articulated cylinders on arms/legs). Crowned by an unmistakable **twin-fin vertical crest antennae** over an amber optical visor bar; broad ribbed barrel chest featuring **4 glowing translucent cyan-gold reactor windows**; visibly segmented waist, shoulder, knee, and neck docking collars signaling its 4 separable spacecraft modules:
  1. **Module-1 (Crown Scout):** Head & collar command saucer.
  2. **Module-2 (Solar Cruiser):** Barrel chest & dorsal thruster pack.
  3. **Module-3 (Twin Vanguards):** Left & Right armored gauntlet weapon pods.
  4. **Module-4 (Titan Carrier):** Pelvis & heavy piston greaves.
- **Audio Signature:** Deep metallic piston footsteps (`clang-thud`), resonant synth-chime electronic warble on intro/roar/victory (loving homage to classic tokusatsu alien robot sound design), and heavy harmonic laser hums.
- **Unique Passives:**
  1. **Hyper-Alloy Super Armor:** Immune to Light (`L`) hitstun while executing `H`, `Forward+H`, or `Hold BEAM`. Reduces incoming Blunt & Edged damage by `20%`.
  2. **Fortress Stance (`Block + H` Counter / Hold Block):** Locks hydraulic legs into the ground, flaring a golden hexagonal energy sheen (`90%` damage mitigation; melee attackers recoil slightly with metallic sparks!).
  3. **Emergency Hover-Split Recovery:** Classic homage to the heavy robot's stiff posture—when Hard Knocked Down onto its back, instead of slowly rolling over, its 4 modules briefly detach `2 m` apart with blue plasma thrusters and magnetically snap upright with an explosive shockwave (`Get-Up Sweep` deals `55` Energy dmg)!
- **Signature Moves:**
  - `L → L → L`: Piston Right Haymaker (Blunt, 42) → Backhand Alloy Hammer (Blunt, 46) → Double-Fist Chest Slam (Blunt, 62).
  - `L → L → H`: **Hydraulic Pile-Driver** (Blunt, 90, massive hitstop + ground crater).
  - `Forward + H`: **Jet-Boosted Iron Tackle** (Blunt, 85, armored charge that bulldozes straight through skyscrapers).
  - `Back + H`: **360° Reactor Vent Blast** (Energy, 70, short-range golden plasma ring around feet).
  - `Grab + H`: **Titan Bear-Hug Crush** (lifted overhead with mechanical servo screech, then hurled into nearest tower for `140` dmg!).
  - `Tap BEAM`: **Arm-Mounted Alloy Cannon Volley** (20 Energy, fires `3` rapid golden plasma shells from right forearm launcher—homage to King Joe Black / Custom Pedanium Launcher! `22 x 3` Energy dmg).
  - `Hold BEAM`: **Solar Forehead Destructor Ray** (25 Energy/sec, `36 dmg/tick`, searing white-gold precision laser emitted from the twin-antennae brow emitter; melts through buildings effortlessly).
  - **RAGE ULTIMATE — *Quad-Module Separation Barrage (四机分离连携炮击)*:**
    - **Phase 1 (`0.0s–0.6s`):** Dramatic zoom-out; Aureus-07 flashes golden and cleanly **separates into its 4 glowing spacecraft modules**, blasting upward with cyan thruster trails.
    - **Phase 2 (`0.6s–1.8s`):** The 4 autonomous pods orbit the locked enemy at high speed in a tight `30 m` ring, firing **4 converging golden-cyan crossfire beams** (`4 x 35 = 140` dmg, multi-hit lock-in).
    - **Phase 3 (`1.8s–2.5s`):** All 4 modules rocket vertically above the stunned target and **magnetically recombine mid-air**, plunging down as the full colossal robot in a crushing **Orbital Meteor Stomp** (`130` AoE Blunt/Energy dmg, `270` total, massive crater shockwave!).

#### 3. CARAPAX (`carapax` — 棘甲巨兽) — *Starter Armored Rushdown*
- **Design & Visual Silhouette:** Hunched, feral burnt-umber & ochre armored quadruped-capable ankylosaurid titan; bristling domed carapace shell lined with jagged ivory spines, curved nasal horn, armored jaw spikes, and a heavy spiked club-tail.
- **Playstyle:** Aggressive close-range bulldog with explosive ground speed, unmatched blunt durability, and relentless corner pressure. Weak at long range—must close distance with Shell Dash!
- **Signature Moves:**
  - `L → L → L`: Jaw Snap (Edged, 30) → Claw Rake (Edged, 34) → Horn Uppercut (Edged, 48).
  - `L → L → H`: **Spiked Carapace Slam** (Blunt/Edged, 76, leaps backward and crushes foe with spiked back shell!).
  - `Forward + H` / `Dash + H`: **Armored Horn Charge** (Edged, 75, low profile dodges high beams).
  - `Back + H`: **Spiked Tail Somersault** (Blunt, 68).
  - `Tap BEAM`: **Sonic Tremor Roar** (20 Energy, wide `22 m` acoustic cone shockwave; shatters buildings & breaks blocking opponents!).
  - `Hold BEAM`: **Quake Roll Dash** (drains 22 Energy/sec while curled into a high-speed spinning armored boulder—steerable with thumbstick, bowls over military & opponent!).
  - **RAGE ULTIMATE — *Juggernaut Spike Ball*:** Ignites carapace spikes in white-orange friction fire, curls into a colossal `28 m` spiked sphere, and performs **3 high-speed homing ricochet slams** across the arena (`235` total Blunt/Edged dmg).

#### 4. PYROCLAST (`pyroclast` — 烈焰翼龙) — *Starter Aerial Speedster*
- **Design & Visual Silhouette:** Sleek crimson-terracotta & obsidian giant volcanic pterosaur with a `78 m` wingspan; triple-pronged rocky head crest, glowing amber magma veins coursing across leathery wings, armored sternum, and razor-sharp golden talons.
- **Playstyle:** Hit-and-run aerial skirmisher. Uses **Sustained Flight** (hold `JUMP`) to dodge ground sweeps, rain thermal projectiles from above, and dive-kick unsuspecting heavies. Fragile if cornered.
- **Signature Moves:**
  - `L → L → L`: Beak Jab (Edged, 26) → Left Wing Buffet (Blunt, 30) → Spinning Talon Kick (Edged, 42).
  - `L → L → H`: **Cyclone Wing-Gust** (Energy/Blunt, 66, pushes opponent `25 m` back into buildings).
  - `Forward + H`: **Mach Swoop Glide** (Blunt, 68, ultra-fast skimming tackle).
  - `Air + H`: **Volcanic Talon Dive** (Edged/Thermal, 82, steep homing plummet from flight).
  - `Tap BEAM`: **Sonic Boom Wind-Blade** (15 Energy, crescent thermal air-slice, `45` dmg).
  - `Hold BEAM`: **Uranium Heat Ray** (24 Energy/sec, `30 dmg/tick`, molten amber-crimson thermal beam from beak; usable *while hovering*!).
  - **RAGE ULTIMATE — *Supersonic Firestorm Dive*:** Engulfs entire wingspan in blinding solar plasma, rockets skyward leaving a ring of fire, and spirals straight down onto target in a **36 m Magma Cyclone explosion** (`230` Thermal dmg + lingering `4s` fire ring).

#### 5. AEGIS-MECH MK.II (`aegis_mech` — 神盾机龙二号) — *Unlockable Heavy Artillery Cyber-Dragon*
- **Design & Visual Silhouette:** Built by GTDC (hijacked by Xylar during Stage 5!). Sleek gunmetal-silver & cobalt-accented bipedal mechanical dragon; razor-angular chrome head with twin glowing ruby optic lenses, articulated dorsal thruster fins, detachable twin **Shoulder Rocket Pods**, segmented whip-cable tail, and a circular mechanical **Chest Cryo-Plasma Iris**.
- **Playstyle:** Premier long-range zoner & tactical counter-fighter. Dominates mid-to-long range with homing missiles, eye lasers, and Cryo slowdowns, while hover-jets keep melee rushers at bay.
- **Signature Moves:**
  - `L → L → L`: Steel Claw Chop (Edged, 34) → Hydraulic Backfist (Blunt, 38) → Thruster Knee Strike (Blunt, 50).
  - `L → L → H`: **Overdrive Tail Drill** (Edged/Electric, 80, spinning tail-blade multi-hit).
  - `Forward + H`: **Jet-Boosted Ram** (Blunt, 76, blue dorsal thrusters ignite).
  - `Back + H`: **360° Electric Arc Discharge** (Electric, 64, shock pulse breaks grapples).
  - `Tap BEAM`: **Shoulder Micro-Missile Salvo** (22 Energy, launches `6` arcing miniature missiles with smoke trails, `11 x 6` Explosive dmg—great anti-air!).
  - `Hold BEAM`: **Twin Optic Prism Lasers** (25 Energy/sec, `34 dmg/tick`, dual twin crimson-gold converging eye rays with high precision).
  - **RAGE ULTIMATE — *Full-Arsenal Cryo-Plasma Salvo*:** Anchors stance, pops open chest iris + dual shoulder pods + forearm blasters—unleashing a synchronized storm of `16` homing missiles followed by a towering **Absolute Cryo-Plasma Chest Beam** (`255` Energy/Cryo dmg + guaranteed `2.5s` Flash Freeze!).

#### 6. SCYTHECLAW (`scytheclaw` — 刃镰改造兽) — *Unlockable Cyborg Blade Assassin (Bonus Kaiju)*
- **Design & Visual Silhouette:** Xylar's bio-engineered hunter—emerald-teal armored reptile-avian body trimmed in metallic gold, sleek ruby cyclopean visor, triple swept translucent-amber dorsal sails, **twin 16-meter curved plasma-edged forearm scythe hooks**, and an illuminated spinning **Abdominal Buzzsaw Turbine**.
- **Playstyle:** High-speed, high-risk melee blender specializing in **Edged** multi-hit combos, teleport-like dash-slashes, and relentless shield pressure.
- **Signature Moves:**
  - `L → L → L`: Left Scythe Slash (Edged, 28) → Right Scythe Cross (Edged, 32) → Double X-Cleave (Edged, 46, rapid 2-hit).
  - `L → L → H`: **Buzzsaw Gut-Grind** (Edged, 84, leans forward grinding enemy on spinning torso saw for `5` rapid sparks!).
  - `Forward + H`: **Razor Teleport Dash** (Edged, 74, blazing green-gold blur slash through target).
  - `Back + H`: **Hook Spin Sweep** (Edged, 62, wide double-blade arc).
  - `Tap BEAM`: **Cluster Visor Burst** (18 Energy, `3` fan-spread ruby cutting bolts, `20 x 3` Energy dmg).
  - `Hold BEAM`: **Searing Visor Cutter** (24 Energy/sec, `31 dmg/tick`, focused razor-thin ruby laser).
  - **RAGE ULTIMATE — *Hyper-Buzzsaw Cyclone Rush*:** Ignites torso saw and both scythes in blinding white-crimson plasma, executing **4 criss-crossing high-speed omnidirectional slash dashes** culminating in an uppercut buzzsaw launch (`250` Edged/Energy dmg).

#### 7. ABYSSOR (`abyssor` — 深渊噬魔) — *Unlockable Colossal Demon Juggernaut (Penultimate Boss)*
- **Design & Visual Silhouette:** Terrifying `64 m` crimson-black chitinous abyssal demon; layered obsidian crustacean plates, jagged crimson bat-demon wings, glowing violet-magenta sternum core, hooked pincer tail, and a sweeping translucent forehead **Energy Crest Horn**.
- **Playstyle:** Imposing close-to-mid juggernaut with huge reach, energy-siphoning beams, and punishing heavy strikes that terrorize low-armor foes.
- **Signature Moves:**
  - `L → L → L`: Armored Claw Backhand (Edged, 40) → Jaw Crush (Edged, 44) → Heavy Wing-Clap (Blunt, 58).
  - `L → L → H`: **Tail Pincer Drag & Slam** (Blunt/Edged, 88, grabs ankle with pincer tail and whips foe overhead!).
  - `Forward + H`: **Plasma Horn Thrust** (Edged/Energy, 86, horn glows bright magenta and extends `6 m` for massive poke reach).
  - `Back + H`: **Abyssal Wing-Storm** (Blunt, 72, knocks away surrounding enemies & military).
  - `Tap BEAM`: **Micro-Decay Orb** (20 Energy, violet corrosive sphere dealing `52` Energy dmg + siphons `15` Energy from target).
  - `Hold BEAM`: **Micro-Decay Ray** (26 Energy/sec, `35 dmg/tick`, violet-magenta beam that corrodes `10` enemy Energy/sec).
  - **RAGE ULTIMATE — *Cataclysmic Horn Cleaver*:** Channels full sternum core into forehead horn, manifesting a towering **45-meter blazing magenta Energy Greatsword**, leaps forward, and cleaves straight downward—splitting a molten glowing fissure `60 m` across the city (`270` Edged/Energy dmg!).

#### 8. TRIDRAKO PRIME (`tridrako_prime` — 三首雷皇·机皇态) — *Final Boss & Ultimate Unlockable*
- **Design & Visual Silhouette:** Colossal `70 m` three-headed winged storm dragon empowered by Xylar cybernetics: two sinuous storm-gold outer dragon heads with swept lightning horns + a gleaming **titanium Xylar cyber-augmented central neck & jaw**, armored chest harness with glowing cerulean reactor cores, colossal jagged golden fan-wings (`95 m` span), and twin barbed whip-tails. *(When unlocked for player use, player can toggle between **Cyber-Sovereign** and **Classic Golden Tridrako** skins!)*
- **Playstyle:** Overwhelming aerial-artillery emperor with unrivaled beam coverage, wide twin-tail & wing attacks, and dramatic boss presence. Balanced for playable use via slightly higher Energy costs and larger hurtbox.
- **Signature Moves:**
  - `L → L → L`: Left/Right Twin Neck Bite (Edged, 36) → Center Cyber-Jaw Snap (Edged, 42) → Triple-Head Ram (Blunt, 60).
  - `L → L → H`: **Hurricane Wing-Blast** (Blunt/Electric, 85, dual wing slam sends golden lightning shockwaves forward).
  - `Forward + H`: **Aerial Trample Dive** (Blunt, 82, hovers forward stomping with twin taloned legs).
  - `Back + H`: **Twin-Tail Whip Scissor** (Blunt, 76, huge rear `220°` arc).
  - `Grab + H`: **Xylar Capture-Beam Slam** (fires twin glowing cyan harness cables from cyber-chest to lift & electrocute opponent before slamming them down for `145` dmg!).
  - `Tap BEAM`: **Arc Lightning Spit** (20 Energy, 3 erratic golden bolts, `20 x 3` Electric dmg).
  - `Hold BEAM`: **Triple Gravity Bolts** (28 Energy/sec, `38 dmg/tick`, three iconic jagged golden-electric beams crisscrossing from all three maws with wide sweeping coverage!).
  - **RAGE ULTIMATE — *Cataclysmic Gravity Tempest*:** Rises `25 m` above the arena in a roaring golden cyclone, wings flared wide, unleashing a sweeping **180° storm of 6 orbital golden lightning pillars** followed by a converging central Gravity Beam blast (`280` Electric/Energy dmg!).

---

## 5. Single-Player Campaign & 7-Stage Destructible Arena Progression

### 5.1 Narrative Premise: *Operation Titanfall* (Xylar Invasion Arc)
An extraterrestrial warfleet—the **Xylar Dominion**, led by **Commander Valyra**—descends into Earth's upper orbit, deploying subterranean **Resonance Obelisks** that seize neural control over Earth's dormant Titans and unleash them simultaneously upon humanity's coastal metropolises.

On remote volcanic **Caldera Isle**, the player's chosen Titan shatters its Resonance Beacon through sheer primal fury (or, for **Aureus-07**, overrides its Xylar hijack protocol via autonomous combat directives!). Freed from alien control, the player fights a globe-spanning 7-stage gauntlet to break the Xylar mind-control over rival Titans, confront humanity's hijacked cyber-weapon, and beam directly aboard the **Xylar Orbital Mothership** to topple **Tridrako Prime** and end the invasion.

### 5.2 Dynamic Opponent Substitution Rule (Classic DAMM Polish)
Because the roster has **8 Titans** and the Campaign has **7 Stages**, every playthrough pits the player against the **other 7 Titans in the roster without mirror matches**:
- Default Ladder (when playing `Atomic Rex`): `1. Carapax → 2. Pyroclast → 3. Aureus-07 → 4. Scytheclaw → 5. Aegis-Mech Mk.II → 6. Abyssor → 7. Tridrako Prime`.
- **Smart Substitution:** If the player picks one of Stages 1–6's assigned bosses (e.g., player chooses **Aureus-07**), **Atomic Rex** takes that stage's opponent slot (e.g., Stage 3 Tokyo Harborfront becomes **Aureus-07 vs. Atomic Rex**—a dream tokusatsu showdown!).
- **Final Boss Swap (DAMM Tribute!):** If the player selects **Tridrako Prime** for Campaign Mode, Stage 7's Final Boss automatically swaps to **AEGIS-MECH OMEGA** (an overclocked gold-crimson Xylar-corrupted version of Aegis-Mech Mk.II with `1650 HP` and rapid Cryo-Missiles!), mirroring DAMM's beloved Mechagodzilla/Mecha-King Ghidorah final boss swap!

### 5.3 Detailed 7-Stage Campaign & Arena Matrix

| Stage | Arena Name & Real-World Homage | Time / Weather & Lighting Palette | Boss Opponent & AI Tier | Signature Destructible Landmarks | Throwable Props & Arena Hazards | Military / Interference | Story Beat (2-Line Dispatch) |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Caldera Isle** *(Monster Island)* | **Volcanic Dawn** — Deep indigo sky, amber horizon rim-light, glowing lava cracks, drifting ash embers. | **Carapax** *(AI Tier 1: Tutorial — 40% aggression, low block, telegraphed attacks)* | **Xylar Resonance Pylon** (center crystal spire; destroying drops early Rage Core!), Volcanic Basalt Arch, Monitoring Bunker. | Basalt monolith boulders (`6–8` throwables); **2 Active Magma Vents** (erupt every `25s` with `2s` orange telegraph, `45` Thermal dmg). | None (pure 1v1 combat onboarding!). | *GTDC Alert:* "Xylar Resonance Spire failing on Caldera Isle! A rogue Titan has broken free—another mind-controlled beast is moving to intercept!" |
| **2** | **Osaka Citadel** *(Osaka Castle District)* | **Crimson Golden Sunset** — Warm burnt-orange directional sun, long dramatic shadows, glowing paper lanterns & neon arcades. | **Pyroclast** *(AI Tier 2: Aerial skirmisher — uses hover & swoops, moderate block)* | **Grand Shogun Pagoda Castle** (3-tier tiered fortress on stone plinth, topples dramatically!), Stone Moat Bridges, Neon Commercial Blocks. | Castle stone lanterns, mid-rise arcade blocks, harbor cranes. Shallow moat slows walk by 10% and emits splash plumes. | **M1-T Heavy Tanks** (`3` tanks enter at `60%` boss HP). | *Commander Valyra:* "Earth's fragile heritage burns first. Pyroclast—reduce their citadel to ash!" |
| **3** | **Tokyo Harborfront** *(Tokyo Bay)* | **Crisp Bright Daylight** — Cerulean sky, sharp sunlight, glittering bay water reflections, dense modern skyline. | **Aureus-07** *(or Atomic Rex if playing Aureus-07; AI Tier 3: Armored heavy — uses Beams & Fortress Guard)* | **Crimson Lattice Communications Tower** *(Tokyo Tower homage — iconic red-white steel lattice that bends & snaps in half!)*, Bayfront Suspension Overpass, Corporate Glass Towers. | Stacked shipping containers (`throwable!`), fuel depot silos (explosive `140` dmg blast!), low-rise office cubes. | **M1-T Tanks** + **Valkyrie Helicopters** (`4` total units). | *GTDC Dispatch:* "Unidentified golden extraterrestrial automaton landed in Tokyo Harbor! Conventional artillery ineffective—engage immediately!" |
| **4** | **Emerald Bay** *(Seattle Waterfront)* | **Heavy Rain & Lightning Storm** — Slate-blue overcast storm clouds, pouring rain streaks, periodic blinding lightning flashes, wet specular asphalt. | **Scytheclaw** *(AI Tier 4: Relentless melee blender — aggressive dashes, combos, frequent dodges)* | **Sky-Spire Observation Needle** *(Space Needle homage — slender tripod spire with glowing saucer deck!)*, Ferry Terminal Pier, Waterfront Warehouses. | Cargo barges along pier, transformer stations (explosive Electric burst on throw — stuns for `1s`!). Slick lightning ambiance. | **M1-T Tanks**, **Helicopters**, **NEW: Ion-Maser Trucks**! | *Commander Valyra:* "Send my blade-hunter into the storm. Tear this rebel apart!" |
| **5** | **Golden Strait** *(San Francisco Bay)* | **Amber Coastal Fog** — Atmospheric golden-teal bay mist (smooth exponential fog), sunlit cloud breaks, coastal hills. | **Aegis-Mech Mk.II** *(AI Tier 5: Tactical zoner — heavy missile & beam usage, punishes reckless jumps)* | **Scarlet Suspension Bridge** *(Golden Gate homage framing perimeter — deck segments snap & collapse!)*, **Pyramid Spire Tower** *(Transamerica homage)*, Stepped Bayfront High-Rises. | Steel bridge girder chunks, steep hillside apartment blocks, cable-car depots. | **Full GTDC + NEW: Cryo-Tanks!** *(Frost beams can chill/freeze either Titan!)* | *GTDC Emergency:* "Xylar hackers have seized Aegis-Mech Mk.II! Our own anti-kaiju weapon is firing on the city—disable it!" |
| **6** | **Thames Embankment** *(London Parliament)* | **Midnight Neon & Searchlights** — Deep midnight indigo sky, sweeping volumetric white-cyan searchlight beams, glowing golden skyscraper windows & red bridge beacons. | **Abyssor** *(AI Tier 6: Elite Juggernaut — high HP, reads throws, punishes missed heavies, activates Rage aggressively)* | **Grand Gothic Clock Tower & Parliament Hall** *(Big Ben homage — clock face shatters with resonant bell toll!)*, Arched Stone River Bridge, Financial Glass Dome. | Iconic crimson double-decker transit vehicles & stone obelisks (`throwable!`), fuel trucks. | **Heavy Combined Arms:** Tanks + Cryo-Tanks + Ion-Maser Trucks + Helicopters (`6` active). | *Commander Valyra:* "Impressive persistence. Let Abyssor show you the true terror of the Xylar Vanguard!" |
| **7** | **Xylar Orbital Mothership** *(Alien Final Arena)* | **Deep Space & Alien Plasma Core** — Pitch-black starfield visible through colossal translucent dome above Earth's glowing blue curvature; metallic violet-obsidian hex deck lit by pulsing crimson-cyan reactor conduits. | **Tridrako Prime** *(Final Boss — 1650 HP, 2-Phase Fight! Phase 2 at 45% HP triggers full Rage roar + orbital lightning hazards!)* | **4 Xylar Shield Pylons** (destroying each weakens boss energy regen by 10% & drops Energy/Rage orbs!), **Central Plasma Conduit Core**, Alien Energy Spires. | Severed alien crystal obelisks & detached metallic deck pods (`throwable!`). **Phase 2 Hazard:** Telegraphed circular **Orbital Strike Beams** (`2s` floor reticle warning, `65` Electric dmg). | **Xylar Plasma Defense Drones** (`3` hover-drones firing disruptor bolts; drop Energy shards when destroyed). | *Commander Valyra:* "Welcome aboard my Dreadnought, beast. Behold **Tridrako Prime**—the sovereign that will erase your world!" |

### 5.4 Difficulty Modes, AI Scaling & Bonus Single-Player Modes
- **Difficulty Select (Campaign & Versus AI):**
  - **Easy (Cadet):** Unlimited Continues, AI `0.75x` damage, low Parry rate (`5%`), generous Health Cell spawns (`1.0x` Milestone Points).
  - **Normal (Defender):** `3` Continues, AI `1.0x` damage, smart combo & building-throw usage, `15%` Parry rate (`1.25x` Milestone Points, Archive Cores active).
  - **Hard (Apex Titan):** `3` Continues, AI `1.20x` damage, active Beam Clashes, smart anti-air & Cryo-Tank baiting, `30%` Parry rate (`1.60x` Milestone Points, Archive Cores active).
- **Bonus Single-Player Mode 1 — Quick Versus AI:** Choose any unlocked Titan, any unlocked/seen opponent, any Stage (with **Day / Night / Storm Lighting Variant Toggle**—paying tribute to DAMM Remastered's day/night arenas!), Difficulty, and Match Timer (`99s / 180s / Infinite`).
- **Bonus Single-Player Mode 2 — Destruction Rampage (Homage to DAMM Remastered *Destroy Mode*):**
  - **90-second single-player score-attack** in any city arena! Smash skyscrapers, landmarks, and waves of escalating GTDC military forces while fending off a mid-timer rival Titan ambush to rack up huge **Destruction Combos** and fast **Milestone Points** for unlocking characters and alternate skins!

---

## 6. Mobile Control Scheme, Camera & Combat Feel

### 6.1 Ergonomic Landscape Touch Layout (`16:9` to `21:9` Safe-Area Responsive)
Designed strictly for **two-thumb horizontal play** with clear visibility across the central 65% of the screen (`48dp–68dp` generous touch targets, customizable opacity `40%–90%`, slight haptic vibration on button press & hit confirm).

```text
+---------------------------------------------------------------------------------+
| [P1 PORTRAIT] [======== HP ========]   [ 01:45 ]   [======== HP ========] [CPU] |
|   [==== ENERGY ====] [RAGE 85%]      [TOKYO BAY]    [==== ENERGY ====] [RAGE]   |
|   [ 5 HITS! ]                         [ || ]                     [DESTR: 42%]   |
|                                                                                 |
|                                                                                 |
|                         [ LIVE 3D ARENA COMBAT VIEW ]                           |
|                         (Unobstructed Center 65% Zone)                          |
|                                                                                 |
|                                                                  (RAGE ULT)     |
|     .---.                                                    [BEAM]    [JUMP]   |
|    /  ^  \   <-- Floating Thumbstick                    [GRAB/LIFT]     (H)     |
|   | < O > |      (Inner: Walk / Outer: Sprint)                    ( L )         |
|    \  v  /                                                 [BLOCK/DODGE]        |
+---------------------------------------------------------------------------------+
```

#### Exact Touch Control Mapping & Ergonomic Specs
| Control Element | Position (Landscape) | Size (`dp`) | Interaction & Smart Mobile Assist |
| :--- | :--- | :---: | :--- |
| **Virtual Thumbstick** | Floating anywhere in bottom-left `42% x 55%` zone | `124dp` ring / `52dp` knob | Auto-anchors on touch-down. `0–75%` = Walk/Strafe; `75–100%` (ring glows amber) = **Sprint / Dash**. |
| **`L` (Light Attack)** | Bottom-right anchor (primary thumb rest) | `68dp` | Rapid tap chains `L → L → L` or `L → L → H`. Tap while knocked down = **Get-Up Sweep**. |
| **`H` (Heavy / Tail)** | Upper-right of `L` (`+68dp` X, `-44dp` Y offset) | `60dp` | Neutral = Tail/Fierce; `Stick Forward + H` = Lunge; `Stick Back + H` = Low Sweep; `Sprint + H` = Charge Ram; `Air + H` = Dive Slam. |
| **`GRAB / LIFT`** | Left-above `L` (`-64dp` X, `-30dp` Y offset) | `54dp` | **Smart Contextual Icon:** Shows **LIFT** (crate/tower icon) near throwable building, **THROW** when carrying, **GRAB** near enemy! |
| **`BLOCK / PARRY`** | Bottom-left of `L` (`-56dp` X, `+22dp` Y offset) | `54dp` | **Hold** = Guard; **Tap** right before hit (`180ms`) = **Perfect Parry**; **Stick Direction + Tap** = **Dodge Roll / Sidestep**. |
| **`JUMP / FLY`** | Above `H` (`+66dp` X, `-108dp` Y offset) | `52dp` | **Tap** = Jump; **Hold** (flying Titans) = Sustained Flight (vertical lift while held). |
| **`BEAM / SPECIAL`** | Above `GRAB` (`-28dp` X, `-98dp` Y offset) | `56dp` | **Tap** = Quick Energy Projectile/Missile/Roar; **Hold** = Charge & Fire Signature Beam (shows radial charge ring; steer aim with left stick!). Rapid-tap during **Beam Clashes**. |
| **`RAGE ULTIMATE`** | Crown position above arc (`+16dp` X, `-156dp` Y offset) | `62dp` | Dimmed/translucent (`35%` alpha) with circular fill ring when `< 100%`; bursts into **animated crimson-gold flame** at `100%` Rage! Impossible to misfire accidentally. |

#### Desktop / Emulator / Bluetooth Gamepad Mirror Mapping (For QA & Controller Players)
| Action | Keyboard (Desktop/Emulator QA) | Android Gamepad (XInput / DualSense) |
| :--- | :--- | :--- |
| Move / Aim | `W A S D` / Arrow Keys | Left Analog Stick / D-Pad |
| Sprint / Dash | Hold `Shift` (or double-tap WASD) | `L3` or Hold `LT` |
| Light Attack (`L`) | `J` | `X` / Square |
| Heavy / Tail (`H`) | `K` | `Y` / Triangle |
| Grab / Lift / Throw | `L` | `B` / Circle |
| Jump / Hold Fly | `Space` | `A` / Cross |
| Block / Parry / Dodge | `O` or `Left Ctrl` | `LB` / `L1` |
| Energy Special / Hold Beam | `U` | `RT` / `R2` |
| Rage Ultimate | `I` | `RB` / `R1` (or `LB+RB`) |
| Pause / Move List | `Esc` / `P` | `Start` / Options |

### 6.2 Dynamic Lock-On Arena Camera (Authentic DAMM Framing)
- **Dual-Target Framing Algorithm:** Smoothly tracks a weighted focus point `P_focus = lerp(P_player, P_enemy, 0.42)` (subtle player bias so your Titan remains grounded in foreground-left/right while enemy telegraphs stay center-clear).
- **Adaptive Distance & FOV:** Camera distance smoothly interpolates between `55 m` (close clinch brawl) and `125 m` (long-range beam duel) so both Titans remain framed within the central `75%` horizontal viewport at all times (`FOV: 48°–56°`).
- **Auto-Orbit Soft Assist:** Maintains a slight `~16°` oblique angle behind the player's shoulder rather than pure flat 2D side-view, preserving full 3D city depth and building-throw depth perception.
- **Line-of-Sight Building Fade:** Any skyscraper intersecting the camera-to-fighter ray smoothly applies a subtle screen-door alpha fade (`0.22` opacity) so tall towers never blind the player.
- **Cinematic Override Shots:** Temporarily shifts camera for:
  - **Stage Intro Pan** (`2.2s` dramatic low-angle roar flyby).
  - **Beam Clash Side-Track** (dramatic `90°` perpendicular framing of the colliding rays).
  - **Rage Ultimate Director Cam** (brief `0.5s` hero zoom-in on activation, wide dramatic pull-back for explosions & Aureus-07's 4-module separation orbit!).
  - **KO Slow-Mo Finisher** (`0.25x` time scale for `1.5s` on final blow, then `360°` low-angle Victory Roar orbit).

### 6.3 Game Feel, Juice & Mobile Performance Targets
- **Hitstop (Impact Freeze Frames):**
  - Light Melee Hit: `35 ms`
  - Heavy / Tail Hit: `70 ms`
  - Building Crash / Guard Break / Parry: `100 ms`
  - Rage Ultimate Impact / KO Final Blow: `160–180 ms`
- **Trauma-Based Camera Shake:** Smooth Perlin-noise decay (`0.15` for footsteps of Super-Heavies within `25 m`, `0.35` for Heavy hits, `0.75` for skyscraper collapses, `1.0` for Rage Ultimates & Beam Clash explosions).
- **Impact VFX & Feedback:** Color-coded DAMM hit-flashes (Blue = Blunt, Yellow = Edged, Cyan/Gold/Violet = Energy), directional spark bursts, ground shockwave rings, crisp floating damage numbers (toggleable in Settings), and slow-rising concrete dust clouds after building collapses.
- **Strict Mid-Range Android Performance Budgets** *(Target baseline: Snapdragon 695 / 778G / MediaTek Dimensity 800 / Mali-G57)*:
  - **Frame Rate:** Locked **60 FPS** (`16.6 ms` frame budget) at `High/Medium` preset; optional `30 FPS Battery Saver` toggle.
  - **Geometry Budget:** `< 150,000` visible triangles per frame (`28k–36k` for both active Kaiju combined + `65k–90k` modular city + `15k–25k` military/debris/VFX).
  - **Draw Calls:** `< 120` draw calls/frame via instanced city buildings, texture atlasing, and pooled debris/projectile VFX.
  - **Lighting & Shadows:** `1` directional shadow caster (`1024x1024` PCF shadow map centered on combat midpoint) + hemisphere sky/ground ambient + lightweight additive/screen-space bloom strictly on emissive dorsal plates, beams, and explosions.
  - **Memory & APK Size:** `< 250 MB` runtime RAM peak, `< 3.0s` scene load time, final release APK size `< 120 MB`.

---

## 7. HUD, Menu Flow, Audio & Polish Specification

### 7.1 Complete Menu & Screen Flow Architecture

```mermaid
flowchart LR
    Boot["Boot Splash (1.5s)"] --> Title["Title Screen (Live 3D City Clash Diorama)"]
    Title --> CampMap["Campaign World Map (7 Xylar Nodes + Difficulty)"]
    Title --> QuickVS["Quick Versus AI Setup"]
    Title --> Destroy["Destruction Rampage Setup"]
    Title --> Roster["Roster & Gallery Turntable"]
    Title --> Settings["Settings (Controls/GFX/Audio)"]

    CampMap --> CharSel["Character Select (Live 3D Rotating Turntable + Stats)"]
    QuickVS --> CharSel
    Destroy --> CharSel

    CharSel --> VSSplash["VS Splash & 2-Line Dispatch (Loads Arena)"]
    VSSplash --> Combat["In-Game 3D Arena Combat"]

    Combat --> Pause["Pause Overlay (Move List / Controls / Quit)"]
    Pause --> Combat
    Combat --> Victory["KO Slow-Mo -> Victory Cinematic & Scorecard"]
    Combat --> Defeat["Defeat Screen (Continue / Rematch / Map)"]

    Victory -->|"Campaign Next"| VSSplash
    Victory -->|"Campaign Clear!"| Credits["Ending Victory Roar & Unlock Banner"]
    Credits --> Title
    Defeat -->|"Use Continue"| Combat
```

### 7.2 Key Screen Specifications
1. **Title Screen:** Renders a **real-time 3D interactive background scene** (e.g., `Atomic Rex` and `Aureus-07` squaring off beneath storm-lit Tokyo Harborfront while searchlights sweep the sky!). Bold metallic-beveled logo **KAIJU: TITAN MELEE**, 5 clean horizontal/vertical tactical buttons (`CAMPAIGN`, `VERSUS AI`, `DESTRUCTION MODE`, `ROSTER & GALLERY`, `SETTINGS`), plus compact Milestone Points counter in top-right.
2. **Campaign World Map:** High-tech GTDC tactical globe/Mercator hologram displaying the **7 glowing invasion pins** connected by an escalating red Xylar assault arc (ending with an orbiting Dreadnought icon above the horizon!). Selecting a node previews the Arena thumbnail, Weather badge, Boss silhouette, Best Rank (`S/A/B/C`), and Archive Core status (`0/1` or `1/1`). Includes `Difficulty` pills (`EASY / NORMAL / HARD`) and `RESUME CAMPAIGN` vs `NEW CAMPAIGN`.
3. **Character Select (Live 3D Turntable):**
   - **Center-Left (55% width):** Real-time lit **3D Kaiju Turntable** on a metallic hangar pedestal; player can swipe horizontally to rotate `360°`, tap the Titan to trigger its **signature Roar & Pose animation**, and toggle Skins (once unlocked).
   - **Right Panel (40% width):** Clean Tactical Dossier Card displaying Name, Weight Class, Height, 4 visual stat bars (`POWER`, `ARMOR`, `SPEED`, `ENERGY`), Resistance/Weakness icons, Signature Beam & Rage Ultimate callouts, and **`UNLOCK WITH MP`** button if locked.
   - **Bottom Strip:** Crisp 8-portrait horizontal selector row (`Atomic Rex`, `Aureus-07`, `Carapax`, `Pyroclast`, `Aegis-Mech Mk.II`, `Scytheclaw`, `Abyssor`, `Tridrako Prime`) with lock badges and gold highlight border on selected fighter.
4. **VS Splash & Story Dispatch:** Dynamic comic-tokusatsu diagonal split displaying both combatants' 3D portrait renders colliding across a glowing lightning seam, stage title, and a punchy **2-line GTDC/Valyra tactical briefing** while the 3D arena loads asynchronously (`< 2.5s`; skippable on tap once loaded).
5. **In-Game Combat HUD:**
   - **Top-Left (Player) & Top-Right (CPU):** Angled metallic-sci-fi frames inspired by DAMM's iconic circular portrait + stacked bars:
     - Portrait circle (flashes crimson-gold in Rage Mode, shifts red briefly on heavy damage).
     - **HP Bar:** Crisp emerald→amber→crimson fill with delayed white/red damage drain trail.
     - **Energy Bar:** Glowing cyan segmented bar beneath HP (pulses orange if Overheated).
     - **Rage Bar:** Compact crimson-gold bar under Energy (pulses bright flame with `"MAX RAGE!"` tag at `100%`).
   - **Top-Center:** Digital `MM:SS` match timer (pauses during Rage Ultimates), Stage badge, and subtle `||` Pause icon.
   - **Transient Mid-Screen Callouts:** Stylized `5 HITS! BRUTAL!` combo counter, `PERFECT PARRY!`, `GUARD BREAK!`, `BEAM CLASH!`, `⚠ CRYO-TANKS DEPLOYED!`, and compact Destruction Score readout.
6. **Pause & Move List Overlay:** Instant access to **Character-Specific Move List** (visual button icons for combos, directional heavies, beam, and Rage Ultimate!), Touch Button Scale/Opacity slider, Graphics Preset (`High / Medium / Low`), FPS Counter toggle, Audio volume sliders (Master / SFX / Music), Restart Match, and Exit to Map.
7. **Victory / Results Scorecard:** Follows a `3s` Victory Roar camera orbit with animated grade reveal (`S / A / B / C` based on remaining HP, match time, combo peak, and City Destruction %), Milestone Points earned breakdown, newly unlocked Titan/Archive Core celebratory toast, and direct **`NEXT STAGE`** CTA.

### 7.3 Audio & Soundscape Direction (Procedural WebAudio / Synthesized Tokusatsu Pack)
- **Distinct Titan Vocal Signatures:** Each Titan has a uniquely synthesized layered roar/cry (e.g., `Atomic Rex`: raspy bowed-metal harmonic bass roar; `Aureus-07`: iconic multi-tone metallic synth-warble + servo hum paying homage to King Joe; `Pyroclast`: piercing high-pitch shriek; `Tridrako Prime`: cascading triple-chime electric cackle).
- **Weighty Foley & Destruction:** Low-pass sub-bass footstep booms, crunchy multi-layered masonry/glass shatters when skyscrapers collapse, heavy anvil metallic clangs when striking `Aureus-07` or `Aegis-Mech`, turbine rising whine during beam charge, and deep atmospheric crackle during sustained plasma rays.
- **Adaptive Stage Music:** Looping high-energy orchestral-synth tokusatsu battle themes (heroic brass ostinatos + pounding taiko/electronic percussion) with a dynamic **Boss Phase / Low-HP Intensity Layer** that kicks in below `35%` boss HP!

### 7.4 Unlock Progression & Milestone Economy
- **Starting Unlocked:** `4` Starter Titans (`Atomic Rex`, `Aureus-07`, `Carapax`, `Pyroclast`), all Campaign Stages unlock sequentially as cleared, `3` Free-Play arenas (`Caldera Isle`, `Osaka Citadel`, `Tokyo Harborfront`).
- **Milestone Points (MP) Earned Every Match:**
  - Match Victory: `+300 MP` (`x1.25` Normal / `x1.6` Hard)
  - Match Defeat Participation: `+100 MP` (no wasted runs!)
  - S-Rank Bonus: `+200 MP` | City Destruction Bonus: up to `+150 MP`
  - Hidden Archive Core Found: `+250 MP`
- **Dual Unlock Guarantee:** Completing a full 7-Stage Campaign unlocks **all 4 remaining Titans** (`Scytheclaw`, `Aegis-Mech Mk.II`, `Abyssor`, `Tridrako Prime`) AND all 7 Stages for Quick Versus / Destruction Rampage automatically—**OR** players can buy any locked Titan early in the Roster screen with accumulated MP (just like *DAMM Remastered*!).

---

## 8. Data-Driven Implementation Schemas & Build Phasing

### 8.1 Recommended Build Phasing (For Engineering & 3D Pipeline Coordination)
To ensure rock-solid quality and zero scope creep, implementation follows a clean two-tier rollout backed by the **exact same data-driven engine**:
- **Phase 1 — Core Commercial Vertical Slice (6 Titans, 7 Stages):**
  - Core 6 Playable/Boss Titans: `Atomic Rex`, **`Aureus-07` (King Joe Homage)**, `Carapax`, `Pyroclast`, `Aegis-Mech Mk.II`, `Tridrako Prime` (covers all 4 starters + classic Mecha mid-boss + 3-headed Final Boss!).
  - Full 7-Stage Campaign Ladder (with Phase-1 stage-slot reuse only for Stage 4/6 if needed before Phase-2 characters drop in), complete destructible buildings, power-ups, military squads, Beam Clashes, Aureus-07 4-module Separation Ultimate, full HUD & Menus.
- **Phase 2 — Full 8-Titan Roster Expansion:**
  - Drops in `Scytheclaw` (Stage 4 boss) and `Abyssor` (Stage 6 boss) via data config + `.glb` assets with **zero core combat engine rewrites**, completing the 1-Player-vs-7-Unique-Opponents Campaign Ladder, plus Destruction Rampage & Archive Gallery polish.

### 8.2 Standardized Animation & Rig Contract (Synced with `ART_AND_3D_PIPELINE.md` `KAIJU_RIG_V1`)
Every Kaiju `.glb` asset exports a consistent **21-clip PascalCase animation contract** (30 FPS) plus standardized `Socket_*` anchors so combat code drives any character generically:
- **Locomotion:** `Idle`, `Walk`, `Run`, `Jump`, `FlyHover` *(flyers)*
- **Offense:** `LightPunch1`, `LightPunch2`, `LightPunch3`, `HeavyTailSwipe`, `HeavyLunge`, `HeavySweep`, `AirAttack`, `GrabStart`, `GrabHold`, `GrabThrow`
- **Defense & Reactions:** `Block`, `DodgeRoll`, `HitReact`, `Knockdown`, `GetupSweep`
- **Specials & Cinematics:** `RoarIntro`, `BeamCharge`, `BeamFire`, `RageUltimate`, `Victory`, `Defeat` *(core 21+ clips; additive clips optional)*
- *Aureus-07 (King Joe Homage) Special Rig Note:* Exports 4 cleanly articulated detachable ship sub-nodes (`KJ_Unit1` Head-Scout, `KJ_Unit2` Torso-Cruiser, `KJ_Unit3` Twin Arm-Vanguards, `KJ_Unit4` Leg-Carrier — mapped directly to `ART_AND_3D_PIPELINE.md`) so gameplay scripts smoothly drive both **Emergency Hover-Split Recovery** and the orbiting **Quad-Module Separation Barrage** Ultimate!

### 8.3 Reference JSON Data Schemas

#### `config/characters.json` (Excerpt — Showing `atomic_rex` & `aureus_king`)
```json
[
  {
    "id": "atomic_rex",
    "displayName": "ATOMIC REX",
    "displayNameZh": "核能暴龙",
    "unlockCostMp": 0,
    "unlockStage": 0,
    "weightClass": "heavy",
    "heightMeters": 55,
    "maxHp": 1100,
    "walkSpeed": 12.0,
    "dashSpeed": 21.0,
    "canFly": false,
    "energyRegenPerSec": 9.5,
    "resistances": { "blunt": 0.9, "edged": 1.0, "energy": 0.9, "thermal": 0.85, "cryo": 1.15 },
    "beam": {
      "name": "Thermonuclear Ray",
      "colorHex": "#38E4FF",
      "tapProjectileDamage": 55,
      "tapCost": 18,
      "beamDps": 128,
      "beamDrainPerSec": 25
    },
    "rageUltimate": {
      "id": "meltdown_shockwave",
      "name": "Meltdown Shockwave",
      "damage": 240,
      "radiusMeters": 32,
      "damageType": "energy"
    }
  },
  {
    "id": "aureus_king",
    "displayName": "AUREUS-07",
    "displayNameZh": "天金巨神·奥瑞斯",
    "subtitle": "Solar Colossus",
    "unlockCostMp": 0,
    "unlockStage": 0,
    "weightClass": "super_heavy",
    "heightMeters": 58,
    "maxHp": 1250,
    "walkSpeed": 10.0,
    "dashSpeed": 19.0,
    "canFly": false,
    "hasSuperArmorOnHeavy": true,
    "modularDetachNodes": ["KJ_Unit1", "KJ_Unit2", "KJ_Unit3", "KJ_Unit4"],
    "energyRegenPerSec": 8.5,
    "resistances": { "blunt": 0.8, "edged": 0.8, "energy": 0.95, "electric": 1.15, "explosive": 1.15 },
    "beam": {
      "name": "Solar Forehead Destructor",
      "colorHex": "#FFD447",
      "tapProjectileDamage": 66,
      "tapProjectileCount": 3,
      "tapCost": 20,
      "beamDps": 144,
      "beamDrainPerSec": 25
    },
    "rageUltimate": {
      "id": "quad_module_separation_barrage",
      "name": "Quad-Module Separation Barrage",
      "damage": 270,
      "orbitDurationSec": 1.2,
      "recombineSlamRadiusMeters": 26,
      "damageType": "energy"
    }
  }
]
```

#### `config/stages.json` (Excerpt — Stage Schema)
```json
{
  "id": "tokyo_harbor",
  "campaignOrder": 3,
  "displayName": "Tokyo Harborfront",
  "displayNameZh": "东京湾港区",
  "defaultBossId": "aureus_king",
  "fallbackBossId": "atomic_rex",
  "arenaRadiusMeters": 95,
  "defaultTimeOfDay": "day",
  "supportedLightingVariants": ["day", "night"],
  "palette": {
    "skyTop": "#1E66B8",
    "skyHorizon": "#9ED3F5",
    "sunColor": "#FFF4DC",
    "fogDensity": 0.0022
  },
  "landmarks": [
    { "id": "crimson_lattice_tower", "hp": 120, "collapseSegments": 2, "dropType": "rage_core", "hasArchiveCoreOnNormalPlus": true },
    { "id": "bay_overpass", "hp": 80, "collapseSegments": 1, "dropType": "energy_surge" }
  ],
  "throwablePropCount": 10,
  "militaryProfile": {
    "maxActiveUnits": 4,
    "unitTypes": ["m1t_tank", "valkyrie_heli"],
    "spawnStartBossHpRatio": 0.85
  }
}
```
