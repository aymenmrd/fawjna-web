"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {aggregate,writeSheet,HEAD}=require("../scripts/sheets-report.cjs");
test("Sheets report exports only aggregate metrics, not tenant IDs, contacts, fee amounts or names",async()=>{
 const workspace=JSON.stringify({groups:[{name:"private class"}],students:[{name:"private student",parentPhone:"+213555123400"}],payments:[{amount:7581}]});
 const rows=Array.from({length:5},()=>({workspace,email:"private@example.invalid"}));
 assert.deepEqual(aggregate(rows.slice(0,4)),Array(4).fill("غير متاح"));
 assert.deepEqual(aggregate(rows),[5,5,5,1]);
 const request=async(url,opts)=>{
  assert.equal(new URL(url).hostname,"sheets.googleapis.com");
  assert.equal(new URL(url).searchParams.get("valueInputOption"),"RAW");
  assert.equal(opts.method,"PUT");
  assert.deepEqual(JSON.parse(opts.body).values,[HEAD,[5,5,5,1]]);
  assert.doesNotMatch(opts.body,/private|7581|213555/);
  return new Response(JSON.stringify({updatedCells:8}));
 };
 assert.equal(await writeSheet({id:"synthetic-sheet-id-0001",token:"test-only",values:[HEAD,aggregate(rows)],request}),8);
});
