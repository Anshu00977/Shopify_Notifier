import { authenticate } from "../shopify.server";
import type { ActionFunctionArgs } from "@remix-run/node";
import prisma from "../db.server";
import { sendRestockEmail } from "../email.server";

export async function action({ request }: ActionFunctionArgs) {
    const { topic, shop, payload, admin } = await authenticate.webhook(request);

    console.log(`[Webhook] Received ${topic} for ${shop}`);

    if (topic !== "INVENTORY_LEVELS_UPDATE") {
        return new Response("Unhandled topic", { status: 200 });
    }

    const data = payload as {
        inventory_item_id: number;
        location_id: number;
        available: number;
        updated_at: string;
    };

    console.log(`[Webhook] Inventory update:`, data);

    if (data.available <= 0) {
        console.log(`[Webhook] Still out of stock — skipping`);
        return new Response("Out of stock", { status: 200 });
    }

    const inventoryItemGid = `gid://shopify/InventoryItem/${data.inventory_item_id}`;

    const variantResponse = await admin.graphql(`
    {
      inventoryItem(id: "${inventoryItemGid}") {
        variant {
          id
          title
          product {
            id
            title
            handle
          }
        }
      }
    }
  `);

    const variantData = await variantResponse.json();
    const variant = variantData.data?.inventoryItem?.variant;

    if (!variant) {
        console.log(`[Webhook] Could not find variant for inventory item ${data.inventory_item_id}`);
        return new Response("Variant not found", { status: 200 });
    }

    console.log(`[Webhook] Variant found: ${variant.id} — ${variant.title}`);

    const shopDomain = shop;
    const variantId = variant.id;

    const watch = await prisma.productVariantWatch.findUnique({
        where: { shopDomain_variantId: { shopDomain, variantId } },
        include: {
            subscribers: {
                where: { isActive: true, notifiedAt: null },
                include: { subscriber: true },
            },
        },
    });

    if (!watch) {
        console.log(`[Webhook] No watch found for variant ${variantId}`);
        return new Response("No watch", { status: 200 });
    }

    if (watch.subscribers.length === 0) {
        console.log(`[Webhook] No pending subscribers for ${variantId}`);
        return new Response("No subscribers", { status: 200 });
    }

    console.log(`[Webhook] Found ${watch.subscribers.length} subscribers to notify`);

    const now = new Date();

    // Mark variant as back in stock
    await prisma.productVariantWatch.update({
        where: { id: watch.id },
        data: {
            isInStock: true,
            restockedAt: now,
            lastChecked: now,
        },
    });

    // Mark all subscribers as notified IMMEDIATELY
    // This prevents duplicate emails if webhook fires twice
    await prisma.subscriberVariantWatch.updateMany({
        where: {
            variantWatchId: watch.id,
            isActive: true,
            notifiedAt: null,
        },
        data: {
            isActive: false,
            notifiedAt: now,
        },
    });

    // Double-check — re-fetch to confirm we got the lock
    const stillPending = await prisma.subscriberVariantWatch.findMany({
        where: {
            variantWatchId: watch.id,
            notifiedAt: now,
        },
        include: { subscriber: true },
    });

    if (stillPending.length === 0) {
        console.log(`[Webhook] Already processed — skipping duplicate`);
        return new Response("Already processed", { status: 200 });
    }

    // Send emails only to the subscribers we just locked
    for (const svw of stillPending) {
        const channel =
            svw.subscriber.phone && svw.subscriber.smsConsent ? "sms" : "email";

        try {
            if (channel === "email") {
                await sendRestockEmail({
                    to: svw.subscriber.email,
                    productTitle: watch.productTitle,
                    variantTitle: watch.variantTitle,
                    productHandle: watch.productHandle,
                    variantId: watch.variantId,
                    imageUrl: watch.imageUrl,
                    shopDomain,
                    unsubscribeToken: svw.subscriber.unsubscribeToken,
                });
                console.log(`[Webhook] Email sent to ${svw.subscriber.email}`);
            }

            await prisma.notificationLog.create({
                data: {
                    shopDomain,
                    subscriberId: svw.subscriber.id,
                    variantWatchId: watch.id,
                    channel,
                    status: "sent",
                    sentAt: now,
                },
            });
        } catch (error) {
            console.error(`[Webhook] Failed to notify ${svw.subscriber.email}:`, error);
            await prisma.notificationLog.create({
                data: {
                    shopDomain,
                    subscriberId: svw.subscriber.id,
                    variantWatchId: watch.id,
                    channel,
                    status: "failed",
                    sentAt: now,
                    errorMessage: String(error),
                },
            });
        }
    }

    console.log(`[Webhook] Done — notified ${stillPending.length} subscribers`);
    return new Response("OK", { status: 200 });
}