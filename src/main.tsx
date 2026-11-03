import { createRoot } from 'react-dom/client';
import { ReactFlowProvider } from '@xyflow/react';
import App from './App.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary fallbackTitle="Application Initialization Error">
    <ReactFlowProvider>
      <App />
    </ReactFlowProvider>
  </ErrorBoundary>
);
