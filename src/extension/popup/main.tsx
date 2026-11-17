import { createRoot } from 'react-dom/client';
import { PopupApp } from './PopupApp';
import '../../index.css';

createRoot(document.getElementById('popup-root')!).render(<PopupApp />);
