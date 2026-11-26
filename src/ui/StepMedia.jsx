import React from 'react';
import { placedMediaIds, stepMediaStyle } from '../courses/stepMedia.js';
import Prose from './Prose.jsx';

/** One picture. Built from spans so it can sit inside a paragraph, exactly where the author put it. */
export function PlacedMedia({ item, onPointerDownResize, selected = false, onSelect }) {
  if (!item?.url) return null;
  const frame = { borderRadius: `${item.radius}px` };
  const media = item.kind === 'video'
    ? <video src={item.url} style={frame} controls={item.controls} autoPlay={item.autoplay} loop={item.loop} muted={item.muted} playsInline preload="metadata" />
    : <img src={item.url} alt={item.alt || ''} style={frame} loading="lazy" draggable={false} />;
  return (
    <span
      className={`placed-media layout-${item.layout} ${item.border ? 'has-border' : ''} ${item.shadow ? 'has-shadow' : ''} ${selected ? 'is-selected' : ''} ${onSelect ? 'is-editable' : ''}`}
      style={stepMediaStyle(item)}
      onClick={onSelect ? event => { event.stopPropagation(); onSelect(item.id); } : undefined}
      contentEditable={false}
    >
      <span className="placed-media-frame" style={frame}>{media}
        {onPointerDownResize && selected && <span className="resize-handle" role="presentation" onPointerDown={event => onPointerDownResize(event, item)} title="Drag to resize" />}
      </span>
      {item.caption && <span className="placed-media-caption" dir="auto">{item.caption}</span>}
    </span>
  );
}

/**
 * Explanation text with its pictures: each picture renders at its [[img:id]] marker in the text.
 * Pictures without a marker (older content) are shown above or below the text.
 */
export default function ExplanationText({ text, media = [], renderItem }) {
  if (!media.length) return <Prose text={text} />;
  const byId = new Map(media.map(item => [item.id, item]));
  const show = (item, key) => (renderItem ? renderItem(item, key) : <PlacedMedia key={key || item.id} item={item} />);
  const placed = new Set(placedMediaIds(text));
  const loose = media.filter(item => !placed.has(item.id));
  const below = loose.filter(item => item.layout === 'below');
  const above = loose.filter(item => item.layout !== 'below');
  const mediaAt = (id, key) => (byId.has(id) ? show(byId.get(id), key) : null);
  return (
    <div className="media-flow">
      {above.map(item => show({ ...item, layout: item.layout === 'above' || item.layout === 'inline' ? 'break' : item.layout }, `above-${item.id}`))}
      <Prose text={text} renderMedia={mediaAt} />
      {below.map(item => show({ ...item, layout: 'break' }, `below-${item.id}`))}
    </div>
  );
}
