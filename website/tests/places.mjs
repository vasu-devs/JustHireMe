import test from "node:test";
import assert from "node:assert/strict";
import { payLabel } from "../src/jobs/pay.js";
import { placeLabel, placeMode, placeSummary, readPlaces, regionCovers } from "../src/jobs/places.js";

test("New York beside another big city is a city, not its state", () => {
  assert.equal(placeSummary("San Francisco, New York"), "San Francisco, New York, US");
  assert.equal(placeSummary("Remote or Hybrid (Palo Alto, New York)"), "Palo Alto, New York, US");
  assert.equal(placeSummary("Buffalo, New York"), "Buffalo, NY");
  assert.equal(placeSummary("Remote - NY, United States · Brooklyn, United States"), "New York, US");
});

test("one city has one name, however an employer writes it",()=>{
  for (const [text,label] of [
    ["Bangalore, IND","Bengaluru, India"],["bengaluru","Bengaluru, India"],["Bengaluru, KA, India, //KA, India","Bengaluru, India"],
    ["IN-Karnataka-Bangalore","Bengaluru, India"],["Bangkok based","Bangkok, Thailand"],["Harrogate","Harrogate, UK"],["Kigali, Rwanda","Kigali, Rwanda"],["Portsmouth, NH","Portsmouth, NH"],
    ["hosur road bangalore, India","Bengaluru, India"],["Hyderabad, IN","Hyderabad, India"],["Mumbai, TIMES SQUARE, India","Mumbai, India"],
    ["Gurugram, Asia, India","Gurugram, India"],["San Francisco, CA, United States","San Francisco, CA"],["SF","San Francisco, US"],
    ["New York, New York, USA","New York, NY"],["NYC, NY, US","New York, NY"],["Remote - TX; NY - New York City","Texas, US (remote) · New York, NY"],["1601 Pearl St, Boulder, CO 80302","Boulder, CO"],["Atlanta GA","Atlanta, GA"],["London office","London, UK"],["London, UK","London, UK"],["London","London, UK"],
    ["London, United Kingdom - Deliveroo","London, UK"],["London, ON, Canada","London, Canada"],["Paris, Texas","Paris, TX"],
    ["Washington, DC, United States","Washington DC, US"],["Bellevue, Washington, United States","Bellevue, WA"],
    ["Singapore, Singapore","Singapore"],["Tokyo Japan","Tokyo, Japan"],["Escazu, CRI","Escazú, Costa Rica"],["Pleasant Prairie, Wisconsin, United States","Pleasant Prairie, WI"],
    ["Remote - USA, United States","United States"],["US - Remote (PT/ET)","United States"],["Republic of Ireland (Remote)","Ireland"],
    ["Remote","" ],["Hybrid; In-Office",""],["N/A",""],["Not listed",""],["",""],
  ]) assert.equal(placeLabel(text),label,text);
});

test("several places stay separate and a repeated country adds nothing",()=>{
  for (const [text,label] of [
    ["San Francisco, CA • New York, NY • United States","San Francisco, CA · New York, NY"],
    ["Chicago, IL, Los Angeles, CA, New York, NY","Chicago, IL · Los Angeles, CA · New York, NY"],
    ["Montréal, Quebec, Canada, Toronto, ON, Canada","Montreal, Canada · Toronto, Canada"],
    ["US-SF, US-Seattle, CA-Toronto","San Francisco, US · Seattle, US · Toronto, Canada"],
    ["Remote, Israel; Remote, Poland; Remote, United Kingdom","Israel · Poland · United Kingdom"],
    ["Atlanta, GA - Remote; Denver, CO - Hybrid","Atlanta, GA (remote) · Denver, CO"],
    ["Toronto, Canada · Canada","Toronto, Canada"],
  ]) {
    assert.equal(placeLabel(text),label,text);
    assert.equal(placeLabel(label),label,"reads back: "+label);
  }
  assert.equal(placeSummary("San Francisco, US · New York, US · Berlin, Germany · Paris, France"),"San Francisco, New York, US · Berlin, Germany +1");
  assert.equal(placeSummary("Austin, TX; Boston, MA"),"Austin, TX · Boston, MA");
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
  // "Remote-Friendly" and "Travel-Required" are conditions, not towns.
  assert.equal(placeLabel("Remote-Friendly, United States"),"United States");
  assert.equal(placeLabel("Remote-Friendly (Travel-Required) | San Francisco, CA"),"San Francisco, CA");
  for (const [text, label] of [["Ohio - Columbus","Columbus, OH"],["Massachusetts - Boston","Boston, MA"],["New York - New York City","New York, NY"],["Washington - Remote","Washington, US"],["Apodaca, TS 66637, Mexico","Apodaca, Mexico"],["Hyderabad, TS, India","Hyderabad, India"]])
    assert.equal(placeLabel(text), label, text);
  // An unlisted town keeps its name and claims no country.
  assert.deepEqual({...readPlaces("Alibag").places[0]},{city:"Alibag"});
});

test("a card shows one short amount, in the employer's currency and period",()=>{
  for (const [pay,label] of [["$153K – $170K • Offers Equity","$153K–$170K"],["Base · $168,000—$203,000 USD","$168K–$203K"],["Base Pay Range · $95,000—$130,000 CAD","$95K–$130K CAD"],
    ["Base · €85.000—€105.000 EUR","€85K–€105K"],["OTE · $94,000 - $104,000","OTE $94K–$104K"],["CA$200K – CA$230K","CA$200K–CA$230K"],["£25 - £35 per hour","£25–£35 an hour"],
    ["Annual OTE Salary · $72,887.50—$110,250 USD","OTE $72.9K–$110.3K"],["Annual Base Salary Range · $125,000—$125,000 USD","$125K"],["₹1,200,000 - ₹1,800,000","₹12L–₹18L"],
    ["¥20M – ¥35M • Offers Equity","¥20M–¥35M"],["¥11,673,877 – ¥14,592,347","¥11.7M–¥14.6M"],["SGD 144K – SGD 189K • Offers Equity","SGD 144K–189K"],
    ["PLN 128K – PLN 160K • Multiple Ranges","PLN 128K–160K"],["USD 150,000 - 170,000","$150K–$170K"],["₹64,10,100 – ₹96,15,100 • Offers Equity","₹64.1L–₹96.2L"],["₹30L – ₹50L • Offers Equity","₹30L–₹50L"],["₹1,20,00,000","₹120L"],["Base · ₹9,424,500—₹9,424,500 INR","₹94.2L"],["$90K – $1.2M","$90K–$1.2M"],["See pay ranges in description",""],["",""],[undefined,""]]) assert.equal(payLabel(pay),label,pay);
});
