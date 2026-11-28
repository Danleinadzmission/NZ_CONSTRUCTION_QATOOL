// Works out which project is open from the URL, e.g. /projects/abc-123 -> "abc-123".
// Returns null on pages that aren't inside a project (like /projects or /projects/new).
export function currentProjectId(pathname: string): string | null {
  const match = /^\/projects\/([^/]+)/.exec(pathname);
  if (!match || match[1] === "new") return null;
  return match[1];
}
