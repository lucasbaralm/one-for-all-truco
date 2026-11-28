import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CATALOG, Category } from "@/lib/adedonha/categories";
import { AnswerForm, StopButton, fieldCheck } from "./AnswerForm";

const cats: Category[] = CATALOG.filter((c) => ["nome", "cep", "animal"].includes(c.id));
const form = (values: Record<string, string>, letter: string | null = "M", locked = false) =>
  renderToStaticMarkup(<AnswerForm categories={cats} letter={letter} values={values} locked={locked} onChange={() => {}} />);
/** The mark state of each field, in order. */
const checks = (html: string) => [...html.matchAll(/class="ade-field" data-check="(ok|letter|empty)"/g)].map((m) => m[1]);
/** Matches the attribute, not Tailwind's "disabled:" classes. */
const disabledCount = (html: string) => (html.match(/\sdisabled=""/g) ?? []).length;

describe("AnswerForm", () => {
  it("um campo grande por categoria, com o gancho de teste e o rótulo", () => {
    const html = form({});
    for (const c of cats) expect(html).toContain(`data-adedonha-input="${c.id}"`);
    expect(html).toContain("Cidade/Estado/País (CEP)");
    expect(html).toContain('maxLength="40"');
    expect(html).toContain('placeholder="M…"');
    // Enter: "next" until the last field, "done" on it
    expect(html.match(/enterKeyHint="next"/g)).toHaveLength(2);
    expect(html.match(/enterKeyHint="done"/g)).toHaveLength(1);
    expect(disabledCount(html)).toBe(0);
  });

  it("marca certo quando começa com a letra (acento não conta) e avisa quando não", () => {
    const html = form({ nome: "Márcia", cep: "Bahia", animal: "" });
    expect(checks(html)).toEqual(["ok", "letter", "empty"]);
    expect(html).toContain('value="Márcia"');
    expect(html).toContain("Não começa com M");
    expect(html).toContain('aria-invalid="true"');
    expect(checks(form({ nome: "Évora" }, "E"))).toEqual(["ok", "empty", "empty"]);
  });

  it("antes da letra aparecer (sorteio) nada é marcado; travado, nenhum campo aceita digitação", () => {
    expect(checks(form({ nome: "Márcia" }, null))).toEqual(["empty", "empty", "empty"]);
    expect(disabledCount(form({ nome: "Márcia" }, "M", true))).toBe(3);
  });

  it("fieldCheck: espaço em branco é vazio", () => {
    expect(fieldCheck("   ", "M")).toBe("empty");
    expect(fieldCheck(" mala", "M")).toBe("ok");
    expect(fieldCheck("Bola", "M")).toBe("letter");
  });
});

describe("StopButton", () => {
  const stop = (filled: number, total: number, open = true) => renderToStaticMarkup(<StopButton filled={filled} total={total} open={open} onStop={() => {}} />);

  it("só habilita com tudo preenchido", () => {
    const partial = stop(2, 3);
    expect(partial).toContain("data-adedonha-stop");
    expect(disabledCount(partial)).toBe(1);
    expect(partial).toContain("Preencha tudo pra gritar STOP (2/3)");
    const full = stop(3, 3);
    expect(disabledCount(full)).toBe(0);
    expect(full).toContain("STOP!");
    expect(full).toContain('data-ready="true"');
  });

  it("depois do STOP (ou no sorteio) fica travado mesmo com tudo preenchido", () => {
    expect(disabledCount(stop(3, 3, false))).toBe(1);
  });

  it("nenhum texto usa travessão", () => {
    for (const html of [stop(1, 3), stop(3, 3), form({ cep: "Bahia" })]) expect(html).not.toMatch(/[–—]| - /);
  });
});
