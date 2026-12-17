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
  /** The pedestals' top surface is an ellipse this tall for its width (how steeply the picture looks down). */
  readonly topRatio: number;
  /** Small, flat pedestals: grow the number and the stars by this, and hang the stars this far under the face. */
  readonly numberScale?: number;
  readonly starsScale?: number;
  readonly starsDrop?: number;
  /** Where each baked path segment (level n → n + 1) sits; from scripts/level-art/painted_path.py. */
  readonly paths: readonly PaintedBox[];
}

/** Keyed by the casino's `artKey`. A casino without an entry keeps its card. */
export const PAINTED_MAPS: Readonly<Record<string, PaintedMapLayout>> = {
  // Luna Luxe looks steeply down on wide pads in craters; the sign over its doors leans a little.
  'luna-luxe': {
    pedestals: [
      { x: 645, y: 1322, width: 231, faceY: 1408 },
      { x: 255, y: 1101, width: 204, faceY: 1181 },
      { x: 657, y: 923, width: 195, faceY: 995 },
      { x: 279, y: 756, width: 183, faceY: 821 },
      { x: 607, y: 608, width: 173, faceY: 669 },
      { x: 269, y: 469, width: 154, faceY: 522 },
    ],
    sign: { x: 479, y: 318, width: 178, height: 22 },
    door: { x: 568, y: 377, size: 40 },
    focusX: 0.55,
    accent: '#FFC24A',
    topRatio: 0.52,
    paths: [
      { x: 211, y: 1137, width: 478, height: 315 },
      { x: 211, y: 951, width: 490, height: 274 },
      { x: 235, y: 777, width: 466, height: 262 },
      { x: 235, y: 625, width: 416, height: 240 },
      { x: 225, y: 478, width: 426, height: 235 },
    ],
  },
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
    topRatio: 0.34,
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
    topRatio: 0.34,
    paths: [
      { x: 181, y: 1086, width: 463, height: 220 },
      { x: 226, y: 966, width: 418, height: 208 },
      { x: 226, y: 838, width: 464, height: 216 },
      { x: 254, y: 712, width: 436, height: 214 },
      { x: 254, y: 573, width: 442, height: 227 },
    ],
  },
  ganymede: {
    pedestals: [
      { x: 220, y: 1180, width: 186, faceY: 1250 },
      { x: 583, y: 1064, width: 175, faceY: 1127 },
      { x: 228, y: 921, width: 165, faceY: 981 },
      { x: 648, y: 843, width: 161, faceY: 901 },
      { x: 323, y: 723, width: 152, faceY: 776 },
      { x: 670, y: 635, width: 151, faceY: 685 },
    ],
    sign: { x: 640, y: 446, width: 146, height: 28 },
    door: { x: 712, y: 515, size: 50 },
    focusX: 0.55,
    accent: '#C98BFF',
    topRatio: 0.45,
    paths: [
      { x: 176, y: 1083, width: 451, height: 211 },
      { x: 184, y: 937, width: 443, height: 234 },
      { x: 184, y: 857, width: 508, height: 168 },
      { x: 279, y: 732, width: 413, height: 213 },
      { x: 279, y: 641, width: 435, height: 179 },
    ],
  },
  // Titan's pedestals are flat gold plates on rock islands: small, with no front face for the stars.
  titan: {
    pedestals: [
      { x: 580, y: 1268, width: 145, faceY: 1298 },
      { x: 284, y: 1107, width: 130, faceY: 1135 },
      { x: 622, y: 1000, width: 122, faceY: 1026 },
      { x: 327, y: 880, width: 117, faceY: 905 },
      { x: 685, y: 788, width: 112, faceY: 812 },
      { x: 477, y: 683, width: 112, faceY: 706 },
    ],
    sign: { x: 375, y: 472, width: 204, height: 40 },
    door: { x: 477, y: 580, size: 46 },
    focusX: 0.5,
    accent: '#FFD45C',
    topRatio: 0.34,
    numberScale: 1.3,
    starsScale: 1.5,
    starsDrop: 20,
    paths: [
      { x: 240, y: 1091, width: 384, height: 251 },
      { x: 240, y: 982, width: 426, height: 197 },
      { x: 283, y: 861, width: 383, height: 209 },
      { x: 283, y: 768, width: 446, height: 181 },
      { x: 433, y: 662, width: 296, height: 194 },
    ],
  },
};

/** A pedestal's silhouette: its top ellipse's radii and the centre of the ellipse at its foot. */
export function paintedPedestalShape(
  pedestal: PaintedPedestal,
  topRatio: number,
): { rx: number; ry: number; footY: number } {
  const rx = pedestal.width / 2;
  const ry = (pedestal.width * topRatio) / 2;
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
