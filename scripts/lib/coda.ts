type CodaPage = { items: unknown[]; nextPageToken?: string };

export async function readCodaRows(
  { token, docId, tableId }: { token: string; docId: string; tableId: string },
  fetchPage: typeof fetch = fetch,
): Promise<unknown[]> {
  const rows: unknown[] = [];
  const seenTokens = new Set<string>();
  let pageToken: string | undefined;
  do {
    const url = new URL(
      `https://coda.io/apis/v1/docs/${encodeURIComponent(docId)}/tables/${encodeURIComponent(tableId)}/rows`,
    );
    url.search = new URLSearchParams({
      useColumnNames: "true",
      valueFormat: "simpleWithArrays",
      limit: "500",
      sortBy: "natural",
      ...(pageToken ? { pageToken } : {}),
    }).toString();
    const response = await fetchPage(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(30_000),
      redirect: "error",
    });
    if (!response.ok)
      throw new Error(
        `Coda returned HTTP ${response.status}. The import was not applied.`,
      );
    const page: unknown = await response.json();
    if (
      !page ||
      typeof page !== "object" ||
      !("items" in page) ||
      !Array.isArray(page.items)
    )
      throw new Error(
        "Coda returned an invalid page. The import was not applied.",
      );
    const { items, nextPageToken } = page as CodaPage;
    rows.push(...items);
    if (rows.length > 50_000 || seenTokens.size >= 1000)
      throw new Error(
        "The Coda export exceeded the supported size. The import was not applied.",
      );
    if (nextPageToken !== undefined && typeof nextPageToken !== "string")
      throw new Error(
        "Coda returned an invalid page token. The import was not applied.",
      );
    if (nextPageToken && seenTokens.has(nextPageToken))
      throw new Error(
        "Coda repeated a page token. The import was not applied.",
      );
    if (nextPageToken) seenTokens.add(nextPageToken);
    pageToken = nextPageToken;
  } while (pageToken);
  return rows;
}
