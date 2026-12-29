/**
 * Which registry a package belongs to when the request does not say. "name@version" is how npm writes it and how people write any
 * package, so a Python release was looked up on npm and reported as not existing (2026-12-29).
 */
import type { PackageSpec } from "./securityreview";

/** Whether the registry has this release: false only on its own 404; null when it was not asked or did not answer. */
export async function releaseExists(p: PackageSpec): Promise<boolean | null> {
  if (p.ecosystem !== "npm" && p.ecosystem !== "PyPI") return null;
  // npm has a document per exact release only: "4.17" is looked up by name.
  const url = p.ecosystem === "npm"
    ? `https://registry.npmjs.org/${encodeURIComponent(p.name).replace(/^%40/, "@")}/${/^\d+\.\d+\.\d+/.test(p.version) ? encodeURIComponent(p.version) : "latest"}`
    : `https://pypi.org/pypi/${encodeURIComponent(p.name)}/${encodeURIComponent(p.version)}/json`;
  try {
    const r = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(3_000) });
    await r.body?.cancel();
    // A package that exists says nothing about "4.17" or "4": only its 404 is an answer then.
    return r.status === 404 ? false : r.ok && !url.endsWith("/latest") ? true : null;
  } catch {
    return null;
  }
}

const at = (p: PackageSpec): string => `${p.name}@${p.version}`;

/** The packages with a guessed ecosystem settled by the registries themselves; `open` says, for each one left, why it could not be. */
export async function settleEcosystems(pkgs: PackageSpec[]): Promise<{ settled: PackageSpec[]; notes: string[]; open: string[] }> {
  const notes: string[] = [], open: string[] = [];
  const settled = await Promise.all(pkgs.map(async (p): Promise<PackageSpec | null> => {
    if (p.ecosystem === "Maven" && !p.name.includes(":")) {
      open.push(`A Maven package is named by group and artifact, and ${at(p)} has no group: send group:artifact:version.`);
      return null;
    }
    if (!p.guessed) return p;
    const { guessed: _g, ...plain } = p;
    const pypi: PackageSpec = { ...plain, ecosystem: "PyPI" };
    const [npmHas, pypiHas] = await Promise.all([releaseExists(p), releaseExists(pypi)]);
    if (npmHas) {
      if (pypiHas) notes.push(`${at(p)} exists on both npm and PyPI; the npm package was checked, so name PyPI if that one is meant.`);
      return { ...plain, published: true };
    }
    if (pypiHas) {
      notes.push(`No ecosystem was named: ${at(p)} is a PyPI release and not an npm one, so the PyPI package was checked.`);
      return { ...pypi, published: true };
    }
    // npm answers for the name alone when the version is not exact ("4.17"), and PyPI has none of that name and version.
    if (npmHas === null && pypiHas === false) return plain;
    open.push(npmHas === false && pypiHas === false ? `Neither npm nor PyPI has ${at(p)}, and no ecosystem was named, so it was not checked; it may belong to another registry.`
      : `Which registry ${at(p)} belongs to was not said and could not be read, so it was not checked.`);
    return null;
  }));
  return { settled: settled.filter((p): p is PackageSpec => p !== null), notes, open };
}

/** What is written as a versioned package but names no registry this can tell: "vendor/name@1.2.3". An e-mail address has no version. Pure. */
export function unplacedPackage(target: string): string | null {
  return /^\s*(?:(?:is|are|check|review|scan|audit)\s+)?([A-Za-z0-9][\w.-]*(?:[/:][\w.-]+)+@v?\d+(?:\.\d+)+[\w.+-]*)(?=$|[\s?,;])/i.exec(target.slice(0, 400))?.[1] ?? null;
}
