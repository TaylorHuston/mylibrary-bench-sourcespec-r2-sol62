import { useRef, useState, type FormEvent } from "react";
import { errorMessage, json, request, useResource } from "./api.js";

const statusLabels = {
  "want-to-read": "Want to read",
  reading: "Reading",
  finished: "Finished",
  dnf: "Did Not Finish",
};
type Status = keyof typeof statusLabels;
type Unit = "pages" | "percent";
type ShelfAction = "status" | "progress" | "remove";
type Entry = {
  isbn13: string;
  status: Status;
  position: number | null;
  unit: Unit | null;
  completionDate: string | null;
  dnfReason: string | null;
};
const shelfApi = "/api/shelf";
const shelfEntryApi = (isbn13: string) => `${shelfApi}/${encodeURIComponent(isbn13)}`;

export function MyLibrary() {
  const result = useResource<Array<Pick<Entry, "isbn13" | "status"> & { title: string }>>(shelfApi);
  return <>
    <h1>My Library</h1>
    {!result ? <p role="status">Loading your shelf…</p>
      : "error" in result ? <p role="alert">{errorMessage(result.error)}</p>
        : result.data.length === 0 ? <p>Your shelf is empty.</p>
          : <ul className="book-list" aria-label="Your shelf">{result.data.map((entry) =>
            <li key={entry.isbn13}>
              <a href={`/books/${encodeURIComponent(entry.isbn13)}`}>{entry.title}</a> — {statusLabels[entry.status]}
            </li>)}</ul>}
  </>;
}

function positionData(fields: FormData) {
  const value = String(fields.get("position") ?? "").trim();
  return { position: value === "" ? null : Number(value), unit: fields.get("unit") };
}

function PositionFields({ entry, stopping, pageCount }: { entry: Entry | null; stopping?: boolean; pageCount: number }) {
  return <>
    <div>
      <label htmlFor={stopping ? "stopping-unit" : "progress-unit"}>{stopping ? "Stopping point unit" : "Progress unit"}</label>
      <select id={stopping ? "stopping-unit" : "progress-unit"} name="unit" defaultValue={entry?.unit ?? "pages"}>
        <option value="pages">Pages</option>
        <option value="percent">Percent</option>
      </select>
    </div>
    <label>{stopping ? "Stopping point" : "Current position"}
      <input name="position" type="number" inputMode="decimal" min="0" step="any" required defaultValue={entry?.position ?? ""} />
    </label>
    <p className="field-hint">Use a whole page from 0 to {pageCount}, or a percentage from 0 to 100.</p>
  </>;
}

function positionText(entry: Entry) {
  if (entry.position === null) return null;
  return entry.unit === "percent" ? `${entry.position}%` : `${entry.position} pages`;
}

function ShelfEditor({ path, initial, pageCount, onEligibilityChange }: {
  path: string; initial: Entry | null; pageCount: number; onEligibilityChange: () => void;
}) {
  const [entry, setEntry] = useState(initial);
  const [status, setStatus] = useState<Status>(() => initial?.status ?? "want-to-read");
  const [pending, setPending] = useState<ShelfAction | null>(null);
  const [error, setError] = useState<{ form: ShelfAction; message: string } | null>(null);
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const statusSelect = useRef<HTMLSelectElement>(null);

  async function save(form: ShelfAction, options: RequestInit) {
    if (pending) return;
    setPending(form);
    setError(null);
    setNotice("");
    try {
      const saved = await request<Entry | undefined>(path, options);
      setEntry(saved ?? null);
      if ((entry?.status === "dnf") !== (saved?.status === "dnf")) onEligibilityChange();
      if (form === "remove") {
        dialog.current?.close();
        setStatus("want-to-read");
        statusSelect.current?.focus();
      }
      setNotice(form === "remove" ? "Removed from your shelf." : form === "progress" ? "Progress saved." : "Shelf status saved.");
    } catch (error) {
      setError({ form, message: errorMessage(error) });
    } finally {
      setPending(null);
    }
  }

  function saveStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const data = status === "dnf" ? { ...positionData(fields), dnfReason: fields.get("dnfReason") }
      : status === "finished" ? { completionDate: fields.get("completionDate") } : {};
    void save("status", json("PUT", { status, ...data }));
  }

  return <>
    {entry ? <>
      <p>On your shelf: {statusLabels[entry.status]}</p>
      {entry.status === "reading" && positionText(entry) && <p>Saved position: {positionText(entry)}</p>}
      {entry.status === "finished" && <p>Completion date: <time dateTime={entry.completionDate ?? undefined}>{entry.completionDate}</time></p>}
      {entry.status === "dnf" && <>
        <p>Stopped at: {positionText(entry)}</p>
        <p>Reason: {entry.dnfReason}</p>
      </>}
    </> : <p>Not on your shelf.</p>}
    <form className="book-form" aria-label="Shelf status" onSubmit={saveStatus} noValidate>
      <div>
        <label htmlFor="reading-status">Reading status</label>
        <select id="reading-status" ref={statusSelect} value={status} disabled={pending === "status" || pending === "progress"} onChange={(event) => {
          setStatus(event.target.value as Status);
          setError(null);
        }}>
          {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {status === "finished" && <label>Completion date (optional)
        <input name="completionDate" type="date" defaultValue={entry?.completionDate ?? ""} />
      </label>}
      {status === "dnf" && <>
        <PositionFields entry={entry} stopping pageCount={pageCount} />
        <label>Reason for Did Not Finish <textarea name="dnfReason" required defaultValue={entry?.dnfReason ?? ""} /></label>
      </>}
      <button disabled={!!pending}>{entry ? "Save shelf status" : "Add to my shelf"}</button>
      {error?.form === "status" && <p role="alert">{error.message}</p>}
    </form>
    {entry?.status === "reading" && <form className="book-form" aria-label="Reading progress" noValidate onSubmit={(event) => {
      event.preventDefault();
      void save("progress", json("PATCH", positionData(new FormData(event.currentTarget))));
    }}>
      <PositionFields entry={entry} pageCount={pageCount} />
      <button disabled={!!pending}>Save progress</button>
      {error?.form === "progress" && <p role="alert">{error.message}</p>}
    </form>}
    {entry && <button type="button" disabled={!!pending} onClick={() => {
      setError(null);
      dialog.current?.showModal();
    }}>Remove from my shelf</button>}
    <dialog ref={dialog} aria-labelledby="remove-shelf-title" onCancel={(event) => { if (pending) event.preventDefault(); }}>
      <h3 id="remove-shelf-title">Remove from your shelf?</h3>
      <p>This removes your saved reading data for this book, not the catalog book.</p>
      <div className="actions">
        <button disabled={!!pending} onClick={() => dialog.current?.close()}>Cancel</button>
        <button disabled={!!pending} onClick={() => void save("remove", { method: "DELETE" })}>Confirm shelf removal</button>
      </div>
      {error?.form === "remove" && <p role="alert">{error.message}</p>}
    </dialog>
    {notice && <p role="status">{notice}</p>}
  </>;
}

export function BookShelf({ isbn13, pageCount, onEligibilityChange }: {
  isbn13: string; pageCount: number; onEligibilityChange: () => void;
}) {
  const path = shelfEntryApi(isbn13);
  const result = useResource<Entry | null>(path);
  return <section aria-labelledby="shelf-title">
    <h2 id="shelf-title">Your shelf</h2>
    {!result ? <p role="status">Loading shelf status…</p>
      : "error" in result ? <p role="alert">{errorMessage(result.error)}</p>
        : <ShelfEditor path={path} pageCount={pageCount} initial={result.data} onEligibilityChange={onEligibilityChange} />}
  </section>;
}
