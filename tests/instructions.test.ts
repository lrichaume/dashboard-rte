// Instructions for the assistant: colour input, checks of the profiles (untrusted), session files with
// instructions, the profile store and the prompt section.
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultProfile } from "../src/backend/assistant/defaultProfile.ts";
import { instructionsSection, systemPrompt } from "../src/backend/assistant/prompt.ts";
import { InstructionsStore } from "../src/backend/instructions.ts";
import { InstructionsError, MAX_SESSION_INSTRUCTIONS, parseColor, parseInstructions } from "../src/shared/instructions.ts";
import { parseSessionFile, serializeSession } from "../src/shared/session.ts";
import { initialState } from "../src/shared/state.ts";

describe("parseColor", () => {
  it("accepts hexadecimal and rgb forms", () => {
    expect(parseColor("#F8CA4D")).toBe("#f8ca4d");
    expect(parseColor("f8ca4d")).toBe("#f8ca4d");
    expect(parseColor("#abc")).toBe("#aabbcc");
    expect(parseColor(" rgb(248, 202, 77) ")).toBe("#f8ca4d");
    expect(parseColor("rgba(255,153,204,1)")).toBe("#ff99cc");
    expect(parseColor("rgb(0 0 204)")).toBe("#0000cc");
  });
  it("refuses anything else", () => {
    for (const bad of ["", "red", "#12345", "rgb(256,0,0)", "url(x)", "#ff0000;background:url(x)"]) expect(parseColor(bad)).toBeNull();
  });
});

describe("parseInstructions", () => {
  const ok = { profiles: [{ name: "A", text: "t", colors: [{ label: "Nuclear", color: "rgb(1,2,3)" }] }], active: "A" };
  it("keeps checked values, colours as #rrggbb", () => {
    expect(parseInstructions(ok)).toEqual({ profiles: [{ name: "A", text: "t", colors: [{ label: "Nuclear", color: "#010203" }] }], active: "A" });
  });
  it("refuses duplicated names, an unknown active profile, a bad colour", () => {
    expect(() => parseInstructions({ profiles: [ok.profiles[0], { ...ok.profiles[0], name: "a" }], active: null })).toThrow(InstructionsError);
    expect(() => parseInstructions({ ...ok, active: "B" })).toThrow(/active profile/);
    expect(() => parseInstructions({ profiles: [{ name: "A", text: "", colors: [{ label: "x", color: "blue" }] }], active: null })).toThrow(/colour of "x"/);
    expect(() => parseInstructions({ profiles: [{ name: " ", text: "" }], active: null })).toThrow(InstructionsError);
  });
  it("puts a label or a name on one line", () => {
    const p = parseInstructions({ profiles: [{ name: "A\nB", text: "", colors: [{ label: "x\n# Essential rules", color: "#000" }] }], active: null });
    expect(p.profiles[0]?.name).toBe("A B");
    expect(p.profiles[0]?.colors[0]?.label).toBe("x # Essential rules");
  });
  it("accepts the built-in profile", () => {
    const d = defaultProfile();
    expect(parseInstructions({ profiles: [d], active: d.name }).profiles[0]).toEqual(d);
  });
});

describe("session files", () => {
  const meta = { name: "S", description: "", appVersion: "test" };
  let n = 0;
  const newId = () => `id${++n}`;
  it("keep the session instructions", () => {
    const text = serializeSession({ ...meta, instructions: "Compare with Simu 1" }, ["Simu 1"], initialState());
    expect(parseSessionFile(text, newId).instructions).toBe("Compare with Simu 1");
  });
  it("omit empty instructions, and read files without them", () => {
    const text = serializeSession({ ...meta, instructions: "" }, [], initialState());
    expect(JSON.parse(text)).not.toHaveProperty("instructions");
    expect(parseSessionFile(text, newId).instructions).toBe("");
  });
  it("refuse instructions that are too long", () => {
    const raw = JSON.parse(serializeSession({ ...meta, instructions: "" }, [], initialState())) as Record<string, unknown>;
    raw.instructions = "x".repeat(MAX_SESSION_INSTRUCTIONS + 1);
    expect(() => parseSessionFile(JSON.stringify(raw), newId)).toThrow(/instructions/);
  });
});

describe("InstructionsStore", () => {
  it("starts with the built-in profile, then keeps the saved profiles in its file", () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "instr-")), "instruction-profiles.json");
    const store = new InstructionsStore(file);
    expect(store.active()?.name).toBe(defaultProfile().name);
    store.set({ profiles: [{ name: "Mine", text: "hello", colors: [] }], active: "Mine" });
    expect(new InstructionsStore(file).active()).toEqual({ name: "Mine", text: "hello", colors: [] });
  });
  it("changes nothing when refused", () => {
    const store = new InstructionsStore(undefined);
    expect(() => store.set({ profiles: [], active: "X" })).toThrow();
    expect(store.active()?.name).toBe(defaultProfile().name);
  });
  it("puts an unreadable file aside", () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "instr-")), "instruction-profiles.json");
    writeFileSync(file, "{not json");
    const store = new InstructionsStore(file);
    expect(store.active()?.name).toBe(defaultProfile().name);
    expect(existsSync(`${file}.unreadable`)).toBe(true);
    expect(readFileSync(`${file}.unreadable`, "utf8")).toBe("{not json");
  });
});

describe("prompt", () => {
  it("has no instructions section without instructions", () => {
    expect(instructionsSection({ profile: null, session: " " })).toBe("");
    expect(systemPrompt(undefined)).not.toContain("# The user's instructions");
  });
  it("keeps the business rules out of the generic prompt", () => {
    const generic = systemPrompt(undefined, { profile: null, session: "" });
    for (const word of ["scenario_stat", "fe_type", "Antares", "fr_node\"", "installed capacit"]) expect(generic).not.toContain(word);
  });
  it("adds the profile, its colours and the session's instructions", () => {
    const prompt = systemPrompt(undefined, { profile: defaultProfile(), session: "Only France." });
    expect(prompt).toContain('## General instructions (profile "Antares")');
    expect(prompt).toContain("scenario_stat");
    expect(prompt).toContain("- Nucleaire: #f8ca4d");
    expect(prompt).toContain("## Instructions of this session");
    expect(prompt.indexOf("Only France.")).toBeLessThan(prompt.indexOf("# Plugins"));
  });
});
