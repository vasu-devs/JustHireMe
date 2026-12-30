import test from "node:test";
import assert from "node:assert/strict";
import { pointsIn, writingReview, suggestion, revisedText } from "../src/jobs/revision.js";
import { sponsoredWrite, tooLong } from "../src/jobs/sponsored.js";
import { generate } from "../src/jobs/generation.js";

const line = "Built reports for 12 operators.";
const draft = {kind:"Résumé", text:"Riya Sharma\r\nExperience\r\n• "+line+"\r\n• Private detail\r\n— "+line+"  \r\n",
  profile:{full_name:"Riya Sharma"}, contact:{}, role:{title:"Analyst",company:"Rail",description:"Build reports.\nExperience with Excel."}};

test("editing a single point leaves other jobs and line endings intact, even for duplicate points", () => {
  const points=pointsIn(draft.text);
  assert.equal(points.length,3);
  const review=writingReview(draft,true,points[2]);
  assert.doesNotMatch(review.source,/Sharma|Riya|Private detail/);
  assert.equal(review.source.split(line).length,2);
  assert.equal(review.kind,"Résumé bullet");
  const answer=suggestion(review,"• Wrote reports for 12 operators.");
  assert.equal(revisedText(review,answer),draft.text.replace("— Built","— Wrote"));
  assert.throws(()=>suggestion(review,"• "+line),/No change suggested/);
  for (const bad of ["Saved 100 hours.","First point\nSecond point","[[PRIVATE_99]]","• "]) assert.throws(()=>suggestion(review,bad));
});

test("a personal connection can also improve one point without changing providers",async()=>{
  const review=writingReview(draft,false,pointsIn(draft.text)[0]);
  let seen;
  const output=await generate({provider:"openai",model:"example",key:"example-only"},review.kind,review.source,null,
    async (url,opts)=>{seen=[url,JSON.parse(opts.body).messages];return Response.json({choices:[{finish_reason:"stop",message:{content:line}}]});});
  assert.equal(seen[0],"https://api.openai.com/v1/chat/completions");
  assert.match(seen[1][0].content,/selected résumé bullet/);
  assert.equal(seen[1][1].content,review.source);
  assert.equal(output,line);
});

const measured = { ...draft, text:"• Raised completion by 14% across 1,200 orders." };
const reviewPoint = writingReview(measured,true,pointsIn(measured.text)[0]);

test("one bullet can keep both metrics while changing the wording and order",()=>{
  const answer="Across 1200 orders, raised completion by 14%.";
  assert.equal(suggestion(reviewPoint,answer),answer);
});

test("a dropped number, lost percentage or duplicate number leaves the original bullet intact",()=>{
  for (const answer of ["Raised completion.", "Raised completion by 14 across 1,200 orders.",
    "Raised completion by 14% across 1200 orders and 1200 customers."]) {
    assert.throws(()=>suggestion(reviewPoint,answer),/numbers and percentages/);
    assert.equal(reviewPoint.original,measured.text);
  }
});

test("only the approved source and task go to our origin, never cookies or a personal key",async()=>{
  const review=writingReview(draft,true);
  const source=review.source.replace("Private detail","redacted");
  assert.doesNotMatch(source,/Riya|Sharma/);
  const value=await sponsoredWrite(review.kind,source,undefined, async (url,opts)=>{
    assert.equal(url,"/api/assist");
    assert.deepEqual(JSON.parse(opts.body),{kind:draft.kind,source});
    assert.equal(opts.credentials,"omit");
    assert.equal(opts.redirect,"error");
    assert.equal(opts.referrerPolicy,"no-referrer");
    assert.deepEqual(opts.headers,{"Content-Type":"application/json"});
    return Response.json({text:"[[PRIVATE_1]]\nA new draft."});
  });
  assert.equal(suggestion({...review,source},value),"Riya Sharma\nA new draft.");
  assert.throws(()=>suggestion(review,"  "),/empty/);
  assert.throws(()=>suggestion({...review,source:source.replaceAll("[[PRIVATE_1]]","")},value),/unresolved/);
});

test("multibyte or invalid input and budget failures cannot silently drop text or retry",async()=>{
  const kind="Job requirement";
  assert.equal(tooLong(kind,"界".repeat(800)),false);
  assert.equal(tooLong(kind,"界".repeat(801)),true);
  let calls=0;
  const mock=async()=>{calls++;return Response.json({error:"secret provider error"},{status:429});};
  for(const [k,text] of [[kind,"界".repeat(801)],["other","hi"],[kind,"  "],[kind,null]]) await assert.rejects(sponsoredWrite(k,text,null,mock));
  assert.equal(calls,0);
  await assert.rejects(sponsoredWrite(kind,"SQL",null,mock), /free writing limit/);
  assert.equal(calls,1);
});
