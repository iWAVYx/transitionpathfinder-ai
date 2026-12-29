select count(*)::int as verified
from public.document_registration_completion_receipts r
join public.document_summary_completion_receipts s on s.job_id=r.summary_job_id and s.document_id=r.document_id and s.student_id=r.student_id and s.actor_id=r.actor_id and s.object_id=r.object_id and s.object_version=r.object_version and s.content_sha256=r.content_sha256 and s.storage_path=r.storage_path
join public.document_capacity_summary_settlements c on c.operation_id=r.operation_id and c.summary_operation_id=s.operation_id and c.summary_job_id=r.summary_job_id
join public.document_operation_leases a on a.operation_id=r.operation_id and a.actor_id=r.actor_id and a.operation_kind='register' and a.state='completed'
join public.document_operation_leases w on w.operation_id=s.operation_id and w.actor_id=r.actor_id and w.operation_kind='summary' and w.state='completed'
join public.ai_jobs j on j.id=r.summary_job_id and j.student_id=r.student_id and j.triggered_by_user_id=r.actor_id and j.status='completed' and j.attempts=1 and j.job_type='document_summary'
join storage.objects o on o.id=r.object_id and o.version=r.object_version and o.bucket_id='student-documents' and o.name=r.storage_path and o.owner_id=r.actor_id::text
where r.disposition='clean_queued' and r.actor_id=$1 and r.student_id=$2 and r.attempt_id=$3 and r.document_id=$4 and r.object_id=$5 and r.object_version=$6 and r.summary_job_id=$7 and r.content_sha256=$8 and r.review_context_sha256=$9 and r.storage_path=$10
and j.locked_at is null
and j.result_payload->>'_prompt_version'='verified-document-summary-v1'
and j.result_payload->'_source'=jsonb_build_object('document_id',r.document_id,'object_id',r.object_id,'object_version',r.object_version,'content_sha256',r.content_sha256)
and length(trim(j.result_payload->>'_disclaimer'))>0
and (select count(*) from jsonb_object_keys(j.result_payload))=10
and (select bool_and(case when jsonb_typeof(j.result_payload->k)='array' then jsonb_array_length(j.result_payload->k)<=12 else false end)
from unnest(array['key_findings','strengths_identified','needs_identified','goals_identified','important_dates','missing_information','recommended_followups']) k)
and (select count(*)>0 and bool_and(jsonb_typeof(v)='string' and length(btrim(v#>>'{}')) between 1 and 1500)
from jsonb_each(j.result_payload) e(k,items) cross join lateral jsonb_array_elements(case when jsonb_typeof(items)='array' then items else '[]'::jsonb end) v)
and encode(sha256(convert_to(concat_ws('|',r.actor_id,r.student_id,r.attempt_id,r.review_context_sha256,r.object_id,r.object_version,r.document_id,j.id),'UTF8')),'hex')=$11
