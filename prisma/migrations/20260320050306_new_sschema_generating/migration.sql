-- CreateTable
CREATE TABLE "Store" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shopDomain" TEXT NOT NULL,
    "plan" TEXT NOT NULL DEFAULT 'free',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "widgetEnabled" BOOLEAN NOT NULL DEFAULT true,
    "buttonText" TEXT NOT NULL DEFAULT 'Notify Me',
    "buttonColor" TEXT NOT NULL DEFAULT '#000000',
    "buttonTextColor" TEXT NOT NULL DEFAULT '#ffffff',
    "fromEmail" TEXT,
    "fromName" TEXT,
    "emailSubject" TEXT NOT NULL DEFAULT '{{product}} is back in stock!',
    "emailBody" TEXT,
    "smsEnabled" BOOLEAN NOT NULL DEFAULT false
);

-- CreateTable
CREATE TABLE "Subscriber" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shopDomain" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "gdprConsent" BOOLEAN NOT NULL DEFAULT false,
    "smsConsent" BOOLEAN NOT NULL DEFAULT false,
    "consentedAt" DATETIME,
    "unsubscribeToken" TEXT NOT NULL,
    "isUnsubscribed" BOOLEAN NOT NULL DEFAULT false,
    "unsubscribedAt" DATETIME,
    "source" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Subscriber_shopDomain_fkey" FOREIGN KEY ("shopDomain") REFERENCES "Store" ("shopDomain") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProductVariantWatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shopDomain" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "productTitle" TEXT NOT NULL,
    "variantTitle" TEXT,
    "productHandle" TEXT NOT NULL,
    "imageUrl" TEXT,
    "isInStock" BOOLEAN NOT NULL DEFAULT false,
    "lastChecked" DATETIME,
    "restockedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProductVariantWatch_shopDomain_fkey" FOREIGN KEY ("shopDomain") REFERENCES "Store" ("shopDomain") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SubscriberVariantWatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subscriberId" TEXT NOT NULL,
    "variantWatchId" TEXT NOT NULL,
    "notifiedAt" DATETIME,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SubscriberVariantWatch_subscriberId_fkey" FOREIGN KEY ("subscriberId") REFERENCES "Subscriber" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SubscriberVariantWatch_variantWatchId_fkey" FOREIGN KEY ("variantWatchId") REFERENCES "ProductVariantWatch" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "NotificationLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shopDomain" TEXT NOT NULL,
    "subscriberId" TEXT NOT NULL,
    "variantWatchId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    CONSTRAINT "NotificationLog_subscriberId_fkey" FOREIGN KEY ("subscriberId") REFERENCES "Subscriber" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "NotificationLog_variantWatchId_fkey" FOREIGN KEY ("variantWatchId") REFERENCES "ProductVariantWatch" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Store_shopDomain_key" ON "Store"("shopDomain");

-- CreateIndex
CREATE UNIQUE INDEX "Subscriber_unsubscribeToken_key" ON "Subscriber"("unsubscribeToken");

-- CreateIndex
CREATE INDEX "Subscriber_shopDomain_idx" ON "Subscriber"("shopDomain");

-- CreateIndex
CREATE INDEX "Subscriber_unsubscribeToken_idx" ON "Subscriber"("unsubscribeToken");

-- CreateIndex
CREATE UNIQUE INDEX "Subscriber_shopDomain_email_key" ON "Subscriber"("shopDomain", "email");

-- CreateIndex
CREATE INDEX "ProductVariantWatch_shopDomain_idx" ON "ProductVariantWatch"("shopDomain");

-- CreateIndex
CREATE INDEX "ProductVariantWatch_shopDomain_isInStock_idx" ON "ProductVariantWatch"("shopDomain", "isInStock");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariantWatch_shopDomain_variantId_key" ON "ProductVariantWatch"("shopDomain", "variantId");

-- CreateIndex
CREATE INDEX "SubscriberVariantWatch_variantWatchId_isActive_idx" ON "SubscriberVariantWatch"("variantWatchId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriberVariantWatch_subscriberId_variantWatchId_key" ON "SubscriberVariantWatch"("subscriberId", "variantWatchId");

-- CreateIndex
CREATE INDEX "NotificationLog_shopDomain_idx" ON "NotificationLog"("shopDomain");

-- CreateIndex
CREATE INDEX "NotificationLog_variantWatchId_idx" ON "NotificationLog"("variantWatchId");

-- CreateIndex
CREATE INDEX "NotificationLog_subscriberId_idx" ON "NotificationLog"("subscriberId");
