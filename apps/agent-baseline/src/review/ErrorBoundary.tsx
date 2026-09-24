import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  fallback: (error: Error) => ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * A failed arm must read as a failure, not as an empty box.
 *
 * Arm 1's form panel imports `HvTextField`, which v7 does not export, so it
 * cannot render at all. The scorer counts that as one `stale-api` finding —
 * the same weight as any other. Seeing it break is the part a number omits.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    const { error } = this.state;
    return error ? this.props.fallback(error) : this.props.children;
  }
}
