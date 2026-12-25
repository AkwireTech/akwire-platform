
/* ===========================================
   AKWIRE LAB ENGINE v2
   Enhanced Virtual Terminal Engine
=========================================== */

export class TerminalEngine {
    constructor(vfs, terminal) {
        this.vfs = vfs;
        this.terminal = terminal;
        this.history = [];
        this.historyIndex = 0;

        // Simulated file permissions.
        // These never affect the host operating system.
        this.permissions = {};
    }

    print(text = "") {
        if (!this.terminal) return;

        const line = document.createElement("div");
        line.className = "log-entry";
        line.textContent = String(text);
        line.style.whiteSpace = "pre-wrap";

        this.terminal.appendChild(line);
        this.terminal.scrollTop = this.terminal.scrollHeight;
    }

    parseCommand(command) {
        const args = [];
        const pattern = /"([^"]*)"|'([^']*)'|(\S+)/g;
        let match;

        while ((match = pattern.exec(command)) !== null) {
            args.push(match[1] ?? match[2] ?? match[3]);
        }

        return args;
    }

    getFileType(node) {
        return typeof node === "string" ? "file" : "directory";
    }

    getPermissions(path, node) {
        const normalized = this.vfs.normalizePath(path);

        if (this.permissions[normalized]) {
            return this.permissions[normalized];
        }

        return typeof node === "string"
            ? "-rw-r--r--"
            : "drwxr-xr-x";
    }

    getSize(content) {
        return typeof content === "string"
            ? new TextEncoder().encode(content).length
            : 4096;
    }

    resolveEntries(path = ".") {
        const normalized = this.vfs.normalizePath(path);
        const node = this.vfs.getNode(normalized);

        if (node === null) {
            return {
                error: `ls: cannot access '${path}': No such file or directory`
            };
        }

        if (typeof node === "string") {
            return {
                error: `ls: ${path}: Not a directory`
            };
        }

        return {
            path: normalized,
            node
        };
    }

    listDirectory(path = ".", options = {}) {
        const result = this.resolveEntries(path);

        if (result.error) {
            return result.error;
        }

        const entries = Object.keys(result.node);

        if (options.all) {
            entries.unshift(".", "..");
        }

        if (!entries.length) {
            return "Directory is empty.";
        }

        if (!options.long) {
            return entries.join("    ");
        }

        const output = [];

        if (options.all) {
            output.push("total " + entries.length);
        }

        for (const name of entries) {
            let node;

            if (name === ".") {
                node = result.node;
            } else if (name === "..") {
                node = this.vfs.getNode(
                    this.vfs.normalizePath(result.path + "/..")
                );
            } else {
                node = result.node[name];
            }

            const permissions = this.getPermissions(
                result.path + "/" + name,
                node
            );

            const type = typeof node === "string" ? "-" : "d";

            const size = this.getSize(node);

            output.push(
                `${type}${permissions.slice(1)} 1 analyst analyst ${String(size).padStart(6)} Dec 19 12:00 ${name}`
            );
        }

        return output.join("\n");
    }

    readFile(path) {
        return this.vfs.cat(path);
    }

    searchFiles(keyword, startPath = "/") {
        const results = [];
        const startNode = this.vfs.getNode(startPath);

        if (startNode === null || typeof startNode !== "object") {
            return [];
        }

        const search = (node, currentPath) => {
            for (const name of Object.keys(node)) {
                const nextPath = currentPath === "/"
                    ? `/${name}`
                    : `${currentPath}/${name}`;

                const child = node[name];

                if (typeof child === "string") {
                    if (child.toLowerCase().includes(keyword.toLowerCase())) {
                        results.push(nextPath);
                    }
                } else if (child && typeof child === "object") {
                    search(child, nextPath);
                }
            }
        };

        search(startNode, this.vfs.normalizePath(startPath));

        return results;
    }

    execute(command) {
        command = String(command || "").trim();

        if (!command) return "";

        this.history.push(command);
        this.historyIndex = this.history.length;

        const args = this.parseCommand(command);
        const cmd = args[0];
        const params = args.slice(1);

        switch (cmd) {

            case "help":
                return [
                    "AKWIRE SIMULATED LINUX TERMINAL",
                    "",
                    "FILE SYSTEM",
                    "pwd                 Show current directory",
                    "ls [path]           List directory contents",
                    "ls -l               Detailed file listing",
                    "ls -la              Include hidden entries",
                    "cd <path>           Change directory",
                    "cat <file>          Display file contents",
                    "head <file>         Display first 10 lines",
                    "tail <file>         Display last 10 lines",
                    "less <file>         Display file contents",
                    "stat <file>         Display file information",
                    "",
                    "SEARCH",
                    "grep <word> <file>  Search file contents",
                    "grep -i <word> <file> Case-insensitive search",
                    "grep -r <word> <dir> Recursive search",
                    "find <name>         Find a file or directory",
                    "",
                    "PERMISSIONS",
                    "chmod <mode> <file> Change simulated permissions",
                    "sudo <command>      Run a simulated privileged command",
                    "",
                    "NETWORK",
                    "nmap -sv <target>   Simulated service scan",
                    "",
                    "TERMINAL",
                    "history             Show command history",
                    "clear               Clear terminal output",
                    "help                Show available commands",
                    "",
                    "All commands run inside the Akwire simulated environment."
                ].join("\n");

            case "pwd":
                return this.vfs.pwd();

            case "ls": {
                let path = ".";
                const options = {
                    long: false,
                    all: false
                };

                for (const param of params) {
                    if (param.startsWith("-")) {
                        if (param.includes("l")) options.long = true;
                        if (param.includes("a")) options.all = true;
                    } else {
                        path = param;
                    }
                }

                return this.listDirectory(path, options);
            }

            case "cd":
                return this.vfs.cd(params[0]);

            case "cat":
                return this.vfs.cat(params.join(" "));

            case "head":
            case "tail": {
                let count = 10;
                let filename;

                if (params[0] === "-n") {
                    count = Number(params[1]);

                    if (!Number.isInteger(count) || count < 1 || count > 1000) {
                        return "Usage: " + cmd + " [-n number] <file>";
                    }

                    filename = params.slice(2).join(" ");
                } else {
                    filename = params.join(" ");
                }

                if (!filename) {
                    return `Usage: ${cmd} [-n number] <file>`;
                }

                const content = this.vfs.cat(filename);

                if (content.startsWith("cat:")) {
                    return content;
                }

                const lines = content.split("\n");

                return cmd === "head"
                    ? lines.slice(0, count).join("\n")
                    : lines.slice(-count).join("\n");
            }

            case "less": {
                if (!params.length) {
                    return "Usage: less <file>";
                }

                return this.vfs.cat(params.join(" "));
            }

            case "stat": {
                if (!params.length) {
                    return "Usage: stat <file>";
                }

                const path = params.join(" ");
                const node = this.vfs.getNode(path);

                if (node === null) {
                    return `stat: cannot stat '${path}': No such file or directory`;
                }

                const normalized = this.vfs.normalizePath(path);
                const type = this.getFileType(node);

                return [
                    `File: ${path}`,
                    `Type: ${type}`,
                    `Size: ${this.getSize(node)} bytes`,
                    `Access: ${this.getPermissions(normalized, node)}`,
                    `Location: ${normalized}`
                ].join("\n");
            }

            case "grep": {
                let ignoreCase = false;
                let recursive = false;
                const searchParams = [...params];

                while (
                    searchParams.length &&
                    searchParams[0].startsWith("-")
                ) {
                    const option = searchParams.shift();

                    if (option.includes("i")) ignoreCase = true;
                    if (option.includes("r")) recursive = true;
                }

                if (searchParams.length < 2) {
                    return "Usage: grep [-i] [-r] <keyword> <file/directory>";
                }

                const keyword = searchParams.shift();
                const target = searchParams.join(" ");

                const matches = [];

                const searchContent = (content, filename) => {
                    const lines = content.split("\n");

                    lines.forEach((line, index) => {
                        const source = ignoreCase
                            ? line.toLowerCase()
                            : line;

                        const term = ignoreCase
                            ? keyword.toLowerCase()
                            : keyword;

                        if (source.includes(term)) {
                            matches.push(
                                recursive
                                    ? `${filename}:${index + 1}:${line}`
                                    : line
                            );
                        }
                    });
                };

                if (recursive) {
                    const node = this.vfs.getNode(target);

                    if (node === null) {
                        return `grep: ${target}: No such file or directory`;
                    }

                    if (typeof node === "string") {
                        searchContent(node, target);
                    } else {
                        const files = this.searchFiles(keyword, target);

                        for (const file of files) {
                            const content = this.vfs.cat(file);

                            if (!content.startsWith("cat:")) {
                                searchContent(content, file);
                            }
                        }
                    }
                } else {
                    const content = this.vfs.cat(target);

                    if (content.startsWith("cat:")) {
                        return content;
                    }

                    searchContent(content, target);
                }

                return matches.length
                    ? matches.join("\n")
                    : "No matches found.";
            }

            case "find": {
                if (!params.length) {
                    return "Usage: find <name>";
                }

                if (params.length === 1) {
                    return this.vfs.find(params[0]);
                }

                const startPath = params[0];
                const name = params[1];

                const startNode = this.vfs.getNode(startPath);

                if (startNode === null || typeof startNode !== "object") {
                    return `find: '${startPath}': No such directory`;
                }

                const results = [];

                const search = (node, currentPath) => {
                    for (const key of Object.keys(node)) {
                        const nextPath = currentPath === "/"
                            ? `/${key}`
                            : `${currentPath}/${key}`;

                        if (key.includes(name)) {
                            results.push(nextPath);
                        }

                        if (node[key] && typeof node[key] === "object") {
                            search(node[key], nextPath);
                        }
                    }
                };

                search(startNode, this.vfs.normalizePath(startPath));

                return results.length
                    ? results.join("\n")
                    : `find: '${name}': No matching files found`;
            }

            case "chmod": {
                if (params.length < 2) {
                    return "Usage: chmod <mode> <file>";
                }

                const mode = params[0];
                const filename = params.slice(1).join(" ");

                if (!/^[0-7]{3,4}$/.test(mode)) {
                    return "chmod: invalid mode";
                }

                const node = this.vfs.getNode(filename);

                if (node === null) {
                    return `chmod: cannot access '${filename}': No such file or directory`;
                }

                const digits = mode.slice(-3);

                const symbols = ["---", "--x", "-w-", "-wx", "r--", "r-x", "rw-", "rwx"];

                const permissions =
                    (typeof node === "string" ? "-" : "d") +
                    digits.split("").map(digit => symbols[Number(digit)]).join("");

                const normalized = this.vfs.normalizePath(filename);
                this.permissions[normalized] = permissions;

                return `Simulated permissions updated: ${permissions} ${filename}`;
            }

            case "sudo": {
                if (!params.length) {
                    return "Usage: sudo <command>";
                }

                const allowedCommands = [
                    "ls", "cat", "head", "tail", "grep",
                    "find", "stat", "pwd", "nmap"
                ];

                const requestedCommand = params[0];

                if (!allowedCommands.includes(requestedCommand)) {
                    return `sudo: ${requestedCommand}: command not permitted in this simulated environment`;
                }

                return this.execute(params.join(" "));
            }



            case "investigate": {
                const action = params[0] || "all";

                const readFile = filename => {
                    const content = this.vfs.cat(filename);

                    return content.startsWith("cat:")
                        ? ""
                        : content;
                };

                const traffic = readFile("traffic.log");
                const dns = readFile("dns.log");
                const networkContent = readFile("network.json");
                const packetContent = readFile("packets.json");

                let network = { hosts: [] };
                let packets = [];

                try {
                    if (networkContent) {
                        network = JSON.parse(networkContent);
                    }

                    if (packetContent) {
                        const parsed = JSON.parse(packetContent);
                        packets = Array.isArray(parsed.packets)
                            ? parsed.packets
                            : [];
                    }
                } catch {
                    return "Investigation error: Invalid network or packet evidence.";
                }

                const destinationMatch = traffic.match(
                    /\b(?:\d{1,3}\.){3}\d{1,3}\s*->\s*((?:\d{1,3}\.){3}\d{1,3})/
                );

                const sourceMatch = traffic.match(
                    /((?:\d{1,3}\.){3}\d{1,3})\s*->/
                );

                const sourceIP = sourceMatch ? sourceMatch[1] : "Unknown";
                const destinationIP = destinationMatch
                    ? destinationMatch[1]
                    : "Unknown";

                const transferMatch = traffic.match(
                    /DATA TRANSFER:\s*([^\n]+)/i
                );

                const suspiciousDomain = dns.match(
                    /Query:\s*(\S+)/i
                );

                const domains = dns.match(
                    /Query:\s*(\S+)/gi
                ) || [];

                const suspiciousDomains = domains
                    .map(entry => entry.replace(/^Query:\s*/i, ""))
                    .filter(domain =>
                        /malicious|suspicious|phishing/i.test(domain)
                    );

                const packetCount = packets.length;

                const outboundPackets = packets.filter(packet =>
                    packet.source === sourceIP &&
                    packet.destination === destinationIP
                );

                const protocols = [
                    ...new Set(outboundPackets.map(packet => packet.protocol))
                ];

                const destinationPorts = [
                    ...new Set(outboundPackets.map(packet =>
                        packet.destinationPort
                    ).filter(Boolean))
                ];

                const networkHost = network.hosts.find(host =>
                    host.ip === destinationIP
                );

                if (action === "network") {
                    return [
                        "NETWORK INVESTIGATION",
                        "",
                        `Source IP: ${sourceIP}`,
                        `Destination IP: ${destinationIP}`,
                        `Destination hostname: ${networkHost?.hostname || "Not configured"}`,
                        `Observed protocols: ${protocols.join(", ") || "Unknown"}`,
                        `Destination ports: ${destinationPorts.join(", ") || "Unknown"}`,
                        "",
                        "Source: traffic.log, network.json and packets.json"
                    ].join("\n");
                }

                if (action === "dns") {
                    return [
                        "DNS INVESTIGATION",
                        "",
                        `DNS queries found: ${domains.length}`,
                        `Potentially suspicious domains: ${suspiciousDomains.length}`,
                        "",
                        ...suspiciousDomains.map(domain => `Flagged: ${domain}`),
                        "",
                        "Source: dns.log"
                    ].join("\n");
                }

                if (action !== "all") {
                    return "Usage: investigate [all|network|dns]";
                }

                return [
                    "AKWIRE INTEGRATED INVESTIGATION REPORT",
                    "",
                    "1. NETWORK EVIDENCE",
                    `Source IP: ${sourceIP}`,
                    `Destination IP: ${destinationIP}`,
                    `Destination hostname: ${networkHost?.hostname || "Not configured"}`,
                    `Observed protocols: ${protocols.join(", ") || "Unknown"}`,
                    `Destination ports: ${destinationPorts.join(", ") || "Unknown"}`,
                    "",
                    "2. PACKET ANALYSIS",
                    `Packets available: ${packetCount}`,
                    `Matching outbound packets: ${outboundPackets.length}`,
                    `Observed transfer: ${transferMatch ? transferMatch[1].trim() : "Not available"}`,
                    "",
                    "3. DNS ANALYSIS",
                    `DNS queries found: ${domains.length}`,
                    `Potentially suspicious domains: ${suspiciousDomains.join(", ") || "None identified"}`,
                    "",
                    "4. INVESTIGATION ASSESSMENT",
                    outboundPackets.length && suspiciousDomains.length
                        ? "Network and DNS evidence indicate suspicious activity requiring further investigation."
                        : outboundPackets.length
                            ? "Outbound traffic was identified. Additional evidence is required to establish malicious activity."
                            : "Insufficient evidence to establish suspicious network activity.",
                    "",
                    "Report generated from simulated lab evidence."
                ].join("\n");
            }




            
            case "siem": {
                const action = params[0];

                // Read evidence from the active simulated filesystem.
                const readEvidence = filename => {
                    const content = this.vfs.cat(filename);

                    return content.startsWith("cat:")
                        ? ""
                        : content;
                };

                const alertsLog = readEvidence("alerts.log");
                const authLog = readEvidence("auth.log");
                const attackerLog = readEvidence("attacker_ip.txt");

                // Build alerts dynamically from alerts.log.
                const alerts = alertsLog
                    .split("\n")
                    .map(line => line.trim())
                    .filter(Boolean)
                    .map((line, index) => {
                        const match = line.match(
                            /^\[(HIGH|MEDIUM|LOW)\]\s*(.+)$/i
                        );

                        if (!match) return null;

                        return {
                            id: `ALERT${String(index + 1).padStart(3, "0")}`,
                            severity: match[1].toUpperCase(),
                            title: match[2]
                        };
                    })
                    .filter(Boolean);

                // Extract authentication evidence.
                const failedEvents = authLog
                    .split("\n")
                    .filter(line =>
                        /failed|failure|invalid/i.test(line)
                    );

                const usernameMatches = authLog.match(
                    /(?:failed login|failed password for|invalid user)\s+([a-zA-Z0-9_.-]+)/ig
                ) || [];

                const usernames = usernameMatches.map(entry => {
                    const match = entry.match(
                        /(?:failed login|failed password for|invalid user)\s+([a-zA-Z0-9_.-]+)/i
                    );

                    return match ? match[1] : null;
                }).filter(Boolean);

                const targetedUsername = usernames.length
                    ? usernames[0]
                    : "Unknown";

                const attackerMatch =
                    attackerLog.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/) ||
                    authLog.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/);

                const attackerIP = attackerMatch
                    ? attackerMatch[0]
                    : "Unknown";

                const isBruteForce =
                    failedEvents.length >= 3 ||
                    /brute force/i.test(alertsLog);

                const classification = isBruteForce
                    ? "Brute force"
                    : "Suspicious authentication";

                if (!action || action === "help") {
                    return [
                        "AKWIRE DYNAMIC SIEM",
                        "",
                        "Available commands:",
                        "siem alerts",
                        "siem show ALERT001",
                        "siem search failed-login",
                        "siem stats",
                        "siem investigate ALERT001",
                        "",
                        "Evidence sources:",
                        "alerts.log",
                        "auth.log",
                        "attacker_ip.txt"
                    ].join("\n");
                }

                if (action === "alerts") {
                    if (!alerts.length) {
                        return "SIEM: No alerts found in the active lab.";
                    }

                    return [
                        "SECURITY OPERATIONS CENTER",
                        "",
                        "ID          SEVERITY   ALERT",
                        ...alerts.map(alert =>
                            `${alert.id.padEnd(11)} ${alert.severity.padEnd(10)} ${alert.title}`
                        ),
                        "",
                        `${alerts.length} alerts loaded from alerts.log.`
                    ].join("\n");
                }

                if (action === "show") {
                    const id = params[1];
                    const alert = alerts.find(item => item.id === id);

                    if (!alert) {
                        return `SIEM: Alert '${id || ""}' not found.`;
                    }

                    return [
                        `Alert ID: ${alert.id}`,
                        `Severity: ${alert.severity}`,
                        `Title: ${alert.title}`,
                        `Source IP: ${attackerIP}`,
                        `Target Username: ${targetedUsername}`,
                        `Classification: ${classification}`,
                        "",
                        "Evidence:",
                        `Failed authentication events: ${failedEvents.length}`,
                        "",
                        "Source: active lab filesystem"
                    ].join("\n");
                }

                if (action === "search") {
                    const term = params.slice(1).join(" ").toLowerCase();

                    if (!term) {
                        return "Usage: siem search <keyword>";
                    }

                    const evidenceFiles = [
                        ["alerts.log", alertsLog],
                        ["auth.log", authLog],
                        ["attacker_ip.txt", attackerLog]
                    ];

                    const matches = [];

                    for (const [filename, content] of evidenceFiles) {
                        content.split("\n").forEach((line, index) => {
                            if (line.toLowerCase().includes(term)) {
                                matches.push(
                                    `${filename}:${index + 1}: ${line.trim()}`
                                );
                            }
                        });
                    }

                    return matches.length
                        ? [
                            "SIEM EVENT SEARCH",
                            "",
                            ...matches
                        ].join("\n")
                        : "No matching SIEM events found.";
                }

                if (action === "stats") {
                    const high = alerts.filter(
                        alert => alert.severity === "HIGH"
                    ).length;

                    const medium = alerts.filter(
                        alert => alert.severity === "MEDIUM"
                    ).length;

                    const low = alerts.filter(
                        alert => alert.severity === "LOW"
                    ).length;

                    return [
                        "SIEM ALERT STATISTICS",
                        "",
                        `Total Alerts: ${alerts.length}`,
                        `High Severity: ${high}`,
                        `Medium Severity: ${medium}`,
                        `Low Severity: ${low}`,
                        `Failed Authentication Events: ${failedEvents.length}`,
                        "",
                        "Statistics generated from active lab evidence."
                    ].join("\n");
                }

                if (action === "investigate") {
                    const id = params[1];
                    const alert = alerts.find(item => item.id === id);

                    if (!alert) {
                        return `SIEM: Alert '${id || ""}' not found.`;
                    }

                    return [
                        "SIEM INVESTIGATION REPORT",
                        "",
                        `Alert: ${alert.id}`,
                        `Severity: ${alert.severity}`,
                        `Description: ${alert.title}`,
                        "",
                        "CORRELATED EVIDENCE",
                        `Source IP: ${attackerIP}`,
                        `Target Account: ${targetedUsername}`,
                        `Failed Authentication Events: ${failedEvents.length}`,
                        `Classification: ${classification}`,
                        "",
                        "ASSESSMENT",
                        isBruteForce
                            ? "Multiple failed authentication events indicate possible brute-force activity."
                            : "Available evidence does not establish a brute-force pattern.",
                        "",
                        "RECOMMENDED INVESTIGATION",
                        "1. Review authentication logs.",
                        "2. Verify the source IP.",
                        "3. Correlate related security alerts.",
                        "4. Document investigation findings."
                    ].join("\n");
                }

                return `siem: unknown command '${action}'. Type 'siem help'.`;
            }



            
            case "tshark": {
                const filenameIndex = params.indexOf("-r");

                if (
                    filenameIndex === -1 ||
                    !params[filenameIndex + 1]
                ) {
                    return [
                        "AKWIRE SIMULATED WIRESHARK",
                        "",
                        "Usage:",
                        "tshark -r <capture-file>",
                        'tshark -r <capture-file> -Y "tcp"',
                        'tshark -r <capture-file> -Y "udp"',
                        'tshark -r <capture-file> -Y "ip.addr == 203.0.113.5"',
                        'tshark -r <capture-file> -Y "tcp.port == 443"',
                        "tshark -r <capture-file> -q -z io,stat,1"
                    ].join("\n");
                }

                const filename = params[filenameIndex + 1];

                const packetContent = this.vfs.cat("packets.json");

                if (packetContent.startsWith("cat:")) {
                    return "tshark: packets.json not found in the active lab.";
                }

                let packets;

                try {
                    const parsed = JSON.parse(packetContent);
                    packets = parsed.packets;

                    if (!Array.isArray(packets)) {
                        return "tshark: Invalid packet configuration.";
                    }
                } catch {
                    return "tshark: Unable to read simulated packet data.";
                }

                const filterIndex = params.indexOf("-Y");

                let filter = "";

                if (filterIndex !== -1) {
                    filter = params.slice(filterIndex + 1).join(" ")
                        .replace(/^["']|["']$/g, "")
                        .trim();
                }

                const filteredPackets = packets.filter(packet => {
                    if (!filter) return true;

                    if (filter === "tcp") {
                        return packet.protocol === "TCP";
                    }

                    if (filter === "udp") {
                        return packet.protocol === "UDP";
                    }

                    const ipMatch = filter.match(
                        /^ip\.addr\s*==\s*([0-9.]+)$/
                    );

                    if (ipMatch) {
                        return (
                            packet.source === ipMatch[1] ||
                            packet.destination === ipMatch[1]
                        );
                    }

                    const sourceMatch = filter.match(
                        /^ip\.src\s*==\s*([0-9.]+)$/
                    );

                    if (sourceMatch) {
                        return packet.source === sourceMatch[1];
                    }

                    const destinationMatch = filter.match(
                        /^ip\.dst\s*==\s*([0-9.]+)$/
                    );

                    if (destinationMatch) {
                        return packet.destination === destinationMatch[1];
                    }

                    const portMatch = filter.match(
                        /^tcp\.port\s*==\s*(\d+)$/
                    );

                    if (portMatch) {
                        const port = Number(portMatch[1]);

                        return (
                            packet.protocol === "TCP" &&
                            (
                                Number(packet.sourcePort) === port ||
                                Number(packet.destinationPort) === port
                            )
                        );
                    }

                    return false;
                });

                if (
                    params.includes("-q") &&
                    params.includes("-z")
                ) {
                    const totalBytes = filteredPackets.reduce(
                        (total, packet) => total + Number(packet.length || 0),
                        0
                    );

                    const protocols = {};

                    filteredPackets.forEach(packet => {
                        protocols[packet.protocol] =
                            (protocols[packet.protocol] || 0) + 1;
                    });

                    return [
                        "SIMULATED WIRESHARK I/O STATISTICS",
                        "",
                        `Capture file: ${filename}`,
                        `Total packets: ${filteredPackets.length}`,
                        `Total bytes: ${totalBytes}`,
                        "",
                        "Protocol distribution:",
                        ...Object.entries(protocols).map(
                            ([protocol, count]) =>
                                `${protocol}: ${count} packets`
                        ),
                        "",
                        "Statistics generated from simulated training data."
                    ].join("\n");
                }

                if (!filteredPackets.length) {
                    return [
                        "SIMULATED WIRESHARK",
                        "",
                        `Capture file: ${filename}`,
                        `Display filter: ${filter || "None"}`,
                        "",
                        "No packets matched the display filter."
                    ].join("\n");
                }

                const output = [
                    "SIMULATED WIRESHARK PACKET ANALYSIS",
                    "",
                    `Capture file: ${filename}`,
                    `Display filter: ${filter || "None"}`,
                    "",
                    "No.  Time                 Source          Destination     Protocol  Length  Info"
                ];

                for (const packet of filteredPackets) {
                    output.push(
                        `${String(packet.number).padEnd(4)} ` +
                        `${String(packet.time).padEnd(20)} ` +
                        `${String(packet.source).padEnd(15)} ` +
                        `${String(packet.destination).padEnd(15)} ` +
                        `${String(packet.protocol).padEnd(9)} ` +
                        `${String(packet.length).padEnd(7)} ` +
                        `${packet.info || ""}`
                    );
                }

                output.push(
                    "",
                    `${filteredPackets.length} packet(s) displayed.`,
                    "All packet data is simulated."
                );

                return output.join("\n");
            }



            
            
            case "nmap": {
                const target = params[params.length - 1];

                if (!target) {
                    return [
                        "AKWIRE SIMULATED NMAP",
                        "",
                        "Usage:",
                        "nmap -sn <target>",
                        "nmap -sV <target>",
                        "nmap -p <port> <target>",
                        "nmap -sV -p <port> <target>"
                    ].join("\n");
                }

                // Read network configuration from the active lab.
                const networkContent = this.vfs.cat("network.json");

                let hosts = [];

                if (!networkContent.startsWith("cat:")) {
                    try {
                        const config = JSON.parse(networkContent);
                        hosts = Array.isArray(config.hosts)
                            ? config.hosts
                            : [];
                    } catch {
                        return "Nmap: Invalid network.json configuration.";
                    }
                }

                // Preserve existing localhost behavior.
                if (
                    target === "localhost" &&
                    !hosts.some(host => host.ip === target)
                ) {
                    hosts.push({
                        ip: "localhost",
                        hostname: "localhost",
                        ports: [
                            {
                                port: 21,
                                protocol: "tcp",
                                service: "ftp",
                                version: "vsftpd 3.0.3",
                                state: "open"
                            },
                            {
                                port: 22,
                                protocol: "tcp",
                                service: "ssh",
                                version: "OpenSSH 8.2",
                                state: "open"
                            }
                        ]
                    });
                }

                const host = hosts.find(item =>
                    item.ip === target ||
                    item.hostname === target
                );

                if (!host) {
                    return [
                        "Starting simulated Nmap scan...",
                        `Target: ${target}`,
                        "",
                        "Host not found in active lab network configuration.",
                        "No real network connection was attempted."
                    ].join("\n");
                }

                if (params.includes("-sn")) {
                    return [
                        "Starting simulated host discovery...",
                        `Host: ${host.hostname || target}`,
                        `IP Address: ${host.ip}`,
                        "Host status: UP",
                        "",
                        "Host discovery complete."
                    ].join("\n");
                }

                const portIndex = params.indexOf("-p");
                let selectedPorts = host.ports || [];

                if (portIndex !== -1) {
                    const requestedPort = params[portIndex + 1];

                    if (
                        !requestedPort ||
                        !/^\d+$/.test(requestedPort)
                    ) {
                        return "Usage: nmap -p <port> <target>";
                    }

                    const portNumber = Number(requestedPort);

                    if (portNumber < 1 || portNumber > 65535) {
                        return "Nmap: port must be between 1 and 65535.";
                    }

                    selectedPorts = selectedPorts.filter(
                        item => Number(item.port) === portNumber
                    );

                    if (!selectedPorts.length) {
                        selectedPorts = [{
                            port: portNumber,
                            protocol: "tcp",
                            service: "unknown",
                            state: "closed"
                        }];
                    }
                }

                const serviceDetection = params.some(option =>
                    option.toLowerCase() === "-sv"
                );

                const output = [
                    "Starting simulated Nmap scan...",
                    `Target: ${host.hostname || target}`,
                    `IP Address: ${host.ip}`,
                    "Host is up (simulated).",
                    "",
                    "PORT      STATE     SERVICE"
                ];

                for (const item of selectedPorts) {
                    const protocol = item.protocol || "tcp";
                    const state = item.state || "unknown";

                    output.push(
                        `${item.port}/${protocol}   ${state.padEnd(9)} ${item.service || "unknown"}`
                    );

                    if (serviceDetection && item.version) {
                        output.push(
                            `                    VERSION: ${item.version}`
                        );
                    }
                }

                if (!selectedPorts.length) {
                    output.push("No configured ports found.");
                }

                output.push(
                    "",
                    "Scan complete.",
                    "All results are simulated training data."
                );

                return output.join("\n");
            }



            case "history":
                return this.history.length
                    ? this.history
                        .map((entry, index) => `${index + 1}  ${entry}`)
                        .join("\n")
                    : "No commands in history.";

            case "clear":
                if (this.terminal) {
                    this.terminal.innerHTML = "";
                }
                return "";

            default:
                return `bash: ${cmd}: command not found`;
        }
    }

    previousCommand() {
        if (this.historyIndex > 0) {
            this.historyIndex--;
        }

        return this.history[this.historyIndex] || "";
    }

    nextCommand() {
        if (this.historyIndex < this.history.length) {
            this.historyIndex++;
        }

        return this.history[this.historyIndex] || "";
    }
}
