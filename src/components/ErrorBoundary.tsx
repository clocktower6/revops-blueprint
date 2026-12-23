import React from 'react';
import { AlertTriangle, Download, RefreshCw, RotateCcw } from 'lucide-react';
import { loadStoredProjectsValidated } from '../utils/storage';
import { SCHEMA_VERSION } from '../types/schema';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  componentStack: string | null;
  backupMessage: string | null;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      componentStack: null,
      backupMessage: null,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    this.setState({ componentStack: info.componentStack || null });
    // eslint-disable-next-line no-console
    console.error('[RevOps Blueprint] Uncaught render error:', error, info);
  }

  private handleExportBackup = (): void => {
    try {
      const { projects } = loadStoredProjectsValidated();
      const projectList = Object.values(projects);
      const rawFallback =
        projectList.length === 0
          ? localStorage.getItem('revops_blueprint_projects_v1')
          : null;

      if (projectList.length === 0 && !rawFallback) {
        this.setState({
          backupMessage: 'No saved project data was found in local browser storage.',
        });
        return;
      }

      const payload =
        projectList.length > 0
          ? JSON.stringify(
              {
                schemaVersion: SCHEMA_VERSION,
                exportedAt: new Date().toISOString(),
                projects: projectList,
              },
              null,
              2
            )
          : rawFallback!;

      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `revops-blueprint-recovery-${new Date()
        .toISOString()
        .slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      this.setState({
        backupMessage: `Downloaded backup (${projectList.length || 1} project record(s)) without modifying stored data.`,
      });
    } catch (err) {
      this.setState({
        backupMessage: `Could not export backup: ${
          err instanceof Error ? err.message : 'unknown error'
        }`,
      });
    }
  };

  private handleRetry = (): void => {
    this.setState({
      hasError: false,
      error: null,
      componentStack: null,
      backupMessage: null,
    });
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen w-screen items-center justify-center bg-slate-50 p-6 text-slate-900 dark:bg-[#111317] dark:text-slate-100">
        <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#2C323D] dark:bg-[#181B20]">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-500/15 text-red-600 dark:text-red-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                RevOps Blueprint encountered an unexpected error
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Your locally saved projects have not been deleted. You can download a JSON
                backup of your stored projects before retrying or reloading the workspace.
              </p>
            </div>
          </div>

          {this.state.error && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50/70 p-3 font-mono text-[11px] text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300">
              <div className="font-semibold break-words">
                {this.state.error.message || String(this.state.error)}
              </div>
              {this.state.componentStack && (
                <details className="mt-2">
                  <summary className="cursor-pointer select-none text-[10.5px] opacity-80 hover:opacity-100">
                    Component stack details
                  </summary>
                  <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap text-[10px] opacity-90">
                    {this.state.componentStack.trim()}
                  </pre>
                </details>
              )}
            </div>
          )}

          {this.state.backupMessage && (
            <div className="mt-3 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {this.state.backupMessage}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={this.handleExportBackup}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#F97316] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#EA580C] transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON Backup
            </button>
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#2C323D] dark:bg-[#1E222B] dark:text-slate-200 dark:hover:bg-[#252A34]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Try Recovering
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#2C323D] dark:bg-[#1E222B] dark:text-slate-200 dark:hover:bg-[#252A34]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reload App
            </button>
          </div>
        </div>
      </div>
    );
  }
}
