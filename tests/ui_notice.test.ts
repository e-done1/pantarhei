import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_INFO_NOTICE_MS,
  resolveNoticeAutoDismissMs,
} from "../src/utils/uiNotice.ts";

test("returns null for empty, null, undefined, or whitespace notices", () => {
  assert.equal(resolveNoticeAutoDismissMs(null), null);
  assert.equal(resolveNoticeAutoDismissMs(undefined), null);
  assert.equal(resolveNoticeAutoDismissMs(""), null);
  assert.equal(resolveNoticeAutoDismissMs("   \t\n  "), null);
});

test("auto-dismisses informational and companion check-in notices", () => {
  assert.equal(
    resolveNoticeAutoDismissMs("Companion checked in Idan Gafni"),
    DEFAULT_INFO_NOTICE_MS
  );
  assert.equal(
    resolveNoticeAutoDismissMs("Switched barista to Idan Gafni"),
    DEFAULT_INFO_NOTICE_MS
  );
  assert.equal(
    resolveNoticeAutoDismissMs("Serving guest: Idan Gafni"),
    DEFAULT_INFO_NOTICE_MS
  );
  assert.equal(
    resolveNoticeAutoDismissMs("Guest checked in via phone: Idan Gafni"),
    DEFAULT_INFO_NOTICE_MS
  );
  assert.equal(
    resolveNoticeAutoDismissMs("Recipe planned from Mobile Companion"),
    DEFAULT_INFO_NOTICE_MS
  );
});

test("keeps UL safety and error notices sticky until dismissed", () => {
  assert.equal(
    resolveNoticeAutoDismissMs(
      "UL Safety Mode Active: Please flip the steam switch on your DE1."
    ),
    null
  );
  assert.equal(
    resolveNoticeAutoDismissMs(
      "Stop command failed — tap Stop again or press the DE1 Group Head Controller."
    ),
    null
  );
  assert.equal(
    resolveNoticeAutoDismissMs(
      "Descale command failed — check DE1 connection."
    ),
    null
  );
  assert.equal(
    resolveNoticeAutoDismissMs(
      "Could not delete shot from Decaid server — restored shot. Tap delete again to retry."
    ),
    null
  );
  assert.equal(
    resolveNoticeAutoDismissMs("Companion command expired — please resend from phone."),
    null
  );
  assert.equal(
    resolveNoticeAutoDismissMs("Request rejected by machine."),
    null
  );
});
