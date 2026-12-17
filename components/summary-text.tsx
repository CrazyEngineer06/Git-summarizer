import { githubLink } from "@/lib/github/links";
import type { SummarySuccess } from "@/lib/repo-response";

type Props = { owner: string; repo: string; result: SummarySuccess };

export function SummaryText({ owner, repo, result }: Props) {
  const { summary, fromCache, commit } = result;
  const link = (type: "file" | "folder", path: string) => (
    <a
      href={githubLink({ owner, repo, commit }, type, path)}
      target="_blank"
      rel="noreferrer"
    >
      {path}
    </a>
  );

  // Everything from Gemini is shown as plain text, never as HTML.
  return (
    <>
      {summary.purpose.split(/\n\s*\n/).map((paragraph, i) => (
        <p key={i}>{paragraph}</p>
      ))}

      <h4>Tech stack</h4>
      {summary.techStack.length > 0 ? (
        <ul>
          {summary.techStack.map((tech, i) => (
            <li key={i}>
              <strong>{tech.name}</strong>: {tech.usedFor}{" "}
              <span className="source">({link("file", tech.source)})</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Not clear from the files we read.</p>
      )}

      <h4>Folder structure</h4>
      {summary.folders.length > 0 ? (
        <ul>
          {summary.folders.map((folder) => (
            <li key={folder.path}>
              {link("folder", folder.path)}: {folder.description}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No folders worth pointing out.</p>
      )}

      <h4>How to run it</h4>
      {summary.howToRun.length > 0 ? (
        <>
          <ol>
            {summary.howToRun.map((step, i) => (
              <li key={i}>
                {step.description}{" "}
                <span className="source">({link("file", step.source)})</span>
                {step.command && <pre tabIndex={0}>{step.command}</pre>}
              </li>
            ))}
          </ol>
          <p className="muted">
            Check each command against its source before you run it.
          </p>
        </>
      ) : (
        <p className="muted">The files we read don&apos;t explain this.</p>
      )}

      <p className="muted">
        Written by Gemini{fromCache && " (loaded from the cache)"}. It can make
        mistakes, so check important details in the code.
      </p>
    </>
  );
}
