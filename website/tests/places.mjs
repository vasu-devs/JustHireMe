import test from "node:test";
import assert from "node:assert/strict";
import { placeLabel, placeMode, placeSummary, readPlaces, regionCovers } from "../src/jobs/places.js";

test("one city has one name, however an employer writes it",()=>{
  for (const [text,label] of [
    ["Bangalore, IND","Bengaluru, India"],["bengaluru","Bengaluru, India"],["Bengaluru, KA, India, //KA, India","Bengaluru, India"],
    ["hosur road bangalore, India","Bengaluru, India"],["Hyderabad, IN","Hyderabad, India"],["Mumbai, TIMES SQUARE, India","Mumbai, India"],
    ["Gurugram, Asia, India","Gurugram, India"],["San Francisco, CA, United States","San Francisco, US"],["SF","San Francisco, US"],
    ["New York, New York, USA","New York, US"],["NYC, NY, US","New York, US"],["London, UK","London, UK"],["London","London, UK"],
    ["London, United Kingdom - Deliveroo","London, UK"],["London, ON, Canada","London, Canada"],["Paris, Texas","Paris, US"],
    ["Washington, DC, United States","Washington DC, US"],["Bellevue, Washington, United States","Bellevue, US"],
    ["Singapore, Singapore","Singapore"],["Tokyo Japan","Tokyo, Japan"],["Escazu, CRI","Escazú, Costa Rica"],["Pleasant Prairie, Wisconsin, United States","Pleasant Prairie, US"],
    ["Remote - USA, United States","United States"],["US - Remote (PT/ET)","United States"],["Republic of Ireland (Remote)","Ireland"],
    ["Remote","" ],["Hybrid; In-Office",""],["N/A",""],["Not listed",""],["",""],
  ]) assert.equal(placeLabel(text),label,text);
});

test("several places stay separate and a repeated country adds nothing",()=>{
  for (const [text,label] of [
    ["San Francisco, CA • New York, NY • United States","San Francisco, US · New York, US"],
    ["Chicago, IL, Los Angeles, CA, New York, NY","Chicago, US · Los Angeles, US · New York, US"],
    ["Montréal, Quebec, Canada, Toronto, ON, Canada","Montreal, Canada · Toronto, Canada"],
    ["US-SF, US-Seattle, CA-Toronto","San Francisco, US · Seattle, US · Toronto, Canada"],
    ["Remote, Israel; Remote, Poland; Remote, United Kingdom","Israel · Poland · United Kingdom"],
    ["Atlanta, GA - Remote; Denver, CO - Hybrid","Atlanta, US (remote) · Denver, US"],
    ["Toronto, Canada · Canada","Toronto, Canada"],
  ]) {
    assert.equal(placeLabel(text),label,text);
    assert.equal(placeLabel(label),label,"reads back: "+label);
  }
  assert.equal(placeSummary("San Francisco, US · New York, US · Berlin, Germany · Paris, France"),"San Francisco, New York, US, Berlin, Germany +1");
});

test("arrangements are read from the location and wide regions know their countries",()=>{
  assert.equal(placeMode("Remote - India"),"Remote");
  assert.equal(placeMode("Hybrid in Bangalore, India"),"Hybrid");
  assert.equal(placeMode("In-Office"),"On-site");
  assert.equal(placeMode("Bengaluru, India"),undefined);
  assert.equal(readPlaces("Remote, APAC").places[0].region,"apac");
  assert.equal(regionCovers("apac","in"),true);
  assert.equal(regionCovers("apac","de"),false);
  assert.equal(regionCovers("global","ng"),true);
  // An unlisted town keeps its name and claims no country.
  assert.deepEqual({...readPlaces("Alibag").places[0]},{city:"Alibag"});
});
