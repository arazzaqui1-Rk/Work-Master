import * as webpush from 'web-push';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { appSettings, notifications, pushSubscriptions, users } from '../db/schema.ts';

interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

let cachedVapid: VapidKeys | null = null;
let vapidInitPromise: Promise<VapidKeys> | null = null;

async function upsertSetting(key: string, value: string): Promise<void> {
  await db
    .insert(appSettings)
    .values({ key, value })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value, updatedAt: new Date() },
    });
}

export async function getVapidKeys(): Promise<VapidKeys> {
  if (cachedVapid) return cachedVapid;
  if (vapidInitPromise) return vapidInitPromise;

  vapidInitPromise = (async () => {
    const envPub = process.env['VAPID_PUBLIC_KEY']?.trim();
    const envPriv = process.env['VAPID_PRIVATE_KEY']?.trim();
    const subject =
      process.env['VAPID_SUBJECT']?.trim() || 'mailto:admin@workupdate.app';

    if (envPub && envPriv) {
      webpush.setVapidDetails(subject, envPub, envPriv);
      cachedVapid = { publicKey: envPub, privateKey: envPriv, subject };
      return cachedVapid;
    }

    const rows = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, 'vapid_public_key'))
      .limit(1);
    const privRows = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, 'vapid_private_key'))
      .limit(1);

    if (rows.length > 0 && privRows.length > 0 && rows[0].value && privRows[0].value) {
      webpush.setVapidDetails(subject, rows[0].value, privRows[0].value);
      cachedVapid = {
        publicKey: rows[0].value,
        privateKey: privRows[0].value,
        subject,
      };
      return cachedVapid;
    }

    const generated = webpush.generateVAPIDKeys();
    await upsertSetting('vapid_public_key', generated.publicKey);
    await upsertSetting('vapid_private_key', generated.privateKey);
    webpush.setVapidDetails(subject, generated.publicKey, generated.privateKey);
    cachedVapid = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject,
    };
    return cachedVapid;
  })();

  try {
    return await vapidInitPromise;
  } finally {
    vapidInitPromise = null;
  }
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  taskId?: number | null;
  reminderType?: string;
}

export type PushDispatchStatus = 'sent' | 'no_subscription' | 'failed' | 'disabled';

export async function sendWebPushToUser(
  userId: number,
  payload: PushPayload,
): Promise<{ status: PushDispatchStatus; delivered: number; attempted: number }> {
  try {
    const userRows = await db
      .select({ pushEnabled: users.pushEnabled })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (userRows.length === 0 || !userRows[0].pushEnabled) {
      return { status: 'disabled', delivered: 0, attempted: 0 };
    }

    const subs = await db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId));

    if (subs.length === 0) {
      return { status: 'no_subscription', delivered: 0, attempted: 0 };
    }

    await getVapidKeys();

    const jsonPayload = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url || '/',
      tag: payload.tag || `workupdate-${payload.taskId || 'general'}`,
      taskId: payload.taskId ?? null,
      reminderType: payload.reminderType || 'reminder',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      timestamp: Date.now(),
    });

    let delivered = 0;
    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          jsonPayload,
          { TTL: 60 * 60 * 24 },
        );
        delivered += 1;
        await db
          .update(pushSubscriptions)
          .set({ lastUsedAt: new Date() })
          .where(eq(pushSubscriptions.id, sub.id));
      } catch (err: unknown) {
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          await db
            .delete(pushSubscriptions)
            .where(eq(pushSubscriptions.id, sub.id));
        } else {
          console.error('Web Push send error for subscription', sub.id, err);
        }
      }
    }

    return {
      status: delivered > 0 ? 'sent' : 'failed',
      delivered,
      attempted: subs.length,
    };
  } catch (error) {
    console.error('Web Push dispatch failed:', error);
    return { status: 'failed', delivered: 0, attempted: 0 };
  }
}

export async function createNotificationAndPush(params: {
  workspaceId: number;
  userId: number;
  taskId: number | null;
  reminderType: string;
  title: string;
  body: string;
  tag?: string;
}): Promise<PushDispatchStatus> {
  const pushResult = await sendWebPushToUser(params.userId, {
    title: params.title,
    body: params.body,
    taskId: params.taskId,
    reminderType: params.reminderType,
    tag: params.tag,
    url: params.taskId ? `/?task=${params.taskId}` : '/?view=notifications',
  });

  await db.insert(notifications).values({
    workspaceId: params.workspaceId,
    userId: params.userId,
    taskId: params.taskId,
    reminderType: params.reminderType,
    title: params.title,
    body: params.body,
    isRead: false,
    pushSent: pushResult.delivered > 0,
  });

  return pushResult.status;
}
