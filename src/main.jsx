import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App.jsx';
import './styles/tokens.css';
import './styles/base.css';
import './styles/store.css';
import './styles/reader.css';
import './styles/studio.css';
import './styles/features.css';
import './styles/site.css';
import './styles/bots.css';
import './styles/openingbot.css';
import './styles/events.css';
import './styles/guess.css';
import './styles/road.css';
import './styles/puzzles.css';

createRoot(document.getElementById('root')).render(<App />);

// Installable app and offline opening: only for the built site, so development is never cached.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
