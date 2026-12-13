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

    const percent =
        masterLabs[currentLabID]
            ? (completedTasks / masterLabs[currentLabID].tasks.length) * 100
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


function renderAnalysisQuestion(task, showNext = false) {

    const lab = masterLabs[currentLabID];
    const briefingBody = document.getElementById("briefing-body");

    if (!lab || !briefingBody || !task) return;

    const currentIndex = lab.tasks.findIndex(
        item => item.id === task.id
    );

    const questionIndex = showNext
        ? currentIndex + 1
        : currentIndex;

    const nextTask = lab.tasks[questionIndex];

    if (!nextTask) {
        const message = document.createElement("p");
        message.textContent = "All mission questions completed.";
        message.style.color = "#22c55e";
        briefingBody.appendChild(message);
        return;
    }

    const questionContainer = document.createElement("div");
    questionContainer.className = "analysis-question";

    const questionHeading = document.createElement("h4");
    questionHeading.textContent = `TASK ${questionIndex + 1}`;
    questionContainer.appendChild(questionHeading);

    const questionText = document.createElement("p");
    questionText.textContent = nextTask.question || "No question provided.";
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
        window.checkAns(nextTask.id);
    });

    questionContainer.appendChild(submitButton);

    const feedback = document.createElement("p");
    feedback.id = "ans-feedback";
    questionContainer.appendChild(feedback);

    briefingBody.appendChild(questionContainer);
}



// ==============================
// LOAD LAB INTO UI
// ==============================

function loadLab(labID) {

    const lab = masterLabs[labID];
    if (!lab) return;

    currentLabID = labID;

    const terminalBody = document.getElementById("lab-terminal");

    if (terminalBody) {
        delete terminalBody.dataset.labFinalized;
    }

    score = 100;
    completedTasks = 0;
    hintIndex = 0;

    document.getElementById('briefing-header').innerText = `OPERATION: ${lab.title.toUpperCase()}`;
    const briefingBody = document.getElementById("briefing-body");

    if (briefingBody) {
        briefingBody.innerHTML = "";

        const briefing = document.createElement("p");
        briefing.textContent = lab.briefing || "";
        briefingBody.appendChild(briefing);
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

            objectivesContainer.innerHTML += `
                <div
                    id="objective-${index}"
                    class="objective-item">

                    <span class="objective-check">☐</span>

                    <span>${task.label}</span>

                </div>
            `;

        });

    }
    
    currentObjectiveIndex = 0;

    missionProgress = 0;

    updateMissionProgress();

}


// ==============================
// TASK COMPLETION
// ==============================


function markComplete(task) {

    console.log("markComplete:", task.id);

    const lab = masterLabs[currentLabID];

    if (!lab) return;

    const taskIndex = lab.tasks.findIndex(
        t => t.id === task.id
    );

    if (taskIndex === -1) {
        console.error("Task not found:", task.id);
        return;
    }

    // Update the objective display if it exists.
    const item = document.getElementById(`objective-${taskIndex}`);

    if (item && item.dataset.completed !== "true") {

        item.dataset.completed = "true";

        const check = item.querySelector(".objective-check");

        if (check) {
            check.textContent = "☑";
            check.style.color = "#22c55e";
        }

        item.style.color = "#22c55e";

        completedTasks++;
    }

    updateMissionProgress();

    const objectiveText = document.getElementById("objective-text");

    if (objectiveText && task.nextObjective) {
        objectiveText.textContent = task.nextObjective;
    }

    // Display the next question.
    const briefingBody = document.getElementById("briefing-body");

    if (briefingBody) {

        briefingBody.innerHTML = "";

        const briefing = document.createElement("p");
        briefing.textContent = lab.briefing || "";

        briefingBody.appendChild(briefing);

        renderAnalysisQuestion(task, true);
    }

    console.log("Next question index:", taskIndex + 1);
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

    if (answerInput.dataset.answered === "correct") {
        feedback.textContent = "This question has already been answered correctly.";
        feedback.style.color = "#22c55e";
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
            throw new Error(result.message || "Answer validation failed.");
        }


        if (result.correct) {

            answerInput.dataset.answered = "correct";

            feedback.textContent = "✓ Correct. Analysis confirmed.";
            feedback.style.color = "#22c55e";

            const lab = masterLabs[currentLabID];

            if (lab) {
                const task = lab.tasks.find(
                    item => item.id === taskId
                );

                if (task) {
                    markComplete(task);
                }

                if (completedTasks === lab.tasks.length) {
                    finalizeLab();
                }
            }
        }
        else {
                    if (answerInput.dataset.penaltyApplied !== "true") {
                        score = Math.max(0, score - 5);
                        answerInput.dataset.penaltyApplied = "true";
                    }

                    feedback.textContent =
                        result.message || "Incorrect. Review the evidence and try again.";
                    feedback.style.color = "#ef4444";
                    answerInput.disabled = false;
                }
            } catch (error) {
                console.error("Answer validation failed:", error);
                feedback.textContent = "Unable to validate your answer. Please try again.";
                feedback.style.color = "#ef4444";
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
    restartButton.addEventListener("click", () => {
        window.location.reload();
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
    const labs = await loadLabMenu();

    if (labs && labs.length > 0) {

        // Find first unlocked lab
        const firstUnlocked = labs.find(lab => lab.isUnlocked);

        if (firstUnlocked) {
            fetchLabFromBackend(firstUnlocked.labId);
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

                console.log("COMMAND ENTERED:", clean);
                console.log("MATCHED TASK:", matchedTask);
                console.log("BRIEFING ELEMENT:", document.getElementById("briefing-body"));

                if (matchedTask) {
                    markTerminalObjectiveComplete(matchedTask);

                    const briefingBody =
                        document.getElementById("briefing-body");

                    if (briefingBody) {
                        briefingBody.innerHTML = "";

                        const briefing = document.createElement("p");
                        briefing.textContent = lab.briefing || "";

                        briefingBody.appendChild(briefing);

                        renderAnalysisQuestion(matchedTask, false);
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