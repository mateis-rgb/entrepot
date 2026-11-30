-- Verrou d édition simultanée des fichiers drive
ALTER TABLE "Attachment" ADD COLUMN IF NOT EXISTS "lockedById" TEXT;
ALTER TABLE "Attachment" ADD COLUMN IF NOT EXISTS "lockedAt" TIMESTAMP(3);

ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_lockedById_fkey" FOREIGN KEY ("lockedById") REFERENCES "User"("id") ON DELETE SET NULL;
