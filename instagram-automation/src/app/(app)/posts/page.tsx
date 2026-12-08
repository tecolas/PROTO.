import type { Metadata } from "next";
import { PostsPanel } from "./PostsPanel";

export const metadata: Metadata = { title: "Agendamentos" };

export default function Page() {
  return <PostsPanel />;
}
