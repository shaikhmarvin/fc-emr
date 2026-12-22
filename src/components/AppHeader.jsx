export default function AppHeader({
  activeView,
  selectedPatient,
  getFullPatientName,
  formatDate,
  user,
  userRole,
  handleResetSession,
  sidebarOpen,
  setSidebarOpen,
  onOpenHelp,
  onOpenStickyNotes,
  onOpenSuggestions,
  isAdmin = false,
  newSuggestionCount = 0,
  medicalSoapEnabled,
  chartingSettingsBusy,
  onToggleMedicalSoap,
  onManageSignature,
  womensHealthDayActive = false,
  womensHealthThemeActive = false,
}) {
  return (
  <div className="sticky top-0 z-40 border-b bg-white shadow-sm">
    <div className={`h-1 ${womensHealthThemeActive ? "womens-health-day-strip" : "bg-red-500"}`} />

    <div className="flex flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <button
          id="sidebar-toggle"
          type="button"
          aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
          aria-expanded={sidebarOpen}
          aria-controls="app-sidebar"
          onClick={() => setSidebarOpen(open => !open)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-slate-700"
        >
          ☰
        </button>

        <div className="min-w-0">
          <h2 className="truncate text-xl font-bold text-slate-800 sm:text-3xl lg:text-2xl">
            {activeView === "dashboard" && "Clinic Dashboard"}
            {activeView === "queue" && (userRole === "resident" || (userRole === "attending" && !medicalSoapEnabled) ? "General Clinic Queue" : "Live Waiting Queue")}
            {activeView === "board" && "Main Room Board"}
            {activeView === "formulary" && "Clinic Formulary"}
            {activeView === "chart" && "Patient Chart"}
            {activeView === "programs" && "Programs Tracker"}
            {activeView === "lab" && "Lab Queue"}
            {activeView === "lab-import" && "Lab Import Review"}
            {activeView === "specialty-queue" && "Specialty Queue"}
            {activeView === "pharmacy" && "Pharmacy Queue"}
            {activeView === "users" && "User Management"}
            {activeView === "undergrad-intake" && "Patient Intake"}
            {activeView === "analytics" && "Clinic Analytics"}
            {activeView === "roomboard" && "Room Board"}
            {activeView === "summary" && "Clinic Summary"}
            {activeView === "research" && "Clinic Tracker"}
            {activeView === "pap" && "Patient Assistance Program Tracker"}
            {activeView === "registration" && "Patient Registration"}
          </h2>

          <p className="text-sm text-slate-500">{formatDate(new Date())}</p>
          {womensHealthDayActive && (
            <p className="womens-health-day-banner mt-1 text-sm font-semibold">Women’s Health Day · Preventive care and wellness</p>
          )}

          {activeView === "chart" && selectedPatient && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 sm:text-sm">
              <span>{getFullPatientName(selectedPatient)}</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                MRN {selectedPatient.mrn || "—"}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 lg:flex-shrink-0">
        {onOpenHelp && <button type="button" onClick={onOpenHelp} aria-haspopup="dialog" className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-100">Search &amp; Help</button>}
        <div className="text-right text-sm">
          <p className="font-medium text-slate-800">
            {user?.user_metadata?.full_name || "User"}
          </p>
          <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium capitalize text-slate-600">
            {isAdmin ? "Admin" : userRole?.replaceAll("_", " ")}
          </span>
        </div>

        {isAdmin && (
          <button
            type="button"
            data-help="medical-soap" onClick={onToggleMedicalSoap}
            disabled={chartingSettingsBusy}
            className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${medicalSoapEnabled ? "bg-emerald-600 hover:bg-emerald-700" : "bg-slate-600 hover:bg-slate-700"}`}
          >
            Medical SOAP: {medicalSoapEnabled ? "On" : "Off"}
          </button>
        )}
        {userRole === "leadership" && (
          <>
          <button
            data-help="display-board"
            onClick={() => {
              const url = `${window.location.origin}${window.location.pathname}?display=board`;
              window.open(url, "_blank", "noopener");
            }}
            className="rounded-lg bg-slate-700 px-4 py-2 text-sm text-white hover:bg-slate-800"
          >
            🖥️ Open Display Board
          </button>
          </>
        )}

        {["attending", "physical_therapy"].includes(userRole) ? (
          <button type="button" data-help="signature" onClick={onManageSignature} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700">
            My Signature
          </button>
        ) : null}

        {onOpenSuggestions && <button type="button" data-help="suggestions" onClick={onOpenSuggestions}
          className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">
          App Suggestions
          {isAdmin && newSuggestionCount > 0 && <span aria-label={`${newSuggestionCount} new suggestions`}
            className="ml-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{newSuggestionCount}</span>}
        </button>}

        {onOpenStickyNotes && <button
          type="button"
          data-help="sticky-notes" onClick={() => onOpenStickyNotes()}
          className="rounded-lg bg-yellow-400 px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-yellow-300"
        >
          Sticky Notes
        </button>}

        <button
          onClick={() => {
            if (!window.confirm("You will be signed out and need to log back in. Continue?")) return;
            handleResetSession();
          }}
          className="rounded-lg bg-red-500 px-3 py-2 text-xs text-white hover:bg-red-600"
        >
          🚪 Sign Out
        </button>
      </div>
    </div>
  </div>
);
}

