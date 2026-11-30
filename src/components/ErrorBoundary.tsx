import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(readable) as { error?: string; operationType?: string; path?: string };
      if (parsed.error) {
        readable = `Database operation (${parsed.operationType || 'read'} on ${parsed.path || 'record'}): ${parsed.error}`;
      }
    } catch {
      // Plain error string
    }
    return { hasError: true, message: readable };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF8F2] text-[#292B27] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#EAE5DA] rounded-2xl p-8 shadow-sm text-center">
            <div className="w-12 h-12 rounded-xl bg-[#FDF2EC] text-[#C25E28] flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-semibold text-[#292B27]">Something went wrong</h2>
            <p className="mt-2 text-sm text-[#5C5F58] leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#315C46] text-white text-sm font-medium hover:bg-[#274A38] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload VOICE AGENT
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
