-- Run once, before deploying PR #35. Runs as one transaction: all or nothing.
BEGIN;

-- AlterTable
ALTER TABLE "Quotation" ADD COLUMN     "customer_snapshot" JSONB,
ADD COLUMN     "customer_type" TEXT NOT NULL DEFAULT 'REAL',
ADD COLUMN     "temporary_customer_id" TEXT,
ALTER COLUMN "customer_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "TemporaryCustomer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contact_person" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "email" TEXT,
    "address" TEXT NOT NULL,
    "city" TEXT,
    "state" TEXT,
    "pincode" TEXT,
    "gstn_number" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "converted_customer_id" TEXT,
    "converted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TemporaryCustomer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TemporaryCustomer_converted_customer_id_key" ON "TemporaryCustomer"("converted_customer_id");

-- CreateIndex
CREATE INDEX "TemporaryCustomer_name_idx" ON "TemporaryCustomer"("name");

-- CreateIndex
CREATE INDEX "TemporaryCustomer_mobile_idx" ON "TemporaryCustomer"("mobile");

-- CreateIndex
CREATE INDEX "TemporaryCustomer_status_idx" ON "TemporaryCustomer"("status");

-- CreateIndex
CREATE INDEX "Quotation_temporary_customer_id_idx" ON "Quotation"("temporary_customer_id");

-- AddForeignKey
ALTER TABLE "TemporaryCustomer" ADD CONSTRAINT "TemporaryCustomer_converted_customer_id_fkey" FOREIGN KEY ("converted_customer_id") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_temporary_customer_id_fkey" FOREIGN KEY ("temporary_customer_id") REFERENCES "TemporaryCustomer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


COMMIT;
