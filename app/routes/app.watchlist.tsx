import { useEffect, useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useFetcher, useLoaderData } from "@remix-run/react";
import {
    Page,
    Layout,
    Text,
    Card,
    Button,
    BlockStack,
    Box,
    List,
    Link,
    InlineStack,
    Badge,
    Thumbnail,
    ResourceList,
    ResourceItem,
    EmptyState,
    Modal,
    TextContainer,
    Divider,
    Banner,
    Tooltip,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

// ─── Types ────────────────────────────────────────────────────────────────────

type WatchItem = {
    id: string;
    productId: string;
    variantId: string;
    productTitle: string;
    variantTitle: string | null;
    productHandle: string;
    imageUrl: string | null;
    isInStock: boolean;
    lastChecked: string | null;
    restockedAt: string | null;
    createdAt: string;
    subscriberCount: number;
    pendingCount: number;
};

type LoaderData = {
    watches: WatchItem[];
    totalOutOfStock: number;
    totalInStock: number;
};

// ─── Loader ───────────────────────────────────────────────────────────────────

export async function loader({ request }: LoaderFunctionArgs) {
    const { session } = await authenticate.admin(request);
    const shopDomain = session.shop;

    const watches = await prisma.productVariantWatch.findMany({
        where: { shopDomain },
        orderBy: [{ isInStock: "asc" }, { createdAt: "desc" }],
        include: {
            _count: { select: { subscribers: true } },
            subscribers: {
                where: { isActive: true, notifiedAt: null },
                select: { id: true },
            },
        },
    });

    const totalOutOfStock = watches.filter((w) => !w.isInStock).length;
    const totalInStock = watches.filter((w) => w.isInStock).length;

    return json<LoaderData>({
        totalOutOfStock,
        totalInStock,
        watches: watches.map((w) => ({
            id: w.id,
            productId: w.productId,
            variantId: w.variantId,
            productTitle: w.productTitle,
            variantTitle: w.variantTitle,
            productHandle: w.productHandle,
            imageUrl: w.imageUrl,
            isInStock: w.isInStock,
            lastChecked: w.lastChecked
                ? new Date(w.lastChecked).toLocaleString()
                : null,
            restockedAt: w.restockedAt
                ? new Date(w.restockedAt).toLocaleString()
                : null,
            createdAt: new Date(w.createdAt).toLocaleDateString(),
            subscriberCount: w._count.subscribers,
            pendingCount: w.subscribers.length,
        })),
    });
}

// ─── Action ───────────────────────────────────────────────────────────────────

export async function action({ request }: ActionFunctionArgs) {
    const { session, admin } = await authenticate.admin(request);
    const shopDomain = session.shop;
    const formData = await request.formData();
    const intent = formData.get("intent") as string;
    const watchId = formData.get("watchId") as string;

    const watch = await prisma.productVariantWatch.findFirst({
        where: { id: watchId, shopDomain },
    });

    if (!watch) {
        return json({ ok: false, message: "Watch not found." }, { status: 404 });
    }

    // ── Manually mark as restocked & trigger notifications ──
    if (intent === "mark_restocked") {
        await prisma.productVariantWatch.update({
            where: { id: watchId },
            data: { isInStock: true, restockedAt: new Date() },
        });

        // Get all pending subscribers for this variant
        const pending = await prisma.subscriberVariantWatch.findMany({
            where: { variantWatchId: watchId, isActive: true, notifiedAt: null },
            include: { subscriber: true },
        });

        // Create notification log entries and mark watches as notified
        // (Email/SMS sending would be triggered here via your email provider)
        const now = new Date();
        await prisma.$transaction([
            ...pending.map((svw) =>
                prisma.notificationLog.create({
                    data: {
                        shopDomain,
                        subscriberId: svw.subscriberId,
                        variantWatchId: watchId,
                        channel: svw.subscriber.phone && svw.subscriber.smsConsent
                            ? "sms"
                            : "email",
                        status: "sent",
                        sentAt: now,
                    },
                })
            ),
            prisma.subscriberVariantWatch.updateMany({
                where: { variantWatchId: watchId, isActive: true, notifiedAt: null },
                data: { isActive: false, notifiedAt: now },
            }),
        ]);

        return json({
            ok: true,
            message: `Marked restocked. ${pending.length} notification(s) queued.`,
        });
    }

    // ── Delete watch + all associated data ──
    if (intent === "delete") {
        await prisma.productVariantWatch.delete({ where: { id: watchId } });
        return json({ ok: true, message: "Variant watch removed." });
    }

    return json({ ok: false, message: "Unknown intent." });
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function Watchlist() {
    const { watches, totalOutOfStock, totalInStock } =
        useLoaderData<typeof loader>();
    const fetcher = useFetcher<typeof action>();

    const [deleteTarget, setDeleteTarget] = useState<WatchItem | null>(null);
    const isSubmitting = fetcher.state !== "idle";

    useEffect(() => {
        if (fetcher.data?.message) {
            shopify.toast.show(fetcher.data.message, { isError: !fetcher.data.ok });
            setDeleteTarget(null);
        }
    }, [fetcher.data]);

    function submitIntent(intent: string, watchId: string) {
        const form = new FormData();
        form.append("intent", intent);
        form.append("watchId", watchId);
        fetcher.submit(form, { method: "post" });
    }

    return (
        <Page
            title="Watched Variants"
            subtitle={`${totalOutOfStock} out of stock · ${totalInStock} back in stock`}
            backAction={{ content: "Dashboard", url: "/app" }}
        >
            <Layout>
                {totalOutOfStock > 0 && (
                    <Layout.Section>
                        <Banner
                            title={`${totalOutOfStock} variant${totalOutOfStock !== 1 ? "s" : ""} out of stock`}
                            tone="warning"
                        >
                            <Text as="p" variant="bodyMd">
                                Subscribers are waiting for these variants to come back. Use
                                "Check Restock Now" on the dashboard to sync with Shopify
                                inventory automatically.
                            </Text>
                        </Banner>
                    </Layout.Section>
                )}

                <Layout.Section>
                    <Card padding="0">
                        <ResourceList
                            resourceName={{ singular: "variant", plural: "variants" }}
                            items={watches}
                            emptyState={
                                <EmptyState
                                    heading="No variants being watched"
                                    image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
                                >
                                    <Text as="p" variant="bodyMd">
                                        Variants will appear here once customers subscribe via the
                                        storefront widget.
                                    </Text>
                                </EmptyState>
                            }
                            renderItem={(watch: WatchItem) => {
                                const {
                                    id,
                                    productTitle,
                                    variantTitle,
                                    productHandle,
                                    imageUrl,
                                    isInStock,
                                    lastChecked,
                                    restockedAt,
                                    createdAt,
                                    subscriberCount,
                                    pendingCount,
                                } = watch;

                                return (
                                    <ResourceItem
                                        id={id}
                                        media={
                                            <Thumbnail
                                                source={
                                                    imageUrl ??
                                                    "https://cdn.shopify.com/s/files/1/0533/2089/files/placeholder-images-product-1_small.png"
                                                }
                                                alt={productTitle}
                                                size="medium"
                                            />
                                        }
                                        accessibilityLabel={`${productTitle} ${variantTitle ?? ""}`}
                                        shortcutActions={[
                                            ...(!isInStock
                                                ? [
                                                    {
                                                        content: "Mark restocked",
                                                        onAction: () =>
                                                            submitIntent("mark_restocked", id),
                                                    },
                                                ]
                                                : []),
                                            {
                                                content: "Remove",
                                                destructive: true,
                                                onAction: () => setDeleteTarget(watch),
                                            },
                                        ]}
                                    >
                                        <BlockStack gap="100">
                                            <InlineStack gap="200" blockAlign="center">
                                                <Text as="span" variant="bodyMd" fontWeight="semibold">
                                                    {productTitle}
                                                </Text>
                                                {variantTitle && (
                                                    <Text as="span" variant="bodyMd" tone="subdued">
                                                        — {variantTitle}
                                                    </Text>
                                                )}
                                                <Badge tone={isInStock ? "success" : "critical"}>
                                                    {isInStock ? "In stock" : "Out of stock"}
                                                </Badge>
                                            </InlineStack>

                                            <InlineStack gap="400">
                                                <Tooltip content="Total opt-ins for this variant">
                                                    <Text as="span" variant="bodySm" tone="subdued">
                                                        {subscriberCount} subscriber
                                                        {subscriberCount !== 1 ? "s" : ""}
                                                    </Text>
                                                </Tooltip>
                                                {pendingCount > 0 && (
                                                    <Tooltip content="Waiting to be notified on restock">
                                                        <Badge tone="warning">
                                                            {pendingCount} pending
                                                        </Badge>
                                                    </Tooltip>
                                                )}
                                                {lastChecked && (
                                                    <Text as="span" variant="bodySm" tone="subdued">
                                                        Checked {lastChecked}
                                                    </Text>
                                                )}
                                                {restockedAt && (
                                                    <Text as="span" variant="bodySm" tone="subdued">
                                                        Restocked {restockedAt}
                                                    </Text>
                                                )}
                                                <Text as="span" variant="bodySm" tone="subdued">
                                                    Added {createdAt}
                                                </Text>
                                            </InlineStack>
                                        </BlockStack>
                                    </ResourceItem>
                                );
                            }}
                        />
                    </Card>
                </Layout.Section>
            </Layout>

            {/* ── Delete confirmation modal ── */}
            <Modal
                open={!!deleteTarget}
                onClose={() => setDeleteTarget(null)}
                title="Remove variant watch?"
                primaryAction={{
                    content: "Remove",
                    destructive: true,
                    loading: isSubmitting,
                    onAction: () =>
                        deleteTarget && submitIntent("delete", deleteTarget.id),
                }}
                secondaryActions={[
                    { content: "Cancel", onAction: () => setDeleteTarget(null) },
                ]}
            >
                <Modal.Section>
                    <TextContainer>
                        <Text as="p" variant="bodyMd">
                            This will remove the watch for{" "}
                            <strong>
                                {deleteTarget?.productTitle}{" "}
                                {deleteTarget?.variantTitle
                                    ? `— ${deleteTarget.variantTitle}`
                                    : ""}
                            </strong>{" "}
                            and cancel all {deleteTarget?.pendingCount ?? 0} pending
                            notification(s). Subscribers already notified are unaffected.
                        </Text>
                    </TextContainer>
                </Modal.Section>
            </Modal>
        </Page>
    );
}