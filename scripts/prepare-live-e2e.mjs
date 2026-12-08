import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import Database from "better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import ts from "typescript";

const repo = fs.realpathSync(fileURLToPath(new URL("..", import.meta.url)));
const appRoot = path.join(repo, ".next", "live-e2e-app");
const stateRoot = path.join(repo, "data", "live-e2e");
assert.equal(fs.realpathSync(process.cwd()), appRoot, "Run this initializer through Start-LiveE2E.ps1.");

const dbFile = path.join(stateRoot, "competency.db");
const packageFile = path.join(repo, "packages", "javascript-foundations-test-v0.1.0.json");
const reference = JSON.parse(fs.readFileSync(packageFile, "utf8"));
assert.equal(reference.subject, "JavaScript Foundations (Test)");

// Load the staged TypeScript modules with their existing extensionless imports.
const loadStagedModule = createRequire(import.meta.url);
loadStagedModule.extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(outputText, filename);
};
const { competencyPackageSchema } = loadStagedModule(path.join(appRoot, "src/lib/competency/schema.ts"));
const { validateRelationships } = loadStagedModule(path.join(appRoot, "src/lib/competency/validator.ts"));
const pkg = competencyPackageSchema.parse(reference);
assert.deepEqual(validateRelationships(pkg), [], "The test bank failed the existing relationship validator.");

if (fs.existsSync(dbFile)) {
  const existingDb = new Database(dbFile, { readonly: true, fileMustExist: true });
  try {
    if (existingDb.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'packages'").get()) {
      const catalog = existingDb.prepare("SELECT package_id, version, subject FROM packages").all();
      assert(catalog.every((row) => row.package_id === pkg.packageId &&
        row.version === pkg.version && row.subject === pkg.subject), "The target database contains a package outside this live test.");
    }
  } finally {
    existingDb.close();
  }
}

const { db } = loadStagedModule(path.join(appRoot, "src/lib/db/index.ts"));
assert.equal(fs.realpathSync(db.$client.name), dbFile, "The staged application opened an unexpected database.");
migrate(db, { migrationsFolder: path.join(repo, "drizzle") });
const existing = db.$client.prepare("SELECT definition FROM packages").get();
if (existing) {
  assert(isDeepStrictEqual(competencyPackageSchema.parse(JSON.parse(existing.definition)), pkg),
    "The imported test bank differs from the file. Existing test history was preserved.");
} else {
  const { loadPackage } = loadStagedModule(path.join(appRoot, "src/lib/competency/loader.ts"));
  const result = loadPackage(reference);
  assert(result.success, "The test package failed to import through the existing package loader.");
}

const model = process.argv[2]?.trim();
const preferences = path.join(stateRoot, "ai-settings.json");
if (model && !fs.existsSync(preferences)) {
  fs.writeFileSync(preferences, JSON.stringify({ provider: "siwc", model }), { flag: "wx" });
}
db.$client.close();
console.log(`Prepared ${pkg.subject} v${pkg.version} (${pkg.competencies.length} competencies, ${pkg.questions.length} questions).`);
