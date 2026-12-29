import React, { useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { t } from '../i18n.js';

const W = 640;
const H = 820;

function wrap(text, max) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > max && line) { lines.push(line); line = word; } else line = `${line} ${word}`.trim();
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

/**
 * The completion badge: a medal with the learner's name and the course title.
 * Drawn as SVG so it is crisp at any size and can be saved as a PNG.
 */
export function BadgeArt({ badge, brandName = 'Chess Arena', accent: brandAccent = '#2f6690', svgRef }) {
  const accent = /^#[0-9a-f]{6}$/i.test(badge.badgeColor || '') ? badge.badgeColor : brandAccent;
  const titleLines = wrap(badge.bookTitle, 26);
  const date = new Date(badge.issuedAt || Date.now()).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  const serial = String(badge.id || '').slice(0, 8).toUpperCase();
  const serif = "'Source Serif 4', 'Noto Sans Arabic', Georgia, 'Times New Roman', serif";
  const sans = "'Source Sans 3', 'Noto Sans Arabic', 'Segoe UI', Arial, sans-serif";
  return (
    <svg ref={svgRef} className="badge-art" viewBox={`0 0 ${W} ${H}`} xmlns="http://www.w3.org/2000/svg" role="img" aria-label={`${t('Completion badge')}: ${badge.learnerName}, ${badge.bookTitle}`}>
      <defs>
        <linearGradient id="badge-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fffaf0" /><stop offset="1" stopColor="#f1e7d2" /></linearGradient>
        <linearGradient id="badge-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f7dc85" /><stop offset="0.5" stopColor="#d4a537" /><stop offset="1" stopColor="#9c741c" /></linearGradient>
        <linearGradient id="badge-ribbon" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={accent} /><stop offset="1" stopColor="#1d2b3a" /></linearGradient>
      </defs>
      <rect x="0" y="0" width={W} height={H} rx="28" fill="url(#badge-bg)" />
      <rect x="18" y="18" width={W - 36} height={H - 36} rx="20" fill="none" stroke="#c9a54c" strokeWidth="2" />
      <rect x="28" y="28" width={W - 56} height={H - 56} rx="14" fill="none" stroke="#c9a54c" strokeWidth="1" strokeDasharray="2 6" />
      {/* ribbons */}
      <path d={`M${W / 2 - 92} 250 L${W / 2 - 132} 420 L${W / 2 - 92} 398 L${W / 2 - 64} 438 L${W / 2 - 30} 270 Z`} fill="url(#badge-ribbon)" />
      <path d={`M${W / 2 + 92} 250 L${W / 2 + 132} 420 L${W / 2 + 92} 398 L${W / 2 + 64} 438 L${W / 2 + 30} 270 Z`} fill="url(#badge-ribbon)" />
      {/* medal */}
      <circle cx={W / 2} cy="210" r="122" fill="url(#badge-gold)" />
      <circle cx={W / 2} cy="210" r="104" fill="none" stroke="#fff6d8" strokeWidth="3" opacity="0.8" />
      {Array.from({ length: 24 }, (_, i) => {
        const a = (i / 24) * Math.PI * 2;
        return <circle key={i} cx={W / 2 + Math.cos(a) * 113} cy={210 + Math.sin(a) * 113} r="3" fill="#fff3c4" opacity="0.85" />;
      })}
      <circle cx={W / 2} cy="210" r="86" fill="#1f2a36" />
      <text x={W / 2} y="246" textAnchor="middle" fontSize="104" fill="#f4dc8c" fontFamily={serif}>♞</text>
      <text x={W / 2} y="476" textAnchor="middle" fontSize={badge.badgeName ? 22 : 15} letterSpacing={badge.badgeName ? 3 : 5} fill="#8a6d2a" fontFamily={sans} fontWeight="700">{t(badge.badgeName || 'Course completed').toUpperCase().slice(0, 40)}</text>
      <text x={W / 2} y="512" textAnchor="middle" fontSize="15" fill="#6d6455" fontFamily={sans}>{t('This badge is awarded to')}</text>
      <text x={W / 2} y="562" textAnchor="middle" fontSize="40" fill="#1f2a36" fontFamily={serif} fontWeight="600">{badge.learnerName}</text>
      <line x1={W / 2 - 150} y1="580" x2={W / 2 + 150} y2="580" stroke="#c9a54c" strokeWidth="1.5" />
      <text x={W / 2} y="612" textAnchor="middle" fontSize="15" fill="#6d6455" fontFamily={sans}>{t('for completing')}</text>
      {titleLines.map((line, i) => (
        <text key={i} x={W / 2} y={648 + i * 32} textAnchor="middle" fontSize="26" fill="#1f2a36" fontFamily={serif} fontStyle="italic">{line}</text>
      ))}
      <text x="70" y={H - 62} fontSize="13" fill="#6d6455" fontFamily={sans}>{date}</text>
      <text x={W / 2} y={H - 62} textAnchor="middle" fontSize="13" fill="#6d6455" fontFamily={sans} fontWeight="700">{brandName}</text>
      <text x={W - 70} y={H - 62} textAnchor="end" fontSize="13" fill="#6d6455" fontFamily={sans}>{badge.quizScore != null ? t('Quizzes {pct}%', { pct: badge.quizScore }) : ''}{serial ? ` · #${serial}` : ''}</text>
    </svg>
  );
}

async function svgToPng(svg, name) {
  const xml = new XMLSerializer().serializeToString(svg);
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = W * 2; canvas.height = H * 2;
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally { URL.revokeObjectURL(url); }
}

export function BadgeCard({ badge, brandName, accent, compact = false }) {
  const ref = useRef(null);
  const [error, setError] = useState('');
  const save = () => svgToPng(ref.current, `badge-${(badge.bookTitle || 'course').replace(/[^\w؀-ۿ]+/g, '-').slice(0, 60)}.png`).catch(() => setError(t('The image could not be created in this browser.')));
  return (
    <figure className={`badge-card ${compact ? 'is-compact' : ''}`}>
      <BadgeArt badge={badge} brandName={brandName} accent={accent} svgRef={ref} />
      {!compact && (
        <figcaption>
          <button className="btn btn-sm" onClick={save}><Download size={14} /> {t('Save as image')}</button>
          {error && <span className="field-error">{t(error)}</span>}
        </figcaption>
      )}
    </figure>
  );
}
