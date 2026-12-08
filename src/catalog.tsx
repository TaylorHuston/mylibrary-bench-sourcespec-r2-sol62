import { useRef, useState, type FormEvent } from "react";
import { errorMessage, json, request, RequestError, useResource } from "./api.js";
import { BookShelf } from "./shelf.js";
import { LabelEditor } from "./labels.js";
import { CommunityReviews, RatingSummary, type Contribution, type RatingSummaryData, type WrittenReview } from "./reviews.js";

type Book = {
  isbn13: string;
  title: string;
  authors: string[];
  pageCount: number;
  publishYear: number;
  description: string | null;
  coverUrl: string | null;
};
type RatedBook = Book & { ratingSummary: RatingSummaryData };
type Warning = { key: string; label: string };
type DetailedBook = RatedBook & {
  myContribution: Contribution | null;
  myReviewHideReason: string | null;
  reviews: WrittenReview[];
  reviewFlagTargets: Record<string, string>;
  warnings: Warning[];
};
type CatalogResult = { books: RatedBook[]; page: number; pageCount: number; warningOptions: Warning[] };
type LookupResult =
  | { kind: "existing" | "found"; book: Book }
  | { kind: "manual"; isbn13: string; message: string };

const api = "/api/books";
const bookUrl = (isbn: string) => `/books/${encodeURIComponent(isbn)}`;
const bookApi = (isbn: string) => `${api}/${encodeURIComponent(isbn)}`;

const sorts = [
  ["title-asc", "Title (A–Z)"],
  ["title-desc", "Title (Z–A)"],
  ["year-asc", "Publication year (oldest first)"],
  ["year-desc", "Publication year (newest first)"],
];

export function Catalog() {
  const params = new URLSearchParams(window.location.search);
  const query = params.get("q") ?? "";
  const sort = sorts.some(([value]) => value === params.get("sort")) ? params.get("sort")! : "title-asc";
  const result = useResource<CatalogResult>(`${api}${window.location.search}`);
  const [adding, setAdding] = useState(false);

  const excluded = new Set(params.getAll("exclude").map((value) => value.trim().toLowerCase()).filter(Boolean));
  const warningOptions = result && "data" in result ? result.data.warningOptions : [];

  function catalogLink(q: string, exclusions: Iterable<string>, page?: number) {
    const next = new URLSearchParams({ q, sort });
    for (const key of exclusions) next.append("exclude", key);
    if (page !== undefined) next.set("page", String(page));
    return `/catalog?${next}`;
  }

  return <>
    <h1>Catalog</h1>
    <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)}>
      {adding ? "Close add book" : "Add book"}
    </button>
    {adding && <AddBook />}
    <form className="catalog-filters" action="/catalog" aria-label="Catalog filters">
      <label>Search by title, author, or ISBN <input type="search" name="q" defaultValue={query} /></label>
      <div className="catalog-sort">
        <label htmlFor="catalog-sort">Sort by</label>
        <select id="catalog-sort" name="sort" defaultValue={sort}>
          {sorts.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {warningOptions.length > 0 && <fieldset className="warning-filters">
        <legend>Exclude content warnings</legend>
        {warningOptions.map(({ key, label }) => <label key={key}>
          <input type="checkbox" name="exclude" value={key} defaultChecked={excluded.has(key)} /> {label}
        </label>)}
      </fieldset>}
      <button type="submit">Apply</button>
      {query && <a href={catalogLink("", excluded)}>Clear search</a>}
      {excluded.size > 0 && <a href={catalogLink(query, [])}>Clear warning exclusions</a>}
    </form>
    {!result ? <p role="status">Loading catalog…</p>
      : "error" in result ? <p role="alert">{errorMessage(result.error)}</p>
        : !result.data.books.length ? <p>No books match your search.</p> : <>
          <ul className="book-list" aria-label="Catalog books">{result.data.books.map((book) =>
            <li key={book.isbn13}>
              <a href={bookUrl(book.isbn13)}>{book.title}</a> — {book.authors.join(", ")} ({book.publishYear})
              <RatingSummary summary={book.ratingSummary} />
            </li>)}</ul>
          {result.data.pageCount > 1 && <nav className="pagination" aria-label="Catalog pages">
            {result.data.page > 1 && <a href={catalogLink(query, excluded, result.data.page - 1)}>Previous page</a>}
            <span>Page {result.data.page} of {result.data.pageCount}</span>
            {result.data.page < result.data.pageCount && <a href={catalogLink(query, excluded, result.data.page + 1)}>Next page</a>}
          </nav>}
        </>}
  </>;
}

function AddBook() {
  const [state, setState] = useState<LookupResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const isbnInput = useRef<HTMLInputElement>(null);
  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setState(null);
    setError("");
    setPending(true);
    try {
      setState(await request<LookupResult>(`${api}/lookup`, json("POST", { isbn: isbnInput.current?.value })));
    } catch (error) {
      setError(errorMessage(error));
      isbnInput.current?.focus();
    } finally {
      setPending(false);
    }
  }

  return <section aria-label="Add by ISBN">
    <h2>Add by ISBN</h2>
    <form className="book-form" onSubmit={lookup} noValidate>
      <label>ISBN <input ref={isbnInput} required aria-invalid={!!error} aria-describedby={error ? "isbn-error" : undefined} /></label>
      <button disabled={pending}>Look up ISBN</button>
      {pending && <p role="status">Looking up ISBN…</p>}
      {error && <p id="isbn-error" role="alert">{error}</p>}
    </form>
    {state?.kind === "existing" && <p>This book is already in the catalog: <a href={bookUrl(state.book.isbn13)}>{state.book.title}</a>.</p>}
    {state?.kind === "manual" && <>
      <p role="status">{state.message}</p>
      <h3>Enter book details</h3>
      <BookForm isbn13={state.isbn13} />
    </>}
    {state?.kind === "found" && <>
      <h3>Review book details</h3>
      <BookForm isbn13={state.book.isbn13} initial={state.book} />
    </>}
  </section>;
}

function BookForm({ isbn13, initial, editing, onCancel }: {
  isbn13: string;
  initial?: Book;
  editing?: boolean;
  onCancel?: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const duplicate = error instanceof RequestError && error.status === 409;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const book = {
      isbn13,
      title: fields.get("title"),
      authors: String(fields.get("authors")).split(/\r?\n/),
      pageCount: Number(fields.get("pageCount")),
      publishYear: Number(fields.get("publishYear")),
      description: fields.get("description"),
      coverUrl: fields.get("coverUrl"),
    };
    setError(null);
    setPending(true);
    try {
      if (editing) await request(bookApi(isbn13), json("PATCH", book));
      else await request(api, json("POST", book));
      window.location.assign(bookUrl(isbn13));
    } catch (error) {
      setError(error);
      setPending(false);
    }
  }

  return <form className="book-form" aria-label={editing ? "Edit book metadata" : "Book metadata"} onSubmit={save} noValidate>
    <label>ISBN-13 <input value={isbn13} readOnly /></label>
    <label>Title <input name="title" required defaultValue={initial?.title} /></label>
    <label>Authors (one per line) <textarea name="authors" required defaultValue={initial?.authors.join("\n")} /></label>
    <label>Page count <input name="pageCount" inputMode="numeric" required defaultValue={initial?.pageCount} /></label>
    <label>Publication year <input name="publishYear" inputMode="numeric" required defaultValue={initial?.publishYear} /></label>
    <label>Description (optional) <textarea name="description" defaultValue={initial?.description ?? ""} /></label>
    <label>Cover URL (optional) <input type="url" name="coverUrl" defaultValue={initial?.coverUrl ?? ""} /></label>
    <div className="actions">
      <button disabled={pending}>{editing ? "Save changes" : "Save book"}</button>
      {onCancel && <button type="button" disabled={pending} onClick={onCancel}>Cancel edit</button>}
    </div>
    {pending && <p role="status">Saving book…</p>}
    {error != null && <p role="alert">{errorMessage(error)} {duplicate && <a href={bookUrl(isbn13)}>Open existing book</a>}</p>}
  </form>;
}

export function BookDetails({ isbn13, canCurate }: { isbn13: string; canCurate: boolean }) {
  const [revision, setRevision] = useState(0);
  const result = useResource<DetailedBook>(bookApi(isbn13), revision);
  const refreshDetails = () => setRevision((value) => value + 1);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  async function deleteBook() {
    if (deleting) return;
    setDeleteError("");
    setDeleting(true);
    try {
      await request(bookApi(isbn13), { method: "DELETE" });
      window.location.assign("/catalog");
    } catch (error) {
      setDeleteError(errorMessage(error));
      setDeleting(false);
    }
  }

  if (!result) return <p role="status">Loading book…</p>;
  if ("error" in result) {
    const notFound = result.error instanceof RequestError && result.error.status === 404;
    return <><h1>{notFound ? "Book not found" : "Could not open book"}</h1>
      {!notFound && <p role="alert">{errorMessage(result.error)}</p>}
      <a href="/catalog">Back to catalog</a>
    </>;
  }
  const { data: book } = result;
  async function changeWarning(label: string, method: "POST" | "DELETE") {
    await request(`${bookApi(isbn13)}/warnings`, json(method, { label }));
    refreshDetails();
  }

  return <article className="book-details">
    <h1>{book.title}</h1>
    {book.coverUrl && <img className="book-cover" alt={`Cover of ${book.title}`} src={book.coverUrl} />}
    <dl>
      <dt>Authors</dt><dd>{book.authors.join(", ")}</dd>
      <dt>ISBN-13</dt><dd>{book.isbn13}</dd>
      <dt>Page count</dt><dd>{book.pageCount}</dd>
      <dt>Publication year</dt><dd>{book.publishYear}</dd>
      {book.description && <><dt>Description</dt><dd>{book.description}</dd></>}
    </dl>
    <section aria-labelledby="content-warnings-title">
      <h2 id="content-warnings-title">Content warnings</h2>
      {!book.warnings.length && <p>No content warnings listed.</p>}
      {canCurate ? <LabelEditor field="Content warning" labels={book.warnings.map(({ key, label }) => ({ id: key, label }))}
        onAdd={(label) => changeWarning(label, "POST")} onRemove={(key) => changeWarning(key, "DELETE")} />
        : book.warnings.length > 0 && <ul>{book.warnings.map(({ key, label }) => <li key={key}>{label}</li>)}</ul>}
    </section>
    <RatingSummary summary={book.ratingSummary} />
    <BookShelf isbn13={book.isbn13} pageCount={book.pageCount} onEligibilityChange={refreshDetails} />
    <CommunityReviews isbn13={book.isbn13} reviews={book.reviews} mine={book.myContribution}
      hideReason={book.myReviewHideReason} flagTargets={book.reviewFlagTargets} onChange={refreshDetails} />
    {canCurate && <>
      <div className="actions">
        {!editing && <button onClick={() => setEditing(true)}>Edit book</button>}
        <button onClick={() => { setDeleteError(""); dialog.current?.showModal(); }}>Delete book</button>
      </div>
      {editing && <BookForm isbn13={isbn13} initial={book} editing onCancel={() => setEditing(false)} />}
      <dialog ref={dialog} aria-labelledby="delete-title" onCancel={(event) => { if (deleting) event.preventDefault(); }}>
        <h2 id="delete-title">Delete book?</h2>
        <p>Remove {book.title} from the shared catalog? This also removes its content warnings, ratings, and reviews.</p>
        <div className="actions">
          <button disabled={deleting} onClick={() => dialog.current?.close()}>Cancel</button>
          <button disabled={deleting} onClick={() => void deleteBook()}>Confirm deletion</button>
        </div>
        {deleteError && <p role="alert">{deleteError}</p>}
      </dialog>
    </>}
    <p><a href="/catalog">Back to catalog</a></p>
  </article>;
}
