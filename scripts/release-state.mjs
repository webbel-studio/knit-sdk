// Decides whether the current commit has something to release.
//
//   node scripts/release-state.mjs [--require-tip] [--dry-run]
//
// Writes `needed`, `version`, `has_release` and `target` to $GITHUB_OUTPUT.
// Because a release now starts from a push to main instead of a tag, this pins the
// source commit of a version: a half-published version may only be completed from
// the commit that published the first package.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";

const PACKAGES = ["core", "editor", "ui-shared", "react", "solid", "cli"];
const flags = new Set(process.argv.slice(2));
const dryRun = flags.has("--dry-run");

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

function run(command, args) {
  return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

const sha = process.env.GITHUB_SHA || run("git", ["rev-parse", "HEAD"]).trim();
const manifests = PACKAGES.map((dir) =>
  JSON.parse(readFileSync(`packages/${dir}/package.json`, "utf8")),
);
const { version } = manifests[0];
const mismatched = manifests.filter((pkg) => pkg.version !== version);
if (mismatched.length > 0) {
  fail(`Versions differ: ${manifests.map((pkg) => `${pkg.name}@${pkg.version}`).join(", ")}`);
}

/** Returns null when the version is not on the registry. */
function published(spec) {
  try {
    const out = run("npm", ["view", spec, "version", "gitHead", "--json"]).trim();
    return out ? JSON.parse(out) : null;
  } catch (error) {
    if (`${error.stdout}${error.stderr}`.includes("E404")) return null;
    fail(`npm view ${spec} failed: ${error.stderr}`);
  }
}

function releaseExists(tag) {
  try {
    run("gh", ["release", "view", tag, "--json", "tagName"]);
    return true;
  } catch (error) {
    if (`${error.stderr}`.includes("release not found")) return false;
    fail(`gh release view ${tag} failed: ${error.stderr}`);
  }
}

const states = manifests.map((pkg) => {
  const spec = `${pkg.name}@${version}`;
  return { spec, info: published(spec) };
});
const done = states.filter((state) => state.info);
const pending = states.filter((state) => !state.info);
const hasRelease = releaseExists(`v${version}`);

if (!dryRun && done.length > 0 && pending.length > 0) {
  const other = done.filter((state) => state.info.gitHead !== sha);
  if (other.length > 0) {
    fail(
      `v${version} is partly published from another commit (${other
        .map((state) => `${state.spec}: ${state.info.gitHead ?? "unknown"}`)
        .join(", ")}). Re-run the failed run of that commit, or bump the version.`,
    );
  }
}

// An old run (re-run or approved late) must not publish a source that main has moved past.
if (!dryRun && flags.has("--require-tip") && done.length === 0) {
  const tip = run("git", ["ls-remote", "origin", "refs/heads/main"]).split(/\s/)[0];
  if (tip !== sha) fail(`${sha} is no longer the tip of main (${tip}). Use the newer run.`);
}

const target = done[0]?.info.gitHead ?? (done.length === 0 ? sha : "");
if (!hasRelease && !target) fail(`Cannot tell which commit published v${version}.`);

const outputs = {
  needed: String(pending.length > 0 || !hasRelease),
  version,
  has_release: String(hasRelease),
  target,
};
const lines = Object.entries(outputs)
  .map(([key, value]) => `${key}=${value}\n`)
  .join("");
process.stdout.write(`unpublished: ${pending.map((s) => s.spec).join(", ") || "none"}\n${lines}`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, lines);
