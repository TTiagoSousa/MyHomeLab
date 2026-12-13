-- App ligada nova: o Proxmox Backup Server, com um token de API e, para o certificado
-- self-signed, a impressão digital SHA-256 em que se confia.
ALTER TYPE "ConnectionProvider" ADD VALUE 'PBS';

ALTER TABLE "ConnectedAccount" ADD COLUMN "tlsFingerprint" TEXT;
