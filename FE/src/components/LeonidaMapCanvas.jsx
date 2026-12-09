import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Plus, Minus, Maximize2, RotateCcw, MapPin } from 'lucide-react';
import { MAP_BOUNDS, CATEGORY_MAP } from '../data/leonidaData';
import { buildLeonidaSvgDataUrl } from './LeonidaMapSvg';
import { createMapGeniePinHtml } from './CategoryIcons';

const MAP_STYLES = [
  { id: 'atlas', label: 'Atlas' },
  { id: 'satellite', label: 'Satellite' },
  { id: 'dark', label: 'Vice Night' }
];

export default function LeonidaMapCanvas({
  mapStyle,
  onChangeMapStyle,
  locations,
  customMarkers,
  visibleCategories,
  foundIds,
  hideFound,
  selectedLocation,
  onSelectLocation,
  onRequestCustomPin,
  mapInstanceRef,
  isMobile
}) {
  const containerRef = useRef(null);
  const overlayRef = useRef(null);
  const markersLayerRef = useRef(null);
  const [cursorCoords, setCursorCoords] = useState([920, 1060]);

  const svgUrl = useMemo(() => buildLeonidaSvgDataUrl(mapStyle), [mapStyle]);

  // Initialize Leaflet CRS.Simple Map once
  useEffect(() => {
    if (!containerRef.current || mapInstanceRef.current) return;

    const map = L.map(containerRef.current, {
      crs: L.CRS.Simple,
      minZoom: -1.4,
      maxZoom: 3.25,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      zoomControl: false,
      attributionControl: false,
      maxBounds: [
        [-350, -350],
        [2350, 2350]
      ],
      maxBoundsViscosity: 0.85,
      wheelPxPerZoomLevel: 90
    });

    const initialOverlay = L.imageOverlay(svgUrl, MAP_BOUNDS, {
      interactive: false
    }).addTo(map);
    overlayRef.current = initialOverlay;

    const markersLayer = L.layerGroup().addTo(map);
    markersLayerRef.current = markersLayer;

    // Fit bounds nicely depending on screen aspect ratio
    map.fitBounds(
      [
        [90, 380],
        [1860, 1720]
      ],
      { padding: isMobile ? [16, 16] : [30, 30] }
    );

    map.on('mousemove', (e) => {
      const y = Math.max(0, Math.min(2000, Math.round(e.latlng.lat)));
      const x = Math.max(0, Math.min(2000, Math.round(e.latlng.lng)));
      setCursorCoords([y, x]);
    });

    // Right-click (desktop) or long-press (mobile contextmenu) to drop a custom pin
    map.on('contextmenu', (e) => {
      const y = Math.max(0, Math.min(2000, Math.round(e.latlng.lat)));
      const x = Math.max(0, Math.min(2000, Math.round(e.latlng.lng)));
      onRequestCustomPin([y, x]);
    });

    // Clicking empty map closes active selection
    map.on('click', () => {
      onSelectLocation(null);
    });

    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap SVG overlay cleanly when Map Style changes
  useEffect(() => {
    if (!overlayRef.current) return;
    overlayRef.current.setUrl(svgUrl);
  }, [svgUrl]);

  // Render filtered markers & custom user pins
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    const filteredOfficial = locations.filter((loc) => {
      if (!visibleCategories.includes(loc.category)) return false;
      if (hideFound && foundIds.includes(loc.id)) return false;
      return true;
    });

    const allToRender = [
      ...filteredOfficial.map((l) => ({ ...l, isCustom: false })),
      ...customMarkers.map((m) => ({ ...m, isCustom: true }))
    ];

    for (const item of allToRender) {
      const isCustom = item.isCustom;
      const cat = isCustom
        ? { color: item.color || '#ff4d9d', icon: 'custom', name: 'Custom Pin' }
        : CATEGORY_MAP[item.category] || { color: '#38bdf8', icon: 'landmark', name: 'Location' };

      const isFound = foundIds.includes(item.id);
      const isSelected = selectedLocation?.id === item.id;

      const divIcon = L.divIcon({
        className: 'mg-leaflet-div-icon',
        html: createMapGeniePinHtml({
          color: cat.color,
          icon: cat.icon,
          isFound,
          isSelected,
          isCustom
        }),
        iconSize: [30, 38],
        iconAnchor: [15, 36],
        tooltipAnchor: [0, -34]
      });

      const marker = L.marker(item.coords, {
        icon: divIcon,
        zIndexOffset: isSelected ? 1000 : isFound ? -100 : 10
      });

      if (!isMobile) {
        marker.bindTooltip(
          `<div class="mg-pin-tooltip"><strong>${item.title}</strong><span>${cat.name}${
            isFound ? ' • Found ✓' : ''
          }</span></div>`,
          {
            direction: 'top',
            opacity: 1,
            className: 'mg-leaflet-tooltip'
          }
        );
      }

      marker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        onSelectLocation(item);
      });

      marker.addTo(layer);
    }
  }, [
    locations,
    customMarkers,
    visibleCategories,
    foundIds,
    hideFound,
    selectedLocation,
    isMobile,
    onSelectLocation
  ]);

  const handleZoomIn = () => mapInstanceRef.current?.zoomIn(0.6);
  const handleZoomOut = () => mapInstanceRef.current?.zoomOut(0.6);
  const handleResetBounds = () => {
    mapInstanceRef.current?.flyToBounds(
      [
        [90, 380],
        [1860, 1720]
      ],
      { duration: 0.65, padding: isMobile ? [16, 16] : [30, 30] }
    );
  };

  const handleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  };

  const handleDropPinCenter = () => {
    const center = mapInstanceRef.current?.getCenter();
    if (!center) return;
    onRequestCustomPin([
      Math.max(0, Math.min(2000, Math.round(center.lat))),
      Math.max(0, Math.min(2000, Math.round(center.lng)))
    ]);
  };

  return (
    <div className={`mg-map-stage mg-map-stage--${mapStyle}`}>
      <div ref={containerRef} className="mg-leaflet-container" />

      {/* Top-Right Map Style Layer Switcher (Atlas / Satellite / Night) */}
      <div className="mg-layer-switcher" role="group" aria-label="Map Layer Style">
        {MAP_STYLES.map((st) => (
          <button
            key={st.id}
            type="button"
            className={`mg-layer-btn ${mapStyle === st.id ? 'mg-layer-btn--active' : ''}`}
            onClick={() => onChangeMapStyle(st.id)}
          >
            {st.label}
          </button>
        ))}
      </div>

      {/* Bottom-Right Map Controls Toolbar */}
      <div className="mg-map-controls">
        <button
          type="button"
          className="mg-ctrl-btn"
          onClick={handleDropPinCenter}
          title="Drop Custom Pin"
          aria-label="Drop Custom Pin"
        >
          <MapPin size={17} />
        </button>
        <button
          type="button"
          className="mg-ctrl-btn"
          onClick={handleZoomIn}
          title="Zoom In"
          aria-label="Zoom In"
        >
          <Plus size={18} />
        </button>
        <button
          type="button"
          className="mg-ctrl-btn"
          onClick={handleZoomOut}
          title="Zoom Out"
          aria-label="Zoom Out"
        >
          <Minus size={18} />
        </button>
        <button
          type="button"
          className="mg-ctrl-btn"
          onClick={handleResetBounds}
          title="Reset Leonida View"
          aria-label="Reset Leonida View"
        >
          <RotateCcw size={16} />
        </button>
        {!isMobile && (
          <button
            type="button"
            className="mg-ctrl-btn"
            onClick={handleFullscreen}
            title="Toggle Fullscreen"
            aria-label="Toggle Fullscreen"
          >
            <Maximize2 size={16} />
          </button>
        )}
      </div>

      {/* Bottom-Left Coordinate Readout (Desktop) */}
      {!isMobile && (
        <div className="mg-coords-pill">
          <span>LEONIDA</span>
          <strong>
            X: {cursorCoords[1]} • Y: {cursorCoords[0]}
          </strong>
          <span className="mg-coords-hint">Right-click map to add pin</span>
        </div>
      )}
    </div>
  );
}
