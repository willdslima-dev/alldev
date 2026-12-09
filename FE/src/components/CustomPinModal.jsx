import React, { useState } from 'react';
import { X, MapPin } from 'lucide-react';

const PIN_COLORS = [
  '#ff4d9d',
  '#00e5ff',
  '#22c55e',
  '#f59e0b',
  '#a855f7',
  '#ef4444'
];

export default function CustomPinModal({ coords, onClose, onSave }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#ff4d9d');

  if (!coords) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave({
      id: `custom-${Date.now()}`,
      title: title.trim(),
      description: description.trim(),
      color,
      coords,
      category: 'custom',
      isCustom: true
    });
  };

  return (
    <div className="mg-modal-backdrop" onClick={onClose}>
      <div className="mg-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mg-modal-header">
          <div className="mg-modal-title-row">
            <MapPin size={17} style={{ color }} />
            <h3>Add Custom Map Pin</h3>
          </div>
          <button type="button" className="mg-icon-btn" onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mg-modal-form">
          <div className="mg-coord-readout-pill">
            Coordinates: X {Math.round(coords[1])}, Y {Math.round(coords[0])}
          </div>

          <label className="mg-field-label">
            Pin Title *
            <input
              type="text"
              required
              autoFocus
              maxLength={60}
              placeholder="e.g., Rare Infernus Spawn, Hidden Stash..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mg-modal-input"
            />
          </label>

          <label className="mg-field-label">
            Notes (optional)
            <textarea
              rows={3}
              maxLength={240}
              placeholder="Add details, time of day, or instructions..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mg-modal-input"
            />
          </label>

          <div className="mg-field-label">
            Pin Color
            <div className="mg-color-swatches">
              {PIN_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`mg-color-swatch ${color === c ? 'mg-color-swatch--selected' : ''}`}
                  style={{ backgroundColor: c }}
                  onClick={() => setColor(c)}
                  aria-label={`Select color ${c}`}
                />
              ))}
            </div>
          </div>

          <div className="mg-modal-footer">
            <button type="button" className="mg-quick-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="mg-primary-btn">
              Save Custom Pin
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
