import { errorMessage, useResource } from "./api.js";

type YearlyStats = {
  year: number;
  finished: number;
  finishedPages: number;
  averageRating: number | null;
  dnf: number;
  dnfPages: number;
  hasUndatedDnf: boolean;
};

export function ReadingStats() {
  const year = new URLSearchParams(window.location.search).get("year");
  const path = year === null ? "/api/reading-stats" : `/api/reading-stats?year=${encodeURIComponent(year)}`;
  const result = useResource<YearlyStats>(path);
  const stats = result && "data" in result ? result.data : null;
  return <>
    <h1>Reading Stats</h1>
    <p><a href="/my-library">Back to My Library</a></p>
    {result && <form className="catalog-filters" action="/my-library/stats" aria-label="Reading stats year">
      <label>Stats year <input type="number" name="year" min="1" max="9999" step="1" required inputMode="numeric"
        defaultValue={stats?.year ?? year ?? ""} /></label>
      <button type="submit">View year</button>
    </form>}
    {!result && <p role="status">Loading your reading stats…</p>}
    {result && "error" in result && <p role="alert">{errorMessage(result.error)}</p>}
    {stats && <>
      <section aria-labelledby="finished-stats">
        <h2 id="finished-stats">Finished in {stats.year}</h2>
        <dl>
          <dt>Books finished</dt><dd>{stats.finished}</dd>
          <dt>Total pages finished</dt><dd>{stats.finishedPages}</dd>
          <dt>Average personal rating</dt>
          <dd>{stats.averageRating === null ? "No rated finishes" : `${stats.averageRating.toFixed(2)} out of 5`}</dd>
        </dl>
      </section>
      <section aria-labelledby="dnf-stats">
        <h2 id="dnf-stats">Did Not Finish in {stats.year}</h2>
        <dl>
          <dt>DNF count</dt><dd>{stats.dnf}</dd>
          <dt>DNF pages read</dt><dd>{stats.dnfPages}</dd>
        </dl>
        {stats.hasUndatedDnf && <p>Undated attempts are kept in your read history and are not included in yearly totals.</p>}
      </section>
    </>}
  </>;
}
