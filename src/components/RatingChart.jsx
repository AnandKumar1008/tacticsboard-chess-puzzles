import React from 'react';

/**
 * Lightweight inline SVG sparkline showing the user's Elo rating trajectory.
 */
export default function RatingChart({ history }) {
  if (!history || history.length < 2) {
    return (
      <div className="chart-empty">
        Solve or attempt puzzles to see your rating trend
      </div>
    );
  }

  const recent = history.slice(-20);
  const width = 280;
  const height = 74;
  const padX = 8;
  const padY = 10;

  const minVal = Math.min(...recent) - 15;
  const maxVal = Math.max(...recent) + 15;
  const range = Math.max(1, maxVal - minVal);

  const points = recent.map((val, idx) => {
    const x = padX + (idx / (recent.length - 1)) * (width - padX * 2);
    const y = height - padY - ((val - minVal) / range) * (height - padY * 2);
    return { x, y, val };
  });

  const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPoints = `${points[0].x.toFixed(1)},${height - padY} ${polylinePoints} ${points[points.length - 1].x.toFixed(1)},${height - padY}`;

  const isUp = recent[recent.length - 1] >= recent[0];
  const strokeColor = isUp ? '#22c55e' : '#f43f5e';
  const last = points[points.length - 1];

  return (
    <div className="rating-chart-wrap">
      <svg viewBox={`0 0 ${width} ${height}`} className="rating-chart-svg" role="img" aria-label="Rating history chart">
        <defs>
          <linearGradient id="ratingAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <polygon points={areaPoints} fill="url(#ratingAreaGrad)" />
        <polyline
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polylinePoints}
        />
        <circle cx={last.x} cy={last.y} r="3.6" fill={strokeColor} stroke="#0f172a" strokeWidth="1.5" />
      </svg>
      <div className="chart-bounds">
        <span>Low: {Math.min(...recent)}</span>
        <span>Peak: {Math.max(...recent)}</span>
      </div>
    </div>
  );
}
