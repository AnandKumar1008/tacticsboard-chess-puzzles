import React, { useEffect, useMemo, useRef, useState } from 'react';
import ChessPiece from './ChessPiece';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function getSquareCenter(square, orientation) {
  const fileIdx = FILES.indexOf(square[0]);
  const rankIdx = RANKS.indexOf(square[1]);
  if (fileIdx === -1 || rankIdx === -1) return null;
  const col = orientation === 'w' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'w' ? rankIdx : 7 - rankIdx;
  return {
    x: col * 100 + 50,
    y: row * 100 + 50
  };
}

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

  // Interactive right-click annotations (like Chess.com / Lichess)
  const [markedSquares, setMarkedSquares] = useState([]);
  const [arrows, setArrows] = useState([]);
  const rightDragStartRef = useRef(null);

  const fenKey = chess.fen();

  // Clear annotations & selection whenever the board position changes
  useEffect(() => {
    setSelectedSquare(null);
    setPendingPromotion(null);
    setMarkedSquares([]);
    setArrows([]);
    rightDragStartRef.current = null;
  }, [fenKey]);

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

  function clearDrawings() {
    if (markedSquares.length > 0) setMarkedSquares([]);
    if (arrows.length > 0) setArrows([]);
  }

  function attemptMove(from, to) {
    if (!interactive) return false;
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
    clearDrawings();
    onMove({ from, to });
    return true;
  }

  function handleSquareClick(square, piece) {
    clearDrawings();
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

  function handleMouseDown(e, square) {
    if (e.button === 2) {
      rightDragStartRef.current = square;
    }
  }

  function handleMouseUp(e, square) {
    if (e.button !== 2) return;
    const startSq = rightDragStartRef.current;
    rightDragStartRef.current = null;
    if (!startSq) return;

    if (startSq === square) {
      // Toggle right-click square highlight
      setMarkedSquares((prev) =>
        prev.includes(square)
          ? prev.filter((s) => s !== square)
          : [...prev, square]
      );
    } else {
      // Toggle right-click drag calculation arrow
      const key = `${startSq}-${square}`;
      setArrows((prev) =>
        prev.some((a) => a.key === key)
          ? prev.filter((a) => a.key !== key)
          : [...prev, { key, from: startSq, to: square }]
      );
    }
  }

  function handleDragStart(e, square, piece) {
    clearDrawings();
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
    clearDrawings();
    onMove({ from, to, promotion: pieceType });
  }

  return (
    <div
      className={`board-shell theme-${boardTheme}`}
      onContextMenu={(e) => e.preventDefault()}
    >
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
            const isMarked = markedSquares.includes(square);

            const classes = [
              'square',
              isLight ? 'light' : 'dark',
              isSelected ? 'selected' : '',
              isLastFrom || isLastTo ? 'last-move' : '',
              isHint ? 'hint-square' : '',
              isWrong ? 'wrong-square' : '',
              isKingCheck ? 'check-square' : '',
              isMarked ? 'marked-square' : '',
              piece && interactive && piece.color === turn ? 'clickable' : ''
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <div
                key={square}
                className={classes}
                onClick={() => handleSquareClick(square, piece)}
                onMouseDown={(e) => handleMouseDown(e, square)}
                onMouseUp={(e) => handleMouseUp(e, square)}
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

        {arrows.length > 0 && (
          <svg
            className="board-arrows-layer"
            viewBox="0 0 800 800"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <marker
                id="tactics-arrow-head"
                markerWidth="4.2"
                markerHeight="4.2"
                refX="2.4"
                refY="2.1"
                orient="auto"
              >
                <polygon points="0 0, 4.2 2.1, 0 4.2" fill="rgba(245, 158, 11, 0.85)" />
              </marker>
            </defs>
            {arrows.map((arrow) => {
              const fromPt = getSquareCenter(arrow.from, orientation);
              const toPt = getSquareCenter(arrow.to, orientation);
              if (!fromPt || !toPt) return null;
              const dx = toPt.x - fromPt.x;
              const dy = toPt.y - fromPt.y;
              const len = Math.hypot(dx, dy) || 1;
              const startX = fromPt.x + (dx / len) * 18;
              const startY = fromPt.y + (dy / len) * 18;
              const endX = toPt.x - (dx / len) * 26;
              const endY = toPt.y - (dy / len) * 26;
              return (
                <line
                  key={arrow.key}
                  x1={startX}
                  y1={startY}
                  x2={endX}
                  y2={endY}
                  stroke="rgba(245, 158, 11, 0.82)"
                  strokeWidth="15"
                  strokeLinecap="round"
                  markerEnd="url(#tactics-arrow-head)"
                />
              );
            })}
          </svg>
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
          </div>
        </div>
      )}
    </div>
  );
}
