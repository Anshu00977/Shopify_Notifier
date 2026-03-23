import { useEffect, useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useFetcher, useLoaderData, useSearchParams } from "@remix-run/react";
import {
    Page,
    Layout,
    Text,
    Card,
    Button,
    BlockStack,
    Box,
    InlineStack,
    ResourceList,
    ResourceItem,
    Avatar,
    Badge,
    Filters,
    EmptyState,
    Modal,
    TextContainer,
    Pagination,
    Divider,
    Tooltip,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

// ─── Constants ────────────────────────────────────────────────────────────────

const PAGE_SIZE = 20;

// ─── Types ────────────────────────────────────────────────────────────────────

type SubscriberItem = {
    id: string;
    email: string;
    phone: string | null;
    gdprConsent: boolean;
    smsConsent: boolean;
    isUnsubscribed: boolean;
    source: string | null;
    createdAt: string;
    watchCount: number;
    notifiedCount: number;
};

type LoaderData = {
    subscribers: SubscriberItem[];
    total: number;
    page: number;
    query: string;
};

// ─── Loader ───────────────────────────────────────────────────────────────────

export async function loader({ request }: LoaderFunctionArgs) {
    const { session } = await authenticate.admin(request);
    const shopDomain = session.shop;

    const url = new URL(request.url);
    const query = url.searchParams.get("q") ?? "";
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1"));
    const skip = (page - 1) * PAGE_SIZE;

    const where = {
        shopDomain,
        ...(query
            ? { email: { contains: query } }
            : {}),
    };

    const [subscribers, total] = await Promise.all([
        prisma.subscriber.findMany({
            where,
            orderBy: { createdAt: "desc" },
            skip,
            take: PAGE_SIZE,
            include: {
                _count: { select: { watches: true } },
                notifications: { select: { id: true }, where: { status: "sent" } },
            },
        }),
        prisma.subscriber.count({ where }),
    ]);

    return json<LoaderData>({
        total,
        page,
        query,
        subscribers: subscribers.map((s) => ({
            id: s.id,
            email: s.email,
            phone: s.phone,
            gdprConsent: s.gdprConsent,
            smsConsent: s.smsConsent,
            isUnsubscribed: s.isUnsubscribed,
            source: s.source,
            createdAt: new Date(s.createdAt).toLocaleDateString(),
            watchCount: s._count.watches,
            notifiedCount: s.notifications.length,
        })),
    });
}

// ─── Action ───────────────────────────────────────────────────────────────────

export async function action({ request }: ActionFunctionArgs) {
    const { session } = await authenticate.admin(request);
    const shopDomain = session.shop;
    const formData = await request.formData();
    const intent = formData.get("intent") as string;
    const subscriberId = formData.get("subscriberId") as string;

    // Verify the subscriber belongs to this shop before mutating
    const subscriber = await prisma.subscriber.findFirst({
        where: { id: subscriberId, shopDomain },
    });

    if (!subscriber) {
        return json({ ok: false, message: "Subscriber not found." }, { status: 404 });
    }

    if (intent === "delete") {
        await prisma.subscriber.delete({ where: { id: subscriberId } });
        return json({ ok: true, message: "Subscriber deleted." });
    }

    if (intent === "unsubscribe") {
        await prisma.subscriber.update({
            where: { id: subscriberId },
            data: { isUnsubscribed: true, unsubscribedAt: new Date() },
        });
        return json({ ok: true, message: "Subscriber marked as unsubscribed." });
    }

    if (intent === "resubscribe") {
        await prisma.subscriber.update({
            where: { id: subscriberId },
            data: { isUnsubscribed: false, unsubscribedAt: null },
        });
        return json({ ok: true, message: "Subscriber resubscribed." });
    }

    return json({ ok: false, message: "Unknown intent." });
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function Subscribers() {
    const { subscribers, total, page, query } = useLoaderData<typeof loader>();
    const fetcher = useFetcher<typeof action>();
    const [searchParams, setSearchParams] = useSearchParams();

    const [deleteTarget, setDeleteTarget] = useState<SubscriberItem | null>(null);
    const [queryValue, setQueryValue] = useState(query);

    const totalPages = Math.ceil(total / PAGE_SIZE);
    const isSubmitting = fetcher.state !== "idle";

    // Toast feedback
    useEffect(() => {
        if (fetcher.data?.message) {
            shopify.toast.show(fetcher.data.message, { isError: !fetcher.data.ok });
            setDeleteTarget(null);
        }
    }, [fetcher.data]);

    function handleSearch(value: string) {
        setQueryValue(value);
        const next = new URLSearchParams(searchParams);
        next.set("q", value);
        next.set("page", "1");
        setSearchParams(next);
    }

    function handleClearSearch() {
        setQueryValue("");
        const next = new URLSearchParams(searchParams);
        next.delete("q");
        next.set("page", "1");
        setSearchParams(next);
    }

    function handlePageChange(direction: "next" | "prev") {
        const next = new URLSearchParams(searchParams);
        next.set("page", String(direction === "next" ? page + 1 : page - 1));
        setSearchParams(next);
    }

    function submitIntent(intent: string, subscriberId: string) {
        const form = new FormData();
        form.append("intent", intent);
        form.append("subscriberId", subscriberId);
        fetcher.submit(form, { method: "post" });
    }

    const filterControl = (
        <Filters
            queryValue={queryValue}
            queryPlaceholder="Search by email"
            filters={[]}
            onQueryChange={handleSearch}
            onQueryClear={handleClearSearch}
            onClearAll={handleClearSearch}
        />
    );

    return (
        <Page
            title="Subscribers"
            subtitle={`${total.toLocaleString()} total`}
            backAction={{ content: "Dashboard", url: "/app" }}
        >
            <Layout>
                <Layout.Section>
                    <Card padding="0">
                        <ResourceList
                            resourceName={{ singular: "subscriber", plural: "subscribers" }}
                            items={subscribers}
                            filterControl={filterControl}
                            emptyState={
                                <EmptyState
                                    heading="No subscribers yet"
                                    image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
                                >
                                    <Text as="p" variant="bodyMd">
                                        Subscribers will appear here once customers opt in via the
                                        "Notify Me" widget on your storefront.
                                    </Text>
                                </EmptyState>
                            }
                            renderItem={(subscriber: SubscriberItem) => {
                                const {
                                    id,
                                    email,
                                    phone,
                                    gdprConsent,
                                    smsConsent,
                                    isUnsubscribed,
                                    source,
                                    createdAt,
                                    watchCount,
                                    notifiedCount,
                                } = subscriber;

                                return (
                                    <ResourceItem
                                        id={id}
                                        media={
                                            <Avatar
                                                customer
                                                size="md"
                                                name={email}
                                                initials={email.slice(0, 2).toUpperCase()}
                                            />
                                        }
                                        accessibilityLabel={`Subscriber ${email}`}
                                        shortcutActions={[
                                            isUnsubscribed
                                                ? {
                                                    content: "Resubscribe",
                                                    onAction: () => submitIntent("resubscribe", id),
                                                }
                                                : {
                                                    content: "Unsubscribe",
                                                    onAction: () => submitIntent("unsubscribe", id),
                                                },
                                            {
                                                content: "Delete",
                                                destructive: true,
                                                onAction: () => setDeleteTarget(subscriber),
                                            },
                                        ]}
                                    >
                                        <BlockStack gap="100">
                                            <InlineStack gap="200" align="start" blockAlign="center">
                                                <Text as="span" variant="bodyMd" fontWeight="semibold">
                                                    {email}
                                                </Text>
                                                {isUnsubscribed && (
                                                    <Badge tone="critical">Unsubscribed</Badge>
                                                )}
                                                {gdprConsent && (
                                                    <Tooltip content="GDPR consent given">
                                                        <Badge tone="success">GDPR</Badge>
                                                    </Tooltip>
                                                )}
                                                {phone && smsConsent && (
                                                    <Tooltip content="SMS/WhatsApp opted in">
                                                        <Badge tone="info">SMS</Badge>
                                                    </Tooltip>
                                                )}
                                            </InlineStack>

                                            <InlineStack gap="400">
                                                {phone && (
                                                    <Text as="span" variant="bodySm" tone="subdued">
                                                        {phone}
                                                    </Text>
                                                )}
                                                <Text as="span" variant="bodySm" tone="subdued">
                                                    {watchCount} watch{watchCount !== 1 ? "es" : ""}
                                                </Text>
                                                <Text as="span" variant="bodySm" tone="subdued">
                                                    {notifiedCount} notification
                                                    {notifiedCount !== 1 ? "s" : ""} sent
                                                </Text>
                                                <Text as="span" variant="bodySm" tone="subdued">
                                                    Joined {createdAt}
                                                </Text>
                                                {source && (
                                                    <Text as="span" variant="bodySm" tone="subdued">
                                                        via {source}
                                                    </Text>
                                                )}
                                            </InlineStack>
                                        </BlockStack>
                                    </ResourceItem>
                                );
                            }}
                        />

                        {totalPages > 1 && (
                            <Box padding="400">
                                <InlineStack align="center">
                                    <Pagination
                                        hasPrevious={page > 1}
                                        hasNext={page < totalPages}
                                        onPrevious={() => handlePageChange("prev")}
                                        onNext={() => handlePageChange("next")}
                                        label={`Page ${page} of ${totalPages}`}
                                    />
                                </InlineStack>
                            </Box>
                        )}
                    </Card>
                </Layout.Section>
            </Layout>

            {/* ── Delete confirmation modal ── */}
            <Modal
                open={!!deleteTarget}
                onClose={() => setDeleteTarget(null)}
                title="Delete subscriber?"
                primaryAction={{
                    content: "Delete",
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
                            Are you sure you want to permanently delete{" "}
                            <strong>{deleteTarget?.email}</strong>? This will remove all their
                            variant watches and cannot be undone.
                        </Text>
                    </TextContainer>
                </Modal.Section>
            </Modal>
        </Page>
    );
}