import { handler } from "@/lib/api";

export const GET = handler(async (_req, { user }) => ({ user }));
