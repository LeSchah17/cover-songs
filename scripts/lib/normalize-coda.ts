import type { ContentEntry, Song } from "../../app/lib/models.ts";

interface CodaRow {
  id: string;
  name: string;
  index?: number;
  values: Record<string, unknown>;
}

function rows(value: unknown): CodaRow[] {
  if (
    !Array.isArray(value) ||
    value.some(
      (row) =>
        !row ||
        typeof row !== "object" ||
        typeof row.id !== "string" ||
        typeof row.name !== "string" ||
        !row.values ||
        typeof row.values !== "object",
    )
  ) {
    throw new Error("Expected Coda rows with id, name, and values.");
  }
  return value as CodaRow[];
}

function text(value: unknown, field: string, fallback = ""): string {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "string")
    throw new Error(`Invalid Coda ${field}: expected text.`);
  return value.trim();
}

function color(value: unknown, fallback: string) {
  const candidate = text(value, "color", fallback);
  return `#${candidate.replace(/^#/, "").toUpperCase()}`;
}

export function normalizeCodaSongs(value: unknown): Song[] {
  const source = rows(value);
  const ids = new Map(source.map((row) => [row.name, row.id]));
  if (ids.size !== source.length)
    throw new Error("Duplicate song names in Coda.");
  return source.map((row) => {
    const values = row.values;
    const separator = row.name.indexOf(" - ");
    if (separator < 1)
      throw new Error(`Song name must use Artist - Title: ${row.name}.`);
    let artist = row.name.slice(0, separator);
    if (artist.startsWith("[")) {
      const names: unknown = JSON.parse(artist);
      if (
        !Array.isArray(names) ||
        names.some((name) => typeof name !== "string")
      )
        throw new Error(`Invalid artist list: ${artist}.`);
      artist = names.join(", ");
    }
    const spotifyUrl = new URL(text(values["Spotify Track"], "Spotify Track"));
    if (
      spotifyUrl.protocol !== "https:" ||
      spotifyUrl.hostname !== "open.spotify.com" ||
      spotifyUrl.username ||
      spotifyUrl.password
    ) {
      throw new Error(`Invalid Spotify URL for ${row.name}.`);
    }
    const spotifyId = /^\/track\/([A-Za-z0-9]{22})\/?$/.exec(
      spotifyUrl.pathname,
    )?.[1];
    if (!spotifyId)
      throw new Error(`Invalid Spotify track URL for ${row.name}.`);
    if (typeof values.IsOriginal !== "boolean")
      throw new Error(`Invalid original flag for ${row.name}.`);
    const originalName = text(values.Original, "Original");
    const originalId = values.IsOriginal ? null : ids.get(originalName);
    if (!values.IsOriginal && !originalId)
      throw new Error(`Missing original ${originalName} for ${row.name}.`);
    const genres =
      values.Genre === "" || values.Genre === undefined ? [] : values.Genre;
    if (
      !Array.isArray(genres) ||
      genres.some((genre) => typeof genre !== "string")
    )
      throw new Error(`Invalid genres for ${row.name}.`);
    return {
      id: row.id,
      name: row.name,
      artist,
      title: row.name.slice(separator + 3),
      isOriginal: values.IsOriginal,
      originalId: originalId ?? null,
      genres,
      album: text(values.Album, "Album"),
      spotifyId,
      imageUrl: text(values.Image, "Image"),
      alternateImageUrl:
        text(values["Image Alt Link"], "Image Alt Link") || null,
      backgroundColor: color(values["Background-Color"], "#24232D"),
      accentColor: color(values["Logo-Color"], "#FFFFFF"),
      wikipediaUrl:
        text(values["Wikipedia - Article"], "Wikipedia - Article") || null,
      youtubeUrl: text(values["YouTube - Video"], "YouTube - Video") || null,
      info: plainText(text(values["Info-Text"], "Info-Text")),
      category: text(values.Category, "Category"),
    };
  });
}

function plainText(source: string): string {
  const entities: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
  };
  return source
    .replace(/\s*<br\s*\/?>\s*/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(
      /&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,
      (entity, code: string) => {
        if (!code.startsWith("#"))
          return entities[code.toLowerCase()] ?? entity;
        const point = code.toLowerCase().startsWith("#x")
          ? Number.parseInt(code.slice(2), 16)
          : Number.parseInt(code.slice(1), 10);
        return point >= 0 && point <= 0x10ffff
          ? String.fromCodePoint(point)
          : entity;
      },
    )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function normalizeCodaContent(value: unknown): ContentEntry[] {
  return rows(value).map((row, index) => ({
    id: row.id,
    section: text(row.values.Name, "Name", row.name),
    key: text(row.values.Key, "Key"),
    text: plainText(text(row.values.Text, "Text")),
    position: row.index ?? index,
  }));
}
