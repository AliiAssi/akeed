-- The website gives every photo its own key. When the internet cuts and it sends a photo again, the
-- same key means the same invoice.
ALTER TABLE invoices ADD COLUMN upload_key TEXT;
CREATE UNIQUE INDEX invoices_upload_key ON invoices (shop_id, upload_key) WHERE upload_key IS NOT NULL;
