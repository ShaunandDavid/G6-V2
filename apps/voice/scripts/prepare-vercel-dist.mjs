import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const distDir = path.join(appDir, "dist");
const workspacePackages = new Set([
  "audit",
  "auth",
  "config",
  "core",
  "db",
  "integrations",
  "observability",
  "workflows",
]);

await writeFile(
  path.join(distDir, "index.js"),
  'export { handleVoiceRequest } from "./apps/voice/src/index.js";\n',
);
await writeFile(
  path.join(distDir, "index.d.ts"),
  'export { handleVoiceRequest } from "./apps/voice/src/index.js";\n',
);

for (const filePath of await listJavaScriptFiles(distDir)) {
  const source = await readFile(filePath, "utf8");
  const rewritten = source.replace(
    /((?:from\s+|import\s*\(\s*)["'])([^"']+)(["'])/g,
    (match, prefix, specifier, suffix) => {
      const workspaceMatch = /^@xenteck\/([^/]+)$/.exec(specifier);
      if (workspaceMatch?.[1] && workspacePackages.has(workspaceMatch[1])) {
        const target = path.join(
          distDir,
          "packages",
          workspaceMatch[1],
          "src",
          "index.js",
        );
        return `${prefix}${toImportSpecifier(filePath, target)}${suffix}`;
      }

      if (
        specifier.startsWith(".") &&
        !path.extname(specifier) &&
        !specifier.endsWith("/")
      ) {
        return `${prefix}${specifier}.js${suffix}`;
      }

      return match;
    },
  );

  if (rewritten !== source) {
    await writeFile(filePath, rewritten);
  }
}

async function listJavaScriptFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        return listJavaScriptFiles(entryPath);
      }
      return entry.isFile() && entry.name.endsWith(".js") ? [entryPath] : [];
    }),
  );
  return files.flat();
}

function toImportSpecifier(fromFile, toFile) {
  const relativePath = path.relative(path.dirname(fromFile), toFile);
  const normalized = relativePath.split(path.sep).join("/");
  return normalized.startsWith(".") ? normalized : `./${normalized}`;
}
