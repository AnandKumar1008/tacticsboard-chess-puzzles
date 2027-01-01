/**
 * Comprehensive Chess.com & Lichess puzzle themes catalog.
 * `key` matches the Lichess Public Puzzle API `angle` query parameter.
 * `aliases` allows matching both Lichess formatted tags and local curated puzzle tags.
 */
export const PUZZLE_THEME_GROUPS = [
  {
    category: 'Checkmates',
    themes: [
      { key: 'mate', label: 'Checkmate (All)', aliases: ['Checkmate', 'Mate'] },
      { key: 'mateIn1', label: 'Mate in 1', aliases: ['Mate in 1'] },
      { key: 'mateIn2', label: 'Mate in 2', aliases: ['Mate in 2'] },
      { key: 'mateIn3', label: 'Mate in 3', aliases: ['Mate in 3'] },
      { key: 'mateIn4', label: 'Mate in 4', aliases: ['Mate in 4'] },
      { key: 'mateIn5', label: 'Mate in 5+', aliases: ['Mate in 5', 'Mate in 5+'] },
      { key: 'backRankMate', label: 'Back Rank Mate', aliases: ['Back Rank Mate', 'Back Rank'] },
      { key: 'smotheredMate', label: 'Smothered Mate', aliases: ['Smothered Mate'] },
      { key: 'arabianMate', label: 'Arabian Mate', aliases: ['Arabian Mate'] },
      { key: 'anastasiaMate', label: 'Anastasia’s Mate', aliases: ['Anastasia’s Mate', "Anastasia's Mate", 'Anastasia Mate'] },
      { key: 'bodenMate', label: 'Boden’s Mate', aliases: ['Boden’s Mate', "Boden's Mate", 'Boden Mate'] },
      { key: 'hookMate', label: 'Hook Mate', aliases: ['Hook Mate'] },
      { key: 'dovetailMate', label: 'Dovetail Mate', aliases: ['Dovetail Mate'] },
      { key: 'doubleBishopMate', label: 'Double Bishop Mate', aliases: ['Double Bishop Mate'] }
    ]
  },
  {
    category: 'Tactical Motifs',
    themes: [
      { key: 'fork', label: 'Fork', aliases: ['Fork', 'Knight Fork', 'Double Attack'] },
      { key: 'pin', label: 'Pin', aliases: ['Pin', 'Absolute Pin'] },
      { key: 'skewer', label: 'Skewer', aliases: ['Skewer'] },
      { key: 'discoveredAttack', label: 'Discovered Attack', aliases: ['Discovered Attack', 'Discovered Check'] },
      { key: 'doubleCheck', label: 'Double Check', aliases: ['Double Check'] },
      { key: 'deflection', label: 'Deflection', aliases: ['Deflection'] },
      { key: 'attraction', label: 'Attraction / Decoy', aliases: ['Attraction', 'Attraction / Decoy', 'Decoy'] },
      { key: 'interference', label: 'Interference', aliases: ['Interference'] },
      { key: 'clearance', label: 'Clearance', aliases: ['Clearance'] },
      { key: 'intermezzo', label: 'Zwischenzug / Intermezzo', aliases: ['Intermezzo', 'Zwischenzug', 'Zwischenzug / Intermezzo'] },
      { key: 'xRayAttack', label: 'X-Ray Attack', aliases: ['X-Ray Attack', 'X Ray Attack'] },
      { key: 'trappedPiece', label: 'Trapped Piece', aliases: ['Trapped Piece'] },
      { key: 'hangingPiece', label: 'Hanging Piece', aliases: ['Hanging Piece'] },
      { key: 'capturingDefender', label: 'Removing the Defender', aliases: ['Capturing Defender', 'Removing the Defender'] },
      { key: 'sacrifice', label: 'Sacrifice', aliases: ['Sacrifice', 'Queen Sacrifice', 'Exchange Sacrifice'] },
      { key: 'quietMove', label: 'Quiet Move', aliases: ['Quiet Move'] },
      { key: 'zugzwang', label: 'Zugzwang', aliases: ['Zugzwang'] },
      { key: 'defensiveMove', label: 'Defensive Move', aliases: ['Defensive Move', 'Defense'] },
      { key: 'exposedKing', label: 'Exposed King', aliases: ['Exposed King'] },
      { key: 'kingsideAttack', label: 'Kingside Attack', aliases: ['Kingside Attack'] },
      { key: 'queensideAttack', label: 'Queenside Attack', aliases: ['Queenside Attack'] }
    ]
  },
  {
    category: 'Special Moves & Game Phases',
    themes: [
      { key: 'promotion', label: 'Promotion', aliases: ['Promotion', 'Pawn Promotion'] },
      { key: 'underPromotion', label: 'Underpromotion', aliases: ['Underpromotion', 'Under Promotion'] },
      { key: 'enPassant', label: 'En Passant', aliases: ['En Passant'] },
      { key: 'castling', label: 'Castling', aliases: ['Castling'] },
      { key: 'opening', label: 'Opening', aliases: ['Opening', 'Opening Trap'] },
      { key: 'middlegame', label: 'Middlegame', aliases: ['Middlegame'] },
      { key: 'endgame', label: 'Endgame', aliases: ['Endgame'] },
      { key: 'pawnEndgame', label: 'Pawn Endgame', aliases: ['Pawn Endgame'] },
      { key: 'rookEndgame', label: 'Rook Endgame', aliases: ['Rook Endgame'] },
      { key: 'queenEndgame', label: 'Queen Endgame', aliases: ['Queen Endgame'] },
      { key: 'bishopEndgame', label: 'Bishop Endgame', aliases: ['Bishop Endgame'] },
      { key: 'knightEndgame', label: 'Knight Endgame', aliases: ['Knight Endgame'] },
      { key: 'crushing', label: 'Crushing', aliases: ['Crushing'] },
      { key: 'advantage', label: 'Winning Advantage', aliases: ['Winning Advantage', 'Advantage', 'Winning Material'] }
    ]
  }
];

export const ALL_PUZZLE_THEMES = PUZZLE_THEME_GROUPS.flatMap((g) =>
  g.themes.map((t) => ({ ...t, category: g.category }))
);

export const THEME_BY_KEY = Object.fromEntries(
  ALL_PUZZLE_THEMES.map((t) => [t.key, t])
);

export const THEME_LABEL_MAP = Object.fromEntries(
  ALL_PUZZLE_THEMES.map((t) => [t.key, t.label])
);

export const RATING_PRESETS = [
  { label: '600–1000', min: 600, max: 1000 },
  { label: '1000–1400', min: 1000, max: 1400 },
  { label: '1400–1800', min: 1400, max: 1800 },
  { label: '1800–2200', min: 1800, max: 2200 },
  { label: '2200–3000', min: 2200, max: 3000 }
];

export function getThemeMeta(key) {
  if (!key) return null;
  return THEME_BY_KEY[key] || null;
}

export function getThemeAliasesLower(key) {
  const meta = getThemeMeta(key);
  if (!meta) return [];
  const set = new Set([
    meta.key.toLowerCase(),
    meta.label.toLowerCase(),
    ...(meta.aliases || []).map((a) => a.toLowerCase())
  ]);
  return Array.from(set);
}

export function puzzleMatchesTheme(puzzle, themeKey) {
  if (!themeKey) return true;
  const aliases = getThemeAliasesLower(themeKey);
  if (aliases.length === 0) return true;
  const tags = Array.isArray(puzzle?.themes) ? puzzle.themes : [];
  return tags.some((tag) => {
    const lower = String(tag).toLowerCase();
    return aliases.includes(lower);
  });
}
