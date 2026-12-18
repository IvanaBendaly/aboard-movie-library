import React from 'react';
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main className="shell py-20">
        <h1 className="text-2xl">FRAME couldn’t open this page.</h1>
        <p className="my-5">Reload to try again.</p>
        <a href="/" className="text-primary underline">
          Return to Discover
        </a>
      </main>
    ) : (
      this.props.children
    );
  }
}
