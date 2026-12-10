import type { ActionFunctionArgs } from "react-router";
import { disconnectSpotify } from "../lib/spotify.server";

export function action({ request }: ActionFunctionArgs) {
  return disconnectSpotify(request);
}
