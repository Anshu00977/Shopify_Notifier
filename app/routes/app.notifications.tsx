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
    DataTable,
    Badge,
    Filters,
    ChoiceList,
    EmptyState,
    Pagination,
    Select,
    Divider,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

// ─── Constants ────────────────────────────────────────────────────────────────

const PAGE_SIZE = 25;

const CHANNEL_OPTIONS = [
    { label: "All channels", value: "" },
    { label: "Email", value: "email" },
    { label: "SMS", value: "sms" },
    // { label: "WhatsApp", value: "whatsapp" }, // WhatsApp disabled
];

const STATUS_OPTIONS = [
    { label: "All statuses", value: "" },
    { label: "Sent", value: "sent" },
    { label: "Failed", value: "failed" },
    { label: "Bounced", value: "bounced" },
    { label: "Skipped", value: "skipped" },
];

// ─── Types ────────────────────────────────────────────────────────────────────

type LogRow = {
    id: string;
    email: string;
    product: string;
    variant: string | null;
    channel: string;
    status: string;
    error: string | null;
    sentAt: string;
};

type LoaderData = {
    logs: LogRow[];
    total: number;
    page: number;
    channel: string;
    status: string;
};

// ─── Loader ───────────────────────────────────────────────────────────────────

export async function loader({ request }: LoaderFunctionArgs) {
    const { session } = await authenticate.admin(request);
    const shopDomain = session.shop;

    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1"));
    const channel = url.searchParams.get("channel") ?? "";
    const status = url.searchParams.get("status") ?? "";

    const where = {
        shopDomain,
        ...(channel ? { channel } : {}),
        ...(status ? { status } : {}),
    };

    const [logs, total] = await Promise.all([
        prisma.notificationLog.findMany({
            where,
            orderBy: { sentAt: "desc" },
            skip: (page - 1) * PAGE_SIZE,
            take: PAGE_SIZE,
            include: {
                subscriber: { select: { email: true } },
                variantWatch: {
                    select: { productTitle: true, variantTitle: true },
                },
            },
        }),
        prisma.notificationLog.count({ where }),
    ]);

    return json<LoaderData>({
        total,
        page,
        channel,
        status,
        logs: logs.map((l) => ({
            id: l.id,
            email: l.subscriber.email,
            product: l.variantWatch.productTitle,
            variant: l.variantWatch.variantTitle,
            channel: l.channel,
            status: l.status,
            error: l.errorMessage,
            sentAt: new Date(l.sentAt).toLocaleString(),
        })),
    });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_TONE: Record<
    string,
    "success" | "critical" | "warning" | "info"
> = {
    sent: "success",
    failed: "critical",
    bounced: "warning",
    skipped: "info",
};

const CHANNEL_TONE: Record<string, "success" | "info" | "attention"> = {
    email: "info",
    sms: "success",
    // whatsapp: "attention", // WhatsApp disabled
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function Notifications() {
    const { logs, total, page, channel, status } =
        useLoaderData<typeof loader>();
    const [searchParams, setSearchParams] = useSearchParams();

    const totalPages = Math.ceil(total / PAGE_SIZE);

    function setParam(key: string, value: string) {
        const next = new URLSearchParams(searchParams);
        if (value) {
            next.set(key, value);
        } else {
            next.delete(key);
        }
        next.set("page", "1");
        setSearchParams(next);
    }

    function handlePageChange(direction: "next" | "prev") {
        const next = new URLSearchParams(searchParams);
        next.set("page", String(direction === "next" ? page + 1 : page - 1));
        setSearchParams(next);
    }

    const tableRows = logs.map((l) => [
        l.email,
        l.product,
        l.variant ?? "—",
        <Badge tone={CHANNEL_TONE[l.channel] ?? "info"}>{l.channel}</Badge>,
        <Badge tone={STATUS_TONE[l.status] ?? "info"}>{l.status}</Badge>,
        l.error ? (
            <Text as="span" variant="bodySm" tone="critical">
                {l.error}
            </Text>
        ) : (
            "—"
        ),
        l.sentAt,
    ]);

    const filterControl = (
        <Filters
            queryValue=""
            filters={[
                {
                    key: "channel",
                    label: "Channel",
                    filter: (
                        <ChoiceList
                            title="Channel"
                            titleHidden
                            choices={CHANNEL_OPTIONS.filter((o) => o.value).map((o) => ({
                                label: o.label,
                                value: o.value,
                            }))}
                            selected={channel ? [channel] : []}
                            onChange={([v]) => setParam("channel", v ?? "")}
                        />
                    ),
                    shortcut: true,
                },
                {
                    key: "status",
                    label: "Status",
                    filter: (
                        <ChoiceList
                            title="Status"
                            titleHidden
                            choices={STATUS_OPTIONS.filter((o) => o.value).map((o) => ({
                                label: o.label,
                                value: o.value,
                            }))}
                            selected={status ? [status] : []}
                            onChange={([v]) => setParam("status", v ?? "")}
                        />
                    ),
                    shortcut: true,
                },
            ]}
            appliedFilters={[
                ...(channel
                    ? [
                        {
                            key: "channel",
                            label: `Channel: ${channel}`,
                            onRemove: () => setParam("channel", ""),
                        },
                    ]
                    : []),
                ...(status
                    ? [
                        {
                            key: "status",
                            label: `Status: ${status}`,
                            onRemove: () => setParam("status", ""),
                        },
                    ]
                    : []),
            ]}
            onQueryChange={() => { }}
            onQueryClear={() => { }}
            onClearAll={() => {
                setParam("channel", "");
                setParam("status", "");
            }}
        />
    );

    return (
        <Page
            title="Notification log"
            subtitle={`${total.toLocaleString()} total entries`}
            backAction={{ content: "Dashboard", url: "/app" }}
        >
            <Layout>
                <Layout.Section>
                    <Card padding="0">
                        <Box padding="400">{filterControl}</Box>
                        <Divider />
                        {logs.length === 0 ? (
                            <Box padding="800">
                                <EmptyState
                                    heading="No notifications match your filters"
                                    image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
                                >
                                    <Text as="p" variant="bodyMd">
                                        Try adjusting or clearing the filters above.
                                    </Text>
                                </EmptyState>
                            </Box>
                        ) : (
                            <DataTable
                                columnContentTypes={[
                                    "text",
                                    "text",
                                    "text",
                                    "text",
                                    "text",
                                    "text",
                                    "text",
                                ]}
                                headings={[
                                    "Email",
                                    "Product",
                                    "Variant",
                                    "Channel",
                                    "Status",
                                    "Error",
                                    "Sent at",
                                ]}
                                rows={tableRows}
                            />
                        )}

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
        </Page>
    );
}