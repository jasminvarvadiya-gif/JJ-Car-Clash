import { Component, StrictMode, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { AdminPanel } from './components/AdminPanel.tsx';

class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  public state = { error: null as Error | null };

  public static getDerivedStateFromError(error: Error) {
    return { error };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[KartArena] Runtime crash:', error, info);
  }

  public render() {
    if (this.state.error) {
      return (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: '#0f172a',
            color: '#f8fafc',
            padding: 24,
            fontFamily: 'monospace',
            overflow: 'auto',
          }}
        >
          <h2 style={{ color: '#f87171', marginBottom: 8 }}>Runtime Error</h2>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>
            {this.state.error.message}
            {'\n\n'}
            {this.state.error.stack}
          </pre>
        </div>
      );
    }
    return this.props.children;
  }
}

function isAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hash.startsWith('#/admin') || window.location.pathname === '/admin';
}

function RootRouter() {
  const [adminView, setAdminView] = useState(isAdminRoute);

  useEffect(() => {
    const sync = () => setAdminView(isAdminRoute());
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  if (adminView) {
    return <AdminPanel />;
  }
  return <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <RootRouter />
    </ErrorBoundary>
  </StrictMode>
);
