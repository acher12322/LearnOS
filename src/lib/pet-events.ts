export type PetEventType = "celebrate" | "focus_start" | "pomodoro_done" | "pet_wave";

export interface PetEventDetail {
  type: PetEventType;
  label?: string;
}

export const PET_EVENT_NAME = "learnos-pet-event";

export function emitPetEvent(type: PetEventType, label?: string): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent<PetEventDetail>(PET_EVENT_NAME, {
        detail: { type, label },
      })
    );
  } catch {
    // ignore in non-browser envs
  }
}
