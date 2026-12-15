import { Component, type ReactNode } from 'react';

export class ScreenErrorBoundary extends Component<
  { children: ReactNode; onHome: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section role="alert" className="m-4 rounded-xl border border-rose-400/30 bg-[#19151a] p-5">
        <h1 className="text-lg font-semibold">This screen couldn’t open</h1>
        <p className="my-2 text-sm text-slate-300">You can open another screen or reload the desktop window.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" className="rounded-lg bg-emerald-900 px-3 py-2" onClick={this.props.onHome}>Companion Home</button>
          <button type="button" className="rounded-lg border border-white/20 px-3 py-2" onClick={() => window.location.reload()}>Reload window</button>
        </div>
      </section>
    );
  }
}
