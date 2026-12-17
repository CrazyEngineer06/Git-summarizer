import type { RepoFile } from "../github/repo-data";
import { maskCode } from "./mask-code";
import { joinPath, parentOf, type RepoPaths } from "./repo-paths";
import type { ImportFinder, Target } from "./types";

const NAMESPACE = /^[ \t]*namespace[ \t]+([\w.]+)/gm;
// using A.B;   global using A.B;   using static A.B.C;   using X = A.B.C;
const USING =
  /^[ \t]*(?:global[ \t]+)?using[ \t]+(?:static[ \t]+)?(?:\w+[ \t]*=[ \t]*)?([\w.]+)[ \t]*;/gm;

/** Says that a namespace starts at a folder: "Shop.Web" is in src/Web. */
type Root = { namespace: string; folder: string };

/** C# imports namespaces, which by convention follow the folder names. */
export function createCSharpFinder(
  files: RepoFile[],
  paths: RepoPaths,
): ImportFinder {
  const roots = files
    .flatMap((file) => [...readProject(file), ...readNamespaces(file)])
    .sort((a, b) => b.namespace.length - a.namespace.length);

  return (file) =>
    [...maskCode(file.content, "csharp").matchAll(USING)].map((match) => {
      const target = findNamespace(match[1]) ?? findClass(match[1]);
      return { index: match.index, targets: target ? [target] : [] };
    });

  function findNamespace(name: string): Target | null {
    for (const root of roots) {
      if (name !== root.namespace && !name.startsWith(`${root.namespace}.`)) {
        continue;
      }
      const rest = name.slice(root.namespace.length).replaceAll(".", "/");
      const folder = joinPath(root.folder, rest);
      if (folder !== null && paths.folderHas(folder, ".cs")) {
        return { to: folder, toType: "folder" };
      }
    }
    return null;
  }

  // "using static Shop.Web.Money" names a class instead of a namespace.
  function findClass(name: string): Target | null {
    const dot = name.lastIndexOf(".");
    const folder = dot > 0 ? findNamespace(name.slice(0, dot)) : null;
    const path = folder && joinPath(folder.to, `${name.slice(dot + 1)}.cs`);
    return path && paths.hasFile(path) ? { to: path, toType: "file" } : null;
  }
}

/** A project's namespace is its file name, unless the file sets another. */
function readProject(file: RepoFile): Root[] {
  const name = /([^/]+)\.csproj$/.exec(file.path)?.[1];
  if (!name) return [];
  const custom = /<RootNamespace>\s*([\w.]+)\s*<\/RootNamespace>/.exec(file.content);
  return [{ namespace: custom?.[1] ?? name, folder: parentOf(file.path) }];
}

/**
 * Learns from files we read. If src/Web/Pages/A.cs says "Shop.Web.Pages",
 * then Shop.Web.Pages is src/Web/Pages, Shop.Web is src/Web, and Shop is src.
 * We ignore names that don't match the folder, because projects sometimes put
 * code in someone else's namespace, such as Microsoft.Extensions.
 */
function readNamespaces(file: RepoFile): Root[] {
  if (!file.path.endsWith(".cs")) return [];
  const roots: Root[] = [];
  for (const match of maskCode(file.content, "csharp").matchAll(NAMESPACE)) {
    let namespace = match[1];
    let folder = parentOf(file.path);
    while (folder) {
      const folderName = folder.slice(folder.lastIndexOf("/") + 1);
      const matches =
        namespace === folderName || namespace.endsWith(`.${folderName}`);
      if (!matches) break;
      roots.push({ namespace, folder });
      namespace = namespace.slice(0, -folderName.length - 1);
      folder = parentOf(folder);
      if (!namespace) break;
      // The part that is left belongs to the folder above.
      roots.push({ namespace, folder });
    }
  }
  return roots;
}
