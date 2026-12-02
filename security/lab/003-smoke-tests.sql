-- Run against the disposable VYTRIA security lab only.
-- All inserted test records are rolled back.

begin;
do $test$
declare
  v_account uuid;
  v_post uuid;
  v_attempts integer;
  v_locked timestamptz;
  v_unique_ok boolean := false;
begin
  insert into public.ic_community_accounts default values returning id into v_account;
  for i in 1..5 loop
    select failed_attempts, locked_until into v_attempts, v_locked
    from public.vytria_increment_community_failed_attempts(v_account);
  end loop;
  if v_attempts <> 5 or v_locked is null or v_locked <= clock_timestamp() then
    raise exception 'FAIL: failed-login lockout did not trigger at five attempts';
  end if;

  if not public.vytria_consume_rate_limit('lab-test-bucket',2,60) then
    raise exception 'FAIL: first rate-limit request rejected';
  end if;
  if not public.vytria_consume_rate_limit('lab-test-bucket',2,60) then
    raise exception 'FAIL: second rate-limit request rejected';
  end if;
  if public.vytria_consume_rate_limit('lab-test-bucket',2,60) then
    raise exception 'FAIL: third rate-limit request was not blocked';
  end if;

  insert into public.ic_community_posts(session_id) values ('lab-session-00000001') returning id into v_post;
  insert into public.ic_community_follows(post_id,session_id) values(v_post,'lab-session-00000002');
  begin
    insert into public.ic_community_follows(post_id,session_id) values(v_post,'lab-session-00000002');
  exception when unique_violation then v_unique_ok := true;
  end;
  if not v_unique_ok then raise exception 'FAIL: duplicate follow was accepted'; end if;

  v_unique_ok := false;
  insert into public.ic_community_reports(post_id,reporter_session_id,reason)
    values(v_post,'lab-session-00000003','test report');
  begin
    insert into public.ic_community_reports(post_id,reporter_session_id,reason)
      values(v_post,'lab-session-00000003','duplicate report');
  exception when unique_violation then v_unique_ok := true;
  end;
  if not v_unique_ok then raise exception 'FAIL: duplicate report was accepted'; end if;

  if has_function_privilege('anon','public.vytria_consume_rate_limit(text,integer,integer)','EXECUTE') then
    raise exception 'FAIL: anon can execute rate-limit RPC';
  end if;
  if not has_function_privilege('service_role','public.vytria_consume_rate_limit(text,integer,integer)','EXECUTE') then
    raise exception 'FAIL: service_role cannot execute rate-limit RPC';
  end if;
  if has_table_privilege('anon','public.ic_security_rate_limits','SELECT') then
    raise exception 'FAIL: anon can read rate-limit table';
  end if;
end;
$test$;
rollback;
