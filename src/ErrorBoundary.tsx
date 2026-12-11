import { Component, type ReactNode } from "react";

/** Shows the error instead of a blank window, so a crash can be reported and fixed. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main className="app action" style={{ padding: 12 }}>
        <p>เมนูทำงานผิดพลาด ปิดแล้วเปิดใหม่ หรือส่งข้อความด้านล่างให้ผู้พัฒนา</p>
        <pre style={{ whiteSpace: "pre-wrap", fontSize: 11, opacity: 0.8 }}>
          {error.name}: {error.message}
          {"\n"}
          {error.stack?.split("\n").slice(1, 6).join("\n")}
        </pre>
      </main>
    );
  }
}
