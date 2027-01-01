/**
 * Curated tactical chess puzzles spanning ratings 650 to 2050.
 * Every FEN and UCI move sequence is verified with chess.js.
 *
 * Fields:
 * - id: unique puzzle identifier
 * - title: descriptive name (revealed after solving or on demand)
 * - rating: Elo difficulty rating
 * - fen: starting FEN position (player to move)
 * - solution: array of UCI moves [playerMove1, opponentReply1, playerMove2, ...]
 * - themes: tactical motifs
 * - hint: gentle textual hint if requested
 */
export const PUZZLES = [
  {
    id: 'P01',
    title: 'Back Rank Strike',
    rating: 650,
    fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    solution: ['d1d8'],
    themes: ['Mate in 1', 'Back Rank'],
    hint: 'Black’s king is trapped behind its own pawns on the 8th rank.'
  },
  {
    id: 'P02',
    title: 'Scholar’s Finale',
    rating: 700,
    fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    solution: ['h5f7'],
    themes: ['Mate in 1', 'Opening Trap'],
    hint: 'Look at the vulnerable f7 square attacked by both queen and bishop.'
  },
  {
    id: 'P03',
    title: 'Corridor Punishment',
    rating: 750,
    fen: '2r3k1/R4ppp/8/8/8/8/5PPP/6K1 b - - 0 1',
    solution: ['c8c1'],
    themes: ['Mate in 1', 'Back Rank'],
    hint: 'White’s rook abandoned the first rank.'
  },
  {
    id: 'P04',
    title: 'Diagonal Battery',
    rating: 800,
    fen: 'r4rk1/ppp2ppp/8/8/6Q1/8/PBP2PPP/5RK1 w - - 0 1',
    solution: ['g4g7'],
    themes: ['Mate in 1', 'Battery'],
    hint: 'The bishop on b2 supports a decisive queen capture.'
  },
  {
    id: 'P05',
    title: 'Royal Family Fork',
    rating: 850,
    fen: 'r3kb1r/pp1ppppp/8/1N1q4/8/8/PPP2PPP/R3K2R w KQkq - 0 1',
    solution: ['b5c7', 'e8d8', 'c7d5'],
    themes: ['Knight Fork', 'Winning Material'],
    hint: 'Your knight can attack the king, queen, and rook simultaneously.'
  },
  {
    id: 'P06',
    title: 'Corner Smother',
    rating: 900,
    fen: '6rk/6pp/8/4N3/8/8/6PP/6K1 w - - 0 1',
    solution: ['e5f7'],
    themes: ['Mate in 1', 'Smothered Mate'],
    hint: 'The black king has no escape squares around h8.'
  },
  {
    id: 'P07',
    title: 'Eighth-Rank Skewer',
    rating: 950,
    fen: '4k2q/3pp3/5p2/8/8/8/6PP/R5K1 w - - 0 1',
    solution: ['a1a8', 'e8f7', 'a8h8'],
    themes: ['Skewer', 'Endgame'],
    hint: 'Check the king along the back rank to win the queen behind it.'
  },
  {
    id: 'P08',
    title: 'Absolute Pin',
    rating: 1000,
    fen: '4k3/3p1ppp/4q3/8/8/8/5PPP/R4K2 w - - 0 1',
    solution: ['a1e1', 'e6e1', 'f1e1'],
    themes: ['Pin', 'Winning Material'],
    hint: 'Pin the black queen to its king on the e-file.'
  },
  {
    id: 'P09',
    title: 'Arabian Mate',
    rating: 1050,
    fen: '7k/R7/5N2/8/8/8/6PP/6K1 w - - 0 1',
    solution: ['a7h7'],
    themes: ['Mate in 1', 'Arabian Mate'],
    hint: 'The knight on f6 covers g8 and supports the rook on h7.'
  },
  {
    id: 'P10',
    title: 'Back Rank Sacrifice',
    rating: 1100,
    fen: '2r3k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1',
    solution: ['e2e8', 'c8e8', 'e1e8'],
    themes: ['Mate in 2', 'Back Rank', 'Queen Sacrifice'],
    hint: 'Clear the e8 defender with a forcing queen check.'
  },
  {
    id: 'P11',
    title: 'First Rank Breakthrough',
    rating: 1150,
    fen: '4r1k1/5ppp/8/8/8/4q3/5PPP/2R3K1 b - - 0 1',
    solution: ['e3e1', 'c1e1', 'e8e1'],
    themes: ['Mate in 2', 'Back Rank', 'Queen Sacrifice'],
    hint: 'Sacrifice the queen on e1 to deflect White’s sole defender.'
  },
  {
    id: 'P12',
    title: 'Morphy’s Opera Finale',
    rating: 1250,
    fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16',
    solution: ['b3b8', 'd7b8', 'd1d8'],
    themes: ['Mate in 2', 'Queen Sacrifice', 'Classic Game'],
    hint: 'Deflect the knight on d7 so your rook can deliver mate on d8.'
  },
  {
    id: 'P13',
    title: 'Smothered Sacrifice',
    rating: 1320,
    fen: '4r2k/6pp/7N/8/8/1Q6/6PP/6K1 w - - 0 1',
    solution: ['b3g8', 'e8g8', 'h6f7'],
    themes: ['Mate in 2', 'Smothered Mate', 'Queen Sacrifice'],
    hint: 'Force the black rook onto g8 so the king is completely boxed in.'
  },
  {
    id: 'P14',
    title: 'Anastasia’s Mate',
    rating: 1380,
    fen: '5rk1/4Nppp/8/7Q/8/2R5/6PP/6K1 w - - 0 1',
    solution: ['h5h7', 'g8h7', 'c3h3'],
    themes: ['Mate in 2', 'Anastasia’s Mate', 'Queen Sacrifice'],
    hint: 'Pull the black king onto the h-file where your rook can swing over.'
  },
  {
    id: 'P15',
    title: 'Boden’s Mate',
    rating: 1450,
    fen: '2kr4/pp1n4/2n5/8/5B2/5Q2/PPP5/2K2B2 w - - 0 1',
    solution: ['f3c6', 'b7c6', 'f1a6'],
    themes: ['Mate in 2', 'Boden’s Mate', 'Queen Sacrifice'],
    hint: 'Open the a6–c8 diagonal by sacrificing your queen on c6.'
  },
  {
    id: 'P16',
    title: 'Pinned Pawn Fork',
    rating: 1500,
    fen: '6k1/5ppp/6q1/4n3/8/8/2Q2PPP/4R1K1 b - - 0 1',
    solution: ['e5f3', 'g1h1', 'f3e1'],
    themes: ['Pin', 'Knight Fork'],
    hint: 'The g2 pawn is pinned to the king by your queen on g6.'
  },
  {
    id: 'P17',
    title: 'Légal’s Mate',
    rating: 1560,
    fen: 'r2qkb1r/ppp2ppp/2np4/4N3/2B1P3/2N5/PPPP1PPP/R1BbK2R w KQkq - 0 6',
    solution: ['c4f7', 'e8e7', 'c3d5'],
    themes: ['Mate in 2', 'Opening Trap', 'Minor Piece Mate'],
    hint: 'Drive the black king to e7 with a bishop check, then leap in with your knight.'
  },
  {
    id: 'P18',
    title: 'Knight Underpromotion',
    rating: 1620,
    fen: '8/2q1P1kp/3b1p2/8/8/8/5PPP/6K1 w - - 0 1',
    solution: ['e7e8n', 'g7f7', 'e8c7'],
    themes: ['Underpromotion', 'Knight Fork'],
    hint: 'Promoting to a queen lets Black counterattack—promote with check instead.'
  },
  {
    id: 'P19',
    title: 'Damiano’s Mate',
    rating: 1680,
    fen: '5rk1/5pp1/6P1/8/8/8/7R/3Q2K1 w - - 0 1',
    solution: ['h2h8', 'g8h8', 'd1h5', 'h8g8', 'h5h7'],
    themes: ['Mate in 3', 'Rook Sacrifice', 'Damiano’s Mate'],
    hint: 'Sacrifice the rook on h8 to clear the h-file for your queen.'
  },
  {
    id: 'P20',
    title: 'Philidor’s Legacy',
    rating: 1750,
    fen: '5rk1/5Npp/8/8/8/1Q6/6PP/6K1 w - - 0 1',
    solution: ['f7h6', 'g8h8', 'b3g8', 'f8g8', 'h6f7'],
    themes: ['Mate in 3', 'Double Check', 'Smothered Mate'],
    hint: 'Start with a double check that forces the king into the corner.'
  },
  {
    id: 'P21',
    title: 'Twin Rook Overpower',
    rating: 1800,
    fen: '4r1k1/5ppp/8/8/8/4q3/5PPP/2R1R1K1 b - - 0 1',
    solution: ['e3e1', 'c1e1', 'e8e1'],
    themes: ['Mate in 2', 'Back Rank', 'Deflection'],
    hint: 'Capture on e1 with check to overload White’s back-rank rooks.'
  },
  {
    id: 'P22',
    title: 'Discovered Queen Win',
    rating: 1860,
    fen: 'r1b2rk1/ppp2ppp/2n5/3q4/8/2PB4/PP3PPP/R2Q1RK1 w - - 0 1',
    solution: ['d3h7', 'g8h7', 'd1d5'],
    themes: ['Discovered Attack', 'Winning Material'],
    hint: 'Your bishop can move with check and uncover your queen’s attack on d5.'
  },
  {
    id: 'P23',
    title: 'Back-Rank Cascade',
    rating: 1920,
    fen: '3qr1k1/5ppp/8/8/2Q5/1B6/5PPP/3RR1K1 w - - 0 1',
    solution: ['c4f7', 'g8h8', 'e1e8', 'd8e8', 'f7e8'],
    themes: ['Mate in 3', 'Rook Sacrifice', 'Back Rank'],
    hint: 'Hit f7 with check first to lock the king in the corner, then invade e8.'
  },
  {
    id: 'P24',
    title: 'Inverted Philidor',
    rating: 1980,
    fen: '6k1/6pp/1q6/8/8/8/5nPP/5RK1 b - - 0 1',
    solution: ['f2h3', 'g1h1', 'b6g1', 'f1g1', 'h3f2'],
    themes: ['Mate in 3', 'Double Check', 'Smothered Mate'],
    hint: 'Use a double check from the knight and queen to set up a smothered mate.'
  },
  {
    id: 'P25',
    title: 'Attraction Royal Fork',
    rating: 2050,
    fen: '6kr/5pp1/3q4/4N3/8/8/5PP1/6KR w - - 0 1',
    solution: ['h1h8', 'g8h8', 'e5f7', 'h8g8', 'f7d6'],
    themes: ['Attraction', 'Rook Sacrifice', 'Knight Fork'],
    hint: 'Lure the black king onto h8 so your knight can fork king and queen on f7.'
  }
];
