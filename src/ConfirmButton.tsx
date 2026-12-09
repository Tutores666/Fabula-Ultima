import { useEffect, useState, type ReactNode } from "react";

/**
 * Two-step button that asks inside the page ("sure?  yes / no") instead of
 * opening a browser dialog, which looks out of place in the extension.
 */
export default function ConfirmButton(props: {
  children: ReactNode;
  question: string;
  onConfirm: () => void;
  className?: string;
  disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const id = window.setTimeout(() => setAsking(false), 8000);
    return () => window.clearTimeout(id);
  }, [asking]);

  if (!asking) {
    return (
      <button className={props.className} disabled={props.disabled} onClick={() => setAsking(true)}>
        {props.children}
      </button>
    );
  }
  return (
    <div className="confirm-box" role="alertdialog" aria-label={props.question}>
      <span className="confirm-q">{props.question}</span>
      <span className="confirm-actions">
        <button
          className="primary small-btn"
          onClick={() => {
            setAsking(false);
            props.onConfirm();
          }}
        >
          ตกลง
        </button>
        <button onClick={() => setAsking(false)}>ยกเลิก</button>
      </span>
    </div>
  );
}
