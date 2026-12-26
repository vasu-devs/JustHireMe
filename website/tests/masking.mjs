import assert from "node:assert/strict";
import test from "node:test";
import { prepareRequest } from "../src/jobs/generation.js";

test("names are hidden as whole words and come back unchanged", () => {
  const { source, restore } = prepareRequest({ role:{ title:"Artificial Intelligence Lead", company:"Acme" },
    profile:{ full_name:"Riya Sharma", email:"riya@example.org", phone:"+91 98765 43210", portfolio:"" }, contact:{ name:"Art Cole" },
    text:"Hi Art,\nI wrote an Article on Artificial intelligence.\nCall +91 98765 43210 or riya@example.org\nRiya\nRiya Sharma" });
  for (const hidden of ["Riya", "Sharma", "98765", "example.org", "Hi Art"]) assert.ok(!source.includes(hidden), hidden);
  assert.match(source, /Artificial Intelligence Lead at Acme/);
  assert.match(source, /an Article on Artificial intelligence/);
  assert.match(restore(source, source), /Hi Art,\nI wrote an Article on Artificial intelligence\.\nCall \+91 98765 43210 or riya@example\.org\nRiya\nRiya Sharma$/);
});
