import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** Kompakte Darstellung z. B. für einzelne Dashboard-Kacheln */
  compact?: boolean;
  /** Optionaler Schlüssel (z. B. Route-Pfad): setzt den Fehlerzustand bei Wechsel automatisch zurück */
  resetKey?: string;
  label?: string;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', this.props.label ?? 'view', error, info.componentStack);
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  reset = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (this.props.compact) {
      return (
        <div className="dash-card" style={{ padding: 14 }}>
          <div className="small" style={{ color: 'var(--red)', fontWeight: 600, marginBottom: 6 }}>
            {this.props.label ? `${this.props.label}: ` : ''}Ansicht konnte nicht geladen werden
          </div>
          <div className="small muted" style={{ marginBottom: 10 }}>{error.message || 'Unerwarteter Fehler'}</div>
          <button type="button" className="btn sm" onClick={this.reset}>Erneut versuchen</button>
        </div>
      );
    }
    return (
      <div className="page" style={{ maxWidth: 620 }}>
        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ marginBottom: 8 }}>Ein Fehler ist aufgetreten</h2>
          <p className="muted" style={{ marginBottom: 12 }}>
            {this.props.label ? `Der Bereich „${this.props.label}“ konnte nicht dargestellt werden.` : 'Diese Ansicht konnte nicht dargestellt werden.'}
          </p>
          <pre className="mono small" style={{ background: 'var(--bg-soft)', padding: 10, borderRadius: 6, overflow: 'auto', marginBottom: 14 }}>
            {error.message || 'Unerwarteter Fehler'}
          </pre>
          <div className="row">
            <button type="button" className="btn primary" onClick={this.reset}>Erneut versuchen</button>
            <button type="button" className="btn" onClick={() => location.reload()}>Seite neu laden</button>
          </div>
        </div>
      </div>
    );
  }
}
