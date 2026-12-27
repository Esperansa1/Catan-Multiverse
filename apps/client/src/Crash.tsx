import { Component, type ReactNode } from 'react';

/** Shown instead of a blank page when drawing the game fails. The game itself is on the server, so a fresh page gets it back. */
export class Crash extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="menu-screen voyage"><header className="menu-title" role="alert">
      <h1 className="wordmark">Catan World</h1><p>Something broke on this screen. Your game is safe on the server: load the page again, then choose “Reconnect to my saved seat”.</p>
      <button className="btn-primary" onClick={() => location.reload()}>Load the page again</button>
    </header></main>;
  }
}
