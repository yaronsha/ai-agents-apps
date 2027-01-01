import { useState } from "react";
import type { useInstallPrompt } from "../installPrompt";

/** Android, in a browser tab: a big install button. Hidden once the app is installed. */
export function InstallPrompt({ mode, install, dismiss }: ReturnType<typeof useInstallPrompt>) {
  const [steps, setSteps] = useState(false);
  if (!mode) return null;
  return (
    <section className="card push-prompt install" aria-label="התקנת האפליקציה">
      {mode === "manual" && steps ? (
        <>
          <h2>כך מתקינים</h2>
          <ol>
            <li>לוחצים על שלוש הנקודות (⋮) בפינה העליונה של הדפדפן.</li>
            <li>בוחרים "הוספה למסך הבית" או "התקנת האפליקציה", ומאשרים.</li>
          </ol>
          <p className="muted">אין אפשרות כזו בתפריט? בוחרים בו "פתיחה ב-Chrome" ומנסים שוב משם.</p>
        </>
      ) : (
        <button className="primary" onClick={mode === "prompt" ? install : () => setSteps(true)}>
          התקנת האפליקציה
        </button>
      )}
      <p className="muted">האפליקציה תופיע במסך הבית ותעבוד גם בלי קליטה.</p>
      <button className="link" onClick={dismiss}>
        לא עכשיו
      </button>
    </section>
  );
}
