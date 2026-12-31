#!/usr/bin/env node
// D-25: chặn token trong file kết quả test trước khi commit/nộp.
// Quét mọi file văn bản trong docs/30-test-execution/ (và các đường dẫn truyền thêm), báo
// chuỗi có dạng JWT (header.payload.signature, header bắt đầu "eyJ") hoặc khoá setup_data
// trong summary k6. Thoát mã 1 nếu có. Không in token ra màn hình, chỉ in file:dòng.
//
//   node scripts/testdocs/check_no_jwt_in_results.mjs [đường dẫn ...]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";

const JWT = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/;
const SETUP_DATA = /"setup_data"\s*:/;
const TEXT = new Set([".json", ".txt", ".md", ".csv", ".log", ".html", ".xml"]);
const roots = process.argv.length > 2 ? process.argv.slice(2) : ["docs/30-test-execution"];

const files = [];
const walk = (p) => {
  const st = statSync(p);
  if (st.isDirectory()) for (const name of readdirSync(p)) walk(join(p, name));
  else if (TEXT.has(extname(p).toLowerCase())) files.push(p);
};
roots.forEach(walk);

const hits = [];
for (const file of files) {
  readFileSync(file, "utf8").split(/\r?\n/).forEach((line, i) => {
    if (JWT.test(line)) hits.push(`${file}:${i + 1}: chuỗi dạng JWT`);
    if (file.endsWith(".json") && SETUP_DATA.test(line)) hits.push(`${file}:${i + 1}: summary k6 còn setup_data`);
  });
}
if (hits.length) {
  console.error(`D-25: ${hits.length} vi phạm trong ${files.length} file:\n${hits.join("\n")}`);
  process.exit(1);
}
console.log(`D-25: không có token/setup_data trong ${files.length} file kết quả (${roots.join(", ")}).`);
