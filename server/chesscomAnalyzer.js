import { Chess } from 'chess.js';

const PIECE_VALUES = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0
};

const FILES = 'abcdefgh';

function squareToCoords(sq) {
  return { f: FILES.indexOf(sq[0]), r: Number(sq[1]) - 1 };
}

function coordsToSquare(f, r) {
  if (f < 0 || f > 7 || r < 0 || r > 7) return null;
  return `${FILES[f]}${r + 1}`;
}

function getMaterialDiff(chess, color) {
  const board = chess.board();
  let diff = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const val = PIECE_VALUES[p.type] || 0;
      diff += p.color === color ? val : -val;
    }
  }
  return diff;
}

function getNonPawnPieces(chess) {
  const board = chess.board();
  const pieces = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type !== 'p' && p.type !== 'k') {
        pieces.push(p);
      }
    }
  }
  return pieces;
}

function getPieceAttacksFrom(chess, sq, piece) {
  const { f, r } = squareToCoords(sq);
  const targets = [];

  const addIfInBounds = (nf, nr) => {
    const s = coordsToSquare(nf, nr);
    if (s) targets.push(s);
  };

  if (piece.type === 'n') {
    const deltas = [
      [1, 2], [2, 1], [-1, 2], [-2, 1],
      [1, -2], [2, -1], [-1, -2], [-2, -1]
    ];
    for (const [df, dr] of deltas) addIfInBounds(f + df, r + dr);
  } else if (piece.type === 'p') {
    const dir = piece.color === 'w' ? 1 : -1;
    addIfInBounds(f - 1, r + dir);
    addIfInBounds(f + 1, r + dir);
  } else if (piece.type === 'k') {
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df === 0 && dr === 0) continue;
        addIfInBounds(f + df, r + dr);
      }
    }
  } else {
    const dirs = [];
    if (piece.type === 'b' || piece.type === 'q') {
      dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
    }
    if (piece.type === 'r' || piece.type === 'q') {
      dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
    }
    for (const [df, dr] of dirs) {
      let nf = f + df;
      let nr = r + dr;
      while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
        const s = coordsToSquare(nf, nr);
        targets.push(s);
        if (chess.get(s)) break;
        nf += df;
        nr += dr;
      }
    }
  }

  return targets;
}

function detectPinOrSkewer(chess, sq, piece, oppColor) {
  if (!['b', 'r', 'q'].includes(piece.type)) {
    return { pin: false, skewer: false };
  }
  const { f, r } = squareToCoords(sq);
  const dirs = [];
  if (piece.type === 'b' || piece.type === 'q') {
    dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
  }
  if (piece.type === 'r' || piece.type === 'q') {
    dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
  }

  let pin = false;
  let skewer = false;

  for (const [df, dr] of dirs) {
    let nf = f + df;
    let nr = r + dr;
    let first = null;
    let second = null;
    while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
      const p = chess.get(coordsToSquare(nf, nr));
      if (p) {
        if (!first) {
          if (p.color !== oppColor) break;
          first = p;
        } else {
          if (p.color === oppColor) second = p;
          break;
        }
      }
      nf += df;
      nr += dr;
    }
    if (first && second) {
      const v1 = first.type === 'k' ? 100 : PIECE_VALUES[first.type] || 1;
      const v2 = second.type === 'k' ? 100 : PIECE_VALUES[second.type] || 1;
      if (v2 > v1) pin = true;
      if (v1 > v2 && v2 >= 3) skewer = true;
    }
  }

  return { pin, skewer };
}

function stripNestedParens(str) {
  let out = '';
  let depth = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
    } else if (depth === 0) {
      out += ch;
    }
  }
  return out;
}

/**
 * Parses Chess.com puzzle PGN from the starting FEN into verified UCI moves + verbose move objects.
 */
export function parseChessComPuzzlePgn(fen, pgn) {
  if (!fen || !pgn) {
    throw new Error('Missing FEN or PGN in Chess.com puzzle');
  }

  // Strip PGN header tags [...], brace comments {...}, semicolon comments, nested (...) variations, and NAGs
  let body = pgn
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/;[^\r\n]*/g, ' ');
  body = stripNestedParens(body);

  const tokens = body
    .replace(/\$\d+/g, ' ')
    .replace(/\d+\.(\.\.)?/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(
      (t) =>
        t &&
        !['*', '1-0', '0-1', '1/2-1/2', '...', '..'].includes(t)
    );

  const chess = new Chess(fen);
  const solutionUci = [];
  const verboseMoves = [];

  for (const tok of tokens) {
    let mv = null;
    try {
      mv = chess.move(tok);
    } catch {
      // Try stripping trailing annotations like !, ?, !?, ?!
      const cleaned = tok.replace(/[!?]+$/g, '');
      if (cleaned && cleaned !== tok) {
        try {
          mv = chess.move(cleaned);
        } catch {
          mv = null;
        }
      }
    }
    if (!mv) break;
    solutionUci.push(`${mv.from}${mv.to}${mv.promotion || ''}`);
    verboseMoves.push(mv);
  }

  if (solutionUci.length === 0) {
    throw new Error('Could not extract valid moves from Chess.com PGN');
  }

  return { solutionUci, verboseMoves };
}

/**
 * Analyzes a puzzle's FEN and solution line to detect tactical themes and estimate an initial Elo rating.
 */
export function analyzePuzzle(fen, verboseMoves) {
  const themes = new Set();
  const sim = new Chess(fen);
  const solverColor = sim.turn();
  const oppColor = solverColor === 'w' ? 'b' : 'w';

  const startMaterial = getMaterialDiff(sim, solverColor);
  const startNonPawn = getNonPawnPieces(sim);

  // Game phase detection
  const totalNonPawnVal = startNonPawn.reduce(
    (sum, p) => sum + (PIECE_VALUES[p.type] || 0),
    0
  );
  if (totalNonPawnVal <= 22) {
    themes.add('Endgame');
    const types = new Set(startNonPawn.map((p) => p.type));
    if (types.size === 0) themes.add('Pawn Endgame');
    else if (types.size === 1 && types.has('r')) themes.add('Rook Endgame');
    else if (types.size === 1 && types.has('q')) themes.add('Queen Endgame');
    else if (types.size === 1 && types.has('b')) themes.add('Bishop Endgame');
    else if (types.size === 1 && types.has('n')) themes.add('Knight Endgame');
  } else if (startNonPawn.length >= 12) {
    themes.add('Opening');
  } else {
    themes.add('Middlegame');
  }

  let hasSacrifice = false;
  let hasQuietMove = false;
  let hasFirstMoveQuiet = false;
  let hasUnderpromotion = false;
  let minMidMaterial = startMaterial;
  let playerMoveCount = 0;

  for (let i = 0; i < verboseMoves.length; i++) {
    const move = verboseMoves[i];
    const isSolverTurn = sim.turn() === solverColor;

    // Track sliding pieces before move for discovered attack check
    const beforeCheck = sim.inCheck();
    const played = sim.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion || undefined
    });
    if (!played) break;

    const nowMaterial = getMaterialDiff(sim, solverColor);
    if (nowMaterial < minMidMaterial) minMidMaterial = nowMaterial;

    if (isSolverTurn) {
      playerMoveCount++;

      if (played.promotion) {
        themes.add('Promotion');
        if (played.promotion !== 'q') {
          themes.add('Underpromotion');
          hasUnderpromotion = true;
        }
      }
      if (played.flags.includes('e')) themes.add('En Passant');
      if (played.flags.includes('k') || played.flags.includes('q')) {
        themes.add('Castling');
      }

      const givesCheck = sim.inCheck();
      if (!played.captured && !givesCheck && !played.promotion) {
        hasQuietMove = true;
        if (i === 0) hasFirstMoveQuiet = true;
      }

      // Fork detection: moved piece attacks >=2 valuable/king enemy targets
      const movedPiece = sim.get(played.to);
      if (movedPiece) {
        const attacks = getPieceAttacksFrom(sim, played.to, movedPiece);
        const valuableTargets = attacks.filter((sq) => {
          const t = sim.get(sq);
          if (!t || t.color !== oppColor) return false;
          return t.type === 'k' || (PIECE_VALUES[t.type] || 0) >= 3;
        });
        if (valuableTargets.length >= 2) {
          themes.add('Fork');
        }

        // Pin / Skewer detection
        const { pin, skewer } = detectPinOrSkewer(sim, played.to, movedPiece, oppColor);
        if (pin) themes.add('Pin');
        if (skewer) themes.add('Skewer');
      }

      // Double check / discovered check detection
      if (givesCheck && !beforeCheck) {
        // Count how many solver pieces attack the opponent's king
        let oppKingSq = null;
        const b = sim.board();
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = b[r][c];
            if (p && p.type === 'k' && p.color === oppColor) {
              oppKingSq = coordsToSquare(c, 7 - r);
            }
          }
        }
        if (oppKingSq) {
          let attackers = 0;
          let otherAttacker = false;
          for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
              const p = b[r][c];
              if (!p || p.color !== solverColor) continue;
              const sq = coordsToSquare(c, 7 - r);
              const atks = getPieceAttacksFrom(sim, sq, p);
              if (atks.includes(oppKingSq)) {
                attackers++;
                if (sq !== played.to) otherAttacker = true;
              }
            }
          }
          if (attackers >= 2) {
            themes.add('Double Check');
            themes.add('Discovered Attack');
          } else if (otherAttacker) {
            themes.add('Discovered Attack');
          }
        }
      }
    }
  }

  const endMaterial = getMaterialDiff(sim, solverColor);
  const endsInMate = sim.isCheckmate();

  if (minMidMaterial <= startMaterial - 2 && (endsInMate || endMaterial >= startMaterial + 1)) {
    hasSacrifice = true;
    themes.add('Sacrifice');
  }
  if (hasQuietMove && playerMoveCount >= 2) {
    themes.add('Quiet Move');
  }

  if (endsInMate) {
    themes.add('Checkmate (All)');
    if (playerMoveCount === 1) themes.add('Mate in 1');
    else if (playerMoveCount === 2) themes.add('Mate in 2');
    else if (playerMoveCount === 3) themes.add('Mate in 3');
    else if (playerMoveCount === 4) themes.add('Mate in 4');
    else if (playerMoveCount >= 5) themes.add('Mate in 5+');

    // Back Rank Mate / Smothered Mate detection
    const lastMove = verboseMoves[verboseMoves.length - 1];
    const matingPiece = lastMove ? sim.get(lastMove.to) : null;
    const b = sim.board();
    let kingSq = null;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = b[r][c];
        if (p && p.type === 'k' && p.color === oppColor) {
          kingSq = coordsToSquare(c, 7 - r);
        }
      }
    }
    if (kingSq && matingPiece) {
      const { f, r } = squareToCoords(kingSq);
      if (matingPiece.type === 'n') {
        let hasEmptyAdj = false;
        for (let df = -1; df <= 1; df++) {
          for (let dr = -1; dr <= 1; dr++) {
            if (df === 0 && dr === 0) continue;
            const adj = coordsToSquare(f + df, r + dr);
            if (adj && !sim.get(adj)) hasEmptyAdj = true;
          }
        }
        if (!hasEmptyAdj) themes.add('Smothered Mate');
      }
      if ((r === 0 || r === 7) && (matingPiece.type === 'r' || matingPiece.type === 'q')) {
        const frontR = r === 0 ? 1 : 6;
        let blockedByOwnPawns = 0;
        for (let df = -1; df <= 1; df++) {
          const sq = coordsToSquare(f + df, frontR);
          const p = sq ? sim.get(sq) : null;
          if (p && p.color === oppColor && p.type === 'p') blockedByOwnPawns++;
        }
        if (blockedByOwnPawns >= 2) themes.add('Back Rank Mate');
      }
    }
  } else {
    const netGain = endMaterial - startMaterial;
    if (netGain >= 4) themes.add('Crushing');
    else if (netGain >= 2) themes.add('Winning Advantage');
  }

  // Estimate initial Elo rating (refined dynamically as players solve/miss it)
  let rating = 850 + Math.min(playerMoveCount, 6) * 260;
  if (endsInMate && playerMoveCount === 1) rating = 820;
  if (hasFirstMoveQuiet) rating += 220;
  if (hasSacrifice) rating += 150;
  if (hasUnderpromotion) rating += 180;
  if (themes.has('Endgame')) rating += 80;
  if (themes.has('Back Rank Mate') && playerMoveCount <= 2) rating -= 110;
  if (themes.has('Smothered Mate')) rating += 90;

  rating = Math.max(650, Math.min(2350, Math.round(rating / 5) * 5));

  // Put most specific tactical themes first
  const priority = [
    'Smothered Mate',
    'Back Rank Mate',
    'Mate in 1',
    'Mate in 2',
    'Mate in 3',
    'Mate in 4',
    'Mate in 5+',
    'Double Check',
    'Discovered Attack',
    'Fork',
    'Pin',
    'Skewer',
    'Sacrifice',
    'Underpromotion',
    'Promotion',
    'Quiet Move',
    'En Passant',
    'Castling'
  ];
  const ordered = Array.from(themes).sort((a, b) => {
    const ia = priority.indexOf(a);
    const ib = priority.indexOf(b);
    if (ia === -1 && ib === -1) return 0;
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });

  return {
    themes: ordered.length > 0 ? ordered : ['Middlegame'],
    estimatedRating: rating
  };
}
