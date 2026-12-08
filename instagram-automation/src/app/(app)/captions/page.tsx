import type { Metadata } from "next";
import { CaptionsManager } from "./CaptionsManager";

export const metadata: Metadata = { title: "Legendas" };

export default function Page() {
  return <CaptionsManager />;
}
