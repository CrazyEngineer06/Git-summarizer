import { RepoForm } from "@/components/repo-form";

export default function HomePage() {
  return (
    <main>
      <h1>Repo Summarizer</h1>
      <p className="intro">
        Paste a public GitHub repository to get a plain-English summary and
        diagrams of how it works.
      </p>
      <RepoForm />
    </main>
  );
}
