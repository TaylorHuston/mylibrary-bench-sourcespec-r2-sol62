import { useRef, useState, type FormEvent } from "react";
import { errorMessage, json, request, useResource } from "./api.js";
import { AnnualReadingGoal } from "./reading-goal.js";
import { LabelEditor, type Label } from "./labels.js";

const statusLabels = {
  "want-to-read": "Want to read",
  reading: "Reading",
  finished: "Finished",
  dnf: "Did Not Finish",
};
type Status = keyof typeof statusLabels;
type Unit = "pages" | "percent";
type ShelfAction = "status" | "progress" | "remove" | "reread" | "restart" | "remove-read";
type Entry = {
  isbn13: string;
  status: Status;
  position: number | null;
  unit: Unit | null;
  completionDate: string | null;
  dnfReason: string | null;
};
type ReadSession = Omit<Entry, "isbn13"> & { readId: string; current: boolean };
type ShelfError = { form: ShelfAction; message: string };
const shelfApi = "/api/shelf";
const shelfEntryApi = (isbn13: string) => `${shelfApi}/${encodeURIComponent(isbn13)}`;

type LibraryEntry = Entry & {
  title: string;
  authors: string[];
  rating: number | null;
  updatedAt: string | null;
};

const librarySorts = {
  title: "Title (A–Z)",
  updated: "Recently updated",
  rating: "Personal rating (highest first)",
} as const;

function libraryRows(entries: LibraryEntry[], status: string, query: string, sort: keyof typeof librarySorts,
  taggedBooks: Set<string> | null) {
  const search = query.trim().toLowerCase();
  return entries.filter((entry) =>
    (!taggedBooks || taggedBooks.has(entry.isbn13)) &&
    (!status || entry.status === status) &&
    (!search || [entry.title, ...entry.authors].some((value) => value.toLowerCase().includes(search))))
    .sort((a, b) => {
      const primary = sort === "updated" ? (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")
        : sort === "rating" ? (b.rating ?? -1) - (a.rating ?? -1) : 0;
      return primary || a.title.localeCompare(b.title) || a.isbn13.localeCompare(b.isbn13);
    });
}

function LibraryRow({ entry }: { entry: LibraryEntry }) {
  const position = positionText(entry);
  return <li>
    <a href={`/books/${encodeURIComponent(entry.isbn13)}`}>{entry.title}</a> — <span>{statusLabels[entry.status]}</span>
    <ul className="library-entry-details" aria-label="Reading details">
      <li>By {entry.authors.join(", ")}</li>
      {entry.status === "reading" && position !== null && <li>Saved position: {position}</li>}
      {entry.status === "finished" && entry.completionDate && <li>
        Completion date: <time dateTime={entry.completionDate}>{entry.completionDate}</time>
      </li>}
      {entry.status === "dnf" && <>
        <li>Stopped at: {position}</li>
        <li>Reason: {entry.dnfReason}</li>
      </>}
      <li>Personal rating: {entry.rating === null ? "Unrated" : `${entry.rating.toFixed(2)} out of 5`}</li>
    </ul>
  </li>;
}

export function MyLibrary() {
  const params = new URLSearchParams(window.location.search);
  const requestedStatus = params.get("status");
  const status = requestedStatus && Object.hasOwn(statusLabels, requestedStatus) ? requestedStatus : "";
  const query = params.get("q") ?? "";
  const requestedSort = params.get("sort");
  const sort = requestedSort && Object.hasOwn(librarySorts, requestedSort)
    ? requestedSort as keyof typeof librarySorts : "title";
  const yearParam = params.get("year");
  const year = yearParam && /^\d{1,4}$/.test(yearParam) && Number(yearParam) > 0 ? yearParam : null;
  const requestedTag = params.get("tag") ?? "";
  const clearParams = new URLSearchParams({ sort, ...(year ? { year } : {}) });
  const result = useResource<LibraryEntry[]>(shelfApi);
  const tagsResult = useResource<Array<Label & { books: string[] }>>(`${shelfApi}/tags`);
  const tags = tagsResult && "data" in tagsResult ? tagsResult.data : null;
  const ownTag = tags?.find(({ id }) => id === requestedTag);
  const tag = ownTag?.id ?? (requestedTag ? "unavailable" : "");
  const taggedBooks = requestedTag ? new Set(ownTag?.books) : null;
  const clearTag = new URLSearchParams(clearParams);
  if (query) clearTag.set("q", query);
  if (status) clearTag.set("status", status);
  const entries = result && "data" in result ? libraryRows(result.data, status, query, sort, taggedBooks) : [];

  return <>
    <h1>My Library</h1>
    <p><a href="/my-library/stats">Reading Stats</a></p>
    <form className="catalog-filters" action="/my-library" aria-label="Library filters">
      {year && <input type="hidden" name="year" value={year} />}
      <label>Search by title or author <input type="search" name="q" defaultValue={query} /></label>
      <div className="catalog-sort">
        <label htmlFor="library-status">Reading status</label>
        <select id="library-status" name="status" defaultValue={status}>
          <option value="">All statuses</option>
          {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="catalog-sort">
        <label htmlFor="library-sort">Sort by</label>
        <select id="library-sort" name="sort" defaultValue={sort}>
          {Object.entries(librarySorts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {tags && <div className="catalog-sort">
        <label htmlFor="library-tag">Tag</label>
        <select id="library-tag" name="tag" defaultValue={tag}>
          <option value="">All tags</option>
          {tag === "unavailable" && <option value="unavailable">Unavailable tag</option>}
          {tags.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </div>}
      <button type="submit" disabled={!tags}>Apply</button>
      {requestedTag && <a href={`/my-library?${clearTag}`}>Clear tag filter</a>}
      {(status || query) && <a href={`/my-library?${clearParams}`}>Clear filters</a>}
    </form>
    {!result || !tagsResult ? <p role="status">Loading your shelf…</p>
      : "error" in result ? <p role="alert">{errorMessage(result.error)}</p>
        : "error" in tagsResult ? <p role="alert">{errorMessage(tagsResult.error)}</p>
          : result.data.length === 0 ? <p>Your shelf is empty.</p>
            : entries.length === 0 ? <p>No books match your library filters.</p>
              : <ul className="book-list personal-library" aria-label="Your shelf">
                {entries.map((entry) => <LibraryRow key={entry.isbn13} entry={entry} />)}
              </ul>}
    {tagsResult && <AnnualReadingGoal year={year} filters={{ q: query, status, sort, ...(tag ? { tag } : {}) }} />}
  </>;
}

function positionData(fields: FormData) {
  const value = String(fields.get("position") ?? "").trim();
  return { position: value === "" ? null : Number(value), unit: fields.get("unit") };
}

function statusData(status: Status, fields: FormData) {
  return status === "dnf" ? { status, ...positionData(fields), dnfReason: fields.get("dnfReason") }
    : status === "finished" ? { status, completionDate: fields.get("completionDate") } : { status };
}

function PositionFields({ entry, stopping, pageCount, reread }: {
  entry: Entry | null; stopping?: boolean; pageCount: number; reread?: boolean;
}) {
  const unitId = reread ? "reread-stopping-unit" : stopping ? "stopping-unit" : "progress-unit";
  const label = reread ? "Re-read stopping point" : stopping ? "Stopping point" : "Current position";
  return <>
    <div>
      <label htmlFor={unitId}>{reread ? "Re-read stopping point unit" : stopping ? "Stopping point unit" : "Progress unit"}</label>
      <select id={unitId} name="unit" defaultValue={entry?.unit ?? "pages"}>
        <option value="pages">Pages</option>
        <option value="percent">Percent</option>
      </select>
    </div>
    <label>{label}
      <input name="position" type="number" inputMode="decimal" min="0" step="any" required defaultValue={entry?.position ?? ""} />
    </label>
    <p className="field-hint">Use a whole page from 0 to {pageCount}, or a percentage from 0 to 100.</p>
  </>;
}

function positionText(entry: Pick<Entry, "position" | "unit">) {
  if (entry.position === null) return null;
  return entry.unit === "percent" ? `${entry.position}%` : `${entry.position} pages`;
}

function ShelfTagEditor({ path }: { path: string }) {
  const [revision, setRevision] = useState(0);
  const result = useResource<Label[]>(path, revision);
  async function mutate(url: string, options: RequestInit) {
    await request(url, options);
    setRevision((value) => value + 1);
  }

  return <section aria-labelledby="shelf-tags-title">
    <h3 id="shelf-tags-title">Your private tags</h3>
    {!result ? <p role="status">Loading your tags…</p>
      : "error" in result ? <p role="alert">{errorMessage(result.error)}</p>
        : <LabelEditor field="Tag" labels={result.data}
          onAdd={(label) => mutate(path, json("POST", { label }))}
          onRemove={(id) => mutate(`${path}/${encodeURIComponent(id)}`, { method: "DELETE" })} />}
  </section>;
}

function readSummary(read: ReadSession) {
  const label = `${read.current ? "Current read" : "Earlier read"}: ${statusLabels[read.status]}`;
  if (read.status === "finished" && read.completionDate) return `${label} — ${read.completionDate}`;
  const position = positionText(read);
  if (read.status === "dnf") return `${label} — stopped at ${position}. Reason: ${read.dnfReason}`;
  return position ? `${label} — ${position}` : label;
}

function ReadHistory({ path, pageCount, pending, error, clearError, save }: {
  path: string; pageCount: number; pending: boolean; error: ShelfError | null; clearError: () => void;
  save: (form: "reread" | "restart" | "remove-read", options: RequestInit, url: string) => Promise<void>;
}) {
  const result = useResource<ReadSession[]>(path);
  const [status, setStatus] = useState<Status>("reading");
  const [selected, setSelected] = useState<ReadSession | null>(null);
  const [formKey, setFormKey] = useState(0);
  const startDialog = useRef<HTMLDialogElement>(null);
  const removeDialog = useRef<HTMLDialogElement>(null);
  if (!result) return <p role="status">Loading your read history…</p>;
  if ("error" in result) return <p role="alert">{errorMessage(result.error)}</p>;
  const reads = result.data;
  const stoppedRead = reads.find((read) => read.current && read.status === "dnf");
  const canReread = reads.some((read) => read.status === "finished");
  function restart(read: ReadSession) {
    return save("restart", { method: "POST" }, `${path}/${encodeURIComponent(read.readId)}/restart`);
  }
  return <>
    {reads.length > 0 ? <ol aria-label="Your read sessions">
      {reads.map((read, index) => <li key={read.readId}>
        <p>{readSummary(read)}</p>
        <button type="button" aria-label={`Remove read ${reads.length - index}`} disabled={pending} onClick={() => {
          clearError();
          setSelected(read);
          removeDialog.current?.showModal();
        }}>Remove read</button>
      </li>)}
    </ol> : <p>No read sessions yet.</p>}
    {(canReread || stoppedRead) && <button type="button" disabled={pending} onClick={() => {
      clearError();
      if (stoppedRead && !canReread) {
        void restart(stoppedRead);
        return;
      }
      setStatus("reading");
      setFormKey((key) => key + 1);
      startDialog.current?.showModal();
    }}>{stoppedRead ? "Start Reading Again" : "Start Re-Read"}</button>}
    {!canReread && error?.form === "restart" && <p role="alert">{error.message}</p>}
    <dialog ref={startDialog} aria-labelledby="reread-title" onCancel={(event) => { if (pending) event.preventDefault(); }}>
      <h4 id="reread-title">Start a re-read</h4>
      <form key={formKey} className="book-form" onSubmit={(event) => {
        event.preventDefault();
        if (stoppedRead && status === "reading") void restart(stoppedRead);
        else void save("reread", json("POST", statusData(status, new FormData(event.currentTarget))), path);
      }} noValidate>
        <div>
          <label htmlFor="reread-status">Re-read status</label>
          <select id="reread-status" value={status} disabled={pending} onChange={(event) => {
            setStatus(event.target.value as Status);
            clearError();
          }}>
            <option value="reading">Reading</option>
            <option value="finished">Finished</option>
            <option value="dnf">Did Not Finish</option>
          </select>
        </div>
        {status === "finished" && <label>Re-read completion date (optional)<input type="date" name="completionDate" /></label>}
        {status === "dnf" && <>
          <PositionFields entry={null} stopping reread pageCount={pageCount} />
          <label>Re-read reason for Did Not Finish<textarea name="dnfReason" required /></label>
        </>}
        <div className="actions">
          <button type="button" disabled={pending} onClick={() => startDialog.current?.close()}>Cancel</button>
          <button type="submit" disabled={pending}>Save re-read</button>
        </div>
        {(error?.form === "reread" || error?.form === "restart") && <p role="alert">{error.message}</p>}
      </form>
    </dialog>
    <dialog ref={removeDialog} aria-labelledby="remove-read-title" onCancel={(event) => { if (pending) event.preventDefault(); }}>
      <h4 id="remove-read-title">Remove this read session?</h4>
      {selected && <>
        <p>{readSummary(selected)}</p>
        <p>This removes only this session, its statistics, and any goal credit it earned.</p>
        <div className="actions">
          <button type="button" disabled={pending} onClick={() => removeDialog.current?.close()}>Cancel</button>
          <button type="button" disabled={pending} onClick={() => void save("remove-read", { method: "DELETE" },
            `${path}/${encodeURIComponent(selected.readId)}`)}>Confirm session removal</button>
        </div>
      </>}
      {error?.form === "remove-read" && <p role="alert">{error.message}</p>}
    </dialog>
  </>;
}

function ShelfEditor({ path, initial, pageCount, onEligibilityChange }: {
  path: string; initial: Entry | null; pageCount: number; onEligibilityChange: () => void;
}) {
  const [entry, setEntry] = useState(initial);
  const [status, setStatus] = useState<Status>(() => initial?.status ?? "want-to-read");
  const [pending, setPending] = useState<ShelfAction | null>(null);
  const [error, setError] = useState<ShelfError | null>(null);
  const [notice, setNotice] = useState("");
  const [historyRevision, setHistoryRevision] = useState(0);
  const [readFormRevision, setReadFormRevision] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const statusSelect = useRef<HTMLSelectElement>(null);
  const historyHeading = useRef<HTMLHeadingElement>(null);

  async function save(form: ShelfAction, options: RequestInit, url = path) {
    if (pending) return;
    setPending(form);
    setError(null);
    setNotice("");
    try {
      const saved = await request<Entry | undefined>(url, options);
      setEntry(saved ?? null);
      setHistoryRevision((value) => value + 1);
      if (form !== "progress") onEligibilityChange();
      if (form === "reread" || form === "restart" || form === "remove-read") {
        setStatus(saved?.status ?? "want-to-read");
        setReadFormRevision((value) => value + 1);
        // Move focus after the history dialog and its trigger have been replaced.
        requestAnimationFrame(() => historyHeading.current?.focus());
      }
      if (form === "remove") {
        dialog.current?.close();
        setStatus("want-to-read");
        requestAnimationFrame(() => statusSelect.current?.focus());
      }
      const notices: Record<ShelfAction, string> = { remove: "Removed from your shelf.", progress: "Progress saved.",
        status: "Shelf status saved.", reread: "Re-read saved.", restart: "Started reading again.", "remove-read": "Read session removed." };
      setNotice(notices[form]);
    } catch (error) {
      setError({ form, message: errorMessage(error) });
    } finally {
      setPending(null);
    }
  }

  function saveStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save("status", json("PUT", statusData(status, new FormData(event.currentTarget))));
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
    <form key={readFormRevision} className="book-form" aria-label="Shelf status" onSubmit={saveStatus} noValidate>
      <div>
        <label htmlFor="reading-status">Reading status</label>
        <select id="reading-status" ref={statusSelect} value={status} disabled={!!pending} onChange={(event) => {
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
    {entry?.status === "reading" && <form key={readFormRevision} className="book-form" aria-label="Reading progress" noValidate onSubmit={(event) => {
      event.preventDefault();
      void save("progress", json("PATCH", positionData(new FormData(event.currentTarget))));
    }}>
      <PositionFields entry={entry} pageCount={pageCount} />
      <button disabled={!!pending}>Save progress</button>
      {error?.form === "progress" && <p role="alert">{error.message}</p>}
    </form>}
    {entry && <>
      <section aria-labelledby="read-history-title">
        <h3 id="read-history-title" tabIndex={-1} ref={historyHeading}>Your read history</h3>
        <ReadHistory key={historyRevision} path={`${path}/reads`} pageCount={pageCount} pending={!!pending}
          error={error} clearError={() => setError(null)} save={save} />
      </section>
      <ShelfTagEditor path={`${path}/tags`} />
    </>}
    {entry && <button type="button" disabled={!!pending} onClick={() => {
      setError(null);
      dialog.current?.showModal();
    }}>Remove from my shelf</button>}
    <dialog ref={dialog} aria-labelledby="remove-shelf-title" onCancel={(event) => { if (pending) event.preventDefault(); }}>
      <h3 id="remove-shelf-title">Remove from your shelf?</h3>
      <p>This removes all your read sessions, their annual goal credit, and your private tags for this book. It also removes their contributions to your reading stats, but does not remove the catalog book.</p>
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
