import { useState, type FormEvent } from "react";
import { errorMessage } from "./api.js";

export type Label = { id: string; label: string };

export function LabelEditor({ labels, field, onAdd, onRemove }: {
  labels: Label[];
  field: string;
  onAdd: (label: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function save(mutate: () => Promise<void>) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await mutate();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const label = String(new FormData(form).get("label") ?? "");
    void save(async () => {
      await onAdd(label);
      form.reset();
    });
  }

  return <>
    {labels.length > 0 && <ul>{labels.map(({ id, label }) => <li key={id}>
      <span>{label}</span>{" "}<button type="button" aria-label={`Remove ${field.toLowerCase()}: ${label}`}
        disabled={pending} onClick={() => void save(() => onRemove(id))}>Remove</button>
    </li>)}</ul>}
    <form className="catalog-filters" onSubmit={add}>
      <label>{field} <input name="label" disabled={pending} /></label>
      <button disabled={pending}>Add {field.toLowerCase()}</button>
    </form>
    {error && <p role="alert">{error}</p>}
  </>;
}
