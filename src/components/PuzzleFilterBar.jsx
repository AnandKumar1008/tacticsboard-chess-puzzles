import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Filter, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import {
  PUZZLE_THEME_GROUPS,
  RATING_PRESETS,
  getThemeMeta
} from '../data/themes';

export default function PuzzleFilterBar({ filters, onApplyFilters, onResetFilters }) {
  const [open, setOpen] = useState(false);
  const [themeSearch, setThemeSearch] = useState('');
  const [draft, setDraft] = useState(filters);
  const popoverRef = useRef(null);

  useEffect(() => {
    setDraft(filters);
  }, [filters]);

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(e) {
      if (popoverRef.current && !popoverRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [open]);

  const filteredGroups = useMemo(() => {
    const q = themeSearch.trim().toLowerCase();
    if (!q) return PUZZLE_THEME_GROUPS;
    return PUZZLE_THEME_GROUPS.map((group) => ({
      ...group,
      themes: group.themes.filter(
        (t) =>
          t.label.toLowerCase().includes(q) ||
          t.key.toLowerCase().includes(q) ||
          (t.aliases || []).some((a) => a.toLowerCase().includes(q))
      )
    })).filter((g) => g.themes.length > 0);
  }, [themeSearch]);

  const activeCount =
    (filters.themeEnabled && filters.theme ? 1 : 0) +
    (filters.ratingEnabled ? 1 : 0);

  const activeThemeLabel =
    filters.themeEnabled && filters.theme
      ? getThemeMeta(filters.theme)?.label || filters.theme
      : null;

  function handleApply(e) {
    e?.preventDefault();
    let minVal = Math.max(400, Math.min(3000, Math.round(Number(draft.minRating) || 800)));
    let maxVal = Math.max(400, Math.min(3000, Math.round(Number(draft.maxRating) || 1800)));
    if (minVal > maxVal) {
      [minVal, maxVal] = [maxVal, minVal];
    }
    onApplyFilters({
      themeEnabled: Boolean(draft.themeEnabled && draft.theme),
      theme: draft.theme || 'fork',
      ratingEnabled: Boolean(draft.ratingEnabled),
      minRating: minVal,
      maxRating: maxVal
    });
    setOpen(false);
  }

  function handleReset() {
    onResetFilters();
    setThemeSearch('');
    setOpen(false);
  }

  return (
    <div className="filter-bar-wrap" ref={popoverRef}>
      <button
        type="button"
        className={`btn-ghost btn-compact filter-trigger-btn ${
          activeCount > 0 ? 'filter-active' : ''
        }`}
        onClick={() => setOpen((v) => !v)}
        title="Filter puzzles by theme and rating range"
      >
        <SlidersHorizontal size={14} />
        <span>Filters</span>
        {activeCount > 0 && <span className="filter-count-badge">{activeCount}</span>}
      </button>

      {activeCount > 0 && (
        <div className="active-filter-chip" title="Active puzzle filters">
          <Filter size={11} />
          <span>
            {[
              activeThemeLabel,
              filters.ratingEnabled
                ? `${filters.minRating}–${filters.maxRating}`
                : null
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <button
            type="button"
            className="active-filter-clear"
            onClick={handleReset}
            title="Clear filters"
            aria-label="Clear puzzle filters"
          >
            <X size={11} />
          </button>
        </div>
      )}

      {open && (
        <form className="filter-popover" onSubmit={handleApply}>
          <div className="filter-popover-head">
            <span className="filter-popover-title">
              <SlidersHorizontal size={14} /> Puzzle Filters
            </span>
            <button
              type="button"
              className="filter-close-btn"
              onClick={() => setOpen(false)}
              aria-label="Close filters"
            >
              <X size={14} />
            </button>
          </div>

          <div className="filter-section">
            <label className="filter-check-row">
              <input
                type="checkbox"
                checked={draft.themeEnabled}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    themeEnabled: e.target.checked,
                    theme: prev.theme || 'fork'
                  }))
                }
              />
              <span className="filter-section-label">Filter by Theme</span>
            </label>

            <div className={`filter-controls ${!draft.themeEnabled ? 'dimmed' : ''}`}>
              <div className="filter-search-box">
                <Search size={13} />
                <input
                  type="text"
                  placeholder="Search themes (Fork, Pin, Mate in 2...)"
                  value={themeSearch}
                  onChange={(e) => setThemeSearch(e.target.value)}
                  onFocus={() =>
                    setDraft((prev) => ({ ...prev, themeEnabled: true }))
                  }
                />
              </div>

              <select
                className="filter-theme-select"
                value={draft.theme || 'fork'}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    themeEnabled: true,
                    theme: e.target.value
                  }))
                }
              >
                {filteredGroups.map((group) => (
                  <optgroup key={group.category} label={group.category}>
                    {group.themes.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>

          <div className="filter-section">
            <label className="filter-check-row">
              <input
                type="checkbox"
                checked={draft.ratingEnabled}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    ratingEnabled: e.target.checked
                  }))
                }
              />
              <span className="filter-section-label">Filter by Rating Range [Min, Max]</span>
            </label>

            <div className={`filter-controls ${!draft.ratingEnabled ? 'dimmed' : ''}`}>
              <div className="rating-range-inputs">
                <label className="range-input-box">
                  <span>Min</span>
                  <input
                    type="number"
                    min={400}
                    max={3000}
                    step={50}
                    value={draft.minRating}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        ratingEnabled: true,
                        minRating: e.target.value
                      }))
                    }
                  />
                </label>
                <span className="range-dash">—</span>
                <label className="range-input-box">
                  <span>Max</span>
                  <input
                    type="number"
                    min={400}
                    max={3000}
                    step={50}
                    value={draft.maxRating}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        ratingEnabled: true,
                        maxRating: e.target.value
                      }))
                    }
                  />
                </label>
              </div>

              <div className="rating-presets-row">
                {RATING_PRESETS.map((preset) => {
                  const isSelected =
                    draft.ratingEnabled &&
                    Number(draft.minRating) === preset.min &&
                    Number(draft.maxRating) === preset.max;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      className={`preset-chip ${isSelected ? 'active' : ''}`}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          ratingEnabled: true,
                          minRating: preset.min,
                          maxRating: preset.max
                        }))
                      }
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="filter-popover-actions">
            <button
              type="button"
              className="btn-secondary btn-compact"
              onClick={handleReset}
            >
              <RotateCcw size={13} />
              <span>Clear</span>
            </button>
            <button type="submit" className="btn-primary btn-compact">
              <Check size={14} />
              <span>Apply Filter</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
