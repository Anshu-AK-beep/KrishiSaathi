import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";

// Returns the database user for the signed-in Clerk session, or null.
export async function requireDbUser() {
  const { userId } = await auth();
  if (!userId) return null;
  return prisma.user.findUnique({ where: { clerkUserId: userId } });
}