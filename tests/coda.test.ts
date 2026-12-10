import assert from "node:assert/strict";
import { test } from "node:test";
import { readCodaRows } from "../scripts/lib/coda.ts";

const config = { token: "test-token", docId: "doc / &", tableId: "table" };

test("Coda follows page tokens on the fixed host and collects every page", async () => {
  const requests: URL[] = [];
  const mock: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    requests.push(url);
    assert.equal(url.origin, "https://coda.io");
    assert.equal(
      new Headers(init?.headers).get("Authorization"),
      "Bearer test-token",
    );
    assert.equal(init?.redirect, "error");
    return Response.json(
      url.searchParams.has("pageToken")
        ? { items: [{ id: "second" }] }
        : { items: [{ id: "first" }], nextPageToken: "next/&" },
    );
  };
  assert.deepEqual(await readCodaRows(config, mock), [
    { id: "first" },
    { id: "second" },
  ]);
  assert.equal(requests[1]?.searchParams.get("pageToken"), "next/&");
  assert.equal(
    requests[0]?.pathname,
    "/apis/v1/docs/doc%20%2F%20%26/tables/table/rows",
  );
});

test("Coda errors never report a partial export as success", async () => {
  let calls = 0;
  const mock: typeof fetch = async () =>
    ++calls === 1
      ? Response.json({ items: [1], nextPageToken: "next" })
      : new Response(null, { status: 429 });
  await assert.rejects(readCodaRows(config, mock), /HTTP 429/);
});

test("Coda detects repeated tokens instead of looping forever", async () => {
  const mock: typeof fetch = async () =>
    Response.json({ items: [], nextPageToken: "same" });
  await assert.rejects(readCodaRows(config, mock), /repeated a page token/);
});

test("Coda rejects malformed response data", async () => {
  const mock: typeof fetch = async () => Response.json({ items: "bad" });
  await assert.rejects(readCodaRows(config, mock), /invalid page/);
});
