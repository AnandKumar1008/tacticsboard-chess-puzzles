import React, { useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  ShieldAlert,
  User,
  UserPlus
} from 'lucide-react';
import { loginUser, registerUser } from '../utils/api';

export default function AuthScreen({
  onAuthenticated,
  initialMode = 'login',
  onCancel = null
}) {
  const [mode, setMode] = useState(initialMode); // 'login' | 'register'
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
    setPassword('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const data =
        mode === 'register'
          ? await registerUser({ username, email, password })
          : await loginUser({ email, password });

      onAuthenticated(data);
    } catch (err) {
      setError(err.message || 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        {onCancel && (
          <button
            type="button"
            className="btn-ghost auth-back-btn"
            onClick={onCancel}
          >
            <ArrowLeft size={14} />
            <span>Continue as Guest</span>
          </button>
        )}

        <div className="auth-brand">
          <div className="brand-mark">♞</div>
          <div>
            <h1>TacticsBoard</h1>
            <p className="brand-sub">Rated Chess Puzzle Trainer</p>
          </div>
        </div>

        <div className="auth-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => switchMode('login')}
          >
            <LogIn size={15} />
            <span>Login</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
            onClick={() => switchMode('register')}
          >
            <UserPlus size={15} />
            <span>Register</span>
          </button>
        </div>

        <div className="auth-heading">
          <h2>{mode === 'login' ? 'Welcome back' : 'Create your chess profile'}</h2>
          <p>
            {mode === 'login'
              ? 'Sign in with your email and password to continue your rated puzzle session.'
              : 'Register to create your profile and track your Elo rating, streaks, and puzzle history.'}
          </p>
        </div>

        {error && (
          <div className="auth-error" role="alert">
            <ShieldAlert size={16} />
            <span>{error}</span>
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === 'register' && (
            <label className="auth-field">
              <span>Username</span>
              <div className="auth-input-wrap">
                <User size={16} />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. GrandmasterAnand"
                  required
                  minLength={2}
                  maxLength={32}
                  autoComplete="username"
                />
              </div>
            </label>
          )}

          <label className="auth-field">
            <span>Email Address</span>
            <div className="auth-input-wrap">
              <Mail size={16} />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                autoComplete="email"
              />
            </div>
          </label>

          <label className="auth-field">
            <span>Password</span>
            <div className="auth-input-wrap">
              <Lock size={16} />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === 'register' ? 'At least 6 characters' : 'Enter your password'
                }
                required
                minLength={6}
                autoComplete={
                  mode === 'register' ? 'new-password' : 'current-password'
                }
              />
              <button
                type="button"
                className="pwd-toggle"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          <button type="submit" className="auth-submit" disabled={submitting}>
            {submitting
              ? mode === 'login'
                ? 'Signing in...'
                : 'Creating profile...'
              : mode === 'login'
              ? 'Sign In'
              : 'Create Account'}
          </button>
        </form>

        <div className="auth-footer">
          {mode === 'login' ? (
            <p>
              New to TacticsBoard?{' '}
              <button
                type="button"
                className="auth-link"
                onClick={() => switchMode('register')}
              >
                Create an account
              </button>
            </p>
          ) : (
            <p>
              Already have an account?{' '}
              <button
                type="button"
                className="auth-link"
                onClick={() => switchMode('login')}
              >
                Sign in instead
              </button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
