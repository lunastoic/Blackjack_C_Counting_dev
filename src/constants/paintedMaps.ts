/**
 * Painted level maps: a casino whose map is one painted picture (landscape,
 * casino and six empty pedestals) with the levels laid over it in code.
 * Every coordinate here is in the picture's design space, whatever the size
 * of the asset or the screen.
 */
export const PAINTED_CANVAS_WIDTH = 950;
export const PAINTED_CANVAS_HEIGHT = 1650;

export interface PaintedPedestal {
  /** Centre of the pedestal's top surface. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  /** Centre of its front face: where the stars sit and the path passes. */
  readonly faceY: number;
}

export interface PaintedBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PaintedMapLayout {
  /** Levels 1–6, in order. Nudge these to move a level's overlays. */
  readonly pedestals: readonly PaintedPedestal[];
  /** The blank sign over the casino's doors: it reads "Blackjack Table". */
  readonly sign: PaintedBox;
  /** The casino doorway under the sign: the closed table's lock sits here, `size` across. */
  readonly door: { readonly x: number; readonly y: number; readonly size: number };
  /** Where the picture is wider than its frame, the share of the overflow cropped off the left (0.5 centres it). */
  readonly focusX: number;
  /** The picture's own glow colour: the current level's ring and the crown. */
  readonly accent: string;
  /** Where each baked path segment (level n → n + 1) sits; from scripts/level-art/painted_path.py. */
  readonly paths: readonly PaintedBox[];
}

/** Keyed by the casino's `artKey`. A casino without an entry keeps its card. */
export const PAINTED_MAPS: Readonly<Record<string, PaintedMapLayout>> = {
  europa: {
    pedestals: [
      { x: 220, y: 1139, width: 193, faceY: 1197 },
      { x: 581, y: 1064, width: 182, faceY: 1125 },
      { x: 300, y: 910, width: 175, faceY: 967 },
      { x: 645, y: 836, width: 170, faceY: 887 },
      { x: 390, y: 700, width: 160, faceY: 747 },
      { x: 705, y: 631, width: 153, faceY: 671 },
    ],
    sign: { x: 548, y: 454, width: 302, height: 48 },
    door: { x: 697, y: 526, size: 64 },
    // The casino stands right of centre: keep its sign and flags inside the frame.
    focusX: 0.62,
    accent: '#5FE3FF',
    paths: [
      { x: 176, y: 1081, width: 449, height: 160 },
      { x: 256, y: 923, width: 369, height: 246 },
      { x: 256, y: 843, width: 433, height: 168 },
      { x: 346, y: 703, width: 343, height: 228 },
      { x: 346, y: 627, width: 403, height: 164 },
    ],
  },
  inferno: {
    pedestals: [
      { x: 225, y: 1199, width: 206, faceY: 1262 },
      { x: 600, y: 1070, width: 200, faceY: 1130 },
      { x: 270, y: 951, width: 195, faceY: 1010 },
      { x: 646, y: 826, width: 188, faceY: 882 },
      { x: 298, y: 700, width: 188, faceY: 756 },
      { x: 652, y: 563, width: 185, faceY: 617 },
    ],
    sign: { x: 534, y: 404, width: 304, height: 46 },
    door: { x: 687, y: 490, size: 46 },
    focusX: 0.55,
    accent: '#FFB13C',
    paths: [
      { x: 181, y: 1086, width: 463, height: 220 },
      { x: 226, y: 966, width: 418, height: 208 },
      { x: 226, y: 838, width: 464, height: 216 },
      { x: 254, y: 712, width: 436, height: 214 },
      { x: 254, y: 573, width: 442, height: 227 },
    ],
  },
};

/** The top surface is an ellipse this tall for its width. */
export const PAINTED_TOP_RATIO = 0.34;

/** A pedestal's silhouette: its top ellipse's radii and the centre of the ellipse at its foot. */
export function paintedPedestalShape(pedestal: PaintedPedestal): { rx: number; ry: number; footY: number } {
  const rx = pedestal.width / 2;
  const ry = (pedestal.width * PAINTED_TOP_RATIO) / 2;
  return { rx, ry, footY: 2 * pedestal.faceY - pedestal.y - 2 * ry };
}

export interface PaintedFrame {
  /** Screen points per design pixel. */
  readonly scale: number;
  readonly left: number;
  readonly top: number;
}

/** The canvas scaled evenly to fill a frame of this size, the overflow clipped (off the sides by `focusX`). */
export function paintedFrame(width: number, height: number, focusX = 0.5): PaintedFrame {
  const scale = Math.max(width / PAINTED_CANVAS_WIDTH, height / PAINTED_CANVAS_HEIGHT);
  return {
    scale,
    left: (width - PAINTED_CANVAS_WIDTH * scale) * focusX,
    top: (height - PAINTED_CANVAS_HEIGHT * scale) / 2,
  };
}
