-- Review draft 20. No hosted authority; package with BridgeForward callers.
BEGIN;
SET LOCAL search_path=pg_catalog;SET LOCAL lock_timeout='5s';SET LOCAL statement_timeout='30s';
DO $$ DECLARE item record;caller text;BEGIN
 FOR item IN SELECT * FROM(VALUES ('public.can_access_student(uuid,uuid)','c2dcc71ecab9bc4b982d7f81793da2aa'),('public.can_edit_student(uuid,uuid)','79b05b69377dd61a33938fe5ebb06fc7'),('public.is_partner_only(uuid)','47797991e8c4f44c7e8aa1bbcbc86b91'))expected(signature,body_hash)LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure(item.signature)AND md5(prosrc)=item.body_hash AND prosecdef AND proowner=current_user::regrole::oid)THEN RAISE EXCEPTION 'Exact explicit-access baseline required.' USING ERRCODE='55000';END IF;END LOOP;
 FOREACH caller IN ARRAY ARRAY['anon','authenticated','service_role']LOOP IF has_function_privilege(caller,'public.lock_internal_document_producer_authority(uuid,uuid)','EXECUTE')THEN RAISE EXCEPTION 'Authority helper must remain private.' USING ERRCODE='55000';END IF;END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.lock_internal_document_producer_authority(uuid,uuid)') AND md5(prosrc)='e690e7381ac2fc648aad398aac81d8c6' AND NOT prosecdef AND proowner=current_user::regrole::oid AND proconfig=ARRAY['search_path=pg_catalog'])
 OR to_regprocedure('public.apply_membership_sharing_change(uuid,uuid,text,uuid,uuid,jsonb,jsonb,text)') IS NULL THEN RAISE EXCEPTION 'Reviewed authority and preceding drafts required.' USING ERRCODE='55000';END IF;
END;$$;
CREATE TABLE public.bridgeforward_write_receipts(request_id uuid PRIMARY KEY,actor_id uuid NOT NULL,student_id uuid NOT NULL,operation text NOT NULL,target_id uuid,input_hash text NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp());
ALTER TABLE public.bridgeforward_write_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bridgeforward_write_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.guard_bridgeforward_revision()RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 -- Student deletion can null a preferred option immediately before the fit row
 -- itself cascades. Only that exact referential action may outlive its parent.
 IF TG_OP='UPDATE' AND TG_TABLE_NAME='high_school_fit_reviews' AND pg_trigger_depth()>1
 AND NOT EXISTS(SELECT 1 FROM public.students WHERE id=NEW.student_id)
 AND to_jsonb(NEW)->>'preferred_option_id' IS NULL AND to_jsonb(OLD)->>'preferred_option_id' IS NOT NULL
 AND(to_jsonb(NEW)-ARRAY['preferred_option_id','updated_at'])=(to_jsonb(OLD)-ARRAY['preferred_option_id','updated_at']) THEN RETURN NEW;END IF;
 PERFORM public.lock_internal_document_producer_authority(auth.uid(),NEW.student_id);
 IF TG_OP='INSERT' AND NEW.created_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Current creator required.' USING ERRCODE='42501';END IF;
 IF TG_OP='UPDATE' AND(NEW.id IS DISTINCT FROM OLD.id OR NEW.student_id IS DISTINCT FROM OLD.student_id OR NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_at IS DISTINCT FROM OLD.created_at) THEN RAISE EXCEPTION 'Record identity changed.' USING ERRCODE='42501';END IF;
 NEW.updated_at:=CASE WHEN TG_OP='UPDATE' THEN greatest(clock_timestamp(),OLD.updated_at+interval '1 microsecond') ELSE clock_timestamp() END;
 RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION public.guard_bridgeforward_revision() FROM PUBLIC,anon,authenticated,service_role;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.bridgeforward_profiles FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER zz_bridgeforward_revision BEFORE INSERT OR UPDATE ON public.bridgeforward_profiles FOR EACH ROW EXECUTE FUNCTION public.guard_bridgeforward_revision();
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.high_school_options FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER zz_bridgeforward_revision BEFORE INSERT OR UPDATE ON public.high_school_options FOR EACH ROW EXECUTE FUNCTION public.guard_bridgeforward_revision();
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.high_school_fit_reviews FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER zz_bridgeforward_revision BEFORE INSERT OR UPDATE ON public.high_school_fit_reviews FOR EACH ROW EXECUTE FUNCTION public.guard_bridgeforward_revision();
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.bridgeforward_readiness_snapshots FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER zz_bridgeforward_revision BEFORE INSERT OR UPDATE ON public.bridgeforward_readiness_snapshots FOR EACH ROW EXECUTE FUNCTION public.guard_bridgeforward_revision();
CREATE FUNCTION public.apply_bridgeforward_write(_request uuid,_actor uuid,_student uuid,_operation text,_target uuid,_expected timestamptz,_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $write$
DECLARE receipt public.bridgeforward_write_receipts%ROWTYPE;fingerprint text;table_name text;allowed text[];old_row jsonb;saved jsonb;full_row jsonb;columns text;assignments text;field record;found_id uuid;version_number integer;profile jsonb;review jsonb;voice jsonb;schools text;count_rows integer;
BEGIN
 IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM _actor OR _request IS NULL OR _student IS NULL OR _target IS NULL OR jsonb_typeof(_patch) IS DISTINCT FROM 'object' OR _operation IS NULL OR _operation NOT IN('profile','option','option_delete','review','snapshot') OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Change could not be confirmed.' USING ERRCODE='42501';END IF;
 fingerprint:=encode(sha256(convert_to(jsonb_build_array(_actor,_student,_operation,_target,_expected,_patch)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended('tf.bridge.request:'||_request::text,0));
 SELECT * INTO receipt FROM public.bridgeforward_write_receipts WHERE request_id=_request;
 IF FOUND THEN
  IF receipt.actor_id IS DISTINCT FROM _actor OR receipt.input_hash IS DISTINCT FROM fingerprint THEN RAISE EXCEPTION 'Request already used.' USING ERRCODE='40001';END IF;
  PERFORM public.lock_internal_document_producer_authority(_actor,_student);
  RETURN jsonb_build_object('confirmed',true,'request_id',_request,'actor_id',_actor,'student_id',_student,'operation',_operation,'id',receipt.target_id,'replayed',true);
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('tf.bridge.student:'||_student::text,0));
 PERFORM public.lock_internal_document_producer_authority(_actor,_student);
 -- Block source writers (including the reviewed Student Voice writer) until the
 -- snapshot has read all inputs and saved its version in this transaction.
 IF _operation='snapshot' THEN PERFORM 1 FROM public.students WHERE id=_student FOR UPDATE;END IF;
 table_name:=CASE _operation WHEN 'profile' THEN 'bridgeforward_profiles' WHEN 'review' THEN 'high_school_fit_reviews' WHEN 'snapshot' THEN 'bridgeforward_readiness_snapshots' ELSE 'high_school_options' END;
 IF _operation IN('profile','review') THEN
  EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE student_id=$1 FOR UPDATE',table_name) INTO old_row USING _student;
 ELSE EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE id=$1 FOR UPDATE',table_name) INTO old_row USING _target;END IF;
 IF old_row IS NOT NULL AND(old_row->>'id' IS DISTINCT FROM _target::text OR old_row->>'student_id' IS DISTINCT FROM _student::text OR (old_row->>'updated_at')::timestamptz IS DISTINCT FROM _expected)
 OR old_row IS NULL AND _expected IS NOT NULL THEN RAISE EXCEPTION 'Saved record changed. Refresh before saving.' USING ERRCODE='40001';END IF;
 IF _operation='option_delete' THEN
  IF old_row IS NULL OR _patch<>'{}'::jsonb THEN RAISE EXCEPTION 'Loaded option required.' USING ERRCODE='40001';END IF;
  DELETE FROM public.high_school_options WHERE id=_target AND student_id=_student;GET DIAGNOSTICS count_rows=ROW_COUNT;
  IF count_rows<>1 OR EXISTS(SELECT 1 FROM public.high_school_options WHERE id=_target) THEN RAISE EXCEPTION 'Deletion not confirmed.' USING ERRCODE='40001';END IF;
 ELSIF _operation='snapshot' THEN
  IF old_row IS NOT NULL OR _target<>_request OR _patch<>'{}'::jsonb THEN RAISE EXCEPTION 'New snapshot request required.' USING ERRCODE='40001';END IF;
  SELECT to_jsonb(p) INTO profile FROM public.bridgeforward_profiles p WHERE student_id=_student;
  IF profile IS NULL THEN RAISE EXCEPTION 'Add a BridgeForward profile first.' USING ERRCODE='22023';END IF;
  SELECT to_jsonb(r) INTO review FROM public.high_school_fit_reviews r WHERE student_id=_student;
  SELECT coalesce(jsonb_object_agg(prompt_key,response_text),'{}'::jsonb) INTO voice FROM public.student_voice_responses WHERE student_id=_student AND age_band='middle';
  SELECT string_agg(school_name,', ' ORDER BY rank NULLS LAST,created_at,id) INTO schools FROM public.high_school_options WHERE student_id=_student;
  SELECT coalesce(max(version),0)+1 INTO version_number FROM public.bridgeforward_readiness_snapshots WHERE student_id=_student;
  full_row:=jsonb_build_object('id',_request,'student_id',_student,'created_by',_actor,'version',version_number,'created_at',clock_timestamp(),'updated_at',clock_timestamp(),'is_demo',false,'generated_by_ai',false,
   'student_snapshot',nullif(concat_ws(E'\n',CASE WHEN nullif(profile->>'interests','') IS NOT NULL THEN 'Interests: '||(profile->>'interests') END,CASE WHEN nullif(profile->>'favorite_subjects','')IS NOT NULL THEN 'Strong subjects: '||(profile->>'favorite_subjects') END,CASE WHEN nullif(profile->>'student_hopes_for_high_school','')IS NOT NULL THEN 'Hopes for high school: '||(profile->>'student_hopes_for_high_school') END),''),
   'strengths_and_interests',nullif(concat_ws(E'\n',nullif(profile->>'learning_strengths',''),nullif(profile->>'extracurricular_interests','')),''),
   'learning_supports',nullif(concat_ws(E'\n',CASE WHEN nullif(profile->>'subjects_needing_support','')IS NOT NULL THEN 'Subjects that need extra support: '||(profile->>'subjects_needing_support') END,CASE WHEN nullif(profile->>'executive_functioning_needs','')IS NOT NULL THEN 'Executive functioning: '||(profile->>'executive_functioning_needs') END,CASE WHEN nullif(profile->>'current_supports','')IS NOT NULL THEN 'Current supports: '||(profile->>'current_supports') END),''),
   'confidence_and_self_advocacy',coalesce(nullif(profile->>'social_emotional_support_needs',''),nullif(voice->>'ms-support',''),nullif(voice->>'support','')),
   'high_school_fit_considerations',nullif(concat_ws(E'\n',nullif(profile->>'preferred_school_environment',''),nullif(profile->>'high_school_options_considered',''),schools),''),
   'family_priorities',coalesce(review->>'family_priorities',profile->>'family_concerns'),'questions_for_school_team',review->>'questions_for_team',
   'suggested_next_steps','Bring this snapshot to the next PPT or transition meeting.',
   'before_high_school_checklist',jsonb_build_array(jsonb_build_object('item','Visit at least two high school options','done',false),jsonb_build_object('item','Talk with current case manager about transition supports','done',false),jsonb_build_object('item','Complete a middle-school Student Voice reflection','done',coalesce(length(btrim(voice->>'voice-meeting'))>0,false)),jsonb_build_object('item','Identify two adults the student can go to for support','done',false),jsonb_build_object('item','Build a simple weekly routine for homework + breaks','done',false)),
   'thirty_day_plan','[{"week":1,"focus":"Talk through interests, strengths, and worries together."},{"week":2,"focus":"Tour or research one high school option."},{"week":3,"focus":"Write 3 questions to ask the receiving school team."},{"week":4,"focus":"Update the BridgeForward profile with anything new."}]'::jsonb);
  INSERT INTO public.bridgeforward_readiness_snapshots SELECT (jsonb_populate_record(NULL::public.bridgeforward_readiness_snapshots,full_row)).* RETURNING to_jsonb(bridgeforward_readiness_snapshots) INTO saved;
  IF saved IS NULL OR NOT(saved @> (full_row-'updated_at')) THEN RAISE EXCEPTION 'Snapshot not confirmed.' USING ERRCODE='40001';END IF;
 ELSE
  IF _operation='profile' THEN allowed:=ARRAY['grade','current_school','district','interests','favorite_subjects','subjects_needing_support','learning_strengths','learning_challenges','executive_functioning_needs','social_emotional_support_needs','current_supports','extracurricular_interests','preferred_school_environment','high_school_options_considered','student_hopes_for_high_school','family_concerns','transportation_considerations'];
  ELSIF _operation='option' THEN allowed:=ARRAY['school_name','option_type','rank','school_size_environment','academic_fit_notes','support_services_notes','career_technical_notes','extracurricular_notes','accessibility_notes','transportation_notes','contact_info','pros','cons','notes'];
  ELSIF _operation='review' THEN allowed:=ARRAY['preferred_option_id','family_priorities','student_voice','questions_for_team','comparison_priorities'];
  END IF;
  IF _patch='{}'::jsonb OR _patch-allowed<>'{}'::jsonb THEN RAISE EXCEPTION 'Invalid fields.' USING ERRCODE='22023';END IF;
  FOR field IN SELECT key,value FROM jsonb_each(_patch) LOOP
   IF field.key='comparison_priorities' THEN IF jsonb_typeof(field.value) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid comparison priorities.' USING ERRCODE='22023';END IF;
   ELSIF field.key IN('grade','rank') THEN IF field.value<>'null'::jsonb AND(jsonb_typeof(field.value)IS DISTINCT FROM 'number' OR field.value::text !~ '^[0-9]+$') THEN RAISE EXCEPTION 'Invalid number.' USING ERRCODE='22023';END IF;
   ELSE IF field.value<>'null'::jsonb AND(jsonb_typeof(field.value)IS DISTINCT FROM 'string' OR length(field.value#>>'{}')>(CASE field.key WHEN 'current_school' THEN 160 WHEN 'district' THEN 160 WHEN 'interests' THEN 2000 WHEN 'favorite_subjects' THEN 1000 WHEN 'subjects_needing_support' THEN 1000 WHEN 'learning_strengths' THEN 2000 WHEN 'learning_challenges' THEN 2000 WHEN 'executive_functioning_needs' THEN 2000 WHEN 'social_emotional_support_needs' THEN 2000 WHEN 'current_supports' THEN 2000 WHEN 'extracurricular_interests' THEN 2000 WHEN 'preferred_school_environment' THEN 1000 WHEN 'high_school_options_considered' THEN 2000 WHEN 'student_hopes_for_high_school' THEN 2000 WHEN 'family_concerns' THEN 2000 WHEN 'transportation_considerations' THEN 1000 WHEN 'school_name' THEN 160 WHEN 'school_size_environment' THEN 500 WHEN 'academic_fit_notes' THEN 2000 WHEN 'support_services_notes' THEN 2000 WHEN 'career_technical_notes' THEN 2000 WHEN 'extracurricular_notes' THEN 2000 WHEN 'accessibility_notes' THEN 2000 WHEN 'transportation_notes' THEN 1000 WHEN 'contact_info' THEN 500 WHEN 'pros' THEN 2000 WHEN 'cons' THEN 2000 WHEN 'notes' THEN 2000 WHEN 'family_priorities' THEN 4000 WHEN 'student_voice' THEN 4000 WHEN 'questions_for_team' THEN 4000 ELSE 4000 END))THEN RAISE EXCEPTION 'Invalid text.' USING ERRCODE='22023';END IF;END IF;
  END LOOP;
  IF _patch?'grade' AND (_patch->>'grade')::int NOT BETWEEN 6 AND 8 OR _patch?'rank' AND (_patch->>'rank')::int NOT BETWEEN 0 AND 20 THEN RAISE EXCEPTION 'Invalid grade or rank.' USING ERRCODE='22023';END IF;
  IF _operation='option' AND(_patch?'school_name' AND coalesce(length(btrim(_patch->>'school_name')),0)=0 OR _patch?'option_type' AND coalesce(_patch->>'option_type','') NOT IN('neighborhood','magnet','technical','charter','specialized','alternative','private_ood','district_program')) THEN RAISE EXCEPTION 'Invalid school option.' USING ERRCODE='22023';END IF;
  IF _operation='review' AND _patch->>'preferred_option_id' IS NOT NULL THEN PERFORM 1 FROM public.high_school_options WHERE id=(_patch->>'preferred_option_id')::uuid AND student_id=_student FOR SHARE;IF NOT FOUND THEN RAISE EXCEPTION 'Preferred option belongs to another student.' USING ERRCODE='42501';END IF;END IF;
  IF old_row IS NULL THEN
   IF _target<>_request THEN RAISE EXCEPTION 'New record request identity required.' USING ERRCODE='40001';END IF;
   full_row:=jsonb_build_object('id',_target,'student_id',_student,'created_by',_actor,'created_at',clock_timestamp(),'updated_at',clock_timestamp(),'is_demo',false,'comparison_priorities','{}'::jsonb)||_patch;
   EXECUTE format('INSERT INTO public.%I SELECT (jsonb_populate_record(NULL::public.%I,$1)).* RETURNING to_jsonb(%I)',table_name,table_name,table_name) INTO saved USING full_row;
  ELSE
   SELECT string_agg(format('%I',key),','),string_agg(format('p.%I',key),',') INTO columns,assignments FROM jsonb_object_keys(_patch)key;
   EXECUTE format('UPDATE public.%I t SET (%s)=(SELECT %s FROM jsonb_populate_record(NULL::public.%I,$1)p) WHERE t.id=$2 AND t.student_id=$3 RETURNING to_jsonb(t)',table_name,columns,assignments,table_name) INTO saved USING _patch,_target,_student;
  END IF;
  IF saved IS NULL OR saved->>'id' IS DISTINCT FROM _target::text OR saved->>'student_id' IS DISTINCT FROM _student::text OR NOT(saved @> _patch) THEN RAISE EXCEPTION 'Save not confirmed.' USING ERRCODE='40001';END IF;
 END IF;
 INSERT INTO public.bridgeforward_write_receipts(request_id,actor_id,student_id,operation,target_id,input_hash)VALUES(_request,_actor,_student,_operation,_target,fingerprint);
 IF NOT EXISTS(SELECT 1 FROM public.bridgeforward_write_receipts WHERE request_id=_request AND input_hash=fingerprint AND actor_id=_actor) THEN RAISE EXCEPTION 'Receipt not confirmed.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('confirmed',true,'request_id',_request,'actor_id',_actor,'student_id',_student,'operation',_operation,'id',_target,'row',saved,'replayed',false);
END;$write$;
REVOKE ALL ON FUNCTION public.apply_bridgeforward_write(uuid,uuid,uuid,text,uuid,timestamptz,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.apply_bridgeforward_write(uuid,uuid,uuid,text,uuid,timestamptz,jsonb) TO authenticated;
CREATE FUNCTION public.resolve_bridgeforward_write(_request uuid,_actor uuid,_student uuid)RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE receipt public.bridgeforward_write_receipts%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM _actor OR _request IS NULL OR _student IS NULL THEN RAISE EXCEPTION 'Account identity required.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('tf.bridge.request:'||_request::text,0));
 SELECT * INTO receipt FROM public.bridgeforward_write_receipts WHERE request_id=_request;
 IF FOUND AND(receipt.actor_id IS DISTINCT FROM _actor OR receipt.student_id IS DISTINCT FROM _student)THEN RAISE EXCEPTION 'Request identity changed.' USING ERRCODE='42501';END IF;
 IF NOT FOUND THEN INSERT INTO public.bridgeforward_write_receipts(request_id,actor_id,student_id,operation,input_hash)VALUES(_request,_actor,_student,'cancelled','cancelled')RETURNING * INTO receipt;END IF;
 IF receipt.request_id IS DISTINCT FROM _request THEN RAISE EXCEPTION 'Resolution unconfirmed.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('request_id',_request,'actor_id',_actor,'student_id',_student,'resolved',true,'cancelled',receipt.operation='cancelled');
END;$$;
REVOKE ALL ON FUNCTION public.resolve_bridgeforward_write(uuid,uuid,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.resolve_bridgeforward_write(uuid,uuid,uuid) TO authenticated;
COMMIT;
