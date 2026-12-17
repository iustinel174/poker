/**
 * Pixel layout for the poker table, computed from the felt area's real size.
 * Portrait phones: opponents in an arc across the top, board in the middle, your bet near the bottom.
 * Landscape phones: opponents left / top / right, board centred between the side seats.
 */
export interface Pt {
  x: number;
  y: number;
}

export interface TableLayout {
  /** Seat anchors (index = seat). Seat 0 (you) is just below the felt. */
  seats: Pt[];
  bets: Pt[];
  buttons: Pt[];
  pot: Pt;
  boardY: number;
  cardW: number;
  seatW: number;
  avatar: number;
  compact: boolean;
  wide: boolean;
  /** Height kept free under the board for the hint, sizing panel and result card (portrait). */
  overlayZone: number;
  /** Free height between the board's bottom edge and the felt's bottom. */
  belowBoard: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Bottom strip of the felt kept clear for the hint bubble. */
export const HINT_ZONE = 42;
/** The raise panel is about this tall; the board is kept above it whenever the screen allows. */
const PANEL_H = 138;

/** `sideOverlays`: landscape phone, where the hint / raise panel / result live in the side column. */
export function computeLayout(w: number, h: number, sideOverlays = false): TableLayout {
  const wide = sideOverlays || w > h * 1.25;
  const compact = h < 500 || w < 350;
  const seatW = compact ? 80 : 92;
  const seatH = compact ? 92 : 108; // cards peek + avatar + name plate
  const avatar = compact ? 38 : 46;
  const label = 22; // action badge under the plate
  const potH = 30;
  // Revealed cards are taller than face-down ones and lift when they win: keep 16px of headroom.
  const top: Pt = { x: w / 2, y: Math.max(seatH / 2 + 16, h * (wide ? 0.12 : 0.1)) };
  const topBottom = top.y + seatH / 2 + label;
  // Portrait: overlays (hint, raise panel, result) sit on the lower felt, so the board stays above them.
  const overlayZone = wide ? HINT_ZONE : clamp(h * 0.3, PANEL_H, 170);
  const floor = h - HINT_ZONE - 14; // lowest y for your bet chips

  let left: Pt;
  let right: Pt;
  let cardW: number;
  let boardY: number;

  if (wide) {
    // Side seats sit level with the board, so the board must fit between them.
    const maxByWidth = (w - 2 * (seatW + 14) - 20) / 5.2;
    const maxByHeight = (floor - 18 - (topBottom + potH + 6)) / 1.4;
    cardW = Math.floor(clamp(Math.min(60, maxByWidth, maxByHeight), 34, 60));
    const cardH = cardW * 1.4;
    const lo = topBottom + potH + 6 + cardH / 2;
    const hi = floor - 18 - cardH / 2;
    boardY = clamp(h * 0.54, lo, Math.max(lo, hi));
    left = { x: seatW / 2 + 6, y: clamp(boardY, top.y + seatH * 0.6, h - seatH / 2 - 4) };
    right = { x: w - seatW / 2 - 6, y: left.y };
  } else {
    // Side seats sit a little lower than the top seat (they never overlap it sideways).
    const sideY = Math.max(top.y + seatH * 0.3, h * 0.24);
    const sideX = Math.max(seatW / 2 + 4, w * 0.14);
    left = { x: sideX, y: sideY };
    right = { x: w - sideX, y: sideY };
    const sidesBottom = sideY + seatH / 2 + label;
    const boardFloor = h - overlayZone - 4; // board bottom edge stays above the overlays
    const maxByWidth = (w - 36) / 5.3;
    const maxByHeight = (boardFloor - (sidesBottom + potH + 14)) / 1.4;
    cardW = Math.floor(clamp(Math.min(62, maxByWidth, maxByHeight), 36, 62));
    const cardH = cardW * 1.4;
    const lo = sidesBottom + potH + 14 + cardH / 2;
    const hi = boardFloor - cardH / 2;
    boardY = clamp(h * 0.52, lo, Math.max(lo, hi));
  }

  const cardH = cardW * 1.4;
  const boardTop = boardY - cardH / 2;
  const pot: Pt = { x: w / 2, y: boardTop - potH / 2 - 6 };
  const me: Pt = { x: w / 2, y: h + 70 };
  const myBet: Pt = { x: w / 2, y: clamp(boardY + cardH / 2 + 24, 0, floor) };

  const sideBet = (s: Pt, dir: 1 | -1): Pt =>
    wide
      ? { x: s.x + dir * (seatW / 2 + 22), y: boardTop - 12 }
      : { x: s.x + dir * seatW * 0.32, y: s.y + seatH / 2 + label + 17 };
  // Dealer button beside a side seat. Landscape: side seats sit level with the board, so it goes
  // above the seat's inner corner instead of between the seat and the board.
  const sideButton = (s: Pt, dir: 1 | -1): Pt =>
    wide ? { x: s.x + dir * (seatW / 2), y: s.y - seatH / 2 + 4 } : { x: s.x + dir * (seatW / 2 + 10), y: s.y - seatH * 0.2 };
  // Top bet: under the top seat if there is room above the pot, else beside the seat.
  const topBetUnder = topBottom + 17;
  const topBet: Pt = topBetUnder < pot.y - 26 ? { x: w / 2, y: topBetUnder } : { x: w / 2 + seatW / 2 + 34, y: top.y + 6 };

  return {
    seats: [me, left, top, right],
    bets: [myBet, sideBet(left, 1), topBet, sideBet(right, -1)],
    buttons: [
      { x: w / 2 + 66, y: myBet.y },
      sideButton(left, 1),
      { x: w / 2 - seatW / 2 - 14, y: top.y + 6 },
      sideButton(right, -1),
    ],
    pot,
    boardY,
    cardW,
    seatW,
    avatar,
    compact,
    wide,
    overlayZone,
    belowBoard: h - (boardY + cardH / 2),
  };
}
