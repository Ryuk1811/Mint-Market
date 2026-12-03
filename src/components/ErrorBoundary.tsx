import React, { Component, type ErrorInfo, type ReactNode } from 'react';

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
    console.error('Uncaught error in Mint Market:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  public override render(): ReactNode {
    if (this.state.hasError) {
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
              maxWidth: '520px',
              width: '100%',
              backgroundColor: 'rgba(240, 228, 212, 0.88)',
              backdropFilter: 'blur(20px)',
              border: '1px solid rgba(255, 248, 238, 0.65)',
              borderRadius: '16px',
              padding: '32px',
              boxShadow: '0 20px 40px -15px rgba(74, 54, 36, 0.2)',
            }}
          >
            <div
              style={{
                display: 'inline-block',
                padding: '4px 10px',
                borderRadius: '8px',
                backgroundColor: 'rgba(152, 226, 198, 0.5)',
                color: '#1F1916',
                fontFamily: 'monospace',
                fontSize: '12px',
                fontWeight: 600,
                marginBottom: '16px',
              }}
            >
              MINT MARKET · RUNTIME RECOVERY
            </div>
            <h1
              style={{
                margin: '0 0 12px',
                fontSize: '22px',
                fontFamily: 'monospace',
                fontWeight: 700,
                color: '#1F1916',
              }}
            >
              Interface Encountered an Issue
            </h1>
            <p
              style={{
                margin: '0 0 24px',
                fontSize: '14px',
                lineHeight: 1.6,
                color: '#4B4039',
              }}
            >
              A client runtime exception occurred during rendering. You can safely reload the
              application below to restore the collector experience.
            </p>
            {this.state.error && (
              <pre
                style={{
                  margin: '0 0 24px',
                  padding: '12px',
                  backgroundColor: 'rgba(31, 25, 22, 0.06)',
                  borderRadius: '10px',
                  fontSize: '12px',
                  overflowX: 'auto',
                  color: '#D81B80',
                  fontFamily: 'monospace',
                }}
              >
                {this.state.error.message || String(this.state.error)}
              </pre>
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
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
