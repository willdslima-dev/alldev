import React from 'react';
import {
  Home,
  Landmark,
  Plane,
  Anchor,
  Crosshair,
  Wrench,
  Shirt,
  Fuel,
  DollarSign,
  HeartPulse,
  Shield,
  Palette,
  Package,
  Mail,
  Sparkles,
  Zap,
  Wind,
  Navigation,
  Sun,
  Flag,
  Fish,
  HelpCircle,
  AlertTriangle,
  Target,
  Flame,
  ShieldCheck,
  Car,
  MapPin
} from 'lucide-react';

const ICON_COMPONENTS = {
  home: Home,
  landmark: Landmark,
  plane: Plane,
  anchor: Anchor,
  crosshair: Crosshair,
  wrench: Wrench,
  shirt: Shirt,
  fuel: Fuel,
  dollar: DollarSign,
  heart: HeartPulse,
  shield: Shield,
  palette: Palette,
  package: Package,
  mail: Mail,
  sparkles: Sparkles,
  zap: Zap,
  wind: Wind,
  navigation: Navigation,
  sun: Sun,
  flag: Flag,
  fish: Fish,
  help: HelpCircle,
  alert: AlertTriangle,
  target: Target,
  flame: Flame,
  shieldcheck: ShieldCheck,
  car: Car,
  custom: MapPin
};

export function CategoryIcon({ icon, size = 15, className = '' }) {
  const Comp = ICON_COMPONENTS[icon] || MapPin;
  return <Comp size={size} className={className} strokeWidth={2.2} />;
}

// Lightweight inline SVG glyphs for ultra-fast Leaflet divIcon pins
const MINI_SVG_PATHS = {
  home: '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5z"/>',
  landmark: '<path d="M3 21h18M5 21V10l7-6 7 6v11M9 21v-6h6v6"/>',
  plane: '<path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2l-1.3 1.3L10 12l-4 4-3-.5-1 1 4 2 2 4 1-1-.5-3 4-4 4.5 6.5 1.3-1.8z"/>',
  anchor: '<circle cx="12" cy="5" r="2.5"/><path d="M12 7.5V21M5 13c0 4 3.1 8 7 8s7-4 7-8M9 11h6"/>',
  crosshair: '<circle cx="12" cy="12" r="8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2-2 2.5-2.5z"/>',
  shirt: '<path d="M15 4l5 3-2 4-2-1v10H8V10l-2 1-2-4 5-3c1 1.5 5 1.5 6 0z"/>',
  fuel: '<rect x="5" y="4" width="10" height="16" rx="1"/><path d="M15 9h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V9l-3-3M7 7h6v4H7z"/>',
  dollar: '<path d="M12 2v20M16.5 7.5C16.5 5.6 14.5 4.5 12 4.5S7.5 5.8 7.5 8c0 4 9 2.5 9 7 0 2.4-2 4-4.5 4s-4.5-1.4-4.5-3.5"/>',
  heart: '<path d="M12 20.5s-7.5-4.7-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 3.1c0 5.5-7.5 10.2-7.5 10.2z"/>',
  shield: '<path d="M12 3l8 3.5v5.5c0 5-3.4 8.2-8 9.8-4.6-1.6-8-4.8-8-9.8V6.5L12 3z"/>',
  palette: '<circle cx="12" cy="12" r="9"/><circle cx="8.5" cy="10" r="1.3"/><circle cx="12" cy="7.5" r="1.3"/><circle cx="15.5" cy="10" r="1.3"/>',
  package: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  sparkles: '<path d="M12 3l2.2 6.3L20.5 12l-6.3 2.2L12 20.5l-2.2-6.3L3.5 12l6.3-2.7L12 3z"/>',
  zap: '<polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2"/>',
  wind: '<path d="M4 10h11a2.5 2.5 0 1 0-2.5-2.5M3 14h14.5a2.5 2.5 0 1 1-2.5 2.5"/>',
  navigation: '<polygon points="3 11 21 3 13 21 11 13 3 11"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/>',
  flag: '<path d="M5 21V4h11l-1.5 4L18 12H5"/>',
  fish: '<path d="M3 12s4-6 10-6c3.5 0 7 6 7 6s-3.5 6-7 6c-6 0-10-6-10-6zm0 0l-2-3v6l2-3z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 .5c0 2-2.5 2-2.5 4M12 17h.01"/>',
  alert: '<path d="M12 3L2 20h20L12 3zm0 6v5m0 3h.01"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
  flame: '<path d="M12 3c2 3.5 5 6 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4.5 2.5-6 .5 2 2 2.5 2.5 1-.2-2 .2-3.5 0-5z"/>',
  shieldcheck: '<path d="M12 3l8 3.5v5.5c0 5-3.4 8.2-8 9.8-4.6-1.6-8-4.8-8-9.8V6.5L12 3zm-3 9l2 2 4-4"/>',
  car: '<path d="M5 16l1.5-5h11L19 16H5zm-1 0h16v3H4v-3zm3 3v2m10-2v2"/>',
  custom: '<circle cx="12" cy="10" r="3.5"/><path d="M12 2a8 8 0 0 0-8 8c0 5.4 8 12 8 12s8-6.6 8-12a8 8 0 0 0-8-8z"/>'
};

export function createMapGeniePinHtml({ color, icon, isFound, isSelected, isCustom }) {
  const path = MINI_SVG_PATHS[icon] || MINI_SVG_PATHS.custom;
  const classes = [
    'mg-pin',
    isFound ? 'mg-pin--found' : '',
    isSelected ? 'mg-pin--selected' : '',
    isCustom ? 'mg-pin--custom' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return `
    <div class="${classes}" style="--pin-color: ${color};">
      <div class="mg-pin__head">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          ${path}
        </svg>
      </div>
      <div class="mg-pin__tip"></div>
      ${
        isFound
          ? `<span class="mg-pin__check" title="Found">
               <svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
                 <polyline points="3.5 8.5 6.5 11.5 12.5 4.5" />
               </svg>
             </span>`
          : ''
      }
    </div>
  `;
}
