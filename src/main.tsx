import { Component, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

class Boundary extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="p-8 max-w-xl">
        <h1 className="text-lg font-semibold">Something went wrong on this screen</h1>
        <p className="text-sm text-mute mt-2">{this.state.err.message}</p>
        <button className="btn mt-4" onClick={() => { this.setState({ err: null }); window.location.hash = "#overview"; }}>Back to Market Overview</button>
      </div>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Boundary><App /></Boundary>
  </StrictMode>,
);
