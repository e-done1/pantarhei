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

  const baristaRoles = Array.isArray(catalog?.baristaRoles) ? catalog.baristaRoles : [];
  const matchedBaristaRole = baristaRoles.find(
    (r) =>
      (identity.baristaId && r.id === identity.baristaId) ||
      r.id === identity.entityId ||
      (identity.personId && r.personId && r.personId === identity.personId)
  );

  // When the tablet has published a non-empty barista role directory, revoke stale Barista access
  // for accounts that have been deleted/demoted on the tablet.
  const isBarista =
    baristaRoles.length > 0
      ? Boolean(matchedBaristaRole)
      : Boolean(identity.role === "barista" || identity.role === "both" || matchedBaristaRole);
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
