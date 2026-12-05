import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  getConsent,
  getDataVersion,
  getDefaultConfig,
  getFormOptions,
  getModels,
  getPairById,
  getPairs,
  getPoems,
  getSpecialItem,
  validateDataDirectory,
} from "@/lib/data";

describe("data layer", () => {
  it("loads expected counts and getters from /data", () => {
    expect(getPoems()).toHaveLength(40);
    const models = getModels();
    expect(models).toHaveLength(10);
    expect(models.filter((m) => m.llm_type === "Bangla-specific")).toHaveLength(5);
    expect(models.filter((m) => m.llm_type === "Multilingual")).toHaveLength(5);
    expect(getPairs()).toHaveLength(400);
    expect(getPairById("P01_LLM_01")?.poem_id).toBe("P01");
    expect(getSpecialItem("PRACTICE_1")?.kind).toBe("practice");
    expect(getSpecialItem("ATTN_1")?.broken_side).toBe("B");
    expect(getConsent().ticks).toHaveLength(4);
    expect(getConsent().contact_email).toBeTruthy();
    const formOptions = getFormOptions();
    expect(formOptions.universities.at(-1)?.code).toBe("other");
    expect(formOptions.departments.at(-1)?.code).toBe("other");
    expect(getDefaultConfig().cap_per_pair).toBe(6);
    expect(getDefaultConfig().id_min_length).toBe(5);
    expect(getDefaultConfig().id_max_length).toBe(20);
    expect(getDataVersion()).toMatch(/^[0-9a-f]{12}$/);
  });

  it("validates demo data in non-production mode and fails in --production mode", () => {
    const devRes = validateDataDirectory(undefined, { production: false });
    expect(devRes.ok).toBe(true);
    expect(devRes.errors).toEqual([]);

    const prodRes = validateDataDirectory(undefined, { production: true });
    expect(prodRes.ok).toBe(false);
    expect(prodRes.errors.some((e) => e.includes("is_mock: true"))).toBe(true);
    expect(prodRes.errors.some((e) => e.includes("placeholders"))).toBe(true);
  });

  it("warns without failing when fewer than 400 pairs are present", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bp-data-test-"));
    try {
      const srcDir = path.join(process.cwd(), "data");
      for (const file of fs.readdirSync(srcDir)) {
        if (file === "pairs.json") {
          const pairs = getPairs().slice(0, 370);
          fs.writeFileSync(path.join(tmpDir, file), JSON.stringify(pairs));
        } else {
          fs.copyFileSync(path.join(srcDir, file), path.join(tmpDir, file));
        }
      }
      const res = validateDataDirectory(tmpDir, { production: false });
      expect(res.ok).toBe(true);
      expect(res.warnings.some((w) => w.includes("370 pairs"))).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
