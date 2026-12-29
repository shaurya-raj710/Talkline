import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Talkline error boundary caught:', error, info);
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F6F4EE] dark:bg-[#080808] text-[#111111] dark:text-[#F4F3EE] p-6">
          <div className="max-w-lg w-full border border-[#D8D4C8] dark:border-[#2A2A2A] bg-white dark:bg-[#121212] p-8 rounded-2xl">
            <h1 className="font-display text-2xl font-bold mb-3">Something stopped working</h1>
            <p className="text-sm text-[#4A4A46] dark:text-[#B5B3AB] mb-6 leading-relaxed">
              Reload the page to get back to your practice. Your saved sessions stay safe.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#FFD400] text-[#080808] text-sm font-bold rounded-lg hover:bg-[#E5BF00] transition-colors"
            >
              Reload Talkline
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
