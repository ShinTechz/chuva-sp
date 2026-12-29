import { createElement, lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/rubik';
import './styles.css';
import Crash from './components/Crash.jsx';
import Loading from './components/Loading.jsx';

// o mapa pesa mais de 1 MB: a espera aparece antes dele, e a página de download não o carrega
const download = location.pathname === '/baixar';
const page = lazy(() => (download ? import('./components/Download.jsx') : import('./App.jsx')));

createRoot(document.getElementById('root')).render(<StrictMode><Crash><Suspense fallback={!download && <Loading />}>{createElement(page)}</Suspense></Crash></StrictMode>);
