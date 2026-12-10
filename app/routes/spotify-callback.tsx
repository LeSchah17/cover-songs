import type { LoaderFunctionArgs } from "react-router";
import { completeAuth } from "../lib/spotify.server";

export function loader({ request }: LoaderFunctionArgs) {
  return completeAuth(request);
}
