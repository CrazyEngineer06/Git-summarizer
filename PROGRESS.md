# Progress: what was built at each step

`plan.md` says what we intend to build and why. This file says what has been built so far, how it works, and how it was tested.

**Done:** all eight milestones of version 1. `plan.md` lists what must be added before a public launch.

**Known weak spots**
- Gemini's free tier is often busy. The app retries by itself, but can still give up after about a minute.
- A flow can only go through the 40 files we picked, so it may stop early in a large project.
- For libraries, such as gin, Gemini may choose a side topic instead of the main flow.

## The journey of a URL today

1. You paste a URL, and the browser checks it. *(Milestone 1)*
2. The server checks it again, then asks GitHub for the latest commit and the file list. *(Milestone 2)*
3. Our rules pick the most useful files, and only those are downloaded. *(Milestone 3)*
4. Our code reads the import lines to find real links between files. *(Milestone 5)*
5. The page shows the picked files and the links.
6. Gemini reads them and writes a summary, which we check before showing it. *(Milestone 4)*
7. Gemini also suggests the main parts and connections. We check those and draw the diagram. *(Milestone 6)*
8. Gemini follows one flow through the code. We check every step and draw the flowchart. *(Milestone 7)*

GitHub data and summaries are saved in `.cache/`, so a repo with no new commits loads quickly the second time.

## Milestone 1: app skeleton

**Goal:** a page with a URL box that tells good links from bad ones.

**What I did**
- Set up Next.js, TypeScript and Vitest, which runs our automated tests.
- Wrote the URL check. It accepts links with or without `https://`, with `.git`, or pointing inside a repo.
- Limited the app to your own computer. By default, Next.js also makes it reachable from your Wi-Fi network.

**Main files**
- `lib/github/parse-repo-url.ts`: checks the URL and pulls out the owner and repo name.
- `components/repo-form.tsx`: the form.
- `app/page.tsx`, `app/layout.tsx` and `app/globals.css`: the page and its styles.
 
**Worth understanding**
- The check compares the whole hostname. Only looking for the text "github.com" would let `github.com.evil.example` through.
- It returns `{ ok: true, value }` or `{ ok: false, error }` instead of throwing an error. TypeScript then makes us handle both cases.

## Milestone 2: GitHub fetch and cache

**Goal:** get a repo's file list, README and config files, and remember them.

**What I did**
- Connected to the GitHub API, with an optional token.
- Wrote a clear message for each problem: private or missing repo, empty repo, too large, rate limit, bad token, no connection.
- Built the cache behind two operations, `get` and `set`, so a database can replace the local files later.

**Main files**
- `lib/github/client.ts`: the only file that uses your GitHub token.
- `lib/github/load-repo.ts`: runs the fetching steps in order.
- `lib/cache/`: the cache. `index.ts` is the one place that chooses where data is stored.
- `app/api/repo/route.ts`: the server address that the browser calls.

**Worth understanding**
- The server checks the URL again, because anyone can call it without using our page.
- Saved data is labelled with the commit, so a new commit never shows an old result.
- Private repos are refused even if your token can open them.
- If the cache breaks, the app logs the problem and carries on without it.

## Milestone 3: file selection

**Goal:** choose the files that explain a project best, within a size limit.

**What I did**
- Wrote rules that skip dependencies, build output, lock files, binaries, and files that may contain secrets, such as `.env`.
- Gave every other file points, based on its name and folder.
- Limited the selection to 40 files, 20 KB per file and 300 KB in total.
- Made the page show why each file was picked.
- Added a check that enough GitHub requests are left before downloading starts.

**Main files** (in `lib/selection/`)
- `skip-rules.ts`: what we never read.
- `key-files.ts`: finds the README and config files.
- `score-file.ts`: gives points to the rest.
- `select-files.ts`: picks the best files that fit.

**Worth understanding**
- The choice uses only paths and sizes, so we don't download files just to reject them.
- Each pick from a folder lowers the score of its neighbours, so one big folder can't take every place.

**Fixed after trying five real projects**
- The main file of the Go project gin came 39th of 40. Larger files now win ties, which moved it to 10th.
- Generated files, test project settings and pull request templates no longer take up places.

## Milestone 4: written summary

**Goal:** explain the purpose, tech stack, folders and how to run the project.

**What I did**
- Connected to Gemini and required its answer in a fixed JSON shape.
- Dropped any item that points to a file or folder that doesn't exist.
- Linked each technology, folder and step to its source on GitHub.
- Saved summaries in the cache, so the same commit isn't paid for twice.
- Added messages for a missing key, rejected key, rate limit, unknown model and unusable answer, plus a "Try again" button.
- Renamed `RepoError` to `AppError`, because errors are no longer only about GitHub.

**Main files**
- `lib/llm/gemini.ts`: the only file that talks to Gemini.
- `lib/llm/repo-prompt.ts`: builds the text we send.
- `lib/summary/`: the summary's shape, its checks, and the steps to create it.
- `lib/api/handle-repo-request.ts`: request checks and error handling, shared by both server addresses.
- `components/summary-text.tsx`: shows the summary.

**Worth understanding**
- Repo text is treated as data. It is sent separately from our rules, between markers with a random code, and Gemini gets no tools. The answer is shown as plain text, never as HTML.
- Our check proves that a source exists, not that Gemini described it correctly.
- The summary loads separately, so you keep the file list if Gemini fails.

## Milestone 5: import checker

**Goal:** find real links between files, so the diagrams can't show made-up ones.

**What I did**
- Wrote import rules for JavaScript/TypeScript, Python, Java, Go and C#.
- Added a page section that lists every link, with the line that proves it.
- Named any language we can't check, so missing links aren't a mystery.
- Fixed a weakness from milestone 3: 40 downloads at once could stall. The app now downloads 8 at a time and retries once if the connection drops.
- Added a clearer message for when Gemini is busy.

**Main files** (in `lib/imports/`)
- `mask-code.ts`: blanks out comments and text, so `// import x` doesn't count.
- `javascript.ts`, `python.ts`, `java.ts`, `go.ts`, `csharp.ts`: the rules for each language.
- `find-imports.ts`: runs the right rules for each file and combines the results.

**Worth understanding**
- This uses no AI. The same code always gives the same links.
- A link is only kept if its target exists in the repo. When unsure, we leave it out.
- Go and C# links point to folders, because those languages import whole folders.

**What it can't see**
- Imports in files we didn't download, though a link can point to any file.
- Classes in the same Java package, Go folder or C# namespace, which use each other without an import.
- Connections that aren't imports, such as a page calling an API address. Dashed arrows will cover those.

**Tried on five real projects:** it found 320 links. The unmatched imports were external packages, apart from some Java code that is generated at build time and isn't in the repo.

## Milestone 6: architecture diagram

**Goal:** show the main parts and how they connect, without made-up parts or arrows.

**What I did**
- Asked Gemini for parts and connections as JSON, and gave it our list of real imports.
- Checked every suggestion against the code, and listed the rejected ones on the page.
- Wrote the Mermaid code ourselves from what was left.
- Made each part a link to its file or folder on GitHub.
- Made the page send the commit it is showing, so the summary, the diagram and "Try again" use no GitHub requests.

**Main files**
- `lib/diagram/diagram-data.ts`: the shape of Gemini's answer and of the checked diagram.
- `lib/diagram/check-diagram.ts`: decides what stays.
- `lib/diagram/find-proof.ts`: finds the line of code behind each arrow.
- `lib/diagram/to-mermaid.ts`: writes the Mermaid code.
- `components/mermaid-diagram.tsx`: draws it and adds the links.
- `lib/llm/load-answer.ts`: "use the saved answer or ask Gemini", shared with the summary.

**Worth understanding**
- A solid arrow needs an import. A dashed one needs a quoted line that really is in the code, and not only in a comment.
- Each file belongs to the closest part. If `app` and `app/api` are both parts, a file in `app/api` only counts for `app/api`.
- Gemini's answers vary. If it leaves out a connection that we know is real, our code adds it, labelled "imports", up to a limit that keeps the picture readable.
- The labels are still Gemini's words. The proof shows that a connection exists, not that the label describes it well.

**Fixed after trying three real projects**
- The first diagram had five unconnected parts out of nine, and cut-off text.
- Gemini named connections by path instead of by id, so all of them were rejected. The format now uses paths.
- Downloads now get three tries with a pause, because this connection sometimes drops.

## Milestone 7: flowchart

**Goal:** follow one important user or data flow through the code, step by step.

**What I did**
- Asked Gemini for one flow, where every step and arrow quotes a line of code.
- Checked each quote against the code, and left out what we couldn't find.
- Made each step open its exact line on GitHub.
- Reused the drawing, links and proof lists from milestone 6. A flowchart is a diagram whose parts are steps.

**Main files**
- `lib/flow/flow-data.ts`: the shape of Gemini's answer and of the checked flow.
- `lib/flow/check-flow.ts`: decides which steps and arrows stay.
- `lib/flow/names-target.ts`: checks that a line really points to the next file.
- `lib/flow/load-flow.ts`: the instructions for Gemini.
- `components/flow-details.tsx`: shows the result.

**Worth understanding**
- Steps are checked more strictly than parts. A part needs a real path, but a step needs a real line of code.
- Between two files, an arrow needs an import, or a line that names something in the other file: part of its path, or a function it defines.
- Inside one file, an arrow only needs a real line. We don't check that the steps run in that order.
- If a rejected step cuts the flow in two, we keep the longest piece and say that something was left out.

**Fixed after trying five real projects**
- Gemini "proved" an arrow with a real line that had nothing to do with the next step. That is why a line must now name its target.
- The first line of a function counted as a call to another file. It no longer does.
- When the same line was in two functions, we linked to the wrong one. We now pick the copy closest to the flow's other lines.

## Milestone 8: finish

**Goal:** make the app pleasant to use, and test it on all five languages.

**What I did**
- Added a progress list: files, summary, architecture, flow.
- Made the app wait and retry when Gemini is busy: after 5, 15 and 30 seconds.
- Improved the choice of files. Folders named after commands, queries or features now rank higher. Small helper files, such as lists of constants, rank lower.
- Made a repo without readable files say so, without asking Gemini.
- Added an error page, so a bug in our own code doesn't leave the page blank.
- Wrote `README.md`.

**Main files**
- `components/progress-list.tsx`: the progress list.
- `lib/llm/gemini.ts`: the waiting and retrying.
- `lib/selection/score-file.ts`: the new ranking rules.
- `app/error.tsx`: the error page.

**Worth understanding**
- We only retry the "busy" error. Repeating other errors, such as a reached limit, would waste your quota.
- The progress list only shows steps we can really see. There is no made-up percentage.
- New ranking rules mean different files, so everything saved earlier is made again once.

**Fixed after testing**
- Two correct kinds of arrow were rejected: a call to an address that the other file also contains, and a return to the file that made the call. Both are now accepted.
- One idea for choosing files made other projects worse, so I removed it.

## After version 1: dropdowns and a bigger architecture diagram

**What I did**
- Put the long lists "Files picked for analysis" and "Connections found in the code" behind buttons that open them.
- Redrew the architecture diagram in the style of GitDiagram: coloured groups with titles, 10 to 22 specific boxes instead of about 6, and the name, role and file in each box. All code is our own.
- Gave a starting point round ends, and a database the shape of a cylinder.
- Added zoom, drag to move, "Show all" and "Full screen".

**Main files**
- `lib/imports/find-uses.ts`: finds Go, Java and C# files that use each other without an import.
- `lib/diagram/find-hubs.ts`: lists the most used files, to help Gemini choose parts.
- `lib/diagram/add-parts.ts`: adds real files that Gemini forgot.
- `lib/diagram/group-colors.ts`: the colours, for light and dark mode.
- `components/use-pan-zoom.ts`: zooming and dragging.

**Worth understanding**
- GitDiagram also draws boxes without a file, such as "Browser users". We don't: every box is a real file or folder, and every arrow has proof.
- Our own code now adds some boxes and arrows. Those arrows have no label, because we know that two files connect, but not why.
- Boxes that nothing connects are left out, and listed under the rejected suggestions.
- `lib/utils.ts` and similar helpers only get an arrow if a box would have none otherwise. Nearly every file imports them, which hid the real structure.

**Fixed after testing**
- The first version of the new diagram had 17 boxes but only 6 arrows for one project. The two lists above and the added files raised that to about 15 boxes and 21 arrows.
- The check for Go mistook `http.FileSystem` for a type of the project itself. It now looks at the package name too.

## How it was tested

- **Automated tests:** 194, all passing. They use simulated GitHub and Gemini answers.
- **In a headless browser:** every milestone, on desktop. Phone-width layout was checked too.
- **With the real GitHub:** normal repos, a missing repo, a repo that is too large (`torvalds/linux`), and too few requests left.
- **Only simulated:** GitHub's bad token, private repo and empty repo errors, and most Gemini errors.
- **With the real Gemini:** the summary, diagram and flow for five projects, one per language, and the "busy" and "rejected key" errors.
- **Planted instructions:** a made-up repo told AI tools to lie about its purpose, add a fake part and recommend a harmful command. None of it reached the results. That is one test, not a guarantee.

## Packages added

- `next`, `react`, `react-dom`: the app itself.
- `zod`: checks that outside data has the shape we expect.
- `server-only`: makes the build fail if code that uses keys would reach the browser.
- `@google/genai`: Google's library for Gemini.
- `mermaid`: draws the diagrams. The browser only downloads it when there is one to draw.
- `typescript`, `vitest` and the `@types` packages: only used during development.

## Commands

- `npm run dev`: start the app at http://localhost:3000
- `npm test`: run the automated tests
- `npm run typecheck`: check the types
- `npm run build`: check that the finished app builds

## What to try next

Use it on a few repos you know well, and note where it is wrong. That will show what to improve first.
