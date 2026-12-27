export interface Song {
  id: string;
  name: string;
  artist: string;
  title: string;
  isOriginal: boolean;
  originalId: string | null;
  /** Main genre first, then the subgenre: ["Metal", "Gothic Metal"]. */
  genres: string[];
  album: string;
  spotifyId: string;
  imageUrl: string;
  alternateImageUrl: string | null;
  backgroundColor: string;
  accentColor: string;
  wikipediaUrl: string | null;
  youtubeUrl: string | null;
  info: string;
  category: string;
}

export interface ContentEntry {
  id: string;
  section: string;
  key: string;
  text: string;
  position: number;
}

/** An original with all of its covers. */
export interface SongFamily {
  original: Song;
  covers: Song[];
}

/** What the song list needs, without the longer texts. */
export type ListedSong = Pick<
  Song,
  | "id"
  | "artist"
  | "title"
  | "isOriginal"
  | "genres"
  | "spotifyId"
  | "imageUrl"
  | "alternateImageUrl"
  | "backgroundColor"
  | "accentColor"
>;

export interface ListedFamily {
  original: ListedSong;
  covers: ListedSong[];
}

export interface SongPair {
  original: Song;
  cover: Song;
  covers: Song[];
}

export type Guess = "original" | "cover";
export type QuestionSong = Pick<
  Song,
  | "id"
  | "name"
  | "artist"
  | "title"
  | "spotifyId"
  | "imageUrl"
  | "backgroundColor"
  | "accentColor"
  | "genres"
  | "album"
>;

export interface GameAnswer {
  song: Song;
  guess: Guess;
  correct: boolean;
}

interface GameBase {
  id: string;
  totalRounds: 7;
  roundNumber: number;
  score: number;
}

export type GameState =
  | (GameBase & { phase: "question"; song: QuestionSong })
  | (GameBase & {
      phase: "reveal";
      song: Song;
      guess: Guess;
      correct: boolean;
      pair: SongPair;
      history: GameAnswer[];
    })
  | (GameBase & { phase: "complete"; history: GameAnswer[] });
