import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/rubik';
import './styles.css';
import App from './App.jsx';
import Crash from './components/Crash.jsx';

createRoot(document.getElementById('root')).render(<StrictMode><Crash><App /></Crash></StrictMode>);
