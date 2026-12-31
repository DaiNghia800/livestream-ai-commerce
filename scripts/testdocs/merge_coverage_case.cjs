/**
 * Merge an Istanbul coverage-final.json whose files appear twice with different
 * drive-letter case (Windows: `e:\...` and `E:\...`, 135 files on 2026-12-20).
 * Uses istanbul-lib-coverage (the library Vitest's reporters use): FileCoverage.merge
 * matches statements, functions and branches by source location, so copies with
 * different branch maps are unioned correctly.
 *
 *   node scripts/testdocs/merge_coverage_case.cjs <coverage-final.json> [out.json]
 */
const fs = require("fs");
const path = require("path");
const lib = require(path.resolve(__dirname, "../../services/commerce/node_modules/istanbul-lib-coverage"));

const [, , input, output] = process.argv;
const raw = JSON.parse(fs.readFileSync(input, "utf8"));
const map = lib.createCoverageMap({});
for (const [file, data] of Object.entries(raw)) {
  const key = file.toLowerCase();
  map.merge({ [key]: { ...data, path: key } });
}
const s = map.getCoverageSummary().toJSON();
const result = {
  files_in_report: Object.keys(raw).length,
  distinct_files: map.files().length,
  totals: Object.fromEntries(["statements", "branches", "functions", "lines"].map(
    (m) => [m, { covered: s[m].covered, total: s[m].total, pct: s[m].pct }])),
};
console.log(JSON.stringify(result, null, 2));
if (output) fs.writeFileSync(output, JSON.stringify(result, null, 2) + "\n");
