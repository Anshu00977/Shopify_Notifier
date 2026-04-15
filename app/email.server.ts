import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

type SendRestockEmailParams = {
  to: string;
  productTitle: string;
  variantTitle: string | null;
  productHandle: string;
  variantId: string | null;
  imageUrl: string | null;
  shopDomain: string;
  unsubscribeToken: string;
};

function getNameFromEmail(email: string): string {
  const prefix = email.split("@")[0];
  // Capitalize first letter, replace dots/underscores/dashes with space
  return prefix
    .replace(/[._-]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export async function sendRestockEmail({
  to,
  productTitle,
  variantTitle,
  productHandle,
  variantId,
  imageUrl,
  shopDomain,
  unsubscribeToken,
}: SendRestockEmailParams) {
  const numericVariantId = variantId
    ? variantId.replace("gid://shopify/ProductVariant/", "")
    : null;
  const productUrl = `https://${shopDomain}/products/${productHandle}${numericVariantId ? `?variant=${numericVariantId}` : ""}`;
  const unsubscribeUrl = `https://${shopDomain}/apps/stockping/unsubscribe?token=${unsubscribeToken}`;
  const productName = variantTitle
    ? `${productTitle} — ${variantTitle}`
    : productTitle;
  const customerName = getNameFromEmail(to);

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Your item is back in stock!</title>
    </head>
    <body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
      <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:48px 20px;">
        <tr>
          <td align="center">
            <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;max-width:600px;width:100%;box-shadow:0 2px 8px rgba(0,0,0,0.06);">

              <!-- Header -->
              <tr>
                <td style="background:#111111;padding:28px 40px;text-align:center;">
                  <p style="margin:0;color:#ffffff;font-size:13px;letter-spacing:2px;text-transform:uppercase;font-weight:600;">StockPing</p>
                  <h1 style="margin:8px 0 0;color:#ffffff;font-size:26px;font-weight:700;letter-spacing:-0.5px;">
                    It's back! 🎉
                  </h1>
                </td>
              </tr>

              <!-- Product image -->
              ${imageUrl ? `
              <tr>
                <td style="padding:0;line-height:0;">
                  <img src="${imageUrl}" alt="${productName}" style="width:100%;max-height:320px;object-fit:cover;display:block;" />
                </td>
              </tr>` : ""}

              <!-- Body -->
              <tr>
                <td style="padding:40px;">

                  <p style="margin:0 0 6px;font-size:18px;color:#111;font-weight:600;">
                    Hello, ${customerName}!
                  </p>

                  <p style="margin:0 0 20px;font-size:15px;color:#555;line-height:1.7;">
                    We hope you're doing well. 😊
                  </p>

                  <p style="margin:0 0 20px;font-size:15px;color:#555;line-height:1.7;">
                    Thank you for being a valued member of the <strong>StockPing</strong> community. We truly appreciate your patience and loyalty.
                  </p>

                  <p style="margin:0 0 28px;font-size:15px;color:#555;line-height:1.7;">
                    Great news — the product you had your eye on is <strong style="color:#111;">back in stock</strong> and ready to order! We know how frustrating it can be to miss out, so we wanted to make sure you're the first to know. Don't wait too long though — popular items tend to sell out fast! 🚀
                  </p>

                  <!-- Product card -->
                  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9f9f9;border-radius:10px;margin-bottom:28px;overflow:hidden;">
                    <tr>
                      <td style="padding:20px 24px;">
                        <p style="margin:0 0 4px;font-size:12px;color:#999;text-transform:uppercase;letter-spacing:1px;font-weight:600;">Your item</p>
                        <p style="margin:0 0 16px;font-size:17px;color:#111;font-weight:700;">${productName}</p>
                        <a href="${productUrl}" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;padding:13px 28px;border-radius:7px;font-size:15px;font-weight:600;letter-spacing:0.2px;">
                          Buy Now →
                        </a>
                      </td>
                    </tr>
                  </table>

                  <p style="margin:0 0 20px;font-size:15px;color:#555;line-height:1.7;">
                    If you have any questions or need help with your order, feel free to reply to this email — we're always happy to help.
                  </p>

                  <p style="margin:0 0 32px;font-size:15px;color:#555;line-height:1.7;">
                    Warm regards,<br>
                    <strong style="color:#111;">The StockPing Team</strong>
                  </p>

                  <!-- Divider -->
                  <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:20px;">
                    <tr>
                      <td style="border-top:1px solid #eeeeee;"></td>
                    </tr>
                  </table>

                  <!-- Footer -->
                 <!-- Footer -->
<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:8px;">
  <tr>
    <td align="center">
      <a href="${unsubscribeUrl}" style="display:inline-block;background:#f4f4f5;color:#555555;text-decoration:none;padding:10px 24px;border-radius:6px;font-size:13px;font-weight:500;border:1px solid #e0e0e0;">
        Unsubscribe
      </a>
    </td>
  </tr>
</table>
<p style="margin:8px 0 0;font-size:12px;color:#aaa;line-height:1.7;text-align:center;">
  You're receiving this because you signed up for back-in-stock alerts on
  <a href="https://${shopDomain}" style="color:#aaa;">${shopDomain}</a>.
</p>

                </td>
              </tr>

            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  await transporter.sendMail({
    from: `"StockPing" <${process.env.SMTP_FROM_EMAIL}>`,
    to,
    subject: `🎉 ${productTitle} is back in stock — grab it before it's gone!`,
    html,
  });
}