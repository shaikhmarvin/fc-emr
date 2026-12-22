import BreastExamBadge from "./BreastExamBadge";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { canCompletePresentation, formatDate, getStatusLabel } from "../utils";
import { getClinicAlert } from "../utils/clinicAlerts";
import { getDisplayBoardLayout } from "../utils/displayBoardLayout.js";
import { VISIT_TYPE_BADGE_STYLES, getEncounterVisitTypeKey } from "../constants";

const WIFI_NAME = "Volunteers"; // CHANGE THIS
const WIFI_PASSWORD = "StarToast76"; // CHANGE THIS

function isVisibleOnBoard(encounter) {
  if (!encounter) return false;
  if (!encounter.roomNumber) return false;
  if (encounter.soapStatus === "signed") return false;
  return (
    encounter.status === "roomed" ||
    encounter.status === "in_visit" ||
    encounter.status === "ready"
  );
}

function getEncounterTime(encounter) {
  return new Date(
    encounter?.createdAt ||
      encounter?.updatedAt ||
      encounter?.clinicDate ||
      0
  ).getTime();
}

function getRoomRows(allEncounterRows, roomNumber) {
  return (allEncounterRows || [])
    .filter(({ encounter }) => String(encounter?.roomNumber || "") === String(roomNumber))
    .filter(({ encounter }) => isVisibleOnBoard(encounter))
    .sort((a, b) => getEncounterTime(b.encounter) - getEncounterTime(a.encounter));
}

function RoomCleaningNotice() {
  return (
    <div className="mt-2 shrink-0 rounded-lg bg-amber-200 px-2 pt-1 text-xs font-bold leading-tight text-amber-950">
      <p>Finishing patient visit. Room needs cleaning afterward.</p>
      <div aria-hidden="true" className="relative h-9 overflow-hidden border-b-2 border-amber-400">
        <div className="absolute inset-x-0 bottom-0 h-full">
          <span className="room-cleaning-poop absolute bottom-0 left-[70%] text-lg leading-none">💩</span>
          <svg className="room-cleaning-vacuum absolute bottom-0 h-8 w-8" viewBox="0 0 32 32" fill="none">
            <path d="M7 2h6l1 4-4 1 5 10" stroke="#1e293b" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M10 9c-1-2 2-4 4-2l7 13-7 4-5-11c-1-2-1-3 1-4Z" fill="#dc2626" stroke="#7f1d1d" />
            <path d="m12 10 5 10" stroke="#fca5a5" strokeWidth="2" strokeLinecap="round" />
            <path d="M16 21h6l6 4v4H11v-4l5-4Z" fill="#b91c1c" stroke="#7f1d1d" />
            <path d="M12 28h16" stroke="#1e293b" strokeWidth="3" strokeLinecap="round" />
            <circle cx="15" cy="28" r="3" fill="#334155" />
          </svg>
        </div>
      </div>
    </div>
  );
}

function getAreaBadgeClasses(area) {
  const normalized = String(area || "").toLowerCase();
  if (normalized.includes("up")) {
    return "border-sky-300 bg-sky-200 text-sky-950";
  }
  if (normalized.includes("down")) {
    return "border-emerald-300 bg-emerald-200 text-emerald-950";
  }
  return "border-slate-300 bg-slate-200 text-slate-950";
}

function getAreaLabel(area) {
  const value = String(area || "").trim();
  if (!value) return "Area";
  return value
    .replace(/\s*\/\s*/g, " / ")
    .replace(/procedure room/i, "Procedure")
    .replace(/upstairs\s*\/\s*no pap/i, "Upstairs / No PAP")
    .replace(/downstairs/i, "Downstairs")
    .replace(/upstairs/i, "Upstairs");
}

export default function BoardDisplay({
  ROOM_OPTIONS,
  roomMap,
  allEncounterRows,
  getPatientBoardName,
  getStudentBoardName,
  spanishBadge,
  priorityBadge,
  newReturningBadge,
  diabetesBadge,
  htnBadge,
  elevatorBadge,
  fluBadge,
  papBadge,
  getStatusClasses,
  todayStaffRoster,
  selectedClinicDate,
  tonightReservedRooms = [],
  boardMessage = null,
  womensHealthDayActive = false,
  womensHealthThemeActive = false,
}) {
  const [now, setNow] = useState(new Date());
  const viewportRef = useRef(null);
  const contentRef = useRef(null);
  const [layout, setLayout] = useState({ columns: 5, width: 1440, scale: 1, left: 0 });

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(interval);
  }, []);

  const roster = useMemo(
    () =>
      todayStaffRoster || {
        attendings: "",
        residents: "",
        upperLevels: "",
      },
    [todayStaffRoster]
  );

  const clinicDateLabel = selectedClinicDate
    ? new Date(`${selectedClinicDate}T12:00:00`).toLocaleDateString()
    : "";

  function getReservedSpecialtyForRoom(roomNumber) {
    return (tonightReservedRooms || []).find(
      (reserved) => String(reserved.roomNumber) === String(roomNumber)
    );
  }

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return;

    function updateLayout() {
      const { clientWidth, clientHeight } = viewport;
      if (!clientWidth || !clientHeight) return;

      // Measure the board at its natural size. Scaling the outer viewport never
      // changes this measurement, so zoom and monitor changes cannot compound.
      const next = getDisplayBoardLayout(clientWidth, clientHeight, ROOM_OPTIONS.length, content.scrollHeight);
      setLayout(current => (
        current.columns === next.columns && current.width === next.width &&
        current.scale === next.scale && current.left === next.left
          ? current : next
      ));
    }

    const observer = new ResizeObserver(updateLayout);
    observer.observe(viewport);
    observer.observe(content);
    updateLayout();
    return () => observer.disconnect();
  }, [ROOM_OPTIONS.length, layout.width, layout.columns]);

  return (
    <div
      ref={viewportRef}
      className="relative h-dvh overflow-hidden bg-slate-900"
      data-womens-health-theme={womensHealthThemeActive ? "rose" : undefined}
      data-womens-health-board={womensHealthThemeActive ? "true" : undefined}
    >
      <div
        ref={contentRef}
        className="absolute top-0 flex flex-col p-3 text-white"
        style={{
          transform: `scale(${layout.scale})`,
          transformOrigin: "top left",
          width: layout.width,
          left: layout.left,
        }}
      >
        <div className="mb-2 shrink-0">
          <div className="flex flex-wrap items-start justify-between gap-2 2xl:gap-3">
            <div className="flex min-w-0 flex-1 flex-wrap items-start gap-2 2xl:gap-3">
              <div className="shrink-0 rounded-xl border border-slate-600 bg-slate-800/55 px-2.5 py-1.5 shadow">
                <h1 className="text-[clamp(1rem,1.25vw,1.45rem)] font-extrabold leading-tight">
                  {womensHealthDayActive ? "Women’s Health Day Board" : "Free Clinic Board"}
                </h1>
                <p className="text-[0.7rem] font-semibold leading-tight text-slate-300 xl:text-xs">
                  {womensHealthDayActive ? "Preventive care · Live clinic display" : "Live Display"}
                </p>
                {clinicDateLabel ? (
                  <p className="text-[0.65rem] font-bold leading-tight text-slate-400 xl:text-[0.7rem]">
                    Clinic Date: {clinicDateLabel}
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => {
                  const change = document.fullscreenElement
                    ? document.exitFullscreen()
                    : viewportRef.current?.requestFullscreen?.();
                  change?.catch(error => console.warn("Could not change board fullscreen mode:", error));
                }}
                className="shrink-0 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-bold"
              >
                Toggle Full Screen
              </button>

              {(roster.attendings || roster.residents || roster.upperLevels) && (
                <div className="flex min-w-[360px] flex-1 flex-wrap justify-center gap-1.5 xl:gap-2">
                  {[
                    { label: "Attendings", value: roster.attendings, tone: "text-sky-200" },
                    { label: "Residents / Fellows", value: roster.residents, tone: "text-violet-200" },
                    { label: "MS III / IV", value: roster.upperLevels, tone: "text-emerald-200" },
                  ].map((section) => {
                    const names = String(section.value || "")
                      .split(",")
                      .map((name) => name.trim())
                      .filter(Boolean);

                    const maxNames = section.label === "MS III / IV" ? 15 : 10;
                    const compactNames = names.length > 6;
                    const veryCompactNames = names.length > 10;

                    return (
                      <div
                        key={section.label}
                        className="min-w-[12rem] flex-1 rounded-xl border border-slate-600 bg-slate-800/70 px-2 py-1.5 shadow"
                      >
                        <div
                          className={`mb-1 border-b border-slate-600 pb-0.5 text-center text-[0.65rem] font-extrabold uppercase tracking-wide leading-tight xl:text-[0.72rem] ${section.tone}`}
                        >
                          {section.label}
                        </div>

                        <div className="grid grid-cols-3 justify-center gap-x-2 gap-y-0.5">
                          {names.slice(0, maxNames).map((name, idx) => (
                            <div
                              key={`${section.label}-${idx}`}
                              className={`whitespace-normal break-words text-center font-bold leading-tight text-white ${
                                veryCompactNames
                                  ? "text-[0.62rem] xl:text-[0.7rem]"
                                  : compactNames
                                    ? "text-[0.7rem] xl:text-xs"
                                    : "text-xs xl:text-sm"
                              }`}
                              title={name}
                            >
                              {idx + 1}. {name}
                            </div>
                          ))}
                        </div>

                        {names.length > maxNames && (
                          <div className="mt-0.5 text-center text-[10px] font-semibold text-slate-300">
                            +{names.length - maxNames} more
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex min-w-fit shrink-0 items-start justify-end gap-2 xl:gap-3">
              <div className="min-w-0 rounded-xl bg-slate-800/85 px-3 py-2 text-slate-100 shadow">
                <p className="mb-0.5 text-sm font-bold text-white xl:mb-1 xl:text-base">
                  Connect Here
                </p>

                <p className="text-[0.68rem] leading-4 xl:text-xs">
                  <span className="font-semibold">WiFi:</span> {WIFI_NAME}
                </p>

                <p className="text-[0.68rem] leading-4 xl:text-xs">
                  <span className="font-semibold">Password:</span> {WIFI_PASSWORD}
                </p>
              </div>

              <div className="shrink-0 text-right text-xs text-slate-300 xl:text-sm">
                {formatDate(now)}
                <br />
                {now.toLocaleTimeString()}
              </div>
            </div>
          </div>

          {(() => {
            const alert = getClinicAlert(now);
            if (!alert) return null;

            const colorMap = {
              low: "bg-blue-100 text-blue-900 border-blue-300",
              medium: "bg-yellow-100 text-yellow-900 border-yellow-300",
              high: "bg-orange-100 text-orange-900 border-orange-300",
              critical: "bg-red-100 text-red-900 border-red-300",
            };

            return (
              <div
                className={`mt-1.5 rounded-lg border px-2 py-1 text-center text-xs font-extrabold leading-tight xl:text-sm ${colorMap[alert.level]}`}
              >
                {alert.message}
              </div>
            );
          })()}
        </div>

        {boardMessage?.body ? (
          <div className="mb-2 shrink-0 rounded-xl border border-cyan-200 bg-cyan-100 px-4 py-2 text-center shadow">
            {boardMessage.title ? (
              <p className="text-sm font-black uppercase tracking-wide text-cyan-950 xl:text-base">
                {boardMessage.title}
              </p>
            ) : null}
            <p className="whitespace-pre-wrap text-base font-extrabold leading-tight text-cyan-950 xl:text-xl">
              {boardMessage.body}
            </p>
          </div>
        ) : null}

        <div className="mb-2 shrink-0 rounded-lg border border-amber-300 bg-amber-100 px-3 py-1.5 text-center shadow">
          <p className="text-base font-extrabold text-amber-950 xl:text-lg">
            ⚠️ Please inform board when your room is CLEANED & EMPTY!
          </p>
        </div>

        <div className="min-h-0 flex-1">
          <div
            className="grid auto-rows-fr gap-3"
            style={{
              gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
            }}
          >
            {ROOM_OPTIONS.map((room) => {
              const reservedSpecialty = getReservedSpecialtyForRoom(room.number);
              const computedRows = getRoomRows(allEncounterRows, room.number);
              const fallbackRows =
                computedRows.length > 0
                  ? computedRows
                  : (() => {
                      const slot = roomMap?.[room.number];
                      if (
                        slot &&
                        slot.encounter &&
                        slot.encounter.status !== "done" &&
                        slot.encounter.soapStatus !== "signed"
                      ) {
                        return [slot];
                      }
                      return [];
                    })();

              const rows = fallbackRows;
              const primaryRow = rows[0] || null;
              const primaryEncounter = primaryRow?.encounter || null;
              const primaryPatient = primaryRow?.patient || null;
              const occupied = Boolean(primaryEncounter);
              const grayRows = rows.slice(1);
              const showCleaningNotice = rows.some(({ encounter }) =>
                encounter.presentationCompletedAt && canCompletePresentation(encounter)
              );

              return (
                <div
                  key={room.number}
                  className={`flex min-h-[145px] min-w-0 flex-col overflow-hidden rounded-2xl border p-2.5 shadow xl:min-h-[158px] xl:p-3 ${
                    occupied
                      ? primaryEncounter.status === "roomed"
                        ? "border-green-300 bg-green-100 text-slate-900"
                        : primaryEncounter.status === "in_visit"
                          ? "border-blue-300 bg-blue-100 text-slate-900"
                          : "border-yellow-300 bg-yellow-100 text-slate-900"
                      : "border-slate-700 bg-slate-800 text-white"
                  }`}
                >
                  <div className="mb-1.5 flex shrink-0 items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-[clamp(1.25rem,1.65vw,1.95rem)] font-black leading-tight">
                      {room.label}
                    </p>
                    <div
                      className={`max-w-[48%] shrink-0 truncate rounded-full border px-1.5 py-0.5 text-center text-[clamp(0.6rem,0.75vw,0.82rem)] font-black uppercase tracking-wide ${getAreaBadgeClasses(
                        room.area
                      )}`}
                      title={room.area || "Area"}
                    >
                      {getAreaLabel(room.area)}
                    </div>
                  </div>

                  {reservedSpecialty && (
                    <div
                      className="mb-1.5 truncate rounded bg-violet-200 px-2 py-0.5 text-xs font-extrabold text-violet-950"
                      title={`${reservedSpecialty.specialty || reservedSpecialty.label} Reserved`}
                    >
                      {reservedSpecialty.specialty || reservedSpecialty.label} Reserved
                    </div>
                  )}

                  {occupied ? (
                    <div className="flex min-h-0 flex-1 flex-col gap-1.5">
                      <p
                        className="truncate text-[clamp(1.65rem,2.15vw,2.65rem)] font-black leading-tight"
                        title={getPatientBoardName(primaryPatient)}
                      >
                        {getPatientBoardName(primaryPatient)}
                      </p>

                      <div className="space-y-1 rounded-lg px-0 py-0.5 text-slate-950">
                        <p
                          className="flex min-w-0 items-baseline gap-1.5 leading-tight"
                          title={getStudentBoardName(primaryEncounter.assignedStudent)}
                        >
                          <span className="shrink-0 text-[clamp(0.78rem,0.9vw,1rem)] font-bold tracking-wide">
                            Student:
                          </span>
                          <span className="min-w-0 truncate text-[clamp(0.95rem,1.15vw,1.35rem)] font-semibold">
                            {getStudentBoardName(primaryEncounter.assignedStudent)}
                          </span>
                        </p>

                        {primaryEncounter.assignedUpperLevel && (
                          <p
                            className="flex min-w-0 items-baseline gap-1.5 leading-tight"
                            title={getStudentBoardName(primaryEncounter.assignedUpperLevel)}
                          >
                            <span className="shrink-0 text-[clamp(0.78rem,0.9vw,1rem)] font-bold tracking-wide">
                              Upper:
                            </span>
                            <span className="min-w-0 truncate text-[clamp(0.95rem,1.15vw,1.35rem)] font-semibold">
                              {getStudentBoardName(primaryEncounter.assignedUpperLevel)}
                            </span>
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1 overflow-hidden">
                        {getEncounterVisitTypeKey(primaryEncounter) !== "general" && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-xs font-extrabold ${
                              VISIT_TYPE_BADGE_STYLES[
                                getEncounterVisitTypeKey(primaryEncounter)
                              ]?.badgeClass
                            }`}
                          >
                            {
                              VISIT_TYPE_BADGE_STYLES[
                                getEncounterVisitTypeKey(primaryEncounter)
                              ]?.label
                            }
                          </span>
                        )}

                        {newReturningBadge?.(primaryEncounter)}
                      <BreastExamBadge encounter={primaryEncounter} />
                        {priorityBadge(primaryEncounter)}
                        {spanishBadge(primaryEncounter)}
                        {htnBadge?.(primaryEncounter)}
                        {diabetesBadge(primaryEncounter)}
                        {fluBadge?.(primaryEncounter)}
                        {elevatorBadge(primaryEncounter)}
                        {papBadge?.(primaryEncounter)}
                      </div>

                      <span
                        className={`inline-block self-start rounded-full border px-2 py-0.5 text-xs font-extrabold ${getStatusClasses(
                          primaryEncounter.status
                        )}`}
                      >
                        {getStatusLabel(
                          primaryEncounter.status,
                          primaryEncounter.soapStatus
                        )}
                      </span>

                      {grayRows.length > 0 && (
                        <div className="mt-auto space-y-1 pt-1">
                          {grayRows.slice(0, 2).map(({ patient, encounter }) => (
                            <div
                              key={encounter.id}
                              className="rounded-lg bg-slate-500/25 px-2 py-1 text-sm font-bold text-slate-950"
                            >
                              <div className="truncate font-extrabold leading-tight">
                                {getPatientBoardName(patient)}
                              </div>

                              <div className="mt-0.5 truncate text-xs font-bold opacity-90">
                                {encounter.assignedStudent
                                  ? `Student: ${getStudentBoardName(encounter.assignedStudent)}`
                                  : ""}
                                {encounter.assignedUpperLevel
                                  ? `${
                                      encounter.assignedStudent ? " • " : ""
                                    }Upper: ${getStudentBoardName(
                                      encounter.assignedUpperLevel
                                    )}`
                                  : ""}
                              </div>
                            </div>
                          ))}

                          {grayRows.length > 2 && (
                            <div className="rounded-lg bg-slate-500/25 px-2 py-1 text-sm font-bold text-slate-950">
                              +{grayRows.length - 2} more
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-1 flex-col items-center justify-center space-y-2 text-center">
                      <p className="text-[clamp(1.35rem,1.85vw,2rem)] font-black opacity-90">
                        Available
                      </p>
                      <p className="text-[clamp(0.9rem,1.1vw,1.15rem)] font-bold opacity-70">
                        No patient assigned
                      </p>
                    </div>
                  )}
                  {showCleaningNotice && <RoomCleaningNotice />}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
