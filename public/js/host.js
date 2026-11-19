import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
    collection,
    doc,
    getDoc,
    getDocs,
    getFirestore,
    onSnapshot,
    deleteDoc,
    serverTimestamp,
    setDoc,
    updateDoc
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { CODE_ALPHABET, firebaseConfig } from "./config.js";
import { ROUND_SIZE, buildRoundIds, loadRound, useStoredCatalog } from "./first-question.js";
import { loadStoredAnswers, loadStoredGameSet, loadStoredMissions, loadStoredQuestions } from "./catalog.js";
import { rouletteView } from "./roulette.js";
import { nextStanding, resultMessage } from "./standing.js";
const LOBBY_LIMIT_SEC = 60;

const ROOM_KEY = "goldenbell.hostRoomCode";
const status = document.getElementById("status");
const loginButton = document.getElementById("login");
const createButton = document.getElementById("create");
const presentButton = document.getElementById("present");
const qrImage = document.getElementById("qr");
const roomSection = document.getElementById("room");
const codeText = document.getElementById("code");
const resetButton = document.getElementById("reset");
const countText = document.getElementById("count");
const playerList = document.getElementById("players");
const startButton = document.getElementById("start");
const questionSection = document.getElementById("question");
const timerText = document.getElementById("timer");
const lobbyLabel = document.getElementById("lobby-label");
const lobbyTimer = document.getElementById("lobby-timer");
const promptText = document.getElementById("prompt");
const answerReveal = document.getElementById("answer-reveal");
const choiceList = document.getElementById("choices");
const modePicker = document.getElementById("mode-picker");
const audienceTeacherButton = document.getElementById("audience-teacher");
const audienceStudentButton = document.getElementById("audience-student");
const modeSpeedButton = document.getElementById("mode-speed");
const modeGoldenButton = document.getElementById("mode-goldenbell");
const modeRouletteButton = document.getElementById("mode-roulette");
const modeCoopButton = document.getElementById("mode-coop");
const coopSection = document.getElementById("coop");
const coopCount = document.getElementById("coop-count");
const coopTarget = document.getElementById("coop-target");
const coopClock = document.getElementById("coop-clock");
const bundleLabel = document.getElementById("bundle-label");
const bundleSelect = document.getElementById("bundle");
const rouletteSection = document.getElementById("roulette");
const rouletteWheel = document.getElementById("roulette-wheel");
const rouletteMission = document.getElementById("roulette-mission");
const rouletteTimer = document.getElementById("roulette-timer");
const spinAgainButton = document.getElementById("spin-again");
const boardTitle = document.getElementById("board-title");
const boardSection = document.getElementById("board");
const numbersBox = document.getElementById("numbers");
const revealButton = document.getElementById("reveal");
const nextButton = document.getElementById("next");
const backButton = document.getElementById("back-board");
const rankingSection = document.getElementById("ranking");
const rankingList = document.getElementById("ranking-list");
const roster = document.getElementById("roster");

const auth = getAuth(initializeApp(firebaseConfig));
const db = getFirestore(auth.app);
let hostUid = null;
let answerKey = {};
let roomCode = null;
let stopPlayers = null;
let stopRoom = null;
let stopAnswers = null;
let stopResults = null;
let stopTimer = null;
let playerDocs = [];
let answerDocs = [];
let resultsById = new Map();
let speedRound = null;
let roundQuestions = null;
let roundMode = null;
let selectedMode = "speed";
let selectedAudience = "teacher";
let roomMode = "speed";
let bundles = [];
let stages = [];
let roomBundleId = null;
let roomRoundIds = null;
let roundBundleId = null;
let roundKey = "";
const bundleChoice = {};
let openingNumber = false;
let currentQuestion = null;
let scoreTask = null;
let startTask = null;
let questionOpened = false;
let scoredQuestionId = null;
let nextTask = null;
let spinTask = null;
let missionList = [];
let tapDocs = [];
let stopTaps = null;
let coopClosing = false;
let lastTapTotal = 0;
let tapAudio = null;
let liveRoom = null;
let roomEpoch = 0;

function showStatus(message, isError = false) {
    status.hidden = false;
    status.textContent = message;
    status.classList.toggle("error", isError);
}

function makeCode() {
    const values = new Uint32Array(4);
    crypto.getRandomValues(values);
    return Array.from(values, (value) => CODE_ALPHABET[value % CODE_ALPHABET.length]).join("");
}

function renderPlayers() {
    const players = playerDocs
        .map((player) => ({
            id: player.id,
            nickname: player.data().nickname
        }))
        .filter((player) => typeof player.nickname === "string" && player.nickname.length > 0)
        .sort((left, right) => left.nickname.localeCompare(right.nickname, "ko"));

    countText.textContent = String(players.length);
    playerList.replaceChildren();

    if (players.length === 0) {
        const item = document.createElement("li");
        item.className = "empty";
        item.textContent = "아직 참가자가 없습니다";
        playerList.append(item);
        return;
    }

    players.forEach((player) => {
        const item = document.createElement("li");
        item.textContent = player.nickname;
        const result = resultsById.get(player.id);
        const answeredCurrent = answerDocs.some((answer) => answer.id === player.id && answer.data().questionId === currentQuestion?.id);
        const stateLabel = result?.questionId === currentQuestion?.id
            ? `${resultMessage(result)} · 합계 ${result.points}점`
            : (result?.eliminated
                ? ((result.revivesLeft || 0) > 0 ? "부활 기회" : "탈락")
                : (answeredCurrent ? "답 냄" : ""));
        if (stateLabel) {
            const state = document.createElement("span");
            state.className = "player-state";
            state.textContent = stateLabel;
            item.append(state);
        }
        playerList.append(item);
    });
}

function watchPlayers(code) {
    stopPlayers?.();
    stopPlayers = onSnapshot(collection(db, "rooms", code, "players"), (snapshot) => {
        playerDocs = snapshot.docs;
        renderPlayers();
        if (liveRoom?.phase === "ranking") {
            showRanking();
        }
    }, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

function watchAnswers(code) {
    stopAnswers?.();
    stopAnswers = onSnapshot(collection(db, "rooms", code, "answers"), (snapshot) => {
        answerDocs = snapshot.docs;
        renderPlayers();
    }, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

function watchResults(code) {
    stopResults?.();
    stopResults = onSnapshot(collection(db, "rooms", code, "results"), (snapshot) => {
        resultsById = new Map(snapshot.docs.map((result) => [result.id, result.data()]));
        renderPlayers();
        if (liveRoom?.phase === "ranking") {
            showRanking();
        }
    }, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

function normalizeAnswer(value) {
    return String(value || "").replace(/\s+/g, "");
}

function speedPoints(room, answer, question) {
    const maxPoints = question?.points || 1000;
    if (!question?.speedBonus) {
        return maxPoints;
    }
    const limitMs = room.timeLimitSec * 1000;
    const elapsed = answer.answeredAt.toMillis() - room.startedAt.toMillis();
    const ratio = Math.min(1, Math.max(0, 1 - elapsed / limitMs));
    return Math.round(100 + (maxPoints - 100) * ratio);
}

function answerMatches(answer, questionId) {
    const key = answerKey[questionId];
    if (!answer || answer.questionId !== questionId || !key) {
        return false;
    }
    if (key.choice) {
        return answer.choice === key.choice;
    }
    return normalizeAnswer(answer.text) === normalizeAnswer(key.text);
}

async function writeScores(room) {
    const question = (roundQuestions || speedRound || []).find((item) => item.id === room.questionId);
    const goldenbell = (room.mode || roomMode) === "goldenbell";
    if (!question || !answerKey[room.questionId]) {
        return;
    }
    const snapshot = await getDocs(collection(db, "rooms", roomCode, "answers"));
    if (snapshot.docs.some((answer) => answer.data().questionId === room.questionId && !answer.data().answeredAt?.toMillis)) {
        return;
    }
    const answers = new Map(snapshot.docs.map((answer) => [answer.id, answer.data()]));
    await Promise.all(playerDocs.map((player) => {
        const answer = answers.get(player.id);
        const correct = answerMatches(answer, room.questionId);
        const previous = resultsById.get(player.id);
        const alreadyScored = previous?.questionId === room.questionId;
        const pastPoints = alreadyScored
            ? Math.max(0, (previous.points || 0) - (previous.roundPoints || 0))
            : (previous?.points || 0);
        const standing = goldenbell ? nextStanding(alreadyScored ? null : previous, question, correct) : null;
        const award = standing ? standing.award : correct;
        const roundPoints = award
            ? (goldenbell ? (question.points || 100) : speedPoints(room, answer, question))
            : 0;
        return setDoc(doc(db, "rooms", roomCode, "results", player.id), {
            questionId: room.questionId,
            correct: award && correct,
            roundPoints,
            points: pastPoints + roundPoints,
            ...(standing ? {
                eliminated: standing.eliminated,
                revivesLeft: standing.revivesLeft,
                revived: standing.revived
            } : {})
        });
    }));
    scoredQuestionId = room.questionId;
    await updateDoc(doc(db, "rooms", roomCode), { phase: "result" });
}

function scoreQuestion(room) {
    if (scoreTask || scoredQuestionId === room.questionId || remainingSeconds(room.startedAt, room.timeLimitSec) > 0) {
        return;
    }
    scoreTask = writeScores(room)
        .catch((error) => showStatus(toKoreanError(error), true))
        .finally(() => {
            scoreTask = null;
        });
}

function remainingSeconds(startedAt, timeLimitSec) {
    const deadline = startedAt.toMillis() + timeLimitSec * 1000;
    return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
}

async function goToNextQuestion(finishedId) {
    const round = speedRound || await ensureRound("speed");
    const index = round.findIndex((item) => item.id === finishedId);
    const next = round[index + 1];
    if (!next) {
        await updateDoc(doc(db, "rooms", roomCode), { phase: "ranking" });
        return;
    }
    await updateDoc(doc(db, "rooms", roomCode), {
        phase: "question",
        questionId: next.id,
        questionType: next.type,
        prompt: next.prompt,
        timeLimitSec: next.timeLimitSec,
        questionIndex: index + 1,
        startedAt: serverTimestamp()
    });
}

function formatClock(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function paintClock() {
    const room = liveRoom;
    if (room?.phase === "spin") {
        renderRoulette(room);
        return;
    }
    if (room?.phase === "tap" || room?.phase === "tap-result") {
        renderCoop(room);
        return;
    }
    if (room?.phase === "lobby") {
        if (!room.lobbyStartedAt) {
            return;
        }
        const left = remainingSeconds(room.lobbyStartedAt, LOBBY_LIMIT_SEC);
        lobbyLabel.hidden = false;
        lobbyTimer.hidden = false;
        lobbyTimer.textContent = formatClock(left);
        if (left === 0) {
            beginRound();
        }
        return;
    }
    lobbyLabel.hidden = true;
    lobbyTimer.hidden = true;
    if ((room.mode || roomMode) === "goldenbell") {
        return;
    }
    if (!room?.startedAt || !room.timeLimitSec) {
        return;
    }
    if (room.phase === "result") {
        timerText.textContent = "0";
        return;
    }
    if (room.phase !== "question") {
        return;
    }
    const left = remainingSeconds(room.startedAt, room.timeLimitSec);
    timerText.textContent = String(left);
    if (left === 0) {
        scoreQuestion(room);
    }
}

function renderChoices(choices) {
    choiceList.replaceChildren();
    if (!choices?.length) {
        choiceList.hidden = true;
        return;
    }
    choiceList.hidden = false;
    choices.forEach((choice, index) => {
        const item = document.createElement("li");
        item.textContent = `${index + 1}. ${choice}`;
        choiceList.append(item);
    });
}

function showAnswer(questionId) {
    const key = answerKey[questionId];
    const label = key?.label || key?.choice || key?.text || "";
    answerReveal.hidden = !label;
    answerReveal.textContent = label ? `정답 ${label}` : "";
}

function showQuestion(room, question) {
    const questionChanged = currentQuestion?.id !== question.id;
    const goldenbell = (room.mode || roomMode) === "goldenbell";
    currentQuestion = question;
    liveRoom = room;
    startButton.hidden = true;
    boardSection.hidden = true;
    rankingSection.hidden = true;
    roster.hidden = false;
    questionSection.hidden = false;
    timerText.hidden = goldenbell;
    promptText.textContent = question.prompt;
    renderChoices(goldenbell ? question.choices : []);
    answerReveal.hidden = true;
    answerReveal.textContent = "";
    revealButton.hidden = !goldenbell;
    nextButton.hidden = true;
    backButton.hidden = true;
    rouletteSection.hidden = true;
    coopSection.hidden = true;
    spinAgainButton.hidden = true;
    if (questionChanged) {
        renderPlayers();
    }
    paintClock();
    if (!stopTimer) {
        stopTimer = setInterval(paintClock, 200);
    }
}

function showResult(room, question) {
    const goldenbell = (room.mode || roomMode) === "goldenbell";
    currentQuestion = question;
    liveRoom = room;
    startButton.hidden = true;
    boardSection.hidden = true;
    rankingSection.hidden = true;
    roster.hidden = false;
    questionSection.hidden = false;
    timerText.hidden = goldenbell;
    promptText.textContent = question.prompt;
    renderChoices(goldenbell ? question.choices : []);
    timerText.textContent = "0";
    showAnswer(room.questionId);
    revealButton.hidden = true;
    backButton.hidden = !goldenbell;
    const round = speedRound || [];
    const index = round.findIndex((item) => item.id === room.questionId);
    nextButton.textContent = index >= 0 && index < round.length - 1 ? "다음" : "순위";
    nextButton.hidden = goldenbell;
    nextButton.disabled = false;
    rouletteSection.hidden = true;
    coopSection.hidden = true;
    spinAgainButton.hidden = true;
    renderPlayers();
}

function showRanking() {
    answerReveal.hidden = true;
    answerReveal.textContent = "";
    questionSection.hidden = true;
    boardSection.hidden = true;
    revealButton.hidden = true;
    nextButton.hidden = true;
    backButton.hidden = true;
    rouletteSection.hidden = true;
    coopSection.hidden = true;
    spinAgainButton.hidden = true;
    startButton.hidden = true;
    roster.hidden = true;
    rankingSection.hidden = false;
    const rows = playerDocs
        .map((player) => ({
            nickname: player.data().nickname,
            points: resultsById.get(player.id)?.points || 0
        }))
        .filter((player) => typeof player.nickname === "string" && player.nickname.length > 0)
        .sort((left, right) => right.points - left.points || left.nickname.localeCompare(right.nickname, "ko"));
    rankingList.replaceChildren();
    rows.forEach((player, index) => {
        const item = document.createElement("li");
        item.textContent = `${index + 1}위 ${player.nickname} ${player.points}점`;
        rankingList.append(item);
    });
}

function showBoard(room) {
    liveRoom = room;
    startButton.hidden = true;
    questionSection.hidden = true;
    rankingSection.hidden = true;
    revealButton.hidden = true;
    nextButton.hidden = true;
    backButton.hidden = true;
    rouletteSection.hidden = true;
    coopSection.hidden = true;
    spinAgainButton.hidden = true;
    roster.hidden = false;
    boardSection.hidden = false;
    const bundle = bundles.find((item) => item.id === (room.bundleId || roomBundleId));
    boardTitle.textContent = (room.bundleId || roomBundleId) === "random" ? "랜덤" : (bundle?.title || "번호");
    const opened = new Set(room.openedIds || []);
    numbersBox.replaceChildren();
    roundQuestions.forEach((question) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = String(question.number);
        button.disabled = opened.has(question.id);
        button.addEventListener("click", () => {
            openNumber(question);
        });
        numbersBox.append(button);
    });
}

async function ensureRound(mode) {
    const id = roomBundleId || "";
    const ids = roomRoundIds || [];
    const key = ids.join(",");
    if (roundQuestions && roundMode === mode && roundBundleId === id && roundKey === key) {
        return roundQuestions;
    }
    roundQuestions = await loadRound(mode, id === "random" ? undefined : (id || undefined), ids);
    roundMode = mode;
    roundBundleId = id;
    roundKey = key;
    if (mode === "speed") {
        speedRound = roundQuestions;
    }
    return roundQuestions;
}

async function loadMissions() {
    const stored = await loadStoredMissions(db).catch(() => null);
    if (stored?.length) {
        return stored;
    }
    const missions = await fetch("/data/missions.json", { cache: "no-store" }).then((response) => response.json());
    return Array.isArray(missions) ? missions : [];
}

async function spinRoulette() {
    if (spinTask) {
        return spinTask;
    }
    spinAgainButton.disabled = true;
    spinTask = (async () => {
        const missions = await loadMissions();
        missionList = missions;
        const pool = missions.filter((item) => item.id !== liveRoom?.missionId);
        const picked = pool[Math.floor(Math.random() * pool.length)];
        if (!picked) {
            throw new Error("미션이 없습니다.");
        }
        await updateDoc(doc(db, "rooms", roomCode), {
            phase: "spin",
            missionId: picked.id,
            mission: picked.mission,
            timeLimitSec: picked.timeLimitSec,
            startedAt: serverTimestamp()
        });
    })();
    try {
        await spinTask;
    } finally {
        spinTask = null;
        spinAgainButton.disabled = false;
    }
}

function renderRoulette(room) {
    liveRoom = room;
    startButton.hidden = true;
    questionSection.hidden = true;
    boardSection.hidden = true;
    rankingSection.hidden = true;
    revealButton.hidden = true;
    nextButton.hidden = true;
    backButton.hidden = true;
    lobbyLabel.hidden = true;
    lobbyTimer.hidden = true;
    roster.hidden = false;
    rouletteSection.hidden = false;
    const view = rouletteView(missionList, room, Date.now());
    const spinning = view.kind === "spin" || view.kind === "wait";
    rouletteWheel.hidden = !spinning;
    rouletteWheel.textContent = spinning ? view.text : "";
    rouletteMission.hidden = spinning;
    rouletteMission.textContent = spinning ? "" : view.text;
    rouletteTimer.hidden = view.kind !== "mission" && view.kind !== "done";
    rouletteTimer.textContent = view.kind === "done" ? "끝" : view.kind === "mission" ? String(view.seconds) : "";
    spinAgainButton.hidden = view.kind !== "done";
    coopSection.hidden = true;
}

function startLabel(mode) {
    if (mode === "roulette") {
        return "룰렛 돌리기";
    }
    if (mode === "coop-tap") {
        return "함께 시작";
    }
    return "문제 시작";
}

function ensureTapAudio() {
    if (!tapAudio) {
        tapAudio = new AudioContext();
    }
    if (tapAudio.state === "suspended") {
        tapAudio.resume();
    }
}

function playTapBeat() {
    if (!tapAudio) {
        return;
    }
    const oscillator = tapAudio.createOscillator();
    const gain = tapAudio.createGain();
    oscillator.frequency.value = 660;
    gain.gain.setValueAtTime(0.08, tapAudio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, tapAudio.currentTime + 0.08);
    oscillator.connect(gain);
    gain.connect(tapAudio.destination);
    oscillator.start();
    oscillator.stop(tapAudio.currentTime + 0.08);
}

function tapTotal() {
    return tapDocs.reduce((sum, tap) => sum + Number(tap.data().count || 0), 0);
}

function renderCoop(room) {
    liveRoom = room;
    startButton.hidden = true;
    questionSection.hidden = true;
    boardSection.hidden = true;
    rankingSection.hidden = true;
    revealButton.hidden = true;
    nextButton.hidden = true;
    backButton.hidden = true;
    rouletteSection.hidden = true;
    spinAgainButton.hidden = true;
    lobbyLabel.hidden = true;
    lobbyTimer.hidden = true;
    roster.hidden = false;
    coopSection.hidden = false;
    const total = tapTotal();
    const target = Number(room.targetCount || 100);
    const left = room.startedAt ? remainingSeconds(room.startedAt, room.timeLimitSec || 20) : 0;
    coopCount.textContent = String(total);
    coopTarget.textContent = `목표 ${target}`;
    coopClock.textContent = room.phase === "tap-result" ? (total >= target ? "성공" : "끝") : String(left);
    if (total > lastTapTotal) {
        playTapBeat();
    }
    lastTapTotal = total;
    if (room.phase === "tap" && !coopClosing && room.startedAt && (left === 0 || total >= target)) {
        coopClosing = true;
        updateDoc(doc(db, "rooms", roomCode), { phase: "tap-result" })
            .catch((error) => showStatus(toKoreanError(error), true))
            .finally(() => {
                coopClosing = false;
            });
    }
}

function watchRoom(code) {
    stopRoom?.();
    stopRoom = onSnapshot(doc(db, "rooms", code), async (snapshot) => {
        const room = snapshot.data();
        const epoch = ++roomEpoch;
        if (room?.mode) {
            roomMode = room.mode;
        }
        if (room) {
            roomBundleId = room.bundleId || null;
            roomRoundIds = Array.isArray(room.roundIds) ? room.roundIds : null;
        }
        if (!room || room.phase === "lobby") {
            liveRoom = room || null;
            startButton.hidden = false;
            questionSection.hidden = true;
            boardSection.hidden = true;
            rankingSection.hidden = true;
            revealButton.hidden = true;
            startButton.textContent = startLabel(room?.mode || roomMode);
            nextButton.hidden = true;
            backButton.hidden = true;
            rouletteSection.hidden = true;
            coopSection.hidden = true;
            spinAgainButton.hidden = true;
            if (room?.lobbyStartedAt) {
                lobbyLabel.hidden = false;
                lobbyTimer.hidden = false;
                paintClock();
                if (!stopTimer) {
                    stopTimer = setInterval(paintClock, 200);
                }
            }
            return;
        }
        if (room.phase === "spin") {
            if (!missionList.length) {
                missionList = await loadMissions();
            }
            if (epoch !== roomEpoch) {
                return;
            }
            renderRoulette(room);
            if (!stopTimer) {
                stopTimer = setInterval(paintClock, 200);
            }
            return;
        }
        if (room.phase === "tap" || room.phase === "tap-result") {
            renderCoop(room);
            if (!stopTimer) {
                stopTimer = setInterval(paintClock, 200);
            }
            return;
        }
        if (room.phase === "ranking") {
            liveRoom = room;
            showRanking();
            return;
        }
        const mode = room.mode || roomMode;
        if (room.phase === "board") {
            await ensureRound("goldenbell");
            if (epoch !== roomEpoch) {
                return;
            }
            showBoard(room);
            return;
        }
        if (room.phase === "question" && !room.startedAt && mode !== "goldenbell") {
            return;
        }
        const round = await ensureRound(mode === "goldenbell" ? "goldenbell" : "speed");
        if (epoch !== roomEpoch) {
            return;
        }
        liveRoom = room;
        const question = round.find((item) => item.id === room.questionId) || round[0];
        if (room.phase === "result") {
            showResult(room, question);
            return;
        }
        showQuestion(room, question);
    }, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

function showRoom(code) {
    roomCode = code;
    localStorage.setItem(ROOM_KEY, code);
    codeText.textContent = code;
    drawRoomQr(code);
    createButton.hidden = true;
    modePicker.hidden = true;
    status.hidden = true;
    roomSection.hidden = false;
    watchPlayers(code);
    watchAnswers(code);
    watchResults(code);
    watchTaps(code);
    watchRoom(code);
}

async function beginRound() {
    if (startTask || questionOpened || ["question", "result", "board", "ranking"].includes(liveRoom?.phase)) {
        return;
    }
    const mode = liveRoom?.mode || roomMode;
    questionOpened = true;
    startButton.disabled = true;
    startTask = (async () => {
        if (mode === "roulette") {
            await spinRoulette();
            return;
        }
        if (mode === "coop-tap") {
            ensureTapAudio();
            const rules = stages.find((item) => item.mode === "coop-tap")?.rules || {};
            coopClosing = false;
            lastTapTotal = 0;
            await updateDoc(doc(db, "rooms", roomCode), {
                phase: "tap",
                timeLimitSec: Number(rules.timeLimitSec || 20),
                targetCount: Number(rules.targetCount || 100),
                startedAt: serverTimestamp()
            });
            return;
        }
        if (mode === "goldenbell") {
            await ensureRound("goldenbell");
            await updateDoc(doc(db, "rooms", roomCode), {
                phase: "board",
                openedIds: []
            });
            return;
        }
        speedRound = await ensureRound("speed");
        const opening = speedRound[0];
        currentQuestion = opening;
        await updateDoc(doc(db, "rooms", roomCode), {
            phase: "question",
            questionId: opening.id,
            questionType: opening.type,
            prompt: opening.prompt,
            timeLimitSec: opening.timeLimitSec,
            questionIndex: 0,
            startedAt: serverTimestamp()
        });
    })();
    try {
        await startTask;
    } catch (error) {
        questionOpened = false;
        showStatus(toKoreanError(error), true);
        startButton.disabled = false;
    } finally {
        startTask = null;
    }
}

async function createRoom() {
    createButton.disabled = true;
    showStatus("방을 만드는 중...");

    try {
        for (let attempt = 0; attempt < 5; attempt += 1) {
            const code = makeCode();
            const roomRef = doc(db, "rooms", code);
            const existing = await getDoc(roomRef);
            if (existing.exists()) {
                continue;
            }

            await setDoc(roomRef, {
                code,
                hostId: hostUid,
                phase: "lobby",
                createdAt: serverTimestamp()
            });
            roomMode = selectedMode;
            const plainMode = selectedMode === "roulette" || selectedMode === "coop-tap";
            roomBundleId = plainMode ? null : (bundleSelect.value || null);
            roomRoundIds = plainMode ? [] : buildRoundIds(audienceBundles(), selectedMode, roomBundleId);
            roundQuestions = null;
            roundMode = null;
            roundBundleId = null;
            roundKey = "";
            speedRound = null;
            await updateDoc(roomRef, {
                lobbyStartedAt: serverTimestamp(),
                mode: selectedMode,
                audience: selectedAudience,
                ...(roomBundleId ? { bundleId: roomBundleId } : {}),
                ...(roomRoundIds.length ? { roundIds: roomRoundIds } : {})
            });
            showRoom(code);
            return;
        }
        showStatus("방 코드를 만들지 못했습니다. 다시 눌러 주세요.", true);
    } catch (error) {
        showStatus(toKoreanError(error), true);
    } finally {
        createButton.disabled = false;
    }
}

async function restoreRoom(uid) {
    const savedCode = localStorage.getItem(ROOM_KEY);
    if (!savedCode) {
        return false;
    }

    const snapshot = await getDoc(doc(db, "rooms", savedCode));
    if (!snapshot.exists() || snapshot.data().hostId !== uid) {
        localStorage.removeItem(ROOM_KEY);
        return false;
    }

    showRoom(savedCode);
    return true;
}

function toKoreanError(error) {
    if (error.code === "auth/configuration-not-found") {
        return "Authentication을 아직 시작하지 않았습니다. Firebase 콘솔에서 Authentication을 켜고 익명 로그인을 사용해 주세요.";
    }
    if (error.code === "auth/operation-not-allowed" || error.code === "auth/admin-restricted-operation") {
        return "교사 구글 로그인이 꺼져 있습니다. Firebase 콘솔의 Authentication에서 Google을 켜 주세요.";
    }
    if (error.code === "auth/popup-closed-by-user") {
        return "로그인을 마치지 않았습니다. 다시 눌러 주세요.";
    }
    if (error.code === "auth/unauthorized-domain") {
        return "이 주소에서는 구글 로그인을 쓸 수 없습니다. Firebase 콘솔의 승인된 도메인을 확인해 주세요.";
    }
    if (error.code === "permission-denied") {
        return "방을 만들 권한이 없습니다. Firestore 규칙을 배포했는지 확인해 주세요.";
    }
    if (error.code === "permission-denied") {
        return "정답을 읽을 권한이 없습니다. byeongseon8@gmail.com 계정으로 로그인해 주세요.";
    }
    return error.code
        ? `연결에 실패했습니다. (${error.code})`
        : "연결에 실패했습니다. 인터넷 연결을 확인해 주세요.";
}

function isTeacher(user) {
    return Boolean(user?.providerData.some((provider) => provider.providerId === "google.com"));
}

async function prepareTeacher(user) {
    hostUid = user.uid;
    answerKey = await loadStoredAnswers(db);
    if (!Object.keys(answerKey).length) {
        showStatus("정답 자료를 아직 불러오지 못했습니다.", true);
    }
    await loadBundles();
}

onAuthStateChanged(auth, async (user) => {
    if (!isTeacher(user)) {
        loginButton.hidden = false;
        createButton.hidden = true;
        showStatus(user ? "교사 구글 계정으로 로그인해 주세요." : "교사 계정으로 로그인해 주세요.");
        return;
    }

    loginButton.hidden = true;
    try {
        await prepareTeacher(user);
        const restored = await restoreRoom(user.uid);
        if (!restored) {
            showStatus("방을 만들면 코드가 나타납니다.");
            modePicker.hidden = false;
            createButton.hidden = false;
        }
    } catch (error) {
        showStatus(toKoreanError(error), true);
        modePicker.hidden = false;
        createButton.hidden = false;
    }
});

function audienceBundles() {
    return bundles.filter((item) => (item.audience || "teacher") === selectedAudience);
}

function selectAudience(audience) {
    if (bundleSelect.value) {
        bundleChoice[`${selectedAudience}:${selectedMode}`] = bundleSelect.value;
    }
    selectedAudience = audience;
    audienceTeacherButton.setAttribute("aria-pressed", String(audience === "teacher"));
    audienceStudentButton.setAttribute("aria-pressed", String(audience === "student"));
    const hasSpeed = audienceBundles().some((item) => item.mode === "speed");
    modeSpeedButton.hidden = !hasSpeed;
    if (!hasSpeed && selectedMode === "speed") {
        selectMode("goldenbell");
        return;
    }
    if (bundles.length) {
        fillBundles();
    }
}

function selectMode(mode) {
    if (bundleSelect.value) {
        bundleChoice[`${selectedAudience}:${selectedMode}`] = bundleSelect.value;
    }
    selectedMode = mode;
    modeSpeedButton.setAttribute("aria-pressed", String(mode === "speed"));
    modeGoldenButton.setAttribute("aria-pressed", String(mode === "goldenbell"));
    modeRouletteButton.setAttribute("aria-pressed", String(mode === "roulette"));
    modeCoopButton.setAttribute("aria-pressed", String(mode === "coop-tap"));
    if (bundles.length) {
        fillBundles();
    }
}

async function loadBundles() {
    const [storedGameSet, storedQuestions] = await Promise.all([
        loadStoredGameSet(db).catch(() => null),
        loadStoredQuestions(db).catch(() => null)
    ]);
    const gameSet = storedGameSet || await fetch("/data/game-set.json", { cache: "no-store" }).then((response) => response.json());
    useStoredCatalog(gameSet, storedQuestions);
    bundles = gameSet.bundles || [];
    stages = gameSet.stages || [];
    fillBundles();
}

async function drawRoomQr(code) {
    const module = await import("https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm");
    const QRCode = module.default || module;
    const joinUrl = `${location.origin}/join.html?code=${code}`;
    await QRCode.toCanvas(qrImage, joinUrl, { width: 180, margin: 1 });
    qrImage.hidden = false;
}

function fillBundles() {
    const roulette = selectedMode === "roulette" || selectedMode === "coop-tap";
    bundleLabel.hidden = roulette;
    bundleSelect.hidden = roulette;
    if (roulette) {
        return;
    }
    const list = audienceBundles().filter((item) => item.mode === selectedMode);
    bundleSelect.replaceChildren();
    const randomOption = document.createElement("option");
    randomOption.value = "random";
    randomOption.textContent = `랜덤 ${ROUND_SIZE[selectedMode] || ""}문제`;
    bundleSelect.append(randomOption);
    list.forEach((item) => {
        const option = document.createElement("option");
        option.value = item.id;
        const limit = ROUND_SIZE[item.mode];
        const count = limit && item.questionIds.length > limit ? limit : item.questionIds.length;
        option.textContent = `${item.title} ${count}문제`;
        bundleSelect.append(option);
    });
    const saved = bundleChoice[`${selectedAudience}:${selectedMode}`];
    if (saved && [...bundleSelect.options].some((option) => option.value === saved)) {
        bundleSelect.value = saved;
    }
}

async function openNumber(question) {
    if (openingNumber || (liveRoom?.openedIds || []).includes(question.id)) {
        return;
    }
    openingNumber = true;
    try {
        const openedIds = [...(liveRoom?.openedIds || []), question.id];
        await updateDoc(doc(db, "rooms", roomCode), {
            phase: "question",
            questionId: question.id,
            questionType: question.type,
            prompt: question.prompt,
            choices: question.choices,
            questionIndex: question.number - 1,
            openedIds,
            startedAt: serverTimestamp(),
            timeLimitSec: question.timeLimitSec
        });
    } catch (error) {
        showStatus(toKoreanError(error), true);
    } finally {
        openingNumber = false;
    }
}

function watchTaps(code) {
    stopTaps?.();
    stopTaps = onSnapshot(collection(db, "rooms", code, "taps"), (snapshot) => {
        tapDocs = snapshot.docs;
        if (liveRoom?.phase === "tap" || liveRoom?.phase === "tap-result") {
            renderCoop(liveRoom);
        }
    }, (error) => {
        showStatus(toKoreanError(error), true);
    });
}

function stopRoomWatchers() {
    stopPlayers?.();
    stopPlayers = null;
    stopAnswers?.();
    stopAnswers = null;
    stopResults?.();
    stopResults = null;
    stopRoom?.();
    stopRoom = null;
    stopTaps?.();
    stopTaps = null;
    if (stopTimer) {
        clearInterval(stopTimer);
        stopTimer = null;
    }
}

async function resetRoom() {
    const code = roomCode;
    resetButton.disabled = true;
    stopRoomWatchers();
    localStorage.removeItem(ROOM_KEY);
    roomCode = null;
    liveRoom = null;
    questionOpened = false;
    nextTask = null;
    scoredQuestionId = null;
    currentQuestion = null;
    playerDocs = [];
    answerDocs = [];
    resultsById = new Map();
    roomBundleId = null;
    roomRoundIds = null;
    roundQuestions = null;
    roundMode = null;
    roundBundleId = null;
    roundKey = "";
    speedRound = null;
    tapDocs = [];
    coopClosing = false;
    lastTapTotal = 0;
    startButton.disabled = false;
    roomSection.hidden = true;
    modePicker.hidden = false;
    createButton.hidden = false;
    createButton.disabled = false;
    showStatus("새 방을 만들 수 있습니다.");
    try {
        if (code) {
            await deleteDoc(doc(db, "rooms", code));
        }
    } catch (error) {
        showStatus(toKoreanError(error), true);
    } finally {
        resetButton.disabled = false;
    }
}

loginButton.addEventListener("click", () => {
    signInWithPopup(auth, new GoogleAuthProvider())
        .catch((error) => showStatus(toKoreanError(error), true));
});

presentButton.addEventListener("click", () => {
    if (document.fullscreenElement) {
        document.exitFullscreen();
        return;
    }
    document.documentElement.requestFullscreen()
        .catch(() => showStatus("이 화면에서는 전체 화면을 열 수 없습니다.", true));
});

document.addEventListener("fullscreenchange", () => {
    const presenting = Boolean(document.fullscreenElement);
    document.body.classList.toggle("presenting", presenting);
    presentButton.textContent = presenting ? "발표 끄기" : "발표";
});

createButton.addEventListener("click", () => {
    createRoom();
});

resetButton.addEventListener("click", () => {
    resetRoom();
});

audienceTeacherButton.addEventListener("click", () => {
    selectAudience("teacher");
});

audienceStudentButton.addEventListener("click", () => {
    selectAudience("student");
});

modeSpeedButton.addEventListener("click", () => {
    selectMode("speed");
});

modeGoldenButton.addEventListener("click", () => {
    selectMode("goldenbell");
});

modeRouletteButton.addEventListener("click", () => {
    selectMode("roulette");
});

modeCoopButton.addEventListener("click", () => {
    selectMode("coop-tap");
});

spinAgainButton.addEventListener("click", () => {
    spinRoulette().catch((error) => showStatus(toKoreanError(error), true));
});

bundleSelect.addEventListener("change", () => {
    bundleChoice[selectedMode] = bundleSelect.value;
});

startButton.addEventListener("click", () => {
    beginRound();
});

nextButton.addEventListener("click", () => {
    if (nextTask || !liveRoom || liveRoom.phase !== "result" || (liveRoom.mode || roomMode) === "goldenbell") {
        return;
    }
    const finishedId = liveRoom.questionId;
    nextButton.disabled = true;
    nextTask = goToNextQuestion(finishedId)
        .catch((error) => showStatus(toKoreanError(error), true))
        .finally(() => {
            nextTask = null;
            nextButton.disabled = false;
        });
});

revealButton.addEventListener("click", () => {
    if (!liveRoom || liveRoom.phase !== "question" || scoreTask || scoredQuestionId === liveRoom.questionId) {
        return;
    }
    const room = liveRoom;
    revealButton.disabled = true;
    scoreTask = writeScores(room)
        .catch((error) => showStatus(toKoreanError(error), true))
        .finally(() => {
            scoreTask = null;
            revealButton.disabled = false;
        });
});

backButton.addEventListener("click", () => {
    updateDoc(doc(db, "rooms", roomCode), { phase: "board" })
        .catch((error) => showStatus(toKoreanError(error), true));
});
