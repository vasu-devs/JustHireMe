import { writeFileSync, mkdirSync } from "node:fs";
import { example, payGuide, steps } from "../src/jobs/howItWorks.js";
import { page, escape, base } from "../server/discovery.js";

function publish(folder, title, description, html, data){
  const dir = new URL("../public/"+folder+"/",import.meta.url);
  mkdirSync(dir,{recursive:true});
  writeFileSync(new URL("index.html",dir),page("/"+folder+"/",title+" | JustHireMe",description,html,data));
}
const person={"@type":"Person","@id":base+"/about/#vasudev-siddh",name:"Vasudev Siddh",url:"https://www.siddhvasudev.com/",
  sameAs:["https://github.com/vasu-devs","https://x.com/vasu_devs"]};
publish("about","About JustHireMe and Vasudev Siddh","Meet the creator of JustHireMe, explore the open-source project and learn how to list a job or support the board.",
  '<h1>About JustHireMe</h1><p>JustHireMe is a free job board. Search current openings, see how your experience fits and prepare an application in your browser. You don’t need a candidate account.</p>'+
  '<h2>Who built it?</h2><p><a href="https://www.siddhvasudev.com/" rel="author noreferrer">Vasudev Siddh</a> built JustHireMe to help people find relevant work and keep control of their résumés. See his <a href="https://github.com/vasu-devs">GitHub profile</a>, follow <a href="https://x.com/vasu_devs">@vasu_devs on X</a> or explore the <a href="https://github.com/vasu-devs/JustHireMe">open-source project</a>.</p>'+
  '<h2>Hiring or sponsoring?</h2><p><a href="/#post-job">Submit a job for review</a> with your company’s public application link. Posting is free. You can also <a href="/#sponsor">propose a sponsorship</a> or <a href="https://buymeacoffee.com/vasu.devs">buy Vasu a coffee</a>. Sponsorship doesn’t affect ranking or provide access to candidate profiles.</p>'+
  '<h2>Share the board</h2><p>Adding a job search resource to a careers page, newsletter or community guide? Copy this link or subscribe to the <a href="/jobs.xml">latest jobs feed</a>.</p>'+
  '<code>'+escape('<a href="https://justhireme.ai/">JustHireMe — free job search and résumé matching</a>')+'</code>'+
  '<h2>Questions or corrections?</h2><p>Send the job link and any correction to <a href="mailto:pls@justhireme.ai">pls@justhireme.ai</a>. Please leave out private candidate details.</p>'+
  '<div class="actions"><a class="action" href="/">Find jobs</a><a href="/desktop/">Download the desktop app</a></div>',
  {"@type":"AboutPage",author:person,about:{"@type":"SoftwareApplication",name:"JustHireMe",applicationCategory:"BusinessApplication",operatingSystem:"Web",creator:person,url:base+"/"}});
const more = {
  start:'<p>We check <a href="/openings">public employer listings</a> daily. Openings can close between checks. On <a href="/#profile">My profile</a>, edit any line of your résumé. Changes save in this browser. Your <a href="/#graph">profile graph</a> connects skills to projects and past jobs.</p>',
  match:'<p>Your kind of work, experience, location, skills and the age of the posting all affect the order. A skill you’ve used in a job or project carries more weight than a skill on a list. A stretch role may ask for more experience than you’ve shown.</p>'+
    '<p>On Profile, open <strong>Work matches</strong> to see the jobs linked to your experience. <strong>Skill demand and gaps</strong> shows which skills employers ask for. Select a skill you have to highlight it on your résumé.</p>'+
    '<p>For direct matches only, turn off <strong>Include related tools</strong> under <strong>Filter by skill</strong> when it’s available. Check the posting for location limits and qualifications.</p>',
  draft:'<p>The default writer uses your profile in this browser. A résumé selects relevant examples. A CV includes your full experience. Download documents as PDF or Word files, or copy a message. <a href="/web-privacy/">See what leaves your browser</a>.</p>',
  apply:'<p>When you return, confirm whether you sent the application. Choosing <strong>Yes</strong> moves it to <strong>Applied</strong> in <a href="/#saved">My jobs</a>. You can also add jobs you found elsewhere.</p>',
};
const guideIntro = "Find jobs, see which parts of your résumé match, compare pay, prepare a draft and track applications in My jobs.";
publish("how-it-works","How JustHireMe works",guideIntro,
  '<div class="how"><div class="how-intro"><div><h1>How JustHireMe works</h1><p>'+escape(guideIntro)+'</p>'+
  '<div class="actions"><a class="action" href="/#profile">Set up my profile</a><a href="/">Find jobs</a></div></div>'+
  '<figure><figcaption><span>Example match</span><p><strong>Your résumé</strong><mark>'+escape(example.work)+'</mark></p></figcaption>'+
  '<div><strong>The job</strong>“'+escape(example.job)+'”<p>'+escape(example.why)+'</p></div></figure></div><ol>'+
  steps.map(({ id, title, text }) => '<li><h2>'+escape(title)+'</h2><p>'+escape(text)+'</p>'+more[id]+'</li>').join("")+
  '</ol><h2>How is pay shown?</h2><p>Choose US dollars or your local currency in <a href="/#tools">Settings</a>. '+escape(payGuide)+' '+
  'Automatic uses your device’s time zone and region. The public directory uses US dollars. Estimates use <a href="https://frankfurter.dev/">Frankfurter reference rates</a> and keep the original pay period.</p></div>');
publish("web-privacy","Web privacy and browser storage","What your browser keeps, when JustHireMe contacts an external AI provider, and how to export or erase your local job search data.",
  '<h1>What stays on your device?</h1><p>On the web job board, your browser stores your saved profile, original résumé if you keep it, job history, notes, contacts and application drafts. Matching, the profile graph and deterministic writing run locally.</p>'+
  '<h2>What does the site request?</h2><p>The browser downloads the site, the public job list and the same exchange rates for everyone. Your pay currency preference stays in this browser. Your search terms and profile aren’t required to download jobs. Like any website, the hosting service receives connection details such as IP address. Job links take you to an external employer site.</p>'+
  '<h2>How do we count visits?</h2><p>We use Vercel Web Analytics to count visits to public pages. A page view can include the referring site, browser, device and approximate location. We leave out search terms, job IDs, résumé details and activity within the board.</p>'+
  '<h2>What changes if I add an API key?</h2><p>Optional AI writing is off by default. Connect OpenRouter opens a separate sign-in window. Approving access creates a key in your OpenRouter account. JustHireMe keeps it in this tab only. Disconnect clears it locally. Revoke it in OpenRouter settings. The free router selects an available free model. Other models may spend your credits. A key stays in this page’s memory until removed or reloaded. Use a restricted key with a spending limit on a device you trust. Avoid saving it in a password manager on shared devices.</p>'+
  '<p>Load models requests a list directly from the provider with your key, except for OpenRouter’s public list. No draft is included. Review the request text for private details. When you choose Send, your browser sends that text, the model ID, writing instructions and your key directly to the provider. OpenRouter also routes prompts to its model providers. Their policies, fees and retention rules apply. JustHireMe does not proxy these requests. Remove your key in <a href="/#tools">Settings</a>.</p>'+
  '<h2>Can I move or delete my data?</h2><p>Anyone using the same browser profile can access your work. It doesn’t automatically sync across browsers, devices or site addresses. Private windows, storage limits and clearing site data can erase it. Use <a href="/#profile">My profile</a> to export your profile or delete local data. Use <strong>Export My jobs</strong> in Settings to download your tracker. Downloaded files and copies you shared elsewhere are separate.</p>'+
  '<h2>Posting a job or sponsoring</h2><p>Both open an email in your own mail app. The site sends us nothing until you send that email. Write to <a href="mailto:pls@justhireme.ai">pls@justhireme.ai</a> for corrections.</p>'+
  '<p class="end">This page describes the web job board. <a href="/legal/privacy-policy.html">Read the app privacy policy</a>.</p>');
