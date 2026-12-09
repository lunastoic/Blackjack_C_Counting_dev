/**
 * Luna Luxe palette — deep burgundy, near-black, warm gold, cream.
 * All screen code must use these tokens; no raw hex values in components.
 */
export const colors = {
  // Backgrounds
  background: '#120607', // near-black with a red undertone
  backgroundElevated: '#1C0A0D',
  surface: '#2A1013', // deep burgundy surface
  surfaceRaised: '#3D171C',
  feltGreen: '#1F4633', // muted felt green for table areas

  // Brand
  burgundy: '#5C1A22',
  burgundyDeep: '#3D0F14',
  gold: '#D4AF37',
  goldBright: '#F0C75E',
  goldDim: '#8C7325',

  // Text
  textPrimary: '#FAF3E3', // cream
  textSecondary: '#CBB88F',
  textMuted: '#8F8067',
  textOnGold: '#241505',

  // Training aids (Hi-Lo)
  trainingPlus: '#3DBB6E', // +1 green
  trainingMinus: '#E0524D', // −1 red
  trainingNeutral: '#9AA0A6', // 0 gray
  strategyHint: '#F5D547', // strategy yellow glow

  // Answer meter rail (training): empty end → full end
  meterLow: '#FF3F3F',
  meterMid: '#FF9A1F',
  meterHigh: '#FFD23F',
  meterFull: '#3BE477',

  // Status
  success: '#3DBB6E',
  warning: '#E8A33D',
  error: '#E0524D',

  // Chips / bet accents
  chipShadow: '#00000066',

  // Overlays & borders
  overlay: '#000000B3', // 70% black scrim
  overlayLight: '#00000066',
  borderSubtle: '#4A2A22',
  borderGold: '#D4AF3766',

  // Locked / disabled
  disabled: '#5A4F44',
  lockedTint: '#00000080',

  // Modern (arcade) look — intro panels and bevelled buttons
  arcadeFelt: '#1C5238',
  arcadeFeltDeep: '#0E3423',
  arcadeFeltEdge: '#2A6A4A',
  arcadePlaque: '#5A1F2A',
  arcadePlaqueEdge: '#7A2E3B',
  arcadeInk: '#2B1D05', // the dark outline and bottom edge of every bevel
  arcadeCream: '#F3ECD9',
  arcadeMint: '#6FD693',
  arcadeMuted: '#A8B8AC',
  arcadeInfoFill: '#0000006B', // 42% black — the description box
  arcadeInfoEdge: '#FFFFFF14',
  arcadeTileFill: '#00000052',
  // Button faces and the deeper band under each — today's action colours
  arcadeGold: '#F2C445',
  arcadeGoldDeep: '#C9971F',
  arcadeGreen: '#3E9A4E',
  arcadeGreenDeep: '#24672F',
  arcadeRed: '#C9342E',
  arcadeRedDeep: '#8A1F1B',
  arcadeOrange: '#E6862A',
  arcadeOrangeDeep: '#B05E14',
  arcadeBlue: '#3576C9',
  arcadeBlueDeep: '#214F8C',
  arcadeNeutral: '#4A3F3A',
  arcadeNeutralDeep: '#2C2421',
  arcadeInkOnLight: '#1E1607',
  // Table chrome — the HUD marquee, count strip, toggles and the map card
  arcadePlaqueDeep: '#3B1219', // the deeper band under a burgundy bevel
  arcadeStripFace: '#00000080', // 50% black — Luna Luxe's count and streak strips
  arcadeStripDeep: '#00000066',
  // The other casinos' strips: the felt's hue, saturated, still at 50% so the nap shows
  arcadeStripIo: '#8A3A1280',
  arcadeStripEuropa: '#1F4F8A80',
  arcadeStripGanymede: '#5A3A8A80',
  arcadeStripTitan: '#1E6E4A80',
  arcadeStripKepler: '#8A6A1480',
  // The level brief and tutorial panels are the strip grown into a slab: the same
  // 50% face at the top, deepening to 65% at the foot, with a faint white edge inside
  arcadeSlabDeep: '#000000A6',
  arcadeSlabDeepIo: '#8A3A12A6',
  arcadeSlabDeepEuropa: '#1F4F8AA6',
  arcadeSlabDeepGanymede: '#5A3A8AA6',
  arcadeSlabDeepTitan: '#1E6E4AA6',
  arcadeSlabDeepKepler: '#8A6A14A6',
  arcadeSlabEdge: '#FFFFFF1F',
  arcadeSlabPill: '#1A1512', // the mint pace pill's ground on a slab
  arcadeLocked: '#3A3532', // a locked bevel's face (Play Table before the ladder is done)
  arcadeLockedDeep: '#1F1B19',
  arcadeLoss: '#FF8A80', // losses, misses and "NOT QUITE" on the dark bevels
  arcadeToastFill: '#0C0A09E6',
  arcadeGlow: '#F2C445B3', // the gold halo on the current level and the book move
  arcadeGoldTint: '#F2C44522', // the picked option's fill in a Modern picker
  arcadeGoldEdge: '#F2C44555', // an available-but-not-picked option's edge
  arcadeNight: '#0B1424', // the map card's ground behind the art
  arcadeNightShade: '#0B1424D9',
  arcadeNightVeil: '#0B142433',
  arcadeHighlight: '#FFFFFF2E', // the thin light along a chip's inner ring
  // Modern chips, drawn in code: 1 cream · 5 orange · 25 green · 50 magenta · 100 blue
  arcadeChipOutline: '#FFFFFF', // the hairline around a chip's number
  arcadeChipCream: '#EFE8D6',
  arcadeChipCreamDeep: '#C4BBA5',
  arcadeChipCreamDash: '#7A7470',
  arcadeChipMagenta: '#C13B8C',
  arcadeChipMagentaDeep: '#7E2159',
  arcadeCrescentLight: '#FFE9A0',
  arcadeCrescent: '#EFC24A',
  arcadeCrescentDeep: '#B98A1E',
  // The level clipboard — wood board, paper, the red stamp and the photo
  clipWood: '#7A4A26',
  clipWoodDeep: '#4A2B14',
  clipPaper: '#F1E6CC',
  clipPaperEdge: '#D9CBA8',
  clipInk: '#2B1D05',
  clipStamp: '#B3312B',
  clipMetal: '#A7ADB3',
  clipMetalDeep: '#5F656B',
  clipPhoto: '#FBF6E9',
  // Simple level HUD
  simpleStrikeOff: '#00000073',
  simpleDim: '#C9CFC4',
  simpleSlot: '#00000059',
} as const;

export type ColorToken = keyof typeof colors;
