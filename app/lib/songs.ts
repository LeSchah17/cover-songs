import type { ListedSong } from "./models.ts";

export function toListed(song: ListedSong): ListedSong {
  return {
    id: song.id,
    artist: song.artist,
    title: song.title,
    isOriginal: song.isOriginal,
    genres: song.genres,
    spotifyId: song.spotifyId,
    imageUrl: song.imageUrl,
    alternateImageUrl: song.alternateImageUrl,
    backgroundColor: song.backgroundColor,
    accentColor: song.accentColor,
  };
}

/** The first letter of a title, without quotes and brackets; "#" for digits. */
export const letterOf = (title: string) =>
  title
    .normalize("NFD")
    .match(/[a-z0-9]/i)?.[0]
    .toUpperCase()
    .replace(/\d/, "#") ?? "#";
