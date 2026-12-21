// Instruction profiles of this computer (see shared/instructions.ts), kept by the backend in a JSON file when one
// is given (Electron: the app's user data folder), in memory otherwise. First launch: the built-in profile.
// Not part of the dashboard, of sessions or of the undo history.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { parseInstructions, type InstructionProfile, type InstructionProfiles, type InstructionsInfo } from "../shared/instructions.ts";
import { defaultProfile } from "./assistant/defaultProfile.ts";

const initial = (): InstructionProfiles => {
  const profile = defaultProfile();
  return { profiles: [profile], active: profile.name };
};

export class InstructionsStore {
  private value: InstructionProfiles = initial();
  private readonly file: string | undefined;

  constructor(file: string | undefined) {
    this.file = file;
    if (file === undefined) return;
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      return; // first launch: the built-in profile
    }
    try {
      this.value = parseInstructions(JSON.parse(text));
    } catch (e) {
      // a damaged file is kept aside rather than overwritten at the next change
      console.error("[backend] unreadable instruction profiles, built-in profile used:", e);
      try {
        renameSync(file, `${file}.unreadable`);
      } catch {
        // nothing more to do
      }
    }
  }

  info(): InstructionsInfo {
    return { ...structuredClone(this.value), defaultProfile: defaultProfile() };
  }

  /** The profile the assistant uses, or null. */
  active(): InstructionProfile | null {
    return this.value.profiles.find((p) => p.name === this.value.active) ?? null;
  }

  /** Replaces all the profiles (untrusted: checked entirely, nothing changes if refused). */
  set(raw: unknown): InstructionsInfo {
    const value = parseInstructions(raw);
    if (this.file !== undefined) {
      const tmp = `${this.file}.tmp`;
      writeFileSync(tmp, JSON.stringify(value, null, 2));
      renameSync(tmp, this.file);
    }
    this.value = value;
    return this.info();
  }
}
