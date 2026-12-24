-- Invented test seed data for local development and automated tests ONLY.
-- NEVER load this file outside a local or test database.
-- All names, emails, phones, startups, and figures are completely invented.

-- Fixed deterministic UUIDs make idempotent resets and tests readable.
DO $$
DECLARE
  -- People
  v_admin      uuid := '10000000-0000-4000-8000-000000000001';
  v_pm_1       uuid := '10000000-0000-4000-8000-000000000002';
  v_pm_2       uuid := '10000000-0000-4000-8000-000000000003';
  v_mentor_a   uuid := '10000000-0000-4000-8000-000000000011'; -- Anchor (2 startups)
  v_mentor_b   uuid := '10000000-0000-4000-8000-000000000012'; -- Anchor (3 startups - at cap)
  v_mentor_s   uuid := '10000000-0000-4000-8000-000000000013'; -- Specialist (active + invited)
  v_mentor_e   uuid := '10000000-0000-4000-8000-000000000014'; -- Ended mentor (within 30d note window)
  v_mentor_old uuid := '10000000-0000-4000-8000-000000000015'; -- Ended mentor (>30d ago)
  v_f_1a       uuid := '10000000-0000-4000-8000-000000000021';
  v_f_1b       uuid := '10000000-0000-4000-8000-000000000022';
  v_f_2a       uuid := '10000000-0000-4000-8000-000000000023';
  v_f_3a       uuid := '10000000-0000-4000-8000-000000000024';
  v_f_4a       uuid := '10000000-0000-4000-8000-000000000025';
  v_f_5a       uuid := '10000000-0000-4000-8000-000000000026';

  -- Cohorts (3 cohorts)
  v_cohort_1   uuid := '20000000-0000-4000-8000-000000000001';
  v_cohort_2   uuid := '20000000-0000-4000-8000-000000000002';
  v_cohort_3   uuid := '20000000-0000-4000-8000-000000000003';

  -- Startups (5 startups across all 3 stages, 3 verticals, 2 product statuses)
  v_s_1        uuid := '30000000-0000-4000-8000-000000000001';
  v_s_2        uuid := '30000000-0000-4000-8000-000000000002';
  v_s_3        uuid := '30000000-0000-4000-8000-000000000003';
  v_s_4        uuid := '30000000-0000-4000-8000-000000000004';
  v_s_5        uuid := '30000000-0000-4000-8000-000000000005';

  -- Specialist requests
  v_sr_1       uuid := '40000000-0000-4000-8000-000000000001';
  v_sr_2       uuid := '40000000-0000-4000-8000-000000000002';
  v_sr_3       uuid := '40000000-0000-4000-8000-000000000003';

  -- Assignments
  v_a_1        uuid := '50000000-0000-4000-8000-000000000001'; -- mentor_a -> s_1 (anchor, active)
  v_a_2        uuid := '50000000-0000-4000-8000-000000000002'; -- mentor_a -> s_2 (anchor, active)
  v_a_3        uuid := '50000000-0000-4000-8000-000000000003'; -- mentor_b -> s_3 (anchor, active)
  v_a_4        uuid := '50000000-0000-4000-8000-000000000004'; -- mentor_b -> s_4 (anchor, active)
  v_a_5        uuid := '50000000-0000-4000-8000-000000000005'; -- mentor_b -> s_5 (anchor, active)
  v_a_spec_act uuid := '50000000-0000-4000-8000-000000000006'; -- mentor_s -> s_1 (specialist, active)
  v_a_spec_inv uuid := '50000000-0000-4000-8000-000000000007'; -- mentor_s -> s_2 (specialist, invited)
  v_a_end_10d  uuid := '50000000-0000-4000-8000-000000000008'; -- mentor_e -> s_1 (anchor, ended 10 days ago)
  v_a_end_45d  uuid := '50000000-0000-4000-8000-000000000009'; -- mentor_old -> s_1 (anchor, ended 45 days ago)

  -- Sessions
  v_ses_held   uuid := '60000000-0000-4000-8000-000000000001';
  v_ses_miss   uuid := '60000000-0000-4000-8000-000000000002';
  v_ses_canc   uuid := '60000000-0000-4000-8000-000000000003';
  v_ses_needs  uuid := '60000000-0000-4000-8000-000000000004'; -- past with no status (needs an update)
  v_ses_over   uuid := '60000000-0000-4000-8000-000000000005'; -- held, notes overdue >48h
  v_ses_fut    uuid := '60000000-0000-4000-8000-000000000006'; -- upcoming planned
  v_ses_end10  uuid := '60000000-0000-4000-8000-000000000007'; -- ended 10d ago (note readable)
  v_ses_end45  uuid := '60000000-0000-4000-8000-000000000008'; -- ended 45d ago (note NOT readable)
  v_ses_s3     uuid := '60000000-0000-4000-8000-000000000009'; -- PM2 managed startup session
  v_ses_spec   uuid := '60000000-0000-4000-8000-000000000010'; -- specialist session

  -- Relative to today, so the live and ended assignments stay live and ended whenever the tests run.
  v_long_ago   date := (CURRENT_DATE - INTERVAL '5 months')::date;
  v_recent     date := (CURRENT_DATE - INTERVAL '3 months')::date;
BEGIN
  -- Privacy notices (placeholder text explicitly marked for AIC legal adviser)
  INSERT INTO notices (id, version, language, body, published_at) VALUES
    ('90000000-0000-4000-8000-000000000001', '1.0-draft', 'en',
     'Draft for testing only. AIC''s legal adviser writes and approves the real notice.

What we collect
Your name and email address. Your phone number, only if you give it. Your mentoring records: sessions, notes and next actions. Your startup''s figures, if you are a founder. When you signed in, and what you agreed to.

Why
To run AIC''s mentoring programmes, and for nothing else.

Who sees it
AIC''s admins see everything. Portfolio managers, mentors and founders see the records of the startups they work with. Only admins and you see your email address. Your portfolio manager sees your phone number only if you turn on phone reminders. We never sell your data, and no outside service follows what you do here.

How long we keep it
My data shows the dates for your own records.

Whom to contact
[AIC organisation name], [AIC contact email], [AIC Grievance Officer name and email]',
     now() - INTERVAL '30 days'),
    ('90000000-0000-4000-8000-000000000002', '1.0-draft', 'hi',
     'यह केवल परीक्षण के लिए मसौदा है। असली सूचना AIC के कानूनी सलाहकार लिखेंगे और मंज़ूर करेंगे।

हम क्या रखते हैं
आपका नाम और ईमेल पता। आपका फ़ोन नंबर, केवल तब जब आप दें। आपके मेंटरिंग के रिकॉर्ड: सत्र, नोट्स और अगले काम। संस्थापक हों तो आपके स्टार्टअप के आँकड़े। आपने कब साइन इन किया और किन बातों पर सहमति दी।

क्यों
केवल AIC के मेंटरिंग कार्यक्रम चलाने के लिए।

किसे दिखता है
AIC के एडमिन को सब कुछ। पोर्टफोलियो मैनेजर, मेंटर और संस्थापक को उन स्टार्टअप के रिकॉर्ड जिनके साथ वे काम करते हैं। आपका ईमेल पता केवल एडमिन को और आपको। आपका फ़ोन नंबर पोर्टफोलियो मैनेजर को तभी, जब आप फ़ोन पर याद दिलाना चालू करें। हम आपका डेटा कभी नहीं बेचते, और कोई बाहरी सेवा यहाँ आपके काम पर नज़र नहीं रखती।

कब तक रखते हैं
आपके अपने रिकॉर्ड की तारीखें “मेरा डेटा” में दिखती हैं।

किससे संपर्क करें
[AIC organisation name], [AIC contact email], [AIC Grievance Officer name and email]',
     now() - INTERVAL '30 days')
  ON CONFLICT (version, language) DO NOTHING;

  -- Retention rules (editable proposals from section 10)
  INSERT INTO retention_rules (record_type, keep_for, keep_days, then_do) VALUES
    ('cohort_records', '3 years after the cohort ends', 1095, 'Delete, keeping anonymous counts'),
    ('unactivated_accounts', '90 days', 90, 'Delete'),
    ('closed_accounts', '1 year after closing', 365, 'Delete name, email and phone'),
    ('consent_records', '3 years after the account closes', 1095, 'Delete'),
    ('audit_log', '1 year', 365, 'Delete')
  ON CONFLICT (record_type) DO NOTHING;

  -- Profiles (invented test accounts)
  INSERT INTO profiles (id, full_name, role, status, language, adult_confirmed_at, accepted_notice_version) VALUES
    (v_admin,      'Ananya Deshmukh',  'admin',             'active', 'en', now() - INTERVAL '90 days', '1.0-draft'),
    (v_pm_1,       'Rohan Kulkarni',   'portfolio_manager', 'active', 'en', now() - INTERVAL '85 days', '1.0-draft'),
    (v_pm_2,       'Priya Nair',       'portfolio_manager', 'active', 'hi', now() - INTERVAL '80 days', '1.0-draft'),
    (v_mentor_a,   'Sunita Rao',       'mentor',            'active', 'en', now() - INTERVAL '75 days', '1.0-draft'),
    (v_mentor_b,   'Vikram Mehta',     'mentor',            'active', 'en', now() - INTERVAL '70 days', '1.0-draft'),
    (v_mentor_s,   'Meera Iyer',       'mentor',            'active', 'en', now() - INTERVAL '65 days', '1.0-draft'),
    (v_mentor_e,   'Devendra Joshi',   'mentor',            'active', 'en', now() - INTERVAL '60 days', '1.0-draft'),
    (v_mentor_old, 'Kavita Sen',       'mentor',            'active', 'en', now() - INTERVAL '120 days', '1.0-draft'),
    (v_f_1a,       'Farhan Siddiqui',  'founder',           'active', 'en', now() - INTERVAL '60 days', '1.0-draft'),
    (v_f_1b,       'Divya Menon',      'founder',           'active', 'hi', now() - INTERVAL '60 days', '1.0-draft'),
    (v_f_2a,       'Nikhil Verma',     'founder',           'active', 'en', now() - INTERVAL '55 days', '1.0-draft'),
    (v_f_3a,       'Aarti Patil',      'founder',           'active', 'en', now() - INTERVAL '50 days', '1.0-draft'),
    (v_f_4a,       'Sandeep Ghosh',    'founder',           'active', 'en', now() - INTERVAL '45 days', '1.0-draft'),
    (v_f_5a,       'Lakshmi Narayan',  'founder',           'active', 'en', now() - INTERVAL '40 days', '1.0-draft')
  ON CONFLICT (id) DO NOTHING;

  -- Contact emails (.invalid domain ensures zero accidental real email delivery)
  INSERT INTO contact_emails (person_id, email, email_normalized) VALUES
    (v_admin,      'admin@aic.test.invalid',    'admin@aic.test.invalid'),
    (v_pm_1,       'pm1@aic.test.invalid',      'pm1@aic.test.invalid'),
    (v_pm_2,       'pm2@aic.test.invalid',      'pm2@aic.test.invalid'),
    (v_mentor_a,   'sunita@aic.test.invalid',   'sunita@aic.test.invalid'),
    (v_mentor_b,   'vikram@aic.test.invalid',   'vikram@aic.test.invalid'),
    (v_mentor_s,   'meera@aic.test.invalid',    'meera@aic.test.invalid'),
    (v_mentor_e,   'devendra@aic.test.invalid', 'devendra@aic.test.invalid'),
    (v_mentor_old, 'kavita@aic.test.invalid',   'kavita@aic.test.invalid'),
    (v_f_1a,       'farhan@aic.test.invalid',   'farhan@aic.test.invalid'),
    (v_f_1b,       'divya@aic.test.invalid',    'divya@aic.test.invalid'),
    (v_f_2a,       'nikhil@aic.test.invalid',   'nikhil@aic.test.invalid'),
    (v_f_3a,       'aarti@aic.test.invalid',    'aarti@aic.test.invalid'),
    (v_f_4a,       'sandeep@aic.test.invalid',  'sandeep@aic.test.invalid'),
    (v_f_5a,       'lakshmi@aic.test.invalid',  'lakshmi@aic.test.invalid')
  ON CONFLICT (person_id) DO NOTHING;

  -- Contact phones (fictional 00000-series test numbers)
  INSERT INTO contact_phones (person_id, phone) VALUES
    (v_f_1a,     '+910000000001'), -- WITH phone_reminders consent
    (v_f_1b,     '+910000000002'), -- WITHOUT phone_reminders consent
    (v_mentor_a, '+910000000003'), -- WITH phone_reminders consent
    (v_mentor_s, '+910000000004')  -- WITHOUT phone_reminders consent
  ON CONFLICT (person_id) DO NOTHING;

  -- Consents
  INSERT INTO consents (id, person_id, purpose, notice_version, choice, recorded_at) VALUES
    ('91000000-0000-4000-8000-000000000001', v_f_1a,     'phone_reminders', '1.0-draft', 'granted',   now() - INTERVAL '59 days'),
    ('91000000-0000-4000-8000-000000000002', v_f_1b,     'phone_reminders', '1.0-draft', 'withdrawn', now() - INTERVAL '10 days'),
    ('91000000-0000-4000-8000-000000000003', v_mentor_a, 'phone_reminders', '1.0-draft', 'granted',   now() - INTERVAL '70 days'),
    ('91000000-0000-4000-8000-000000000004', v_mentor_a, 'speech_to_text',  '1.0-draft', 'granted',   now() - INTERVAL '70 days')
  ON CONFLICT (id) DO NOTHING;

  -- Cohorts
  INSERT INTO cohorts (id, name, starts_on, ends_on) VALUES
    (v_cohort_1, 'Cohort 2026-A', '2026-07-01', '2027-02-28'),
    (v_cohort_2, 'Cohort 2026-B', '2026-09-01', '2027-04-30'),
    (v_cohort_3, 'Cohort 2025-C', '2025-07-01', '2026-02-28')
  ON CONFLICT (id) DO NOTHING;

  -- Startups
  INSERT INTO startups (id, name, cohort_id, stage, vertical, synopsis, product_status, portfolio_manager_id, status) VALUES
    (v_s_1, 'Kaveri Soil Sensors',      v_cohort_1, 'incubation',     'Emerging Tech',           'Low-cost soil moisture sensors for smallholder cotton farms.', 'market ready', v_pm_1, 'active'),
    (v_s_2, 'Narmada Assistive Audio',  v_cohort_1, 'pre-incubation', 'Social Business',         'Offline audio learning kits for rural primary schools.',       'prototype',    v_pm_1, 'active'),
    (v_s_3, 'Deccan Folklore Studio',   v_cohort_2, 'acceleration',   'Media and Entertainment', 'Regional animated short stories in Marathi and Kannada.',      'market ready', v_pm_2, 'active'),
    (v_s_4, 'Satpura Cold Chain',       v_cohort_2, 'incubation',     'Emerging Tech',           'Solar crate cooling rentals for vegetable cooperatives.',      'prototype',    v_pm_2, 'active'),
    (v_s_5, 'Malwa Craft Collective',   v_cohort_3, 'acceleration',   'Social Business',         'Direct wholesale catalog connecting handloom weavers.',        'market ready', v_pm_2, 'active')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO startup_stage_history (id, startup_id, from_stage, to_stage, changed_by, changed_at) VALUES
    ('31000000-0000-4000-8000-000000000001', v_s_1, 'pre-incubation', 'incubation',   v_pm_1, now() - INTERVAL '40 days'),
    ('31000000-0000-4000-8000-000000000002', v_s_3, 'incubation',     'acceleration', v_pm_2, now() - INTERVAL '25 days')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO startup_finances (startup_id, financial_year, annual_revenue_inr, external_funding_to_date_inr) VALUES
    (v_s_1, '2025-26', 1250000, 3500000),
    (v_s_2, '2025-26', 480000,  800000),
    (v_s_3, '2025-26', 6400000, 12000000),
    (v_s_4, '2025-26', 920000,  1500000),
    (v_s_5, '2025-26', 2850000, 0)
  ON CONFLICT (startup_id, financial_year) DO NOTHING;

  INSERT INTO startup_members (startup_id, founder_id) VALUES
    (v_s_1, v_f_1a),
    (v_s_1, v_f_1b),
    (v_s_2, v_f_2a),
    (v_s_3, v_f_3a),
    (v_s_4, v_f_4a),
    (v_s_5, v_f_5a)
  ON CONFLICT (startup_id, founder_id) DO NOTHING;

  -- Mentor profiles & availability
  INSERT INTO mentor_profiles (mentor_id, headline, expertise, verticals) VALUES
    (v_mentor_a,   'Hardware supply chains and B2B pricing',      ARRAY['hardware', 'pricing', 'distribution'], ARRAY['Emerging Tech', 'Social Business']),
    (v_mentor_b,   'Consumer distribution and unit economics',    ARRAY['distribution', 'unit economics'],      ARRAY['Media and Entertainment', 'Social Business', 'Emerging Tech']),
    (v_mentor_s,   'Regulatory approvals and B2G procurement',    ARRAY['compliance', 'b2g sales', 'pilots'],   ARRAY['Emerging Tech', 'Social Business']),
    (v_mentor_e,   'Early customer discovery and interviews',     ARRAY['customer discovery'],                  ARRAY['Emerging Tech']),
    (v_mentor_old, 'Grant readiness and pilot design',            ARRAY['pilots', 'partnerships'],              ARRAY['Social Business'])
  ON CONFLICT (mentor_id) DO NOTHING;

  INSERT INTO mentor_availability (id, mentor_id, kind, weekday, start_time, end_time) VALUES
    ('51000000-0000-4000-8000-000000000001', v_mentor_a, 'recurring', 2, '10:00', '13:00'),
    ('51000000-0000-4000-8000-000000000002', v_mentor_a, 'recurring', 4, '15:00', '18:00'),
    ('51000000-0000-4000-8000-000000000003', v_mentor_b, 'recurring', 3, '11:00', '14:00'),
    ('51000000-0000-4000-8000-000000000004', v_mentor_s, 'recurring', 5, '14:00', '17:00')
  ON CONFLICT (id) DO NOTHING;

  -- Specialist requests
  INSERT INTO specialist_requests (id, startup_id, need, requested_by, proposed_mentor_id, status, decided_by, decided_at) VALUES
    (v_sr_1, v_s_1, 'Need help preparing district agriculture department pilot documents.', v_f_1a, v_mentor_s, 'approved', v_admin, now() - INTERVAL '14 days'),
    (v_sr_2, v_s_2, 'Need advice on audio accessibility review for primary schools.',      v_f_2a, v_mentor_s, 'approved', v_admin, now() - INTERVAL '3 days'),
    (v_sr_3, v_s_3, 'Need licensing guidance for regional broadcast rights.',              v_f_3a, NULL,       'submitted', NULL, NULL)
  ON CONFLICT (id) DO NOTHING;

  -- Mentor assignments (2 active for anchor A, 3 active for anchor B, 1 active + 1 invited for specialist S, 2 ended)
  INSERT INTO mentor_assignments (id, startup_id, mentor_id, kind, starts_on, ends_on, status, invited_at, ended_at, specialist_request_id) VALUES
    (v_a_1,        v_s_1, v_mentor_a,   'anchor',     v_long_ago, v_long_ago + INTERVAL '7 months', 'active',  NULL, NULL, NULL),
    (v_a_2,        v_s_2, v_mentor_a,   'anchor',     v_long_ago, v_long_ago + INTERVAL '7 months', 'active',  NULL, NULL, NULL),
    (v_a_3,        v_s_3, v_mentor_b,   'anchor',     v_recent, v_recent + INTERVAL '7 months', 'active',  NULL, NULL, NULL),
    (v_a_4,        v_s_4, v_mentor_b,   'anchor',     v_recent, v_recent + INTERVAL '7 months', 'active',  NULL, NULL, NULL),
    (v_a_5,        v_s_5, v_mentor_b,   'anchor',     v_recent, v_recent + INTERVAL '7 months', 'active',  NULL, NULL, NULL),
    (v_a_spec_act, v_s_1, v_mentor_s,   'specialist', CURRENT_DATE - 13, CURRENT_DATE + 18, 'active',  now() - INTERVAL '14 days', NULL, v_sr_1),
    (v_a_spec_inv, v_s_2, v_mentor_s,   'specialist', CURRENT_DATE - 3, CURRENT_DATE + 28, 'invited', now() - INTERVAL '3 days',  NULL, v_sr_2),
    (v_a_end_10d,  v_s_1, v_mentor_e,   'anchor',     CURRENT_DATE - 10 - INTERVAL '7 months', CURRENT_DATE - 10, 'active',  NULL, NULL, NULL),
    (v_a_end_45d,  v_s_1, v_mentor_old, 'anchor',     CURRENT_DATE - 45 - INTERVAL '7 months', CURRENT_DATE - 45, 'active',  NULL, NULL, NULL)
  ON CONFLICT (id) DO NOTHING;

  -- Sessions covering every state (guarded with NOT EXISTS so BEFORE INSERT triggers stay idempotent)
  IF NOT EXISTS (SELECT 1 FROM sessions WHERE id = v_ses_held) THEN
    INSERT INTO sessions (id, assignment_id, title, starts_at, duration_minutes, mode, place_or_link, plan, status, cancel_reason, scheduled_by) VALUES
      (v_ses_held,  v_a_1,        'Monthly hardware pricing review', now() - INTERVAL '10 days', 60, 'online',    'https://meet.example.invalid/kaveri-1', 'Review sensor BOM and dealer margin', 'held',      NULL, v_pm_1),
      (v_ses_miss,  v_a_1,        'Field pilot check-in',            now() - INTERVAL '18 days', 45, 'in person', 'AIC Room 2',                            'Confirm cotton co-op dates',          'missed',    NULL, v_pm_1),
      (v_ses_canc,  v_a_2,        'School distribution workshop',    now() - INTERVAL '12 days', 60, 'online',    'https://meet.example.invalid/narmada-1','Discuss distributor onboarding',      'cancelled', 'Founder travelling for school demo', v_pm_1),
      (v_ses_needs, v_a_2,        'Audio script feedback',           now() - INTERVAL '2 days',  60, 'online',    'https://meet.example.invalid/narmada-2','Check Grade 2 lessons',               'planned',   NULL, v_pm_1),
      (v_ses_over,  v_a_1,        'Distributor shortlist review',    now() - INTERVAL '5 days',  60, 'in person', 'AIC Room 1',                            'Pick two pilot regions',              'held',      NULL, v_pm_1),
      (v_ses_fut,   v_a_1,        'January pricing check-in',        now() + INTERVAL '2 days',  60, 'online',    'https://meet.example.invalid/kaveri-2', 'Check updated quote sheet',           'planned',   NULL, v_pm_1),
      (v_ses_end10, v_a_end_10d,  'Closing anchor review',           now() - INTERVAL '15 days', 60, 'online',    'https://meet.example.invalid/end-10',   'Handover notes',                      'held',      NULL, v_pm_1),
      (v_ses_end45, v_a_end_45d,  'Autumn cohort review',            now() - INTERVAL '50 days', 60, 'online',    'https://meet.example.invalid/end-45',   'Prior notes',                         'held',      NULL, v_pm_1),
      (v_ses_s3,    v_a_3,        'Release calendar review',         now() + INTERVAL '3 days',  60, 'online',    'https://meet.example.invalid/deccan-1', 'Confirm animation milestones',        'planned',   NULL, v_pm_2),
      (v_ses_spec,  v_a_spec_act, 'District tender checklist',       now() - INTERVAL '4 days',  45, 'online',    'https://meet.example.invalid/spec-1',   'Walk through B2G forms',              'held',      NULL, v_pm_1);
  END IF;

  INSERT INTO session_notes (id, session_id, body, language, nothing_to_follow_up, author_id, recorded_at) VALUES
    ('61000000-0000-4000-8000-000000000001', v_ses_held,  'Agreed to simplify packaging before expanding dealer pilots.', 'en', false, v_mentor_a,   now() - INTERVAL '9 days'),
    ('61000000-0000-4000-8000-000000000002', v_ses_end10, 'Final handover completed for Kaveri discovery phase.',        'en', true,  v_mentor_e,   now() - INTERVAL '14 days'),
    ('61000000-0000-4000-8000-000000000003', v_ses_end45, 'Archived mentor note past 30-day window.',                     'en', true,  v_mentor_old, now() - INTERVAL '49 days'),
    ('61000000-0000-4000-8000-000000000004', v_ses_spec,  'Reviewed compliance checklist; two certificates pending.',     'en', false, v_mentor_s,   now() - INTERVAL '3 days')
  ON CONFLICT (session_id) DO NOTHING;

  -- Close historical assignments after seeding their sessions and notes (mirrors real lifecycle).
  UPDATE mentor_assignments SET status = 'ended', ended_at = now() - INTERVAL '10 days' WHERE id = v_a_end_10d;
  UPDATE mentor_assignments SET status = 'ended', ended_at = now() - INTERVAL '45 days' WHERE id = v_a_end_45d;

  INSERT INTO next_actions (id, session_id, action, owner_id, due_on) VALUES
    ('62000000-0000-4000-8000-000000000001', v_ses_held, 'Share revised dealer margin sheet', v_f_1a, CURRENT_DATE + 5),
    ('62000000-0000-4000-8000-000000000002', v_ses_held, 'Introduce two Maharashtra co-ops',  v_mentor_a, CURRENT_DATE + 7),
    ('62000000-0000-4000-8000-000000000003', v_ses_spec, 'Upload signed pilot letter draft',  v_f_1b, CURRENT_DATE + 4)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO data_requests (id, person_id, type, detail, status, due_on) VALUES
    ('92000000-0000-4000-8000-000000000001', v_f_1a, 'export', 'Requesting a copy of my mentoring records.', 'open', CURRENT_DATE + 30)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO audit_log (id, actor_id, action, record_type, record_id, occurred_at) VALUES
    ('93000000-0000-4000-8000-000000000001', v_admin, 'seed_loaded', 'system', NULL, now())
  ON CONFLICT (id) DO NOTHING;
END
$$;
