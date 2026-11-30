import React, { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Atelier Error Boundary caught an unhandled error:", error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleReset = () => {
    try {
      // Clear session keys while leaving safe preferences intact
      sessionStorage.clear();
    } catch (_) {}
    window.location.href = "/";
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            minHeight: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#fbf9f5",
            color: "#202020",
            fontFamily: "var(--sans, system-ui, -apple-system, sans-serif)",
            padding: "24px",
            textAlign: "center",
          }}
        >
          <div
            style={{
              maxWidth: "520px",
              background: "#ffffff",
              border: "1px solid #e8e2d8",
              borderRadius: "12px",
              padding: "48px 32px",
              boxShadow: "0 10px 30px rgba(0,0,0,0.04)",
            }}
          >
            <div
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "50%",
                background: "#f5f0e6",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: "20px",
                fontSize: "22px",
              }}
            >
              🧶
            </div>
            <span
              style={{
                display: "block",
                fontSize: "11px",
                letterSpacing: "0.15em",
                textTransform: "uppercase",
                color: "#7e7871",
                marginBottom: "12px",
                fontWeight: 600,
              }}
            >
              BabyyGurll Crochet Atelier
            </span>
            <h1
              style={{
                fontFamily: "var(--serif, Georgia, serif)",
                fontSize: "26px",
                fontWeight: 400,
                lineHeight: 1.25,
                margin: "0 0 16px 0",
                color: "#202020",
              }}
            >
              A gentle pause in the atelier.
            </h1>
            <p
              style={{
                fontSize: "14px",
                lineHeight: 1.6,
                color: "#5c5752",
                margin: "0 0 28px 0",
              }}
            >
              Something unexpected happened while preparing this view. Your bag and saved items remain safely stored.
            </p>
            <div
              style={{
                display: "flex",
                gap: "12px",
                justifyContent: "center",
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                onClick={this.handleReload}
                style={{
                  background: "#202020",
                  color: "#ffffff",
                  border: "none",
                  padding: "12px 24px",
                  fontSize: "13px",
                  fontWeight: 500,
                  borderRadius: "6px",
                  cursor: "pointer",
                  letterSpacing: "0.04em",
                }}
              >
                Refresh Atelier
              </button>
              <button
                type="button"
                onClick={this.handleReset}
                style={{
                  background: "transparent",
                  color: "#202020",
                  border: "1px solid #dcd5cb",
                  padding: "12px 24px",
                  fontSize: "13px",
                  fontWeight: 500,
                  borderRadius: "6px",
                  cursor: "pointer",
                }}
              >
                Return to Store Home
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
