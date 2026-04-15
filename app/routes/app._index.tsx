import { useEffect } from "react";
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
  InlineStack,
  DataTable,
  Badge,
  Divider,
  EmptyState,
  Banner,
  Link,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

// ─── Types ────────────────────────────────────────────────────────────────────

type NotificationRow = {
  id: string;
  email: string;
  product: string;
  variant: string | null;
  channel: string;
  status: string;
  sentAt: string;
};

type LoaderData = {
  totalSubscribers: number;
  activeWatches: number;
  pendingNotifications: number;
  notificationsSent30d: number;
  recentNotifications: NotificationRow[];
  storePlan: string;
};

// ─── Loader ───────────────────────────────────────────────────────────────────

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;

  await prisma.store.upsert({
    where: { shopDomain },
    update: {},
    create: { shopDomain },
  });

  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [
    totalSubscribers,
    activeWatches,
    pendingNotifications,
    notificationsSent30d,
    recentNotifications,
    store,
  ] = await Promise.all([
    prisma.subscriber.count({ where: { shopDomain, isUnsubscribed: false } }),
    prisma.subscriberVariantWatch.count({
      where: { variantWatch: { shopDomain }, isActive: true },
    }),
    prisma.subscriberVariantWatch.count({
      where: { variantWatch: { shopDomain }, isActive: true, notifiedAt: null },
    }),
    prisma.notificationLog.count({
      where: { shopDomain, sentAt: { gte: thirtyDaysAgo }, status: "sent" },
    }),
    prisma.notificationLog.findMany({
      where: { shopDomain },
      orderBy: { sentAt: "desc" },
      take: 10,
      include: {
        subscriber: { select: { email: true } },
        variantWatch: { select: { productTitle: true, variantTitle: true } },
      },
    }),
    prisma.store.findUniqueOrThrow({ where: { shopDomain } }),
  ]);

  return json<LoaderData>({
    totalSubscribers,
    activeWatches,
    pendingNotifications,
    notificationsSent30d,
    storePlan: store.plan,
    recentNotifications: recentNotifications.map((n) => ({
      id: n.id,
      email: n.subscriber.email,
      product: n.variantWatch.productTitle,
      variant: n.variantWatch.variantTitle,
      channel: n.channel,
      status: n.status,
      sentAt: new Date(n.sentAt).toLocaleString(),
    })),
  });
}

// ─── Action ───────────────────────────────────────────────────────────────────

export async function action({ request }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent") as string;

  if (intent === "check_restock") {
    return json({ ok: true, message: "Restock check triggered." });
  }

  return json({ ok: false, message: "Unknown intent." });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function statusBadge(status: string) {
  const map: Record<string, "success" | "critical" | "warning" | "info"> = {
    sent: "success",
    failed: "critical",
    bounced: "warning",
    skipped: "info",
  };
  return <Badge tone={map[status] ?? "info"}>{status}</Badge>;
}

function channelBadge(channel: string) {
  const map: Record<string, "success" | "info" | "attention"> = {
    email: "info",
    sms: "success",
    whatsapp: "attention",
  };
  return <Badge tone={map[channel] ?? "info"}>{channel}</Badge>;
}

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({
  label,
  value,
  sub,
  emoji,
  accent,
}: {
  label: string;
  value: number;
  sub?: string;
  emoji: string;
  accent: string;
}) {
  return (
    <div style={{ borderLeft: `4px solid ${accent}`, borderRadius: "4px", height: "100%" }}>
      <Card>
        <BlockStack gap="300">
          <InlineStack align="space-between" blockAlign="center">
            <Text as="p" variant="bodySm" tone="subdued">
              {label}
            </Text>
            <span style={{ fontSize: "20px" }}>{emoji}</span>
          </InlineStack>
          <Text as="p" variant="heading2xl" fontWeight="bold">
            {value.toLocaleString()}
          </Text>
          {sub && (
            <Text as="p" variant="bodySm" tone="subdued">
              {sub}
            </Text>
          )}
        </BlockStack>
      </Card>
    </div>
  );
}

// ─── Quick Link Item ──────────────────────────────────────────────────────────

function QuickLinkItem({ label, url }: { label: string; url: string }) {
  return (
    <Box paddingBlockStart="150" paddingBlockEnd="150">
      <Link url={url} removeUnderline>
        <InlineStack align="space-between" blockAlign="center">
          <Text as="span" variant="bodyMd">
            {label}
          </Text>
          <Text as="span" tone="subdued">→</Text>
        </InlineStack>
      </Link>
    </Box>
  );
}

// ─── How It Works Step ────────────────────────────────────────────────────────

function HowItWorksStep({ step, text }: { step: number; text: string }) {
  return (
    <InlineStack gap="300" blockAlign="start" wrap={false}>
      <Box
        minWidth="24px"
      >
        <Text as="span" variant="bodySm" fontWeight="bold" tone="subdued">
          {step}.
        </Text>
      </Box>
      <Text as="p" variant="bodySm" tone="subdued">
        {text}
      </Text>
    </InlineStack>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function Index() {
  const {
    totalSubscribers,
    activeWatches,
    pendingNotifications,
    notificationsSent30d,
    recentNotifications,
    storePlan,
  } = useLoaderData<typeof loader>();

  const fetcher = useFetcher<typeof action>();
  const isChecking = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.data?.message) {
      shopify.toast.show(fetcher.data.message, { isError: !fetcher.data.ok });
    }
  }, [fetcher.data]);

  const tableRows = recentNotifications.map((n, i) => [
    <div style={{ background: i % 2 === 0 ? "transparent" : undefined }}>
      <Text as="span" variant="bodySm" fontWeight="semibold">
        {n.email.length > 28 ? n.email.slice(0, 28) + "…" : n.email}
      </Text>
    </div>,
    <Text as="span" variant="bodySm">{n.product}</Text>,
    <Text as="span" variant="bodySm" tone="subdued">{n.variant ?? "—"}</Text>,
    channelBadge(n.channel),
    statusBadge(n.status),
    <Text as="span" variant="bodySm" tone="subdued">{n.sentAt}</Text>,
  ]);

  return (
    <Page
      title="StockPing"
      subtitle="Back-in-stock notification overview"
      primaryAction={
        <fetcher.Form method="post">
          <input type="hidden" name="intent" value="check_restock" />
          <Button submit loading={isChecking} variant="primary">
            Check Restock Now
          </Button>
        </fetcher.Form>
      }
    >
      <Layout>
        {/* ── Upgrade banner ── */}
        {storePlan === "free" && (
          <Layout.Section>
            <Banner
              title="You're on the Free plan"
              tone="info"
              action={{ content: "Upgrade now", url: "/app/settings" }}
            >
              <Text as="p" variant="bodyMd">
                Upgrade to Basic or Pro to unlock SMS/WhatsApp notifications and
                unlimited subscribers.
              </Text>
            </Banner>
          </Layout.Section>
        )}

        {/* ── Stat cards ── */}
        <Layout.Section>
          <InlineStack gap="400" align="start" wrap>
            <Box minWidth="180px" width="calc(25% - 12px)">
              <StatCard label="Total subscribers" value={totalSubscribers} emoji="👥" accent="#4f86f7" />
            </Box>
            <Box minWidth="180px" width="calc(25% - 12px)">
              <StatCard label="Active watches" value={activeWatches} emoji="👁️" accent="#00a896" />
            </Box>
            <Box minWidth="180px" width="calc(25% - 12px)">
              <StatCard label="Sent (last 30 days)" value={notificationsSent30d} emoji="📧" accent="#2eb872" />
            </Box>
            <Box minWidth="180px" width="calc(25% - 12px)">
              <StatCard label="Pending to notify" value={pendingNotifications} sub="Waiting for restock" emoji="⏳" accent="#f4a261" />
            </Box>
          </InlineStack>
        </Layout.Section>

        {/* ── Recent notifications ── */}
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <InlineStack align="space-between" blockAlign="center">
                <BlockStack gap="050">
                  <Text as="h2" variant="headingMd" fontWeight="semibold">
                    Recent notifications
                  </Text>
                  <Text as="p" variant="bodySm" tone="subdued">
                    Last 10 notification attempts
                  </Text>
                </BlockStack>
                <Button url="/app/notifications" variant="plain">
                  View all →
                </Button>
              </InlineStack>
              <Divider />
              {recentNotifications.length === 0 ? (
                <Box paddingBlockStart="400" paddingBlockEnd="400">
                  <EmptyState
                    heading="No notifications sent yet"
                    image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
                  >
                    <Text as="p" variant="bodyMd">
                      When a product comes back in stock, notifications will
                      appear here.
                    </Text>
                  </EmptyState>
                </Box>
              ) : (
                <DataTable
                  columnContentTypes={["text", "text", "text", "text", "text", "text"]}
                  headings={["Email", "Product", "Variant", "Channel", "Status", "Sent at"]}
                  rows={tableRows}
                />
              )}
            </BlockStack>
          </Card>
        </Layout.Section>

        {/* ── Sidebar ── */}
        <Layout.Section variant="oneThird">
          <BlockStack gap="400">

            {/* Quick links */}
            <Card>
              <BlockStack gap="100">
                <Text as="h2" variant="headingMd" fontWeight="semibold">
                  Quick links
                </Text>
                <Box paddingBlockStart="200">
                  <Divider />
                </Box>
                <QuickLinkItem label="Manage subscribers" url="/app/subscribers" />
                <Divider />
                <QuickLinkItem label="Watched variants" url="/app/watchlist" />
                <Divider />
                <QuickLinkItem label="Widget & email settings" url="/app/settings" />
                <Divider />
                <QuickLinkItem label="Full notification log" url="/app/notifications" />
              </BlockStack>
            </Card>

            {/* How it works */}
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd" fontWeight="semibold">
                  How it works
                </Text>
                <Divider />
                <BlockStack gap="300">
                  <HowItWorksStep step={1} text='A "Notify Me" button is injected on out-of-stock product pages.' />
                  <HowItWorksStep step={2} text="Customers enter their email (and optional phone) with GDPR consent." />
                  <HowItWorksStep step={3} text="When stock is restored, subscribers are notified automatically." />
                  <HowItWorksStep step={4} text="Every notification includes a one-click unsubscribe link." />
                </BlockStack>
              </BlockStack>
            </Card>

          </BlockStack>
        </Layout.Section>

      </Layout>
    </Page>
  );
}