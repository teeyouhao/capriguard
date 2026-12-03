import type { SupervisorAnswer, AffectedGoat } from "../api";

const CONDITION_LABEL: Record<string, string> = {
  none: "No flags",
  anemia: "Anemia risk",
  orf: "Orf risk",
  pneumonia_risk: "Pneumonia risk",
  unknown: "Unreliable scan",
};

const STATUS_TONE: Record<string, string> = { critical: "red", sick: "amber", healthy: "green" };

/** Semantic, safe rendering of a structured supervisor answer. */
export function SupervisorAnswerView({ answer, onOpenGoat }: {
  answer: SupervisorAnswer;
  onOpenGoat?: (goatId: string) => void;
}) {
  // Legacy/plain-text fallback for answers without structure.
  const plain = !answer.summary && !answer.points?.length;
  if (plain) {
    const text = answer.text ?? answer.answer ?? "";
    return <p style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{text}</p>;
  }

  return (
    <article className="supervisor-answer">
      {(answer.modelUsed || (answer.reasoningTrace && answer.reasoningTrace.length > 0)) && (
        <div className="reasoning-trace">
          {answer.modelUsed && <span className="model-pill">{answer.modelUsed}</span>}
          {answer.reasoningTrace?.map((step, i) => (
            <span key={i} className="trace-step">
              {i > 0 && <span aria-hidden="true">→</span>} {step}
            </span>
          ))}
        </div>
      )}
      {answer.title && <h3 style={{ margin: "0 0 4px", fontSize: 15 }}>{answer.title}</h3>}
      <p style={{ margin: "4px 0", fontSize: 13.5 }}>{answer.summary}</p>

      {answer.points?.length > 0 && (
        <ul style={{ margin: "6px 0", paddingLeft: 20, fontSize: 13 }}>
          {answer.points.map((p, i) => <li key={i}>{p}</li>)}
        </ul>
      )}

      {answer.affectedGoats?.length > 0 && (
        <div style={{ margin: "8px 0" }}>
          {answer.affectedGoats.map((g) => (
            <AffectedGoatRow key={g.goatId} goat={g} onOpen={onOpenGoat} />
          ))}
        </div>
      )}

      {answer.recommendedActions?.length > 0 && (
        <section style={{ marginTop: 8 }}>
          <h4 style={{ margin: "0 0 4px", fontSize: 12.5, color: "var(--text-secondary)" }}>Recommended actions</h4>
          <ol style={{ margin: 0, paddingLeft: 20, fontSize: 13 }}>
            {answer.recommendedActions.map((a, i) => <li key={i}>{a}</li>)}
          </ol>
        </section>
      )}

      {answer.sources?.length > 0 && (
        <div className="src" style={{ marginTop: 8 }}>Sources: {answer.sources.join(", ")}</div>
      )}
    </article>
  );
}

function AffectedGoatRow({ goat, onOpen }: { goat: AffectedGoat; onOpen?: (id: string) => void }) {
  const tone = STATUS_TONE[goat.healthStatus] ?? "grey";
  return (
    <button
      className="affected-goat"
      onClick={() => onOpen?.(goat.goatId)}
      aria-label={`Inspect ${goat.goatId}, health ${goat.healthStatus}`}
      title={`Open ${goat.goatId} details`}
    >
      <span className={`badge ${tone}`}>{goat.healthStatus.toUpperCase()}</span>
      <strong>{goat.goatId}</strong>
      <span className="meta">
        {CONDITION_LABEL[goat.suspectedCondition] ?? goat.suspectedCondition}
        {goat.confidence != null ? ` · ${Math.round(goat.confidence * 100)}%` : ""}
      </span>
      <span className="open-hint" aria-hidden="true"><span className="material-symbols-rounded" style={{ fontSize: 14, verticalAlign: -2 }}>arrow_forward</span> Open</span>
    </button>
  );
}
