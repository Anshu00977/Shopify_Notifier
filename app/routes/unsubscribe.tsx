import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import prisma from "../db.server";

// ─── Loader ───────────────────────────────────────────────────────────────────

export async function loader({ request }: LoaderFunctionArgs) {
    const url = new URL(request.url);
    const token = url.searchParams.get("token");

    if (!token) {
        return json({ state: "invalid" as const });
    }

    const subscriber = await prisma.subscriber.findUnique({
        where: { unsubscribeToken: token },
    });

    if (!subscriber) {
        return json({ state: "invalid" as const });
    }

    if (subscriber.isUnsubscribed) {
        return json({ state: "already" as const });
    }

    // Mark as unsubscribed
    await prisma.subscriber.update({
        where: { unsubscribeToken: token },
        data: { isUnsubscribed: true, unsubscribedAt: new Date() },
    });

    return json({ state: "success" as const });
}

// ─── Component 

const MESSAGES = {
    success: {
        emoji: "✅",
        heading: "You've been unsubscribed",
        body: "You won't receive any more back-in-stock alerts from us. Sorry to see you go!",
    },
    already: {
        emoji: "ℹ️",
        heading: "Already unsubscribed",
        body: "You've already been removed from our notification list.",
    },
    invalid: {
        emoji: "⚠️",
        heading: "Invalid link",
        body: "This unsubscribe link is invalid or has expired. Please contact support if you need help.",
    },
};

export default function UnsubscribePage() {
    const { state } = useLoaderData<typeof loader>();
    const msg = MESSAGES[state];

    return (
        <html lang="en">
            <head>
                <meta charSet="utf-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1.0" />
                <title>Unsubscribe — StockPing</title>
            </head>
            <body style={{ margin: 0, padding: 0, background: "#f4f4f5", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}>
                <table width="100%" cellPadding="0" cellSpacing="0" style={{ background: "#f4f4f5", padding: "80px 20px" }}>
                    <tbody>
                        <tr>
                            <td align="center">
                                <table width="480" cellPadding="0" cellSpacing="0" style={{ background: "#ffffff", borderRadius: "16px", overflow: "hidden", maxWidth: "480px", width: "100%", boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
                                    <tbody>
                                        {/* Header */}
                                        <tr>
                                            <td style={{ background: "#111111", padding: "28px 40px", textAlign: "center" }}>
                                                <p style={{ margin: 0, color: "#ffffff", fontSize: "13px", letterSpacing: "2px", textTransform: "uppercase", fontWeight: 600 }}>StockPing</p>
                                            </td>
                                        </tr>
                                        {/* Body */}
                                        <tr>
                                            <td style={{ padding: "48px 40px", textAlign: "center" }}>
                                                <p style={{ fontSize: "48px", margin: "0 0 16px" }}>{msg.emoji}</p>
                                                <h1 style={{ margin: "0 0 16px", fontSize: "22px", fontWeight: 700, color: "#111" }}>{msg.heading}</h1>
                                                <p style={{ margin: "0 0 32px", fontSize: "15px", color: "#555", lineHeight: 1.7 }}>{msg.body}</p>
                                                <p style={{ margin: 0, fontSize: "13px", color: "#aaa" }}>Powered by StockPing</p>
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </body>
        </html>
    );
}