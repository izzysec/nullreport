function DesignSystem() {
  return (
    <div className="min-h-screen bg-bg-light p-8 font-sans">
      {/* Header */}
      <h1 className="text-2xl font-semibold text-text-light mb-8">
        NullReport <span className="text-lavender">Design System</span>
      </h1>

      {/* Core Palette */}
      <section className="mb-10">
        <h2 className="text-sm font-medium text-text-muted-light mb-4 uppercase tracking-wide">Core Palette</h2>
        <div className="grid grid-cols-3 gap-4 max-w-2xl">
          {/* Cetacean Blue */}
          <div className="bg-cetacean rounded-xl p-5 text-white">
            <p className="font-semibold text-lavender mb-3">Cetacean Blue</p>
            <p className="text-xs text-white/70 mb-1">HEX</p>
            <p className="font-mono text-sm">#150A35</p>
          </div>
          {/* Lavender */}
          <div className="bg-lavender rounded-xl p-5 text-cetacean">
            <p className="font-semibold mb-3">Lavender</p>
            <p className="text-xs text-cetacean/70 mb-1">HEX</p>
            <p className="font-mono text-sm">#A577FF</p>
          </div>
          {/* Ghost White */}
          <div className="bg-ghost rounded-xl p-5 text-cetacean border border-border-light">
            <p className="font-semibold mb-3">Ghost White</p>
            <p className="text-xs text-text-muted-light mb-1">HEX</p>
            <p className="font-mono text-sm">#F5F7FC</p>
          </div>
        </div>
      </section>

      {/* Primary Scale */}
      <section className="mb-10">
        <h2 className="text-sm font-medium text-text-muted-light mb-4 uppercase tracking-wide">Primary Scale</h2>
        <div className="flex gap-2">
          <div className="w-14 h-14 rounded-lg bg-primary-50 flex items-end p-1"><span className="text-[10px] text-text-light">50</span></div>
          <div className="w-14 h-14 rounded-lg bg-primary-100 flex items-end p-1"><span className="text-[10px] text-text-light">100</span></div>
          <div className="w-14 h-14 rounded-lg bg-primary-200 flex items-end p-1"><span className="text-[10px] text-text-light">200</span></div>
          <div className="w-14 h-14 rounded-lg bg-primary-300 flex items-end p-1"><span className="text-[10px] text-text-light">300</span></div>
          <div className="w-14 h-14 rounded-lg bg-primary-400 flex items-end p-1"><span className="text-[10px] text-white">400</span></div>
          <div className="w-14 h-14 rounded-lg bg-primary-500 flex items-end p-1"><span className="text-[10px] text-white">500</span></div>
          <div className="w-14 h-14 rounded-lg bg-primary-600 flex items-end p-1"><span className="text-[10px] text-white">600</span></div>
          <div className="w-14 h-14 rounded-lg bg-primary-700 flex items-end p-1"><span className="text-[10px] text-white">700</span></div>
        </div>
      </section>

      {/* Light vs Dark Mode */}
      <section className="mb-10">
        <h2 className="text-sm font-medium text-text-muted-light mb-4 uppercase tracking-wide">Light vs Dark Mode</h2>
        <div className="grid grid-cols-2 gap-4 max-w-2xl">
          {/* Light Mode Card */}
          <div className="bg-surface-light rounded-xl border border-border-light p-5 shadow-sm">
            <p className="text-xs text-text-muted-light mb-2 uppercase tracking-wide">Light Mode</p>
            <h3 className="font-semibold text-text-light mb-2">Report Title</h3>
            <p className="text-sm text-text-muted-light mb-3">Secondary text looks like this.</p>
            <button className="px-3 py-1.5 bg-lavender text-white rounded-lg text-sm font-medium">
              Action
            </button>
          </div>
          {/* Dark Mode Card */}
          <div className="bg-cetacean rounded-xl p-5">
            <p className="text-xs text-text-muted-dark mb-2 uppercase tracking-wide">Dark Mode</p>
            <h3 className="font-semibold text-text-dark mb-2">Report Title</h3>
            <p className="text-sm text-text-muted-dark mb-3">Secondary text looks like this.</p>
            <button className="px-3 py-1.5 bg-lavender text-white rounded-lg text-sm font-medium">
              Action
            </button>
          </div>
        </div>
      </section>

      {/* Severity */}
      <section className="mb-10">
        <h2 className="text-sm font-medium text-text-muted-light mb-4 uppercase tracking-wide">Severity</h2>
        <div className="flex gap-2">
          <span className="px-3 py-1.5 rounded-lg bg-severity-critical text-white text-sm font-medium">Critical</span>
          <span className="px-3 py-1.5 rounded-lg bg-severity-high text-white text-sm font-medium">High</span>
          <span className="px-3 py-1.5 rounded-lg bg-severity-medium text-white text-sm font-medium">Medium</span>
          <span className="px-3 py-1.5 rounded-lg bg-severity-low text-white text-sm font-medium">Low</span>
          <span className="px-3 py-1.5 rounded-lg bg-severity-info text-white text-sm font-medium">Info</span>
        </div>
      </section>

      {/* Buttons */}
      <section className="mb-10">
        <h2 className="text-sm font-medium text-text-muted-light mb-4 uppercase tracking-wide">Buttons</h2>
        <div className="flex gap-3 items-center">
          <button className="px-4 py-2 bg-lavender text-white rounded-lg font-medium hover:bg-lavender-dark transition-colors shadow-sm">
            Primary
          </button>
          <button className="px-4 py-2 bg-surface-light text-text-light rounded-lg font-medium border border-border-light hover:bg-ghost-dark transition-colors">
            Secondary
          </button>
          <button className="px-4 py-2 text-lavender rounded-lg font-medium hover:bg-primary-50 transition-colors">
            Ghost
          </button>
          <button className="px-4 py-2 bg-error text-white rounded-lg font-medium hover:opacity-90 transition-opacity">
            Danger
          </button>
        </div>
      </section>

      {/* Sample Finding Card */}
      <section className="mb-10">
        <h2 className="text-sm font-medium text-text-muted-light mb-4 uppercase tracking-wide">Finding Card</h2>
        <div className="bg-surface-light rounded-xl border border-border-light p-5 max-w-md shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-text-light">SQL Injection</h3>
            <span className="px-2 py-0.5 rounded-md bg-severity-critical text-white text-xs font-medium">Critical</span>
          </div>
          <p className="text-sm text-text-muted-light mb-4">
            A SQL injection vulnerability was found in the login endpoint allowing authentication bypass.
          </p>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-text-muted-light bg-ghost px-2 py-1 rounded-md">/api/auth/login</span>
            <span className="text-xs font-mono text-lavender">CVSS 9.8</span>
          </div>
        </div>
      </section>

      {/* Typography */}
      <section className="mb-10">
        <h2 className="text-sm font-medium text-text-muted-light mb-4 uppercase tracking-wide">Typography</h2>
        <div className="space-y-2">
          <p className="text-2xl font-semibold text-text-light">Heading — Plus Jakarta Sans</p>
          <p className="text-lg font-medium text-text-light">Subheading — Plus Jakarta Sans Medium</p>
          <p className="text-base text-text-light">Body text — Plus Jakarta Sans Regular</p>
          <p className="text-sm text-text-muted-light">Secondary text — Plus Jakarta Sans Muted</p>
          <p className="text-sm font-mono text-lavender">Monospace — Fira Code</p>
        </div>
      </section>
    </div>
  )
}

export default DesignSystem
