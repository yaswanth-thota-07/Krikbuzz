// A tab list with the usual keys: arrows, Home and End move, and only one tab is in the
// Tab order.
export function TabList({ tabs, active, onChange, className = '' }) {
  function onKeyDown(event) {
    const i = tabs.findIndex((tab) => tab.id === active);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const { id } = tabs[(to + tabs.length) % tabs.length];
    onChange(id);
    document.getElementById(`tab-${id}`)?.focus();
  }

  return (
    <div role="tablist" aria-label="Match" onKeyDown={onKeyDown} className={`flex ${className}`}>
      {tabs.map(({ id, label }) => (
        <button
          key={id}
          id={`tab-${id}`}
          type="button"
          role="tab"
          aria-selected={id === active}
          aria-controls={`panel-${id}`}
          tabIndex={id === active ? 0 : -1}
          onClick={() => onChange(id)}
          className="min-h-13 flex-1 border-t-4 border-transparent px-1 text-[0.95rem] font-medium text-soft aria-selected:border-board aria-selected:font-bold aria-selected:text-board focus-visible:-outline-offset-4"
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// Hidden panels stay in the page, so a half-written message survives a change of tab.
// `scrolls` is for panels that are only read: the keyboard needs a way in to scroll them.
// `fills` is for a child that takes all the space and never scrolls.
export function TabPanel({ id, active, children, scrolls = false, fills = false }) {
  return (
    <div
      role="tabpanel"
      id={`panel-${id}`}
      aria-labelledby={`tab-${id}`}
      hidden={!active}
      tabIndex={scrolls ? 0 : undefined}
      className={`min-h-0 flex-1 focus-visible:-outline-offset-4 ${fills && active ? 'flex overflow-hidden' : 'overflow-y-auto'}`}
    >
      {children}
    </div>
  );
}
