import type {
  DamageType,
  LightingVariant,
  StageConfig,
  TitanConfig,
  TitanId,
} from '../types/game';

export type UiLang = 'en' | 'zh';

/**
 * Clean-room bespoke vector emblems for all 8 original Titans.
 * Zero external image dependencies — crisp at any DPI from 390p mobile to 4K desktop.
 */
export function renderTitanEmblemSvg(titan: TitanConfig, className = 'titan-emblem-svg'): string {
  const accent = titan.accentColorHex;
  const emissive = titan.emissiveColorHex;
  const uid = `emblem_${titan.id}`;

  const silhouettes: Record<TitanId, string> = {
    atomic_rex: `
      <!-- Triple jagged crystalline dorsal spines + armored saurian profile -->
      <path d="M22 76 L26 56 L17 50 L28 42 L20 33 L34 29 L31 18 L44 24 L53 14 L57 25 L68 23 L77 32 L82 40 L70 44 L78 51 L65 55 L58 62 L62 76 Z"
        fill="url(#${uid}_body)" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Glowing sapphire dorsal plates -->
      <path d="M24 54 L15 47 L28 41 M27 40 L18 31 L33 28 M34 26 L30 14 L43 22"
        fill="none" stroke="${emissive}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- Fierce nuclear eye & jaw glow -->
      <polygon points="56,33 67,31 63,37" fill="${emissive}"/>
      <path d="M62 45 L77 41 M60 49 L73 48" stroke="${emissive}" stroke-width="2" stroke-linecap="round"/>
    `,
    aureus_07: `
      <!-- Extraterrestrial solar automaton: twin vertical crown antennae + 4-pod chest visor -->
      <path d="M36 12 L42 28 L34 28 L30 14 Z M64 12 L58 28 L66 28 L70 14 Z"
        fill="${accent}" stroke="#FFF4C4" stroke-width="1.4"/>
      <!-- Rounded armored helmet & broad modular shoulders -->
      <path d="M33 28 Q50 20 67 28 L69 44 L84 49 L81 74 L68 74 L66 64 L34 64 L32 74 L19 74 L16 49 L31 44 Z"
        fill="url(#${uid}_body)" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Amber optical brow visor -->
      <rect x="36" y="33" width="28" height="6" rx="2.5" fill="${emissive}" stroke="#FFF8D6" stroke-width="1"/>
      <!-- Four interlocking cyan-gold reactor chest pods -->
      <rect x="35" y="48" width="12" height="6" rx="1.5" fill="#42F0FF"/>
      <rect x="53" y="48" width="12" height="6" rx="1.5" fill="#42F0FF"/>
      <rect x="35" y="56" width="12" height="5" rx="1.5" fill="${accent}"/>
      <rect x="53" y="56" width="12" height="5" rx="1.5" fill="${accent}"/>
      <!-- Modular waist seam indicator -->
      <line x1="25" y1="68" x2="75" y2="68" stroke="${accent}" stroke-width="1.6" stroke-dasharray="6 3"/>
    `,
    carapax: `
      <!-- Spiked armored ankylosaur carapace + nasal horn -->
      <path d="M16 66 L22 46 L14 40 L29 36 L26 24 L42 30 L48 18 L57 30 L72 24 L69 36 L85 42 L76 52 L82 66 Z"
        fill="url(#${uid}_body)" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Nasal horn & armored brow -->
      <polygon points="71,44 88,36 78,51" fill="${emissive}"/>
      <!-- Fierce orange eye -->
      <polygon points="56,44 67,43 62,49" fill="${emissive}"/>
      <!-- Carapace ridge lines -->
      <path d="M26 56 Q50 42 74 56" fill="none" stroke="${accent}" stroke-width="2"/>
    `,
    pyroclast: `
      <!-- Volcanic supersonic pterosaur: triple crest & sweeping magma wings -->
      <path d="M8 32 L34 40 L44 26 L36 14 L50 22 L62 12 L58 28 L92 32 L72 52 L60 48 L50 76 L40 48 L28 52 Z"
        fill="url(#${uid}_body)" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Glowing magma wing veins -->
      <path d="M18 36 L40 44 M82 36 L60 44 M46 34 L50 58 L54 34"
        fill="none" stroke="${emissive}" stroke-width="2.4" stroke-linecap="round"/>
      <polygon points="46,34 54,34 50,42" fill="#FFF2B2"/>
    `,
    aegis_mech: `
      <!-- Angular cybernetic dragon chassis + twin optic lasers + chest Cryo iris -->
      <path d="M24 76 L20 48 L30 34 L24 20 L40 24 L50 15 L60 24 L76 20 L70 34 L80 48 L76 76 Z"
        fill="url(#${uid}_body)" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Angular optic visor slits -->
      <polygon points="34,34 46,37 36,41" fill="#FF3B5C"/>
      <polygon points="66,34 54,37 64,41" fill="#FF3B5C"/>
      <!-- Circular chest Cryo-Plasma Iris -->
      <circle cx="50" cy="57" r="10" fill="#0B1E38" stroke="${emissive}" stroke-width="2.6"/>
      <circle cx="50" cy="57" r="4.5" fill="#BFF4FF"/>
      <!-- Shoulder missile pod pips -->
      <rect x="22" y="45" width="7" height="9" rx="1" fill="${accent}"/>
      <rect x="71" y="45" width="7" height="9" rx="1" fill="${accent}"/>
    `,
    scytheclaw: `
      <!-- Emerald cyborg blade hunter: cyclops ruby visor + twin curved scythe blades -->
      <path d="M12 22 Q28 24 34 48 L24 74 L14 60 Q22 44 12 22 Z" fill="${accent}" opacity="0.9"/>
      <path d="M88 22 Q72 24 66 48 L76 74 L86 60 Q78 44 88 22 Z" fill="${accent}" opacity="0.9"/>
      <path d="M36 22 L50 14 L64 22 L66 74 L34 74 Z"
        fill="url(#${uid}_body)" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Wrap-around crimson cyclops visor -->
      <path d="M36 33 Q50 28 64 33 L62 40 Q50 37 38 40 Z" fill="${emissive}"/>
      <!-- Rotary torso buzzsaw -->
      <circle cx="50" cy="58" r="8.5" fill="none" stroke="#FFD447" stroke-width="2.5" stroke-dasharray="4 3"/>
      <circle cx="50" cy="58" r="3" fill="${emissive}"/>
    `,
    abyssor: `
      <!-- Colossal chitin demon: curved forehead energy horn + jagged wings -->
      <path d="M10 26 L32 38 L42 28 L50 10 L58 28 L68 38 L90 26 L78 58 L64 56 L58 76 L42 76 L36 56 L22 58 Z"
        fill="url(#${uid}_body)" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Blazing magenta energy horn -->
      <polygon points="50,10 44,32 56,32" fill="${emissive}"/>
      <!-- Sternum core & demon eyes -->
      <polygon points="39,40 47,43 41,46" fill="#FFD447"/>
      <polygon points="61,40 53,43 59,46" fill="#FFD447"/>
      <polygon points="50,51 43,62 50,70 57,62" fill="${emissive}" opacity="0.95"/>
    `,
    tridrako_prime: `
      <!-- Three-headed cyber-storm dragon + sweeping golden fan wings -->
      <path d="M8 28 L26 42 L20 22 L30 16 L36 32 L45 24 L50 12 L55 24 L64 32 L70 16 L80 22 L74 42 L92 28 L76 66 L58 60 L50 76 L42 60 L24 66 Z"
        fill="url(#${uid}_body)" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Cybernetic cerulean central neck & chest core -->
      <polygon points="45,24 50,12 55,24 54,48 46,48" fill="#42E8FF" opacity="0.88"/>
      <circle cx="50" cy="52" r="7" fill="#0B1E38" stroke="${emissive}" stroke-width="2.4"/>
      <circle cx="50" cy="52" r="3" fill="#FFF8CC"/>
      <!-- Three pairs of glowing eyes -->
      <circle cx="27" cy="24" r="2.2" fill="#FFF8CC"/>
      <circle cx="50" cy="22" r="2.5" fill="#FF3555"/>
      <circle cx="73" cy="24" r="2.2" fill="#FFF8CC"/>
    `,
  };

  return `<svg class="${className}" viewBox="0 0 100 90" aria-hidden="true">
    <defs>
      <radialGradient id="${uid}_bg" cx="50%" cy="45%" r="55%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="#060B18" stop-opacity="0.92"/>
      </radialGradient>
      <linearGradient id="${uid}_body" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#22324F"/>
        <stop offset="100%" stop-color="#0B1221"/>
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="96" height="86" rx="10" fill="url(#${uid}_bg)"/>
    <path d="M8 14 L20 6 M80 6 L92 14 M8 76 L20 84 M80 84 L92 76" stroke="${accent}" stroke-width="1.4" opacity="0.55"/>
    ${silhouettes[titan.id]}
  </svg>`;
}

export function formatTitanTitle(titan: TitanConfig, lang: UiLang): { primary: string; sub: string } {
  if (lang === 'zh') {
    return { primary: titan.displayNameZh, sub: titan.displayName };
  }
  return { primary: titan.displayName, sub: titan.displayNameZh };
}

export function formatStageTitle(stage: StageConfig, lang: UiLang): { primary: string; sub: string } {
  if (lang === 'zh') {
    return { primary: stage.displayNameZh, sub: stage.displayName };
  }
  return { primary: stage.displayName, sub: stage.displayNameZh };
}

export function formatWeightClass(weight: TitanConfig['weightClass'], lang: UiLang): string {
  const map: Record<TitanConfig['weightClass'], { en: string; zh: string }> = {
    light: { en: 'LIGHT AERIAL', zh: '轻型空战' },
    medium: { en: 'MEDIUM ASSAULT', zh: '中型突袭' },
    heavy: { en: 'HEAVY BRAWLER', zh: '重型格斗' },
    super_heavy: { en: 'SUPER-HEAVY', zh: '超重型装甲' },
    colossal: { en: 'COLOSSAL BOSS', zh: '灭世级霸主' },
  };
  return map[weight][lang];
}

export function formatFaction(faction: TitanConfig['faction'], lang: UiLang): string {
  const map: Record<TitanConfig['faction'], { en: string; zh: string }> = {
    earth: { en: 'EARTH TITAN', zh: '地球泰坦' },
    extraterrestrial: { en: 'SOLAR AUTOMATON', zh: '星外超合金机神' },
    gtdc: { en: 'GTDC MECHA', zh: '全球防卫军机甲' },
    xylar: { en: 'XYLAR VANGUARD', zh: '赛拉星域先锋' },
  };
  return map[faction][lang];
}

export function formatLightingLabel(variant: LightingVariant, lang: UiLang): string {
  const map: Record<LightingVariant, { en: string; zh: string }> = {
    day: { en: 'DAYLIGHT', zh: '晴朗白昼' },
    sunset: { en: 'SUNSET', zh: '绯红黄昏' },
    night: { en: 'MIDNIGHT', zh: '霓虹深夜' },
    rain: { en: 'STORM RAIN', zh: '暴雨雷电' },
    fog: { en: 'COASTAL FOG', zh: '金门迷雾' },
    volcanic: { en: 'VOLCANIC', zh: '熔岩黎明' },
    space: { en: 'DEEP SPACE', zh: '深空轨道' },
  };
  return map[variant][lang];
}

export function formatDamageType(type: DamageType, lang: UiLang): string {
  const map: Record<DamageType, { en: string; zh: string }> = {
    blunt: { en: 'BLUNT', zh: '钝击' },
    edged: { en: 'EDGED', zh: '斩击' },
    energy: { en: 'ENERGY', zh: '能量' },
  };
  return map[type][lang];
}

export function formatHazardLabel(hazard: StageConfig['hazard']['type'], lang: UiLang): string {
  const map: Record<StageConfig['hazard']['type'], { en: string; zh: string }> = {
    none: { en: 'URBAN DEBRIS', zh: '密集都市建筑' },
    magma_vent: { en: 'MAGMA VENTS', zh: '熔岩喷口' },
    shallow_moat: { en: 'CASTLE MOAT', zh: '浅水护城河' },
    lightning_storm: { en: 'LIGHTNING STORM', zh: '雷暴天候' },
    orbital_strike: { en: 'ORBITAL STRIKES', zh: '轨道雷击炮' },
  };
  return map[hazard][lang];
}

export function resolveCampaignBoss(
  stage: StageConfig,
  playerTitanId: TitanId
): TitanId {
  if (stage.defaultBossId === playerTitanId) {
    return stage.fallbackBossId;
  }
  return stage.defaultBossId;
}

export interface ResistanceChip {
  key: string;
  label: string;
  multiplier: number;
  kind: 'very-res' | 'res' | 'vuln';
  deltaText: string;
}

export function extractResistanceChips(titan: TitanConfig, lang: UiLang): ResistanceChip[] {
  const labels: Record<string, { en: string; zh: string }> = {
    blunt: { en: 'BLUNT', zh: '钝击' },
    edged: { en: 'EDGED', zh: '斩击' },
    energy: { en: 'ENERGY', zh: '能量' },
    nuclear: { en: 'NUCLEAR', zh: '核能' },
    thermal: { en: 'THERMAL', zh: '热能' },
    cryo: { en: 'CRYO', zh: '急冻' },
    electric: { en: 'ELECTRIC', zh: '雷电' },
    explosive: { en: 'EXPLOSIVE', zh: '爆破' },
  };

  const chips: ResistanceChip[] = [];
  for (const [key, val] of Object.entries(titan.resistances)) {
    if (typeof val !== 'number' || Math.abs(val - 1.0) < 0.01) continue;
    const pct = Math.round((val - 1.0) * 100);
    const kind: ResistanceChip['kind'] =
      val <= 0.82 ? 'very-res' : val < 1.0 ? 'res' : 'vuln';
    chips.push({
      key,
      label: labels[key]?.[lang] ?? key.toUpperCase(),
      multiplier: val,
      kind,
      deltaText: `${pct > 0 ? '+' : ''}${pct}%`,
    });
  }
  chips.sort((a, b) => a.multiplier - b.multiplier);
  return chips;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
