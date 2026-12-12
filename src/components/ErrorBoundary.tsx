import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { formatAppError } from '../lib/errorCodes';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public override state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error('Mint Market error boundary caught exception:', error, errorInfo);
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  public override render(): ReactNode {
    if (this.state.hasError) {
      const formatted = this.state.error
        ? formatAppError(this.state.error, 'MM-APP-500', 'Unexpected display issue.')
        : null;

      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#E8D8C3',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            padding: '24px',
            color: '#1F1916',
          }}
        >
          <div
            style={{
              maxWidth: '480px',
              width: '100%',
              backgroundColor: 'rgba(240, 228, 212, 0.88)',
              backdropFilter: 'blur(20px)',
              border: '1px solid rgba(255, 248, 238, 0.65)',
              borderRadius: '16px',
              padding: '32px',
              boxShadow: '0 20px 40px -15px rgba(74, 54, 36, 0.2)',
            }}
          >
            <h1
              style={{
                margin: '0 0 10px',
                fontSize: '20px',
                fontFamily: 'Menlo, monospace',
                fontWeight: 700,
                color: '#1F1916',
              }}
            >
              Something went wrong
            </h1>
            <p
              style={{
                margin: '0 0 20px',
                fontSize: '14px',
                lineHeight: 1.6,
                color: '#4B4039',
              }}
            >
              We ran into an unexpected problem displaying this view. Reload the page to continue.
            </p>
            {formatted && (
              <p
                style={{
                  margin: '0 0 22px',
                  padding: '10px 12px',
                  backgroundColor: 'rgba(216, 27, 128, 0.08)',
                  border: '1px solid rgba(216, 27, 128, 0.25)',
                  borderRadius: '10px',
                  fontSize: '12px',
                  color: '#D81B80',
                  fontFamily: 'Menlo, monospace',
                }}
              >
                {formatted.display}
              </p>
            )}
            <button
              onClick={this.handleReset}
              style={{
                padding: '10px 20px',
                backgroundColor: '#D81B80',
                color: '#FFF9FB',
                border: 'none',
                borderRadius: '10px',
                fontWeight: 600,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
