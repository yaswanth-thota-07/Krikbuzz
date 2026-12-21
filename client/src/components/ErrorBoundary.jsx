import { Component } from 'react';

// The last line of defence: a bug shows this instead of a blank page.
export class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="grid min-h-dvh place-content-center gap-4 p-6 text-center">
        <h1 className="text-2xl font-bold">This page stopped working</h1>
        <p>The match is still running. Reload to pick it up again.</p>
        <button type="button" className="button mx-auto" onClick={() => window.location.reload()}>
          Reload
        </button>
      </main>
    );
  }
}
