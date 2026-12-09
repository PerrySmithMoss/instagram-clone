import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(
  new URL("../.github/workflows/maintenance-health.yml", import.meta.url),
  "utf8",
);

test("worker health gives only the owner-scheduled default-branch job access", () => {
  assert.match(
    workflow,
    /^on:\n  schedule:\n    - cron: "13,53 \* \* \* \*"\n\n/m,
  );
  assert.match(
    workflow,
    /github\.repository == 'PerrySmithMoss\/instagram-clone' &&/,
  );
  assert.match(workflow, /github\.ref == 'refs\/heads\/main' &&/);
  assert.match(workflow, /github\.event_name == 'schedule' &&/);
  assert.match(workflow, /github\.actor_id == '59027997' &&/);
  assert.match(workflow, /github\.workflow_sha == github\.sha &&/);
  assert.match(workflow, /vars\.MAINTENANCE_HEALTH_ENABLED == 'true'/);
  assert.match(workflow, /^    environment: maintenance-email$/m);
  assert.match(workflow, /^    runs-on: ubuntu-latest$/m);
});

test("worker health pins private code and only gives the report writer its credential", () => {
  const pin = (source) =>
    source.match(
      /repository: PerrySmithMoss\/repo-maintenance\n\s+ref: "([0-9a-f]{40})"/,
    )?.[1];
  const notifier = readFileSync(
    new URL("../.github/workflows/production-smoke-email.yml", import.meta.url),
    "utf8",
  );
  assert.ok(pin(workflow));
  assert.equal(pin(notifier), pin(workflow));
  assert.match(workflow, /^          persist-credentials: false$/m);
  const report = workflow.split("run: node scripts/hosted-health.ts");
  assert.equal(report.length, 2);
  assert.doesNotMatch(report[0], /MAINTENANCE_HEALTH_REPORT_TOKEN/);
  assert.match(
    report[1],
    /MAINTENANCE_HEALTH_REPORT_TOKEN: \$\{\{ secrets\.MAINTENANCE_HEALTH_REPORT_TOKEN \}\}/,
  );
  assert.doesNotMatch(workflow, /:\s+write(?:\n|$)/);
});
