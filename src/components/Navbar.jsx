import React from 'react';
import {
  BarChart3,
  Crown,
  Database,
  LayoutDashboard,
  LogIn,
  LogOut,
  Puzzle,
  Timer,
  Trophy,
  User,
  UserPlus
} from 'lucide-react';

const NAV_ITEMS = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/puzzles', label: 'Puzzles', icon: Puzzle },
  { path: '/chesscom', label: 'Chess.com', icon: Crown },
  { path: '/game', label: 'Timed Game', icon: Timer },
  { path: '/stats', label: 'Stats', icon: BarChart3 },
  { path: '/leaderboard', label: 'Leaderboard', icon: Trophy }
];

export default function Navbar({
  currentPath,
  onNavigate,
  userProfile,
  dbStatus,
  onLogout
}) {
  return (
    <header className="topbar app-navbar">
      <div className="navbar-left">
        <button
          type="button"
          className="brand brand-btn"
          onClick={() => onNavigate('/')}
        >
          <div className="brand-mark">♞</div>
          <div>
            <h1>TacticsBoard</h1>
            <p className="brand-sub">Lichess Rated Chess Puzzles</p>
          </div>
        </button>

        <nav className="nav-links" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.path === '/'
                ? currentPath === '/'
                : currentPath === item.path ||
                  currentPath.startsWith(`${item.path}/`);
            return (
              <a
                key={item.path}
                href={item.path}
                className={`nav-link ${isActive ? 'active' : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(item.path);
                }}
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>
      </div>

      <div className="topbar-controls">
        {userProfile ? (
          <>
            <div className="profile-pill" title={userProfile.email}>
              <User size={14} />
              <span>{userProfile.username}</span>
            </div>

            <span
              className={`db-pill db-${dbStatus}`}
              title="Neon PostgreSQL sync status"
            >
              <Database size={13} />
              <span>{dbStatus === 'connected' ? 'DB Synced' : 'Offline'}</span>
            </span>

            <button
              type="button"
              className="btn-ghost btn-logout"
              onClick={onLogout}
              title="Sign out"
            >
              <LogOut size={15} />
              <span>Logout</span>
            </button>
          </>
        ) : (
          <>
            <div
              className="profile-pill guest-pill"
              title="Playing as Guest (progress saved in this browser)"
            >
              <User size={14} />
              <span>Guest</span>
            </div>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => onNavigate('/login')}
            >
              <LogIn size={15} />
              <span>Login</span>
            </button>
            <button
              type="button"
              className="btn-auth-register"
              onClick={() => onNavigate('/register')}
            >
              <UserPlus size={15} />
              <span>Register</span>
            </button>
          </>
        )}
      </div>
    </header>
  );
}
