import type { ActionFunctionArgs } from "react-router";
import { beginAuth } from "../lib/spotify.server";

export function action({ request }: ActionFunctionArgs) {
  return beginAuth(request);
}
