#!/usr/bin/env node
// Dựng gói nộp submission/: render KIEM_THU.md và PROJECT1.md ra PDF (Mermaid -> PNG bằng
// mermaid-cli, Markdown -> HTML bằng marked, HTML -> PDF A4 bằng puppeteer),
// chép test-cases.xlsx. Công cụ cài NGOÀI repo, không thêm dependency vào package.json:
//
//   mkdir -p "$TEMP/pdfkit" && cd "$TEMP/pdfkit" && npm init -y && npm i @mermaid-js/mermaid-cli marked
//   (puppeteer + Chromium đi kèm mermaid-cli; muốn dùng Chrome/Edge có sẵn thì đặt PUPPETEER_EXECUTABLE_PATH)
//   node scripts/testdocs/build_submission.mjs [--kit <thư mục pdfkit>] [--work <thư mục tạm>]
//
// Mặc định kit = $PDFKIT_DIR hoặc %TEMP%/pdfkit; work = %TEMP%/subbuild. File trung gian
// (ảnh sơ đồ, .md đã thay mermaid, .html) nằm ở thư mục work, ngoài repo. Chạy từ gốc repo.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const root = process.cwd();
const kit = resolve(opt("--kit", process.env.PDFKIT_DIR || join(tmpdir(), "pdfkit")));
const work = resolve(opt("--work", join(tmpdir(), "subbuild")));
const out = join(root, "submission");
const bin = (name) => join(kit, "node_modules", ".bin", process.platform === "win32" ? `${name}.cmd` : name);

const modulePath = (pkg) => join(kit, "node_modules", pkg);
if (!existsSync(bin("mmdc")) || !existsSync(modulePath("marked")) || !existsSync(modulePath("puppeteer"))) {
  console.error(`Thiếu công cụ trong ${kit}. Cài: cd "${kit}" && npm i @mermaid-js/mermaid-cli marked`);
  process.exit(1);
}
const importKit = async (pkg) => {
  const meta = JSON.parse(readFileSync(join(modulePath(pkg), "package.json"), "utf8"));
  const entry = meta.exports?.["."]?.import ?? meta.module ?? meta.main;
  const target = typeof entry === "string" ? entry : entry.default;
  return import(pathToFileURL(join(modulePath(pkg), target)).href);
};
const { marked } = await importKit("marked");
const puppeteer = (await importKit("puppeteer")).default;
mkdirSync(work, { recursive: true });
mkdirSync(out, { recursive: true });

const css = `
@page { size: A4; }
body { font-family: "Segoe UI", Arial, "Noto Sans", sans-serif; font-size: 10.5pt; line-height: 1.45; color: #111; }
h1 { font-size: 19pt; border-bottom: 2px solid #333; padding-bottom: 4px; }
h2 { font-size: 15pt; border-bottom: 1px solid #999; padding-bottom: 2px; margin-top: 1.4em; }
h3 { font-size: 12.5pt; } h4 { font-size: 11pt; }
h1, h2, h3, h4 { page-break-after: avoid; }
table { width: 100%; border-collapse: collapse; font-size: 8.5pt; margin: 0.6em 0; table-layout: auto; }
th, td { border: 1px solid #888; padding: 3px 5px; vertical-align: top; word-break: break-word; overflow-wrap: anywhere; }
th { background: #eee; }
tr { page-break-inside: avoid; }
code { font-family: Consolas, "Courier New", monospace; font-size: 8.5pt; background: #f3f3f3; padding: 0 2px; overflow-wrap: anywhere; }
pre { background: #f6f6f6; border: 1px solid #ddd; padding: 6px; font-size: 8pt; white-space: pre-wrap; word-break: break-word; }
pre code { background: none; }
img { max-width: 100%; height: auto; display: block; margin: 0.6em auto; page-break-inside: avoid; }
blockquote { border-left: 3px solid #aaa; margin-left: 0; padding-left: 10px; color: #333; }
`;

const run = (cmd, cmdArgs) => {
  const r = spawnSync(`"${cmd}"`, cmdArgs.map((a) => `"${a}"`), { stdio: "inherit", shell: true, cwd: work });
  if (r.status !== 0) {
    console.error(`Lỗi khi chạy ${cmd} ${cmdArgs.join(" ")}`);
    process.exit(r.status ?? 1);
  }
};

const browser = await puppeteer.launch(
  process.env.PUPPETEER_EXECUTABLE_PATH ? { executablePath: process.env.PUPPETEER_EXECUTABLE_PATH } : {},
);
for (const name of ["KIEM_THU", "PROJECT1"]) {
  const src = join(root, "docs", "50-reports", `${name}.md`);
  const input = join(work, `in_${name}.md`);
  const rendered = join(work, `${name}.md`);
  copyFileSync(src, input);
  // mermaid-cli thay mỗi khối ```mermaid bằng ảnh PNG (scale 2, nền trắng) cạnh file .md đầu ra.
  run(bin("mmdc"), ["-i", input, "-o", rendered, "-e", "png", "-s", "2", "-b", "white"]);
  const body = marked.parse(readFileSync(rendered, "utf8"), { gfm: true });
  const html = join(work, `${name}.html`);
  writeFileSync(
    html,
    `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${name}</title><style>${css}</style></head><body>${body}</body></html>`,
    "utf8",
  );
  const page = await browser.newPage();
  await page.goto(pathToFileURL(html).href, { waitUntil: "networkidle0" });
  await page.pdf({
    path: join(out, `${name}.pdf`),
    format: "A4",
    margin: { top: "18mm", bottom: "18mm", left: "16mm", right: "16mm" },
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: "<span></span>",
    footerTemplate:
      '<div style="font-size:8px;width:100%;text-align:center;color:#666"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
  });
  await page.close();
  console.log(`-> submission/${name}.pdf`);
}
await browser.close();
copyFileSync(join(root, "docs", "20-test-design", "test-cases.xlsx"), join(out, "test-cases.xlsx"));
console.log("-> submission/test-cases.xlsx");
