import { describe, expect, it } from 'vitest';
import { computeLayout } from './tableLayout';

// Felt areas measured in the browser for common phones (portrait and landscape) plus desktop.
const SIZES: [string, number, number][] = [
  ['iPhone SE portrait', 363, 448],
  ['iPhone 13 Pro portrait', 378, 560],
  ['iPhone 13 Pro, no safe areas', 378, 610],
  ['iPhone Pro Max portrait', 418, 650],
  ['iPhone mini portrait', 363, 520],
  ['iPhone 13 Pro landscape', 470, 330],
  ['iPhone SE landscape', 400, 345],
  ['iPhone Pro Max landscape', 560, 380],
  ['desktop column', 548, 620],
];

describe('table layout', () => {
  for (const [name, w, h] of SIZES) {
    it(`keeps everything apart on ${name} (${w}×${h})`, () => {
      const L = computeLayout(w, h, name.includes('landscape'));
      const cardH = L.cardW * 1.4;
      const boardLeft = w / 2 - (5 * L.cardW + 4 * 5) / 2;
      const boardTop = L.boardY - cardH / 2;
      const boardBottom = L.boardY + cardH / 2;
      // Board fits the felt.
      expect(boardLeft).toBeGreaterThanOrEqual(4);
      expect(L.cardW).toBeGreaterThanOrEqual(34);
      // Pot sits above the board.
      expect(L.pot.y + 15).toBeLessThanOrEqual(boardTop);
      // No bot seat (including its action label) overlaps the board.
      const seatH = L.compact ? 92 : 108;
      for (const s of L.seats.slice(1)) {
        const r = { l: s.x - L.seatW / 2, r: s.x + L.seatW / 2, t: s.y - seatH / 2, b: s.y + seatH / 2 + 22 };
        const overlapX = r.r > boardLeft && r.l < w - boardLeft;
        const overlapY = r.b > boardTop && r.t < boardBottom;
        expect(overlapX && overlapY).toBe(false);
        // Seats stay on screen.
        expect(r.l).toBeGreaterThanOrEqual(0);
        expect(r.r).toBeLessThanOrEqual(w);
        expect(r.t).toBeGreaterThanOrEqual(14); // room for revealed, lifted cards
      }
      // Bet chips (about 60 × 24) never sit on the board or the pot.
      for (const b of L.bets) {
        const onBoard = b.x + 30 > boardLeft && b.x - 30 < w - boardLeft && b.y + 12 > boardTop && b.y - 12 < boardBottom;
        expect(onBoard).toBe(false);
        const onPot = Math.abs(b.x - L.pot.x) < 30 + 50 && Math.abs(b.y - L.pot.y) < 12 + 15;
        expect(onPot).toBe(false);
      }
      // Dealer buttons (22 px) never sit on the board.
      for (const d of L.buttons) {
        const onBoard = d.x + 11 > boardLeft && d.x - 11 < w - boardLeft && d.y + 11 > boardTop && d.y - 11 < boardBottom;
        expect(onBoard).toBe(false);
      }
      // Portrait: the board stays above the overlay zone (hint / raise panel / result).
      if (!L.wide) expect(boardBottom).toBeLessThanOrEqual(h - L.overlayZone);
    });
  }
});
