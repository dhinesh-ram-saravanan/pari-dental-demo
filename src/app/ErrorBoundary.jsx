import { Component } from 'react';
import { resetDb } from '../core/store.js';

// One bad record must not blank the whole app: show a way out instead.
export class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate(prev) { if (prev.route !== this.props.route && this.state.failed) this.setState({ failed: false }); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="panel" role="alert" style={{ maxWidth: 520 }}>
        <h2>This screen could not be shown</h2>
        <p className="sm muted">Something it needs was changed or removed, possibly on the other screen. Your data is still saved.</p>
        <div className="row-actions"><button type="button" className="btn primary" onClick={() => location.reload()}>Reload</button><button type="button" className="btn ghost" onClick={() => { if (window.confirm('Reset all demo data?')) { resetDb(); location.reload(); } }}>Reset demo data</button></div>
      </div>
    );
  }
}
