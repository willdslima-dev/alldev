import React, { useEffect, useState } from 'react';
import {
  X,
  CheckCircle2,
  Circle,
  Share2,
  Crosshair,
  Award,
  StickyNote,
  Trash2,
  Check
} from 'lucide-react';
import { CATEGORY_MAP, REGIONS } from '../data/leonidaData';
import { CategoryIcon } from './CategoryIcons';

export default function LocationDrawer({
  location,
  isFound,
  personalNote,
  onToggleFound,
  onSavePersonalNote,
  onClose,
  onFocusMap,
  onDeleteCustom
}) {
  const [noteDraft, setNoteDraft] = useState(personalNote || '');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setNoteDraft(personalNote || '');
    setCopied(false);
  }, [location?.id, personalNote]);

  if (!location) return null;

  const isCustom = !!location.isCustom || location.category === 'custom';
  const cat = isCustom
    ? {
        name: 'Custom User Pin',
        color: location.color || '#ff4d9d',
        icon: 'custom',
        groupTitle: 'MY PINS'
      }
    : CATEGORY_MAP[location.category] || {
        name: 'Location',
        color: '#38bdf8',
        icon: 'landmark',
        groupTitle: 'LOCATIONS'
      };

  const regionObj = REGIONS.find((r) => r.id === location.region);
  const regionLabel = regionObj ? regionObj.name : 'State of Leonida';

  const handleCopyLink = () => {
    const url = new URL(window.location.href);
    if (!isCustom) {
      url.searchParams.set('loc', location.id);
    } else {
      url.searchParams.set('x', Math.round(location.coords[1]));
      url.searchParams.set('y', Math.round(location.coords[0]));
    }
    navigator.clipboard?.writeText(url.toString());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mg-detail-card" role="dialog" aria-label={location.title}>
      {/* Stylized Banner Header */}
      <div
        className="mg-detail-banner"
        style={{
          '--banner-accent': cat.color
        }}
      >
        <div className="mg-detail-banner-top">
          <span className="mg-detail-cat-chip" style={{ backgroundColor: cat.color }}>
            <CategoryIcon icon={cat.icon} size={13} />
            <span>{cat.name}</span>
          </span>

          <button
            type="button"
            className="mg-detail-close"
            onClick={onClose}
            aria-label="Close marker details"
          >
            <X size={17} />
          </button>
        </div>

        <h2 className="mg-detail-title">{location.title}</h2>
        <div className="mg-detail-subrow">
          <span>{regionLabel}</span>
          <span>•</span>
          <span>
            Coords: X {Math.round(location.coords[1])}, Y {Math.round(location.coords[0])}
          </span>
        </div>
      </div>

      {/* Body Content */}
      <div className="mg-detail-body">
        {/* Prominent MapGenie "Found" Toggle Bar */}
        {!isCustom && (
          <button
            type="button"
            className={`mg-found-toggle-btn ${isFound ? 'mg-found-toggle-btn--checked' : ''}`}
            onClick={() => onToggleFound(location.id)}
          >
            {isFound ? <CheckCircle2 size={18} /> : <Circle size={18} />}
            <span>{isFound ? 'Marked as Found' : 'Mark as Found'}</span>
          </button>
        )}

        {location.description && (
          <p className="mg-detail-desc">{location.description}</p>
        )}

        {location.reward && (
          <div className="mg-detail-reward">
            <Award size={16} className="mg-reward-icon" />
            <div>
              <span className="mg-reward-label">REWARD / INFO</span>
              <div className="mg-reward-text">{location.reward}</div>
            </div>
          </div>
        )}

        {/* Personal Note Box */}
        <div className="mg-note-box">
          <label className="mg-note-label" htmlFor="mg-personal-note">
            <StickyNote size={13} />
            <span>Personal Note (saved in browser)</span>
          </label>
          <textarea
            id="mg-personal-note"
            rows={2}
            value={noteDraft}
            placeholder="Add a reminder or tip for this spot..."
            onChange={(e) => {
              setNoteDraft(e.target.value);
              onSavePersonalNote(location.id, e.target.value);
            }}
            className="mg-note-textarea"
          />
        </div>

        {/* Utility Action Footer */}
        <div className="mg-detail-actions">
          <button type="button" className="mg-quick-btn" onClick={() => onFocusMap(location)}>
            <Crosshair size={14} />
            <span>Zoom In</span>
          </button>
          <button type="button" className="mg-quick-btn" onClick={handleCopyLink}>
            {copied ? <Check size={14} /> : <Share2 size={14} />}
            <span>{copied ? 'Link Copied!' : 'Share Link'}</span>
          </button>
          {isCustom && (
            <button
              type="button"
              className="mg-quick-btn mg-quick-btn--danger"
              onClick={() => onDeleteCustom(location.id)}
            >
              <Trash2 size={14} />
              <span>Delete Pin</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
