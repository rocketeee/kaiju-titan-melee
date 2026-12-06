# 3D Art Direction & Automated Production Pipeline Specification

> **Project:** Kaiju Arena Fighting Mobile Remake (inspired by *Godzilla: Destroy All Monsters Melee Remastered*)  
> **Target Platform:** Android Mobile (60 FPS on mid-range Adreno 619 / Mali-G68+ GPUs, landscape fullscreen)  
> **Interchange Standard:** Khronos glTF 2.0 Binary (`.glb`) with embedded PBR textures, skeletal armatures, NLA animations, and gameplay attach sockets  
> **Primary Authoring Stack:** Headless Blender 4.2 LTS Python (`bpy`) procedural sculpting, hard-surface modeling, Cycles PBR baking, rigging, and automated visual QA

---

## 1. Visual Direction & The "Zero-Primitive" Quality Mandate

### 1.1 Aesthetic North Star
Our visual bar matches and modernizes **Pipeworks' *Godzilla: Destroy All Monsters Melee* (2002) and its HD Remaster**, pairing bold, unmistakable giant-monster silhouettes with modern mobile-grade PBR shading, dramatic atmospheric lighting, selective HDR bloom, and tactile city destruction:

- **Monumental Scale Cues:** Every kaiju is read against micro-scaled city details (glowing apartment windows, streetlamps, streetlights, cars, helicopters, dust plumes rising from ankle height) and filmed from slightly low-angled arena cameras that accentuate sheer mass and height.
- **High-Contrast Silhouette & Rim Separation:** Dark charcoal/obsidian reptilian hides and burnished metallic armors are separated from dusk/night skylines via crisp specular edge highlights, Fresnel rim lighting, and high-luminance emissive focal points (dorsal plates, eyes, chest reactors, optical visors).
- **100% Original, Public-GitHub-Safe Assets:** Every mesh, normal map, material, rig, and animation is **100% freshly authored via version-controlled procedural `bpy` Python scripts** in this repository—zero ripped game assets, zero trademarked textures, and zero third-party copyrighted models. Character archetypes deliver faithful homage silhouettes and combat identity while using the IP-safe naming/lore layer defined in `docs/GAME_DESIGN.md`.

### 1.2 Hard Anti-Primitive Visual Quality Gates
No character, landmark, or hero prop may ship as stacked boxes, raw cylinders, or unblended spheres. Every exported `.glb` must pass the following **Visual Inspection Checklist** via automated 4-view headless turntable renders before entering the build:

| Category | Rejected ("Primitive / Prototype") | Required ("Commercial / Studio Grade") |
| :--- | :--- | :--- |
| **Organic Kaiju Anatomy** | Separate sphere head, cylinder torso, box legs intersecting with hard seams | Continuous watertight anatomical hull (Metaball + Voxel Remesh + Subdivision) with muscular thunder-thighs, hunched trapezius, flared nostrils, recessed brow ridges, hinged jaw with inner mouth cavity, and continuous tail taper |
| **Secondary Organic Features** | Flat triangles stuck on back; missing claws/teeth | Multi-row jagged maple-leaf dorsal plates (3 staggered rows scaling organically along spine), individually modeled curved conical fangs/teeth, plantar-flexed talon claws, segmented overlapping belly/tail scutes, glossy eyes with glowing irises |
| **Mecha & King Joe Armor** | Sharp 90° raw cubes and unshaded pipes | Chamfered armor plates (`Bevel` + `WeightedNormal`), recessed panel seams, hydraulic pistons, accordion neck/waist bellows, ball-and-socket pauldrons, illuminated optical visor & chest diode reactor, brushed metallic anisotropy + cavity grime |
| **Surface Shading** | Flat single-color albedo with zero normal detail | High-poly (150k–250k tri) procedural scales/osteoderms/panel-lines baked to `1024×1024` Tangent Normal + AO + Roughness + Metallic + Emissive PBR maps |
| **Destructible Buildings** | Solid monochrome boxes disappearing on hit | Architectural facade depth (recessed mullions, rooftop HVAC/antennas), randomized glowing night-window emissive atlas, 3-state mesh swap (`Intact` → `Damaged` charred rebar shell → `Rubble` mound) + debris collapse VFX |

---

## 2. 3D Character Standards, Scale Conventions & Mobile Budgets

### 2.1 Global Coordinate, Scale & Pivot Contract
To prevent floating-point depth precision issues (shadow acne, z-fighting on distant skylines, and physics solver jitter on Android GPUs), all 3D assets use a **Kaiju-Normalized Metric Scale**:

- **Scale Factor:** **`1.0 World Unit = 10.0 Real-World Meters`**
  - Standard bipedal hero kaiju (55m–60m tall): **`5.5 – 6.0` world units tall**
  - Boss kaiju (70m–85m tall, e.g., Tri-Headed Dragon / Heavy Mecha): **`7.0 – 8.5` world units tall**
  - Mid-rise throwable city building (25m–40m): **`2.5 – 4.0` world units tall**
  - Hero skyscraper (75m–130m): **`7.5 – 13.0` world units tall**
  - Military tank (6m long): **`0.6` world units long**
  - Combat arena playable footprint: **`90 × 90` to `130 × 130` world units** (`900m–1.3km` city district)
  - Recommended camera clip planes: `near = 0.25`, `far = 450.0` (maximizes 24-bit depth buffer precision across mobile WebGL2 and Vulkan/GLES3).
- **Orientation (glTF 2.0 Canonical):**
  - **`+Y` = Up**, **`+Z` = Forward** (character faces `+Z` in glTF; in Blender, model facing **`-Y`** with **`+Z` Up**, and export with `export_yup=True` so glTF automatically maps Blender `-Y` → glTF `+Z`).
  - **`+X` = Character's Left** (glTF right-handed coordinate system).
- **Origin & Pivot:**
  - Root transform `(0, 0, 0)` rests directly between the feet on the ground plane (`Y = 0.0`). Lowest foot vertex sits strictly at `Y = 0.0` in rest pose.
  - All transforms (`Location`, `Rotation`, `Scale`) applied (`scale = (1, 1, 1)`) prior to rigging and export.

### 2.2 Mobile Polycount, Bone, Draw-Call & Memory Budgets
Designed for **locked 60 FPS** on mid-range Android devices (Snapdragon 695 / Adreno 619, Dimensity 1080 / Mali-G68, 4–6 GB RAM) while looking crisp at 1080p/1440p desktop captures:

| Asset Class | LOD0 Target Tris | LOD1 Target Tris | Max Bones | Draw Calls / Materials | Texture Atlas Size | `.glb` File Size Target |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Hero / Boss Bipedal Kaiju** (Atomic Titan, Cyber Titan, Cyborg) | **11,000 – 16,000** | 5,000 – 6,500 | ≤ 46 | **1–2** (Body PBR + optional Eyes/Crystal Emissive) | `1024×1024` (Base, Normal, ORM) + `512×512` (Emissive) | 1.5 – 3.0 MB |
| **King Joe (Pedan Super-Robot)** (4-Unit Separable Mecha) | **12,000 – 17,500** | 5,500 – 7,000 | ≤ 48 | **2** (Brushed Gold/Armor PBR + Visor/Core Emissive) | `1024×1024` (Base, Normal, ORM) + `512×512` (Emissive) | 1.8 – 3.2 MB |
| **Winged / Quadruped Kaiju** (Volcanic Pterosaur, Armored Ankylosaur) | **12,000 – 17,000** | 5,500 – 7,000 | ≤ 52 | **1–2** | `1024×1024` + `512×512` | 1.6 – 3.0 MB |
| **Tri-Headed Final Boss** (3 Necks + Twin Wings + Twin Tails) | **16,000 – 21,000** | 7,500 – 9,500 | ≤ 60 | **2** | `1024×1024` + `512×512` | 2.2 – 3.8 MB |
| **Destructible City Building** (Intact / Damaged / Rubble) | 450–1,200 / 700–1,400 / 250–400 | — | 0 (Static/Rigid) | **1** (Shared City Material Atlas) | `1024×1024` Shared Atlas (8 building styles) | 150 – 400 KB |
| **Hero Stage Landmark** (Tokyo Tower, Osaka Castle, Space Needle, Big Ben, Bridge) | **2,500 – 6,000** | 1,200 – 2,500 | 0 | **1–2** | `1024×1024` | 400 – 900 KB |
| **Military Unit** (Tank, Helicopter, Maser Truck — GPU Instanced) | **200 – 450** | — | 0 (2-part rigid turret/rotor) | **1** (Instanced across all units) | `512×512` Shared Military Atlas | 60 – 120 KB |
| **Full Combat Frame Total** (2 Kaiju + City + Sky + Military + VFX) | **90,000 – 150,000 visible tris** | — | ≤ 110 total active | **≤ 95 draw calls** | **≤ 96 MB active VRAM** | APK < 100 MB |

> **Why ≤ 60 Bones Per Skinned Mesh Matters on Mobile:** Mobile WebGL2 / OpenGL ES 3.0 vertex shaders commonly expose `256`–`1024` vertex uniform vectors (`vec4`). Each bone takes 3–4 `vec4`s (`mat4`). Staying ≤ 48–60 bones guarantees single-pass hardware GPU skinning without forcing draw-call splitting or float-texture bone fallback stalls.

#### Hero Kaiju Triangle Budget Allocation (14,000-Tri Reference)
- **Head, Snout, Brow, Articulated Jaw, Teeth & Eyes:** ~2,500 tris (18%) — focal point of roars, close-ups, and turntables.
- **Dorsal Plates / Wings / Armor Pauldrons:** ~2,800 tris (20%) — primary silhouette signature.
- **Torso, Muscular Neck, Ribcage, Chest & Belly Scutes:** ~3,100 tris (22%) — broad silhouette and smooth spine bending.
- **Shoulders, Arms, Articulated Hands & Claws:** ~2,200 tris (16%) — focal point of melee combos and building grabs.
- **Thunder-Thighs, Knees, Shins, Feet & Talons:** ~2,000 tris (14%) — grounded weight and low-angle camera silhouette.
- **Segmented Tapered Tail (6 Articulated Sections):** ~1,400 tris (10%) — smooth sinusoidal whipping deformation.

---

### 2.3 PBR Material & Texture Packing Standard
All models strictly adhere to the **glTF 2.0 `KHR_materials_pbrMetallicRoughness`** workflow so they render identically across Three.js/WebGL2, Godot 4, Blender EEVEE/Cycles, and external glTF viewers:

| Texture Slot | Color Space | Channel Layout | Resolution (Hero / Env) | Purpose & Runtime Control |
| :--- | :---: | :--- | :---: | :--- |
| **`BaseColor`** | `sRGB` | `RGB` (+ optional `A` cutout for lattice towers) | `1024×1024` / `512×512` | Albedo with subtle baked macro-cavity shading (never pure `#000000`; darkest charcoal ≥ `#1A1D22` so shadows keep form). |
| **`Normal`** | `Linear` | `RGB` Tangent-Space (`+Y` OpenGL Green) | `1024×1024` / `512×512` | Captures 200k-tri sculpted reptilian scales, muscle striations, mechanical seams, rivets, and concrete fractures. |
| **`ORM` (Packed)** | `Linear` | **`R` = AO**, **`G` = Roughness**, **`B` = Metallic** | `1024×1024` / `512×512` | Single texture sampler feeding glTF `occlusionTexture` (`R`) and `metallicRoughnessTexture` (`G`/`B`). Saves 2 texture fetches per fragment! |
| **`Emissive`** | `sRGB` | `RGB` Self-Illumination Mask | `512×512` or `1024×1024` | Dorsal plate glowing veins, fiery/amber eyes, mouth throat plasma, King Joe chest diode matrix & visor, night city windows. Multiplied at runtime by `emissiveIntensity` (`0.25` idle → `4.5+` charge/Rage → triggers HDR Bloom). |

#### Material Archetype Calibration Values (Physical Plausibility)
| Surface Archetype | BaseColor Hex Range | Metallic (`B`) | Roughness (`G`) | Emissive Role |
| :--- | :--- | :---: | :---: | :--- |
| **Reptilian Charcoal Armored Hide** | `#1F242B` – `#3B424D` (lighter `#525860` on osteoderm ridges) | `0.00` | `0.62 – 0.84` (0.48 wet rain stages) | None (except dorsal seam bleed) |
| **Crystalline / Maple Dorsal Plates** | `#3D4C5C` base → `#9AB8CC` translucent jagged tips | `0.05` | `0.32 – 0.50` | Electric Cyan `#18D4FF` / Nuclear Violet `#B038FF` ramp |
| **Keratin Claws, Fangs & Bone** | `#C8BFA8` tip → `#5A5043` root | `0.00` | `0.38 – 0.58` | None |
| **King Joe Brushed Pedan Gold Alloy** | `#D4AF4E` – `#E8C86A` (dark `#6A5220` recessed seams) | `0.90 – 0.96` | `0.20 – 0.36` (scuffed edges `0.15`) | Warm Amber `#FF981A` / Crimson `#FF2A2A` / Cyan `#22E5FF` chest diodes & visor |
| **King Joe Dark Titanium Joints/Bellows** | `#383D47` – `#555C69` | `0.85` | `0.35 – 0.50` | Subtle vent glow |
| **Mecha-Titan Steel / Gunmetal Hull** | `#7E8794` – `#B8C0CC` | `0.88 – 0.95` | `0.24 – 0.42` | Eye optics `#FFCC00` / Chest Absolute-Zero cannon `#38B6FF` |
| **City Concrete & Skyscraper Glass** | Concrete `#6E7278`, Glass `#1D2C3F` | Concrete `0.0` / Glass `0.15` | Concrete `0.85` / Glass `0.08` | Randomized warm/cool office windows (`#FFD580`, `#B6E2FF`, `#FF8552`) |

#### Delivery Packaging & Compression
- **Primary Asset Format:** Self-contained `.glb` with embedded **WebP** (lossy quality 88 for BaseColor/Emissive; lossless/quality 95 for Normal/ORM to prevent tangent artifacts) or PNG fallback.
- **Optional Post-Export Optimization (`gltf-transform`):** Deduplicate accessors, prune unused nodes, quantize mesh attributes (`KHR_mesh_quantization` where engine supports it), and verify strict glTF 2.0 compliance via Khronos `gltf-validator`.

---

## 3. Standardized Skeletal Rig & Shared Animation Contract

To allow gameplay combat logic, hitbox attachment, grab/throw alignment, and AI behavior trees to operate identically across every character on the roster, all playable and boss kaiju conform to **`KAIJU_RIG_V1`**.

### 3.1 Master Bone Hierarchy (`KAIJU_RIG_V1`)

```text
Root (0, 0, 0 — Ground Reference, Never Rotated in Locomotion)
 └── Hips (Center of Mass; Height ~2.2–2.6u)
      ├── Spine_01
      │    └── Spine_02
      │         └── Chest
      │              ├── Neck_01
      │              │    └── Neck_02
      │              │         └── Head
      │              │              ├── Jaw                (Articulated roar & beam opening)
      │              │              ├── Socket_BeamOrigin  (Empty node inside mouth / visor)
      │              │              └── [KJ_Unit1_Head]    (King Joe separable saucer unit)
      │              ├── Shoulder_L -> UpperArm_L -> Forearm_L -> Hand_L -> FingerCurl_L
      │              ├── Shoulder_R -> UpperArm_R -> Forearm_R -> Hand_R -> FingerCurl_R
      │              ├── Socket_GrabAnchor                   (Midpoint in front of chest for lifted buildings)
      │              ├── Socket_HitCenter                    (Lock-on camera & reticle target)
      │              ├── Socket_DorsalGlow                   (Charge lightning VFX anchor)
      │              └── [KJ_Unit2_Chest]                    (King Joe separable chest fighter)
      ├── Thigh_L -> Shin_L -> Foot_L -> Toe_L (+ Socket_Foot_L)
      ├── Thigh_R -> Shin_R -> Foot_R -> Toe_R (+ Socket_Foot_R)
      ├── Tail_01 -> Tail_02 -> Tail_03 -> Tail_04 -> Tail_05 -> Tail_06 (+ Socket_TailTip)
      └── [KJ_Unit3_Waist] / [KJ_Unit4_Legs]                 (King Joe lower separable flight units)
```

- **Core Bipedal / Mecha Bone Count:** **38 deform bones + 6 socket nodes = 44 total nodes.**
- **Archetype Extensions (Additive Only — Core Bone Names Never Change):**
  - **King Joe (4-Unit Separation Architecture):** The mesh armor shells are cleanly partitioned into 4 hard-surface logical groups weighted to rigid unit carrier bones (`KJ_Unit1_Head`, `KJ_Unit2_Chest`, `KJ_Unit3_Waist`, `KJ_Unit4_Legs`), each parented to its corresponding core combat bone (`Head`, `Chest`, `Hips`, `Root`) during standard melee. During `RageUltimate` ("Pedan 4-Ship Separation Barrage"), the 4 carrier bones cleanly detach along curved orbital flight splines around the target, fire converged Pedanium laser beams from each ship's emitter socket, and slam-snap back into unified combat form with metallic spark flashes!
  - **Winged Kaiju (Volcanic Pterosaur / Tri-Headed Boss):** Adds `Wing_L_01..03`, `WingTip_L`, `Wing_R_01..03`, `WingTip_R` (+8 bones) parented to `Chest`.
  - **Tri-Headed Boss (Hydra / Ghidorah-Class):** Adds `Neck_L_01..03 -> Head_L -> Jaw_L` and `Neck_R_01..03 -> Head_R -> Jaw_R` (+10 bones) parented to `Chest`, plus `Tail_R_01..04` (+4 bones) for twin whip tails. Total = **58 deform bones** (safely within mobile 60-bone cap).
  - **Quadruped / Armored Carapace (Ankylosaur-Class):** Uses identical core bone names with a crouched spine rest-pose (`Spine_01/02` pitched horizontal) and an armored `Carapace_Back` rigid bone so `Run` / `HeavyTailSwipe` / `RollCharge` reuse the exact same combat state bindings.

### 3.2 Mandatory Gameplay Sockets (Named Empty Nodes in `.glb`)
Every character `.glb` MUST export these exact named nodes so runtime gameplay code needs zero hardcoded coordinate offsets:

| Socket Name | Parent Bone | Runtime Purpose |
| :--- | :--- | :--- |
| `Socket_BeamOrigin` | `Head` (or `Chest` for Chest-Cannon Mecha) | World transform & forward vector for Atomic Breath / Pedanium Beam / Gravity Beams. |
| `Socket_GrabAnchor` | `Chest` | World attach point when lifting and carrying throwable skyscrapers, boulders, or grappled foes. |
| `Socket_HitCenter` | `Spine_02` | Dynamic lock-on camera framing midpoint, beam target lock, and damage number anchor. |
| `Socket_Foot_L` / `Socket_Foot_R` | `Foot_L` / `Foot_R` | Ground stomp dust plumes, footstep sound triggers, and cracked-asphalt decal placement. |
| `Socket_TailTip` | `Tail_06` | Active melee capsule sweep & glowing energy arc trail during `HeavyTailSwipe`. |
| `Socket_Hand_L` / `Socket_Hand_R` | `Hand_L` / `Hand_R` | Punch/claw swipe trail emitters and active melee strike spheres. |
| `Socket_DorsalGlow` | `Spine_02` | Dorsal electrical arc & Rage Aura particle emitter center. |

### 3.3 Canonical Shared Animation Set (21 Clips @ 30 FPS)
All animations are authored **in-place** (no drifting horizontal root translation) while gameplay physics drives horizontal impulse velocity synchronously with combat frame windows. This avoids root-motion desync on mobile frame-rate drops while preserving punchy lunge momentum.

| # | Clip Name | Frames (30fps) | Duration | Loop | Key Combat / Visual Beats |
| :-: | :--- | :---: | :---: | :---: | :--- |
| 1 | `Idle` | 60 | 2.00s | Yes | Deep rhythmic chest expansion, counter-balancing tail sine wave, subtle claw flex, vigilant head scan. |
| 2 | `Walk` | 36 | 1.20s | Yes | Heavy kaiju stomp (foot contacts on f9 & f27 trigger camera micro-shake + dust), hip drop, opposite tail counterbalance. |
| 3 | `Run` | 24 | 0.80s | Yes | Forward-leaning predatory charge (or jet-thruster hover lean for King Joe / Mecha). |
| 4 | `LightPunch1` | 18 | 0.60s | No | Right claw slash / jab. Active hit frames: **f6–f10**; combo cancel window: **f11–f16**. |
| 5 | `LightPunch2` | 20 | 0.67s | No | Left sweeping hook / backhand. Active: **f7–f11**; cancel: **f12–f18**. |
| 6 | `LightPunch3` | 24 | 0.80s | No | Double-handed overhead slam / shoulder ram knockback finisher. Active: **f10–f15**. |
| 7 | `HeavyTailSwipe` | 30 | 1.00s | No | Full 360° hip-driven tail whip (for King Joe: heavy spinning double-pauldron lariat). Windup f1–f10, Active **f11–f18**, recovery f19–f30. |
| 8 | `Jump` | 26 | 0.87s | No | Anticipation crouch (f1–f6), upward launch (f7–f13), airborne hang (f14–f20), heavy knees-bent landing (f21–f26). |
| 9 | `AirKick` | 22 | 0.73s | No | Mid-air flying dropkick / seismic diving stomp. Active **f7–f15**. |
| 10 | `GrabStart` | 16 | 0.53s | No | Dual-arm forward lunge / crouch-and-uproot animation for buildings or enemy grapple. Grab check **f6–f11**. |
| 11 | `GrabHold` | 30 | 1.00s | Yes | Straining overhead hoist loop holding a skyscraper, boulder, or struggling opponent (`Socket_GrabAnchor` elevated). |
| 12 | `Throw` | 24 | 0.80s | No | Explosive forward heave / wrestling suplex release. Release projectile frame: **f10**. |
| 13 | `Block` | 20 | 0.67s | Yes | Crossed forearms braced low, head tucked (King Joe locks golden armor plates forward with glowing shield rim). |
| 14 | `HitReact` | 14 | 0.47s | No | Sharp torso recoil, jaw snapped open, arms thrown wide. |
| 15 | `Knockdown` | 42 | 1.40s | No | Heavy airborne stagger (f1–f14), seismic back-slam impact at **f15** (dust ring + screen shake), dazed push-up recovery (f26–f42). |
| 16 | `Roar` | 48 | 1.60s | No | Iconic kaiju intimidation roar: chest thrust out, head thrown skyward, jaw 60° wide, dorsal plates flaring brightly. |
| 17 | `BeamCharge` | 24 | 0.80s | No | Stance plants wide, tail anchors down, head pulls back as `u_chargeProgress` sweeps dorsal glow `0.0 → 1.0` from tail to neck. |
| 18 | `BeamFire` | 36 | 1.20s | Yes | Continuous beam recoil loop: jaw locked wide / King Joe visor glowing blinding gold, subtle high-frequency thrust tremble. |
| 19 | `RageUltimate` | 60 | 2.00s | No | Character-unique signature cinematic super: Nuclear Pulse shockwave (Atomic Titan), **4-Ship Separation & Recombination Barrage (King Joe)**, Absolute Zero Blast (Cyber Titan), Sky Lightning Storm (Hydra). |
| 20 | `Victory` | 60 | 2.00s | No | Triumphant stomp, weapon/claw raise, and skyward victory roar (plays on slow-orbit camera win screen). |
| 21 | `Defeat` | 54 | 1.80s | No | Staggering knee drop, dramatic forward/side collapse (holds final pose), emissive glow fades to `0.0` with rising smoke. |

#### Runtime Blending Rules
- **Locomotion transitions (`Idle ↔ Walk ↔ Run`):** Smooth `0.14s` linear/cubic crossfade.
- **Combat strike entry (`Any → LightPunch / Heavy / Block / HitReact`):** Crisp `0.05s` snap blend for responsive arcade fighting feel.
- **Additive Hit Flinch:** Light chip hits while blocking or armored (e.g., King Joe Heavy Armor Stance) trigger an additive torso twitch (`0.15s`) without interrupting the current action.

---

## 4. Blender `bpy` Commercial-Grade Automated Modeling & Baking Pipeline

Every character, building, and landmark is built by deterministic, headless Blender 4.2 LTS Python scripts inside `tools/blender_pipeline/`. This guarantees **repeatable builds**, **zero primitive placeholders**, and **automatic PBR texture baking**.

### 4.1 Organic Kaiju Pipeline (`bpy` Multi-Stage Sculpt-to-Game Workflow)
Used for Atomic Titan (Godzilla-class), Armored Ankylosaur, Volcanic Pterosaur, Tri-Headed Hydra, and organic portions of Cyborg kaiju:

```mermaid
flowchart LR
    A["Stage 1: Metaball Muscle Hull + Voxel Remesh"] --> B["Stage 2: BMesh Sculpt + Dorsal Plates + Jaw/Teeth/Claws"]
    B --> C["Stage 3: High-Poly Subsurf + Voronoi/Musgrave Scale Displacement (200k tris)"]
    C --> D["Stage 4: Weighted Retopo/Decimate to LOD0 (14k tris) + Smart UV"]
    D --> E["Stage 5: Cycles High-to-Low PBR Bake (Normal, BaseColor, ORM, Emissive)"]
    E --> F["Stage 6: KAIJU_RIG_V1 Armature + Auto-Weights + NLA Animations -> .glb"]
    F --> G["Stage 7: Headless 4-View Visual QA Contact Sheet"]
```

#### Concrete `bpy` Techniques That Eliminate "Primitive Look"
1. **Stage 1 — Continuous Anatomical Volume (Metaball Fusion + Voxel Remesh):**
   - Never attach raw cylinders for limbs. Construct anatomical muscle mass using `bpy.data.metaballs` (`resolution = 0.08`, negative metaballs to carve eye sockets, rib hollows, and mouth cavity!). Place overlapping capsule/ellipsoid elements along anatomical splines: massive sloped thighs, broad ribcage, tapered waist, muscular neck, sloped snout with flared brow ridge, hunched shoulders, and a sweeping 6-segment tail.
   - Convert Metaball to Mesh → apply **Voxel Remesh** (`voxel_size = 0.04`, `adaptivity = 0.0`, `use_smooth_shade = True`) + **Corrective Smooth** (`iterations = 8`, `factor = 0.5`). Result: a single, organic, seamless sculpted musculature mesh!
2. **Stage 2 — Crisp Secondary Anatomical Features (Procedural `bmesh` + Modifiers):**
   - **Articulated Jaw & Mouth Cavity:** Carve inner mouth cavity via Boolean Difference (rounded throat wedge), split lower jaw cleanly along the hinge line (`Jaw` pivot), and populate curved upper/lower dental arcades with 24–32 individually tapered, slightly curved ivory fangs (`bmesh.ops.create_cone` bent along radial normals, varied in size with enlarged canines).
   - **Maple-Leaf Jagged Dorsal Plates (3 Staggered Rows):** Never use flat triangles. Generate a parameterized 3-to-5-lobe jagged spine profile extruded with beveled crystalline flanks, sharp central ridge (`edge crease = 0.85`), and sculpted root base embedded into the spine. Place 12–16 hero central plates plus 2 flanking rows scaled by a Gaussian curve along the spine spline (largest over mid-back, tapering toward skull and tail tip), assigning each vertex a normalized `spine_u` UV/attribute (`0.0` tail → `1.0` neck) to drive sequential charge-up glow!
   - **Belly Scutes & Articulated Claws:** Overlapping segmented chevron armor plates along chest/abdomen/underside of tail; curved Bezier-tapered claws seated in scaly toe/finger sockets; recessed glossy eyes with emissive slit-pupil shaders.
3. **Stage 3 — High-Poly Micro-Detail Sculpt (200k+ Tris for Baking):**
   - Duplicate the fused mesh as `Kaiju_HighPoly`, add `SUBSURF` (`levels=3`) + 3 layered `DISPLACE` modifiers:
     - *Layer A (Skin Folds & Muscle Creases):* Procedural `DISTORTED_NOISE` masked via vertex group to neck folds, armpits, and hip creases.
     - *Layer B (Reptilian Hexagonal / Craggy Scales):* Procedural `VORONOI` (`distance_metric='DISTANCE_SQUARED'` / `F2-F1` scale plates) scaled smaller on snout/hands (`scale=0.06`) and broader rugged armor plates on thighs/shoulders (`scale=0.14`).
     - *Layer C (Charcoal Hide Micro-Grain):* High-frequency `CLOUDS` / `MUSGRAVE` displacement (`strength=0.015`) for tactile stone-like hide roughness.
4. **Stage 4 — Silhouette-Preserving Game Mesh (12k–16k Tris) & Smart UV:**
   - Generate `Kaiju_LowPoly` via `bpy.ops.object.quadriflow_remesh(target_faces=7500, preserve_sharp=True, use_preserve_boundary=True)` (or weighted `DECIMATE` using vertex-group protection: Head/Jaw/Claws/Dorsal = `1.0`, Torso/Legs = `0.65`, Tail Underbelly = `0.45`).
   - Run `bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.008, area_weight=0.6)` followed by UV island repacking. Reserve a dedicated high-texel UV island region for the Face/Eyes and Dorsal Plates.
5. **Stage 5 — Procedural Cavity/Pointiness Shader + Cycles High-to-Low Baking:**
   - On `Kaiju_HighPoly`, construct a rich Cycles node tree combining:
     - `ShaderNodeAmbientOcclusion` (distance `0.35`, 16 samples) → darkens charcoal creases between every single scale and dorsal root!
     - `ShaderNodeNewGeometry` (`Pointiness`) → brightens weathered osteoderm ridges and dorsal crystal edges with dusty ash/mineral highlights!
     - Procedural `ShaderNodeTexNoise` color variation (subtle olive-slate / volcanic charcoal mottling so skin never looks monochrome).
   - Bake onto `Kaiju_LowPoly` (`Cycles`, `use_selected_to_active=True`, `cage_extrusion=0.09`, `margin=16`, `samples=32` with CPU/GPU auto-detect):
     - `NORMAL` (Tangent Space) → `normal.png` (`1024×1024`)
     - `DIFFUSE` (`use_pass_direct=False`, `use_pass_indirect=False`, `use_pass_color=True`) → `basecolor.png` (`1024×1024`)
     - `AO`, `ROUGHNESS`, and `METALLIC` (baked cleanly via temporary Emission link in Cycles) → packed via `numpy` into a single **`orm.png`** (`R=AO, G=Roughness, B=Metallic`).
     - `EMIT` → `emissive.png` (`512×512` or `1024×1024`).

```python
# Reference snippet: Blender 4.2 Cycles High-to-Low Normal + ORM Bake Pattern
def bake_pbr_maps(high_obj, low_obj, out_dir, tex_size=1024):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'  # Auto-upgrade to OPTIX/CUDA/HIP if available
    scene.cycles.samples = 32
    scene.cycles.use_adaptive_sampling = True
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.cage_extrusion = 0.09
    scene.render.bake.margin = 16

    bpy.ops.object.select_all(action='DESELECT')
    high_obj.select_set(True)
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj

    # 1) Tangent Normal Map (Non-Color)
    norm_img = create_bake_target(low_obj, "bake_normal", tex_size, colorspace='Non-Color')
    bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT')
    norm_img.filepath_raw = f"{out_dir}/normal.png"
    norm_img.save()

    # 2) BaseColor (Albedo only, no lighting baked in)
    albedo_img = create_bake_target(low_obj, "bake_basecolor", tex_size, colorspace='sRGB')
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'})
    albedo_img.filepath_raw = f"{out_dir}/basecolor.png"
    albedo_img.save()

    # 3) AO + Roughness + Metallic -> Packed ORM PNG via numpy
    # (Metallic routed briefly to Emit shader node since Cycles has no direct METALLIC bake type)
```

---

### 4.2 Hard-Surface Mecha & King Joe (`金古桥`) `bpy` Pipeline
Mechanical fighters (**King Joe / Golden Pedan Automaton** and **Cyber-Titan / Mechagodzilla-Class**) require crisp industrial hard-surface engineering—never blobby organic remeshing:

#### King Joe Iconic Silhouette & Multi-Part Construction Blueprint
1. **`Unit_1_HeadSaucer` (`KJ_Unit1_Head`):**
   - Domed hemispherical cranium with recessed horizontal **glowing optical visor band** (warm golden-amber LED segments).
   - Sweeping **curved twin-horn / horseshoe forehead sensor crest** (extruded profile beveled at 45° with metallic gold specular rim) + rotating radar crown antenna.
   - Stacked **ribbed accordion neck bellows** (5 dark titanium beveled torus rings) connecting cleanly into the upper collar.
2. **`Unit_2_ChestFighter` (`KJ_Unit2_Chest`):**
   - Iconic **wide, barrel-domed golden torso armor** sculpted from a chamfered lathe/revolved profile with recessed vertical rib channels.
   - **Recessed Chest Reactor / Multicolor Diode Matrix:** Beveled armored frame housing a 3×3 / radial cluster of emissive glass lenses (amber, crimson, electric cyan) pulsing sequentially during energy charge and Pedanium attacks!
   - **Oversized Cylindrical/Tapered Shoulder Pauldrons** mounted on visible dark-titanium ball-and-socket gimbal joints.
   - **Articulated Piston Forearms & Heavy Manipulators:** Segmented golden vambraces, exposed twin silver hydraulic rods bridging elbow joints, rotating wrist collars, and thick articulated mechanical pincer/gauntlet fists.
   - **Twin Thruster Backpack:** Angled metallic exhaust shrouds with blue-orange heat-bluing and glowing plasma nozzle cores.
3. **`Unit_3_WaistTank` (`KJ_Unit3_Waist`):**
   - Accordion metallic waist bellows + armored pelvic skirt plates with recessed bolt sockets and hip-mounted stabilizer pods.
4. **`Unit_4_LegCarrier` (`KJ_Unit4_Legs`):**
   - Heavy articulated cylindrical thighs, reinforced armored knee guards with dark gunmetal hinge pins, flared tapered lower-leg greaves, and wide weighted stabilizer feet with glowing thruster vents underneath for hover-dashes.

#### Hard-Surface `bpy` Modifiers & Material Polish
- **Universal Chamfer Rule:** Apply `BEVEL` (`width=0.015`, `segments=3`, `limit_method='ANGLE'`, `angle_limit=math.radians(32)`, `harden_normals=True`) + `WEIGHTED_NORMAL` (`keep_sharp=True`) to every armor panel. Caught edge speculars instantly make a 14k-tri robot look like a Hollywood miniature!
- **Panel Lines & Vent Cutouts:** Use `BOOLEAN` (`solver='EXACT'`) with beveled cutter strips for crisp seam grooves, thruster louvers, and recessed fasteners.
- **Brushed Pedan Gold PBR Shader:** Combine stretched anisotropic `ShaderNodeTexNoise` (scaled `[1.0, 25.0, 1.0]` along UV U/V) into Roughness (`0.18–0.36`) and Bump (`strength=0.04`) + `AmbientOcclusion` cavity oil-darkening in crevices + subtle `Pointiness` edge brightening (`#F7DF91`) along beveled armor corners.
- **Rigid Weighting Guarantee:** Unlike organic skin, mechanical armor plates are assigned **100% rigid (`1.0`) vertex weights** to their exact driving bone (`UpperArm_L`, `Forearm_L`, `Chest`, `KJ_Unit1_Head`, etc.) via Python vertex-group assignment—guaranteeing zero rubbery bending on metal panels!

---

### 4.3 Automated Rigging, Animation Baking & glTF Export (`rig_builder.py` & `anim_builder.py`)
1. **Parametric Armature Fitting:** Each character spec JSON (`assets_src/specs/<char_id>.json`) stores exact anatomical landmark points (`hips_y`, `chest_y`, `shoulder_x`, `elbow_x`, `jaw_pivot`, `tail_points[]`, `foot_x`). `rig_builder.py` constructs `KAIJU_RIG_V1` precisely fitted to those landmarks and creates all 9 `Socket_*` empty nodes parented to their respective bones.
2. **Binding & Weight Cleanup:**
   - Organic meshes: `bpy.ops.object.parent_set(type='ARMATURE_AUTO')` followed by a Python post-pass that clamps bone influences to **max 4 weights per vertex** (`bpy.ops.object.vertex_group_limit_total(limit=4)`), normalizes weights, and pins teeth/claws/dorsal plates rigidly to their parent bone (`Head`/`Jaw`/`Hand`/`Spine`) so claws and fins never distort!
   - Mechanical meshes: Direct per-part rigid bone assignment (`1.0` weight).
3. **Procedural Keyframe Animation Synthesis (`anim_builder.py`):**
   - Authoring 21 distinct, weighty combat clips in Python using parametric pose keyframes with **anticipation frames, ease-in/out Bezier handles, hip weight shift, spine counter-twist, and sinusoidal tail phase lag** (`tail_rot[i] = amp * sin(phase - i * 0.55)`).
   - Character personality multipliers (`weight_scale`, `stride_width`, `arm_reach`, `is_mech_hover`, `has_wings`, `has_king_joe_split`) automatically adapt shared clips so Atomic Titan stomps heavily, Volcanic Pterosaur banks with flapping wings, and King Joe moves with deliberate hydraulic authority and detaches into 4 flying units during `RageUltimate`.
   - Every clip is baked at 30 FPS and pushed as a named NLA Track (`Idle`, `Walk`, ..., `Defeat`).
4. **Canonical glTF 2.0 Export Settings:**
```python
bpy.ops.export_scene.gltf(
    filepath=out_glb_path,
    export_format='GLB',
    use_selection=False,
    export_yup=True,
    export_apply=False,            # Keep armature modifiers live!
    export_texcoords=True,
    export_normals=True,
    export_tangents=True,          # Critical for crisp mobile tangent normal maps
    export_materials='EXPORT',
    export_image_format='WEBP',    # Compact APK footprint (fallback 'AUTO'/PNG if needed)
    export_image_quality=90,
    export_skins=True,
    export_all_influences=False,   # Enforce max 4 bone influences per vertex
    export_animations=True,
    export_animation_mode='NLA_TRACKS',
    export_bake_animation=True,
    export_frame_step=1,
    export_optimize_animation_size=True,
    export_lights=False,
    export_cameras=False,
)
```

---

### 4.4 Automated Visual QA Gate (4-View Turntable Contact Sheet)
Immediately after generating any `.glb`, `tools/blender_pipeline/qa_render.py` re-imports the actual exported `.glb` into a clean studio lighting scene (3-point lighting: warm key light, cool rim light, dark studio cyclorama floor with subtle shadow catcher) and renders a `1600×900` **4-Panel QA Sheet**:
- **Top-Left:** 3/4 Hero View (PBR shaded + Emissive Bloom preview)
- **Top-Right:** Front Symmetry & Head/Jaw Close-Up
- **Bottom-Left:** Side Silhouette Profile (verifying hunched posture, dorsal fin curve, jaw depth, tail balance)
- **Bottom-Right:** Back 3/4 View + Wireframe Overlay + Automated Telemetry Banner (`Tris`, `Bones`, `Draw Calls`, `Textures`, `Height`, `Clips Count`, `Sockets OK/FAIL`).

No model is accepted into `public/assets/models/` until an agent visually inspects its QA sheet via `read_file` and confirms it passes the Zero-Primitive Quality Bar.

---

### 4.5 Local Tooling Setup & Hybrid Fallback Strategy (Windows)
1. **Recommended Primary Path — Clean Portable Blender 4.2 LTS (Zero Admin / Zero UAC):**
   - Download official Windows portable ZIP (`blender-4.2.x-windows-x64.zip` from `https://download.blender.org/release/Blender4.2/`).
   - Extract to `C:\Users\rocke\.gemini\antigravity\tools\blender-4.2\` (outside the Git repo so zero binaries pollute GitHub).
   - Invoke headlessly from scripts/npm/PowerShell:
     ```powershell
     & "C:\Users\rocke\.gemini\antigravity\tools\blender-4.2\blender.exe" --background --factory-startup --python tools/blender_pipeline/build_all.py -- --target kaiju_atomic
     ```
   - Bundled Python inside Blender includes `numpy`; install `Pillow` only if needed (`blender/4.2/python/bin/python.exe -m pip install pillow`), or pack `ORM` PNGs directly via Blender's native `bpy.data.images.new(..., alpha=False)` + `img.pixels.foreach_set(flat_rgba)` (zero external pip dependencies!).
2. **Post-Processing & Validation CLI (Node.js):**
   - `@gltf-transform/cli` (`npx @gltf-transform/cli inspect model.glb`) for automated geometry/texture audit, deduplication, and optional Draco/WebP optimization.
3. **Fallback / Hybrid Workflow (If Offline or Blender Unavailable):**
   - If network access blocks downloading portable Blender, fall back to a **Pure-Python High-Resolution SDF + Marching Cubes + `trimesh` + `pygltflib` + `Pillow` Generator** (`tools/fallback_sdf_pipeline/`):
     - Evaluates smooth union (`smin`) Signed Distance Fields for organic muscle silhouettes + sharp boolean SDFs for King Joe armor plates → extracts dense mesh via `skimage.measure.marching_cubes` → Taubin-smooths + quadric-decimates (`fast-simplification` / `open3d`) → projects spherical/triplanar procedural Voronoi scale bump maps & cavity AO directly into `1024×1024` normal/albedo/ORM textures → writes standard skinned `.glb` with `KAIJU_RIG_V1` bone hierarchy & keyframe channels via `pygltflib`.
   - **Decision Rule:** Always install and use **Portable Blender 4.2 LTS** whenever internet download succeeds, because Cycles Selected-to-Active baking, `Bevel`+`WeightedNormal` hard-surface shading, and Blender's official Khronos glTF 2.0 exporter yield substantially higher visual fidelity and faster iteration.

---

## 5. Destructible City Environment, Landmarks & Military Pipeline

### 5.1 3-State Modular Destructible Building System
To recreate DAMM's exhilarating city-leveling sandbox at 60 FPS on mobile, buildings share a unified **3-State Architecture** backed by shared `1024×1024` City Material Atlases (minimizing draw calls across 40–80 buildings per arena):

| Building State | Geometry Characteristics | Collision / Gameplay Role | Transition VFX |
| :--- | :--- | :--- | :--- |
| **State 0: `Intact`** | Clean architectural hull with extruded cornices, recessed window bands, rooftop HVAC units, water towers, helipads, and spire antennas (`450–1,200 tris`). Randomized UV tile offset picks unique lit/unlit window patterns per tower! | Solid AABB blocker; mid-size buildings (`2.5–4.5u` tall) flagged `isThrowable = true` can be uprooted via `GrabStart`. | Impact cracks + glass-shatter spark burst on first hit. |
| **State 1: `Damaged` (< 50% HP)** | Jagged diagonal structural fractures, missing corner chunks, exposed concrete floor slabs & rebar spikes, charred blast-scorch vertex darkening (`700–1,400 tris`). | Still standing & throwable; continuously emits dark smoke & sporadic electrical arc sparks from `Socket_DamageSmoke`. | Loud structural groan, falling masonry chunks, brief camera micro-shake. |
| **State 2: `Collapse` → `Rubble`** | On 0 HP: `Damaged` mesh performs a `0.85s` violent tilt-and-sink collapse into the ground while spawning 14–22 GPU-instanced tumbling debris slabs + expanding dust shockwave ring. Swaps cleanly to a walkable low charred `Rubble` mound (`250–400 tris`) with glowing ember cracks. | Non-blocking rubble mound; **chance to drop Health / Energy / Rage power-up orb** (faithful to DAMM!). | Full billowing dust cloud, orange fire flash, seismic ground shake, rubble audio boom. |

#### Procedural Building Archetypes (`tools/blender_pipeline/build_city_kit.py`)
1. **Glass Curtain-Wall Skyscraper** (setback penthouse, helipad, vertical neon accent strip)
2. **Concrete Brutalist Office Tower** (deep sun-shade fins, rooftop billboard frame)
3. **Neon Commercial High-Rise** (glowing kanji-inspired/geometric abstract signage billboards — zero real trademarks!)
4. **Mid-Rise Apartment Block** *(Throwable)* (balcony ledges, rooftop water tank, AC units)
5. **Industrial Fuel Silo / Power Substation** *(Throwable — Explosive AoE bonus damage on throw!)*
6. **Japanese Machiya / Low-Rise District Block** (sloped tiled roofs, glowing shopfronts — gives epic micro-scale contrast around kaiju ankles!)
7. **Elevated Highway / Viaduct Segment** (destructible bridge deck spans with glowing streetlights)
8. **Natural Basalt Boulder / Crystal Spire** *(Throwable on Monster Island / Orbital stages)*

### 5.2 Iconic Stage Landmarks & Atmosphere Presets
Each Campaign arena features 1–2 bespoke **Hero Landmarks** (`2,500–6,000 tris`, with custom `Intact`/`Damaged`/`Rubble` states) and a tailored **Procedural Sky Dome + 3-Light + Height-Fog Preset**:

| Arena Stage | Hero Destructible Landmarks | Time / Weather & Sky Palette | Key / Fill / Rim Lighting & Shader Accent |
| :--- | :--- | :--- | :--- |
| **1. Tokyo Bay (Neon Dusk / Midnight)** | Red-and-White Lattice Communications Tower (Tokyo Tower homage), Bay Suspension Bridge, Container Cranes | Deep Indigo-Violet Night Sky + Horizon City Glow Haze | Cool moon key `#7FA8FF`, warm neon bounce `#FF6B4A`, crisp cyan rim `#3CE8FF`; wet asphalt reflections + vibrant lit skyscraper windows. |
| **2. Osaka Castle District (Blazing Sunset)** | 5-Tiered Feudal Golden-Trimmed Castle Keep (Osaka Castle homage), Stone Moat Walls, Pagoda Gate | Dramatic Fiery Amber-Crimson Sunset Clouds | Low warm golden-orange sun `#FF9A44` casting epic long kaiju shadows across castle grounds, cool purple shadow fill `#3B2D5C`, golden rim. |
| **3. Seattle Waterfront (Electric Rainstorm)** | Futuristic Tripod Observation Tower (Space Needle homage), Pier Sheds, Monorail Viaduct | Stormy Slate Overcast + Periodic Lightning Flashes | Desaturated steel-blue light `#8AA5BD`, glossy rain-slick specular streets (`roughness * 0.45`), falling rain streak particles, lightning flash rim boost. |
| **4. San Francisco Strait (Golden Fog)** | Twin Art-Deco Vermilion Suspension Towers & Cables, Pyramid Skyscraper, Bay Ferry Pier | Coastal Daylight + Volumetric Golden-White Harbor Fog | Crisp warm daylight `#FFF0D4`, turquoise bay water shader, exponential horizon fog separating towering bridge silhouettes. |
| **5. London Parliament (Foggy Night)** | Neo-Gothic Clock Tower (Big Ben homage) & Parliament Wing, Twin-Tower Drawbridge, Illuminated Observation Wheel | Misty Midnight Blue + Amber Streetlamp Glow | Cool moonlight `#8CB4E8` + warm amber clock-face glow `#FFCE6B`, dense low-altitude Thames river mist. |
| **6. Monster Caldera (Volcanic Ash)** | Obsidian Sea Stacks, Ancient Basalt Monoliths, Research Domes, Glowing Lava Fissures | Smokey Ember-Red Volcanic Sky + Floating Ash Sparks | Fiery magma under-lighting `#FF4818` reflecting onto kaiju undersides, smoky sky key `#D97855`, high-contrast rim. |
| **7. Alien Mothership Deck (Final Boss Arena)** | Glowing Geometric Energy Pylons, Anti-Gravity Shield Generators, Force-Field Perimeter Ring | Deep Space Nebula + Curving Illuminated Earth Horizon Below | Stark sci-fi cyan/magenta dual rim lights (`#20E3FF` & `#D040FF`), reflective hex-grid metallic arena deck with animated energy circuits. |

### 5.3 Streets, Water Shader & Military Interference Fleet
- **Modular Ground & Street Grid:** Single merged static arena ground mesh using a `1024×1024` seamless PBR street/asphalt tile + lane markings + crosswalks + sidewalk curbs, accented with GPU-instanced streetlamps (emissive pools), traffic lights, trees, and parked cars (crushed into flat wrecks with sparks when stepped on!).
- **Mobile Stylized Water Shader:** Custom lightweight GLSL/Node shader (`~35 ALU instructions`) using dual scrolling normal maps, Fresnel sky-color blend, animated shoreline foam mask (`smoothstep` on depth/distance to seawall), and expanding circular ripple rings spawned when kaiju wade or slam into coastal bays.
- **Military Interference Units (GPU-Instanced PBR):**
  - **Main Battle Tank (`260 tris`):** Chassis + rotating turret child; fires glowing tracer shells with tiny muzzle flashes & smoke puffs.
  - **Attack Helicopter (`320 tris`):** Hull + spinning rotor blur disc; circles at kaiju chest height firing micro-missile smoke trails (can be swatted out of the sky for bonus Rage energy!).
  - **Maser / Plasma Cannon Truck (`380 tris`):** Armored half-track + parabolic dish emitter firing crackling blue electric bolts that momentarily stun/spark against kaiju armor.

---

## 6. High-Impact Combat Shader & Particle VFX Pipeline

Visual impact is what turns a mobile 3D fighter into a jaw-dropping showcase. All effects are engineered to run cleanly inside mobile fragment fill-rate budgets.

### 6.1 Mobile Post-Processing Pipeline (ACES + Selective Bloom)
- **HDR Linear Rendering** → **ACES Filmic Tone Mapping** (prevents high-intensity plasma beams from washing out into flat pastel blobs; preserves hot white cores ringed by saturated neon cyan/gold haloes).
- **Selective Half-Res Bloom Pass:**
  - Luminance threshold **`1.05`** (standard diffuse world surfaces stay `≤ 1.0`, so ONLY glowing dorsal plates, Atomic Breath, Pedanium Beams, night windows, hit sparks, and explosions bloom!).
  - Downsampled 3-to-4-mip Kawase/Dual-Filter blur (`strength = 0.70`, `radius = 0.45`) — takes `< 1.2ms` on Adreno 619 / Mali-G68 while delivering console-grade glow.
  - Optional dynamic **Hit-Vignette & Radial Chromatic Impulse** (`0.14s`) on Rage Ultimate triggers and KO finishing blows.

### 6.2 Volumetric Signature Beam Shader System (Zero Flat Cylinders!)
Every energy beam (Atomic Breath, Pedanium Beam, Gravity Lightning, Cyber Absolute-Zero Beam) uses a **4-Layer Composite VFX Rig** anchored to `Socket_BeamOrigin` and raycasted dynamically against opponent hitboxes and buildings:

1. **Layer 1 — Incandescent Core Beam:** Tapered cylinder mesh with high-luminance HDR core (`color * 4.5`, pure white-cyan `#E8FFFF` for Atomic Breath; blinding white-gold `#FFF6CC` for King Joe's Pedanium Beam) plus high-frequency vertex sine jitter for crackling raw power.
2. **Layer 2 — Volumetric Plasma Sheath Shader:** Concentric wider cylinder using additive custom fragment shader:
   - Dual-layer UV scrolling procedural FBM/Voronoi plasma noise (`u_time * 3.8`).
   - View-dependent **Fresnel Edge Softening** (`pow(abs(dot(vNormal, vViewDir)), 1.6)`) so beam edges look like volumetric roaring plasma instead of hard geometric tube edges!
   - Beam-head expansion flare at `Socket_BeamOrigin` (muzzle starburst cone + point light illuminating the kaiju's teeth and chest!).
3. **Layer 3 — Helical Energy Ribbon / Lightning Arcs:** 2–3 twisting ribbon strips spiraling around the beam axis with rapid UV scroll + electric arc noise (King Joe's Pedanium Beam uses crisp pulsing concentric compression rings moving down the laser axis!).
4. **Layer 4 — Impact Fireball, Ground Scorch & Sparks:** At the dynamic raycast hit point, spawn a churning HDR impact plasma sphere (`Additive` swirling noise shader), a glowing molten scorch decal on the street/building, directional molten spark particles, and an expanding dust/heat-shockwave ring.

```glsl
// Reference Fragment Core: Volumetric Mobile Beam Sheath (WebGL2 / Godot Spatial compatible)
// vUv.x = circumference, vUv.y = 0.0 (mouth) -> 1.0 (impact point)
float scroll1 = fbm(vec2(vUv.x * 4.0, vUv.y * 6.0 - u_time * 4.2));
float scroll2 = fbm(vec2(vUv.x * 7.0 - u_time * 1.5, vUv.y * 10.0 - u_time * 6.5));
float plasma  = smoothstep(0.20, 0.85, scroll1 * 0.6 + scroll2 * 0.4);
float fresnel = pow(clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0), 1.5);
float tipFade = smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
vec3  hdrCol  = mix(u_outerColor, u_coreColor, pow(plasma * fresnel, 1.8)) * u_intensity;
gl_FragColor  = vec4(hdrCol, plasma * fresnel * tipFade);
```

### 6.3 Sequential Dorsal Fin Charge-Up & Hit-Feedback Shaders
- **Dorsal Wave Ignition:** A single scalar uniform `u_chargeProgress` (`0.0 → 1.0`) drives a glowing sweep across the kaiju's dorsal plates using a packed UV mask / spine-height ramp:
  - `glowMask = emissiveTex.rgb * smoothstep(u_chargeProgress + 0.15, u_chargeProgress - 0.05, spineCoord) * u_emissiveBoost`
  - As `BeamCharge` plays over `0.8s`, plates ignite sequentially from tail tip to neck with flickering lightning arcs and intensifying bloom (`emissiveIntensity: 0.3 → 5.0`), telegraphing the incoming beam unmistakably!
- **Combat Impact Juice:**
  - **Hit Flash (`u_hitFlash`):** `80ms` bright warm-white Fresnel rim overlay on struck kaiju.
  - **Hitstop:** `3–6 frame` animation & physics freeze on heavy blows, tail whips, building smashes, and KOs.
  - **Radial Hit Sparks & Shockwaves:** Pooled billboard radial starburst + flying directional ember streaks + animated ground impact ring decal.
  - **Building Collapse Plume:** Alpha-eroded scrolling billboard smoke puffs (warm fire-lit underside transitioning to billowing charcoal concrete dust) + pooled tumbling rubble chunks + persistent drifting ash embers.
  - **Rage Mode Aura:** Rising additive heat/lightning cylinder aura wrapping the enraged kaiju, intensified eye/dorsal HDR emission, and subtle crimson-gold screen edge pulse.

---

## 7. Public GitHub Screenshot & Marketing Showcase Spec

The public GitHub README must look like an authentic, flagship indie/commercial 3D Android release. **All screenshots MUST be real-engine gameplay renders** (zero mockups, zero unlit wireframe placeholders).

### 7.1 Capture Technical Standards
- **Resolution:** `1920 × 1080` (16:9 landscape), crisp antialiasing (`MSAA 4x` or `2×` supersampled capture), ACES Filmic + Selective Bloom enabled.
- **Format:** Optimized `.png` (or high-quality `.webp` with `.png` hero banner) stored under `docs/screenshots/`, kept under `1.5 MB` each for instant GitHub README loading.
- **Optional Animated Highlight:** One `800×450` (24–30 FPS, ~4–5s loop, `< 4 MB`) WebP/GIF showing a live melee combo → Atomic Breath blast → skyscraper collapse!

### 7.2 Mandatory 6-Shot Showcase Matrix

| File Path | Scene & Framing | Camera Lens & Composition | Visual Hero Elements Required |
| :--- | :--- | :--- | :--- |
| `docs/screenshots/01_hero_title_clash.png` | **Hero Banner — Tokyo Bay Midnight Showdown** | Low-angle heroic wide lens (`28mm` eq., camera at `Y=1.2u` looking up at `+14°`) from street level between towering skyscrapers. | Atomic Titan (dorsal spines glowing electric cyan) roaring face-to-face against gleaming brushed-gold **King Joe**; glowing Red-White Tokyo Tower framed between them; wet street reflections, glowing night windows, atmospheric blue-violet mist. |
| `docs/screenshots/02_atomic_breath_beam.png` | **Signature Beam Clash — Osaka Sunset** | Dynamic 3/4 side-action lens (`35mm`, slight Dutch tilt `5°`) spanning across the arena. | Full volumetric cyan-white **Atomic Breath** with spiral plasma sheath & HDR bloom slicing across golden-orange sunset sky toward an armored kaiju; Osaka Castle burning in background; ground scorch & impact explosion fireball. |
| `docs/screenshots/03_king_joe_pedanium_special.png` | **King Joe Spotlight — Pedanium Beam / 4-Unit Barrage** | Dramatic close-mid heroic 3/4 angle (`42mm`) highlighting metallic PBR surface craftsmanship. | King Joe's beveled golden armor catching crisp sunset/neon speculars, glowing chest diode matrix & visor firing a dazzling golden Pedanium Beam (or mid-flight 4-Unit Separation Barrage orbiting a stunned enemy with laser convergence). |
| `docs/screenshots/04_building_throw_destruction.png` | **Destructible City Mayhem — San Francisco / Seattle** | Mid-high diagonal arena combat camera (`32mm`) capturing maximum environmental destruction. | Kaiju hoisting an uprooted cracked skyscraper overhead mid-throw while a second skyscraper collapses behind in billowing dust clouds, flying concrete debris, orange fire plumes, and military tanks/helicopters firing tracers below. |
| `docs/screenshots/05_character_select_turntable.png` | **3D Character Select & Roster Turntable** | Clean studio-hangar turntable (`50mm` flattering portrait lens, subtle depth vignette). | High-detail 3D kaiju rotating on an illuminated industrial/seismic turntable with crisp 3-point rim lighting, displaying full anatomical detail (teeth, dorsal fins, scales/metal), stat bars, move previews, and sleek roster cards (including King Joe). |
| `docs/screenshots/06_mobile_hud_combat.png` | **Authentic Mobile Android Gameplay View** | Standard live dynamic lock-on combat camera (`38mm`, framing both fighters cleanly like DAMM). | Full in-game mobile HUD overlay visible: floating left virtual thumbstick, ergonomic right arcade attack cluster (Light/Heavy/Grab/Block/Jump/Beam/Glowing Rage Ultimate), Health/Energy/Rage gauges, combo counter (`5 HIT COMBO!`), live melee hit-sparks & shockwave ring. |

### 7.3 Deterministic Showcase Capture Harness (`?showcase=<shot_id>`)
To guarantee reproducible, pixel-perfect README screenshots on any build machine (and automated verification after visual updates), the game runtime MUST include a lightweight **Showcase Staging Mode** (invoked via URL parameter `?showcase=01_hero_title_clash` in headless Chromium/Playwright for web/Capacitor builds, or `--showcase=01_hero_title_clash` CLI flag in native Godot/Android builds):
- Disables random AI drift and loads deterministic pose keyframes, exact camera transforms (`pos`, `lookAt`, `fov`, `roll`), pre-warmed particle states (beam active, building mid-collapse at `t=0.45s`, hit sparks peaking), and toggled HUD visibility (HUD hidden on shots `01–04`, visible on `05–06`).
- Waits 3 rendered frames for shadows, reflections, and bloom buffers to settle, then signals `window.__SHOWCASE_READY__ = true` (or writes the PNG directly to `docs/screenshots/`) so a single script (`scripts/capture_screenshots.mjs` or `scripts/capture_screenshots.py`) regenerates the entire README gallery in under 30 seconds.

---

## 8. Repository Asset Layout & Automated Pipeline Verification

### 8.1 Recommended Asset & Tooling Directory Structure
```text
kaiju-damm-mobile/
├── tools/
│   └── blender_pipeline/
│       ├── common/
│       │   ├── mesh_ops.py          # Metaball fusion, Voxel Remesh, Bevel/WeightedNormal, Dorsal spline builder
│       │   ├── shader_bake.py       # Procedural Reptilian/Gold-Mecha shaders + Cycles High-to-Low ORM/Normal bake
│       │   ├── rig_builder.py       # KAIJU_RIG_V1 parametric armature + rigid/smooth weight cleanup + sockets
│       │   ├── anim_builder.py      # 21 canonical combat/locomotion NLA clip synthesizer (+ King Joe 4-unit split)
│       │   ├── glb_export.py        # Canonical glTF 2.0 WebP/PNG export + manifest writer
│       │   └── qa_render.py         # Headless 4-view EEVEE/Cycles visual inspection contact sheet renderer
│       ├── characters/
│       │   ├── build_kaiju_atomic.py    # Atomic Titan (Godzilla-class hero)
│       │   ├── build_mech_king_joe.py   # King Joe (Golden Pedan 4-Unit Super-Robot)
│       │   ├── build_kaiju_ankylo.py    # Armored Ankylosaur
│       │   ├── build_kaiju_pteran.py    # Volcanic Pterosaur
│       │   ├── build_kaiju_hydra.py     # Tri-Headed Golden Dragon (Final Boss)
│       │   ├── build_mech_cyber.py      # Cybernetic Titan (Mecha-Kaiju)
│       │   └── build_kaiju_scythe.py    # Scythe-Arm Alien Cyborg (Bonus)
│       ├── environments/
│       │   ├── build_city_kit.py        # 8 modular 3-state destructible buildings + city PBR atlas
│       │   ├── build_landmarks.py       # Tokyo Tower, Osaka Castle, Space Needle, Bridge, Big Ben, Caldera, Mothership
│       │   └── build_military.py        # Instanced Tank, Helicopter, Maser Truck
│       ├── build_all.py                 # Master CLI orchestrator (--target, --skip-existing, --qa-only)
│       └── validate_assets.py           # Automated glTF budget, bone, clip & socket gatekeeper
├── assets_src/
│   ├── specs/                       # Per-character/stage JSON proportion & palette specs
│   └── qa_renders/                  # Gitignored (or selective) 4-view QA contact sheets for agent inspection
├── public/assets/                   # (Or Godot res://assets/) Runtime-ready exported artifacts
│   ├── asset_manifest.json          # Auto-generated registry of models, bounds, budgets, clip metadata
│   ├── models/
│   │   ├── characters/<char_id>.glb
│   │   ├── buildings/<bldg_id>_{intact,damaged,rubble}.glb
│   │   ├── landmarks/<landmark_id>_{intact,damaged,rubble}.glb
│   │   └── military/<unit_id>.glb
│   └── textures/
│       ├── vfx/                     # Beam FBM noise, radial hit spark, smoke flipbook, scorch/crack decals
│       └── env/                     # Seamless wet street tile, water normal, sky dome LUTs
└── docs/
    ├── ART_AND_3D_PIPELINE.md       # This document
    └── screenshots/                 # 6 mandatory 1920x1080 real-engine GitHub README screenshots
```

### 8.2 Automated Asset Validation Contract (`validate_assets.py`)
Every build must pass `validate_assets.py` (inspecting `.glb` binary JSON chunks without needing Blender open) before merging or packaging the Android APK:

1. **Geometry Budget Gate:** Reject any hero kaiju `< 6,000 tris` (too primitive/blocky!) or `> 22,000 tris` (exceeds mobile GPU budget). Reject any building intact mesh `> 1,600 tris` or landmark `> 6,500 tris`.
2. **Rig & Skinning Gate:** Verify every character `.glb` has `≤ 60` joints, `MAX 4` weights per vertex (`JOINTS_0` / `WEIGHTS_0` only, no `JOINTS_1`), and contains all mandatory core bones (`Root`, `Hips`, `Spine_01`, `Spine_02`, `Chest`, `Head`, `Jaw`, `Hand_L/R`, `Foot_L/R`, `Tail_01..06`).
3. **Socket Gate:** Verify all 9 `Socket_*` empty nodes exist with valid finite transforms.
4. **Animation Completeness Gate:** Verify all 21 canonical animation clip names exist with non-zero keyframe duration (`≥ 0.4s`).
5. **PBR Texture Gate:** Verify `BaseColor`, `Normal`, `ORM` (Occlusion + MetallicRoughness), and `Emissive` textures are embedded, power-of-two (`512` or `1024`), and total `.glb` file size stays `≤ 4.0 MB` per hero character.
6. **Orientation & Grounding Gate:** Verify rest-pose bounding box bottom `min.y` is within `[-0.05, +0.05]` and height falls within `[4.8, 9.0]` world units (50m–90m scale).
