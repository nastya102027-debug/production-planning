import express from "express";
import { afterEach, expect, it, vi } from "vitest";
import { productionRouter } from "./production.js";

const orderId = "11111111-1111-4111-8111-111111111111";
const itemId = "22222222-2222-4222-8222-222222222222";
const routeId = "33333333-3333-4333-8333-333333333333";
let server: ReturnType<ReturnType<typeof express>["listen"]> | undefined;
afterEach(async () => { if (server) await new Promise<void>(resolve => server!.close(() => resolve())); server = undefined; });

it("saves the chosen finish on both the launch and its operation", async () => {
  const step = { id: "step", workCenterId: "center", title: "Этап", workCenter: { hourlyRate: null }, predecessors: [] };
  const item = { id: itemId, quantity: 3, completedQuantity: 0, comment: null, remainingPlan: null, launchItems: [], routes: [{ id: routeId, steps: [step] }] };
  const tx = {
    $queryRaw: vi.fn(),
    order: { findFirst: vi.fn().mockResolvedValue({ id: orderId, productionOrderNumber: "test", dueDate: new Date("2026-12-30T12:00:00Z"), items: [item] }), update: vi.fn() },
    productionLaunch: { count: vi.fn().mockResolvedValue(0), create: vi.fn().mockResolvedValue({ id: "launch" }), findUniqueOrThrow: vi.fn().mockResolvedValue({ items: [{ operations: [{ workCenterId: "center" }] }] }) },
    productionLaunchItem: { create: vi.fn().mockResolvedValue({ id: "launch-item" }) },
    operation: { create: vi.fn().mockResolvedValue({ id: "operation" }) },
    orderItem: { update: vi.fn() }, auditLog: { create: vi.fn() }
  };
  const prisma = { $transaction: async (callback: (value: typeof tx) => unknown) => callback(tx) };
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => { req.session = { sub: "user", role: "PLANNER" }; next(); });
  app.use(productionRouter(prisma as never, { publishChanged: vi.fn() } as never));
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server!.once("listening", resolve));
  const address = server.address(); if (!address || typeof address === "string") throw new Error("No test port");
  const finish = "2026-12-18T12:00:00.000Z";
  const response = await fetch(`http://127.0.0.1:${address.port}/launches`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderId, plannedStart: "2026-12-10T12:00:00.000Z", plannedFinish: finish, items: [{ orderItemId: itemId, routeId, quantity: 1 }] }) });
  expect(response.status).toBe(201);
  expect(tx.productionLaunch.create.mock.calls[0][0].data.plannedFinish.toISOString()).toBe(finish);
  expect(tx.operation.create.mock.calls[0][0].data.dueDate.toISOString()).toBe(finish);
});
