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

createRoot(document.getElementById('root')).render(<App />);
