/* madball-md1.reaplugin
 *
 * Host-owned BLE sensor driver & HTTP control surface for the Madball MD1
 * automatic coffee single doser.
 *
 * Protocol:
 * - Primary Service: 4d414442-414c-4c20-4d44-2d3100000000
 * - Weight Char:     0000859d-1212-efde-1523-785feabcd123 (READ / NOTIFY)
 * - Config Char:     000085cf-1212-efde-1523-785feabcd123 (WRITE / READ / NOTIFY)
 *
 * Compatible with Decaid QuickJS sandbox (no Node/browser globals required).
 */

const MADBALL_PLUGIN_ID = "madball-md1.reaplugin";
const MADBALL_SERVICE_UUID = "4d414442-414c-4c20-4d44-2d3100000000";
const MADBALL_WEIGHT_CHAR_UUID = "0000859d-1212-efde-1523-785feabcd123";
const MADBALL_CONFIG_CHAR_UUID = "000085cf-1212-efde-1523-785feabcd123";

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function encodeAsciiBase64(text) {
  const str = String(text == null ? "" : text);
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    bytes.push(str.charCodeAt(i) & 0xff);
  }
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const hasB = i + 1 < bytes.length;
    const hasC = i + 2 < bytes.length;
    const b = hasB ? bytes[i + 1] : 0;
    const c = hasC ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out += BASE64_ALPHABET[(n >> 18) & 63];
    out += BASE64_ALPHABET[(n >> 12) & 63];
    out += hasB ? BASE64_ALPHABET[(n >> 6) & 63] : "=";
    out += hasC ? BASE64_ALPHABET[n & 63] : "=";
  }
  return out;
}

function decodeAsciiBase64(b64) {
  if (typeof b64 !== "string" || b64.length === 0) return "";
  const clean = b64.replace(/[\r\n\s]/g, "");
  if (clean.length === 0) return "";
  let out = "";
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = clean.charAt(i);
    const c1 = clean.charAt(i + 1);
    const c2 = clean.charAt(i + 2) || "=";
    const c3 = clean.charAt(i + 3) || "=";
    const a = BASE64_ALPHABET.indexOf(c0);
    const b = BASE64_ALPHABET.indexOf(c1);
    const c = c2 === "=" ? 0 : BASE64_ALPHABET.indexOf(c2);
    const d = c3 === "=" ? 0 : BASE64_ALPHABET.indexOf(c3);
    if (a < 0 || b < 0 || (c2 !== "=" && c < 0) || (c3 !== "=" && d < 0)) {
      return "";
    }
    const n = (a << 18) | (b << 12) | (c << 6) | d;
    out += String.fromCharCode((n >> 16) & 0xff);
    if (c2 !== "=") out += String.fromCharCode((n >> 8) & 0xff);
    if (c3 !== "=") out += String.fromCharCode(n & 0xff);
  }
  return out;
}

function clampNumber(val, min, max) {
  if (!Number.isFinite(val)) return min;
  if (val < min) return min;
  if (val > max) return max;
  return val;
}

function round1(val) {
  return Math.round(val * 10) / 10;
}

function round2(val) {
  return Math.round(val * 100) / 100;
}

function parseWeightPayload(ascii) {
  if (typeof ascii !== "string") return null;
  const cleaned = ascii.replace(/\0/g, "").trim();
  if (!cleaned) return null;
  const match = /^-?\d+(?:\.\d+)?$/.exec(cleaned);
  if (!match) return null;
  const parsed = Number.parseFloat(cleaned);
  if (!Number.isFinite(parsed)) return null;
  return round1(parsed);
}

function misCodeToTaskState(code) {
  if (code === 1) return "running";
  if (code === 2) return "paused";
  return "stopped";
}

function parseConfigToken(token) {
  if (typeof token !== "string") return null;
  const t = token.trim();
  if (t.length < 4) return null;
  const key = t.slice(0, 3).toUpperCase();
  const raw = t.slice(3);
  if (raw.length === 0) return null;

  switch (key) {
    case "UID":
      return { uid: raw };
    case "NAM":
      return { deviceName: raw };
    case "HDV":
      return { hardwareVersion: raw };
    case "FMV":
      return { firmwareVersion: raw };
    case "BRT": {
      const n = Number.parseInt(raw, 10);
      return Number.isFinite(n) ? { brightness: Math.trunc(clampNumber(n, 0, 100)) } : null;
    }
    case "MOD": {
      const n = Number.parseInt(raw, 10);
      return n === 0 || n === 1 ? { autoMode: n === 1 } : null;
    }
    case "TGM": {
      const n = Number.parseInt(raw, 10);
      return n === 1 || n === 2 ? { targetMode: n } : null;
    }
    case "TG1": {
      const n = Number.parseFloat(raw);
      return Number.isFinite(n) ? { targetWeight1: round1(n) } : null;
    }
    case "TG2": {
      const n = Number.parseFloat(raw);
      return Number.isFinite(n) ? { targetWeight2: round1(n) } : null;
    }
    case "OFF": {
      const n = Number.parseInt(raw, 10);
      return Number.isFinite(n) ? { autoOffSeconds: Math.trunc(clampNumber(n, 0, 600)) } : null;
    }
    case "BUZ": {
      const n = Number.parseInt(raw, 10);
      return n === 0 || n === 1 ? { buzzer: n === 1 } : null;
    }
    case "MIS": {
      const n = Number.parseInt(raw, 10);
      return n === 0 || n === 1 || n === 2 ? { taskState: misCodeToTaskState(n) } : null;
    }
    case "CUP": {
      const n = Number.parseInt(raw, 10);
      return n === 0 || n === 1 ? { cupPresent: n === 1 } : null;
    }
    case "CLR": {
      const n = Number.parseInt(raw, 10);
      return n === 0 || n === 1 ? { clearing: n === 1 } : null;
    }
    case "ADJ": {
      const n = Number.parseFloat(raw);
      return Number.isFinite(n) ? { manualOffset: round2(n) } : null;
    }
    case "SER": {
      const n = Number.parseInt(raw, 10);
      return n === 0 || n === 1 ? { servoReverse: n === 1 } : null;
    }
    case "KWN": {
      const n = Number.parseFloat(raw);
      return Number.isFinite(n) ? { calibrationWeight: round1(n) } : null;
    }
    case "SLW": {
      const n = Number.parseFloat(raw);
      return Number.isFinite(n) ? { slowDownWeight: round1(clampNumber(n, 0.1, 6.0)) } : null;
    }
    case "FNK": {
      const n = Number.parseInt(raw, 10);
      return Number.isFinite(n) ? { fnKeyFunction: Math.trunc(clampNumber(n, 0, 3)) } : null;
    }
    case "EDR": {
      const n = Number.parseInt(raw, 10);
      return n === 0 || n === 1 ? { errorDirection: n } : null;
    }
    default:
      return null;
  }
}

function parseConfigSnapshot(ascii) {
  const out = {};
  if (typeof ascii !== "string") return out;
  const cleaned = ascii.replace(/\0/g, "").trim();
  if (!cleaned) return out;
  const parts = cleaned.split(",");
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    if (!part || part.toUpperCase() === "CFGS") continue;
    const patch = parseConfigToken(part);
    if (patch) {
      Object.assign(out, patch);
    }
  }
  return out;
}

function parseStatusNotification(ascii) {
  const out = {};
  if (typeof ascii !== "string") return out;
  const cleaned = ascii.replace(/\0/g, "").trim();
  if (!cleaned) return out;
  if (cleaned.toUpperCase().indexOf("CFGS") === 0) {
    return parseConfigSnapshot(cleaned);
  }
  const tokens = cleaned.split(/[\r\n,]+/);
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i].trim();
    if (!token || token.toUpperCase() === "CFGS") continue;
    const patch = parseConfigToken(token);
    if (patch) {
      Object.assign(out, patch);
    }
  }
  return out;
}

function buildControlCommand(commandId, params) {
  const p = params && typeof params === "object" ? params : {};
  switch (commandId) {
    case "start": {
      if (p.weight !== undefined && p.weight !== null) {
        const w = Number(p.weight);
        if (!Number.isFinite(w) || w <= 0) {
          throw new Error("start weight must be a positive number");
        }
        return "STA" + clampNumber(w, 0.1, 500).toFixed(1);
      }
      return "STA";
    }
    case "stop":
      return "STP";
    case "pause":
      return "PAU";
    case "resume":
      return "RES";
    case "tare":
      return "TAR";
    case "clear":
      return "CLR";
    case "autoCalibrate":
      return "ADC";
    default:
      throw new Error("Unknown Madball MD1 control command: " + commandId);
  }
}

function asIntFlag(value, name) {
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value === null || value === "") throw new Error(name + " must be 0/1 or boolean");
  const n = Number(value);
  if (n === 0 || n === 1) return n;
  throw new Error(name + " must be 0/1 or boolean");
}

function asStrictFiniteNumber(value, name) {
  if (value === null || value === "" || typeof value === "boolean") {
    throw new Error(name + " must be a finite number");
  }
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error(name + " must be a finite number");
  return n;
}

function asTargetMode(value) {
  if (value === null || value === "" || typeof value === "boolean") {
    throw new Error("targetMode must be 1 or 2");
  }
  const n = Number(value);
  if (n === 1 || n === 2) return n;
  throw new Error("targetMode must be 1 or 2");
}

function buildConfigCommand(params) {
  if (!params || typeof params !== "object") {
    throw new Error("setConfig requires a params object");
  }
  const tokens = [];

  if (params.brightness !== undefined) {
    const n = asStrictFiniteNumber(params.brightness, "brightness");
    tokens.push("BRT" + Math.trunc(clampNumber(Math.round(n), 0, 100)));
  }
  if (params.targetMode !== undefined) {
    tokens.push("TGM" + asTargetMode(params.targetMode));
  }
  if (params.targetWeight1 !== undefined) {
    const n = asStrictFiniteNumber(params.targetWeight1, "targetWeight1");
    if (n <= 0) throw new Error("targetWeight1 must be positive");
    tokens.push("TG1" + clampNumber(n, 0.1, 500).toFixed(1));
  }
  if (params.targetWeight2 !== undefined) {
    const n = asStrictFiniteNumber(params.targetWeight2, "targetWeight2");
    if (n <= 0) throw new Error("targetWeight2 must be positive");
    tokens.push("TG2" + clampNumber(n, 0.1, 500).toFixed(1));
  }
  if (params.buzzer !== undefined) {
    tokens.push("BUZ" + asIntFlag(params.buzzer, "buzzer"));
  }
  if (params.autoMode !== undefined) {
    tokens.push("MOD" + asIntFlag(params.autoMode, "autoMode"));
  }
  if (params.manualOffset !== undefined) {
    const n = asStrictFiniteNumber(params.manualOffset, "manualOffset");
    tokens.push("ADJ" + clampNumber(n, -50, 50).toFixed(2));
  }
  if (params.servoReverse !== undefined) {
    tokens.push("SER" + asIntFlag(params.servoReverse, "servoReverse"));
  }
  if (params.calibrationWeight !== undefined) {
    const n = asStrictFiniteNumber(params.calibrationWeight, "calibrationWeight");
    if (n <= 0) throw new Error("calibrationWeight must be positive");
    tokens.push("KWN" + clampNumber(n, 1, 1000).toFixed(1));
  }
  if (params.slowDownWeight !== undefined) {
    const n = asStrictFiniteNumber(params.slowDownWeight, "slowDownWeight");
    tokens.push("SLW" + clampNumber(n, 0.1, 6.0).toFixed(1));
  }
  if (params.errorDirection !== undefined) {
    tokens.push("EDR" + asIntFlag(params.errorDirection, "errorDirection"));
  }
  if (params.fnKeyFunction !== undefined) {
    const n = asStrictFiniteNumber(params.fnKeyFunction, "fnKeyFunction");
    tokens.push("FNK" + Math.trunc(clampNumber(Math.round(n), 0, 3)));
  }
  if (params.autoOffSeconds !== undefined) {
    const n = asStrictFiniteNumber(params.autoOffSeconds, "autoOffSeconds");
    tokens.push("OFF" + Math.trunc(clampNumber(Math.round(n), 0, 600)));
  }
  if (params.deviceName !== undefined) {
    const name = String(params.deviceName).trim();
    if (!/^[\x20-\x7e]{1,20}$/.test(name) || name.indexOf(",") >= 0) {
      throw new Error("deviceName must be 1-20 printable ASCII characters without commas");
    }
    tokens.push("NAM" + name);
  }

  if (tokens.length === 0) {
    throw new Error("setConfig requires at least one parameter");
  }
  if (tokens.length === 1) {
    return tokens[0];
  }
  return "CFGS," + tokens.join(",");
}

function createDefaultState(deviceName) {
  return {
    weight: 0.0,
    taskState: "stopped",
    cupPresent: false,
    clearing: false,
    autoMode: true,
    targetMode: 1,
    targetWeight1: 18.0,
    targetWeight2: 20.0,
    brightness: 80,
    buzzer: true,
    manualOffset: 0.0,
    servoReverse: true,
    calibrationWeight: 20.0,
    slowDownWeight: 1.5,
    errorDirection: 0,
    fnKeyFunction: 1,
    autoOffSeconds: 180,
    deviceName: typeof deviceName === "string" && deviceName.trim() ? deviceName.trim() : "Madball MD1",
    hardwareVersion: "",
    firmwareVersion: "",
    uid: ""
  };
}

function buildSnapshot(state) {
  return {
    weight: Number.isFinite(Number(state.weight)) ? Number(state.weight) : 0.0,
    taskState: typeof state.taskState === "string" ? state.taskState : "stopped",
    cupPresent: Boolean(state.cupPresent),
    clearing: Boolean(state.clearing),
    autoMode: Boolean(state.autoMode),
    targetMode: Number(state.targetMode) === 2 ? 2 : 1,
    targetWeight1: Number.isFinite(Number(state.targetWeight1)) ? Number(state.targetWeight1) : 18.0,
    targetWeight2: Number.isFinite(Number(state.targetWeight2)) ? Number(state.targetWeight2) : 20.0,
    brightness: Math.trunc(clampNumber(Number(state.brightness) || 0, 0, 100)),
    buzzer: Boolean(state.buzzer),
    manualOffset: Number.isFinite(Number(state.manualOffset)) ? Number(state.manualOffset) : 0.0,
    servoReverse: Boolean(state.servoReverse),
    calibrationWeight: Number.isFinite(Number(state.calibrationWeight)) ? Number(state.calibrationWeight) : 100.0,
    slowDownWeight: Number.isFinite(Number(state.slowDownWeight)) ? Number(state.slowDownWeight) : 1.5,
    errorDirection: Math.trunc(clampNumber(Number(state.errorDirection) || 0, 0, 1)),
    fnKeyFunction: Math.trunc(clampNumber(Number(state.fnKeyFunction) || 0, 0, 3)),
    autoOffSeconds: Math.trunc(clampNumber(Number(state.autoOffSeconds) || 0, 0, 600)),
    deviceName: typeof state.deviceName === "string" ? state.deviceName : "Madball MD1",
    hardwareVersion: typeof state.hardwareVersion === "string" ? state.hardwareVersion : "",
    firmwareVersion: typeof state.firmwareVersion === "string" ? state.firmwareVersion : "",
    uid: typeof state.uid === "string" ? state.uid : ""
  };
}

const MADBALL_DATA_CHANNELS = [
  { key: "weight", type: "number", unit: "g" },
  { key: "taskState", type: "string" },
  { key: "cupPresent", type: "boolean" },
  { key: "clearing", type: "boolean" },
  { key: "autoMode", type: "boolean" },
  { key: "targetMode", type: "integer" },
  { key: "targetWeight1", type: "number", unit: "g" },
  { key: "targetWeight2", type: "number", unit: "g" },
  { key: "brightness", type: "integer", unit: "%" },
  { key: "buzzer", type: "boolean" },
  { key: "manualOffset", type: "number", unit: "g" },
  { key: "servoReverse", type: "boolean" },
  { key: "calibrationWeight", type: "number", unit: "g" },
  { key: "slowDownWeight", type: "number", unit: "g" },
  { key: "errorDirection", type: "integer" },
  { key: "fnKeyFunction", type: "integer" },
  { key: "autoOffSeconds", type: "integer", unit: "s" },
  { key: "deviceName", type: "string" },
  { key: "hardwareVersion", type: "string" },
  { key: "firmwareVersion", type: "string" },
  { key: "uid", type: "string" }
];

const MADBALL_COMMANDS = [
  {
    id: "start",
    name: "Start Dosing",
    description: "Start a dosing task with an optional temporary target weight in grams (STA / STA<weight>).",
    paramsSchema: {
      type: "object",
      properties: {
        weight: { type: "number", minimum: 0.1, maximum: 500 }
      }
    }
  },
  {
    id: "stop",
    name: "Stop Dosing",
    description: "Stop the current dosing task (STP).",
    paramsSchema: { type: "object", properties: {} }
  },
  {
    id: "pause",
    name: "Pause Dosing",
    description: "Pause the current dosing task (PAU).",
    paramsSchema: { type: "object", properties: {} }
  },
  {
    id: "resume",
    name: "Resume Dosing",
    description: "Resume a paused dosing task (RES).",
    paramsSchema: { type: "object", properties: {} }
  },
  {
    id: "tare",
    name: "Tare Scale",
    description: "Zero the MD1 scale (TAR — executed only while the screen is on).",
    paramsSchema: { type: "object", properties: {} }
  },
  {
    id: "clear",
    name: "Clear Hopper",
    description: "Empty the bean hopper (CLR).",
    paramsSchema: { type: "object", properties: {} }
  },
  {
    id: "setConfig",
    name: "Update Settings",
    description: "Apply one or more MD1 parameters (single CMD or CFGS batch).",
    paramsSchema: {
      type: "object",
      properties: {
        brightness: { type: "integer", minimum: 0, maximum: 100 },
        targetMode: { type: "integer", minimum: 1, maximum: 2 },
        targetWeight1: { type: "number", minimum: 0.1, maximum: 500 },
        targetWeight2: { type: "number", minimum: 0.1, maximum: 500 },
        buzzer: { type: "boolean" },
        autoMode: { type: "boolean" },
        manualOffset: { type: "number", minimum: -50, maximum: 50 },
        servoReverse: { type: "boolean" },
        calibrationWeight: { type: "number", minimum: 1, maximum: 1000 },
        slowDownWeight: { type: "number", minimum: 0.1, maximum: 6.0 },
        errorDirection: { type: "integer", minimum: 0, maximum: 1 },
        fnKeyFunction: { type: "integer", minimum: 0, maximum: 3 },
        autoOffSeconds: { type: "integer", minimum: 0, maximum: 600 },
        deviceName: { type: "string", minLength: 1, maxLength: 20 }
      }
    }
  },
  {
    id: "autoCalibrate",
    name: "Auto Calibrate",
    description: "Run high-speed auto calibration (ADC — executed only while the screen is on).",
    paramsSchema: { type: "object", properties: {} }
  },
  {
    id: "refreshConfig",
    name: "Refresh Config",
    description: "Read the CFGS configuration snapshot from the MD1.",
    paramsSchema: { type: "object", properties: {} }
  }
];

function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeReturnHref(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.charAt(0) !== "/" || trimmed.indexOf("//") === 0) return "";
  if (/[\r\n<>"]/.test(trimmed)) return "";
  return trimmed;
}

function isWriteUnsupportedError(error) {
  const msg = String(error && (error.message || error.code || error) || "").toLowerCase();
  return (
    msg.indexOf("characteristicdoesnotsupportwritewithresponse") >= 0 ||
    msg.indexOf("write_with_response") >= 0 ||
    msg.indexOf("attribute_unavailable") >= 0 ||
    msg.indexOf("not support write") >= 0
  );
}

function isTransportDisconnectError(error) {
  if (isWriteUnsupportedError(error)) return false;
  const msg = String(error && (error.message || error.code || error) || "");
  return /not connected|disconnected|gatt|status\s*(?:8|19|22|133)|closed|device not found|peripheral/i.test(msg);
}

function surfaceSig(s) {
  if (!s) return "";
  return (
    String(s.taskState || "stopped") +
    "|" +
    (s.clearing ? "1" : "0") +
    "|" +
    Number(s.weight || 0).toFixed(1) +
    "|" +
    String(s.deviceName || "")
  );
}

function createPlugin(host) {
  const bindings = new Map();
  let autoCupDefaultOn = true;

  function log(msg) {
    if (host && typeof host.log === "function") {
      host.log("[madball-md1] " + msg);
    }
  }

  function emitLive(reason, deviceId, snapshot) {
    if (host && typeof host.emit === "function") {
      try {
        host.emit("live", {
          pluginId: MADBALL_PLUGIN_ID,
          reason: reason,
          deviceId: deviceId || null,
          snapshot: snapshot || null,
          connectedCount: bindings.size
        });
      } catch (_) {}
    }
  }

  function listConnectedDevices() {
    const list = [];
    bindings.forEach((entry, id) => {
      list.push({
        id: id,
        name: entry.state.deviceName,
        snapshot: buildSnapshot(entry.state)
      });
    });
    return list;
  }

  function getActiveBinding(deviceId) {
    if (deviceId && bindings.has(deviceId)) {
      return bindings.get(deviceId);
    }
    const first = bindings.values().next();
    return first && !first.done ? first.value : null;
  }

  function renderUiHtml(request) {
    const query = request && request.query && typeof request.query === "object" ? request.query : {};
    const returnHref = sanitizeReturnHref(query.return);
    const titleName = typeof query.deviceName === "string" && query.deviceName.trim()
      ? query.deviceName.trim()
      : "Madball MD1";
    const backLink = returnHref
      ? `<a class="btn-ghost" href="${escapeHtml(returnHref)}">← Back</a>`
      : "";

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(titleName)} — Control</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0b1120; color: #f1f5f9; padding: 16px; }
  .wrap { max-width: 720px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
  .card { background: #111827; border: 1px solid #334155; border-radius: 16px; padding: 16px; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  .weight { font-size: 52px; font-weight: 800; font-variant-numeric: tabular-nums; color: #38bdf8; line-height: 1; }
  .pill { font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; background: #1e293b; border: 1px solid #334155; text-transform: uppercase; letter-spacing: .04em; }
  .pill.ok { background: #064e3b; border-color: #10b981; color: #6ee7b7; }
  .pill.warn { background: #78350f; border-color: #f59e0b; color: #fcd34d; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; margin-top: 12px; }
  button, .btn-ghost { cursor: pointer; border-radius: 12px; border: 1px solid #475569; background: #1e293b; color: #f8fafc; font-weight: 700; font-size: 13px; padding: 10px 12px; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; }
  button.primary { background: #f59e0b; border-color: #fbbf24; color: #0f172a; }
  button.danger { background: #7f1d1d; border-color: #ef4444; color: #fecaca; }
  button:disabled { opacity: .45; cursor: not-allowed; }
  label { display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: #94a3b8; font-weight: 600; text-transform: uppercase; }
  input, select { background: #0f172a; border: 1px solid #334155; border-radius: 10px; color: #f8fafc; padding: 8px 10px; font-size: 13px; }
  .settings-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-top: 10px; }
  .note { font-size: 11px; color: #94a3b8; margin-top: 8px; }
  .status-msg { font-size: 12px; color: #a7f3d0; min-height: 16px; }
  .status-msg.err { color: #fca5a5; }
</style>
</head>
<body>
<div class="wrap">
  <div class="card row">
    <div>
      <div style="font-size:18px;font-weight:800">${escapeHtml(titleName)}</div>
      <div id="meta" style="font-size:12px;color:#94a3b8">Checking Decaid BLE connection...</div>
    </div>
    <div class="row">${backLink}<button id="refreshBtn" type="button">Refresh</button></div>
  </div>
  <div class="card">
    <div class="row">
      <div class="weight"><span id="weightVal">0.0</span><span style="font-size:20px;color:#94a3b8;margin-left:4px">g</span></div>
      <div class="row">
        <span id="taskPill" class="pill">stopped</span>
        <span id="cupPill" class="pill">no cup</span>
        <span id="autoPill" class="pill">manual</span>
      </div>
    </div>
    <div class="row" style="margin-top:14px">
      <label style="flex:1;min-width:140px">Target Weight (g)
        <input id="targetWeight" type="number" step="0.1" min="0.1" max="500" value="18.0">
      </label>
      <button id="startBtn" class="primary" type="button">Start Dose</button>
      <button id="pauseBtn" type="button">Pause</button>
      <button id="resumeBtn" type="button">Resume</button>
      <button id="stopBtn" class="danger" type="button">Stop</button>
    </div>
    <div class="grid">
      <button id="tareBtn" type="button">Tare / Wake (TAR)</button>
      <button id="clearBtn" type="button">Clear Hopper (CLR)</button>
      <button id="edrToggleBtn" type="button">Stop: ±0.1g (EDR0)</button>
      <button id="autoToggleBtn" type="button">Auto-Cup: ON</button>
      <button id="refreshCfgBtn" type="button">Read Config</button>
    </div>
    <div class="note">Note: Tare (TAR) and calibration (KWN/ADC) only execute while the MD1 screen is on. Auto-Cup (MOD1) auto-tares on cup placement.</div>
    <div id="msg" class="status-msg"></div>
  </div>
  <div class="card">
    <div class="row" style="margin-bottom:8px">
      <div style="font-weight:800;font-size:14px">Calibration &amp; Error Direction (EDR)</div>
      <span id="edrPill" class="pill">EDR0 ±0.1g</span>
    </div>
    <div class="settings-grid" style="margin-top:0">
      <div style="background:#0f172a;border:1px solid #334155;border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:8px">
        <div style="font-size:11px;font-weight:700;color:#e2e8f0;text-transform:uppercase">Scale Calibration (KWN)</div>
        <div class="row" style="justify-content:flex-start;gap:6px">
          <button type="button" class="kwnPreset" data-w="20" style="padding:5px 8px;font-size:11px">20g</button>
          <button type="button" class="kwnPreset" data-w="50" style="padding:5px 8px;font-size:11px">50g</button>
          <button type="button" class="kwnPreset" data-w="100" style="padding:5px 8px;font-size:11px">100g</button>
        </div>
        <div class="row">
          <input id="cfgKwn" type="number" step="0.1" min="1" max="1000" placeholder="Calib g" style="flex:1;min-width:80px">
          <button id="calTareBtn" type="button">Tare / Wake (TAR)</button>
        </div>
        <button id="calScaleBtn" class="primary" type="button">Calibrate Scale (KWN)</button>
        <div class="note" style="margin-top:0">Place known weight on scale (screen must be on; not persisted across reboot).</div>
      </div>
      <div style="background:#0f172a;border:1px solid #334155;border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:8px;justify-content:space-between">
        <div style="font-size:11px;font-weight:700;color:#e2e8f0;text-transform:uppercase">Dose / Feedrate Calibration (ADC)</div>
        <div class="note" style="margin-top:0">Runs high-speed automatic dispense calibration for the current beans (screen must be on, beans in hopper, cup placed).</div>
        <button id="calFeedBtn" class="primary" type="button">Calibrate Dose / Feedrate (ADC)</button>
      </div>
    </div>
    <div style="background:#0f172a;border:1px solid #334155;border-radius:12px;padding:10px;margin-top:10px;display:flex;flex-direction:column;gap:8px">
      <div style="font-size:11px;font-weight:700;color:#e2e8f0;text-transform:uppercase">Error Direction (EDR)</div>
      <div class="row">
        <button id="edr0Btn" type="button" style="flex:1">± Bidirectional (-0.1g, EDR0)</button>
        <button id="edr1Btn" type="button" style="flex:1">+ Positive-Only (&gt;= target, EDR1)</button>
      </div>
      <div class="note" style="margin-top:0">EDR0 stops up to 0.1g under target without topping up (default). EDR1 stops only at or above target. Hopper clearing uses CLR / STP.</div>
    </div>
  </div>
  <details class="card" open>
    <summary style="cursor:pointer;font-weight:700;font-size:14px">MD1 Parameters</summary>
    <div class="settings-grid">
      <label>Brightness (0-100)<input id="cfgBrt" type="number" min="0" max="100"></label>
      <label>Slow-down (0.1-6.0g)<input id="cfgSlw" type="number" step="0.1" min="0.1" max="6.0"></label>
      <label>Preset 1 (TG1 g)<input id="cfgTg1" type="number" step="0.1" min="0.1" max="500"></label>
      <label>Preset 2 (TG2 g)<input id="cfgTg2" type="number" step="0.1" min="0.1" max="500"></label>
      <label>Target Mode (TGM)<select id="cfgTgm"><option value="1">Preset 1 (TG1)</option><option value="2">Preset 2 (TG2)</option></select></label>
      <label>Manual Offset (ADJ g)<input id="cfgAdj" type="number" step="0.01"></label>
      <label>Auto Screen-Off (s)<input id="cfgOff" type="number" min="0" max="600"></label>
      <label>FN Key Action (FNK)<select id="cfgFnk"><option value="0">0: No Action</option><option value="1">1: Clear Hopper</option><option value="2">2: Scale Calibration (KWN)</option><option value="3">3: Auto Dose Calibration (ADC)</option></select></label>
      <label>Buzzer (BUZ)<select id="cfgBuz"><option value="true">On</option><option value="false">Off</option></select></label>
      <label>Device Name (NAM)<input id="cfgNam" type="text" maxlength="20"></label>
    </div>
    <div class="row" style="margin-top:12px">
      <button id="saveCfgBtn" class="primary" type="button">Apply Settings</button>
    </div>
    <div style="background:#0f172a;border:1px solid #334155;border-radius:12px;padding:10px;margin-top:12px;display:flex;flex-direction:column;gap:8px">
      <div style="font-size:11px;font-weight:700;color:#fca5a5;text-transform:uppercase">Advanced: Servo Direction (SER)</div>
      <div class="row">
        <button id="ser0Btn" type="button" style="flex:1">Servo: Normal (SER0)</button>
        <button id="ser1Btn" type="button" style="flex:1">Servo: Inverted (SER1)</button>
      </div>
      <div class="note" style="margin-top:0">SER is not reported by CFGS; factory default is SER1 (inverted). Only change if the servo runs backwards.</div>
    </div>
    <div class="note">Changing BRT/TGM/TG1/TG2/BUZ/ADJ/SER/SLW/EDR/FNK/OFF triggers the MD1 buzzer. EDR0 (±0.1g) and EDR1 (+0g) control fine stop tolerance; CLR/STP control hopper clearing. Auto-Cup (MOD1) is not saved to NVS across power cycles.</div>
  </details>
</div>
<script>
const base = "/api/v1/plugins/${MADBALL_PLUGIN_ID}";
const params = new URLSearchParams(location.search);
const requestedDeviceId = params.get("deviceId") || "";
let activeDeviceId = requestedDeviceId;
let currentAuto = true;
let currentClearing = false;
let currentEdr = 0;
function el(id){ return document.getElementById(id); }
function setMsg(text, isErr){ const m = el("msg"); m.textContent = text || ""; m.className = "status-msg" + (isErr ? " err" : ""); }
function renderSnap(s){
  if (!s) return;
  el("weightVal").textContent = Number(s.weight || 0).toFixed(1);
  currentClearing = Boolean(s.clearing);
  el("taskPill").textContent = currentClearing ? "clearing" : (s.taskState || "stopped");
  el("taskPill").className = "pill" + (s.taskState === "running" ? " ok" : s.taskState === "paused" ? " warn" : "");
  el("clearBtn").textContent = currentClearing ? "Stop Clear (STP)" : "Clear Hopper (CLR)";
  el("clearBtn").className = currentClearing ? "danger" : "";
  el("cupPill").textContent = s.cupPresent ? "cup placed" : "no cup";
  el("cupPill").className = "pill" + (s.cupPresent ? " ok" : "");
  currentAuto = Boolean(s.autoMode);
  el("autoPill").textContent = currentAuto ? "auto" : "manual";
  el("autoPill").className = "pill" + (currentAuto ? " ok" : "");
  el("autoToggleBtn").textContent = currentAuto ? "Auto-Cup: ON" : "Auto-Cup: OFF";
  currentEdr = Number(s.errorDirection) === 1 ? 1 : 0;
  el("edrPill").textContent = currentEdr === 1 ? "EDR1 +Only" : "EDR0 ±0.1g";
  el("edrPill").className = "pill" + (currentEdr === 1 ? " ok" : "");
  el("edrToggleBtn").textContent = currentEdr === 1 ? "Stop: +Only (EDR1)" : "Stop: ±0.1g (EDR0)";
  el("edr0Btn").className = currentEdr === 0 ? "primary" : "";
  el("edr1Btn").className = currentEdr === 1 ? "primary" : "";
  if (document.activeElement !== el("cfgBrt")) el("cfgBrt").value = s.brightness;
  if (document.activeElement !== el("cfgSlw")) el("cfgSlw").value = s.slowDownWeight;
  if (document.activeElement !== el("cfgTg1")) el("cfgTg1").value = s.targetWeight1;
  if (document.activeElement !== el("cfgTg2")) el("cfgTg2").value = s.targetWeight2;
  el("cfgTgm").value = s.targetMode === 2 ? "2" : "1";
  if (document.activeElement !== el("cfgAdj")) el("cfgAdj").value = s.manualOffset;
  if (document.activeElement !== el("cfgOff")) el("cfgOff").value = s.autoOffSeconds;
  el("cfgFnk").value = String(s.fnKeyFunction ?? 1);
  el("cfgBuz").value = s.buzzer ? "true" : "false";
  if (document.activeElement !== el("cfgNam")) el("cfgNam").value = s.deviceName || "";
  if (document.activeElement !== el("cfgKwn")) el("cfgKwn").value = s.calibrationWeight || 20;
}
async function poll(){
  try {
    const r = await fetch(base + "/status");
    const data = await r.json();
    const list = data.devices || [];
    const match = list.find(d => d.id === requestedDeviceId) || list[0];
    if (!match) { el("meta").textContent = "No Madball MD1 connected"; return; }
    activeDeviceId = match.id;
    const s = match.snapshot || {};
    el("meta").textContent = (s.deviceName || "MD1") + (s.firmwareVersion ? " · FW " + s.firmwareVersion : "") + (s.hardwareVersion ? " · HW " + s.hardwareVersion : "");
    renderSnap(s);
  } catch (e) { el("meta").textContent = "Status error: " + e.message; }
}
async function sendCmd(commandId, cmdParams){
  try {
    setMsg("Sending " + commandId + "...");
    const r = await fetch(base + "/command", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: activeDeviceId || undefined, commandId, params: cmdParams || {} })
    });
    const d = await r.json();
    if (!r.ok) { setMsg(d.error || "Command failed", true); return; }
    if (d.snapshot) renderSnap(d.snapshot);
    setMsg("OK: " + (d.command || commandId));
  } catch (e) { setMsg(e.message, true); }
}
el("refreshBtn").onclick = poll;
el("startBtn").onclick = () => sendCmd("start", { weight: parseFloat(el("targetWeight").value) || 18.0 });
el("pauseBtn").onclick = () => sendCmd("pause");
el("resumeBtn").onclick = () => sendCmd("resume");
el("stopBtn").onclick = () => sendCmd("stop");
el("tareBtn").onclick = () => sendCmd("tare");
el("calTareBtn").onclick = () => sendCmd("tare");
el("clearBtn").onclick = () => sendCmd(currentClearing ? "stop" : "clear");
el("edrToggleBtn").onclick = () => sendCmd("setConfig", { errorDirection: currentEdr === 1 ? 0 : 1 });
el("edr0Btn").onclick = () => sendCmd("setConfig", { errorDirection: 0 });
el("edr1Btn").onclick = () => sendCmd("setConfig", { errorDirection: 1 });
el("ser0Btn").onclick = () => {
  if (confirm("Set Servo Direction to Normal (SER0)? Factory default is Inverted (SER1).")) {
    sendCmd("setConfig", { servoReverse: false });
  }
};
el("ser1Btn").onclick = () => sendCmd("setConfig", { servoReverse: true });
document.querySelectorAll(".kwnPreset").forEach((btn) => {
  btn.onclick = () => { el("cfgKwn").value = btn.getAttribute("data-w"); };
});
el("autoToggleBtn").onclick = () => sendCmd("setConfig", { autoMode: !currentAuto });
el("refreshCfgBtn").onclick = () => sendCmd("refreshConfig");
el("saveCfgBtn").onclick = () => sendCmd("setConfig", {
  brightness: parseInt(el("cfgBrt").value, 10),
  slowDownWeight: parseFloat(el("cfgSlw").value),
  targetWeight1: parseFloat(el("cfgTg1").value),
  targetWeight2: parseFloat(el("cfgTg2").value),
  targetMode: parseInt(el("cfgTgm").value, 10),
  manualOffset: parseFloat(el("cfgAdj").value),
  autoOffSeconds: parseInt(el("cfgOff").value, 10),
  fnKeyFunction: parseInt(el("cfgFnk").value, 10),
  buzzer: el("cfgBuz").value === "true",
  deviceName: el("cfgNam").value.trim() || undefined
});
el("calScaleBtn").onclick = () => {
  const kwn = parseFloat(el("cfgKwn").value);
  if (!Number.isFinite(kwn) || kwn <= 0) {
    setMsg("Enter a positive calibration weight in grams.", true);
    return;
  }
  if (confirm("Ensure MD1 screen is on and the " + kwn.toFixed(1) + "g weight is placed on the scale. Run KWN?")) {
    sendCmd("setConfig", { calibrationWeight: kwn });
  }
};
el("calFeedBtn").onclick = () => {
  if (confirm("Ensure MD1 screen is on and beans are loaded in the hopper. Run ADC feedrate calibration?")) {
    sendCmd("autoCalibrate");
  }
};
poll();
setInterval(poll, 1200);
</script>
</body>
</html>`;
  }

  return {
    id: MADBALL_PLUGIN_ID,

    onLoad(settings) {
      autoCupDefaultOn = !(settings && settings.AutoCupDefaultOn === false);
      log("Binding BLE driver madball-md1 (AutoCupDefaultOn=" + autoCupDefaultOn + ")");
      return host.devices.bindDriver("madball-md1", {
        create(device) {
          const deviceKey = device && device.id ? String(device.id) : "unknown";
          let active = null;
          let writeQueue = Promise.resolve();
          const state = createDefaultState(device && device.name);
          let hasLiveCupNotification = false;
          let lastLiveSurfaceSig = "";

          function notifyDisconnectHost(sessionState) {
            if (sessionState && sessionState.session && typeof sessionState.session.reportDisconnected === "function") {
              try {
                Promise.resolve(sessionState.session.reportDisconnected()).catch(() => {});
              } catch (_) {}
            }
          }

          function handleCleanup(sessionState, shouldReportHost) {
            if (!sessionState || sessionState.stopped) return;
            sessionState.stopped = true;
            if (active === sessionState) active = null;
            if (bindings.get(deviceKey) && bindings.get(deviceKey).sessionState === sessionState) {
              bindings.delete(deviceKey);
            }
            lastLiveSurfaceSig = "";
            emitLive("disconnect", deviceKey, null);
            if (shouldReportHost) {
              notifyDisconnectHost(sessionState);
            }
          }

          function enqueueWrite(fn) {
            const next = writeQueue.then(fn, fn);
            writeQueue = next.catch(() => {});
            return next;
          }

          async function writeCommandAscii(sessionState, ascii) {
            const payload = encodeAsciiBase64(ascii);
            return enqueueWrite(async () => {
              if (!sessionState || sessionState.stopped) {
                throw new Error("Madball MD1 session is not connected");
              }
              try {
                await sessionState.session.gatt.writeWithResponse(
                  MADBALL_SERVICE_UUID,
                  MADBALL_CONFIG_CHAR_UUID,
                  payload
                );
              } catch (err) {
                if (isWriteUnsupportedError(err)) {
                  try {
                    await sessionState.session.gatt.writeWithoutResponse(
                      MADBALL_SERVICE_UUID,
                      MADBALL_CONFIG_CHAR_UUID,
                      payload
                    );
                  } catch (err2) {
                    if (isTransportDisconnectError(err2)) {
                      log("Transport lost on writeWithoutResponse: " + (err2 && err2.message || err2));
                      handleCleanup(sessionState, true);
                    }
                    throw err2;
                  }
                } else {
                  if (isTransportDisconnectError(err)) {
                    log("Transport lost on writeWithResponse: " + (err && err.message || err));
                    handleCleanup(sessionState, true);
                  }
                  throw err;
                }
              }
            });
          }

          async function readConfig(sessionState) {
            let raw;
            try {
              raw = await sessionState.session.gatt.read(
                MADBALL_SERVICE_UUID,
                MADBALL_CONFIG_CHAR_UUID
              );
            } catch (err) {
              if (isTransportDisconnectError(err)) {
                log("Transport lost on readConfig: " + (err && err.message || err));
                handleCleanup(sessionState, true);
              }
              throw err;
            }
            const ascii = decodeAsciiBase64(raw);
            const patch = parseConfigSnapshot(ascii);
            // Per BLE_Protocol_en.md Section 6:
            // - CFGS reports MIS0 while paused (paused is notification-only via MIS2)
            // - CFGS always returns CUP1 placeholder; preserve live CUP0/CUP1 once notified
            if (patch.taskState === "stopped" && state.taskState === "paused") {
              delete patch.taskState;
            }
            if (hasLiveCupNotification && patch.cupPresent !== undefined) {
              delete patch.cupPresent;
            }
            Object.assign(state, patch);
          }

          async function publishState(sessionState, reason) {
            if (!sessionState || sessionState.stopped) return;
            const snapshot = buildSnapshot(state);
            await sessionState.session.publish(snapshot);
            const sig = surfaceSig(snapshot);
            if (reason === "connect" || reason === "disconnect" || sig !== lastLiveSurfaceSig) {
              lastLiveSurfaceSig = sig;
              emitLive(reason || "snapshot", deviceKey, snapshot);
            }
          }

          async function runCommand(commandId, params) {
            const sessionState = active;
            if (!sessionState || sessionState.stopped) {
              throw new Error("Madball MD1 is not connected");
            }
            if (commandId === "refreshConfig") {
              await readConfig(sessionState);
              await publishState(sessionState, "config");
              return { ok: true, command: "CFGS?", snapshot: buildSnapshot(state) };
            }
            const ascii = commandId === "setConfig"
              ? buildConfigCommand(params)
              : buildControlCommand(commandId, params);

            await writeCommandAscii(sessionState, ascii);

            // Optimistically update local state for immediate UI feedback
            if (commandId === "setConfig" && params && typeof params === "object") {
              if (params.autoMode !== undefined) state.autoMode = Boolean(asIntFlag(params.autoMode, "autoMode"));
              if (params.targetMode !== undefined) state.targetMode = asTargetMode(params.targetMode);
              if (params.targetWeight1 !== undefined) state.targetWeight1 = round1(clampNumber(Number(params.targetWeight1), 0.1, 500));
              if (params.targetWeight2 !== undefined) state.targetWeight2 = round1(clampNumber(Number(params.targetWeight2), 0.1, 500));
              if (params.brightness !== undefined) state.brightness = Math.trunc(clampNumber(Math.round(Number(params.brightness)), 0, 100));
              if (params.buzzer !== undefined) state.buzzer = Boolean(asIntFlag(params.buzzer, "buzzer"));
              if (params.manualOffset !== undefined) state.manualOffset = round2(clampNumber(Number(params.manualOffset), -50, 50));
              if (params.servoReverse !== undefined) state.servoReverse = Boolean(asIntFlag(params.servoReverse, "servoReverse"));
              if (params.calibrationWeight !== undefined) state.calibrationWeight = round1(clampNumber(Number(params.calibrationWeight), 1, 1000));
              if (params.slowDownWeight !== undefined) state.slowDownWeight = round1(clampNumber(Number(params.slowDownWeight), 0.1, 6.0));
              if (params.errorDirection !== undefined) {
                // Per BLE_Protocol_en.md Section 4.2: EDR is Error Direction (0=±0.1g, 1=+only), NOT hopper clear
                state.errorDirection = asIntFlag(params.errorDirection, "errorDirection");
              }
              if (params.fnKeyFunction !== undefined) state.fnKeyFunction = Math.trunc(clampNumber(Math.round(Number(params.fnKeyFunction)), 0, 3));
              if (params.autoOffSeconds !== undefined) state.autoOffSeconds = Math.trunc(clampNumber(Math.round(Number(params.autoOffSeconds)), 0, 600));
              if (params.deviceName !== undefined) state.deviceName = String(params.deviceName).trim();
              try {
                await readConfig(sessionState);
              } catch (_) {}
            } else if (commandId === "start") {
              state.taskState = "running";
              state.clearing = false;
            } else if (commandId === "pause") {
              state.taskState = "paused";
            } else if (commandId === "resume") {
              state.taskState = "running";
            } else if (commandId === "stop") {
              // Per BLE_Protocol_en.md Section 4.1: STP stops both dosing tasks and hopper clearing
              state.taskState = "stopped";
              state.clearing = false;
            } else if (commandId === "clear") {
              state.clearing = true;
            }

            await publishState(sessionState, commandId);
            return { ok: true, command: ascii, snapshot: buildSnapshot(state) };
          }

          return {
            vendor: "Madball",
            dataChannels: MADBALL_DATA_CHANNELS,
            commands: MADBALL_COMMANDS,

            async connect(session) {
              const sessionState = { session: session, stopped: false };
              active = sessionState;
              let gotWeightNotification = false;

              const cleanup = (shouldReportHost) => {
                handleCleanup(sessionState, shouldReportHost);
              };

              try {
                const services = await session.gatt.discoverServices();
                const hasService = Array.isArray(services) && services.some(
                  (s) => String(s).toLowerCase() === MADBALL_SERVICE_UUID
                );
                if (!hasService) {
                  throw new Error("Madball MD1 primary service unavailable");
                }

                session.gatt.onDisconnect(() => {
                  log("Disconnected: " + deviceKey);
                  cleanup(true);
                });

                await session.gatt.subscribe(
                  MADBALL_SERVICE_UUID,
                  MADBALL_CONFIG_CHAR_UUID,
                  async (b64Data) => {
                    if (sessionState.stopped) return;
                    const ascii = decodeAsciiBase64(b64Data);
                    const patch = parseStatusNotification(ascii);
                    if (Object.keys(patch).length === 0) return;
                    if (patch.cupPresent !== undefined) {
                      hasLiveCupNotification = true;
                    }
                    Object.assign(state, patch);
                    await publishState(sessionState, "status");
                  }
                );

                // Note: MD1 intentionally stops weight notifications when its screen is off.
                // Do NOT attach a silence-based disconnect watchdog here.
                await session.gatt.subscribe(
                  MADBALL_SERVICE_UUID,
                  MADBALL_WEIGHT_CHAR_UUID,
                  async (b64Data) => {
                    if (sessionState.stopped) return;
                    const ascii = decodeAsciiBase64(b64Data);
                    const weight = parseWeightPayload(ascii);
                    if (weight === null) return;
                    gotWeightNotification = true;
                    state.weight = weight;
                    await publishState(sessionState, "weight");
                  }
                );

                try {
                  await readConfig(sessionState);
                } catch (err) {
                  log("Initial config read failed: " + (err && err.message || err));
                }

                if (autoCupDefaultOn && !state.autoMode && !sessionState.stopped) {
                  try {
                    await writeCommandAscii(sessionState, "MOD1");
                    state.autoMode = true;
                    log("Enabled Auto-Cup (MOD1) by default on connect");
                  } catch (err) {
                    log("Failed to send default MOD1 on connect: " + (err && err.message || err));
                  }
                }

                if (!gotWeightNotification) {
                  try {
                    const rawW = await session.gatt.read(
                      MADBALL_SERVICE_UUID,
                      MADBALL_WEIGHT_CHAR_UUID
                    );
                    const w = parseWeightPayload(decodeAsciiBase64(rawW));
                    if (w !== null) state.weight = w;
                  } catch (_) {
                    // Acceptable when MD1 screen is off
                  }
                }

                bindings.set(deviceKey, {
                  sessionState: sessionState,
                  state: state,
                  runCommand: runCommand
                });

                await publishState(sessionState, "connect");
                log("Connected: " + state.deviceName + " (" + deviceKey + ")");
              } catch (err) {
                cleanup(false);
                throw err;
              }
            },

            disconnect() {
              const sessionState = active;
              if (sessionState && !sessionState.stopped) {
                sessionState.stopped = true;
              }
              active = null;
              if (bindings.get(deviceKey) && (!sessionState || bindings.get(deviceKey).sessionState === sessionState)) {
                bindings.delete(deviceKey);
              }
              emitLive("disconnect", deviceKey, null);
            },

            async execute(payload) {
              const cmdId = payload && payload.commandId ? String(payload.commandId) : "";
              const params = payload && payload.params ? payload.params : {};
              return runCommand(cmdId, params);
            }
          };
        }
      });
    },

    onUnload() {
      bindings.clear();
    },

    async handleHttpRequest(request) {
      const endpoint = request && request.endpoint ? String(request.endpoint) : "";
      const method = request && request.method ? String(request.method).toUpperCase() : "GET";

      if (endpoint === "ui") {
        if (method !== "GET") {
          return {
            status: 405,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ error: "Method not allowed" })
          };
        }
        return {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
          body: renderUiHtml(request)
        };
      }

      if (endpoint === "status") {
        if (method !== "GET") {
          return {
            status: 405,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ error: "Method not allowed" })
          };
        }
        const devices = listConnectedDevices();
        return {
          status: 200,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pluginId: MADBALL_PLUGIN_ID,
            connected: devices.length > 0,
            devices: devices
          })
        };
      }

      if (endpoint === "command") {
        if (method !== "POST") {
          return {
            status: 405,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ error: "POST required for commands" })
          };
        }
        const body = request && request.body && typeof request.body === "object" ? request.body : {};
        const commandId = typeof body.commandId === "string" ? body.commandId : "";
        if (!commandId) {
          return {
            status: 400,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ error: "Missing commandId" })
          };
        }
        const entry = getActiveBinding(typeof body.deviceId === "string" ? body.deviceId : "");
        if (!entry) {
          return {
            status: 404,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ error: "No Madball MD1 connected" })
          };
        }
        try {
          const result = await entry.runCommand(commandId, body.params || {});
          return {
            status: 200,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(result)
          };
        } catch (err) {
          return {
            status: 400,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ error: String(err && err.message || err) })
          };
        }
      }

      if (endpoint === "skin") {
        if (method !== "GET") {
          return {
            status: 405,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ error: "Method not allowed" })
          };
        }
        const devices = listConnectedDevices();
        const surfaces = [];
        if (devices.length > 0) {
          const snap = devices[0].snapshot;
          const statusLabel = snap.clearing
            ? "CLR"
            : snap.taskState === "running"
            ? "DOS"
            : snap.taskState === "paused"
            ? "PAU"
            : "MD1";
          surfaces.push({
            id: "md1-status",
            kind: "header-button",
            label: statusLabel,
            text: Number(snap.weight || 0).toFixed(1) + "g",
            title: "Madball MD1 Single Doser (" + (snap.deviceName || "MD1") + ")",
            active: snap.taskState === "running" || snap.clearing,
            action: {
              type: "open",
              view: "madball-doser"
            }
          });
        }
        return {
          status: 200,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            version: 1,
            surfaces: surfaces,
            live: { endpoint: "live" }
          })
        };
      }

      return {
        status: 404,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ error: "Unknown endpoint: " + endpoint })
      };
    }
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    MADBALL_PLUGIN_ID,
    MADBALL_SERVICE_UUID,
    MADBALL_WEIGHT_CHAR_UUID,
    MADBALL_CONFIG_CHAR_UUID,
    MADBALL_DATA_CHANNELS,
    MADBALL_COMMANDS,
    encodeAsciiBase64,
    decodeAsciiBase64,
    parseWeightPayload,
    parseConfigSnapshot,
    parseStatusNotification,
    buildControlCommand,
    buildConfigCommand,
    createDefaultState,
    buildSnapshot,
    createPlugin
  };
}
