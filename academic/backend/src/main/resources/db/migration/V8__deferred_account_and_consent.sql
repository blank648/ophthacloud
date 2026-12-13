ALTER TABLE patients ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE patients ADD COLUMN contact_email VARCHAR(120);
ALTER TABLE patients ADD COLUMN medical_consent_at TIMESTAMP;
ALTER TABLE patients ADD COLUMN medical_consent_by UUID REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE patients ADD CONSTRAINT chk_patients_medical_consent CHECK (
    (medical_consent_at IS NULL AND medical_consent_by IS NULL)
    OR (medical_consent_at IS NOT NULL AND medical_consent_by IS NOT NULL)
);
