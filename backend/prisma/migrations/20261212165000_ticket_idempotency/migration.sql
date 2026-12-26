-- AlterTable
ALTER TABLE "tickets" ADD COLUMN     "clientRequestId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "tickets_clientRequestId_key" ON "tickets"("clientRequestId");
