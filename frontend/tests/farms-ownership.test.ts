import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn(), currentUser: vi.fn() }));

vi.mock("@/lib/prisma", () => {
  const users = [
    { id: "u_A", clerkUserId: "clerk_A", role: "FARMER" },
    { id: "u_B", clerkUserId: "clerk_B", role: "FARMER" },
  ];
  let farms: any[] = [];
  const state = {
    reset() {
      farms = [{ id: "farm_A", userId: "u_A", name: "A farm", isActive: true }];
    },
    get farms() {
      return farms;
    },
  };
  const prisma = {
    user: {
      findUnique: async ({ where }: any) =>
        users.find((u) => u.clerkUserId === where.clerkUserId) ?? null,
    },
    farm: {
      // behaves like Prisma: findUnique ignores everything except the id
      findUnique: async ({ where }: any) => farms.find((f) => f.id === where.id) ?? null,
      findFirst: async ({ where }: any) =>
        farms.find(
          (f) =>
            (where.id === undefined || f.id === where.id) &&
            (where.userId === undefined || f.userId === where.userId)
        ) ?? null,
      update: async ({ where, data }: any) => {
        const f = farms.find((x) => x.id === where.id);
        Object.assign(f, data);
        return f;
      },
      delete: async ({ where }: any) => {
        const i = farms.findIndex((x) => x.id === where.id);
        return farms.splice(i, 1)[0];
      },
    },
  };
  return { prisma, __state: state };
});

import { auth } from "@clerk/nextjs/server";
import * as prismaModule from "@/lib/prisma";
import { GET, PATCH, DELETE } from "@/app/api/farms/[id]/route";

const state = (prismaModule as any).__state;
const ctx = (id: string) => ({ params: { id } });
const signInAs = (clerkId: string | null) =>
  (auth as any).mockResolvedValue({ userId: clerkId });
const req = (body?: unknown) =>
  new Request("http://localhost/api/farms/farm_A", {
    method: body ? "PATCH" : "GET",
    body: body ? JSON.stringify(body) : undefined,
  });

beforeEach(() => state.reset());

describe("/api/farms/[id] ownership", () => {
  it("returns 401 when signed out", async () => {
    signInAs(null);
    expect((await GET(req(), ctx("farm_A"))).status).toBe(401);
  });

  it("lets the owner read their farm", async () => {
    signInAs("clerk_A");
    expect((await GET(req(), ctx("farm_A"))).status).toBe(200);
  });

  it("hides another user's farm on GET", async () => {
    signInAs("clerk_B");
    expect((await GET(req(), ctx("farm_A"))).status).toBe(404);
  });

  it("blocks another user's PATCH and leaves the farm unchanged", async () => {
    signInAs("clerk_B");
    const res = await PATCH(req({ name: "hijacked" }), ctx("farm_A"));
    expect(res.status).toBe(404);
    expect(state.farms[0].name).toBe("A farm");
  });

  it("blocks another user's DELETE and the farm still exists", async () => {
    signInAs("clerk_B");
    const res = await DELETE(req(), ctx("farm_A"));
    expect(res.status).toBe(404);
    expect(state.farms.length).toBe(1);
  });

  it("lets the owner delete their farm", async () => {
    signInAs("clerk_A");
    expect((await DELETE(req(), ctx("farm_A"))).status).toBe(200);
    expect(state.farms.length).toBe(0);
  });
});