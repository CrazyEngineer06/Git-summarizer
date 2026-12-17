# Repo Summarizer

Paste the link of a public GitHub repository and get:

- a plain-English summary: what it is for, its tech stack, its folders and how to run it
- an architecture diagram: the main parts and how they connect
- a flowchart: one important user or data flow, step by step

Every box opens the matching file, folder or line of code on GitHub. It is made for developers who are new to a codebase.

This version runs only on your own computer. It isn't ready to be put online: `plan.md` lists what is missing.

## Setup

You need [Node.js](https://nodejs.org) 22.12 or newer and a Gemini API key from [Google AI Studio](https://aistudio.google.com).

1. Install the packages:

   ```
   npm install
   ```

2. Copy `.env.example` to a new file called `.env.local`, and fill in `GEMINI_API_KEY`. A file called `.env` works too. Git ignores both, so your key stays out of the repository.

3. Start the app, then open http://localhost:3000:

   ```
   npm run dev
   ```

## Settings

| Name | Needed? | What it does |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes | Lets the app use Gemini. |
| `GITHUB_TOKEN` | No | Raises GitHub's limit from 60 to 5,000 requests an hour. The token needs no permissions. |
| `GEMINI_MODEL` | No | Uses another Gemini model. The default is `gemini-3.5-flash-lite`. |

Restart the app after you change a setting.

## What it costs

- **GitHub:** a new repository needs up to about 43 requests. Without a token, that is roughly one new repository an hour. One you have already opened needs 2, unless it has changed.
- **Gemini:** three questions for each new repository. Results are saved in `.cache/`, so the same version of a repository is never asked about twice. Delete that folder to start fresh.

Google may use what you send on the free tier to improve its products. The app only sends files from public repositories.

## How far to trust the results

- **Solid arrows** are imports that our own code found. In Go, Java and C#, they can also be a use of a name that another file defines.
- **Dashed arrows** rest on a line of code that Gemini pointed to. We check that the line exists, but Gemini may have misread it.
- Descriptions, labels and the order of steps are Gemini's, and it can be wrong.
- The app reads up to 40 files per repository, so it can miss things in large ones.
- Imports are checked in JavaScript, TypeScript, Python, Java, Go and C#. Other languages only get dashed arrows.

## When something goes wrong

| Message | What to do |
| --- | --- |
| Repository not found | Check the link. Private repositories aren't supported. |
| GitHub's request limit has been reached | Wait until the time shown, or add a `GITHUB_TOKEN`. |
| Gemini is still too busy | The app has already tried four times. Wait a few minutes, then press "Try again". |
| Gemini rejected the key | Check `GEMINI_API_KEY`, then restart the app. |
| This repository is too large | GitHub can't list all its files in one request, so the app can't analyze it. |

The window where you started the app shows more details.

## For developers

- `npm test`: run the automated tests
- `npm run typecheck`: check the types
- `npm run build`: check that the finished app builds

`plan.md` explains the decisions. `PROGRESS.md` explains what was built at each step, and where to find it.
