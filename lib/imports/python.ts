import { maskCode } from "./mask-code";
import { joinPath, parentOf, type RepoPaths, withParents } from "./repo-paths";
import type { FoundImport, ImportFinder, Target } from "./types";

// from a.b import c, d      from . import (c,\n d)
const FROM_IMPORT =
  /^[ \t]*from[ \t]+(\.*)[ \t]*([\w.]*)[ \t]+import[ \t]*(\([^)]*\)|(?:[^\n;\\]|\\\r?\n)+)/gm;
// import a.b, c as d
const IMPORT = /^[ \t]*import[ \t]+([\w.]+(?:[ \t]+as[ \t]+\w+)?(?:[ \t]*,[ \t]*[\w.]+(?:[ \t]+as[ \t]+\w+)?)*)/gm;

// Python's own modules. A local file can share a name with one of these, and
// "import logging" almost always means Python's.
const BUILT_IN = new Set(
  `abc argparse array ast asyncio base64 bisect calendar cmd code codecs collections
  concurrent configparser contextlib copy csv ctypes dataclasses datetime decimal
  difflib dis email enum errno fractions ftplib functools gc getpass glob graphlib
  gzip hashlib heapq hmac html http imaplib importlib inspect io ipaddress itertools
  json keyword locale logging math mimetypes multiprocessing numbers operator os
  pathlib pickle pkgutil platform pprint profile queue random re sched secrets select
  selectors shelve shlex shutil signal site smtplib socket sqlite3 ssl stat statistics
  string struct subprocess symtable sys tempfile test textwrap threading time timeit
  token tokenize tomllib trace traceback types typing unittest urllib uuid venv
  warnings weakref xml zipfile zlib zoneinfo`.split(/\s+/),
);

export function createPythonFinder(paths: RepoPaths): ImportFinder {
  return (file) => {
    const masked = maskCode(file.content, "python");
    const folder = parentOf(file.path);
    const found: FoundImport[] = [];

    for (const match of masked.matchAll(FROM_IMPORT)) {
      const [, dots, module, list] = match;
      const names = list
        .replace(/[()\\]/g, " ")
        .split(",")
        .map((item) => item.trim().split(/\s+/)[0])
        .filter((name) => /^\w+$/.test(name));
      const base = dots
        ? findRelative(folder, dots.length, module)
        : findAbsolute(folder, module);
      if (base === null) continue;

      const targets: Target[] = [];
      for (const name of names) {
        // "from app import models" can mean the file app/models.py, or
        // something defined in app/__init__.py.
        const target = findModule(joinPath(base, name)) ?? findModule(base);
        if (target) targets.push(target);
      }
      // "from app.models import *" has no names.
      if (names.length === 0) {
        const target = findModule(base);
        if (target) targets.push(target);
      }
      found.push({ index: match.index, targets });
    }

    for (const match of masked.matchAll(IMPORT)) {
      const targets = match[1].split(",").flatMap((item) => {
        const base = findAbsolute(folder, item.trim().split(/\s+/)[0]);
        return (base !== null && findModule(base)) || [];
      });
      found.push({ index: match.index, targets });
    }
    return found;
  };

  function findModule(path: string | null): Target | null {
    if (path === null) return null;
    const candidates = [`${path}.py`, path ? `${path}/__init__.py` : "__init__.py"];
    const match = candidates.find((candidate) => paths.hasFile(candidate));
    return match === undefined ? null : { to: match, toType: "file" };
  }

  // One dot is the file's own folder, two dots the one above, and so on.
  function findRelative(folder: string, dots: number, module: string) {
    return joinPath(folder, "../".repeat(dots - 1), module.replaceAll(".", "/"));
  }

  function findAbsolute(folder: string, module: string): string | null {
    if (!module || BUILT_IN.has(module.split(".")[0])) return null;
    const modulePath = module.replaceAll(".", "/");
    for (const parent of withParents(folder)) {
      // Python looks for modules beside a package, never inside it.
      if (paths.hasFile(joinPath(parent, "__init__.py")!)) continue;
      for (const root of [parent, joinPath(parent, "src")!]) {
        const path = joinPath(root, modulePath)!;
        if (findModule(path) || paths.folderHas(path, ".py")) return path;
      }
    }
    return null;
  }
}
