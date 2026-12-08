import { useState, type FormEvent } from "react";
import { errorMessage, json, request, useResource } from "./api.js";

type Goal = { year: number; finished: number; target: number | null };
const goalApi = "/api/reading-goal";

function GoalTarget({ initial }: { initial: Goal }) {
  const [goal, setGoal] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const target = Number(new FormData(event.currentTarget).get("target"));
    setPending(true);
    setError("");
    setNotice("");
    try {
      setGoal(await request<Goal>(`${goalApi}?year=${goal.year}`, json("PUT", { target })));
      setNotice("Goal saved.");
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  const bookLabel = (goal.target ?? goal.finished) === 1 ? "book" : "books";
  return <>
    <p>{goal.target === null
      ? `${goal.finished} ${bookLabel} finished in ${goal.year}. Set a target for this year.`
      : `${goal.finished} of ${goal.target} ${bookLabel} finished in ${goal.year}.`}</p>
    <form className="catalog-filters" aria-label="Reading goal target" onSubmit={save} noValidate>
      <label>Target books
        <input type="number" name="target" min="1" step="1" required inputMode="numeric"
          defaultValue={initial.target ?? ""} aria-invalid={!!error} aria-describedby={error ? "goal-error" : undefined} />
      </label>
      <button type="submit" disabled={pending}>Save goal</button>
    </form>
    {error && <p id="goal-error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </>;
}

export function AnnualReadingGoal({ year, filters }: { year: string | null; filters: Record<string, string> }) {
  const result = useResource<Goal>(year ? `${goalApi}?year=${encodeURIComponent(year)}` : goalApi);
  return <section className="annual-goal" aria-labelledby="annual-goal-title">
    <h2 id="annual-goal-title">Annual Reading Goal</h2>
    {!result ? <p role="status">Loading your reading goal…</p>
      : "error" in result ? <p role="alert">{errorMessage(result.error)}</p>
        : <>
          <form className="catalog-filters" action="/my-library" aria-label="Reading goal year">
            {Object.entries(filters).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
            <label>Goal year
              <input type="number" name="year" min="1" max="9999" step="1" required inputMode="numeric"
                defaultValue={result.data.year} />
            </label>
            <button type="submit">View year</button>
          </form>
          <GoalTarget key={result.data.year} initial={result.data} />
        </>}
  </section>;
}
