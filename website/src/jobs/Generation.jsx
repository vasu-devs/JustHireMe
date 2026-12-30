import React, {createContext, useContext, useEffect, useRef, useState} from "react";
import { Picker } from "./Picker.jsx";
import { DraftPreview } from "./DraftPreview.jsx";
import { listModels, generate, providers, validateProvider } from "./generation.js";
import { connectOpenRouter } from "./openRouterConnect.js";
import { sponsoredWrite, tooLong, useSponsoredAI } from "./sponsored.js";
import { pointsIn, writingReview, suggestion, revisedText } from "./revision.js";
import { ownWords } from "./form.js";
import { unsupported } from "./backed.js";
import "./generation.css";

export const WritingSession = createContext(null);
const options = Object.entries(providers).map(([id,item])=>[id,item.name]);

function QuickConnect({manual,idle="Written on this device"}) {
  const {change}=useContext(WritingSession);
  const attempt=useRef(null);
  const [waiting,setWaiting]=useState(false);
  const [error,setError]=useState("");
  function cancel(){
    attempt.current?.abort();
    attempt.current=null;
    setWaiting(false);
  }
  useEffect(()=>{
    window.addEventListener("pagehide",cancel);
    return ()=>{window.removeEventListener("pagehide",cancel);attempt.current?.abort()};
  },[]);
  async function connect(){
    const request=new AbortController();
    attempt.current=request;
    setWaiting(true); setError("");
    try{
      const config=await connectOpenRouter(request.signal);
      if(!request.signal.aborted) change(config);
    }catch(e){
      if(!request.signal.aborted) setError(e?.constructor===Error ? e.message : "Couldn’t reach OpenRouter. Try again or enter a key.");
    }finally{
      if(attempt.current===request) cancel();
    }
  }
  return <>
    <div className="writing-actions">
      <strong>{waiting ? "Finish signing in with OpenRouter" : idle}</strong>
      {waiting ? <button type="button" onClick={cancel}>Cancel sign-in</button> : <>
        <button type="button" onClick={connect}>Connect OpenRouter</button>
        <button type="button" className="plain" onClick={manual}>Use my API key</button>
      </>}
    </div>
    <p>OpenRouter starts with a free model. Nothing is sent until you say so.</p>
    {error && <p role="alert">{error}</p>}
  </>;
}

function Connection({done}) {
  const {config,change}=useContext(WritingSession);
  const [provider,setProvider]=useState(config?.provider || "openai");
  const [model,setModel]=useState(config?.model || providers[provider].model);
  const [catalog,setCatalog]=useState(null);
  const [query,setQuery]=useState("");
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const password=useRef(null);
  const pending=useRef(null);
  const item=providers[provider];
  const reusable=config?.provider===provider;
  const [simple,setSimple]=useState(!!config?.connected);
  const key=()=>password.current?.value.trim() || (reusable ? config.key : "");
  const matches=(catalog || item.models).filter(id=>id.toLowerCase().includes(query.trim().toLowerCase()));
  useEffect(()=>{
    if(simple) load();
    return ()=>pending.current?.abort();
  },[]);
  function resetList(){
    pending.current?.abort(); pending.current=null;
    setCatalog(null); setLoading(false); setQuery(""); setError("");
  }
  async function load(){
    const request=new AbortController();
    pending.current=request;
    const timer=setTimeout(()=>request.abort(),15000);
    setLoading(true); setError("");
    try {
      const available=await listModels(provider,key(),request.signal);
      const ids=simple ? ["openrouter/free",...available.filter(id=>id!=="openrouter/free")] : available;
      if (!request.signal.aborted) { setCatalog(ids); setQuery(""); setModel(current=>ids.includes(current) ? current : ""); }
    } catch(e) {
      if (pending.current===request) setError(e instanceof TypeError || request.signal.aborted ?
        "Couldn’t reach the provider. Choose a suggestion or enter an ID." : e.message);
    } finally {
      clearTimeout(timer);
      if (pending.current===request) setLoading(false);
    }
  }
  function enable(){
    const next={provider,model:model.trim(),key:key()};
    try { validateProvider(next); }
    catch(e){ setError(e.message); return; }
    if(reusable && config.connected && !password.current?.value.trim()) next.connected=true;
    if(password.current) password.current.value="";
    change(next); done();
  }
  return <div className="key-form" onKeyDown={event=>{
    if(event.key==="Enter" && event.target.tagName==="INPUT"){
      event.preventDefault();
      if(event.target===password.current) enable();
    }
  }}>
    {!simple && <>
    <label>Provider<Picker label="Provider" value={provider} options={options} onChange={id=>{
      resetList(); setProvider(id); setModel(providers[id].model); password.current.value="";
    }}/></label>
    <label>API key<input ref={password} type="password" spellCheck="false" autoComplete="new-password" maxLength={512}
      onChange={provider==="openrouter" ? ()=>setError("") : resetList} placeholder={reusable ? "Leave blank to keep this key" : "Your "+item.name+" key"} /></label>
    </>}
    <div className="writing-actions">
      <strong>{catalog ? catalog.length+" models" : "Suggested models"}</strong>
      <button type="button" disabled={loading} onClick={load}>{loading ? "Loading…" : "Load models"}</button>
    </div>
    {catalog ? <>
      <input aria-label="Search models" placeholder="Search by model or provider" value={query}
        onChange={e=>setQuery(e.target.value)} />
      <div className="model-results" role="group" aria-label="Matching models" key={query}>
        {matches.map(id=><button key={id} type="button" aria-pressed={id===model}
          onClick={()=>setModel(id)}>{id}</button>)}
        {!matches.length && <p>No matches. Try another name or enter an ID below.</p>}
      </div>
      <strong className="model-selection" aria-live="polite">Selected · {model || "Choose a model"}</strong>
    </> : <Picker label="Model" value={model}
      options={matches.includes(model) ? matches : [[model,model || "Choose a model"],...matches]}
      onChange={setModel}/>}
    <details><summary>Enter a model ID manually</summary>
      <label>Model ID<input value={model} autoComplete="off" spellCheck="false" onChange={e=>setModel(e.target.value)} /></label>
    </details>
    {simple ? <p>Other models may use your OpenRouter credits. <a href="https://openrouter.ai/models" target="_blank" rel="noreferrer">Check prices</a></p> :
      <p>Load models {provider==="openrouter" ? "reads OpenRouter’s public list without your key" : "sends only your key to "+item.name}. Check model access and pricing before sending a draft.</p>}
    {simple ? <button className="plain" type="button" onClick={()=>setSimple(false)}>Use another provider or key</button> :
      <p>Use a restricted key. It stays in this tab until you remove it or reload. Anyone using this tab can use it.</p>}
    {error && <p role="alert">{error}</p>}
    <div className="writing-actions"><button type="button" className="primary" onClick={enable}>Use in this tab</button>
      <button type="button" onClick={done}>Cancel</button></div>
  </div>;
}

const draftKey = draft => draft && draft.kind + ":" + draft.role.id;

export function Generation(props) {
  const {config} = useContext(WritingSession);
  if (props.draft && ownWords([], {content:props.draft.role.description || ""}))
    return <p>This posting mentions an AI restriction. Check the employer’s wording and use your own words.</p>;
  // Dropping the key (including on pagehide) also drops any pending review.
  return <Controls key={[config?.provider,draftKey(props.draft)].join(":")} {...props} />;
}

function Controls({draft,apply,idle}) {
  const {config,change} = useContext(WritingSession);
  const [editing,setEditing] = useState(false);
  const [review,setReview] = useState(null);
  const [result,setResult] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const hosted = useSponsoredAI(!!draft);
  const [point, setPoint] = useState("");
  const points = draft && (hosted || config) && ["Résumé","CV"].includes(draft.kind) ? pointsIn(draft.text) : [];
  const selected = points.find(item => String(item.start) === point);
  const destination = review?.hosted ? "JustHireMe" : config && providers[config.provider].name;
  const oversize = review?.hosted && tooLong(review.kind,review.source);
  const changed = review && draft.text !== review.original;
  const controller = useRef(null);
  const provider = config && providers[config.provider].name;
  useEffect(()=>()=>controller.current?.abort(),[config]);
  function clear(){
    controller.current?.abort();
    controller.current=null;
    setBusy(false); setReview(null); setError(""); setResult(""); setEditing(false);
  }
  async function request(){
    if (controller.current || changed || oversize || !review.source.trim()) return;
    const abort = new AbortController();
    controller.current=abort;
    const timer=setTimeout(()=>abort.abort(),45000);
    setBusy(true); setError("");
    try {
      const text = review.hosted
        ? await sponsoredWrite(review.kind,review.source,abort.signal)
        : await generate(config,review.kind,review.source,abort.signal);
      if (controller.current!==abort) return;
      setResult(suggestion(review,text));
    } catch (e) {
      if (controller.current===abort) setError(abort.signal.aborted ? "The request timed out. Your draft is unchanged." :
        e instanceof TypeError || e instanceof SyntaxError ? "Couldn’t reach the provider or read its reply. Your draft is unchanged." : e.message);
    } finally {
      clearTimeout(timer);
      if (controller.current===abort) {controller.current=null;setBusy(false);}
    }
  }
  return <div className="writing-mode">
    {!editing && !review && points.length > 0 && <label>What to improve
      <Picker label="What to improve" value={selected ? point : ""} onChange={setPoint}
        options={[["","Full document"], ...points.map((item,i)=>[String(item.start),(i+1)+". "+item.line])]} />
    </label>}
    {hosted && !editing && !review && <>
      <div className="writing-actions">
        <strong>{selected ? "Improve one bullet" : "Polish this draft"}</strong>
        <button type="button" onClick={()=>setReview(writingReview(draft,true,selected))}>Review with JustHireMe</button>
      </div>
      <p>Free within daily limits. Review the text before it leaves your browser.</p>
    </>}
    {!config && !editing && !review && (hosted ?
      <details className="writing-alternative"><summary>Use my own AI provider</summary>
        <QuickConnect idle={idle} manual={()=>setEditing(true)}/>
      </details> : <QuickConnect idle={idle} manual={()=>setEditing(true)}/>)}
    {config && !review?.hosted && <div className="writing-actions">
      <strong>{provider} · {config.model==="openrouter/free" ? "Free model" : config.model}</strong>
      {!editing && !review && <>
        {draft && <button type="button" onClick={()=>setReview(writingReview(draft,false,selected))}>Review AI request</button>}
        <button type="button" className="plain" onClick={()=>setEditing(true)}>{config.connected ? "Change model" : "Change model or key"}</button>
      </>}
      <button type="button" className="plain forget-key" onClick={()=>{clear(); change(null);}}>{config.connected ? "Disconnect" : "Remove key"}</button>
    </div>}
    {config?.connected && !editing && !review && <p>Connected in this tab. Disconnecting clears this tab’s key. <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noreferrer">Manage keys</a></p>}
    {editing && <Connection done={()=>setEditing(false)} />}
    {review && !result && <>
      <label>Text to send to {destination}<textarea spellCheck={false} rows={8} value={review.source} maxLength={48000} disabled={busy}
        onChange={e=>{setError("");setReview({...review,source:e.target.value});}}/></label>
      {review.hosted ? <SponsoredNotice /> : <p>Check for sensitive details. We hide known contact fields and restore their placeholders locally. This text and writing instructions will go to {provider}{config.provider==="openrouter" ? " and its model provider" : ""}. {config.model==="openrouter/free" ? "OpenRouter picks an available free model. Usage limits apply." : "Charges may apply."}</p>}
      {oversize && <p role="alert">Shorten the text before sending. Keep the most relevant examples.</p>}
      {changed && <p role="alert">Your draft changed. Cancel and review the latest version.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="writing-actions">
        <button type="button" className="primary" disabled={busy || changed || oversize || !review.source.trim()} onClick={request}>{busy ? "Writing…" : "Send to "+destination}</button>
        <button type="button" onClick={clear}>Cancel</button>
      </div>
    </>}
    {result && <>
      {review.point ? <>
        <strong>Original bullet</strong><p>{review.point.line}</p>
        <strong>Suggested bullet</strong><p>{result}</p>
      </> : <>
        <strong>Suggested draft</strong><DraftPreview kind={draft.kind} text={result}/>
        {unsupported(result,review.original,draft.role.title+" "+draft.role.company).length > 0 &&
          <p role="alert">Check the numbers and quotes. Some didn’t appear in the original draft.</p>}
      </>}
      <p>Check every claim before you use this version. You can edit it before saving.</p>
      {review.original!==draft.text && <p role="alert">Your draft changed. Review your latest version before replacing it.</p>}
      <div className="writing-actions">
        <button type="button" className="primary" disabled={review.original!==draft.text} onClick={()=>{apply(revisedText(review,result));setPoint("");clear();}}>Use suggestion</button>
        <button type="button" onClick={clear}>Keep current draft</button>
      </div>
    </>}

  </div>;
}

export function SponsoredNotice() {
  return <p>Remove anything private. JustHireMe sends the text you approve through Neon AI Gateway. Databricks may keep it for safety for up to 30 days. <a href="/web-privacy/" target="_blank" rel="noreferrer">How your data is used</a></p>;
}
