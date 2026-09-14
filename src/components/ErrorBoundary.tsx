import { Component, ErrorInfo, ReactNode } from "react";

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
    console.error("Uncaught application error:", error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            minHeight: "100vh",
            backgroundColor: "#0f0f13",
            color: "#ffffff",
            padding: "20px",
            textAlign: "center",
            fontFamily: "system-ui, -apple-system, sans-serif",
            direction: "rtl",
          }}
        >
          <div
            style={{
              backgroundColor: "#1a1a24",
              border: "1px solid rgba(239, 68, 68, 0.3)",
              borderRadius: "12px",
              padding: "32px",
              maxWidth: "480px",
              boxShadow: "0 8px 30px rgba(0,0,0,0.5)",
            }}
          >
            <div style={{ fontSize: "3rem", marginBottom: "16px" }}>⚠️</div>
            <h2 style={{ margin: "0 0 12px", color: "#f87171" }}>حدث خطأ غير متوقع</h2>
            <p style={{ color: "#9ca3af", fontSize: "0.95rem", lineHeight: "1.6", margin: "0 0 24px" }}>
              حدث خلل أثناء معالجة الشاشة. تم حفظ البيانات ويمكنك استئناف العمل فوراً.
            </p>
            <button
              onClick={this.handleReload}
              style={{
                backgroundColor: "#ea580c",
                color: "#ffffff",
                border: "none",
                borderRadius: "8px",
                padding: "10px 24px",
                fontSize: "1rem",
                fontWeight: "bold",
                cursor: "pointer",
              }}
            >
              🔄 إعادة تشغيل الواجهة
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
