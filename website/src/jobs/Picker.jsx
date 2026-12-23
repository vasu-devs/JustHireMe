import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

// Keep focus on the field. The list opens above dialogs and scrolling job cards.
export function Picker({ label, name, options, value, defaultValue, onChange, disabled }) {
  const items = options.map(option => Array.isArray(option) ? option : [option, option]);
  const [local, setLocal] = useState(defaultValue ?? items[0][0]);
  const selected = Math.max(0, items.findIndex(([key]) => key === (value ?? local)));
  const [active, setActive] = useState(null);
  const open = active !== null && !disabled;
  const trigger = useRef(null);
  const list = useRef(null);
  const typed = useRef({ text: "", time: 0 });
  const id = React.useId();

  useLayoutEffect(() => {
    if (!open) {
      typed.current.time = 0;
      return;
    }
    const button = trigger.current;
    const menu = list.current;
    const anchor = button.closest(".workplace") || button;
    menu.showPopover?.();
    function position() {
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(Math.max(rect.width, 184), innerWidth - 24);
      const above = rect.top - 16;
      const below = innerHeight - rect.bottom - 16;
      menu.style.width = width + "px";
      const flip = below < Math.min(318, menu.scrollHeight + 2) && above > below;
      menu.style.maxHeight = Math.min(318, Math.max(48, flip ? above : below)) + "px";
      menu.style.left = Math.max(12, Math.min(rect.right - width, innerWidth - width - 12)) + "px";
      menu.style.top = (flip ? rect.top - menu.offsetHeight - 6 : rect.bottom + 6) + "px";
    }
    function outside(event) {
      if (!menu.contains(event.target) && !button.contains(event.target)) setActive(null);
    }
    position();
    window.addEventListener("resize", position);
    document.addEventListener("scroll", position, true);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      window.removeEventListener("resize", position);
      document.removeEventListener("scroll", position, true);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (open) list.current.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function choose(index) {
    const [key] = items[index];
    setActive(null);
    setLocal(key);
    trigger.current.focus({ preventScroll: true });
    if (selected !== index) onChange?.(key);
  }

  function keyboard(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return;
    const key = e.key;
    if (key === "Tab") { setActive(null); return; }
    if (key === "Escape" && !open) return;
    if (key === "Enter" || key === " ") {
      if (open) choose(active);
      else setActive(selected);
    } else if (key === "Escape") setActive(null);
    else if (key === "Home") setActive(0);
    else if (key === "End") setActive(items.length - 1);
    else if (key === "ArrowDown" || key === "ArrowUp") {
      setActive(open ? Math.max(0, Math.min(items.length - 1, active + (key === "ArrowDown" ? 1 : -1))) : selected);
    } else if (key.length === 1) {
      const now = Date.now();
      const text = (now - typed.current.time < 650 ? typed.current.text : "") + key.toLowerCase();
      typed.current = { text, time: now };
      const next = items.findIndex(([, title]) => title.toLowerCase().startsWith(text));
      if (next >= 0) setActive(next);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  return <>
    {name && <input type="hidden" name={name} value={items[selected][0]} />}
    <button type="button" ref={trigger} className="picker" role="combobox" aria-label={label}
      disabled={disabled} aria-expanded={open} aria-haspopup="listbox"
      aria-controls={open ? id : undefined} aria-activedescendant={open ? id + "-" + active : undefined}
      onKeyDown={keyboard} onBlur={() => setActive(null)}
      onClick={e => {
        e.currentTarget.focus({ preventScroll: true });
        setActive(open ? null : selected);
      }}>
      <span>{items[selected][1]}</span>
    </button>
    {open && <span popover="manual" ref={list} className="picker-list" id={id} role="listbox"
      aria-label={label} onMouseDown={e => e.preventDefault()}>
      {items.map(([key, title], index) => <span key={key} id={id + "-" + index} role="option"
        aria-selected={selected === index} data-active={active === index}
        onPointerMove={e => { if (e.pointerType === "mouse") setActive(index); }}
        onClick={e => { e.preventDefault(); choose(index); }}>
        {title}
        {selected === index && <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <path d="M3 9.5 7 13 15 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>}
      </span>)}
    </span>}
  </>;
}
