import { fetchJson } from "./lib";
import type { Adapter, Entry } from "./types";

// Each core row is one mean over the four suites, on a 0–100 point scale.
// The other studies count checks, decisions or jobs and are not comparable.
const SOURCE = "https://workgrade.org/results/scores.json";
const REPO = "https://github.com/WorkgradeAI/workgrade-benchmarks";

interface Result {
  study: string;
  model: string;
  condition: string;
  effort: string;
  points: number;
  total: number;
  unit: string;
  suites?: number;
}

export const workgrade: Adapter = {
  slug: "workgrade",
  async fetchSnapshot() {
    const data = await fetchJson<{ schema: string; rows: Result[] }>(SOURCE);
    if (data.schema !== "workgrade-results/v1" || !Array.isArray(data.rows)) {
      throw new Error("workgrade: unrecognized results format");
    }
    const seen = new Set<string>();
    const entries: Entry[] = data.rows
      .filter((r) => r.study === "core")
      .map((r) => {
        if (
          typeof r.model !== "string" || !r.model.trim() ||
          typeof r.effort !== "string" || !r.effort.trim() ||
          (r.condition !== "bare" && r.condition !== "equipped") ||
          r.unit !== "points" || r.total !== 100 || r.suites !== 4 ||
          !Number.isFinite(r.points) || r.points < 0 || r.points > 100
        ) {
          throw new Error("workgrade: invalid core comparison row");
        }
        const key = JSON.stringify([r.model, r.condition, r.effort]);
        if (seen.has(key)) throw new Error("workgrade: duplicate configuration");
        seen.add(key);
        const tools = r.condition === "bare" ? "no tools" : "with tools";
        return {
          rank: 0,
          model: r.model,
          variant: `${tools}, ${r.effort}`,
          score: r.points,
          display: `${r.points.toFixed(2)}/100`,
        };
      })
      .sort((a, b) => b.score - a.score || a.model.localeCompare(b.model) ||
        a.variant.localeCompare(b.variant))
      .map((e, i) => ({ ...e, rank: i + 1 }));

    if (new Set(entries.map((e) => e.model)).size < 2) {
      throw new Error("workgrade: no model comparison available");
    }
    return {
      benchmark: {
        slug: "workgrade",
        name: "Workgrade",
        tagline: "Can an AI finish a job when the invoice, booking or approval changes?",
        owner: { name: "Workgrade by Utlyze", xHandle: "WorkgradeAI" },
        siteUrl: "https://workgrade.org/results/?study=core#scores",
        repoUrl: REPO,
        scoreLabel: "Core points",
        direction: "higher-better",
        scoreExplainer:
          "Mean points out of 100 across four suites covering 12 simulated business tasks. Exact checks and blind review both count. Acting without approval can zero a task. Variants show tool access and thinking effort.",
      },
      retrievedAt: new Date().toISOString(),
      sourceDataUrl: SOURCE,
      entries,
    };
  },
};
