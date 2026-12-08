import { useRef, useState, type FormEvent } from "react";
import { errorMessage, json, request, useResource } from "./api.js";

type Flag = {
  id: string;
  reason: string;
  reviewText: string;
  reviewerEmail: string;
  book: { isbn13: string; title: string };
};

const path = "/api/moderation";

function FlagItem({ flag, onResolve }: { flag: Flag; onResolve: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState<"dismiss" | "hide" | null>(null);
  const [error, setError] = useState<{ action: "dismiss" | "hide"; message: string } | null>(null);

  async function resolve(action: "dismiss" | "hide") {
    if (pending) return;
    setPending(action);
    setError(null);
    try {
      await request(`${path}/${encodeURIComponent(flag.id)}/${action}`, json("POST", action === "hide" ? { reason } : {}));
      dialog.current?.close();
      onResolve();
    } catch (error) {
      setError({ action, message: errorMessage(error) });
      setPending(null);
    }
  }

  function hide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void resolve("hide");
  }

  return <li>
    <h2><a href={`/books/${flag.book.isbn13}`}>{flag.book.title}</a></h2>
    <p>Review by {flag.reviewerEmail}</p>
    <p className="review-text">{flag.reviewText}</p>
    <p className="review-text">Flag reason: {flag.reason}</p>
    <div className="actions">
      <button disabled={!!pending} onClick={() => void resolve("dismiss")}>Dismiss flag</button>
      <button disabled={!!pending} onClick={() => {
        setReason("");
        setError(null);
        dialog.current?.showModal();
      }}>Hide review</button>
    </div>
    {error?.action === "dismiss" && <p role="alert">{error.message}</p>}
    <dialog ref={dialog} aria-labelledby={`hide-title-${flag.id}`} onCancel={(event) => {
      if (pending) event.preventDefault();
      else setError(null);
    }}>
      <h3 id={`hide-title-${flag.id}`}>Hide this review?</h3>
      <p>The review and its rating will be removed from the community view, and all its open flags will be resolved.</p>
      <form className="book-form" onSubmit={hide} noValidate>
        <div>
          <label htmlFor={`hide-reason-${flag.id}`}>Hide reason</label>
          <textarea id={`hide-reason-${flag.id}`} required value={reason} onChange={(event) => setReason(event.target.value)} />
        </div>
        <div className="actions">
          <button type="button" disabled={!!pending} onClick={() => {
            setError(null);
            dialog.current?.close();
          }}>Cancel</button>
          <button disabled={!!pending}>Confirm hide</button>
        </div>
        {error?.action === "hide" && <p role="alert">{error.message}</p>}
      </form>
    </dialog>
  </li>;
}

export function Moderation() {
  const [revision, setRevision] = useState(0);
  const result = useResource<Flag[]>(path, revision);
  return <section className="moderation" aria-labelledby="moderation-title">
    <h1 id="moderation-title">Moderation</h1>
    {!result ? <p role="status">Loading open flags…</p> : "error" in result ? <>
      <p role="alert">{errorMessage(result.error)}</p>
      <button onClick={() => setRevision((value) => value + 1)}>Retry</button>
    </> : result.data.length === 0 ? <p role="status">No open flags.</p> :
      <ul className="book-list" aria-label="Open flags">
        {result.data.map((flag) => <FlagItem key={flag.id} flag={flag} onResolve={() => setRevision((value) => value + 1)} />)}
      </ul>}
  </section>;
}
