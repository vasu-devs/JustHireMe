import assert from "node:assert/strict";
import test from "node:test";
import {landingPages,publicPage,structuredJob} from "../server/discovery.js";
import {slugId} from "../src/jobs/publicLinks.js";
import {jobSlug,jobPath} from "../src/jobs/publicLinks.js";
import {prepareRequest,generate,providers,listModels} from "../src/jobs/generation.js";

const opening={provider:"greenhouse",source:"airbnb",id:"greenhouse:airbnb:8376045",
  location:"Paris, France",workplace:"Hybrid",commitment:"Full-time",company:"A&B",title:"Product <Designer>",
  url:"https://job-boards.greenhouse.io/airbnb/jobs/8376045",posted:"2026-12-11T00:00:00.000Z",
  description:'Build <b>tools</b> & test.\n</script><script>alert(1)</script>'};
const jobs=[opening,{...opening,stale:true,id:"greenhouse:airbnb:777",url:"https://job-boards.greenhouse.io/airbnb/jobs/777"},
  {...opening,url:"https://untrusted.example.org/job"}];
const now=Date.parse(opening.posted)+3600000;
const rows=landingPages(jobs);
const catalog={meta:{checked:opening.posted,retentionDays:7},index:async()=>rows.map(({description,...row})=>row),
  listing:async slug=>rows.find(row=>row.id===slugId(slug))};
const render=(query,at=now)=>publicPage(query,catalog,at);
test("only verified public roles have landing pages and sitemap entries",async()=>{
  assert.equal(rows.length,1);
  assert.ok((await render({view:"sitemap"})).body.includes(jobPath(opening)));
  const html=(await render({view:"job",slug:jobSlug(opening)})).body;
  assert.ok(html.includes('/#job/greenhouse%3Aairbnb%3A8376045'));
  assert.ok(html.includes("A&amp;B"));
  assert.doesNotMatch(html,/<script>alert/);
  const obj=JSON.parse(html.match(/ld\+json">(.*?)<\/script>/s)[1]);
  assert.equal(obj["@type"],"JobPosting");
  assert.equal(obj.jobLocation.address.addressCountry,"FR");
  assert.equal(obj.description.includes("<script>"),false);
  const listing=(await render({view:"directory"})).body;
  assert.ok(!listing.includes("JobPosting"));
  for (const page of [html, listing]) assert.doesNotMatch(page, /pageviews\.js|_vercel\/insights/);
  assert.match((await render({view:"rss"})).body,/A&amp;B/);
  for (const query of [{view:"job",slug:"unknown"},{view:"directory",number:"5000"}]){
    const response=await render(query);
    assert.equal(response.status,404);
    assert.match(response.body,/noindex/);
  }
  for (const location of ["Remote, France","Paris","USA","Paris / Madrid, Spain"])
    assert.deepEqual(structuredJob({...opening,location}),{});
  const sites=location=>[structuredJob({...opening,location}).jobLocation].flat().map(site=>site.address.addressLocality+" "+site.address.addressCountry);
  assert.deepEqual(sites("Paris, France / Madrid, Spain"),["Paris FR","Madrid ES"]);
  assert.deepEqual(sites("Bangalore, IND"),["Bengaluru IN"]);
  assert.deepEqual(sites("Austin, TX"),["Austin US"]);
});
test("a job link survives a renamed role, and ends when the listing does",async()=>{
  const renamed="some-older-title--"+jobSlug(opening).split("--")[1];
  assert.equal((await render({view:"job",slug:renamed})).status,undefined);
  assert.ok((await render({view:"job",slug:renamed})).body.includes('rel="canonical" href="https://justhireme.ai'+jobPath(opening)+'"'));
  const later=now+7*86400000;
  assert.equal((await render({view:"job",slug:jobSlug(opening)},later)).status,404);
  assert.ok(!(await render({view:"sitemap"},later)).body.includes(jobPath(opening)));
  for (const slug of [undefined,"","--","a--%%","a--"+"A".repeat(400)]) assert.equal(slugId(slug),"");
});
test("all writers use only the reviewed text and a fixed provider endpoint",async()=>{
  const profile={full_name:"Ada Sample",email:"private@example.org",phone:"+1 111 222 3333",portfolio:"https://test.example.org"};
  const {source,restore}=prepareRequest({profile,role:opening,contact:{name:"Casey Adams"},text:Object.values(profile).join("\n")+"\nHi Casey,"});
  for (const word of [...Object.values(profile),"Casey"]) assert.ok(!source.includes(word));
  assert.match(restore(source,source),/Ada Sample/);
  assert.doesNotMatch(restore(source,""),/Ada Sample/);
  for (const [provider,item] of Object.entries(providers)) {
    for(const kind of ["Résumé","CV","Cover letter","Cold email","X DM"]){
      const key="test-only-value";
      const result=await generate({provider,key,model:item.model},kind,"reviewed text",null,async(url,options)=>{
        assert.equal(url,item.url);
        assert.equal(options.redirect,"error");
        assert.equal(options.credentials,"omit");
        assert.equal(options.referrerPolicy,"no-referrer");
        if(provider==="anthropic") {
          assert.equal(options.headers["x-api-key"],key);
          assert.equal(options.headers.Authorization,undefined);
          assert.equal(JSON.parse(options.body).messages[0].content,"reviewed text");
          assert.ok(!options.body.includes(key));
          return Response.json({stop_reason:"end_turn",content:[{type:"text",text:"Draft"}]});
        }
        assert.equal(options.headers.Authorization,"Bearer "+key);
        assert.equal(options.body.includes(key),false);
        assert.equal(JSON.parse(options.body).messages[1].content,"reviewed text");
        return Response.json({choices:[{finish_reason:"stop",message:{content:"Draft"}}]});
      });
      assert.equal(result,"Draft");
    }
  }
});
test("invalid configurations and incomplete or rejected replies never turn into drafts",async()=>{
  const config={provider:"openai",key:"test-only-value",model:"gpt-4.1-mini"};
  for(const bad of [{key:""},{provider:"__proto__"},{provider:"https://example.org"},{model:"a\nb"}]){
    let called=false;
    await assert.rejects(generate({...config,...bad},"CV","Draft",null,()=>{called=true;}));
    assert.equal(called,false);
  }
  for (const response of [new Response("",{status:401}),new Response("",{status:429}),
    Response.json({choices:[{finish_reason:"length",message:{content:"incomplete"}}]}),
    Response.json({choices:[{finish_reason:"stop",message:{content:config.key}}]})]){
    await assert.rejects(generate(config,"CV","Draft",null,()=>response),err=>!err.message.includes(config.key));
  }
});

test("model discovery uses only the chosen endpoint and never sends OpenRouter a key",async()=>{
  const key="test-only-value";
  for(const [provider,item] of Object.entries(providers)){
    const ids=await listModels(provider,key,null,async(url,options)=>{
      assert.equal(url,item.catalog);
      assert.equal(options.redirect,"error");
      assert.equal(options.credentials,"omit");
      assert.equal(options.body,undefined);
      if(provider==="openrouter") assert.deepEqual(options.headers,{});
      else if(provider==="anthropic") assert.equal(options.headers["x-api-key"],key);
      else assert.equal(options.headers.Authorization,"Bearer "+key);
      return Response.json({data:[{id:"models/example-chat"},{id:"example-chat"},{id:"text-embedding-3-small"},
        {id:"image-only",architecture:{output_modalities:["image"]}},{id:"foo:batch"},{id:"bad id"}]});
    });
    assert.deepEqual(ids,["example-chat"]);
  }
  await assert.rejects(listModels("__proto__",key));
  await assert.rejects(listModels("openai",""));
});
