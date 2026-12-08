export type Role = "reader" | "librarian";
export type Identity = { email: string; role: Role };
export type Page = { title: string; roles?: readonly Role[] };

export function pageAccess(page: Page | undefined, account: Identity | null) {
  if (!page) return "not-found";
  if (!account) return "sign-in";
  if (page.roles && !page.roles.includes(account.role)) return "forbidden";
  return "allowed";
}
