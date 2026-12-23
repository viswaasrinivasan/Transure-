import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Transure UI Error:', error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-white px-6 text-center text-[#0a0a0a]">
          <h1 className="text-xl font-semibold tracking-tight">Transure encountered an error</h1>
          <p className="mt-2 max-w-md text-sm text-[#525252]">
            Please reload the page to continue. Your saved records remain safe.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 min-h-[44px] border border-[#0a0a0a] bg-[#0a0a0a] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white hover:text-[#0a0a0a]"
          >
            Reload Transure
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
