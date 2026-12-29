import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: "",
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || "An unexpected rendering error occurred.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Marketbrief render error:", error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: "" });
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="error-boundary-shell" role="alert">
        <div className="error-boundary-card">
          <div className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <h1>Something went wrong.</h1>
          <p>
            Marketbrief hit an unexpected display error. Your saved notes and
            settings are safe in this browser.
          </p>
          {this.state.message && (
            <code className="error-boundary-detail">{this.state.message}</code>
          )}
          <div className="error-boundary-actions">
            <button
              className="button-primary"
              onClick={this.handleReset}
              type="button"
            >
              Try again
            </button>
            <button
              className="button-secondary error-boundary-btn"
              onClick={() => window.location.reload()}
              type="button"
            >
              Reload page
            </button>
          </div>
        </div>
      </div>
    );
  }
}
