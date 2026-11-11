-- The runner verifies the full frozen snapshot and locks the table first.
declare n number;
begin
  if nvl(sys_context('USERENV','CLIENT_IDENTIFIER'),'~') != 'SNS_QREG_ROLLBACK' then
    raise_application_error(-20999,'REGISTRY_ROLLBACK_REQUIRES_VERIFIED_RUNNER');
  end if;
  select count(*) into n from user_dependencies where referenced_name='RRL_SNS_QUANTITY_ORIGIN';
  if n != 0 then raise_application_error(-20999,'REGISTRY_DEPENDENCIES_EXIST'); end if;
  execute immediate 'drop table RRL_SNS_QUANTITY_ORIGIN';
end;
/
