-- Report notes are records like any other: who changed one, and when, goes in the log.
CREATE TRIGGER trg_report_notes_audit AFTER INSERT OR UPDATE OR DELETE ON report_notes
  FOR EACH ROW EXECUTE FUNCTION audit_record_change();
