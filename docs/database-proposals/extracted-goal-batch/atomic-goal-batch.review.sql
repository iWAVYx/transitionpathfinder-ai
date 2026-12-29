-- Separate review draft 26. No canonical migration or hosted authorization.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF to_regprocedure('public.create_student_planning_record(text,uuid,uuid,uuid,jsonb)') IS NULL
 OR to_regprocedure('public.resolve_channel_record_creation(uuid,uuid,uuid,uuid,uuid)') IS NULL
 THEN RAISE EXCEPTION 'Reviewed planning creation and full channel boundary required.';END IF;
END $$;
CREATE TABLE public.extracted_goal_batches(
 request_id uuid PRIMARY KEY,actor_id uuid NOT NULL,student_id uuid NOT NULL,
 state text NOT NULL CHECK(state IN('pending','committed','cancelled')),
 goal_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
 CHECK(cardinality(goal_ids)<=20),CHECK(state<>'committed'OR cardinality(goal_ids)>0)
);
ALTER TABLE public.extracted_goal_batches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.extracted_goal_batches FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.save_extracted_goal_batch(_actor uuid,_student uuid,_request uuid,_goals jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE input jsonb;fields jsonb;created jsonb;saved jsonb;rows jsonb:='[]';ids uuid[]:=ARRAY[]::uuid[];record_id uuid;receipt public.extracted_goal_batches%ROWTYPE;
BEGIN
 IF _actor IS NULL OR _actor IS DISTINCT FROM auth.uid()OR _student IS NULL OR _request IS NULL OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Invalid reviewed goal request.' USING ERRCODE='42501';END IF;
 IF _goals IS NULL OR jsonb_typeof(_goals)<>'array' THEN RAISE EXCEPTION 'Review the goals before saving.' USING ERRCODE='22023';END IF;
 IF jsonb_array_length(_goals)NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Choose between one and twenty goals.' USING ERRCODE='22023';END IF;
 -- Validate the entire batch before reserving any identity or starting goal writes.
 FOR input IN SELECT value FROM jsonb_array_elements(_goals)LOOP
  IF jsonb_typeof(input)<>'object'THEN RAISE EXCEPTION 'Invalid reviewed goal.' USING ERRCODE='22023';END IF;
  IF EXISTS(SELECT FROM jsonb_object_keys(input)k WHERE k NOT IN('title','category','description','measurable_criteria'))
   OR EXISTS(SELECT FROM jsonb_each(input)e WHERE jsonb_typeof(value)NOT IN('string','null'))
   OR coalesce(length(btrim(input->>'title')),0)NOT BETWEEN 1 AND 200
   OR coalesce(input->>'category','')NOT IN('academic','life-skills','career','college','transportation','communication','general')
   OR length(input->>'description')>2000 OR length(input->>'measurable_criteria')>1000
   THEN RAISE EXCEPTION 'Invalid reviewed goal values.' USING ERRCODE='22023';END IF;
 END LOOP;
 PERFORM pg_advisory_xact_lock(824624,hashtext(_request::text));
 PERFORM pg_advisory_xact_lock_shared(824602,hashtext(_actor::text));
 PERFORM public.lock_internal_document_producer_authority(_actor,_student);
 IF EXISTS(SELECT FROM public.extracted_goal_batches WHERE request_id=_request)THEN RAISE EXCEPTION 'Check the earlier goal save before continuing.' USING ERRCODE='40001';END IF;
 INSERT INTO public.extracted_goal_batches(request_id,actor_id,student_id,state)VALUES(_request,_actor,_student,'pending')RETURNING * INTO receipt;
 IF receipt.request_id IS DISTINCT FROM _request OR receipt.actor_id IS DISTINCT FROM _actor OR receipt.student_id IS DISTINCT FROM _student OR receipt.state IS DISTINCT FROM 'pending' OR cardinality(receipt.goal_ids)IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'Goal request could not be confirmed.';END IF;
 FOR input IN SELECT value FROM jsonb_array_elements(_goals)LOOP
  record_id:=gen_random_uuid();
  fields:=jsonb_build_object('title',btrim(input->>'title'),'category',input->>'category','description',nullif(input->>'description',''),'measurable_criteria',nullif(input->>'measurable_criteria',''));
  created:=public.create_student_planning_record('goals',_student,_actor,record_id,fields);
  saved:=created->'row';
  IF created->>'schema'IS DISTINCT FROM 'planning-record-create-v1' OR created->>'actor_id'IS DISTINCT FROM _actor::text OR created->>'student_id'IS DISTINCT FROM _student::text OR created->>'record_id'IS DISTINCT FROM record_id::text OR created->>'kind'IS DISTINCT FROM 'goals'
  OR saved IS NULL OR NOT(saved@>(fields||jsonb_build_object('id',record_id,'student_id',_student,'created_by',_actor,'status','not-started','target_date',NULL))) THEN RAISE EXCEPTION 'A reviewed goal could not be confirmed.';END IF;
  ids:=array_append(ids,record_id);rows:=rows||jsonb_build_array(saved);
 END LOOP;
 IF cardinality(ids)IS DISTINCT FROM jsonb_array_length(_goals)OR(SELECT count(DISTINCT id)FROM unnest(ids)id)<>cardinality(ids)THEN RAISE EXCEPTION 'Goal batch could not be confirmed.';END IF;
 UPDATE public.extracted_goal_batches SET state='committed',goal_ids=ids WHERE request_id=_request AND actor_id=_actor AND student_id=_student AND state='pending' RETURNING * INTO receipt;
 IF receipt.request_id IS DISTINCT FROM _request OR receipt.state IS DISTINCT FROM 'committed'OR receipt.goal_ids IS DISTINCT FROM ids THEN RAISE EXCEPTION 'Goal batch outcome could not be confirmed.';END IF;
 RETURN jsonb_build_object('schema','extracted-goal-batch-v1','actor_id',_actor,'student_id',_student,'request_id',_request,'inserted',cardinality(ids),'goals',rows);
END $$;
CREATE FUNCTION public.resolve_extracted_goal_batch(_actor uuid,_student uuid,_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE receipt public.extracted_goal_batches%ROWTYPE;remaining integer;
BEGIN
 IF _actor IS NULL OR _actor IS DISTINCT FROM auth.uid()OR _student IS NULL OR _request IS NULL OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Invalid goal recovery request.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(824624,hashtext(_request::text));
 PERFORM pg_advisory_xact_lock_shared(824602,hashtext(_actor::text));
 PERFORM public.lock_internal_document_producer_authority(_actor,_student);
 SELECT * INTO receipt FROM public.extracted_goal_batches WHERE request_id=_request;
 IF NOT FOUND THEN INSERT INTO public.extracted_goal_batches(request_id,actor_id,student_id,state)VALUES(_request,_actor,_student,'cancelled')RETURNING * INTO receipt;END IF;
 IF receipt.request_id IS DISTINCT FROM _request OR receipt.actor_id IS DISTINCT FROM _actor OR receipt.student_id IS DISTINCT FROM _student OR receipt.state NOT IN('committed','cancelled')THEN RAISE EXCEPTION 'The earlier goal request cannot be confirmed.' USING ERRCODE='42501';END IF;
 SELECT count(*)::integer INTO remaining FROM public.goals WHERE id=ANY(receipt.goal_ids)AND student_id=_student;
 RETURN jsonb_build_object('schema','extracted-goal-batch-outcome-v1','actor_id',_actor,'student_id',_student,'request_id',_request,'state',receipt.state,'saved_count',cardinality(receipt.goal_ids),'remaining_count',remaining);
END $$;
REVOKE ALL ON FUNCTION public.save_extracted_goal_batch(uuid,uuid,uuid,jsonb),public.resolve_extracted_goal_batch(uuid,uuid,uuid)FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.save_extracted_goal_batch(uuid,uuid,uuid,jsonb),public.resolve_extracted_goal_batch(uuid,uuid,uuid)TO authenticated;
COMMIT;
