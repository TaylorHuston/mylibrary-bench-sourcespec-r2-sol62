import { useRef, useState, type FormEvent } from "react";
import { errorMessage, json, request } from "./api.js";

export type RatingSummaryData = { count: number; average: number | null };
export type Contribution = { rating: number | null; reviewText: string | null };
export type WrittenReview = { rating: number | null; reviewText: string; reviewerEmail: string };

export function RatingSummary({ summary }: { summary: RatingSummaryData }) {
  const { count, average } = summary;
  return <p>{average === null ? "Unrated — 0 ratings"
    : `${average.toFixed(2)} out of 5 — ${count} ${count === 1 ? "rating" : "ratings"}`}</p>;
}

function FlagReview({ path, target }: { path: string; target: string }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);

  async function flag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const reason = new FormData(event.currentTarget).get("reason");
    setPending(true);
    setError("");
    setNotice("");
    try {
      await request(path, json("POST", { target, reason }));
      setOpen(false);
      trigger.current?.focus();
      setNotice("Review flagged.");
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return <>
    <button type="button" ref={trigger} aria-expanded={open} onClick={() => {
      setOpen(!open);
      setError("");
      setNotice("");
    }} disabled={pending}>Flag review</button>
    {open && <form className="book-form" onSubmit={flag} noValidate>
      <label>Flag reason <textarea name="reason" required /></label>
      <div className="actions"><button disabled={pending}>Submit flag</button></div>
      {error && <p role="alert">{error}</p>}
    </form>}
    {notice && <p role="status">{notice}</p>}
  </>;
}

export function CommunityReviews({ isbn13, reviews, mine, hideReason, flagTargets, onChange }: {
  isbn13: string;
  reviews: WrittenReview[];
  mine: Contribution | null;
  hideReason: string | null;
  flagTargets: Record<string, string>;
  onChange: () => void;
}) {
  const path = `/api/reviews/${encodeURIComponent(isbn13)}`;
  return <section aria-labelledby="community-reviews-title">
    <h2 id="community-reviews-title">Community reviews</h2>
    {reviews.length ? <ul className="book-list" aria-label="Written reviews">{reviews.map((review) =>
      <li key={review.reviewerEmail}>
        <p><strong>{review.reviewerEmail}</strong>{review.rating !== null && ` — ${review.rating.toFixed(2)} out of 5`}</p>
        <p className="review-text">{review.reviewText}</p>
        {Object.hasOwn(flagTargets, review.reviewerEmail) &&
          <FlagReview key={flagTargets[review.reviewerEmail]} path={`${path}/flags`} target={flagTargets[review.reviewerEmail]} />}
      </li>)}</ul> : <p>No written reviews yet.</p>}
    <h3>Your rating and review</h3>
    {hideReason !== null
      ? <p role="status">Your review was hidden by moderation. <span className="review-text">Reason: {hideReason}</span></p>
      : <ContributionEditor path={path} mine={mine} onChange={onChange} />}
  </section>;
}

function ContributionEditor({ path, mine, onChange }: { path: string; mine: Contribution | null; onChange: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState<"save" | "delete" | null>(null);
  const [error, setError] = useState<{ action: "save" | "delete"; message: string } | null>(null);
  const [notice, setNotice] = useState("");

  async function change(action: "save" | "delete", options: RequestInit) {
    if (pending) return;
    setPending(action);
    setError(null);
    setNotice("");
    try {
      await request(path, options);
      if (action === "delete") dialog.current?.close();
      setNotice(action === "delete" ? "Your contribution was removed." : "Your contribution was saved.");
      onChange();
    } catch (error) {
      setError({ action, message: errorMessage(error) });
    } finally {
      setPending(null);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("rating") as HTMLInputElement;
    if (input.validity.badInput) {
      setNotice("");
      setError({ action: "save", message: "Enter a rating from 0.25 to 5.00 in steps of 0.25." });
      return;
    }
    const fields = new FormData(event.currentTarget);
    void change("save", json("PUT", {
      rating: input.value === "" ? null : input.valueAsNumber,
      reviewText: fields.get("reviewText"),
    }));
  }

  return <>
    <form key={JSON.stringify(mine)} className="book-form" aria-label="Your rating and review" onSubmit={save} noValidate>
      <label>Rating (0.25 to 5.00)
        <input name="rating" type="number" min="0.25" max="5" step="0.25" aria-describedby="contribution-hint" defaultValue={mine?.rating ?? ""} />
      </label>
      <div>
        <label htmlFor="review-text">Review (optional)</label>
        <textarea id="review-text" name="reviewText" defaultValue={mine?.reviewText ?? ""} />
      </div>
      <p id="contribution-hint" className="field-hint">Add a rating, write a review, or both.</p>
      <div className="actions">
        <button disabled={!!pending}>{mine ? "Update rating and review" : "Save rating or review"}</button>
        {mine && <button type="button" disabled={!!pending} onClick={() => {
          setError(null);
          dialog.current?.showModal();
        }}>Delete my rating and review</button>}
      </div>
      {error?.action === "save" && <p role="alert">{error.message}</p>}
    </form>
    <dialog ref={dialog} aria-labelledby="delete-review-title" onCancel={(event) => {
      if (pending) event.preventDefault();
      else setError(null);
    }}>
      <h3 id="delete-review-title">Delete your rating and review?</h3>
      <p>This removes any rating or written review you saved for this book.</p>
      <div className="actions">
        <button type="button" disabled={!!pending} onClick={() => {
          dialog.current?.close();
          setError(null);
        }}>Cancel</button>
        <button type="button" disabled={!!pending} onClick={() => void change("delete", { method: "DELETE" })}>
          Confirm rating and review deletion
        </button>
      </div>
      {error?.action === "delete" && <p role="alert">{error.message}</p>}
    </dialog>
    {notice && <p role="status">{notice}</p>}
  </>;
}
