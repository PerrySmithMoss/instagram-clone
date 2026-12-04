import assert from "node:assert/strict";

const publicOrigin = "https://instagram-clone-perrysmithmoss.vercel.app";
const pattern =
  /^https:\/\/instagram-clone-ohdn-[a-z0-9]+-perrysmithmoss-projects\.vercel\.app$/;
const shellTitle = "Photo Journal | Independent photo-sharing demo";
const pages = [
  ["/", shellTitle],
  ["/about", "About this demo | Photo Journal"],
  ["/accounts/password/reset", shellTitle],
];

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
    // Keep comment boundaries so incomplete markup cannot form a new marker.
    const sections = (await response.text()).split(/<!--[\s\S]*?(?:-->|$)/);
    const pageTitle = sections
      .map((section) => section.match(/<title\b[^>]*>([^<]*)<\/title>/i)?.[1])
      .find((value) => value !== undefined);
    assert.ok(
      pageTitle === title,
      path + " did not show the expected page title",
    );
    assert.ok(
      sections.some((section) =>
        section.includes('aria-label="Independent demo notice"'),
      ),
      path + " did not show the independent demo notice",
    );
    assert.ok(
      sections.some((section) =>
        section.includes('"page":' + JSON.stringify(path)),
      ),
      path + " did not return the requested app route",
    );
  }

  return { result: "passed", revision, deploymentUrl, origin: publicOrigin };
}

if (import.meta.main) {
  try {
    console.log(
      JSON.stringify(await verifyDeployment(...process.argv.slice(2, 4))),
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
