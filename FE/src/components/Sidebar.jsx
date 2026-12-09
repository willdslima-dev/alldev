import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  Eye,
  EyeOff,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Download,
  Upload,
  RotateCcw,
  Plus,
  Trash2,
  Compass,
  Layers,
  ListChecks,
  Bookmark
} from 'lucide-react';
import { CATEGORY_GROUPS, CATEGORY_MAP, REGIONS } from '../data/leonidaData';
import { CategoryIcon } from './CategoryIcons';

export default function Sidebar({
  isOpen,
  onToggleOpen,
  activeTab,
  onTabChange,
  visibleCategories,
  onToggleCategory,
  onToggleGroup,
  onShowAll,
  onHideAll,
  hideFound,
  onToggleHideFound,
  searchQuery,
  onSearchChange,
  locations,
  foundIds,
  onSelectLocation,
  activeRegion,
  onSelectRegion,
  customMarkers,
  onAddCustomAtCenter,
  onDeleteCustomMarker,
  onResetProgress,
  onExportData,
  onImportData,
  isMobile,
  onCloseMobileSheet
}) {
  const [collapsedGroups, setCollapsedGroups] = useState({});
  const fileInputRef = useRef(null);

  // Count locations per category
  const categoryCounts = useMemo(() => {
    const counts = {};
    for (const loc of locations) {
      counts[loc.category] = (counts[loc.category] || 0) + 1;
    }
    return counts;
  }, [locations]);

  // Trackable progress summary
  const progressStats = useMemo(() => {
    const trackableLocations = locations.filter((l) => CATEGORY_MAP[l.category]?.trackable);
    const total = trackableLocations.length;
    const found = trackableLocations.filter((l) => foundIds.includes(l.id)).length;
    const percent = total > 0 ? Math.round((found / total) * 100) : 0;

    const byCategory = CATEGORY_GROUPS.flatMap((g) => g.categories)
      .filter((c) => c.trackable)
      .map((c) => {
        const catLocs = locations.filter((l) => l.category === c.id);
        const catFound = catLocs.filter((l) => foundIds.includes(l.id)).length;
        return {
          ...c,
          total: catLocs.length,
          found: catFound,
          percent: catLocs.length > 0 ? Math.round((catFound / catLocs.length) * 100) : 0
        };
      });

    return { total, found, percent, byCategory };
  }, [locations, foundIds]);

  // Instant search results
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const allItems = [
      ...locations.map((l) => ({ ...l, isCustom: false })),
      ...customMarkers.map((m) => ({ ...m, category: 'custom', isCustom: true }))
    ];
    return allItems
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          (item.description && item.description.toLowerCase().includes(q)) ||
          (CATEGORY_MAP[item.category]?.name || 'Custom Pin').toLowerCase().includes(q) ||
          (item.region && item.region.replace('-', ' ').toLowerCase().includes(q))
      )
      .slice(0, 25);
  }, [searchQuery, locations, customMarkers]);

  const toggleGroupCollapse = (groupId) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result);
        onImportData(parsed);
      } catch {
        alert('Invalid backup JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <>
      <aside
        className={`mg-sidebar ${isOpen ? 'mg-sidebar--open' : 'mg-sidebar--closed'} ${
          isMobile ? 'mg-sidebar--mobile' : ''
        }`}
        aria-label="Map Filters and Progress Tracker"
      >
        {/* Mobile Drag Handle & Close Header */}
        {isMobile && (
          <div className="mg-mobile-sheet-top">
            <div className="mg-mobile-pill" />
            <button
              type="button"
              className="mg-icon-btn mg-mobile-close"
              onClick={onCloseMobileSheet}
              aria-label="Close panel"
            >
              <X size={18} />
            </button>
          </div>
        )}

        {/* Brand Header */}
        <div className="mg-header">
          <div className="mg-brand-row">
            <div className="mg-logo-badge">VI</div>
            <div className="mg-brand-titles">
              <span className="mg-game-kicker">GRAND THEFT AUTO VI</span>
              <h1 className="mg-map-title">LEONIDA INTERACTIVE MAP</h1>
            </div>
          </div>

          {/* Region Selector Strip */}
          <div className="mg-region-select-wrap">
            <Compass size={14} className="mg-region-icon" />
            <select
              value={activeRegion}
              onChange={(e) => onSelectRegion(e.target.value)}
              className="mg-region-select"
              aria-label="Jump to Leonida region"
            >
              {REGIONS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} — {r.subtitle}
                </option>
              ))}
            </select>
          </div>

          {/* Search Input */}
          <div className="mg-search-box">
            <Search size={15} className="mg-search-icon" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search Leonida locations, stunts, art..."
              className="mg-search-input"
            />
            {searchQuery && (
              <button
                type="button"
                className="mg-search-clear"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Instant Search Dropdown Overlay when typing */}
        {searchQuery.trim().length > 0 ? (
          <div className="mg-scroll-body">
            <div className="mg-section-label">
              SEARCH RESULTS ({searchResults.length})
            </div>
            {searchResults.length === 0 ? (
              <div className="mg-empty-state">
                No markers matched &ldquo;{searchQuery}&rdquo;.
              </div>
            ) : (
              <div className="mg-search-list">
                {searchResults.map((item) => {
                  const cat = CATEGORY_MAP[item.category] || {
                    name: 'Custom Note',
                    color: item.color || '#ff4d9d',
                    icon: 'custom'
                  };
                  const isFound = foundIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="mg-search-item"
                      onClick={() => {
                        onSelectLocation(item);
                        if (isMobile) onCloseMobileSheet();
                      }}
                    >
                      <span
                        className="mg-cat-dot"
                        style={{ backgroundColor: cat.color }}
                      >
                        <CategoryIcon icon={cat.icon} size={12} />
                      </span>
                      <div className="mg-search-item-meta">
                        <span className="mg-search-item-title">{item.title}</span>
                        <span className="mg-search-item-sub">
                          {cat.name}
                          {item.region ? ` • ${item.region.replace('-', ' ')}` : ''}
                        </span>
                      </div>
                      {isFound && (
                        <CheckCircle2 size={15} className="mg-found-badge-icon" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Navigation Tabs inside Sidebar */}
            <div className="mg-tabs">
              <button
                type="button"
                className={`mg-tab ${activeTab === 'categories' ? 'mg-tab--active' : ''}`}
                onClick={() => onTabChange('categories')}
              >
                <Layers size={14} />
                <span>Categories</span>
              </button>
              <button
                type="button"
                className={`mg-tab ${activeTab === 'progress' ? 'mg-tab--active' : ''}`}
                onClick={() => onTabChange('progress')}
              >
                <ListChecks size={14} />
                <span>Tracker ({progressStats.percent}%)</span>
              </button>
              <button
                type="button"
                className={`mg-tab ${activeTab === 'notes' ? 'mg-tab--active' : ''}`}
                onClick={() => onTabChange('notes')}
              >
                <Bookmark size={14} />
                <span>Pins ({customMarkers.length})</span>
              </button>
            </div>

            {/* TAB 1: CATEGORIES TREE (Signature MapGenie Layout) */}
            {activeTab === 'categories' && (
              <>
                <div className="mg-quick-bar">
                  <button type="button" className="mg-quick-btn" onClick={onShowAll}>
                    <Eye size={13} />
                    <span>Show All</span>
                  </button>
                  <button type="button" className="mg-quick-btn" onClick={onHideAll}>
                    <EyeOff size={13} />
                    <span>Hide All</span>
                  </button>
                  <button
                    type="button"
                    className={`mg-quick-btn ${hideFound ? 'mg-quick-btn--active' : ''}`}
                    onClick={onToggleHideFound}
                    title="Hide markers already marked as Found"
                  >
                    <CheckCircle2 size={13} />
                    <span>Hide Found</span>
                  </button>
                </div>

                <div className="mg-scroll-body">
                  {CATEGORY_GROUPS.map((group) => {
                    const isCollapsed = !!collapsedGroups[group.id];
                    const allGroupVisible = group.categories.every((c) =>
                      visibleCategories.includes(c.id)
                    );
                    return (
                      <div key={group.id} className="mg-group">
                        <div className="mg-group-header">
                          <button
                            type="button"
                            className="mg-group-collapse-btn"
                            onClick={() => toggleGroupCollapse(group.id)}
                          >
                            {isCollapsed ? (
                              <ChevronRight size={14} />
                            ) : (
                              <ChevronDown size={14} />
                            )}
                            <span>{group.title}</span>
                          </button>
                          <button
                            type="button"
                            className="mg-group-toggle-all"
                            onClick={() => onToggleGroup(group.id)}
                          >
                            {allGroupVisible ? 'Hide' : 'Show'}
                          </button>
                        </div>

                        {!isCollapsed && (
                          <div className="mg-cat-grid">
                            {group.categories.map((cat) => {
                              const isVisible = visibleCategories.includes(cat.id);
                              const count = categoryCounts[cat.id] || 0;
                              return (
                                <button
                                  key={cat.id}
                                  type="button"
                                  className={`mg-cat-pill ${
                                    isVisible ? 'mg-cat-pill--on' : 'mg-cat-pill--off'
                                  }`}
                                  onClick={() => onToggleCategory(cat.id)}
                                >
                                  <span
                                    className="mg-cat-dot"
                                    style={{
                                      backgroundColor: isVisible ? cat.color : '#374151'
                                    }}
                                  >
                                    <CategoryIcon icon={cat.icon} size={12} />
                                  </span>
                                  <span className="mg-cat-name">{cat.name}</span>
                                  <span className="mg-cat-count">{count}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* TAB 2: PROGRESS TRACKER */}
            {activeTab === 'progress' && (
              <div className="mg-scroll-body">
                <div className="mg-progress-hero">
                  <div className="mg-progress-hero-top">
                    <div>
                      <span className="mg-progress-kicker">100% COMPLETION CHECKLIST</span>
                      <div className="mg-progress-numbers">
                        <strong>{progressStats.found}</strong> / {progressStats.total} Found
                      </div>
                    </div>
                    <div className="mg-progress-pct">{progressStats.percent}%</div>
                  </div>
                  <div className="mg-progress-bar-track">
                    <div
                      className="mg-progress-bar-fill"
                      style={{ width: `${progressStats.percent}%` }}
                    />
                  </div>
                </div>

                <div className="mg-backup-row">
                  <button type="button" className="mg-quick-btn" onClick={onExportData}>
                    <Download size={13} />
                    <span>Export Save</span>
                  </button>
                  <button
                    type="button"
                    className="mg-quick-btn"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={13} />
                    <span>Import Save</span>
                  </button>
                  <button
                    type="button"
                    className="mg-quick-btn mg-quick-btn--danger"
                    onClick={onResetProgress}
                  >
                    <RotateCcw size={13} />
                    <span>Reset</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json"
                    style={{ display: 'none' }}
                    onChange={handleImportFile}
                  />
                </div>

                <div className="mg-tracker-list">
                  {progressStats.byCategory.map((cat) => (
                    <div key={cat.id} className="mg-tracker-row">
                      <div className="mg-tracker-row-head">
                        <div className="mg-tracker-cat">
                          <span
                            className="mg-cat-dot"
                            style={{ backgroundColor: cat.color }}
                          >
                            <CategoryIcon icon={cat.icon} size={11} />
                          </span>
                          <span>{cat.name}</span>
                        </div>
                        <span className="mg-tracker-fraction">
                          {cat.found} / {cat.total}
                        </span>
                      </div>
                      <div className="mg-tracker-mini-bar">
                        <div
                          className="mg-tracker-mini-fill"
                          style={{
                            width: `${cat.percent}%`,
                            backgroundColor: cat.color
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 3: CUSTOM USER PINS / NOTES */}
            {activeTab === 'notes' && (
              <div className="mg-scroll-body">
                <div className="mg-notes-intro">
                  <p>
                    Right-click (or long-press on mobile) anywhere on the Leonida map to drop a
                    personal marker, or click below:
                  </p>
                  <button
                    type="button"
                    className="mg-primary-btn"
                    onClick={onAddCustomAtCenter}
                  >
                    <Plus size={15} />
                    <span>Drop Custom Pin at Map Center</span>
                  </button>
                </div>

                {customMarkers.length === 0 ? (
                  <div className="mg-empty-state">
                    No custom pins saved yet. Drop pins to track vehicle spawns, stash spots, or
                    personal reminders!
                  </div>
                ) : (
                  <div className="mg-search-list">
                    {customMarkers.map((m) => (
                      <div key={m.id} className="mg-custom-pin-item">
                        <button
                          type="button"
                          className="mg-custom-pin-main"
                          onClick={() => {
                            onSelectLocation({ ...m, category: 'custom', isCustom: true });
                            if (isMobile) onCloseMobileSheet();
                          }}
                        >
                          <span
                            className="mg-cat-dot"
                            style={{ backgroundColor: m.color || '#ff4d9d' }}
                          >
                            <CategoryIcon icon="custom" size={12} />
                          </span>
                          <div className="mg-search-item-meta">
                            <span className="mg-search-item-title">{m.title}</span>
                            <span className="mg-search-item-sub">
                              [{Math.round(m.coords[1])}, {Math.round(m.coords[0])}]
                              {m.description ? ` • ${m.description}` : ''}
                            </span>
                          </div>
                        </button>
                        <button
                          type="button"
                          className="mg-icon-btn mg-delete-pin-btn"
                          onClick={() => onDeleteCustomMarker(m.id)}
                          title="Delete pin"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </aside>

      {/* Desktop MapGenie Sidebar Collapse Handle */}
      {!isMobile && (
        <button
          type="button"
          className={`mg-sidebar-toggle ${isOpen ? 'mg-sidebar-toggle--open' : ''}`}
          onClick={onToggleOpen}
          title={isOpen ? 'Collapse Sidebar' : 'Expand Sidebar'}
          aria-label={isOpen ? 'Collapse Sidebar' : 'Expand Sidebar'}
        >
          {isOpen ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
        </button>
      )}
    </>
  );
}
