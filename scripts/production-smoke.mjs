// @ts-check
import assert from "node:assert/strict";
import { parse } from "parse5";

/** @typedef {import("parse5").DefaultTreeAdapterTypes.Element} Element */
/** @typedef {import("parse5").DefaultTreeAdapterTypes.ParentNode} Parent */

const publicOrigin = "https://instagram-clone-perrysmithmoss.vercel.app";
const pattern =
  /^https:\/\/instagram-clone-ohdn-[a-z0-9]+-perrysmithmoss-projects\.vercel\.app$/;
const shellTitle = "Photo Journal | Independent photo-sharing demo";
const pages = [
  ["/", shellTitle],
  ["/about", "About this demo | Photo Journal"],
  ["/accounts/password/reset", shellTitle],
];

/** @param {Element} node @param {string} name */
function attribute(node, name) {
  return node.attrs.find((attr) => attr.name === name)?.value;
}

const nonContent = new Set(["script", "style", "template", "noscript"]);

/** @param {Parent} parent @returns {Generator<Element>} */
function* pageElements(parent) {
  for (const node of parent.childNodes) {
    if (!("tagName" in node)) continue;
    if (
      attribute(node, "hidden") !== undefined ||
      attribute(node, "inert") !== undefined ||
      attribute(node, "aria-hidden")?.trim().toLowerCase() === "true" ||
      /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse))\s*(?:!important\s*)?(?:;|$)/i.test(
        attribute(node, "style") ?? "",
      )
    )
      continue;
    yield node;
    if (!nonContent.has(node.tagName)) yield* pageElements(node);
  }
}

/** @param {Element} node */
function textContent(node) {
  return node.childNodes
    .map((child) => ("value" in child ? child.value : ""))
    .join("");
}

/** @param {Element[]} elements @param {string} path */
function verifyRoute(elements, path) {
  const scripts = elements.filter(
    (node) =>
      node.tagName === "script" && attribute(node, "id") === "__NEXT_DATA__",
  );
  assert.ok(
    scripts.length === 1 &&
      attribute(scripts[0], "type") === "application/json",
    path + " did not return Next.js page metadata",
  );
  /** @type {unknown} */
  let data;
  try {
    data = JSON.parse(textContent(scripts[0]));
  } catch {
    assert.fail(path + " returned invalid Next.js page metadata");
  }
  assert.ok(
    data && typeof data === "object" && "page" in data && data.page === path,
    path + " did not return the requested app route",
  );
}

/** @param {string} deploymentUrl @param {string} revision @param {typeof fetch} [request] */
export async function verifyDeployment(
  deploymentUrl,
  revision,
  request = fetch,
) {
  assert.match(deploymentUrl ?? "", pattern, "Unexpected deployment URL");
  assert.match(revision ?? "", /^[a-f0-9]{40}$/, "Expected a full Git SHA");
  const selectedDeploymentHost = new URL(deploymentUrl).hostname;

  // Vercel's build-time stamps bind each public response to the selected
  // immutable deployment. Check every route in case the alias is repointed.
  for (const [path, title] of pages) {
    /** @type {Response} */
    const response = await request(new URL(path, publicOrigin), {
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    assert.equal(response.status, 200, path + " did not return HTTP 200");
    assert.ok(
      response.headers.get("x-app-revision") === revision,
      "Web serves a different revision",
    );
    assert.ok(
      response.headers.get("x-app-deployment") === selectedDeploymentHost,
      "Web serves a different deployment",
    );
    assert.ok(
      /^text\/html(?:\s*;|$)/i.test(response.headers.get("content-type") ?? ""),
      path + " did not return HTML",
    );
    const elements = [...pageElements(parse(await response.text()))];
    assert.ok(
      elements.some(
        (node) =>
          node.tagName === "title" && textContent(node).trim() === title,
      ),
      path + " did not show the expected page title",
    );
    assert.ok(
      elements.some(
        (node) =>
          node.tagName === "aside" &&
          attribute(node, "aria-label") === "Independent demo notice",
      ),
      path + " did not show the independent demo notice",
    );
    verifyRoute(elements, path);
  }

  return { result: "passed", revision, deploymentUrl, origin: publicOrigin };
}

if (import.meta.main) {
  const [deploymentUrl, revision] = process.argv.slice(2);
  try {
    console.log(
      JSON.stringify(await verifyDeployment(deploymentUrl, revision)),
    );
  } catch (error) {
    console.error(
      error instanceof assert.AssertionError
        ? error.message
        : "The production web smoke failed",
    );
    process.exitCode = 1;
  }
}
