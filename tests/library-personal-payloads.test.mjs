import assert from "node:assert/strict";
import test from "node:test";
import { isLibraryProfile, isShelfList, confirmsShelfChange } from "../lib/library-personal-payloads.ts";

test("malformed profile and shelf data cannot enter the account UI", () => {
  assert.equal(isLibraryProfile({language:"hy",avatar:"🦊"}),true);
  for (const invalid of [null, {}, {language:"xx",avatar:"🦊"}, {language:"en",avatar:3}])
    assert.equal(isLibraryProfile(invalid),false);
  assert.equal(isShelfList([]),true);
  assert.equal(isShelfList([{book_id:"book",status:"reading",liked:true}]),true);
  for (const invalid of [null, {}, [null], [{book_id:"book",status:"wrong",liked:false}], [{book_id:"book",status:"read",liked:"false"}]])
    assert.equal(isShelfList(invalid),false);
});
test("shelf writes require the expected book and requested values", () => {
  const row={book_id:"book",status:"reading",liked:true};
  assert.equal(confirmsShelfChange(row,"book",{liked:true}),true);
  assert.equal(confirmsShelfChange(row,"book",{status:"reading"}),true);
  assert.equal(confirmsShelfChange(null,"book",{liked:true}),false);
  assert.equal(confirmsShelfChange(row,"other",{liked:true}),false);
  assert.equal(confirmsShelfChange(row,"book",{liked:false}),false);
  assert.equal(confirmsShelfChange(row,"book",{status:"read"}),false);
});
