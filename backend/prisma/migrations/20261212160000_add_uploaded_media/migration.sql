-- CreateTable
CREATE TABLE "uploaded_media" (
    "id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "uploaderId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "uploaded_media_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uploaded_media_url_key" ON "uploaded_media"("url");

-- CreateIndex
CREATE INDEX "uploaded_media_uploaderId_createdAt_idx" ON "uploaded_media"("uploaderId", "createdAt");

-- AddForeignKey
ALTER TABLE "uploaded_media" ADD CONSTRAINT "uploaded_media_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
