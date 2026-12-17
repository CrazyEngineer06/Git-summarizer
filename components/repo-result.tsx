import type { RepoFile } from "@/lib/github/repo-data";
import type { RepoSuccess } from "@/lib/repo-response";
import type { ReactNode } from "react";
import { count } from "./count";
import { ImportLinks } from "./import-links";

type Props = { result: RepoSuccess; children: ReactNode };

/** Shows the repo's details, with the summary (children) near the top. */
export function RepoResult({ result, children }: Props) {
  const { owner, repo, commit, fileCount, folderCount, files } = result;
  const { leftOutCount, leftOutPaths, skipped } = result;
  const characters = files.reduce((sum, file) => sum + file.content.length, 0);

  return (
    <section className="result" aria-labelledby="result-title">
      <h2 id="result-title">
        {owner}/{repo}
      </h2>
      <p className="muted">
        {result.fromCache ? "Loaded from the cache" : "Fetched from GitHub"} ·{" "}
        {count(fileCount, "file")} · {count(folderCount, "folder")} · commit{" "}
        <code>{commit.slice(0, 7)}</code>
      </p>

      {files.length === 0 && (
        <p>
          This repository has no code or documentation that we can read, so
          there is nothing to summarize.
        </p>
      )}

      {children}

      <ImportLinks result={result} />

      <h3>Files picked for analysis</h3>
      {files.length > 0 ? (
        <>
          <p className="muted">
            {count(files.length, "file")}, about{" "}
            {Math.ceil(characters / 1000).toLocaleString("en")} KB, most
            important first. Open the list, then a file to see its content.
          </p>
          <details>
            <summary>Show {count(files.length, "file")}</summary>
            <div className="nested">
              {files.map((file) => (
                <FileDetails key={file.path} file={file} />
              ))}
            </div>
          </details>
        </>
      ) : (
        <p className="muted">No readable code or documentation found.</p>
      )}

      {leftOutCount > 0 && (
        <>
          <h3>Left out to stay within the limits</h3>
          <details>
            <summary>{count(leftOutCount, "less important file")}</summary>
            <ul className="file-list" tabIndex={0}>
              {leftOutPaths.map((path) => (
                <li key={path}>{path}</li>
              ))}
              {leftOutCount > leftOutPaths.length && (
                <li>
                  …and {count(leftOutCount - leftOutPaths.length, "more file")}
                </li>
              )}
            </ul>
          </details>
        </>
      )}

      {skipped.length > 0 && (
        <>
          <h3>Skipped</h3>
          <ul>
            {skipped.map((group) => (
              <li key={group.reason}>
                {group.reason}: {count(group.count, "file")}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function FileDetails({ file }: { file: RepoFile }) {
  return (
    <details>
      <summary>
        {file.path}{" "}
        <span className="reason">
          {file.reason}
          {file.isCut && " (first 20 KB only)"}
        </span>
      </summary>
      {/* React shows this as plain text, so HTML in a README can't run. */}
      <pre tabIndex={0}>{file.content}</pre>
    </details>
  );
}
