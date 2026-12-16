/**
 * Painted level maps: a casino whose map is one painted picture (landscape,
 * casino and six empty pedestals) with the levels laid over it in code.
 * Every coordinate here is in the picture's design space, whatever the size
 * of the asset or the screen.
 */
export const PAINTED_CANVAS_WIDTH = 941;
export const PAINTED_CANVAS_HEIGHT = 1672;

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
  /** The casino doorway: the Blackjack Table's lock badge and tap target. */
  readonly door: { readonly x: number; readonly y: number };
  /** Where each baked path segment (level n → n + 1) sits; from scripts/level-art/painted_path.py. */
  readonly paths: readonly PaintedBox[];
}

/** Keyed by the casino's `artKey`. A casino without an entry keeps its card. */
export const PAINTED_MAPS: Readonly<Record<string, PaintedMapLayout>> = {
  europa: {
    pedestals: [
      { x: 218, y: 1184, width: 177, faceY: 1273 },
      { x: 570, y: 1108, width: 167, faceY: 1191 },
      { x: 296, y: 949, width: 164, faceY: 1028 },
      { x: 639, y: 871, width: 157, faceY: 947 },
      { x: 390, y: 726, width: 149, faceY: 794 },
      { x: 704, y: 648, width: 146, faceY: 712 },
    ],
    door: { x: 710, y: 500 },
    paths: [
      { x: 174, y: 1147, width: 440, height: 170 },
      { x: 252, y: 984, width: 362, height: 251 },
      { x: 252, y: 903, width: 431, height: 169 },
      { x: 346, y: 750, width: 337, height: 241 },
      { x: 346, y: 668, width: 402, height: 170 },
    ],
  },
};

/** The top surface is an ellipse this tall for its width. */
export const PAINTED_TOP_RATIO = 0.48;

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

/** The canvas scaled evenly to fill a screen of this size, centred, the overflow clipped. */
export function paintedFrame(width: number, height: number): PaintedFrame {
  const scale = Math.max(width / PAINTED_CANVAS_WIDTH, height / PAINTED_CANVAS_HEIGHT);
  return {
    scale,
    left: (width - PAINTED_CANVAS_WIDTH * scale) / 2,
    top: (height - PAINTED_CANVAS_HEIGHT * scale) / 2,
  };
}
