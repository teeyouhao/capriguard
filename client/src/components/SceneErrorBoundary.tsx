import React from "react";

interface State { error: Error | null }

/** Renders the error as DOM text so 3D crashes are diagnosable. */
export class SceneErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="error" style={{ position: "absolute", inset: 0, zIndex: 50, background: "var(--panel)", padding: 20, overflow: "auto" }}>
          <h3>3D scene error</h3>
          <pre style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>{this.state.error.message}
{this.state.error.stack}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}
