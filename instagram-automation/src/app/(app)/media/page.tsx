import type { Metadata } from "next";
import { MediaLibrary } from "./MediaLibrary";

export const metadata: Metadata = { title: "Biblioteca de mídias" };

export default function Page() {
  return <MediaLibrary />;
}
