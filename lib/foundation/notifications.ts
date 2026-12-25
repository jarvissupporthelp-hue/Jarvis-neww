import type { Prisma } from "@/lib/generated/prisma/client";
import { foundationDb } from "./db";

type NewNotification = {
  userId: string;
  type: string;
  payload: Prisma.InputJsonValue;
};

type DeliveryChannel = {
  create(notification: NewNotification): Promise<unknown>;
};

const inApp: DeliveryChannel = {
  create: (notification) => foundationDb().notification.create({ data: notification }),
};

export function createNotification(notification: NewNotification, channel = inApp) {
  return channel.create(notification);
}

export function listNotifications(userId: string) {
  return foundationDb().notification.findMany({
    where: { userId, deletedAt: null },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, type: true, payload: true, readAt: true },
    take: 20,
  });
}

export async function markNotificationRead(userId: string, id: string) {
  const notification = foundationDb().notification;
  const scope = { id, userId, deletedAt: null };
  const select = { id: true, readAt: true } as const;
  const [updated] = await notification.updateManyAndReturn({
    where: { ...scope, readAt: null },
    data: { readAt: new Date() },
    select,
  });
  // A repeated request is idempotent and preserves the original timestamp.
  // Missing, deleted and another user's notification are indistinguishable.
  return updated ?? await notification.findFirst({
    where: { ...scope, readAt: { not: null } }, select,
  });
}
