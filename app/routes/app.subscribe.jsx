// import type { ActionFunctionArgs } from "@remix-run/node";
// import { json } from "@remix-run/node";
// import { prisma } from "~/db.server";

// // ─── CORS headers (required for storefront extension fetch calls) ─────────────

// const CORS_HEADERS = {
//     "Access-Control-Allow-Origin": "*",
//     "Access-Control-Allow-Methods": "POST, OPTIONS",
//     "Access-Control-Allow-Headers": "Content-Type",
// };

// // ─── OPTIONS preflight ────────────────────────────────────────────────────────

// export async function loader() {
//     return new Response(null, { status: 204, headers: CORS_HEADERS });
// }

// // ─── Action — POST /api/subscribe ─────────────────────────────────────────────
// //
// // Expected JSON body:
// // {
// //   shop:         "my-store.myshopify.com",
// //   email:        "customer@example.com",
// //   phone?:       "+447700900123",
// //   gdprConsent:  true,
// //   smsConsent?:  false,
// //   productId:    "gid://shopify/Product/123",
// //   variantId:    "gid://shopify/ProductVariant/456",
// //   productTitle: "Blue T-Shirt",
// //   variantTitle: "Large / Blue",
// //   productHandle:"blue-t-shirt",
// //   imageUrl?:    "https://cdn.shopify.com/...",
// //   source?:      "storefront_extension"
// // }

// export async function action({ request }: ActionFunctionArgs) {
//     // OPTIONS preflight
//     if (request.method === "OPTIONS") {
//         return new Response(null, { status: 204, headers: CORS_HEADERS });
//     }

//     if (request.method !== "POST") {
//         return json(
//             { ok: false, error: "Method not allowed." },
//             { status: 405, headers: CORS_HEADERS }
//         );
//     }

//     let body: Record<string, unknown>;
//     try {
//         body = await request.json();
//     } catch {
//         return json(
//             { ok: false, error: "Invalid JSON body." },
//             { status: 400, headers: CORS_HEADERS }
//         );
//     }

//     // ── Validate required fields ──
//     const {
//         shop,
//         email,
//         phone,
//         gdprConsent,
//         smsConsent,
//         productId,
//         variantId,
//         productTitle,
//         variantTitle,
//         productHandle,
//         imageUrl,
//         source,
//     } = body as Record<string, string | boolean | undefined>;

//     if (!shop || typeof shop !== "string") {
//         return json(
//             { ok: false, error: "shop is required." },
//             { status: 400, headers: CORS_HEADERS }
//         );
//     }
//     if (!email || typeof email !== "string" || !email.includes("@")) {
//         return json(
//             { ok: false, error: "A valid email is required." },
//             { status: 400, headers: CORS_HEADERS }
//         );
//     }
//     if (!gdprConsent) {
//         return json(
//             { ok: false, error: "GDPR consent is required." },
//             { status: 400, headers: CORS_HEADERS }
//         );
//     }
//     if (!variantId || !productId || !productTitle || !productHandle) {
//         return json(
//             { ok: false, error: "Product / variant info is required." },
//             { status: 400, headers: CORS_HEADERS }
//         );
//     }

//     // ── Verify this shop has an active Store record ──
//     const store = await prisma.store.findUnique({
//         where: { shopDomain: shop as string },
//     });

//     if (!store || !store.isActive) {
//         return json(
//             { ok: false, error: "Store not found or inactive." },
//             { status: 404, headers: CORS_HEADERS }
//         );
//     }

//     const shopDomain = shop as string;

//     // ── Upsert subscriber (idempotent — same email submits twice = no duplicate) ──
//     const subscriber = await prisma.subscriber.upsert({
//         where: { shopDomain_email: { shopDomain, email: email as string } },
//         update: {
//             // Re-consent on re-submission
//             gdprConsent: Boolean(gdprConsent),
//             smsConsent: Boolean(smsConsent),
//             consentedAt: new Date(),
//             isUnsubscribed: false,   // re-subscribes if they had previously opted out
//             unsubscribedAt: null,
//             ...(phone ? { phone: phone as string } : {}),
//         },
//         create: {
//             shopDomain,
//             email: email as string,
//             phone: phone ? (phone as string) : null,
//             gdprConsent: Boolean(gdprConsent),
//             smsConsent: Boolean(smsConsent),
//             consentedAt: new Date(),
//             source: source ? (source as string) : "storefront_extension",
//         },
//     });

//     // ── Upsert product variant watch ──
//     const variantWatch = await prisma.productVariantWatch.upsert({
//         where: { shopDomain_variantId: { shopDomain, variantId: variantId as string } },
//         update: {
//             // Keep cached data fresh
//             productTitle: productTitle as string,
//             variantTitle: variantTitle ? (variantTitle as string) : null,
//             productHandle: productHandle as string,
//             imageUrl: imageUrl ? (imageUrl as string) : null,
//         },
//         create: {
//             shopDomain,
//             productId: productId as string,
//             variantId: variantId as string,
//             productTitle: productTitle as string,
//             variantTitle: variantTitle ? (variantTitle as string) : null,
//             productHandle: productHandle as string,
//             imageUrl: imageUrl ? (imageUrl as string) : null,
//             isInStock: false,
//         },
//     });

//     // ── Create subscriber-variant watch (skip if already watching) ──
//     await prisma.subscriberVariantWatch.upsert({
//         where: {
//             subscriberId_variantWatchId: {
//                 subscriberId: subscriber.id,
//                 variantWatchId: variantWatch.id,
//             },
//         },
//         update: {
//             isActive: true,      // reactivate if previously notified
//             notifiedAt: null,
//         },
//         create: {
//             subscriberId: subscriber.id,
//             variantWatchId: variantWatch.id,
//         },
//     });

//     return json(
//         {
//             ok: true,
//             message: "You're on the list! We'll notify you when it's back.",
//         },
//         { headers: CORS_HEADERS }
//     );
// }