import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { pageAccess, type Identity, type Page } from "./page-access.js";
import { BookDetails, Catalog } from "./catalog.js";
import { MyLibrary } from "./shelf.js";
import { Moderation } from "./moderation.js";
import { ReadingStats } from "./reading-stats.js";

const sessionUrl = "/api/session";
const pages = new Map<string, Page>([
  ["/catalog", { title: "Catalog" }],
  ["/my-library", { title: "My Library" }],
  ["/my-library/stats", { title: "Reading Stats" }],
  ["/moderation", { title: "Moderation", roles: ["librarian"] }],
]);

type SessionState =
  | { state: "loading" | "failed" }
  | { state: "ready"; account: Identity | null };

function SignIn() {
  const [missing, setMissing] = useState({ email: false, password: false });
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;

    const email = emailInput.current?.value.trim() ?? "";
    const password = passwordInput.current?.value ?? "";
    const missingFields = { email: !email, password: !password.trim() };
    setMissing(missingFields);
    setError("");
    if (missingFields.email || missingFields.password) {
      (missingFields.email ? emailInput : passwordInput).current?.focus();
      return;
    }

    submitting.current = true;
    setPending(true);
    try {
      const response = await fetch(sessionUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (response.ok) {
        window.location.replace("/catalog");
        return;
      }
      setError(response.status === 401 ? "Email or password is incorrect." : "Could not sign in. Try again.");
    } catch {
      setError("Could not sign in. Try again.");
    }
    submitting.current = false;
    setPending(false);
  }

  return (
    <>
      <h1>Sign in</h1>
      <form className="sign-in" noValidate onSubmit={submit}>
        <label htmlFor="email">Email</label>
        <input id="email" ref={emailInput} type="email" autoComplete="username" required
          aria-invalid={missing.email} aria-describedby={missing.email ? "email-error" : undefined} />
        {missing.email && <span id="email-error" role="alert">Enter your email.</span>}
        <label htmlFor="password">Password</label>
        <input id="password" ref={passwordInput} type="password" autoComplete="current-password" required
          aria-invalid={missing.password} aria-describedby={missing.password ? "password-error" : undefined} />
        {missing.password && <span id="password-error" role="alert">Enter your password.</span>}
        <button type="submit" disabled={pending}>Sign in</button>
        {pending && <p role="status">Signing in…</p>}
        {error && <p role="alert">{error}</p>}
      </form>
    </>
  );
}

function Shell({ account, children }: { account: Identity | null; children: ReactNode }) {
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");

  async function signOut() {
    setSigningOut(true);
    setError("");
    try {
      const response = await fetch(sessionUrl, { method: "DELETE" });
      if (!response.ok) throw new Error("Sign-out failed.");
      window.location.replace("/login");
    } catch {
      setError("Could not sign out. Try again.");
      setSigningOut(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <span className="app-brand">MyLibrary</span>
        {account && (
          <>
            <nav aria-label="Primary">
              <a href="/catalog" aria-current={window.location.pathname === "/catalog" ? "page" : undefined}>Catalog</a>
              <a href="/my-library" aria-current={window.location.pathname === "/my-library" ? "page" : undefined}>My Library</a>
              {account.role === "librarian" &&
                <a href="/moderation" aria-current={window.location.pathname === "/moderation" ? "page" : undefined}>Moderation</a>}
            </nav>
            <span className="app-identity">{account.email} ({account.role})</span>
            <button type="button" disabled={signingOut} onClick={signOut}>Sign out</button>
            {error && <p role="alert">{error}</p>}
          </>
        )}
      </header>
      <main className="app-main">{children}</main>
    </div>
  );
}

export function ProtectedPage({ page, account }: { page: Page | undefined; account: Identity | null }) {
  switch (pageAccess(page, account)) {
    case "not-found":
      return <><h1>Page not found</h1><p>There’s no page at this address.</p></>;
    case "forbidden":
      return <><h1>Access denied</h1><p>Your account does not have permission to view this page.</p></>;
    case "allowed":
      return <h1>{page?.title}</h1>;
    default:
      return <p role="status">Opening sign-in…</p>;
  }
}

export function App() {
  const [session, setSession] = useState<SessionState>({ state: "loading" });
  const path = window.location.pathname;
  const bookIsbn = /^\/books\/([^/]+)$/.exec(path)?.[1];
  const page = pages.get(path) ?? (bookIsbn ? { title: "Book details" } : undefined);
  const account = session.state === "ready" ? session.account : null;
  let redirect: string | undefined;
  if (session.state === "ready") {
    if (path === "/") redirect = account ? "/catalog" : "/login";
    else if (path === "/login" && account) redirect = "/catalog";
    else if (pageAccess(page, account) === "sign-in") redirect = "/login";
  }

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(sessionUrl, { signal: controller.signal });
        if (response.status === 401) setSession({ state: "ready", account: null });
        else if (response.ok) setSession({ state: "ready", account: await response.json() });
        else throw new Error("Session check failed.");
      } catch {
        if (!controller.signal.aborted) setSession({ state: "failed" });
      }
    })();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (redirect) window.location.replace(redirect);
  }, [redirect]);

  useEffect(() => {
    // A history-restored document must not reuse its old signed-in UI state.
    function recheckAfterHistoryRestore(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener("pageshow", recheckAfterHistoryRestore);
    return () => window.removeEventListener("pageshow", recheckAfterHistoryRestore);
  }, []);

  if (session.state === "failed") {
    return <Shell account={null}><h1>Could not check your sign-in</h1><button onClick={() => window.location.reload()}>Retry</button></Shell>;
  }

  return (
    <Shell account={account}>
      {session.state === "loading" || redirect
        ? <p role="status">Loading…</p>
        : path === "/login"
          ? <SignIn />
          : account && path === "/catalog"
            ? <Catalog />
            : account && bookIsbn
              ? <BookDetails isbn13={bookIsbn} canCurate={account.role === "librarian"} />
              : account && path === "/my-library/stats"
                ? <ReadingStats />
                : account && path === "/my-library"
                  ? <MyLibrary />
                  : path === "/moderation" && pageAccess(page, account) === "allowed"
                    ? <Moderation />
                    : <ProtectedPage page={page} account={account} />}
    </Shell>
  );
}
