import { githubLink } from "@/lib/github/links";
import type { ImportLink } from "@/lib/imports/types";
import type { RepoSuccess } from "@/lib/repo-response";
import { count } from "./count";

/** Lists the links we found by reading import lines, grouped by file. */
export function ImportLinks({ result }: { result: RepoSuccess }) {
  const { links, uncheckedLanguages } = result;
  const groups = new Map<string, ImportLink[]>();
  for (const link of links) {
    groups.set(link.from, [...(groups.get(link.from) ?? []), link]);
  }

  return (
    <section aria-labelledby="links-title">
      <h3 id="links-title">Connections found in the code</h3>
      {links.length > 0 ? (
        <>
          <p className="muted">
            {count(links.length, "import")} between parts of this repo, found by
            our own code without Gemini. Open the list, then a file to see its
            imports. Each line number opens the import on GitHub.
          </p>
          <details>
            <summary>Show {count(links.length, "import")}</summary>
            <div className="nested">
              {[...groups].map(([from, fromLinks]) => (
                <details key={from}>
                  <summary>
                    {from}{" "}
                    <span className="reason">
                      {count(fromLinks.length, "import")}
                    </span>
                  </summary>
                  <ul>
                    {fromLinks.map((link) => (
                      <li key={link.to}>
                        <a
                          href={githubLink(result, link.toType, link.to)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {link.to || "Top folder"}
                        </a>{" "}
                        <span className="source">
                          (
                          <a
                            href={`${githubLink(result, "file", from)}#L${link.line}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            line {link.line}
                          </a>
                          )
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </details>
        </>
      ) : (
        <p className="muted">
          No imports between the files we read and the rest of this repo.
        </p>
      )}
      {uncheckedLanguages.length > 0 && (
        <p className="muted">
          We can&apos;t check imports in {uncheckedLanguages.join(", ")} yet, so
          connections in that code are missing here.
        </p>
      )}
    </section>
  );
}
