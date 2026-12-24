import assert from "node:assert/strict";
import test from "node:test";
import { isReaderLoanList, confirmsRenewalAck, confirmsRefreshedLoan } from "../lib/reader-loan-payloads.ts";

const loan = {id:"20000000-0000-4000-8000-000000000001",title:"Fixture",borrowed_at:"2026-12-20T12:00:00.123456+00:00",due_on:"2027-01-02",returned_at:null,renewable:true};

test("reader loan history distinguishes empty from invalid and validates calendar dates and timestamps", () => {
  assert.equal(isReaderLoanList([]),true);
  assert.equal(isReaderLoanList([loan,{...loan,id:"20000000-0000-4000-8000-000000000002",borrowed_at:null,returned_at:"2026-12-24T10:00:00Z",renewable:false}]),true);
  for (const bad of [null, {}, [null], [loan,loan], [{...loan,due_on:"2026-02-30"}], [{...loan,borrowed_at:"invalid"}],
    [{...loan,returned_at:"2026-12-24T10:00:00Z"}], [{...loan,renewable:"true"}], [{...loan,title:null}]])
    assert.equal(isReaderLoanList(bad),false);
});

test("renewal requires an explicit acknowledgment and updated loan history", () => {
  for (const bad of [null, undefined, {}, {ok:false}, {ok:"true"}]) assert.equal(confirmsRenewalAck(bad),false);
  assert.equal(confirmsRenewalAck({ok:true}),true);
  assert.equal(confirmsRefreshedLoan(loan,[loan]),false);
  assert.equal(confirmsRefreshedLoan(loan,[]),false);
  assert.equal(confirmsRefreshedLoan(loan,[{...loan,due_on:"2027-01-16"}]),true);
  assert.equal(confirmsRefreshedLoan(loan,[{...loan,returned_at:"2026-12-24T10:00:00Z",renewable:false}]),true);
});
