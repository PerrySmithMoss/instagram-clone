import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { verifyDeployment } from "./production-smoke.mjs";

const revision = "a".repeat(40);
const host = "instagram-clone-ohdn-fixture-perrysmithmoss-projects.vercel.app";
const deployment = "https://" + host;
const origin = "https://instagram-clone-perrysmithmoss.vercel.app";
const shellTitle = "Photo Journal | Independent photo-sharing demo";
const routes = {
  "/": shellTitle,
  "/about": "About this demo | Photo Journal",
  "/accounts/password/reset": shellTitle,
};

function page(
  path,
  {
    status = 200,
    sha = revision,
    deploymentHost = host,
    contentType = "text/html",
    title = routes[path],
    notice = true,
    route = path,
    transform = (html) => html,
  } = {},
) {
  return new Response(
    transform(
      `<title>${title}</title>${notice ? '<aside aria-label="Independent demo notice"></aside>' : ""}<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ page: route })}</script>`,
    ),
    {
      status,
      headers: {
        "content-type": contentType,
        "x-app-revision": sha,
        "x-app-deployment": deploymentHost,
      },
    },
  );
}

test("checks login, the account notice and reset without authenticating", async () => {
  const paths = [];
  const result = await verifyDeployment(
    deployment,
    revision,
    async (url, options) => {
      assert.equal(url.origin, origin);
      assert.equal(options.redirect, "manual");
      assert.equal(options.cache, "no-store");
      paths.push(url.pathname);
      return page(url.pathname, {
        transform: (html) => "<!-- <title>Hidden title</title> -->" + html,
      });
    },
  );
  assert.deepEqual(paths, Object.keys(routes));
  assert.deepEqual(result, {
    result: "passed",
    revision,
    deploymentUrl: deployment,
    origin,
  });
});

test("the public alias must serve the selected deployment on every route", async () => {
  const priorDeployment =
    "instagram-clone-ohdn-previous-perrysmithmoss-projects.vercel.app";
  await assert.rejects(
    verifyDeployment(deployment, revision, async (url) => {
      assert.equal(url.origin, origin);
      return page(url.pathname, {
        deploymentHost: url.pathname === "/" ? host : priorDeployment,
      });
    }),
    /different deployment/,
  );
});

test("rejects stale releases, protected or suspended responses and incomplete pages", async () => {
  for (const [fixture, message] of [
    [{ sha: "b".repeat(40) }, /different revision/],
    [{ deploymentHost: "superseded.vercel.app" }, /different deployment/],
    [{ status: 302 }, /HTTP 200/],
    [{ status: 451 }, /HTTP 200/],
    [{ contentType: "text/plain" }, /did not return HTML/],
    [{ title: "Another site" }, /expected page title/],
    [{ notice: false }, /independent demo notice/],
    [{ route: "/unrelated" }, /requested app route/],
  ]) {
    await assert.rejects(
      verifyDeployment(deployment, revision, async (url) =>
        page(url.pathname, fixture),
      ),
      message,
    );
  }
});

test("ignores markers inside comments or split across a comment", async () => {
  for (const [marker, replacement, message] of [
    ["<title>", "<ti<!-- comment -->tle>", /expected page title/],
    [
      '<aside aria-label="Independent demo notice"></aside>',
      '<!-- <aside aria-label="Independent demo notice"></aside> -->',
      /independent demo notice/,
    ],
    ['"page":', '"pa<!-- comment -->ge":', /requested app route/],
    ['"page":', '<!-- "page":', /invalid Next.js page metadata/],
  ]) {
    await assert.rejects(
      verifyDeployment(deployment, revision, async (url) =>
        page(url.pathname, {
          transform: (html) => html.replace(marker, replacement),
        }),
      ),
      message,
    );
  }
});

test("rejects invisible notices and markers outside the app's page metadata", async () => {
  const notice = '<aside aria-label="Independent demo notice"></aside>';
  for (const [marker, replacement, message] of [
    [notice, "<template>" + notice + "</template>", /independent demo notice/],
    [notice, "<script>" + notice + "</script>", /independent demo notice/],
    [
      notice,
      "<section hidden>" + notice + "</section>",
      /independent demo notice/,
    ],
    [
      notice,
      "<section inert>" + notice + "</section>",
      /independent demo notice/,
    ],
    [
      notice,
      '<div aria-hidden="true">' + notice + "</div>",
      /independent demo notice/,
    ],
    [
      notice,
      '<div style="display:none">' + notice + "</div>",
      /independent demo notice/,
    ],
    ['id="__NEXT_DATA__"', 'id="unrelated"', /Next.js page metadata/],
    ['type="application/json"', 'type="text/plain"', /Next.js page metadata/],
    [
      '"page":"/"',
      '"page":"/other","props":{"page":"/"}',
      /requested app route/,
    ],
    [
      "</script>",
      '</script><script id="__NEXT_DATA__" type="application/json">{}</script>',
      /Next.js page metadata/,
    ],
  ]) {
    await assert.rejects(
      verifyDeployment(deployment, revision, async (url) =>
        page(url.pathname, {
          transform: (html) => html.replace(marker, replacement),
        }),
      ),
      message,
    );
  }
});

test("rejects an untrusted deployment before making any request", async () => {
  await assert.rejects(
    verifyDeployment(origin, revision, async () =>
      assert.fail("unexpected request"),
    ),
    /Unexpected deployment URL/,
  );
});

function releaseFixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "photo-journal-release-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(
    join(dir, "gh"),
    `#!${process.execPath}
const fs = require("node:fs");
const args = process.argv.slice(2);
const endpoint = args[1];
fs.appendFileSync(process.env.FIXTURE_LOG, JSON.stringify({
  args, body: endpoint === "--method" ? JSON.parse(fs.readFileSync(0, "utf8")) : undefined,
}) + "\\n");
const release = JSON.parse(process.env.FIXTURE_RELEASE);
if (process.env.FIXTURE_API_ERROR) process.exit(1);
if (endpoint.endsWith("git/ref/heads/main")) console.log(JSON.stringify({object: {sha: "b".repeat(40)}}));
else if (endpoint.includes("/statuses?")) console.log(JSON.stringify([release.status]));
else if (endpoint.includes("/deployments?")) console.log(JSON.stringify([release.deployment]));
else if (args[1] !== "--method" || args[2] !== "POST" || !args[3].endsWith("/check-runs")) process.exit(1);
`,
    { mode: 0o700 },
  );
  const provider = {
    environment: "Production",
    creator: { login: "vercel[bot]" },
  };
  const release = {
    deployment: { id: 101, sha: revision, ...provider },
    status: {
      id: 202,
      environment_url: deployment,
      state: "success",
      ...provider,
    },
  };
  function run(stage, overrides = {}) {
    const output = join(dir, "outputs");
    const log = join(dir, "calls");
    const summary = join(dir, "summary");
    for (const file of [output, log, summary]) writeFileSync(file, "");
    const command = fileURLToPath(
      new URL("./production-release.mjs", import.meta.url),
    );
    const result = spawnSync(process.execPath, [command, stage], {
      encoding: "utf8",
      env: {
        PATH: dir + ":" + process.env.PATH,
        GITHUB_EVENT_NAME: "schedule",
        GITHUB_REPOSITORY: "PerrySmithMoss/instagram-clone",
        GITHUB_SERVER_URL: "https://github.com",
        GITHUB_RUN_ID: "333",
        GITHUB_RUN_ATTEMPT: "2",
        GITHUB_OUTPUT: output,
        GITHUB_STEP_SUMMARY: summary,
        FIXTURE_LOG: log,
        FIXTURE_RELEASE: JSON.stringify(release),
        DEPLOYMENT_ID: "101",
        STATUS_ID: "202",
        DEPLOYMENT_URL: deployment,
        REVISION: revision,
        JOB: "success",
        PROBE: "success",
        PROBE_ATTEMPT: "2",
        PROBE_STARTED: "2026-12-09T10:23:15Z",
        PROBE_COMPLETED: "2026-12-09T10:23:16Z",
        ...overrides,
      },
    });
    return {
      result,
      output: readFileSync(output, "utf8"),
      summary: readFileSync(summary, "utf8"),
      calls: readFileSync(log, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map(JSON.parse),
    };
  }
  return { release, run };
}

test("scheduled and manual probes select the active release after main advances", (t) => {
  const { release, run } = releaseFixture(t);
  for (const event of ["schedule", "workflow_dispatch"]) {
    const selection = run("select", { GITHUB_EVENT_NAME: event });
    assert.equal(selection.result.status, 0, selection.result.stderr);
    assert.equal(
      selection.output,
      `deployment=101\nstatus=202\nsha=${revision}\nurl=${deployment}\n`,
    );
    assert.equal(selection.calls.length, 2);
    assert.ok(
      selection.calls.every(({ args }) => args[1].includes("/deployments")),
    );
  }
  const delayed = run("select", {
    GITHUB_EVENT_NAME: "deployment_status",
    EVENT_DEPLOYMENT: "101",
    EVENT_STATUS: "202",
    EVENT_REVISION: revision,
  });
  assert.equal(delayed.output, "");
  assert.ok(delayed.calls.at(-1).args[1].endsWith("/git/ref/heads/main"));
  release.status.state = "pending";
  const pending = run("select");
  assert.equal(pending.output, "");
  assert.match(
    pending.summary,
    /No current successful Vercel production deployment/,
  );
  assert.equal(run("select", { FIXTURE_API_ERROR: "yes" }).result.status, 1);
});

test("the report binds each finished probe to the deployment and workflow attempt", (t) => {
  const { run } = releaseFixture(t);
  for (const outcome of ["success", "failure"]) {
    const report = run("report", { JOB: outcome, PROBE: outcome });
    assert.equal(report.result.status, 0, report.result.stderr);
    const { args, body } = report.calls.at(-1);
    assert.ok(args[3].endsWith("/check-runs"));
    assert.equal(body.head_sha, revision);
    assert.equal(body.conclusion, outcome);
    assert.equal(
      body.details_url,
      "https://github.com/PerrySmithMoss/instagram-clone/actions/runs/333/attempts/2",
    );
    assert.deepEqual(JSON.parse(body.external_id), {
      deployment: 101,
      status: 202,
      origin,
      url: deployment,
      run: 333,
      attempt: 2,
    });
    assert.match(report.summary, /101\/202/);
  }
});

test("skipped, interrupted, inherited and superseded probes publish no evidence", (t) => {
  const { release, run } = releaseFixture(t);
  for (const overrides of [
    { JOB: "skipped", PROBE: "" },
    { JOB: "failure", PROBE: "cancelled" },
    { PROBE_ATTEMPT: "1" },
  ]) {
    const report = run("report", overrides);
    assert.equal(report.result.status, 0);
    assert.deepEqual(report.calls, []);
  }
  release.status.id++;
  const report = run("report");
  assert.equal(report.result.status, 0, report.result.stderr);
  assert.equal(report.calls.length, 2);
  assert.match(report.summary, /deployment changed during the probe/);
});
