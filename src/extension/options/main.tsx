import { createRoot } from 'react-dom/client';
import { ReactFlowProvider } from '@xyflow/react';
import App from '../../App.tsx';
import { ErrorBoundary } from '../../components/common/ErrorBoundary';
import '../../index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary fallbackTitle="Options Initialization Error">
    <ReactFlowProvider>
      <App defaultView="settings" />
    </ReactFlowProvider>
  </ErrorBoundary>
);
