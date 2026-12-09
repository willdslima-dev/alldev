import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Map as MapIcon, SlidersHorizontal, Search, ListChecks, PlusCircle } from 'lucide-react';
import { CATEGORY_GROUPS, LOCATIONS, REGIONS } from './data/leonidaData';
import Sidebar from './components/Sidebar';
import LeonidaMapCanvas from './components/LeonidaMapCanvas';
import LocationDrawer from './components/LocationDrawer';
import CustomPinModal from './components/CustomPinModal';

const STORAGE_KEYS = {
  found: 'gta6_leonida_found_v1',
  categories: 'gta6_leonida_cats_v1',
  hideFound: 'gta6_leonida_hide_found_v1',
  style: 'gta6_leonida_map_style_v1',
  customPins: 'gta6_leonida_custom_pins_v1',
  notes: 'gta6_leonida_notes_v1'
};

const ALL_CATEGORY_IDS = CATEGORY_GROUPS.flatMap((g) => g.categories.map((c) => c.id));

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const mapInstanceRef = useRef(null);

  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 860);
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 860);
  const [activeTab, setActiveTab] = useState('categories');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeRegion, setActiveRegion] = useState('all');

  const [mapStyle, setMapStyle] = useState(() => loadJson(STORAGE_KEYS.style, 'atlas'));
  const [visibleCategories, setVisibleCategories] = useState(() =>
    loadJson(STORAGE_KEYS.categories, ALL_CATEGORY_IDS)
  );
  const [foundIds, setFoundIds] = useState(() => loadJson(STORAGE_KEYS.found, []));
  const [hideFound, setHideFound] = useState(() => loadJson(STORAGE_KEYS.hideFound, false));
  const [customMarkers, setCustomMarkers] = useState(() =>
    loadJson(STORAGE_KEYS.customPins, [])
  );
  const [personalNotes, setPersonalNotes] = useState(() => loadJson(STORAGE_KEYS.notes, {}));

  const [selectedLocation, setSelectedLocation] = useState(null);
  const [pendingCustomCoords, setPendingCustomCoords] = useState(null);

  // Responsive listener
  useEffect(() => {
    const onResize = () => {
      const mobile = window.innerWidth <= 860;
      setIsMobile(mobile);
      if (!mobile) {
        setSidebarOpen(true);
      } else {
        setSidebarOpen(false);
      }
      setTimeout(() => mapInstanceRef.current?.invalidateSize(), 150);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Persist user tracker state to localStorage
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.found, JSON.stringify(foundIds));
  }, [foundIds]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.categories, JSON.stringify(visibleCategories));
  }, [visibleCategories]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.hideFound, JSON.stringify(hideFound));
  }, [hideFound]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.style, JSON.stringify(mapStyle));
  }, [mapStyle]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.customPins, JSON.stringify(customMarkers));
  }, [customMarkers]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.notes, JSON.stringify(personalNotes));
  }, [personalNotes]);

  // Deep-link URL support (?loc=id or ?x=1400&y=700)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const locId = params.get('loc');
    const xParam = params.get('x');
    const yParam = params.get('y');

    const timer = setTimeout(() => {
      if (locId) {
        const match = LOCATIONS.find((l) => l.id === locId);
        if (match) {
          setSelectedLocation(match);
          setVisibleCategories((prev) =>
            prev.includes(match.category) ? prev : [...prev, match.category]
          );
          mapInstanceRef.current?.flyTo(match.coords, 2.2, { duration: 0.8 });
        }
      } else if (xParam && yParam) {
        const x = Number(xParam);
        const y = Number(yParam);
        if (!Number.isNaN(x) && !Number.isNaN(y)) {
          mapInstanceRef.current?.flyTo([y, x], 2, { duration: 0.8 });
        }
      }
    }, 350);

    return () => clearTimeout(timer);
  }, []);

  const handleToggleCategory = useCallback((catId) => {
    setVisibleCategories((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    );
  }, []);

  const handleToggleGroup = useCallback((groupId) => {
    const group = CATEGORY_GROUPS.find((g) => g.id === groupId);
    if (!group) return;
    const ids = group.categories.map((c) => c.id);
    setVisibleCategories((prev) => {
      const allVisible = ids.every((id) => prev.includes(id));
      if (allVisible) {
        return prev.filter((id) => !ids.includes(id));
      }
      return Array.from(new Set([...prev, ...ids]));
    });
  }, []);

  const handleShowAll = useCallback(() => setVisibleCategories(ALL_CATEGORY_IDS), []);
  const handleHideAll = useCallback(() => setVisibleCategories([]), []);

  const handleToggleFound = useCallback((locId) => {
    setFoundIds((prev) =>
      prev.includes(locId) ? prev.filter((id) => id !== locId) : [...prev, locId]
    );
  }, []);

  const handleSelectLocation = useCallback((item) => {
    setSelectedLocation(item);
    if (item && mapInstanceRef.current) {
      if (!item.isCustom && item.category) {
        setVisibleCategories((prev) =>
          prev.includes(item.category) ? prev : [...prev, item.category]
        );
      }
      const currentZoom = mapInstanceRef.current.getZoom();
      const targetZoom = Math.max(currentZoom, 1.75);
      mapInstanceRef.current.flyTo(item.coords, targetZoom, { duration: 0.55 });
    }
  }, []);

  const handleFocusLocation = useCallback((item) => {
    if (!item || !mapInstanceRef.current) return;
    mapInstanceRef.current.flyTo(item.coords, 2.75, { duration: 0.55 });
  }, []);

  const handleSelectRegion = useCallback(
    (regionId) => {
      setActiveRegion(regionId);
      const region = REGIONS.find((r) => r.id === regionId);
      if (!region || !mapInstanceRef.current) return;
      if (region.id === 'all') {
        mapInstanceRef.current.flyToBounds(
          [
            [90, 380],
            [1860, 1720]
          ],
          { duration: 0.7, padding: isMobile ? [16, 16] : [30, 30] }
        );
      } else {
        mapInstanceRef.current.flyTo(region.center, region.zoom, { duration: 0.7 });
      }
      if (isMobile) setSidebarOpen(false);
    },
    [isMobile]
  );

  const handleAddCustomAtCenter = useCallback(() => {
    const center = mapInstanceRef.current?.getCenter() || { lat: 920, lng: 1060 };
    setPendingCustomCoords([
      Math.max(0, Math.min(2000, Math.round(center.lat))),
      Math.max(0, Math.min(2000, Math.round(center.lng)))
    ]);
    if (isMobile) setSidebarOpen(false);
  }, [isMobile]);

  const handleSaveCustomPin = useCallback((newPin) => {
    setCustomMarkers((prev) => [newPin, ...prev]);
    setPendingCustomCoords(null);
    setSelectedLocation(newPin);
    mapInstanceRef.current?.flyTo(newPin.coords, Math.max(mapInstanceRef.current.getZoom(), 1.8), {
      duration: 0.5
    });
  }, []);

  const handleDeleteCustomMarker = useCallback((pinId) => {
    setCustomMarkers((prev) => prev.filter((m) => m.id !== pinId));
    setSelectedLocation((prev) => (prev?.id === pinId ? null : prev));
  }, []);

  const handleSavePersonalNote = useCallback((locId, text) => {
    setPersonalNotes((prev) => ({ ...prev, [locId]: text }));
  }, []);

  const handleResetProgress = useCallback(() => {
    if (window.confirm('Reset all Found markers in Leonida? Custom pins will be kept.')) {
      setFoundIds([]);
    }
  }, []);

  const handleExportData = useCallback(() => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      foundIds,
      customMarkers,
      personalNotes
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gta6-leonida-map-progress.json';
    a.click();
    URL.revokeObjectURL(url);
  }, [foundIds, customMarkers, personalNotes]);

  const handleImportData = useCallback((data) => {
    if (Array.isArray(data?.foundIds)) setFoundIds(data.foundIds);
    if (Array.isArray(data?.customMarkers)) setCustomMarkers(data.customMarkers);
    if (data?.personalNotes && typeof data.personalNotes === 'object') {
      setPersonalNotes(data.personalNotes);
    }
  }, []);

  // Mobile Bottom Bar actions
  const openMobileTab = (tabName) => {
    setSelectedLocation(null);
    if (tabName === 'search') {
      setSidebarOpen(true);
      setTimeout(() => {
        document.querySelector('.mg-search-input')?.focus();
      }, 120);
      return;
    }
    setSearchQuery('');
    setActiveTab(tabName);
    setSidebarOpen(true);
  };

  return (
    <div className="mg-app-shell">
      {/* Mobile Top Floating Region Bar */}
      {isMobile && (
        <div className="mg-mobile-topbar">
          <div className="mg-mobile-brand">
            <span className="mg-logo-badge mg-logo-badge--sm">VI</span>
            <strong>LEONIDA</strong>
          </div>
          <select
            value={activeRegion}
            onChange={(e) => handleSelectRegion(e.target.value)}
            className="mg-mobile-region-select"
            aria-label="Select region"
          >
            {REGIONS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Mobile Scrim when Bottom Sheet is Open */}
      {isMobile && sidebarOpen && (
        <div className="mg-mobile-scrim" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Left Sidebar (Desktop) / Slide-up Sheet (Smartphone) */}
      <Sidebar
        isOpen={sidebarOpen}
        onToggleOpen={() => {
          setSidebarOpen((v) => !v);
          setTimeout(() => mapInstanceRef.current?.invalidateSize(), 260);
        }}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        visibleCategories={visibleCategories}
        onToggleCategory={handleToggleCategory}
        onToggleGroup={handleToggleGroup}
        onShowAll={handleShowAll}
        onHideAll={handleHideAll}
        hideFound={hideFound}
        onToggleHideFound={() => setHideFound((v) => !v)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        locations={LOCATIONS}
        foundIds={foundIds}
        onSelectLocation={handleSelectLocation}
        activeRegion={activeRegion}
        onSelectRegion={handleSelectRegion}
        customMarkers={customMarkers}
        onAddCustomAtCenter={handleAddCustomAtCenter}
        onDeleteCustomMarker={handleDeleteCustomMarker}
        onResetProgress={handleResetProgress}
        onExportData={handleExportData}
        onImportData={handleImportData}
        isMobile={isMobile}
        onCloseMobileSheet={() => setSidebarOpen(false)}
      />

      {/* Interactive Leaflet Map Canvas */}
      <LeonidaMapCanvas
        mapStyle={mapStyle}
        onChangeMapStyle={setMapStyle}
        locations={LOCATIONS}
        customMarkers={customMarkers}
        visibleCategories={visibleCategories}
        foundIds={foundIds}
        hideFound={hideFound}
        selectedLocation={selectedLocation}
        onSelectLocation={handleSelectLocation}
        onRequestCustomPin={setPendingCustomCoords}
        mapInstanceRef={mapInstanceRef}
        isMobile={isMobile}
      />

      {/* Right / Bottom Selected Location Card */}
      <LocationDrawer
        location={selectedLocation}
        isFound={selectedLocation ? foundIds.includes(selectedLocation.id) : false}
        personalNote={selectedLocation ? personalNotes[selectedLocation.id] || '' : ''}
        onToggleFound={handleToggleFound}
        onSavePersonalNote={handleSavePersonalNote}
        onClose={() => setSelectedLocation(null)}
        onFocusMap={handleFocusLocation}
        onDeleteCustom={handleDeleteCustomMarker}
      />

      {/* Custom Pin Creation Modal */}
      <CustomPinModal
        coords={pendingCustomCoords}
        onClose={() => setPendingCustomCoords(null)}
        onSave={handleSaveCustomPin}
      />

      {/* Smartphone Bottom Navigation Bar */}
      {isMobile && (
        <nav className="mg-mobile-bottom-nav" aria-label="Mobile Navigation">
          <button
            type="button"
            className={`mg-mob-nav-btn ${!sidebarOpen ? 'mg-mob-nav-btn--active' : ''}`}
            onClick={() => setSidebarOpen(false)}
          >
            <MapIcon size={18} />
            <span>Map</span>
          </button>
          <button
            type="button"
            className={`mg-mob-nav-btn ${
              sidebarOpen && activeTab === 'categories' && !searchQuery
                ? 'mg-mob-nav-btn--active'
                : ''
            }`}
            onClick={() => openMobileTab('categories')}
          >
            <SlidersHorizontal size={18} />
            <span>Filters</span>
          </button>
          <button
            type="button"
            className={`mg-mob-nav-btn ${
              sidebarOpen && searchQuery ? 'mg-mob-nav-btn--active' : ''
            }`}
            onClick={() => openMobileTab('search')}
          >
            <Search size={18} />
            <span>Search</span>
          </button>
          <button
            type="button"
            className={`mg-mob-nav-btn ${
              sidebarOpen && activeTab === 'progress' && !searchQuery
                ? 'mg-mob-nav-btn--active'
                : ''
            }`}
            onClick={() => openMobileTab('progress')}
          >
            <ListChecks size={18} />
            <span>Tracker</span>
          </button>
          <button
            type="button"
            className="mg-mob-nav-btn mg-mob-nav-btn--accent"
            onClick={handleAddCustomAtCenter}
          >
            <PlusCircle size={18} />
            <span>+ Pin</span>
          </button>
        </nav>
      )}
    </div>
  );
}
