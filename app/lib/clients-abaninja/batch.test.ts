import { describe, expect, it, vi } from "vitest";

vi.mock("../core/logger.server", () => ({ logError: vi.fn() }));

const { batchMessage, batchProgress, runBatch } = await import("./batch");

const names = (n: number) => Array.from({ length: n }, (_, index) => `Fiche ${index + 1}`);

describe("runBatch", () => {
  it("s'arrête à 15 fiches et dit combien il en reste", async () => {
    const report = await runBatch(names(20), (name) => name, async () => ({ ok: true, message: "" }));
    expect(report).toEqual({ done: 15, failures: [], remaining: 5 });
  });

  it("s'arrête quand les 45 secondes sont passées", async () => {
    let clock = 0;
    const report = await runBatch(
      names(5),
      (name) => name,
      async () => {
        clock += 20_000;
        return { ok: true, message: "" };
      },
      () => clock,
    );
    expect(report).toEqual({ done: 3, failures: [], remaining: 2 });
  });

  it("continue après un échec et le garde", async () => {
    const report = await runBatch(names(3), (name) => name, async (name) => ({ ok: name !== "Fiche 2", message: "refusé" }));
    expect(report).toEqual({ done: 2, failures: [{ name: "Fiche 2", message: "refusé" }], remaining: 0 });
  });
});

describe("batchMessage", () => {
  it("dit ce qui est fait, ce qui a échoué et que la suite part toute seule", () => {
    expect(batchMessage({ done: 12, failures: [{ name: "Hôtel du Parc", message: "refusé" }], remaining: 30 }, "reliée")).toBe(
      "12 fiches reliées. 1 n’a pas marché (Hôtel du Parc\u202F: refusé). Encore 30\u202F: la suite part toute seule, laissez la page ouverte.",
    );
  });

  it("compte les fiches des envois précédents du même lot", () => {
    expect(batchMessage({ done: 3, failures: [], remaining: 0 }, "créée", 45)).toBe("48 fiches créées.");
  });

  it("s'arrête et demande un nouveau toucher quand un envoi n'a rien pu faire", () => {
    const failures = Array.from({ length: 15 }, (_, index) => ({ name: `Fiche ${index}`, message: "refusé" }));
    expect(batchMessage({ done: 0, failures, remaining: 5 }, "créée", 30)).toBe(
      "30 fiches créées. 15 n’ont pas marché (Fiche 0\u202F: refusé). Encore 5\u202F: touchez à nouveau le bouton.",
    );
  });

  it("accorde au singulier", () => {
    expect(batchMessage({ done: 1, failures: [], remaining: 0 }, "créée")).toBe("1 fiche créée.");
    expect(batchMessage({ done: 0, failures: [], remaining: 0 }, "créée")).toBe("0 fiche créée.");
  });
});

describe("batchProgress", () => {
  it("enchaîne tant qu'un envoi avance et qu'il en reste", () => {
    expect(batchProgress({ done: 15, failures: [], remaining: 40 }, 15)).toEqual({ done: 30, remaining: 40, continues: true });
    expect(batchProgress({ done: 4, failures: [], remaining: 0 }, 30)).toEqual({ done: 34, remaining: 0, continues: false });
    expect(batchProgress({ done: 0, failures: [{ name: "A", message: "refusé" }], remaining: 9 }, 0)).toMatchObject({ continues: false });
  });
});

describe("runBatch : imprévu", () => {
  it("garde le compte rendu quand une fiche lève une exception", async () => {
    const report = await runBatch(
      names(3),
      (name) => name,
      async (name) => {
        if (name === "Fiche 2") throw new Error("base indisponible");
        return { ok: true, message: "" };
      },
    );
    expect(report.done).toBe(2);
    expect(report.failures).toEqual([{ name: "Fiche 2", message: "Ça n’a pas marché. Rechargez la page, puis réessayez." }]);
  });
});
