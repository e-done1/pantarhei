import type {
  CompanionCatalogSnapshot,
  CompanionIdentityRecord,
  CompanionTab,
} from "../services/companionBridge.ts";

export interface CompanionAccessProfile {
  isBarista: boolean;
  isDrinker: boolean;
  isAdminBarista: boolean;
  canUseVoiceControl: boolean;
  allowedTabs: CompanionTab[];
}

/**
 * Resolves Mobile Companion tab & privilege access from the paired identity
 * and the tablet's latest published catalog role list.
 */
export function resolveCompanionRoleAccess(
  identity: CompanionIdentityRecord | null,
  catalog: CompanionCatalogSnapshot | null
): CompanionAccessProfile {
  if (!identity) {
    return {
      isBarista: false,
      isDrinker: false,
      isAdminBarista: false,
      canUseVoiceControl: false,
      allowedTabs: ["checkin"],
    };
  }

  const matchedBaristaRole = (catalog?.baristaRoles || []).find(
    (r) =>
      (identity.baristaId && r.id === identity.baristaId) ||
      r.id === identity.entityId ||
      (identity.personId && r.personId && r.personId === identity.personId) ||
      (identity.qrToken && r.qrToken && r.qrToken === identity.qrToken)
  );

  const isBarista = Boolean(
    identity.role === "barista" || identity.role === "both" || matchedBaristaRole
  );
  const isDrinker = Boolean(
    identity.role === "customer" || identity.role === "both" || Boolean(identity.customerId)
  );
  const isAdminBarista = Boolean(
    isBarista &&
      (matchedBaristaRole?.isAdmin ||
        (catalog?.adminBaristaId &&
          (catalog.adminBaristaId === identity.baristaId ||
            catalog.adminBaristaId === identity.entityId)))
  );

  let allowedTabs: CompanionTab[];
  if (isAdminBarista) {
    allowedTabs = ["checkin", "planner", "live", "beans", "transfer", "admin"];
  } else if (isBarista) {
    allowedTabs = ["checkin", "planner", "live", "beans", "transfer"];
  } else {
    allowedTabs = ["checkin", "history"];
  }

  return {
    isBarista,
    isDrinker,
    isAdminBarista,
    canUseVoiceControl: isBarista,
    allowedTabs,
  };
}
