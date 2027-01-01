import React, { useMemo, useState } from 'react';
import ChessPiece from './ChessPiece';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export default function ChessBoard({
  chess,
  orientation = 'w',
  interactive = true,
  lastMove = null,
  hintSquares = [],
  wrongSquare = null,
  boardTheme = 'green',
  onMove
}) {
  const [selectedSquare, setSelectedSquare] = useState(null);
  const [pendingPromotion, setPendingPromotion] = useState(null);

  const board = chess.board();
  const turn = chess.turn();
  const inCheck = chess.inCheck();

  const kingInCheckSquare = useMemo(() => {
    if (!inCheck) return null;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = board[r][c];
        if (piece && piece.type === 'k' && piece.color === turn) {
          return `${FILES[c]}${RANKS[r]}`;
        }
      }
    }
    return null;
  }, [board, inCheck, turn]);

  const legalMovesForSelected = useMemo(() => {
    if (!selectedSquare || !interactive) return [];
    return chess.moves({ square: selectedSquare, verbose: true });
  }, [chess, selectedSquare, interactive]);

  const legalTargetMap = useMemo(() => {
    const map = new Map();
    for (const move of legalMovesForSelected) {
      map.set(move.to, move);
    }
    return map;
  }, [legalMovesForSelected]);

  const displayRanks = orientation === 'w' ? RANKS : [...RANKS].reverse();
  const displayFiles = orientation === 'w' ? FILES : [...FILES].reverse();

  function attemptMove(from, to) {
    if (!interactive) return;
    const moves = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (moves.length === 0) {
      return false;
    }

    const isPromotion = moves.some((m) => Boolean(m.promotion));
    if (isPromotion) {
      setPendingPromotion({ from, to, color: turn });
      setSelectedSquare(null);
      return true;
    }

    setSelectedSquare(null);
    onMove({ from, to });
    return true;
  }

  function handleSquareClick(square, piece) {
    if (!interactive || pendingPromotion) return;

    if (selectedSquare) {
      if (selectedSquare === square) {
        setSelectedSquare(null);
        return;
      }

      if (legalTargetMap.has(square)) {
        attemptMove(selectedSquare, square);
        return;
      }
    }

    if (piece && piece.color === turn) {
      setSelectedSquare(square);
    } else {
      setSelectedSquare(null);
    }
  }

  function handleDragStart(e, square, piece) {
    if (!interactive || !piece || piece.color !== turn || pendingPromotion) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData('text/plain', square);
    e.dataTransfer.effectAllowed = 'move';
    setSelectedSquare(square);
  }

  function handleDrop(e, targetSquare) {
    e.preventDefault();
    if (!interactive || pendingPromotion) return;
    const fromSquare = e.dataTransfer.getData('text/plain');
    if (fromSquare && fromSquare !== targetSquare) {
      const ok = attemptMove(fromSquare, targetSquare);
      if (!ok) {
        setSelectedSquare(null);
      }
    }
  }

  function handlePromotionSelect(pieceType) {
    if (!pendingPromotion) return;
    const { from, to } = pendingPromotion;
    setPendingPromotion(null);
    onMove({ from, to, promotion: pieceType });
  }

  return (
    <div className={`board-shell theme-${boardTheme}`}>
      <div className="chess-board" role="grid" aria-label="Chess puzzle board">
        {displayRanks.map((rank, rIdx) =>
          displayFiles.map((file, fIdx) => {
            const square = `${file}${rank}`;
            const boardRow = RANKS.indexOf(rank);
            const boardCol = FILES.indexOf(file);
            const piece = board[boardRow][boardCol];
            const isLight = (boardRow + boardCol) % 2 === 0;

            const isSelected = selectedSquare === square;
            const legalMove = legalTargetMap.get(square);
            const isLastFrom = lastMove?.from === square;
            const isLastTo = lastMove?.to === square;
            const isHint = hintSquares.includes(square);
            const isWrong = wrongSquare === square;
            const isKingCheck = kingInCheckSquare === square;

            const classes = [
              'square',
              isLight ? 'light' : 'dark',
              isSelected ? 'selected' : '',
              isLastFrom || isLastTo ? 'last-move' : '',
              isHint ? 'hint-square' : '',
              isWrong ? 'wrong-square' : '',
              isKingCheck ? 'check-square' : '',
              piece && interactive && piece.color === turn ? 'clickable' : ''
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <div
                key={square}
                className={classes}
                onClick={() => handleSquareClick(square, piece)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleDrop(e, square)}
                role="gridcell"
                aria-label={`${square}${piece ? ` ${piece.color === 'w' ? 'white' : 'black'} ${piece.type}` : ''}`}
              >
                {fIdx === 0 && <span className="coord rank-coord">{rank}</span>}
                {rIdx === 7 && <span className="coord file-coord">{file}</span>}

                {legalMove && !piece && <span className="legal-dot" />}
                {legalMove && piece && <span className="legal-ring" />}

                {piece && (
                  <div
                    className="piece-wrapper"
                    draggable={interactive && piece.color === turn && !pendingPromotion}
                    onDragStart={(e) => handleDragStart(e, square, piece)}
                  >
                    <ChessPiece type={piece.type} color={piece.color} />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {pendingPromotion && (
        <div className="promotion-overlay" role="dialog" aria-label="Choose promotion piece">
          <div className="promotion-card">
            <div className="promotion-title">Promote Pawn</div>
            <div className="promotion-options">
              {['q', 'r', 'b', 'n'].map((p) => (
                <button
                  key={p}
                  type="button"
                  className="promotion-btn"
                  onClick={() => handlePromotionSelect(p)}
                  title={`Promote to ${p.toUpperCase()}`}
                >
                  <ChessPiece type={p} color={pendingPromotion.color} />
                </button>
              ))}
            </div>
            <button
              type="button"
              className="promotion-cancel"
              onClick={() => setPendingPromotion(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
