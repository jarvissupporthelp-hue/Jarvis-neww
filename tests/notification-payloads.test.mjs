import assert from "node:assert/strict";
import test from "node:test";
import {readNotificationConfirmation,readNotificationList} from "../lib/foundation/notification-payloads.ts";
const id="20000000-0000-4000-8000-000000000001",other="20000000-0000-4000-8000-000000000002",readAt="2026-12-25T00:00:00.000Z";
const notice={id,type:"welcome",readAt:null};
test("notification list keeps real empty and populated data but rejects malformed or duplicate records",()=>{
  assert.deepEqual(readNotificationList([]),[]);
  assert.deepEqual(readNotificationList([notice,{...notice,id:other,readAt}]),[notice,{...notice,id:other,readAt}]);
  for(const invalid of [null,[null],[notice,notice],[{...notice,id:"bad"}],[{...notice,type:null}],[{...notice,readAt:"invalid"}]]) assert.equal(readNotificationList(invalid),null);
});
test("mark-read acknowledgement requires the requested ID and saved timestamp",()=>{
  assert.deepEqual(readNotificationConfirmation({id,readAt},id),{id,readAt});
  for(const invalid of [null,{}, {id,readAt:null},{id,readAt:"bad"},{id:other,readAt}]) assert.equal(readNotificationConfirmation(invalid,id),null);
});
