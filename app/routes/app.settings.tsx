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
    TextField,
    Select,
    Checkbox,
    ColorPicker,
    hsbToHex,
    hexToRgb,
    rgbToHsb,
    type HSBAColor,
    Divider,
    Badge,
    Banner,
    CalloutCard,
    FormLayout,
    Popover,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

// ─── Types ────────────────────────────────────────────────────────────────────

type StoreSettings = {
    plan: string;
    widgetEnabled: boolean;
    buttonText: string;
    buttonColor: string;
    buttonTextColor: string;
    fromEmail: string;
    fromName: string;
    emailSubject: string;
    smsEnabled: boolean;
};

// ─── Loader ───────────────────────────────────────────────────────────────────

export async function loader({ request }: LoaderFunctionArgs) {
    const { session } = await authenticate.admin(request);
    const shopDomain = session.shop;

    const store = await prisma.store.upsert({
        where: { shopDomain },
        update: {},
        create: { shopDomain },
    });

    return json<StoreSettings>({
        plan: store.plan,
        widgetEnabled: store.widgetEnabled,
        buttonText: store.buttonText,
        buttonColor: store.buttonColor,
        buttonTextColor: store.buttonTextColor,
        fromEmail: store.fromEmail ?? "",
        fromName: store.fromName ?? "",
        emailSubject: store.emailSubject,
        smsEnabled: store.smsEnabled,
    });
}

// ─── Action ───────────────────────────────────────────────────────────────────

export async function action({ request }: ActionFunctionArgs) {
    const { session } = await authenticate.admin(request);
    const shopDomain = session.shop;
    const formData = await request.formData();
    const intent = formData.get("intent") as string;

    if (intent === "save_widget") {
        await prisma.store.update({
            where: { shopDomain },
            data: {
                widgetEnabled: formData.get("widgetEnabled") === "true",
                buttonText: String(formData.get("buttonText") || "Notify Me"),
                buttonColor: String(formData.get("buttonColor") || "#000000"),
                buttonTextColor: String(formData.get("buttonTextColor") || "#ffffff"),
            },
        });
        return json({ ok: true, section: "widget", message: "Widget settings saved." });
    }

    if (intent === "save_email") {
        const emailSubject = String(formData.get("emailSubject") || "");
        if (!emailSubject.trim()) {
            return json({ ok: false, section: "email", message: "Email subject is required." });
        }
        await prisma.store.update({
            where: { shopDomain },
            data: {
                fromEmail: String(formData.get("fromEmail") || "") || null,
                fromName: String(formData.get("fromName") || "") || null,
                emailSubject,
            },
        });
        return json({ ok: true, section: "email", message: "Email settings saved." });
    }

    if (intent === "save_sms") {
        const store = await prisma.store.findUniqueOrThrow({ where: { shopDomain } });
        if (store.plan === "free") {
            return json({
                ok: false,
                section: "sms",
                message: "SMS is available on Basic and Pro plans only.",
            });
        }
        await prisma.store.update({
            where: { shopDomain },
            data: { smsEnabled: formData.get("smsEnabled") === "true" },
        });
        return json({ ok: true, section: "sms", message: "SMS settings saved." });
    }

    return json({ ok: false, message: "Unknown intent." });
}

// ─── Hex ↔ Polaris HSB helpers ────────────────────────────────────────────────

function hexToHsb(hex: string): HSBAColor {
    const rgb = hexToRgb(hex) ?? { red: 0, green: 0, blue: 0 };
    return { ...rgbToHsb(rgb), alpha: 1 };
}

// ─── Color picker with hex preview ───────────────────────────────────────────

function ColorField({
    label,
    value,
    name,
    onChange,
}: {
    label: string;
    value: string;
    name: string;
    onChange: (hex: string) => void;
}) {
    const [popoverOpen, setPopoverOpen] = useState(false);
    const [hsb, setHsb] = useState<HSBAColor>(() => hexToHsb(value));

    function handleColorChange(color: HSBAColor) {
        setHsb(color);
        onChange(hsbToHex(color));
    }

    return (
        <BlockStack gap="200">
            <Text as="span" variant="bodySm" fontWeight="medium">
                {label}
            </Text>
            <InlineStack gap="200" blockAlign="center">
                <Popover
                    active={popoverOpen}
                    activator={
                        <button
                            type="button"
                            onClick={() => setPopoverOpen((v) => !v)}
                            style={{
                                width: 32,
                                height: 32,
                                borderRadius: 6,
                                border: "1px solid #c9cccf",
                                backgroundColor: value,
                                cursor: "pointer",
                                flexShrink: 0,
                            }}
                            aria-label={`Pick ${label}`}
                        />
                    }
                    onClose={() => setPopoverOpen(false)}
                >
                    <Box padding="400">
                        <ColorPicker onChange={handleColorChange} color={hsb} />
                    </Box>
                </Popover>
                <TextField
                    label={label}
                    labelHidden
                    value={value}
                    name={name}
                    onChange={(v) => {
                        if (/^#[0-9a-fA-F]{0,6}$/.test(v)) {
                            onChange(v);
                            if (v.length === 7) setHsb(hexToHsb(v));
                        }
                    }}
                    autoComplete="off"
                    maxLength={7}
                />
            </InlineStack>
        </BlockStack>
    );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function Settings() {
    const initial = useLoaderData<typeof loader>();
    const fetcher = useFetcher<typeof action>();

    // ── Widget state ──
    const [widgetEnabled, setWidgetEnabled] = useState(initial.widgetEnabled);
    const [buttonText, setButtonText] = useState(initial.buttonText);
    const [buttonColor, setButtonColor] = useState(initial.buttonColor);
    const [buttonTextColor, setButtonTextColor] = useState(
        initial.buttonTextColor
    );

    // ── Email state ──
    const [fromEmail, setFromEmail] = useState(initial.fromEmail);
    const [fromName, setFromName] = useState(initial.fromName);
    const [emailSubject, setEmailSubject] = useState(initial.emailSubject);

    // ── SMS state ──
    const [smsEnabled, setSmsEnabled] = useState(initial.smsEnabled);

    const isPaid = initial.plan !== "free";
    const isSaving = fetcher.state !== "idle";
    const savingSection = fetcher.formData?.get("intent");

    useEffect(() => {
        if (fetcher.data?.message) {
            shopify.toast.show(fetcher.data.message, { isError: !fetcher.data.ok });
        }
    }, [fetcher.data]);

    return (
        <Page
            title="Settings"
            backAction={{ content: "Dashboard", url: "/app" }}
            subtitle={
                <InlineStack gap="200" blockAlign="center">
                    <Text as="span" variant="bodySm" tone="subdued">
                        Current plan:
                    </Text>
                    <Badge
                        tone={
                            initial.plan === "pro"
                                ? "success"
                                : initial.plan === "basic"
                                    ? "info"
                                    : "new"
                        }
                    >
                        {initial.plan.charAt(0).toUpperCase() + initial.plan.slice(1)}
                    </Badge>
                </InlineStack>
            }
        >
            <Layout>
                {/* ── Plan upsell ── */}
                {!isPaid && (
                    <Layout.Section>
                        <CalloutCard
                            title="Unlock SMS & WhatsApp notifications"
                            illustration="https://cdn.shopify.com/s/assets/admin/checkout/settings-customizecart-705f57c725ac05be2a25f351626831f99be94e7ac9d8f13c6e1c9b5e2fd8c239.svg"
                            primaryAction={{ content: "Upgrade to Basic", url: "#" }}
                            secondaryAction={{ content: "See all plans", url: "#" }}
                        >
                            <Text as="p" variant="bodyMd">
                                Upgrade to reach customers on SMS and WhatsApp, unlock unlimited
                                subscribers, and get priority email support.
                            </Text>
                        </CalloutCard>
                    </Layout.Section>
                )}

                {/* ── Widget settings ── */}
                <Layout.Section>
                    <fetcher.Form method="post">
                        <input type="hidden" name="intent" value="save_widget" />
                        <input type="hidden" name="widgetEnabled" value={String(widgetEnabled)} />
                        <input type="hidden" name="buttonColor" value={buttonColor} />
                        <input type="hidden" name="buttonTextColor" value={buttonTextColor} />

                        <Card>
                            <BlockStack gap="500">
                                <BlockStack gap="100">
                                    <Text as="h2" variant="headingMd">
                                        Storefront widget
                                    </Text>
                                    <Text as="p" variant="bodySm" tone="subdued">
                                        The "Notify Me" button injected on out-of-stock product
                                        pages.
                                    </Text>
                                </BlockStack>

                                <Divider />

                                <FormLayout>
                                    <Checkbox
                                        label="Enable widget"
                                        helpText="Uncheck to hide the button from your storefront without uninstalling."
                                        checked={widgetEnabled}
                                        onChange={setWidgetEnabled}
                                    />

                                    <TextField
                                        label="Button label"
                                        name="buttonText"
                                        value={buttonText}
                                        onChange={setButtonText}
                                        helpText="Shown to customers on out-of-stock product pages."
                                        autoComplete="off"
                                        maxLength={40}
                                    />

                                    <InlineStack gap="600" wrap>
                                        <ColorField
                                            label="Button background"
                                            value={buttonColor}
                                            name="buttonColor"
                                            onChange={setButtonColor}
                                        />
                                        <ColorField
                                            label="Button text colour"
                                            value={buttonTextColor}
                                            name="buttonTextColor"
                                            onChange={setButtonTextColor}
                                        />
                                    </InlineStack>

                                    {/* Live preview */}
                                    <Box paddingBlockStart="200">
                                        <BlockStack gap="200">
                                            <Text as="span" variant="bodySm" tone="subdued">
                                                Preview
                                            </Text>
                                            <Box>
                                                <button
                                                    type="button"
                                                    style={{
                                                        backgroundColor: buttonColor,
                                                        color: buttonTextColor,
                                                        border: "none",
                                                        borderRadius: 6,
                                                        padding: "10px 20px",
                                                        fontSize: 14,
                                                        fontWeight: 600,
                                                        cursor: "pointer",
                                                    }}
                                                >
                                                    {buttonText || "Notify Me"}
                                                </button>
                                            </Box>
                                        </BlockStack>
                                    </Box>
                                </FormLayout>

                                <InlineStack align="end">
                                    <Button
                                        submit
                                        variant="primary"
                                        loading={isSaving && savingSection === "save_widget"}
                                    >
                                        Save widget settings
                                    </Button>
                                </InlineStack>
                            </BlockStack>
                        </Card>
                    </fetcher.Form>
                </Layout.Section>

                {/* ── Email settings ── */}
                <Layout.Section>
                    <fetcher.Form method="post">
                        <input type="hidden" name="intent" value="save_email" />

                        <Card>
                            <BlockStack gap="500">
                                <BlockStack gap="100">
                                    <Text as="h2" variant="headingMd">
                                        Email notifications
                                    </Text>
                                    <Text as="p" variant="bodySm" tone="subdued">
                                        Sent when a watched variant comes back into stock.
                                    </Text>
                                </BlockStack>

                                <Divider />

                                <FormLayout>
                                    <FormLayout.Group>
                                        <TextField
                                            label="From name"
                                            name="fromName"
                                            value={fromName}
                                            onChange={setFromName}
                                            helpText="Displayed as the sender name, e.g. 'My Store'."
                                            autoComplete="off"
                                        />
                                        <TextField
                                            label="From email"
                                            name="fromEmail"
                                            type="email"
                                            value={fromEmail}
                                            onChange={setFromEmail}
                                            helpText="Must be verified with your email provider."
                                            autoComplete="off"
                                        />
                                    </FormLayout.Group>

                                    <TextField
                                        label="Email subject"
                                        name="emailSubject"
                                        value={emailSubject}
                                        onChange={setEmailSubject}
                                        helpText="Use {{product}} and {{variant}} as placeholders."
                                        autoComplete="off"
                                    />
                                </FormLayout>

                                <Banner tone="info">
                                    <List type="bullet">
                                        <List.Item>
                                            Every email includes a one-click{" "}
                                            <strong>unsubscribe link</strong> required for GDPR/CAN-SPAM.
                                        </List.Item>
                                        <List.Item>
                                            Available placeholders:{" "}
                                            <code>{"{{product}}"}</code>,{" "}
                                            <code>{"{{variant}}"}</code>,{" "}
                                            <code>{"{{url}}"}</code>,{" "}
                                            <code>{"{{shop}}"}</code>
                                        </List.Item>
                                    </List>
                                </Banner>

                                <InlineStack align="end">
                                    <Button
                                        submit
                                        variant="primary"
                                        loading={isSaving && savingSection === "save_email"}
                                    >
                                        Save email settings
                                    </Button>
                                </InlineStack>
                            </BlockStack>
                        </Card>
                    </fetcher.Form>
                </Layout.Section>

                {/* ── SMS / WhatsApp settings ── */}
                <Layout.Section>
                    <fetcher.Form method="post">
                        <input type="hidden" name="intent" value="save_sms" />
                        <input type="hidden" name="smsEnabled" value={String(smsEnabled)} />

                        <Card>
                            <BlockStack gap="500">
                                <InlineStack align="space-between" blockAlign="center">
                                    <BlockStack gap="100">
                                        <InlineStack gap="200" blockAlign="center">
                                            <Text as="h2" variant="headingMd">
                                                SMS &amp; WhatsApp
                                            </Text>
                                            {!isPaid && (
                                                <Badge tone="new">Paid plan required</Badge>
                                            )}
                                        </InlineStack>
                                        <Text as="p" variant="bodySm" tone="subdued">
                                            Send restock alerts via SMS or WhatsApp when a phone
                                            number is provided.
                                        </Text>
                                    </BlockStack>
                                </InlineStack>

                                <Divider />

                                <Checkbox
                                    label="Enable SMS / WhatsApp notifications"
                                    helpText={
                                        isPaid
                                            ? "Subscribers who provided a phone number and gave SMS consent will receive a text on restock."
                                            : "Upgrade to Basic or Pro to unlock this feature."
                                    }
                                    checked={smsEnabled}
                                    onChange={setSmsEnabled}
                                    disabled={!isPaid}
                                />

                                {isPaid && (
                                    <Banner tone="info">
                                        <Text as="p" variant="bodyMd">
                                            You'll need to connect an SMS provider (e.g. Twilio) in
                                            your{" "}
                                            <Link url="/app/integrations">Integrations</Link> page
                                            before SMS messages are sent.
                                        </Text>
                                    </Banner>
                                )}

                                <InlineStack align="end">
                                    <Button
                                        submit
                                        variant="primary"
                                        disabled={!isPaid}
                                        loading={isSaving && savingSection === "save_sms"}
                                    >
                                        Save SMS settings
                                    </Button>
                                </InlineStack>
                            </BlockStack>
                        </Card>
                    </fetcher.Form>
                </Layout.Section>
            </Layout>
        </Page>
    );
}