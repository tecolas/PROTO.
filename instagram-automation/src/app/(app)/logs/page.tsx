import type { Metadata } from "next";
import { Logs } from "./Logs";

export const metadata: Metadata = { title: "Logs" };

export default function Page() {
  return <Logs />;
}
