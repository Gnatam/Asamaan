import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/jetbrains-mono/400.css';
import './styles/base.css';
import './styles/components.css';
import './styles/shell.css';
import './styles/login.css';
import './styles/auth.css';
import './styles/pages.css';
import App from './App';

const root = document.getElementById('root');
if (!root) throw new Error('Élément #root introuvable');
createRoot(root).render(<StrictMode><App /></StrictMode>);
