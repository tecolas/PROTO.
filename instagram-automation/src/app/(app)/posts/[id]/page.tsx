import type { Metadata } from "next";
import { PostEditor } from "../PostEditor";

export const metadata: Metadata = { title: "Publicação" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PostEditor postId={Number(id)} />;
}
