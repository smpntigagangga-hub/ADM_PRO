import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { FIREBASE_PROJECT_ID, formatFriendlyFirestoreError } from '../../lib/firebase';

interface Props {
  readonly children: ReactNode;
}

interface State {
  readonly hasError: boolean;
  readonly rawMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    rawMessage: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      rawMessage: error.message || 'Terjadi kesalahan yang tidak terduga.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ADM_PRO ErrorBoundary:', error, info.componentStack);
  }

  private handleReload = (): void => {
    this.setState({ hasError: false, rawMessage: '' });
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const friendly = formatFriendlyFirestoreError(this.state.rawMessage);
    const isQuotaError =
      this.state.rawMessage.toLowerCase().includes('quota') ||
      this.state.rawMessage.toLowerCase().includes('resource-exhausted');

    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-10">
        <div className="w-full max-w-lg rounded-2xl border border-rose-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Terjadi Gangguan Aplikasi
              </h1>
              <p className="mt-1 text-sm text-slate-600">{friendly}</p>
            </div>
          </div>

          {isQuotaError ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 leading-relaxed">
              Kuota gratis harian Firestore akan direset otomatis setiap hari. Untuk
              memantau pemakaian atau meningkatkan paket, buka{' '}
              <a
                href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/usage`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline hover:text-amber-700"
              >
                Firebase Console (Usage & Billing)
              </a>
              .
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 transition"
            >
              <RefreshCw className="h-4 w-4" />
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      </div>
    );
  }
}
