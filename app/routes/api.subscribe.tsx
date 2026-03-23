import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import prisma from "../db.server";

function corsResponse(body: BodyInit | null, init: ResponseInit = {}) {
    const headers = new Headers(init.headers);
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type, Accept");
    headers.set("Access-Control-Max-Age", "86400");
    return new Response(body, { ...init, headers });
}

export async function loader({ request }: LoaderFunctionArgs) {
    return corsResponse(null, { status: 204 });
}

export async function action({ request }: ActionFunctionArgs) {
    if (request.method === "OPTIONS") {
        return corsResponse(null, { status: 204 });
    }

    if (request.method !== "POST") {
        return corsResponse(JSON.stringify({ ok: false, error: "Method not allowed." }), {
            status: 405,
            headers: { "Content-Type": "application/json" },
        });
    }

    let body: Record<string, unknown>;
    try {
        const formData = await request.formData();
        body = JSON.parse(formData.get('data') as string);
    } catch {
        return corsResponse(JSON.stringify({ ok: false, error: "Invalid JSON body." }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
        });
    }

    const { shop, email, phone, gdprConsent, smsConsent, productId, variantId, productTitle, variantTitle, productHandle, imageUrl, source } = body as Record<string, string | boolean | undefined>;

    if (!shop || typeof shop !== "string") {
        return corsResponse(JSON.stringify({ ok: false, error: "shop is required." }), {
            status: 400, headers: { "Content-Type": "application/json" },
        });
    }
    if (!email || typeof email !== "string" || !email.includes("@")) {
        return corsResponse(JSON.stringify({ ok: false, error: "A valid email is required." }), {
            status: 400, headers: { "Content-Type": "application/json" },
        });
    }
    if (!gdprConsent) {
        return corsResponse(JSON.stringify({ ok: false, error: "GDPR consent is required." }), {
            status: 400, headers: { "Content-Type": "application/json" },
        });
    }
    if (!variantId || !productId || !productTitle || !productHandle) {
        return corsResponse(JSON.stringify({ ok: false, error: "Product info is required." }), {
            status: 400, headers: { "Content-Type": "application/json" },
        });
    }

    const store = await prisma.store.findUnique({
        where: { shopDomain: shop as string },
    });

    if (!store || !store.isActive) {
        return corsResponse(JSON.stringify({ ok: false, error: "Store not found." }), {
            status: 404, headers: { "Content-Type": "application/json" },
        });
    }

    const shopDomain = shop as string;

    const subscriber = await prisma.subscriber.upsert({
        where: { shopDomain_email: { shopDomain, email: email as string } },
        update: {
            gdprConsent: Boolean(gdprConsent),
            smsConsent: Boolean(smsConsent),
            consentedAt: new Date(),
            isUnsubscribed: false,
            unsubscribedAt: null,
            ...(phone ? { phone: phone as string } : {}),
        },
        create: {
            shopDomain,
            email: email as string,
            phone: phone ? (phone as string) : null,
            gdprConsent: Boolean(gdprConsent),
            smsConsent: Boolean(smsConsent),
            consentedAt: new Date(),
            source: source ? (source as string) : "storefront_extension",
        },
    });

    const variantWatch = await prisma.productVariantWatch.upsert({
        where: { shopDomain_variantId: { shopDomain, variantId: variantId as string } },
        update: {
            productTitle: productTitle as string,
            variantTitle: variantTitle ? (variantTitle as string) : null,
            productHandle: productHandle as string,
            imageUrl: imageUrl ? (imageUrl as string) : null,
        },
        create: {
            shopDomain,
            productId: productId as string,
            variantId: variantId as string,
            productTitle: productTitle as string,
            variantTitle: variantTitle ? (variantTitle as string) : null,
            productHandle: productHandle as string,
            imageUrl: imageUrl ? (imageUrl as string) : null,
            isInStock: false,
        },
    });

    await prisma.subscriberVariantWatch.upsert({
        where: {
            subscriberId_variantWatchId: {
                subscriberId: subscriber.id,
                variantWatchId: variantWatch.id,
            },
        },
        update: { isActive: true, notifiedAt: null },
        create: {
            subscriberId: subscriber.id,
            variantWatchId: variantWatch.id,
        },
    });

    return corsResponse(
        JSON.stringify({ ok: true, message: "You're on the list!" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
    );
}