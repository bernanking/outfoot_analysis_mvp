import { mediaLimits } from "@outfoot/contracts";
import type { AnswerValue } from "@outfoot/questionnaire-definitions";
import { z } from "zod";

const draftSchema = z.object({
  definitionVersion: z.string(),
  submissionVersion: z.number().int().positive().nullable(),
  answers: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.array(z.string())])),
  step: z.union([z.string().min(1), z.number().int().nonnegative()]),
  returnToReview: z.boolean(),
  mediaOpened: z.boolean(),
  excludedPhotoIds: z.array(z.uuid()).max(2 * mediaLimits.perQuestionnaire),
});
export type QuestionnaireDraft = Omit<z.infer<typeof draftSchema>, "answers"> & { answers: Record<string, AnswerValue> };

const envelopeSchema = z.object({ expiresAt: z.string(), iv: z.string(), ciphertext: z.string() });
const prefix = "outfoot:questionnaire-draft:v1:";
const text = new TextEncoder();
const encode = (bytes: Uint8Array) => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
const decode = (encoded: string) => Uint8Array.from(atob(encoded), char => char.charCodeAt(0));

function envelope(raw: string | null) {
  try {
    return raw ? envelopeSchema.parse(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function hasQuestionnaireDrafts(): boolean {
  try {
    const storage = window.localStorage;
    let found = false;
    for (let index = storage.length - 1; index >= 0; index--) {
      const name = storage.key(index);
      if (!name?.startsWith(prefix)) continue;
      const stored = envelope(storage.getItem(name));
      if (stored && Date.parse(stored.expiresAt) > Date.now()) found = true;
      else storage.removeItem(name);
    }
    return found;
  } catch {
    return false;
  }
}

interface DraftStore {
  read(expiresAt: string): Promise<QuestionnaireDraft | null>;
  save(draft: QuestionnaireDraft, expiresAt: string, isCurrent: () => boolean): Promise<boolean>;
  clear(): void;
}

export async function openQuestionnaireDraftStore(token: string): Promise<DraftStore | null> {
  try {
    const storage = window.localStorage;
    const subtle = globalThis.crypto.subtle;
    const [digest, material] = await Promise.all([
      subtle.digest("SHA-256", text.encode(prefix + token)),
      subtle.importKey("raw", text.encode(token), "HKDF", false, ["deriveKey"]),
    ]);
    const id = prefix + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    const key = await subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: text.encode("outfoot"), info: text.encode(prefix) },
      material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
    );
    let observed = storage.getItem(id);
    const clear = () => {
      try {
        // A different tab may have saved another draft since this one last read it.
        if (storage.getItem(id) === observed) storage.removeItem(id);
        observed = storage.getItem(id);
      } catch { /* Browser storage may be disabled. */ }
    };
    return {
      async read(expiresAt) {
        try {
          observed = storage.getItem(id);
          const stored = envelope(observed);
          if (stored?.expiresAt !== expiresAt || !(Date.parse(expiresAt) > Date.now())) {
            clear();
            return null;
          }
          const plain = await subtle.decrypt(
            { name: "AES-GCM", iv: decode(stored.iv), additionalData: text.encode(id + expiresAt) },
            key, decode(stored.ciphertext),
          );
          return draftSchema.parse(JSON.parse(new TextDecoder().decode(plain)));
        } catch {
          clear();
          return null;
        }
      },
      async save(draft, expiresAt, isCurrent) {
        try {
          if (!(Date.parse(expiresAt) > Date.now())) return false;
          const iv = crypto.getRandomValues(new Uint8Array(12));
          const sealed = await subtle.encrypt(
            { name: "AES-GCM", iv, additionalData: text.encode(id + expiresAt) },
            key, text.encode(JSON.stringify(draft)),
          );
          if (!isCurrent() || storage.getItem(id) !== observed) return false;
          const next = JSON.stringify({ expiresAt, iv: encode(iv), ciphertext: encode(new Uint8Array(sealed)) });
          storage.setItem(id, next);
          observed = next;
          return true;
        } catch {
          return false;
        }
      },
      clear,
    };
  } catch {
    return null;
  }
}
