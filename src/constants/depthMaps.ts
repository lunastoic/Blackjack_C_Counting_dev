/**
 * The shadow-box level maps: one painted scene per casino (rendered from the
 * approved mock-ups by scripts/level-art/depth_scenes.py) with the six chips,
 * the trail and the casino's table sign baked in — once with the table open
 * (lit sign, glowing doors) and once locked (dim casino, unlit sign; the app adds its lock icon). Coordinates are in the scene's own 365 × 700 space;
 * the app lays the live level names, stars and tap targets over them.
 */
export const DEPTH_SCENE_WIDTH = 365;
export const DEPTH_SCENE_HEIGHT = 700;
/**
 * When the card is squatter than the scene, this share of the crop comes off
 * the sky. None: the casino's spires must stay clear of the card's nameplate,
 * so the crop comes off the foot (as far as the nearest chip's stars allow).
 */
export const DEPTH_SCENE_TOP_CROP = 0;

export interface DepthChip {
  /** Centre of the chip's top face. */
  readonly x: number;
  readonly y: number;
  /** Perspective scale: chips nearer the viewer are larger. */
  readonly scale: number;
}

export interface DepthMapLayout {
  /** Levels 1–6, in order. */
  readonly chips: readonly DepthChip[];
  /** The two mystery rewards, on the trail after levels 1 and 3. */
  readonly rewards: readonly { readonly x: number; readonly y: number }[];
}

/** Keyed by the casino's `artKey`. */
export const DEPTH_MAPS: Readonly<Record<string, DepthMapLayout>> = {
  'luna-luxe': {
    chips: [{ x: 196, y: 557, scale: 1.196 }, { x: 68, y: 502, scale: 1.122 }, { x: 169, y: 451, scale: 1.054 }, { x: 315, y: 408, scale: 0.997 }, { x: 58, y: 367, scale: 0.942 }, { x: 239, y: 329, scale: 0.891 }],
    rewards: [{ x: 124, y: 533 }, { x: 269, y: 429 }],
  },
  inferno: {
    chips: [{ x: 278, y: 548, scale: 1.184 }, { x: 152, y: 485, scale: 1.1 }, { x: 259, y: 431, scale: 1.027 }, { x: 66, y: 390, scale: 0.972 }, { x: 160, y: 356, scale: 0.927 }, { x: 268, y: 325, scale: 0.885 }],
    rewards: [{ x: 207, y: 521 }, { x: 163, y: 409 }],
  },
  europa: {
    chips: [{ x: 265, y: 553, scale: 1.191 }, { x: 77, y: 525, scale: 1.153 }, { x: 193, y: 465, scale: 1.073 }, { x: 303, y: 425, scale: 1.019 }, { x: 117, y: 371, scale: 0.947 }, { x: 230, y: 336, scale: 0.9 }],
    rewards: [{ x: 162, y: 544 }, { x: 271, y: 445 }],
  },
  ganymede: {
    chips: [{ x: 66, y: 532, scale: 1.163 }, { x: 213, y: 503, scale: 1.124 }, { x: 102, y: 445, scale: 1.046 }, { x: 300, y: 416, scale: 1.007 }, { x: 176, y: 364, scale: 0.938 }, { x: 52, y: 334, scale: 0.897 }],
    rewards: [{ x: 148, y: 522 }, { x: 202, y: 430 }],
  },
  titan: {
    chips: [{ x: 112, y: 540, scale: 1.173 }, { x: 256, y: 515, scale: 1.14 }, { x: 87, y: 452, scale: 1.055 }, { x: 310, y: 404, scale: 0.991 }, { x: 211, y: 380, scale: 0.959 }, { x: 88, y: 337, scale: 0.901 }],
    rewards: [{ x: 197, y: 532 }, { x: 193, y: 425 }],
  },
  kepler: {
    chips: [{ x: 95, y: 556, scale: 1.195 }, { x: 261, y: 520, scale: 1.146 }, { x: 117, y: 470, scale: 1.08 }, { x: 300, y: 428, scale: 1.023 }, { x: 187, y: 382, scale: 0.962 }, { x: 88, y: 345, scale: 0.912 }],
    rewards: [{ x: 189, y: 542 }, { x: 206, y: 449 }],
  },
};

/**
 * The casino's "Blackjack Table" sign and doorway, the same on every scene:
 * the tap target for the table, and the doors the open table's rings pulse round.
 */
export const DEPTH_TABLE_HIT = { x: 92, y: 178, width: 180, height: 96 } as const;
export const DEPTH_TABLE_DOOR = { x: 182, y: 256, rx: 24, ry: 18 } as const;
/** The closed table's lock icon: over the doors and the foot of the sign. */
export const DEPTH_TABLE_LOCK = { x: 182, y: 240, size: 68 } as const;

export interface DepthSceneFrame {
  /** Screen points per scene unit. */
  readonly scale: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Lowest thing the app draws on the scene: the stars under the nearest chip. */
const DEPTH_LABEL_FLOOR = 616;
/** The play button is opaque, so the scene may stop this far short of the face's foot behind it. */
const DEPTH_FOOT_SLACK = 18;

/**
 * Where the scene sits in a card face of this size: it covers the face,
 * cropping the overflow. `footInset` is the strip at the foot hidden by the
 * play button — the scene slides up, as far as it can while still reaching
 * behind the button, so the nearest chip's name and stars stay clear of it.
 */
export function depthSceneFrame(width: number, height: number, footInset = 0): DepthSceneFrame {
  const scale = Math.max(width / DEPTH_SCENE_WIDTH, height / DEPTH_SCENE_HEIGHT);
  const sceneWidth = DEPTH_SCENE_WIDTH * scale;
  const sceneHeight = DEPTH_SCENE_HEIGHT * scale;
  const spare = height - sceneHeight;
  const clear = height - footInset - DEPTH_LABEL_FLOOR * scale;
  return {
    scale,
    left: (width - sceneWidth) / 2,
    top: Math.max(spare - (footInset > 0 ? DEPTH_FOOT_SLACK : 0), Math.min(spare * DEPTH_SCENE_TOP_CROP, clear)),
    width: sceneWidth,
    height: sceneHeight,
  };
}
