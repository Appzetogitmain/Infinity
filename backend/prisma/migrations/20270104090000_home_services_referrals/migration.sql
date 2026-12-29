-- CreateTable
CREATE TABLE "home_service_referral_codes" (
    "account_id" UUID NOT NULL,
    "code" TEXT NOT NULL,

    CONSTRAINT "home_service_referral_codes_pkey" PRIMARY KEY ("account_id")
);

-- CreateTable
CREATE TABLE "home_service_referrals" (
    "referee_id" UUID NOT NULL,
    "referrer_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rewarded_at" TIMESTAMPTZ(3),

    CONSTRAINT "home_service_referrals_pkey" PRIMARY KEY ("referee_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "home_service_referral_codes_code_key" ON "home_service_referral_codes"("code");

-- CreateIndex
CREATE INDEX "home_service_referrals_referrer_id_idx" ON "home_service_referrals"("referrer_id");

