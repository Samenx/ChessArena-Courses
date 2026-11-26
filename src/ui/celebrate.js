/*
 * A short burst of confetti over the page. No library: one canvas, removed when done.
 * Respects "reduce motion" (shows nothing) and never blocks clicks.
 */
const COLORS = ['#f0c24b', '#e2725b', '#5aa36f', '#4f86c6', '#b36bd1', '#f4f1ea'];

export function celebrate({ particles = 160, duration = 2600, origin = null } = {}) {
  if (typeof window === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: 120 });
  document.body.appendChild(canvas);
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth, h = window.innerHeight;
  canvas.width = w * ratio; canvas.height = h * ratio;
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  const ox = origin?.x ?? w / 2, oy = origin?.y ?? h * 0.35;
  const bits = Array.from({ length: particles }, (_, i) => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
    const speed = 6 + Math.random() * 9;
    return {
      x: ox, y: oy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      size: 5 + Math.random() * 6, rot: Math.random() * Math.PI, spin: (Math.random() - 0.5) * 0.3,
      color: COLORS[i % COLORS.length], shape: i % 3,
    };
  });
  const start = performance.now();
  const frame = now => {
    const t = now - start;
    ctx.clearRect(0, 0, w, h);
    const fade = Math.max(0, 1 - Math.max(0, t - duration * 0.6) / (duration * 0.4));
    for (const b of bits) {
      b.vy += 0.28; b.vx *= 0.985; b.vy *= 0.985;
      b.x += b.vx; b.y += b.vy; b.rot += b.spin;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      ctx.fillStyle = b.color;
      if (b.shape === 0) ctx.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2);
      else if (b.shape === 1) { ctx.beginPath(); ctx.arc(0, 0, b.size / 2.6, 0, Math.PI * 2); ctx.fill(); }
      else { ctx.beginPath(); ctx.moveTo(0, -b.size / 2); ctx.lineTo(b.size / 2, b.size / 2); ctx.lineTo(-b.size / 2, b.size / 2); ctx.closePath(); ctx.fill(); }
      ctx.restore();
    }
    if (t < duration) requestAnimationFrame(frame); else canvas.remove();
  };
  requestAnimationFrame(frame);
}
