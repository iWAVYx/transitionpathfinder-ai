WITH unfinished_text AS MATERIALIZED (
 SELECT c.* FROM public.document_text_extraction_capacity c WHERE NOT EXISTS(SELECT 1 FROM public.document_text_save_completions s WHERE s.operation_id=c.operation_id AND s.state='completed')
), capacities AS MATERIALIZED (
 SELECT r.*,l.operation_id IS NOT NULL AND l.operation_kind=r.producer_kind AND l.actor_id=r.actor_id AS producer_matches,
  COALESCE(p.released_units,0) AS registered,COALESCE(x.released_units,0) AS rescanned,COALESCE(a.released_units,0) AS applied,
  COALESCE(n.released_units,0) AS reconciled,CASE WHEN s.operation_id IS NULL THEN 0 ELSE 1 END AS summarized,
  n.operation_id IS NULL OR (n.released_units=1 AND n.outcome='no_save_confirmed' AND l.operation_kind='apply' AND l.state='needs_review') AS no_save_matches,
  r.summary_job_id IS NULL OR (j.id IS NOT NULL AND j.job_type='document_summary') AS job_matches,
  r.summary_operation_id IS NULL OR (w.operation_id IS NOT NULL AND w.operation_kind='summary' AND w.actor_id=r.actor_id AND r.summary_job_id IS NOT NULL) AS worker_matches
 FROM public.document_capacity_reservations r
 LEFT JOIN public.document_operation_leases l USING(operation_id)
 LEFT JOIN public.document_capacity_registration_settlements p USING(operation_id)
 LEFT JOIN public.document_capacity_rescan_settlements x USING(operation_id)
 LEFT JOIN public.document_apply_capacity_settlements a USING(operation_id)
 LEFT JOIN public.document_capacity_summary_settlements s USING(operation_id)
 LEFT JOIN public.document_apply_no_save_reconciliations n USING(operation_id)
 LEFT JOIN public.ai_jobs j ON j.id=r.summary_job_id
 LEFT JOIN public.document_operation_leases w ON w.operation_id=r.summary_operation_id
), accounted AS MATERIALIZED (
 SELECT *,reserved_units-registered-rescanned-applied-reconciled-summarized AS remaining,
  producer_matches AND no_save_matches AND job_matches AND worker_matches
   AND reserved_units=CASE WHEN producer_kind='apply' THEN 1 ELSE 2 END AND producer_kind IN('register','rescan','apply')
   AND registered BETWEEN 0 AND 2 AND rescanned BETWEEN 0 AND 2 AND applied BETWEEN 0 AND 1 AND reconciled BETWEEN 0 AND 1
   AND (registered=0 OR producer_kind='register') AND (rescanned=0 OR producer_kind='rescan')
   AND (applied+reconciled=0 OR producer_kind='apply') AND (summarized=0 OR (reserved_units=2 AND summary_job_id IS NOT NULL AND summary_operation_id IS NOT NULL))
   AND (producer_kind<>'apply' OR (summary_job_id IS NULL AND summary_operation_id IS NULL))
   AND reserved_units-registered-rescanned-applied-reconciled-summarized BETWEEN 0 AND reserved_units AS consistent
 FROM capacities
), jobs AS MATERIALIZED (
 SELECT j.status,r.operation_id IS NOT NULL AS counted,r.summary_operation_id
 FROM public.ai_jobs j LEFT JOIN public.document_capacity_reservations r ON r.summary_job_id=j.id WHERE j.job_type='document_summary'
), leases AS MATERIALIZED (
 SELECT l.*,n.operation_id IS NOT NULL AND n.released_units=1 AND n.outcome='no_save_confirmed' AND l.operation_kind='apply' AND l.state='needs_review' AS reconciled_no_save
 FROM public.document_operation_leases l LEFT JOIN public.document_apply_no_save_reconciliations n USING(operation_id)
), totals AS (
 SELECT (SELECT count(*) FROM unfinished_text) AS text_units,
  (SELECT count(*) FROM unfinished_text WHERE state='active') AS text_active,
  (SELECT count(*) FROM unfinished_text WHERE state='needs_review') AS text_held,
  (SELECT count(*) FROM leases WHERE state='active') AS active,
  (SELECT count(*) FROM leases WHERE state='needs_review' AND NOT reconciled_no_save) AS held,
  (SELECT count(*) FROM leases WHERE reconciled_no_save) AS reconciled,
  (SELECT count(*) FROM leases l WHERE l.state IN('active','needs_review') AND NOT l.reconciled_no_save AND NOT EXISTS(SELECT 1 FROM accounted r WHERE r.operation_id=l.operation_id OR r.summary_operation_id=l.operation_id)) AS uncounted_leases,
  (SELECT count(*) FROM accounted WHERE consistent IS DISTINCT FROM true) AS conflicts,
  (SELECT COALESCE(sum(remaining),0) FROM accounted) AS remaining,
  (SELECT count(*) FROM accounted WHERE reserved_units=2 AND summary_job_id IS NULL AND summarized=0 AND remaining>0) AS promised,
  (SELECT count(*) FROM jobs WHERE status='queued') AS queued,
  (SELECT count(*) FROM jobs WHERE status='queued' AND counted AND summary_operation_id IS NULL) AS queued_counted,
  (SELECT count(*) FROM jobs WHERE status='processing') AS processing,
  (SELECT count(*) FROM jobs WHERE status IS DISTINCT FROM 'completed' AND NOT counted) AS uncovered_jobs,
  (SELECT count(*) FROM jobs WHERE status IS NULL OR status NOT IN('queued','processing','needs_review','completed','failed')) AS unknown_states,
  (SELECT count(*) FROM jobs WHERE status='queued' AND summary_operation_id IS NOT NULL) AS queued_claim_conflicts,
  (SELECT count(*) FROM jobs WHERE status IS DISTINCT FROM 'completed') AS unfinished_jobs
)
SELECT (select paused from public.document_operation_control where singleton) as paused,
 remaining,unfinished_jobs,queued,
 (remaining=0 AND promised=0 AND active=0 AND held=0 AND conflicts=0 AND text_units=0 AND uncounted_leases=0 AND queued=0 AND processing=0 AND uncovered_jobs=0 AND unknown_states=0 AND queued_claim_conflicts=0 AND unfinished_jobs=0
 AND NOT EXISTS (select from public.document_upload_attempts where state is distinct from 'registered')) as drained FROM totals