DROP TRIGGER trg_report_notes_audit ON report_notes;
DELETE FROM schema_migrations WHERE version = '0007_report_notes';
