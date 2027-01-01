# TacticsBoard — Rated Chess Puzzle Trainer (React)

An interactive chess puzzle trainer built with React, Vite, and `chess.js`. Puzzles are automatically matched to your live Elo rating: solving a puzzle increases your rating, and every wrong move submission immediately decreases it.

## Features

- **Adaptive Rating-Based Puzzle Selection**: Automatically picks unsolved puzzles closest to your current Elo rating (spanning 650–2050 Elo).
- **Live Elo Rating System**: Correct solves increase your rating; every wrong submission immediately deducts Elo points, with a live rating history sparkline and accuracy/streak stats persisted in `localStorage`.
- **Interactive Chess UI**: Click-to-move and drag-and-drop, legal move indicators, last-move highlights, check glow, pawn promotion modal (including underpromotion), board flipping, and 3 board themes (Tournament Green, Walnut, Slate).
- **Training Tools**: Two-stage hints (text + square highlight), animated solution replay, move history in SAN notation, and progress reset.

## Getting Started

```bash
npm install
npm run dev
```

Then open [http://localhost:5173](http://localhost:5173) in your browser.
