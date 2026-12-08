import type { Metadata } from "next";
import { Approvals } from "./Approvals";

export const metadata: Metadata = { title: "Aprovações" };

export default function Page() {
  return <Approvals />;
}
