import { VirtualFileSystem } from "./labs/lab-filesystem.js";
import { fileSystems } from "./labs/lab-filesystems.js";
import { TerminalEngine } from "./labs/lab-terminal.js";
import { CommandHistory } from "./labs/lab-history.js";
import { MissionScoring } from "./labs/lab-scoring.js";
import { AIMentor } from "./labs/lab-ai.js";
import { NetworkMap } from "./labs/lab-network.js";
import { LabUtils } from "./labs/lab-utils.js";


// ==============================
// GLOBAL STATE
// ==============================

let masterLabs = {};
let currentLabID = '';
let score = 100;
let completedTasks = 0;
let attemptedTasks = new Set();
let hintIndex = 0;


// ===================================
// LAB ENGINE MODULES
// ===================================

const vfs = new VirtualFileSystem();

const history = new CommandHistory();

const scoring = new MissionScoring();

const mentor = new AIMentor();

const network = new NetworkMap();

let terminalEngine = null;

// ===================================
// EVIDENCE COLLECTION STATE
// ===================================

let collectedEvidence = [];


// ==============================
// SYSTEM CLOCK
// ==============================

function startSystemClock() {
    const update = () => {
        const now = new Date();
        const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const el = document.getElementById('system-clock');
        if (el) el.innerText = timeStr;
    };
    update();
    setInterval(update, 1000);
}


// ===============================
// Lab UI State
// ===============================

let currentObjectiveIndex = 0;

let missionObjectives = [];

let missionProgress = 0;

const terminal =
    document.getElementById("lab-terminal");

const progressFill =
    document.getElementById("mission-progress");

const progressPercent =
    document.getElementById("progress-percent");


// ===============================
// Terminal Output
// ===============================

function printTerminal(text) {

    const line = document.createElement("div");
    line.className = "log-entry";
    line.textContent = text;

    const inputLine = terminal.querySelector(".terminal-input-line");

    if (inputLine) {
        terminal.insertBefore(line, inputLine);
    } else {
        terminal.appendChild(line);
    }

    terminal.scrollTop = terminal.scrollHeight;
}

// ===============================
// Boot Sequence
// ===============================

async function bootSequence() {

    terminal.innerHTML = "";

    const bootMessages = [

        "====================================================",
        " AKWIRE CYBER RANGE v2.0",
        " Secure Operations Environment",
        "====================================================",
        "",
        "Loading secure environment...",
        "Initializing virtual network...",
        "Connecting to Security Operations Center...",
        "Loading mission...",
        "Mission Ready.",
        ""

    ];

    for (const msg of bootMessages) {

        printTerminal(msg);

        await new Promise(resolve =>
            setTimeout(resolve, 300)
        );
    }

}


function loadMissionObjectives(tasks) {

    missionObjectives = tasks;

    currentObjectiveIndex = 0;

    renderObjectives();

    updateMissionProgress();
}


function renderObjectives() {

    const container = document.querySelector(".task-card");

    container.innerHTML = "";

    missionObjectives.forEach((task, index) => {

        const row = document.createElement("div");
        row.className = "task-item";

        row.innerHTML = `
            <label style="display:flex;align-items:center;gap:8px;">
                <input
                    type="checkbox"
                    id="${task.id}"
                    disabled
                    ${index < currentObjectiveIndex ? "checked" : ""}
                >
                <span>${task.label}</span>
            </label>
        `;

        container.appendChild(row);

    });

}

function updateMissionProgress() {
    const totalTasks = masterLabs[currentLabID]?.tasks?.length || 0;

    const percent = totalTasks > 0
        ? (attemptedTasks.size / totalTasks) * 100
        : 0;

    const bar = document.getElementById("mission-progress");
    const text = document.getElementById("progress-percent");

    if (bar) {
        bar.style.width = percent + "%";
    }

    if (text) {
        text.textContent = Math.round(percent) + "%";
    }
}


function completeObjective() {

    currentObjectiveIndex++;

    renderObjectives();

    updateMissionProgress();

}



// ==============================
// FETCH LAB FROM BACKEND
// ==============================

async function fetchLabFromBackend(labID) {

    const user = JSON.parse(localStorage.getItem("user"));

    if (!user || !user._id) {
        window.location.href = "login.html";
        return;
    }

    const res = await fetch(
        `https://akwire-api.onrender.com/api/labs/${labID}`,
        {
            credentials: "include"
        }
    );

    const data = await res.json();

console.log("LAB DATA:", JSON.stringify(data, null, 2));
console.log("Loaded Lab:", data.labId);
console.log("Loaded Title:", data.title);
console.log("Loaded Tasks:", data.tasks);
console.log("Task Questions:", data.tasks?.map(task => task.question));

    masterLabs[labID] = data;
    currentLabID = labID;

    // Render the lab after it has been loaded
    loadLab(labID);

    loadSavedReports(labID);

// ------------------------------
// Initialize Lab Modules
// ------------------------------

console.log("Current Lab ID:", labID);
console.log("Filesystem Found:", !!fileSystems[labID]);
console.log("Available Filesystems:", Object.keys(fileSystems));

    // Load this lab's filesystem.
    // Reset it when the lab has no configured filesystem.
    vfs.load(data.filesystem || fileSystems[labID] || {});

    if (!terminalEngine) {
        terminalEngine = new TerminalEngine(
            vfs,
            document.getElementById("lab-terminal")
        );
    }

    mentor.loadLab(data);

    if (data.network) {
        network.load(data.network);
    }

    scoring.start(data.tasks.length);

}


// ==============================
// LOAD LAB MENU
// ==============================


async function loadLabMenu() {

    const user = JSON.parse(localStorage.getItem("user"));

    if (!user || !user._id) {
        window.location.href = "login.html";
        return;
    }

    try {
        const res = await fetch(
            "https://akwire-api.onrender.com/api/labs",
            {
                credentials: "include"
            }
        );

        if (!res.ok) {
            console.error("Failed to load labs:", res.status);
            return;
        }

        const labs = await res.json();

        const dropdown = document.getElementById("lab-select");

        if (!dropdown) return;

        dropdown.innerHTML = "";

        labs.forEach(lab => {

            const option = document.createElement("option");

            option.value = lab.labId;

            switch (lab.status) {

                case "completed":
                    option.textContent = `✅ ${lab.title} (Completed)`;
                    break;

                case "in-progress":
                    option.textContent = `🟡 ${lab.title} (In Progress)`;
                    break;

                case "unlocked":
                    option.textContent = `🟢 ${lab.title} (Available)`;
                    break;

                default:
                    option.textContent = `🔒 ${lab.title} (Locked)`;
                    option.disabled = true;
            }

            dropdown.appendChild(option);
        });

        return labs;

    } catch (error) {
        console.error("Unable to load lab menu:", error);
    }
}


// ==============================
// LOAD LAB INTO UI
// ==============================

function loadLab(labID) {

    const lab = masterLabs[labID];
    if (!lab) return;

    currentLabID = labID;

    loadEvidence(labID);

    const terminalBody = document.getElementById("lab-terminal");

    if (terminalBody) {
        delete terminalBody.dataset.labFinalized;
    }

    // Restore saved progress from the backend.
    const savedAttempts = Array.isArray(lab.attemptedTaskIds)
        ? lab.attemptedTaskIds
        : [];

    const savedCompleted = Array.isArray(lab.completedTaskIds)
        ? lab.completedTaskIds
        : [];

    attemptedTasks = new Set(savedAttempts);

    completedTasks = savedCompleted.length;

    const savedHints = Number(lab.hintsUsed) || 0;
    const savedWrongAnswers = Number(lab.wrongAnswers) || 0;

    score = Math.max(
        0,
        100 - (savedHints * 10) - (savedWrongAnswers * 5)
    );

    hintIndex = savedHints;

    document.getElementById('briefing-header').innerText = `OPERATION: ${lab.title.toUpperCase()}`;
    const briefingBody = document.getElementById("briefing-body");

    if (briefingBody) {
        briefingBody.innerHTML = "";

        const briefing = document.createElement("p");
        briefing.textContent = lab.briefing || "";
        briefingBody.appendChild(briefing);
    }

    
// Show Restart button when loading an already-completed mission.
    if (briefingBody && lab.status === "completed") {
        const restartButton = document.createElement("button");

        restartButton.type = "button";
        restartButton.textContent = "RESTART MISSION";
        restartButton.style.cssText =
            "margin-top:15px;padding:10px 18px;cursor:pointer;";

        restartButton.addEventListener("click", async () => {
            const confirmed = window.confirm(
                "Restart this mission? Your current progress will be reset."
            );

            if (!confirmed) return;

            restartButton.disabled = true;
            restartButton.textContent = "RESTARTING...";

            try {
                const response = await fetch(
                    `https://akwire-api.onrender.com/api/labs/${encodeURIComponent(currentLabID)}/restart`,
                    {
                        method: "POST",
                        credentials: "include"
                    }
                );

                const result = await response.json();

                if (!response.ok) {
                    throw new Error(
                        result.message || "Unable to restart mission."
                    );
                }

                window.location.reload();

            } catch (error) {
                console.error("Mission restart failed:", error);
                alert(error.message);

                restartButton.disabled = false;
                restartButton.textContent = "RESTART MISSION";
            }
        });

        briefingBody.appendChild(restartButton);
    }


    const objectiveText = document.getElementById("objective-text");

        if (objectiveText) {
            objectiveText.innerText =
                lab.tasks.length > 0
                    ? lab.tasks[0].label
                    : lab.objective;
        }

// ===============================
// Render Mission Objectives
// ===============================

    const objectivesContainer =
        document.getElementById("mission-objectives");

    if (objectivesContainer) {

        objectivesContainer.innerHTML = "";

        lab.tasks.forEach((task, index) => {

            const wasAttempted = attemptedTasks.has(task.id);

        objectivesContainer.innerHTML += `
            <div
                id="objective-${index}"
                class="objective-item ${wasAttempted ? "completed" : ""}">

                <span class="objective-check">
                    ${wasAttempted ? "✓" : "☐"}
                </span>

                <span>${task.label}</span>

            </div>
        `;

        });

    }
    
    // Find the first objective that has not been attempted.
    currentObjectiveIndex = lab.tasks.findIndex(
        task => !attemptedTasks.has(task.id)
    );

    if (currentObjectiveIndex === -1) {
        currentObjectiveIndex = lab.tasks.length;
    }


    if (objectiveText) {
        objectiveText.textContent =
            currentObjectiveIndex < lab.tasks.length
                ? lab.tasks[currentObjectiveIndex].label
                : "Mission Complete";
    }

    missionProgress = 0;

    updateMissionProgress();

}


// Safely escape evidence text before displaying it.
function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}


// ===================================
// EVIDENCE COLLECTION
// ===================================


function renderEvidence() {

    const container = document.getElementById("evidence-list");

    if (!container) return;

    if (collectedEvidence.length === 0) {

        container.innerHTML = `
            <p class="coming-soon">
                No evidence collected yet.
            </p>
        `;

        return;
    }

    container.innerHTML = collectedEvidence.map((item, index) => `

        <div class="evidence-item">

            <strong>Evidence ${index + 1}</strong>

            <p><strong>Type:</strong> ${escapeHtml(item.type)}</p>

            <p><strong>Finding:</strong> ${escapeHtml(item.value)}</p>

            <p><strong>Notes:</strong> ${escapeHtml(item.notes)}</p>

            <div class="evidence-actions">

                <button
                    type="button"
                    class="btn-secondary edit-evidence-btn"
                    data-evidence-id="${escapeHtml(item._id)}">
                    Edit
                </button>

                <button
                    type="button"
                    class="btn-secondary delete-evidence-btn"
                    data-evidence-id="${escapeHtml(item._id)}">
                    Delete
                </button>

            </div>

        </div>

    `).join("");

}



// ===================================
// EDIT EVIDENCE
// ===================================

async function editEvidence(evidenceId) {

    const item = collectedEvidence.find(
        evidence => evidence._id === evidenceId
    );

    if (!item) return;

    const type = prompt("Evidence Type:", item.type);
    if (type === null) return;

    const value = prompt("Evidence Finding:", item.value);
    if (value === null) return;

    const notes = prompt("Investigation Notes:", item.notes);
    if (notes === null) return;

    try {

        const response = await fetch(
            `${EVIDENCE_API_URL}/${encodeURIComponent(currentLabID)}/evidence/${encodeURIComponent(evidenceId)}`,
            {
                method: "PUT",
                credentials: "include",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    type,
                    value,
                    notes
                })
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Unable to update evidence.");
        }

        collectedEvidence = result.evidence || [];

        renderEvidence();

    } catch (error) {

        console.error("Evidence update failed:", error);
        alert(error.message);

    }

}


// ===================================
// DELETE EVIDENCE
// ===================================

async function deleteEvidence(evidenceId) {

    const confirmed = confirm(
        "Are you sure you want to delete this evidence?"
    );

    if (!confirmed) return;

    try {

        const response = await fetch(
            `${EVIDENCE_API_URL}/${encodeURIComponent(currentLabID)}/evidence/${encodeURIComponent(evidenceId)}`,
            {
                method: "DELETE",
                credentials: "include"
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Unable to delete evidence.");
        }

        collectedEvidence = result.evidence || [];

        renderEvidence();

    } catch (error) {

        console.error("Evidence deletion failed:", error);
        alert(error.message);

    }

}


// ===================================
// EVIDENCE BUTTON EVENTS
// ===================================

document.getElementById("evidence-list")
    ?.addEventListener("click", event => {

        const editButton = event.target.closest(".edit-evidence-btn");
        const deleteButton = event.target.closest(".delete-evidence-btn");

        if (editButton) {
            editEvidence(editButton.dataset.evidenceId);
        }

        if (deleteButton) {
            deleteEvidence(deleteButton.dataset.evidenceId);
        }

    });



// ===================================
// ADD EVIDENCE
// ===================================



const EVIDENCE_API_URL =
    "https://akwire-api.onrender.com/api/labs";


// ===================================
// SAVE EVIDENCE
// ===================================

async function addEvidence(event) {

    event.preventDefault();

    const type = document.getElementById("evidence-type");
    const value = document.getElementById("evidence-value");
    const notes = document.getElementById("evidence-notes");

    if (!type || !value || !notes || !currentLabID) return;

    if (!type.value || !value.value.trim() || !notes.value.trim()) {
        return;
    }

    const submitButton = event.submitter ||
        document.querySelector("#evidence-form button[type='submit']");

    if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = "SAVING...";
    }

    try {

        const response = await fetch(
            `${EVIDENCE_API_URL}/${encodeURIComponent(currentLabID)}/evidence`,
            {
                method: "POST",
                credentials: "include",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    type: type.value,
                    value: value.value.trim(),
                    notes: notes.value.trim()
                })
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message || "Unable to save evidence."
            );
        }

        collectedEvidence = result.evidence || [];

        renderEvidence();

        document.getElementById("evidence-form").reset();

    } catch (error) {

        console.error("Evidence save failed:", error);

        alert(error.message || "Unable to save evidence.");

    } finally {

        if (submitButton) {
            submitButton.disabled = false;
            submitButton.textContent = "Add Evidence";
        }

    }
}


// ===================================
// LOAD SAVED EVIDENCE
// ===================================

async function loadEvidence(labID) {

    collectedEvidence = [];
    renderEvidence();

    if (!labID) return;

    try {

        const response = await fetch(
            `${EVIDENCE_API_URL}/${encodeURIComponent(labID)}/evidence`,
            {
                credentials: "include"
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message || "Unable to load evidence."
            );
        }

        if (currentLabID !== labID) return;

        collectedEvidence = Array.isArray(result.evidence)
            ? result.evidence
            : [];

        renderEvidence();

    } catch (error) {

        console.error("Evidence retrieval failed:", error);

        const container = document.getElementById("evidence-list");

        if (container) {
            container.textContent = "Unable to load saved evidence.";
        }

    }
}



// ===================================
// EVIDENCE FORM INITIALIZATION
// ===================================

const evidenceForm = document.getElementById("evidence-form");

if (evidenceForm) {

    evidenceForm.addEventListener("submit", addEvidence);

}


const reportButton =
    document.getElementById("generate-incident-report");

if (reportButton) {
    reportButton.addEventListener(
        "click",
        generateIncidentReport
    );
}

// Investigation Workspace
const workspaceModal = document.getElementById(
    "investigation-workspace-modal"
);

const openWorkspaceButton = document.getElementById(
    "open-investigation-workspace"
);

const closeWorkspaceButton = document.getElementById(
    "close-investigation-workspace"
);

if (openWorkspaceButton && workspaceModal) {
    openWorkspaceButton.addEventListener("click", () => {
        workspaceModal.classList.add("active");
    });
}

if (closeWorkspaceButton && workspaceModal) {
    closeWorkspaceButton.addEventListener("click", () => {
        workspaceModal.classList.remove("active");
    });
}

if (workspaceModal) {
    workspaceModal.addEventListener("click", (event) => {
        if (event.target === workspaceModal) {
            workspaceModal.classList.remove("active");
        }
    });
}


// ===================================
// INCIDENT REPORT GENERATOR
// ===================================


async function generateIncidentReport() {

    const reportContainer =
        document.getElementById("incident-report");

    if (!reportContainer) return;

    if (collectedEvidence.length === 0) {
        reportContainer.textContent =
            "Collect evidence before generating an incident report.";
        return;
    }

    const lab = masterLabs[currentLabID];

    const reportDate = new Date().toLocaleString();

    const reportTitle =
        `${lab?.title || currentLabID} - Incident Report`;

    const reportText = [
        "AKWIRE CYBER RANGE",
        "INCIDENT INVESTIGATION REPORT",
        "",
        `Mission: ${lab?.title || currentLabID}`,
        `Investigation Date: ${reportDate}`,
        `Total Evidence Collected: ${collectedEvidence.length}`,
        "",
        "EVIDENCE FINDINGS",
        "",
        ...collectedEvidence.flatMap((item, index) => [
            `Evidence ${index + 1}`,
            `Type: ${item.type}`,
            `Finding: ${item.value}`,
            `Notes: ${item.notes}`,
            ""
        ]),
        "ANALYST CONCLUSION",
        "Review the collected evidence and document the incident conclusion.",
        "",
        "END OF REPORT"
    ].join("\n");

    const evidenceDetails = collectedEvidence.map((item, index) => `
        <div class="report-evidence">

            <h4>Evidence ${index + 1}</h4>

            <p><strong>Type:</strong> ${escapeHtml(item.type)}</p>

            <p><strong>Finding:</strong> ${escapeHtml(item.value)}</p>

            <p><strong>Investigation Notes:</strong></p>

            <p>${escapeHtml(item.notes)}</p>

        </div>
    `).join("");

    reportContainer.innerHTML = `
        <div class="incident-report-content">

            <h3>AKWIRE CYBER RANGE</h3>

            <h4>INCIDENT INVESTIGATION REPORT</h4>

            <p>
                <strong>Mission:</strong>
                ${escapeHtml(lab?.title || currentLabID)}
            </p>

            <p>
                <strong>Investigation Date:</strong>
                ${escapeHtml(reportDate)}
            </p>

            <p>
                <strong>Total Evidence:</strong>
                ${collectedEvidence.length}
            </p>

            <hr>

            <h4>Evidence Findings</h4>

            ${evidenceDetails}

            <hr>

            <h4>Analyst Conclusion</h4>

            <p>
                Review the collected evidence and document
                the incident conclusion.
            </p>

            <p><strong>END OF REPORT</strong></p>

            <button
                type="button"
                id="save-incident-report"
                class="btn-secondary">
                Save Report
            </button>

            <button
                type="button"
                id="copy-incident-report"
                class="btn-secondary">
                Copy Report
            </button>

        </div>
    `;

    // SAVE REPORT TO MONGODB
    const saveButton =
        document.getElementById("save-incident-report");

    if (saveButton) {

    
        saveButton.addEventListener("click", async () => {

            if (
                saveButton.disabled ||
                saveButton.dataset.saving === "true" ||
                saveButton.dataset.saved === "true"
            ) {
                return;
            }

            saveButton.disabled = true;
            saveButton.textContent = "SAVING...";
            saveButton.dataset.saving = "true";

            try {

                const response = await fetch(
                    `${EVIDENCE_API_URL}/${encodeURIComponent(currentLabID)}/reports`,
                    {
                        method: "POST",
                        credentials: "include",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            title: reportTitle,
                            content: reportText
                        })
                    }
                );

                const result = await response.json();

                if (!response.ok) {
                    throw new Error(
                        result.message || "Unable to save report."
                    );
                }

                saveButton.textContent = "Report Saved!";
                saveButton.dataset.saved = "true";

            } catch (error) {

                console.error("Report saving failed:", error);

                alert(error.message || "Unable to save report.");

                saveButton.disabled = false;
                saveButton.textContent = "Save Report";

            } finally {

                saveButton.dataset.saving = "false";

            }

        });


    }

    // COPY REPORT
    const copyButton =
        document.getElementById("copy-incident-report");

    if (copyButton) {

        copyButton.addEventListener("click", async () => {

            try {

                await navigator.clipboard.writeText(reportText);

                copyButton.textContent = "Report Copied!";

            } catch (error) {

                console.error("Report copy failed:", error);

                copyButton.textContent = "Copy Failed";

            }

        });

    }

}



// ===================================
// LOAD SAVED INCIDENT REPORTS
// ===================================


async function loadSavedReports(labID) {

    const container =
        document.getElementById("incident-report");

    if (!container || !labID) return;

    try {

        const response = await fetch(
            `${EVIDENCE_API_URL}/${encodeURIComponent(labID)}/reports`,
            {
                credentials: "include"
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message || "Unable to load saved reports."
            );
        }

        if (currentLabID !== labID) return;

        const reports = Array.isArray(result.reports)
            ? result.reports
            : [];

        if (reports.length === 0) {

            container.innerHTML = `
                <h3>Saved Incident Reports</h3>
                <p>No saved incident reports yet.</p>
            `;

            return;
        }

        container.innerHTML = `
            <h3>Saved Incident Reports</h3>

            ${reports.map(report => `
                <div class="evidence-item">

                    <strong>${escapeHtml(report.title)}</strong>

                    <p>
                        Generated:
                        ${escapeHtml(
                            new Date(report.generatedAt).toLocaleString()
                        )}
                    </p>

                    <button
                        type="button"
                        class="btn-secondary view-saved-report"
                        data-report-id="${escapeHtml(report._id)}">

                        View Report

                    </button>

                </div>
            `).join("")}
        `;

        container.querySelectorAll(".view-saved-report")
            .forEach(button => {

                button.addEventListener("click", () => {

                    const report = reports.find(
                        item => item._id === button.dataset.reportId
                    );

                    if (report) {
                        openIncidentReport(report);
                    }

                });

            });

    } catch (error) {

        console.error("Saved report retrieval failed:", error);

        container.textContent =
            "Unable to retrieve saved incident reports.";

    }
}


// ===================================
// INCIDENT REPORT DOCUMENT VIEWER
// ===================================

function openIncidentReport(report) {

    document.getElementById("incident-report-modal")?.remove();

    const modal = document.createElement("div");

    modal.id = "incident-report-modal";
    modal.className = "incident-report-modal";

    modal.innerHTML = `
        <div class="incident-report-window">

            <div class="incident-report-toolbar">

                <h3>AKWIRE INCIDENT REPORT</h3>

                <button
                    type="button"
                    id="close-report-modal"
                    class="btn-secondary">
                    Close
                </button>

            </div>

            <div class="incident-report-document">

                <div class="report-document-header">

                    <h2>AKWIRE CYBER RANGE</h2>

                    <h3>INCIDENT INVESTIGATION REPORT</h3>

                    <p>${escapeHtml(report.title)}</p>

                </div>

                <pre class="saved-report-content">${escapeHtml(report.content)}</pre>

            </div>

            <div class="incident-report-actions">

                <button
                    type="button"
                    id="print-incident-report"
                    class="btn-secondary">
                    Print / Download PDF
                </button>

            </div>

        </div>
    `;

    document.body.appendChild(modal);

    const closeButton =
        document.getElementById("close-report-modal");

    closeButton.addEventListener("click", () => {
        modal.remove();
    });

    modal.addEventListener("click", event => {
        if (event.target === modal) {
            modal.remove();
        }
    });

    const printButton =
        document.getElementById("print-incident-report");

    printButton.addEventListener("click", () => {

        const printWindow = window.open("", "_blank");

        if (!printWindow) {
            alert("Please allow pop-ups to print the report.");
            return;
        }

        printWindow.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>${escapeHtml(report.title)}</title>

                <style>
                    body {
                        font-family: Arial, sans-serif;
                        padding: 40px;
                        color: #222;
                    }

                    h1, h2 {
                        text-align: center;
                    }

                    pre {
                        white-space: pre-wrap;
                        overflow-wrap: anywhere;
                        font-family: Arial, sans-serif;
                        line-height: 1.7;
                        font-size: 13px;
                    }

                    @media print {
                        body {
                            padding: 15px;
                        }
                    }
                </style>
            </head>

            <body>

                <h1>AKWIRE CYBER RANGE</h1>

                <h2>INCIDENT INVESTIGATION REPORT</h2>

                <pre>${escapeHtml(report.content)}</pre>

            </body>
            </html>
        `);

        printWindow.document.close();
        printWindow.focus();

        printWindow.onload = () => {
            printWindow.print();
        };

    });

}




// ==============================
// TASK COMPLETION
// ==============================



function renderAnalysisQuestion(task) {

    const lab = masterLabs[currentLabID];
    const briefingBody = document.getElementById("briefing-body");

    if (!lab || !briefingBody || !task) return;

    const questionIndex = lab.tasks.findIndex(
        item => item.id === task.id
    );

    if (questionIndex === -1) return;

    // Remove any previously displayed question.
    const previousQuestion = briefingBody.querySelector(
        ".analysis-question"
    );

    if (previousQuestion) {
        previousQuestion.remove();
    }

    const questionContainer = document.createElement("div");
    questionContainer.className = "analysis-question";

    const questionHeading = document.createElement("h4");
    questionHeading.textContent = `TASK ${questionIndex + 1}`;
    questionContainer.appendChild(questionHeading);

    const questionText = document.createElement("p");
    questionText.textContent =
        task.question || "No question provided.";

    questionContainer.appendChild(questionText);

    const answerInput = document.createElement("input");
    answerInput.type = "text";
    answerInput.id = "analysis-ans";
    answerInput.placeholder = "Enter your answer...";
    answerInput.autocomplete = "off";

    questionContainer.appendChild(answerInput);

    const submitButton = document.createElement("button");
    submitButton.type = "button";
    submitButton.textContent = "SUBMIT ANSWER";

    submitButton.addEventListener("click", () => {
        window.checkAns(task.id);
    });

    questionContainer.appendChild(submitButton);

    const feedback = document.createElement("p");
    feedback.id = "ans-feedback";
    questionContainer.appendChild(feedback);

    briefingBody.appendChild(questionContainer);
}


// ==============================
// ANSWER CHECK
// ==============================


window.checkAns = async function(taskId) {
    const answerInput = document.getElementById("analysis-ans");
    const feedback = document.getElementById("ans-feedback");

    if (!answerInput || !feedback) return;

    const answer = answerInput.value.trim();

    if (!answer) {
        feedback.textContent = "Please enter an answer.";
        feedback.style.color = "#facc15";
        return;
    }

    if (attemptedTasks.has(taskId)) {
        feedback.textContent = "This question has already been answered.";
        return;
    }

    answerInput.disabled = true;

    try {
        const response = await fetch(
            `https://akwire-api.onrender.com/api/labs/${encodeURIComponent(currentLabID)}/validate-answer`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "include",
                body: JSON.stringify({
                    taskId,
                    answer
                })
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                result.message || "Answer validation failed."
            );
        }

        // Record the question as attempted.
        attemptedTasks.add(taskId);

        if (result.correct) {
            completedTasks++;

            feedback.textContent = "✓ Correct. Analysis confirmed.";
            feedback.style.color = "#22c55e";

        } else {
            score = Math.max(0, score - 5);

            feedback.textContent =
                "✗ Incorrect. Moving to the next question. (-5 points)";

            feedback.style.color = "#ef4444";
        }

        const lab = masterLabs[currentLabID];

        if (!lab) return;

        // Mark the current objective as attempted.
        const taskIndex = lab.tasks.findIndex(
            task => task.id === taskId
        );

        if (taskIndex !== -1) {
            const objective = document.getElementById(
                `objective-${taskIndex}`
            );

            if (objective) {
                const check = objective.querySelector(".objective-check");

                if (check) {
                    check.textContent = "✓";
                }

                objective.classList.add("completed");
            }
        }

        // Advance the objective without displaying its question.
        currentObjectiveIndex = attemptedTasks.size;

        const objectiveText = document.getElementById("objective-text");

        if (objectiveText) {
            objectiveText.textContent =
                currentObjectiveIndex < lab.tasks.length
                    ? lab.tasks[currentObjectiveIndex].label
                    : "Mission Complete";
        }

        updateMissionProgress();

        // Finalize only after every question has been attempted.
        if (attemptedTasks.size === lab.tasks.length) {
            finalizeLab();
        }

    } catch (error) {
        console.error("Answer validation failed:", error);

        feedback.textContent =
            error.message || "Unable to validate your answer. Please try again.";

        feedback.style.color = "#ef4444";

        // Allow retry only when the server did not accept the submission.
        answerInput.disabled = false;
    }
};



// ==============================
// SAVE LAB RESULT
// ==============================

async function saveLabResult(totalTasks) {
    const user = JSON.parse(localStorage.getItem("user"));

    if (!user || !user._id) {
        console.error("Cannot save lab result: user not found.");
        return;
    }

    const lab = masterLabs[currentLabID];

    if (!lab) {
        console.error("Cannot save lab result: lab data not found.");
        return;
    }

    try {
        const response = await fetch(
            "https://akwire-api.onrender.com/api/labs/complete",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "include",
                body: JSON.stringify({
                    labId: currentLabID,
                    score: score,
                    completedTasks: totalTasks,
                    totalTasks: lab.tasks.length
                })
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || result.message || "Failed to save lab result.");
        }

        console.log("Lab result saved:", result);

        // Refresh the lab menu after the backend processes the unlock.
        await loadLabMenu();

    } catch (error) {
        console.error("Lab result save failed:", error);
    }
}




// ==============================
// FINAL RESULT
// ==============================


function finalizeLab() {
    const tBody = document.getElementById("lab-terminal");
    const lab = masterLabs[currentLabID];

    if (!tBody || !lab || !Array.isArray(lab.tasks)) {
        console.error("Cannot finalize lab: lab data is missing.");
        return;
    }

    // Prevent duplicate completion and duplicate result submissions.
    if (tBody.dataset.labFinalized === "true") {
        return;
    }

    tBody.dataset.labFinalized = "true";

    const totalTasks = lab.tasks.length;

    const report = currentLabID === "lab-04"
        ? {
            title: "INCIDENT REPORT",
            findings: [
                ["Incident", "Suspected SSH brute-force activity"],
                ["Source IP", "192.168.15.201"],
                ["Target service", "SSH (port 22)"],
                ["Additional exposed service", "FTP (port 21), according to the simulated scan"],
                ["Authentication evidence", "284 failed attempts reported in the lab evidence"],
                ["Credential exposure", "A password entry was found in secret_notes.txt"]
            ],
            recommendations: [
                "Restrict SSH access to authorized source addresses.",
                "Disable root SSH login and review password-based authentication settings.",
                "Disable FTP if it is not required and use a secure alternative where appropriate.",
                "Remove exposed credentials, rotate affected passwords, and store secrets securely.",
                "Review firewall rules and authentication logs for further suspicious activity."
            ]
        }
        : null;

    const container = document.createElement("section");
    container.className = "lab-final-report";
    container.style.cssText = [
        "border:2px solid #22c55e",
        "padding:20px",
        "margin:16px 0",
        "background:rgba(34,197,94,0.08)",
        "color:inherit",
        "text-align:left"
    ].join(";");

    const heading = document.createElement("h3");
    heading.textContent = "MISSION SUCCESS";
    heading.style.color = "#22c55e";
    container.appendChild(heading);

    const scoreText = document.createElement("p");
    scoreText.textContent = `FINAL SCORE: ${score}%`;
    container.appendChild(scoreText);

    if (report) {
        const reportHeading = document.createElement("h4");
        reportHeading.textContent = report.title;
        container.appendChild(reportHeading);

        const findingsList = document.createElement("ul");

        report.findings.forEach(([label, detail]) => {
            const item = document.createElement("li");
            const strong = document.createElement("strong");

            strong.textContent = `${label}: `;
            item.appendChild(strong);
            item.appendChild(document.createTextNode(detail));
            findingsList.appendChild(item);
        });

        container.appendChild(findingsList);

        const recommendationHeading = document.createElement("h4");
        recommendationHeading.textContent = "RECOMMENDED REMEDIATION";
        container.appendChild(recommendationHeading);

        const recommendationsList = document.createElement("ol");

        report.recommendations.forEach((recommendation) => {
            const item = document.createElement("li");
            item.textContent = recommendation;
            recommendationsList.appendChild(item);
        });

        container.appendChild(recommendationsList);

        const note = document.createElement("p");
        note.textContent =
            "Training note: Port scan results are simulated. " +
            "The lab evidence does not independently establish that encryption failed.";
        note.style.color = "#facc15";
        container.appendChild(note);
    }

    
    const restartButton = document.createElement("button");
    restartButton.type = "button";
    restartButton.textContent = "RESTART";

    restartButton.addEventListener("click", async () => {
        const confirmed = window.confirm(
            "Are you sure you want to restart this mission? Your current progress will be reset."
        );

        if (!confirmed) return;

        restartButton.disabled = true;
        restartButton.textContent = "RESTARTING...";

        try {
            const response = await fetch(
                `https://akwire-api.onrender.com/api/labs/${encodeURIComponent(currentLabID)}/restart`,
                {
                    method: "POST",
                    credentials: "include"
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.message || "Unable to restart mission."
                );
            }

            window.location.reload();

        } catch (error) {
            console.error("Mission restart failed:", error);

            alert(error.message);

            restartButton.disabled = false;
            restartButton.textContent = "RESTART";
        }
    });


    container.appendChild(restartButton);
    tBody.appendChild(container);

    // Preserve the existing backend save and lab menu refresh.
    saveLabResult(totalTasks);
}


// ==============================
// MAIN INIT (FIXED + HINT FIX)
// ==============================

document.addEventListener('DOMContentLoaded', async () => {

    startSystemClock();

    const dropdown = document.getElementById('lab-select');
    const hBtn = document.getElementById('hint-btn');
    const hText = document.getElementById('hint-text');
    const tInput = document.getElementById('terminal-input');
    const tBody = document.getElementById('lab-terminal');
    
    // Initialize the terminal engine once
    terminalEngine = new TerminalEngine(vfs, tBody);

    // Load labs
    // Load labs
    const labs = await loadLabMenu();

    if (labs && labs.length > 0) {

        // Continue an in-progress lab first.
        // Otherwise, load the first unlocked lab.
        const firstAvailable =
            labs.find(lab => lab.status === "in-progress") ||
            labs.find(lab => lab.status === "unlocked");

        if (firstAvailable) {
            if (dropdown) {
                dropdown.value = firstAvailable.labId;
            }

            await fetchLabFromBackend(firstAvailable.labId);
        } else {
            console.warn("No available labs found.");
        }

    }

    // Dropdown change
    if (dropdown) {
        dropdown.addEventListener("change", (e) => {
            fetchLabFromBackend(e.target.value);
        });
    }

    // ==========================
    // HINT SYSTEM FIXED
    // ==========================
    if (hBtn) {
    hBtn.addEventListener('click', async () => {

        const lab = masterLabs[currentLabID];

        if (!lab) return;

        if (!lab.hints || lab.hints.length === 0) {
            hText.textContent = "No hints available";
            hText.style.display = "block";
            hText.style.color = "#facc15";
            return;
        }

        if (hintIndex >= lab.hints.length) {
            hintIndex = 0;
        }

        const hintCode = document.createElement("code");

        hintCode.style.background = "#1e293b";
        hintCode.style.padding = "4px";
        hintCode.style.color = "#38bdf8";
        hintCode.textContent = lab.hints[hintIndex];

        hText.replaceChildren(hintCode);
        hText.style.display = "block";

        hintIndex++;
        score -= 10;

        try {
            const response = await fetch(
                `https://akwire-api.onrender.com/api/labs/${encodeURIComponent(currentLabID)}/hint-used`,
                {
                    method: "POST",
                    credentials: "include"
                }
            );

            const result = await response.json();

            if (!response.ok) {
                console.error("Hint tracking failed:", result.message);
            } else {
                console.log("Hint usage recorded:", result.hintsUsed);
            }

        } catch (error) {
            console.error("Unable to record hint usage:", error);
        }
    });
}


    // ==========================
    // TERMINAL ENGINE
    // ==========================

    
    if (tInput) {
        tInput.addEventListener("keydown", (e) => {
            if (e.key !== "Enter") return;

            e.preventDefault();

            const cmd = tInput.value.trim();
            if (!cmd) return;

            const inputLine = tInput.parentElement;
            const lab = masterLabs[currentLabID];

            const normalizeCommand = (value) =>
                typeof value === "string"
                    ? value.trim().toLowerCase().replace(/\s+/g, " ")
                    : "";

            const clean = normalizeCommand(cmd);

            // Display the entered command safely.
            const commandLine = document.createElement("div");
            commandLine.className = "log-entry";

            const prompt = document.createElement("span");
            prompt.className = "prompt";
            prompt.textContent = "# ";

            commandLine.appendChild(prompt);
            commandLine.appendChild(document.createTextNode(cmd));

            tBody.insertBefore(commandLine, inputLine);

            // Clear terminal output.
            if (clean === "clear") {
                Array.from(tBody.children).forEach((element) => {
                    if (
                        element !== inputLine &&
                        !element.contains(inputLine)
                    ) {
                        element.remove();
                    }
                });

                tInput.value = "";
                tBody.scrollTop = tBody.scrollHeight;
                return;
            }

            // Run the existing scenario or virtual terminal command.
            if (lab && lab.scenarios && lab.scenarios[clean]) {
                const response = document.createElement("div");
                response.className = "log-entry";
                response.textContent = lab.scenarios[clean];

                tBody.insertBefore(response, inputLine);
            } else {
                const output = terminalEngine
                    ? terminalEngine.execute(cmd)
                    : "Terminal engine is not initialized.";

                if (output) {
                    const response = document.createElement("div");
                    response.className = "log-entry";
                    response.textContent = String(output);

                    tBody.insertBefore(response, inputLine);
                }
            }

            // Check task commands AFTER either command execution path.
            if (lab && Array.isArray(lab.tasks)) {
                const matchedTask = lab.tasks.find((task) => {
                    const commands = Array.isArray(task.cmd)
                        ? task.cmd
                        : [task.cmd];

                    return commands.some(
                        (command) =>
                            normalizeCommand(command) === clean
                    );
                });


                const expectedTask = lab.tasks.find(
                    task => !attemptedTasks.has(task.id)
                );

                if (
                    matchedTask &&
                    expectedTask &&
                    matchedTask.id === expectedTask.id
                )
                    {
                    
                    const briefingBody =
                        document.getElementById("briefing-body");

                    if (briefingBody) {
                        briefingBody.innerHTML = "";

                        const briefing = document.createElement("p");
                        briefing.textContent = lab.briefing || "";

                        briefingBody.appendChild(briefing);

                        renderAnalysisQuestion(matchedTask);
                    }
                }
            }

            tInput.value = "";
            tBody.scrollTop = tBody.scrollHeight;
        });
    }



});


document.addEventListener("DOMContentLoaded", () => {

    const totalLabs = document.getElementById("totalLabs");

    // Only run dashboard code on pages that have dashboard cards
    if (!totalLabs) {
        return;
    }

    const user = JSON.parse(localStorage.getItem("user"));

    if (!user) {
        console.error("No user found");
        return;
    }

    loadDashboard(user._id);

});