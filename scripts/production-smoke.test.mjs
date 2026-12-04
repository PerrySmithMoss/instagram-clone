import assert from "node:assert/strict";
import test from "node:test";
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
