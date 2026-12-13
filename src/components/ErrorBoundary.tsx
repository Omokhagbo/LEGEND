import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMessage = error.message;
    try {
      const parsed = JSON.parse(error.message) as { error?: string; path?: string };
      if (parsed && parsed.error) {
        displayMessage = `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message: displayMessage };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF7F0] text-[#0B1C33] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#D8CFC0] rounded-lg p-6 shadow-sm">
            <h1 className="font-display text-2xl font-bold text-[#0B1C33]">
              LEGEND HOTEL | P Rooms
            </h1>
            <p className="mt-2 text-sm text-[#475569]">
              Unable to load room data due to an access or connection error.
            </p>
            <div className="mt-4 p-3 bg-[#FEF2F2] border border-[#FCA5A5] rounded text-xs text-[#991B1B] break-words">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 w-full min-h-[44px] px-4 py-2.5 bg-[#0B1C33] text-[#FAF7F0] text-sm font-medium rounded-md hover:bg-[#162C4D] transition-colors"
            >
              Reload application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
