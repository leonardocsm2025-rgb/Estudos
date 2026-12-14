import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Erro inesperado na interface do aplicativo.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary capturou erro:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage) as {
          error?: string;
          operationType?: string;
          path?: string;
        };
        if (parsed.error) {
          friendly = `Erro de persistência (${parsed.operationType ?? 'operação'} em ${parsed.path ?? 'dados'}): ${parsed.error}`;
        }
      } catch {
        // plain text error
      }

      return (
        <div className="min-h-screen bg-[#FAF9F6] text-[#111827] flex items-center justify-center p-6">
          <div className="max-w-xl w-full bg-white border border-[#E5E7EB] rounded-lg p-8 shadow-sm space-y-4">
            <h1 className="font-serif text-2xl font-semibold text-[#111827]">
              Ocorreu uma interrupção controlada
            </h1>
            <p className="text-sm text-[#4B5563] leading-relaxed">
              O aplicativo preservou seu estado e bloqueou a operação para evitar inconsistências nos registros.
            </p>
            <div className="p-3 bg-[#F1F5F9] border border-[#E5E7EB] rounded text-xs font-mono text-[#1E3A8A] break-all">
              {friendly}
            </div>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              className="px-4 py-2 rounded bg-[#1E3A8A] text-white text-sm font-medium hover:bg-[#172554] transition-colors"
            >
              Retomar interface
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
