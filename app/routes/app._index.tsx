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
  List,
  Link,
  InlineStack,
  DataTable,
  Badge,
  Divider,
  EmptyState,
  Banner,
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

  // Ensure store row exists on every load (handles fresh installs)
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
    prisma.subscriber.count({
      where: { shopDomain, isUnsubscribed: false },
    }),
    prisma.subscriberVariantWatch.count({
      where: { variantWatch: { shopDomain }, isActive: true },
    }),
    prisma.subscriberVariantWatch.count({
      where: {
        variantWatch: { shopDomain },
        isActive: true,
        notifiedAt: null,
      },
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
  const shopDomain = session.shop;
  const formData = await request.formData();
  const intent = formData.get("intent") as string;

  if (intent === "check_restock") {
    // Placeholder — real implementation calls Shopify Admin API
    // to compare current inventory against ProductVariantWatch.isInStock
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
}: {
  label: string;
  value: number;
  sub?: string;
}) {
  return (
    <Card>
      <BlockStack gap="100">
        <Text as="p" variant="bodySm" tone="subdued">
          {label}
        </Text>
        <Text as="p" variant="headingXl" fontWeight="bold">
          {value.toLocaleString()}
        </Text>
        {sub && (
          <Text as="p" variant="bodySm" tone="subdued">
            {sub}
          </Text>
        )}
      </BlockStack>
    </Card>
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
      shopify.toast.show(fetcher.data.message, {
        isError: !fetcher.data.ok,
      });
    }
  }, [fetcher.data]);

  const tableRows = recentNotifications.map((n) => [
    n.email,
    n.product,
    n.variant ?? "—",
    channelBadge(n.channel),
    statusBadge(n.status),
    n.sentAt,
  ]);

  return (
    <Page
      title="Back in Stock"
      subtitle="Overview of your notification activity"
      primaryAction={
        <fetcher.Form method="post">
          <input type="hidden" name="intent" value="check_restock" />
          <Button
            submit
            loading={isChecking}
            variant="primary"
            tone="success"
          >
            Check Restock Now
          </Button>
        </fetcher.Form>
      }
      secondaryActions={[
        { content: "Subscribers", url: "/app/subscribers" },
        { content: "Settings", url: "/app/settings" },
      ]}
    >
      <Layout>
        {storePlan === "free" && (
          <Layout.Section>
            <Banner
              title="You're on the Free plan"
              tone="info"
              action={{ content: "Upgrade", url: "/app/settings" }}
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
            <Box minWidth="200px" width="calc(25% - 12px)">
              <StatCard label="Total subscribers" value={totalSubscribers} />
            </Box>
            <Box minWidth="200px" width="calc(25% - 12px)">
              <StatCard label="Active watches" value={activeWatches} />
            </Box>
            <Box minWidth="200px" width="calc(25% - 12px)">
              <StatCard
                label="Sent (last 30 days)"
                value={notificationsSent30d}
              />
            </Box>
            <Box minWidth="200px" width="calc(25% - 12px)">
              <StatCard
                label="Pending to notify"
                value={pendingNotifications}
                sub="Waiting for restock"
              />
            </Box>
          </InlineStack>
        </Layout.Section>

        {/* ── Recent notifications ── */}
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <InlineStack align="space-between">
                <Text as="h2" variant="headingMd">
                  Recent notifications
                </Text>
                <Link url="/app/notifications">View all</Link>
              </InlineStack>
              <Divider />
              {recentNotifications.length === 0 ? (
                <EmptyState
                  heading="No notifications sent yet"
                  image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
                >
                  <Text as="p" variant="bodyMd">
                    When a product comes back in stock, notifications will
                    appear here.
                  </Text>
                </EmptyState>
              ) : (
                <DataTable
                  columnContentTypes={[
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
                    "Sent at",
                  ]}
                  rows={tableRows}
                />
              )}
            </BlockStack>
          </Card>
        </Layout.Section>

        {/* ── Quick links ── */}
        <Layout.Section variant="oneThird">
          <BlockStack gap="400">
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  Quick links
                </Text>
                <Divider />
                <List type="bullet">
                  <List.Item>
                    <Link url="/app/subscribers">Manage subscribers</Link>
                  </List.Item>
                  <List.Item>
                    <Link url="/app/watchlist">Watched variants</Link>
                  </List.Item>
                  <List.Item>
                    <Link url="/app/settings">Widget &amp; email settings</Link>
                  </List.Item>
                  <List.Item>
                    <Link url="/app/notifications">Full notification log</Link>
                  </List.Item>
                </List>
              </BlockStack>
            </Card>

            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  How it works
                </Text>
                <Divider />
                <List type="number">
                  <List.Item>
                    A "Notify Me" button is injected on out-of-stock product
                    pages.
                  </List.Item>
                  <List.Item>
                    Customers enter their email (and optional phone) with GDPR
                    consent.
                  </List.Item>
                  <List.Item>
                    When stock is restored, subscribers are notified
                    automatically.
                  </List.Item>
                  <List.Item>
                    Every notification includes a one-click unsubscribe link.
                  </List.Item>
                </List>
              </BlockStack>
            </Card>
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}