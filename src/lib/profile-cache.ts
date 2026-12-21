import type {
  BridgeConfig,
  BridgeRemindersResponse,
  SkillCard,
} from "@shared/index";

export interface ProfileSecondaryCache {
  bridgeConfig: BridgeConfig | null;
  reminders: BridgeRemindersResponse | null;
  skills: SkillCard[] | null;
}

export const profileSecondaryCache: ProfileSecondaryCache = {
  bridgeConfig: null,
  reminders: null,
  skills: null,
};

export function resetProfileViewCache(): void {
  profileSecondaryCache.bridgeConfig = null;
  profileSecondaryCache.reminders = null;
  profileSecondaryCache.skills = null;
}
