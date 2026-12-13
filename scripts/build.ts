const BUNDLES: Array<{ entry: string; out: string; format?: "iife" | "esm" }> = [
  { entry: "src/boot.ts", out: "extension/boot.js", format: "iife" },
  { entry: "src/content.ts", out: "extension/content.js", format: "iife" },
  { entry: "src/background.ts", out: "extension/background.js", format: "iife" },
  { entry: "src/popup.ts", out: "extension/popup.js", format: "iife" },
  { entry: "src/demo.ts", out: "docs/demo.js", format: "esm" },
];

async function runBundle(entry: string, out: string, format: "iife" | "esm"): Promise<void> {
  const args = ["bundle", "--platform", "browser", "--format", format, entry, "-o", out];
  const cmd = new Deno.Command(Deno.execPath(), {
    args,
    stdout: "inherit",
    stderr: "inherit",
  });
  const result = await cmd.output();
  if (!result.success) {
    throw new Error(`Failed bundling ${entry} -> ${out} (exit ${result.code})`);
  }
}

async function validateManifest(): Promise<void> {
  const raw = await Deno.readTextFile("extension/manifest.json");
  const manifest = JSON.parse(raw) as {
    background?: { service_worker?: string };
    action?: { default_popup?: string };
    content_scripts?: Array<{ js?: string[]; css?: string[] }>;
  };

  const refs: string[] = [];
  if (manifest.background?.service_worker) refs.push(manifest.background.service_worker);
  if (manifest.action?.default_popup) refs.push(manifest.action.default_popup);
  for (const cs of manifest.content_scripts ?? []) {
    refs.push(...(cs.js ?? []), ...(cs.css ?? []));
  }

  for (const rel of refs) {
    const path = `extension/${rel}`;
    try {
      await Deno.stat(path);
    } catch {
      throw new Error(`Manifest references missing file: ${path}`);
    }
  }
  console.log(`Manifest OK (${refs.length} referenced files verified).`);
}

for (const b of BUNDLES) {
  await runBundle(b.entry, b.out, b.format ?? "iife");
}

await Deno.copyFile("extension/slack.css", "docs/slack.css");
await validateManifest();
console.log("Build complete: extension/ and docs/ are ready.");
