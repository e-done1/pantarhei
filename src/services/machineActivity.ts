/**
 * Single-Source Machine Activity & Shot Lifecycle Classification
 * Mirrors Decaid's official rest_v1.yml MachineState (20 states) & MachineSubstate (30 substates)
 * as well as /ws/v1/machine/shotState lifecycle events.
 */

export type RawMachineState =
  | "booting"
  | "busy"
  | "idle"
  | "sleeping"
  | "heating"
  | "preheating"
  | "espresso"
  | "hotWater"
  | "flush"
  | "steam"
  | "steamRinse"
  | "skipStep"
  | "cleaning"
  | "descaling"
  | "calibration"
  | "selfTest"
  | "airPurge"
  | "needsWater"
  | "error"
  | "fwUpgrade"
  | "schedIdle";

export type RawMachineSubstate =
  | "idle"
  | "preparingForShot"
  | "preinfusion"
  | "pouring"
  | "pouringDone"
  | "cleaningStart"
  | "cleaingGroup"
  | "cleaningGroup"
  | "cleanSoaking"
  | "cleaningSteam"
  | "pausedSteam"
  | "puffing"
  | "refillStopped"
  | "errorNaN"
  | "errorInf"
  | "errorGeneric"
  | "errorAcc"
  | "errorTSensor"
  | "errorPSensor"
  | "errorWLevel"
  | "errorDip"
  | "errorAssertion"
  | "errorUnsafe"
  | "errorInvalidParam"
  | "errorFlash"
  | "errorOOM"
  | "errorDeadline"
  | "errorHiCurrent"
  | "errorLoCurrent"
  | "errorBootFill"
  | "errorNoAC"
  | (string & {});

export type EspressoPhase = "heating" | "preinfusion" | "pouring" | "done";
export type SteamPhase = "heating" | "steaming" | "purging";
export type WaterPhase = "heating" | "pouring";
export type CleanPhase = "start" | "group" | "soak" | "steam";

export type MachineActivity =
  | { kind: "offline" }
  | { kind: "sleeping" }
  | { kind: "booting" }
  | { kind: "idle" }
  | { kind: "warmingUp" }
  | { kind: "heaterOff" }
  | { kind: "needsWater" }
  | { kind: "busy" }
  | { kind: "schedIdle" }
  | { kind: "skipStep" }
  | { kind: "calibration" }
  | { kind: "selfTest" }
  | { kind: "fwUpgrade" }
  | { kind: "espresso"; phase: EspressoPhase }
  | { kind: "steam"; phase: SteamPhase }
  | { kind: "hotWater"; phase: WaterPhase }
  | { kind: "flush" }
  | { kind: "steamRinse" }
  | { kind: "cleaning"; phase: CleanPhase }
  | { kind: "descaling"; phase: CleanPhase }
  | { kind: "airPurge" }
  | { kind: "error"; fault: string };

function isErrorSubstate(substate: string): boolean {
  return substate.toLowerCase().startsWith("error");
}

function espressoPhase(substate: string): EspressoPhase {
  switch (substate) {
    case "preparingForShot":
      return "heating";
    case "preinfusion":
      return "preinfusion";
    case "pouringDone":
      return "done";
    default:
      return "pouring";
  }
}

function cleanPhase(substate: string): CleanPhase {
  switch (substate) {
    case "cleaningStart":
      return "start";
    case "cleanSoaking":
      return "soak";
    case "cleaningSteam":
      return "steam";
    case "cleaingGroup":
    case "cleaningGroup":
    default:
      return "group";
  }
}

/**
 * Classifies a Decaid (state, substate) pair into an unambiguous UI-facing activity.
 */
export function deriveMachineActivity(
  rawState?: string | null,
  rawSubstate?: string | null
): MachineActivity {
  if (!rawState) return { kind: "offline" };

  const state = String(rawState).trim();
  const substate = String(rawSubstate || "idle").trim();
  const stateLower = state.toLowerCase();

  if (stateLower === "disconnected" || stateLower === "offline") {
    return { kind: "offline" };
  }
  if (stateLower === "sleep" || stateLower === "sleeping") {
    return { kind: "sleeping" };
  }
  if (stateLower === "fwupgrade") {
    return { kind: "fwUpgrade" };
  }
  // Substate errors take precedence over active operational states so hardware faults never mask as pouring/steaming
  if (substate === "errorNoAC") {
    return { kind: "heaterOff" };
  }
  if (stateLower === "error") {
    return { kind: "error", fault: substate || "errorGeneric" };
  }
  if (isErrorSubstate(substate)) {
    return { kind: "error", fault: substate };
  }
  if (stateLower === "booting") {
    return { kind: "booting" };
  }
  if (stateLower === "needswater") {
    return { kind: "needsWater" };
  }
  if (stateLower === "busy") {
    return { kind: "busy" };
  }
  if (stateLower === "schedidle") {
    return { kind: "schedIdle" };
  }
  if (stateLower === "skipstep") {
    return { kind: "skipStep" };
  }
  if (stateLower === "calibration") {
    return { kind: "calibration" };
  }
  if (stateLower === "selftest") {
    return { kind: "selfTest" };
  }
  if (
    stateLower === "espresso" ||
    stateLower === "extracting" ||
    stateLower === "pouring" ||
    stateLower === "preinfusion" ||
    stateLower === "soak"
  ) {
    return { kind: "espresso", phase: espressoPhase(substate) };
  }
  if (stateLower === "hotwater" || stateLower === "water") {
    return {
      kind: "hotWater",
      phase: substate === "preparingForShot" ? "heating" : "pouring",
    };
  }
  if (stateLower === "flush" || stateLower === "rinse" || stateLower === "flushing") {
    return { kind: "flush" };
  }
  if (stateLower === "steamrinse") {
    return { kind: "steamRinse" };
  }
  if (stateLower === "steam" || stateLower === "steaming") {
    if (substate === "preparingForShot") {
      return { kind: "steam", phase: "heating" };
    }
    if (substate === "pouring" || substate === "idle" || !substate) {
      return { kind: "steam", phase: "steaming" };
    }
    return { kind: "steam", phase: "purging" };
  }
  if (stateLower === "airpurge") {
    return { kind: "airPurge" };
  }
  if (stateLower === "cleaning") {
    return { kind: "cleaning", phase: cleanPhase(substate) };
  }
  if (stateLower === "descaling") {
    return { kind: "descaling", phase: cleanPhase(substate) };
  }
  if (
    stateLower === "idle" ||
    stateLower === "ready" ||
    stateLower === "heating" ||
    stateLower === "preheating"
  ) {
    if (substate === "preparingForShot") {
      return { kind: "warmingUp" };
    }
    if (stateLower === "heating" || stateLower === "preheating") {
      return { kind: "warmingUp" };
    }
    return { kind: "idle" };
  }

  return { kind: "idle" };
}

export function isWarmingActivity(activity: MachineActivity): boolean {
  return activity.kind === "warmingUp" || activity.kind === "booting";
}

export function isHeaterOffActivity(activity: MachineActivity): boolean {
  return activity.kind === "heaterOff";
}

export function isBrewingActivity(activity: MachineActivity): boolean {
  return activity.kind === "espresso";
}

export function isActiveOpActivity(activity: MachineActivity): boolean {
  return (
    activity.kind === "espresso" ||
    activity.kind === "steam" ||
    activity.kind === "hotWater" ||
    activity.kind === "flush" ||
    activity.kind === "steamRinse" ||
    activity.kind === "cleaning" ||
    activity.kind === "descaling" ||
    activity.kind === "airPurge"
  );
}

export function activityBadgeLabel(activity: MachineActivity): string {
  switch (activity.kind) {
    case "offline":
      return "Offline";
    case "sleeping":
      return "Sleeping";
    case "booting":
      return "Booting";
    case "warmingUp":
      return "Heating";
    case "heaterOff":
      return "Heater Off (No AC)";
    case "needsWater":
      return "Refill Water";
    case "busy":
      return "Busy";
    case "schedIdle":
      return "Scheduled Idle";
    case "skipStep":
      return "Skipping Step";
    case "calibration":
      return "Calibrating";
    case "selfTest":
      return "Self Test";
    case "fwUpgrade":
      return "FW Update";
    case "espresso":
      if (activity.phase === "heating") return "Preheating Shot";
      if (activity.phase === "preinfusion") return "Pre-infusion";
      if (activity.phase === "done") return "Finishing Shot";
      return "Extracting";
    case "steam":
      if (activity.phase === "heating") return "Heating Steam";
      if (activity.phase === "purging") return "Purging Steam";
      return "Steaming";
    case "hotWater":
      return activity.phase === "heating" ? "Heating Water" : "Hot Water";
    case "flush":
      return "Flushing";
    case "steamRinse":
      return "Steam Rinse";
    case "cleaning":
      return `Cleaning (${activity.phase})`;
    case "descaling":
      return `Descaling (${activity.phase})`;
    case "airPurge":
      return "Transport Drain";
    case "error":
      return `Fault: ${activity.fault}`;
    case "idle":
    default:
      return "Ready";
  }
}

export type ShotLifecycleState = "idle" | "preheating" | "pouring" | "stopping" | "finished";

export interface ShotLifecycle {
  event?: string;
  timestamp?: string;
  shotId?: string | null;
  state: ShotLifecycleState;
  machineState?: string | null;
  machineSubstate?: string | null;
  scaleConnected?: boolean;
  scaleLost?: boolean;
  machineHasAutonomousSAW?: boolean;
  decisionKind?: string;
  decisionReason?: string;
}

const SHOT_LIFECYCLE_STATES = new Set<ShotLifecycleState>([
  "idle",
  "preheating",
  "pouring",
  "stopping",
  "finished",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function parseShotLifecycle(value: unknown): ShotLifecycle | null {
  if (
    !isRecord(value) ||
    typeof value.state !== "string" ||
    !SHOT_LIFECYCLE_STATES.has(value.state as ShotLifecycleState)
  ) {
    return null;
  }

  return {
    event: typeof value.event === "string" ? value.event : undefined,
    timestamp: typeof value.timestamp === "string" ? value.timestamp : undefined,
    shotId:
      typeof value.shotId === "string" || value.shotId === null ? value.shotId : undefined,
    state: value.state as ShotLifecycleState,
    machineState:
      typeof value.machineState === "string" || value.machineState === null
        ? value.machineState
        : undefined,
    machineSubstate:
      typeof value.machineSubstate === "string" || value.machineSubstate === null
        ? value.machineSubstate
        : undefined,
    scaleConnected:
      typeof value.scaleConnected === "boolean" ? value.scaleConnected : undefined,
    scaleLost: typeof value.scaleLost === "boolean" ? value.scaleLost : undefined,
    machineHasAutonomousSAW:
      typeof value.machineHasAutonomousSAW === "boolean"
        ? value.machineHasAutonomousSAW
        : undefined,
    decisionKind:
      isRecord(value.decision) && typeof value.decision.kind === "string"
        ? value.decision.kind
        : undefined,
    decisionReason:
      isRecord(value.decision) && typeof value.decision.reason === "string"
        ? value.decision.reason
        : undefined,
  };
}
