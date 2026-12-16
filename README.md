# RIVER · Texas Hold'em

A premium, mobile-first Texas Hold'em game. Learn poker from zero, then play against three AI opponents with distinct personalities. **Virtual chips only:** no real money, no deposits, no withdrawals.

## Features

- **Real No-Limit Hold'em rules:** blinds, rotating dealer button, heads-up rules, minimum raises, short all-ins that don't re-open betting, uncalled bets returned, main pot and side pots, split pots with the odd chip going to the first seat left of the button.
- **Hand evaluator** for 5–7 cards with full kicker tie-breaks. It is cross-checked against a brute-force evaluator on 30,000 random hands.
- **Three AI opponents:**
  - **Marco, The Shark:** aggressive, raises often, applies pressure.
  - **Eleanor, The Professor:** tight, plays few hands, avoids risk.
  - **Jax, The Wildcard:** unpredictable, changes mood from hand to hand, bluffs.

  The bots use starting-hand strength, Monte Carlo equity, opponent ranges read from betting actions, pot odds, position, stack size and the number of opponents. They only see public information and their own two cards.
- **Interactive tutorial:** six lessons with real cards and quizzes, ending with a coached practice hand.
- **Contextual coach:** optional hints about your hand, draws, pot odds and position, plus feedback on risky decisions.
- **Game modes:** Quick Play (tracked stats), Practice (undo, win-chance meter, show all cards), Training (23 decision drills on 3 difficulty levels), and Hand Rankings (gallery plus a "which hand wins?" quiz).
- **Statistics and achievements**, saved locally on the device.
- **Feel:** synthesised sound effects, haptics, animations that respect reduced-motion, and a four-colour deck option.
- **Designed for iPhone:** the table layout is computed from the screen size (portrait arc, or a two-column layout when the phone is sideways), respects the notch, Dynamic Island and home indicator, and keeps every control at least 44 px.
- **Installable PWA** with iOS launch screens. Every file is cached on the first visit, so the whole game works offline.

## Development

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 77 unit tests: evaluator, betting, side pots, AI, stats, table layout
npm run build      # type-check + production build to dist/
```

The stack is React 19, TypeScript and Vite. Animations use Framer Motion and icons come from Lucide. There is no backend: all game logic runs in the browser.

```
src/engine   cards, hand evaluator, game state machine, hand analysis
src/ai       equity (Monte Carlo), pre-flop strength, bot personalities
src/coach    hints, decision review, training scenarios
src/game     table controller hook (bot turns, pacing, persistence, stats)
src/screens  Home, Table (+ tableLayout.ts), Tutorial, Training, Rankings, Stats, Settings
scripts      icon and iOS launch-screen generators, service-worker template
```

The service worker is generated at build time (`vite.config.ts`) from `scripts/sw-template.js`, with the exact list of built files and a content-based version. A new deploy therefore replaces the old cache automatically.

## Deployment

Every push to `main` runs the tests, builds the app and deploys it to GitHub Pages through `.github/workflows/deploy.yml`. In the repository settings, Pages must use **GitHub Actions** as its source.

## Add to your iPhone Home Screen

1. Open the live link in **Safari**.
2. Tap the **Share** button, then **Add to Home Screen**.
3. Launch **River** from the Home Screen. It opens full screen like a native app, without Safari's address bar, and keeps working without a connection.
