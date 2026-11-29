import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';

// three.js and the scene live in their own chunk, fetched only when the hero is on screen.
const HeroScene = lazy(() => import('../ui/HeroScene.jsx'));

/**
 * The picture side of the home hero. A custom Hero image (Site settings) is shown as a framed picture;
 * otherwise floating 3D pieces render over the hero background, with a light SVG while it loads and
 * whenever WebGL is unavailable or motion is turned off.
 */
export default function HeroStage({ image, animate = true }) {
  const box = useRef(null);
  const [near, setNear] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const want3d = !image && !reduce && animate && !failed;

  useEffect(() => {
    if (!want3d || !box.current) return undefined;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      const go = () => setNear(true);
      if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 1200 }); else setTimeout(go, 300);
    }, { rootMargin: '200px' });
    io.observe(box.current);
    return () => io.disconnect();
  }, [want3d]);

  if (image) {
    return (
      <div className={`hero-picture ${animate ? 'is-moving' : ''}`}>
        <img src={image} alt="" />
      </div>
    );
  }
  return (
    <div className={`hero-stage ${ready ? 'is-ready' : ''}`} ref={box}>
      <img className="hero-stage-fallback" src="/hero-pieces.svg" alt="" />
      {want3d && near && (
        <ErrorBoundary onError={() => setFailed(true)}>
          <Suspense fallback={null}>
            <HeroScene animate={animate} rtl={document.documentElement.dir === 'rtl'} onReady={() => setReady(true)} onFail={() => setFailed(true)} />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}

class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { broken: false }; }
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch() { this.props.onError?.(); }
  render() { return this.state.broken ? null : this.props.children; }
}
