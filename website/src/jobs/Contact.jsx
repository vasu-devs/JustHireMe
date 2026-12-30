import React, { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon.jsx";
import { PageTop } from "./PageTop.jsx";
import { Sheet } from "./Forms.jsx";
import { SponsorPage } from "./SponsorPage.jsx";
import "./contact.css";

export function DesktopLink() {
  return <a className="desktop-link" href="/desktop/"><Icon name="laptop" />Desktop app</a>;
}

export function Coffee() {
  return <a className="support-link" href="https://buymeacoffee.com/vasu.devs" target="_blank" rel="noopener noreferrer">
    <Icon name="coffee" />Buy me a coffee<Icon name="outward" />
  </a>;
}

export function Contact({ back, sponsor, jobs }) {
  return sponsor ? <SponsorPage {...{ jobs, back }} /> : <PostJob back={back} />;
}

// A new opening is read by a person before it goes on the board, so it is sent to one: the form writes the email.
const letter = ({ company, title, location, url }) => "mailto:pls@justhireme.ai?subject=" + encodeURIComponent("A job to post: " + title + " at " + company) +
  "&body=" + encodeURIComponent("Company: " + company + "\nJob title: " + title + "\nLocation: " + location + "\nLink to the opening: " + url + "\n\nI’m authorised to submit this opening for the company.\n");

function PostJob({ back }) {
  const [written, setWritten] = useState("");
  const heading = useRef(null);
  useEffect(() => {
    const previous = document.title;
    document.title = "JustHireMe · Post a job";
    return () => { document.title = previous; };
  }, []);
  useEffect(() => { heading.current?.focus(); }, [written]);
  function submit(event) {
    event.preventDefault();
    const link = letter(Object.fromEntries(new FormData(event.currentTarget)));
    setWritten(link);
    location.href = link;
  }

  return <main className="page contact-page">
    <PageTop title={written ? "Now send the email" : "Post a job"} heading={heading} leave={back} />
    <div className="contact-layout">
      <section>
        {written ? <div className="receipt" role="status">
          <p>Your email app has the details filled in. Nothing reaches us until you press send there. If nothing opened, write to <b>pls@justhireme.ai</b> with the company, the job title and the link.</p>
          <a className="pill black" href={written}>Open the email again</a>
          <button className="plain" onClick={() => setWritten("")}>Post another job</button>
        </div> : <>
          <p>List a job for free. Share the opening from your careers page so candidates can apply directly with you.</p>
          <form onSubmit={submit}>
            <div className="pair">
              <label>Company<input name="company" required maxLength={100} autoComplete="organization" /></label>
              <label>Job title<input name="title" maxLength={140} required placeholder="e.g. Product analyst" /></label>
            </div>
            <label>Location<input name="location" maxLength={160} required placeholder="e.g. Bengaluru, hybrid or remote in India" /></label>
            <label>Link to the opening<input type="url" required pattern="https://.+" title="Use the full HTTPS link to this specific job"
              name="url" maxLength={1200} placeholder="https://…" /></label>
            <label className="permission"><input type="checkbox" name="authorized" value="yes" required />
              I’m authorised to submit this opening for the company.</label>
            <p className="form-note">This writes an email for you to send from your work address. We read each job before it goes on the board.</p>
            <button className="primary">Write the email<Icon name="arrow" /></button>
          </form>
        </>}
      </section>
      <aside>
        <h2>Contact us</h2>
        <p>Questions, corrections or a role that’s already filled? Send us the job link and we’ll take a look.</p>
        <a id="contact-email" href="mailto:pls@justhireme.ai"><Icon name="mail" />pls@justhireme.ai</a>
        <h2>Support JustHireMe</h2>
        <p>Help fund the board as a company or leave a personal tip.</p>
        <a className="other-form" href="#sponsor"><Icon name="sponsor" />Sponsor JustHireMe<Icon name="arrow" /></a>
        <Coffee />
      </aside>
    </div>
  </main>;
}

const visitKey = "justhireme.lastBoardCheck";
export function clearVisit() {
  try { localStorage.removeItem(visitKey); } catch { /* Storage may be disabled. */ }
}

// Whether anyone has used the board here before. Without storage there is no telling.
export function lastVisit() {
  try { return localStorage.getItem(visitKey); } catch { return null; }
}

export function CatalogInfo({ catalog, filters, change, since }) {
  const { jobs, checked } = catalog;
  useEffect(() => {
    try {
      if (checked > (localStorage.getItem(visitKey) || "")) localStorage.setItem(visitKey, checked);
    } catch { /* Browsing without persistent storage still works. */ }
  }, [checked]);
  const fresh = React.useMemo(() => since ? jobs.filter(job => job.firstSeen > since).length : 0, [jobs, since]);
  return <>
    {(fresh > 0 || filters.since) && <button className="adjacent" aria-pressed={Boolean(filters.since)}
      onClick={() => change({ since: filters.since ? "" : since })}>
      {fresh.toLocaleString()} new since your last visit{filters.since && <Icon name="clear" />}</button>}
  </>;
}
