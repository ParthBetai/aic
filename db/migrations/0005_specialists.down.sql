DROP FUNCTION request_recipients(uuid);
DROP FUNCTION mentor_workload();
DROP FUNCTION my_invitations();
DROP TRIGGER trg_mentor_assignments_specialist_answer ON mentor_assignments;
DROP FUNCTION enforce_specialist_answer();
DELETE FROM schema_migrations WHERE version = '0005_specialists';
